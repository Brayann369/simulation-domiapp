// V10, La Plaza, Fase 6: bots periódicos (P13, sección 17) y los escenarios "Vecino nuevo" y "Tope de
// alertas". Solo los corre la pestaña líder, desde el tick, y solo con cuentas sin un teléfono abierto (esReal).
// - Vecinos bot que comentan y dan Me gusta en lo reciente de su municipio.
// - La alcaldía publica un comunicado; el negocio, su promoción del día (RN-74).
// - Un domiciliario bot envía reportes (si no tiene ya varios sin revisar).
// Cada tarea guarda en `db.plazaBots` cuándo le toca otra vez; la primera vez solo se agenda, así una base
// recién creada (y las pruebas) no cambian apenas se abre. Los intervalos están en CONFIG.plaza.bots.
import { CONFIG, TIEMPO } from '@/domain/config'
import { promocionesDelDia } from '@/domain/rules/plaza/mercado'
import { alertasDelDia } from '@/domain/rules/plaza/alertas'
import { claveDia, inicioDelDia } from '@/domain/rules/rodamiento'
import type { AutorPlaza, PublicacionPlaza, SeccionPlaza } from '@/domain/types'
import { leer, type DB, type TareaBotPlaza } from '../db'
import { ahora } from '../clock'
import { esReal } from '../presencia'
import { anotar, escribir } from '../server/util'
import { PLAZA_ALCALDIA, PLAZA_DOMICILIARIO_REPORTERO, PLAZA_NEGOCIO } from '../seed/plaza'
import { VECINOS } from '../server/plaza/admin'
import { autorUsuario, perfilOCrear } from '../server/plaza/nucleo'
import { comentarComo, meGustaComo } from '../server/plaza/interaccion'
import { crearPublicacion } from '../server/plaza/publicaciones'
import { alertaSiSalio, emitirAlerta } from '../server/plaza/noticias'
import { enviarReporteComo } from '../server/plaza/reportes'
import type { AlertaPlaza } from '@/api/contratos'

const B = CONFIG.plaza.bots
export const TAREAS_BOT_PLAZA: readonly TareaBotPlaza[] = ['comentario', 'meGusta', 'comunicado', 'promocion', 'reporte']

const COMENTARIOS: Record<SeccionPlaza, readonly string[]> = {
  noticia: ['Gracias por avisar.', 'Muy útil, gracias.', 'Compartido con mi familia.', 'Ojalá lo arreglen pronto.'],
  comunidad: ['Gracias por compartir.', '¿Dónde queda exactamente?', 'Qué bueno, ahí estaremos pendientes.', 'Compartido con los vecinos.'],
  mercado: ['¿Todavía está disponible?', '¿Lo deja en menos?', '¿Lo pueden traer a la vereda?'],
}

const COMUNICADOS = [
  'La Alcaldía informa: este sábado hay jornada de vacunación de perros y gatos en el parque principal, de 8 a. m. a 12 m.',
  'Mañana hay recolección de reciclaje en el barrio Centro. Saque el material limpio y separado antes de las 7 a. m.',
  'La biblioteca municipal abre talleres de lectura para niños los miércoles a las 3 p. m. Inscripciones en la Casa de la Cultura.',
  'Recordamos que el domingo es la feria campesina en la plaza de mercado, desde las 6 a. m. Apoye a los productores del pueblo.',
  'La Alcaldía recuerda que el descuento del impuesto predial va hasta el último día hábil del mes.',
]

const PROMOCIONES = [
  'Hoy lleve 10 panes de queso por el precio de 8, hasta las 11 a. m.',
  'Promoción del día: almojábana con café por 3.500 pesos.',
  'Hoy el pan tajado integral a 5.000 pesos. Pídalo por la app.',
  'Hoy 2x1 en roscones de arequipe de 3 a 5 p. m.',
]

const REPORTES = [
  { texto: 'Semáforo dañado en la entrada del pueblo, los carros pasan sin parar', foto: '/plaza/via.svg' },
  { texto: 'Tubo roto en la calle 10, el agua se está metiendo a la vía', foto: '/plaza/agua.svg' },
  { texto: 'Hueco nuevo en la vía al barrio La Esperanza, cuidado de noche', foto: '/plaza/hueco.svg' },
]

type Azar = () => number

const elegir = <T>(lista: readonly T[], azar: Azar): T | undefined => lista[Math.floor(azar() * lista.length)]
const entre = ([min, max]: readonly [number, number], azar: Azar) => min + azar() * (max - min)
const publicadoPor = (db: DB, autor: AutorPlaza) => db.plazaPublicaciones.filter((p) => p.autor.tipo === autor.tipo && p.autor.id === autor.id).length

/** Próxima vez que le toca a la tarea, contando desde t. */
export function siguienteTurno(tarea: TareaBotPlaza, t: number, azar: Azar = Math.random): number {
  switch (tarea) {
    case 'comentario':
      return t + entre(B.minutosComentario, azar) * TIEMPO.MIN
    case 'meGusta':
      return t + entre(B.minutosMeGusta, azar) * TIEMPO.MIN
    case 'comunicado':
      return t + entre(B.horasComunicado, azar) * TIEMPO.HORA
    case 'reporte':
      return t + entre(B.horasReporte, azar) * TIEMPO.HORA
    case 'promocion': {
      // La próxima vez que el reloj pase por la hora de la promoción (hoy, si aún no llega).
      const hoy = inicioDelDia(t) + B.horaPromocion * TIEMPO.HORA
      return hoy > t ? hoy : inicioDelDia(t + TIEMPO.DIA) + B.horaPromocion * TIEMPO.HORA
    }
  }
}

/** Vecinos bot sin teléfono abierto. */
function vecinosLibres(db: DB): string[] {
  return VECINOS.filter((id) => db.usuarios.some((u) => u.id === id) && !esReal(id))
}

/** Publicadas hace poco en el municipio, que el vecino no escribió. */
function recientesPara(db: DB, vecinoId: string, t: number): PublicacionPlaza[] {
  const municipio = db.usuarios.find((u) => u.id === vecinoId)?.municipioId
  const desde = t - B.diasRecientes * TIEMPO.DIA
  return db.plazaPublicaciones.filter(
    (p) => p.estado === 'publicada' && p.municipioId === municipio && (p.publicadaEn ?? 0) >= desde && !(p.autor.tipo === 'usuario' && p.autor.id === vecinoId),
  )
}

/** Lo que hizo un bot (para la bitácora y el simulador) y a quién avisar. */
interface Hecho {
  texto: string
  avisar?: string
}

const ACCIONES: Record<TareaBotPlaza, (db: DB, t: number, azar: Azar) => Hecho | null> = {
  comentario(db, t, azar) {
    const vecino = elegir(vecinosLibres(db), azar)
    if (!vecino) return null
    const pub = elegir(recientesPara(db, vecino, t), azar)
    if (!pub) return null
    comentarComo(db, autorUsuario(vecino), pub.id, elegir(COMENTARIOS[pub.seccion], azar)!, undefined, t)
    return { texto: `${nombre(db, vecino)} comentó «${titulo(pub)}»`, avisar: pub.autor.tipo === 'usuario' ? pub.autor.id : undefined }
  },

  meGusta(db, t, azar) {
    const vecino = elegir(vecinosLibres(db), azar)
    if (!vecino) return null
    const sinMeGusta = recientesPara(db, vecino, t).filter((p) => !db.plazaMeGusta.some((m) => m.publicacionId === p.id && m.usuarioId === vecino))
    const pub = elegir(sinMeGusta, azar)
    if (!pub) return null
    meGustaComo(db, vecino, pub, t)
    return { texto: `${nombre(db, vecino)} dio Me gusta a «${titulo(pub)}»` }
  },

  comunicado(db, t) {
    const alcaldia = db.usuarios.find((u) => u.id === PLAZA_ALCALDIA)
    if (!alcaldia || esReal(alcaldia.id)) return null
    const autor = autorUsuario(alcaldia.id)
    const texto = COMUNICADOS[publicadoPor(db, autor) % COMUNICADOS.length]!
    const p = crearPublicacion(db, autor, alcaldia.municipioId, { seccion: 'noticia', categoria: 'comunicados', texto, medios: [] }, t)
    return { texto: `${alcaldia.nombre} publicó un comunicado${p.estado === 'publicada' ? '' : ` (${p.estado})`}` }
  },

  promocion(db, t) {
    const negocio = db.negocios.find((n) => n.id === PLAZA_NEGOCIO)
    if (!negocio) return null
    const autor: AutorPlaza = { tipo: 'negocio', id: negocio.id }
    if (promocionesDelDia(db.plazaPublicaciones, autor, claveDia(t)) >= CONFIG.plaza.maxPromocionesDiaNegocio) return null
    const texto = PROMOCIONES[publicadoPor(db, autor) % PROMOCIONES.length]!
    crearPublicacion(db, autor, negocio.municipioId, { seccion: 'comunidad', categoria: 'promociones', texto, medios: [] }, t)
    return { texto: `${negocio.nombre} publicó la promoción del día` }
  },

  reporte(db, t) {
    const id = PLAZA_DOMICILIARIO_REPORTERO
    if (!db.usuarios.some((u) => u.id === id) || esReal(id)) return null
    const sinRevisar = db.plazaReportes.filter((r) => r.domiciliarioId === id && r.estado === 'nuevo').length
    if (sinRevisar >= B.maxReportesSinRevisar) return null
    const r = REPORTES[db.plazaReportes.filter((x) => x.domiciliarioId === id).length % REPORTES.length]!
    enviarReporteComo(db, id, { texto: r.texto, fotos: [{ tipo: 'imagen', ref: r.foto, refMiniatura: r.foto, ancho: 640, alto: 480 }], mostrarNombre: false }, t)
    return { texto: `${nombre(db, id)} envió un reporte` }
  },
}

const nombre = (db: DB, id: string) => db.usuarios.find((u) => u.id === id)?.nombre ?? id
const titulo = (p: PublicacionPlaza) => (p.titulo ?? p.texto).slice(0, 40)

const activos = (db: DB) => db.config.bots.plazaActivos !== false

/** ¿Hay alguna tarea sin agendar o a la que ya le tocó? (revisión barata, sin copiar la base). */
export function tocaBotPlaza(db: DB, t: number): boolean {
  if (!activos(db)) return false
  const agenda = db.plazaBots ?? {}
  return TAREAS_BOT_PLAZA.some((k) => agenda[k] === undefined || agenda[k]! <= t)
}

/**
 * Un paso de los bots: agenda lo que no tiene turno y hace lo que ya toca (una vez por tarea, aunque el
 * reloj haya saltado varios días). `hechos` recibe lo que pasó, para el simulador.
 */
export function pasoBotsPlaza(db: DB, t: number, azar: Azar = Math.random, hechos: string[] = []): Set<string> {
  const avisar = new Set<string>()
  if (!activos(db)) return avisar
  db.plazaBots ??= {}
  for (const tarea of TAREAS_BOT_PLAZA) {
    const turno = db.plazaBots[tarea]
    if (turno !== undefined && turno > t) continue
    db.plazaBots[tarea] = siguienteTurno(tarea, t, azar)
    // aplicarSiCambia solo guarda si el paso devuelve algo: '_' marca que cambió la agenda.
    avisar.add('_')
    if (turno === undefined) continue
    try {
      const h = ACCIONES[tarea](db, t, azar)
      if (!h) continue
      hechos.push(h.texto)
      anotar(db, 'bot', `La Plaza: ${h.texto}`)
      if (h.avisar) avisar.add(h.avisar)
    } catch (e) {
      anotar(db, 'bot', `La Plaza: el bot de ${tarea} no pudo actuar (${e instanceof Error ? e.message : 'error'})`)
    }
  }
  return avisar
}

// ---------- Simulador (PlazaSim) ----------

export const plazaBotsSim = {
  activos(): boolean {
    return activos(leer())
  },

  /** Prende o apaga los bots periódicos (no toca al vendedor bot del Mercado, que responde siempre). */
  activar(si: boolean): void {
    escribir((db) => {
      db.config.bots.plazaActivos = si
    })
  },

  /** Cuándo le toca a cada tarea. */
  agenda(): Partial<Record<TareaBotPlaza, number>> {
    return { ...(leer().plazaBots ?? {}) }
  },

  /** Todos los bots actúan ya, sin esperar su turno. Devuelve lo que hicieron. */
  actuarYa(): string[] {
    const t = ahora()
    const hechos: string[] = []
    escribir((db) => {
      if (!activos(db)) throw new Error('Los bots de La Plaza están apagados')
      for (const k of TAREAS_BOT_PLAZA) (db.plazaBots ??= {})[k] = t
      pasoBotsPlaza(db, t, Math.random, hechos)
    })
    return hechos
  },

  /**
   * Escenario "Vecino nuevo" (P13, sección 17): un vecino bot con nivel Nuevo acepta las reglas y publica en
   * Comunidad; queda en revisión para aprobarla en la cola de PlazaSim.
   */
  vecinoNuevo(): string {
    return escribir((db) => {
      const t = ahora()
      const nuevo = VECINOS.find((id) => {
        if (!db.usuarios.some((u) => u.id === id) || esReal(id)) return false
        const perfil = db.plazaPerfiles.find((p) => p.autor.tipo === 'usuario' && p.autor.id === id)
        return !perfil || perfil.nivel === 'nuevo'
      })
      if (!nuevo) throw new Error('Todos los vecinos bot ya son confiables')
      const perfil = perfilOCrear(db, autorUsuario(nuevo))
      perfil.aceptoReglasEn ??= t
      const texto = PREGUNTAS_NUEVO[publicadoPor(db, autorUsuario(nuevo)) % PREGUNTAS_NUEVO.length]!
      const municipio = db.usuarios.find((u) => u.id === nuevo)!.municipioId
      const p = crearPublicacion(db, autorUsuario(nuevo), municipio, { seccion: 'comunidad', categoria: 'preguntas', texto, medios: [] }, t)
      return p.estado === 'pendiente'
        ? `${nombre(db, nuevo)} publicó por primera vez: quedó en revisión`
        : `${nombre(db, nuevo)} publicó (${p.estado})`
    })
  },

  /**
   * Escenario "Tope de alertas": la alcaldía publica noticias urgentes hasta que una sale sin alerta
   * (RN-75: máximo CONFIG.plaza.maxAlertasDiaMunicipio al día). Las alertas que sí salen llegan a todas
   * las pestañas del municipio.
   */
  topeDeAlertas(): { publicadas: number; conAlerta: number } {
    const alertas: AlertaPlaza[] = []
    const r = escribir((db) => {
      const t = ahora()
      const alcaldia = db.usuarios.find((u) => u.id === PLAZA_ALCALDIA)
      if (!alcaldia) throw new Error('No está la cuenta de la alcaldía')
      const autor = autorUsuario(alcaldia.id)
      let publicadas = 0
      // Las que faltan para llenar el cupo, más una que ya sale sin alerta.
      const faltan = Math.max(0, CONFIG.plaza.maxAlertasDiaMunicipio - alertasDelDia(db.plazaPublicaciones, alcaldia.municipioId, t)) + 1
      for (let i = 0; i < faltan; i++) {
        const texto = URGENTES[(publicadoPor(db, autor) + i) % URGENTES.length]!
        const p = crearPublicacion(db, autor, alcaldia.municipioId, { seccion: 'noticia', categoria: 'servicios_publicos', texto, medios: [], urgente: true }, t)
        const a = alertaSiSalio(db, p, t)
        if (a) alertas.push(a)
        publicadas++
      }
      return { publicadas, conAlerta: alertas.length }
    })
    alertas.forEach(emitirAlerta)
    return r
  },
}

const PREGUNTAS_NUEVO = [
  '¿Alguien sabe si el puesto de salud atiende el sábado en la mañana?',
  'Buenas, ¿quién arregla bicicletas cerca del parque?',
  '¿A qué hora pasa el carro de la basura por el barrio Centro?',
  '¿Alguien tiene el número del acueducto para reportar un daño?',
]

const URGENTES = [
  'Corte de energía en el barrio Centro hasta las 4 p. m. por arreglos en la red.',
  'Cierre total de la vía principal por derrumbe. Use el desvío por la vereda.',
  'Suspensión del servicio de agua en el sector norte por daño en el tubo principal.',
  'Simulacro de evacuación en el colegio a las 10 a. m. No se alarme si oye la sirena.',
]
