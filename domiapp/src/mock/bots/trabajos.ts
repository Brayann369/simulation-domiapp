// V9, Trabajos: bots de las personas que no tienen un teléfono abierto (esReal). Solo corren en la
// pestaña líder desde el tick y programan cada acción en db.botPlanesTrabajos con el reloj simulado.
// - Entrega 3 (CU-77): quien no maneja nadie responde en el chat con una frase corta, a los
//   20–90 s, a cada mensaje que escribe una persona real. A un mensaje de otro bot no le responde,
//   para que dos bots no conversen solos.
// - También revisa las alertas "Avísame" (CU-85) y cierra las vencidas.
// - Entrega 4 (CU-80, CU-83): vence las publicaciones y avisa para renovar. El trabajador bot al
//   que se le notificó una publicación dice "Me interesa" con probabilidad config.bots.probPostularse,
//   a los demoraPostularseSeg (escenario "Nadie se postula": 0).
// - Entrega 5 (CU-82, CU-84): quien publicó y no tiene teléfono abierto contrata. El negocio llena
//   sus cupos con cualquiera (decisión 4); el usuario bot solo contrata a interesados reales, para que
//   quien prueba vea el "¿Te contrató?" sin que los bots se contraten entre ellos. El trabajador bot
//   acepta con config.bots.probAceptarContratacion (escenario "Trabajador no acepta": 0), marca
//   terminado a las 1–3 h y los bots califican a los 1–10 min. También pregunta "¿Ya terminó?" y
//   cierra la calificación a los 15 días (avanzarAcuerdos).
import { TIEMPO } from '@/domain/config'
import { BOTS_NORMAL, leer, type DB } from '../db'
import { ahora } from '../clock'
import { esReal } from '../presencia'
import { aplicarSiCambia } from '../server/servicios'
import { revisarAlertas } from '../server/trabajos/busqueda'
import { agregarMensaje, estaAbierto, mensajesDe, partesDe } from '../server/trabajos/chat'
import { avanzarPublicaciones, postular } from '../server/trabajos/publicaciones'
import { avanzarAcuerdos, calificarAlContratante, calificarAlTrabajador, contratarEnChat, razonNoContratar, responderAcuerdo, terminarAcuerdo } from '../server/trabajos/acuerdos'
import { CONFIG } from '@/domain/config'

const FRASES_TRABAJADOR = [
  '¡Buenas! Sí, con mucho gusto. ¿Para cuándo lo necesita?',
  'Claro que sí. ¿En qué sector es? Puedo pasar a mirar sin compromiso.',
  'Listo, cuénteme bien qué hay que hacer y le digo cuánto sale.',
  'Con gusto. Esta semana tengo tiempo.',
  'Perfecto, quedo atento.',
]
const FRASES_INTERES = [
  'Buenas, me interesa. Tengo experiencia y puedo ir a mirar sin compromiso.',
  'Hola, estoy disponible. ¿Me cuenta un poco más?',
  'Me interesa, tengo mis propias herramientas. Quedo atento.',
]
const FRASES_CONTRATANTE = ['Buenas, ¿usted está disponible esta semana?', 'Listo, ¿cuánto me cobraría?', 'Perfecto, quedamos así.', 'Gracias, le aviso.']
// V10, La Plaza (CU-101): conversaciones del Mercado.
const FRASES_VENDEDOR = [
  '¡Hola! Sí, todavía lo tengo.',
  'Ese es el precio, pero algo le rebajo si lo recoge hoy.',
  'Listo. Si quiere, toque "Pedir que me lo traigan" y se lo mando con un domiciliario.',
  'Con gusto, quedo pendiente.',
]
const FRASES_COMPRADOR = ['Buenas, ¿todavía lo tiene?', '¿Me lo deja en menos?', 'Listo, me interesa.', 'Gracias, quedo atento.']

const RESENAS_BOT = ['Muy cumplido y ordenado. Lo recomiendo.', 'Buen trabajo, llegó a la hora que dijo.', 'Quedé contento con el resultado.', undefined]

/** Solo se responde lo de la última hora simulada (lo viejo ya no espera respuesta). */
const VENTANA = TIEMPO.HORA

function seg(a: number, b: number): number {
  return Math.round((a + Math.random() * (b - a)) * 1000)
}

/** CU-80: los trabajadores bot notificados deciden si se postulan (una vez por publicación). */
function postulaciones(db: DB, t: number, avisar: Set<string>): void {
  const bots = db.config.bots
  const prob = bots.probPostularse ?? BOTS_NORMAL.probPostularse!
  const [min, max] = bots.demoraPostularseSeg ?? BOTS_NORMAL.demoraPostularseSeg!
  for (const p of db.publicaciones) {
    if (p.estado !== 'activa' || p.oculta) continue
    for (const id of p.notificadosA) {
      if (p.interesados.some((i) => i.trabajadorId === id)) continue
      const clave = `post:${p.id}:${id}`
      const plan = db.botPlanesTrabajos[clave]
      if (!plan) {
        db.botPlanesTrabajos[clave] = { en: t + seg(min, max), si: Math.random() < prob }
        avisar.add('_')
        continue
      }
      if (plan.hecho || t < plan.en) continue
      plan.hecho = true
      avisar.add('_')
      const u = db.usuarios.find((x) => x.id === id)
      if (!plan.si || !u || esReal(id)) continue
      try {
        postular(db, u, p, FRASES_INTERES[p.interesados.length % FRASES_INTERES.length]!, t)
        if (p.autor.tipo === 'usuario') avisar.add(p.autor.id)
      } catch {
        // Ya no puede (se cerró, se llenó o perdió el oficio): no hace nada.
      }
    }
  }
}

/**
 * Programa una acción del bot con la clave dada y dice si ya le toca (una sola vez). El plan se
 * borra solo 2 h después de su hora (ver la limpieza de pasoTrabajos).
 */
function leToca(db: DB, clave: string, t: number, [min, max]: [number, number], avisar: Set<string>): boolean {
  const plan = db.botPlanesTrabajos[clave]
  if (!plan) {
    db.botPlanesTrabajos[clave] = { en: t + seg(min, max) }
    avisar.add('_')
    return false
  }
  if (plan.hecho || t < plan.en) return false
  plan.hecho = true
  avisar.add('_')
  return true
}

/** Hace la acción y anota a quién avisar; si ya no se puede (alguien se adelantó), no hace nada. */
function intentar(fn: () => string[] | void, avisar: Set<string>) {
  try {
    for (const id of fn() ?? []) avisar.add(id)
  } catch {
    // El estado cambió mientras el bot "pensaba".
  }
}

/** CU-82: quien publicó sin teléfono abierto contrata a los interesados. */
function contrataciones(db: DB, t: number, avisar: Set<string>): void {
  for (const p of db.publicaciones) {
    if (p.estado !== 'activa' || p.oculta) continue
    if (p.autor.tipo === 'usuario' && esReal(p.autor.id)) continue
    for (const i of p.interesados) {
      if (p.autor.tipo === 'usuario' && !esReal(i.trabajadorId)) continue
      if (db.acuerdosTrabajo.some((a) => a.chatId === i.chatId)) continue
      const c = db.chatsTrabajo.find((x) => x.id === i.chatId)
      if (!c || razonNoContratar(db, c, t)) continue
      if (!leToca(db, `contr:${c.id}`, t, [60, 300], avisar)) continue
      intentar(() => [contratarEnChat(db, c, t).trabajadorId], avisar)
    }
  }
}

/** CU-82 y CU-84: lo que hacen el trabajador bot y el contratante bot con cada acuerdo. */
function acuerdos(db: DB, t: number, avisar: Set<string>): void {
  const prob = db.config.bots.probAceptarContratacion ?? BOTS_NORMAL.probAceptarContratacion!
  for (const a of db.acuerdosTrabajo) {
    const trabajadorBot = !esReal(a.trabajadorId)
    const contratanteBot = a.contratante.tipo === 'negocio' || !esReal(a.contratante.id)
    const otroDe = (bot: string) => (bot === a.trabajadorId ? (a.contratante.tipo === 'usuario' ? [a.contratante.id] : []) : [a.trabajadorId])
    if (a.estado === 'propuesto' && trabajadorBot) {
      if (leToca(db, `acu-resp:${a.id}`, t, [30, 120], avisar)) intentar(() => responderAcuerdo(db, a, Math.random() < prob, t), avisar)
    } else if (a.estado === 'confirmado' && trabajadorBot) {
      if (leToca(db, `acu-term:${a.id}`, t, [3600, 3 * 3600], avisar)) intentar(() => terminarAcuerdo(db, a, a.trabajadorId, t), avisar)
    } else if (a.estado === 'terminado') {
      if (trabajadorBot && !a.calificaciones.alContratante && leToca(db, `acu-cal-t:${a.id}`, t, [60, 600], avisar)) {
        intentar(() => {
          calificarAlContratante(db, a, { pagoLoAcordado: true, respetoElTrato: true }, t)
          return otroDe(a.trabajadorId)
        }, avisar)
      }
      if (contratanteBot && !a.calificaciones.alTrabajador && leToca(db, `acu-cal-c:${a.id}`, t, [60, 600], avisar)) {
        const etiquetas = CONFIG.trabajos.etiquetasTrabajador.filter(() => Math.random() < 0.6)
        intentar(() => {
          calificarAlTrabajador(db, a, { estrellas: Math.random() < 0.7 ? 5 : 4, etiquetas, resena: RESENAS_BOT[Math.floor(Math.random() * RESENAS_BOT.length)] }, t)
          return [a.trabajadorId]
        }, avisar)
      }
    }
  }
}

export function pasoTrabajos(db: DB, t: number): Set<string> {
  const avisar = revisarAlertas(db, t)
  for (const u of avanzarPublicaciones(db, t)) avisar.add(u)
  for (const u of avanzarAcuerdos(db, t)) avisar.add(u)
  postulaciones(db, t, avisar)
  contrataciones(db, t, avisar)
  acuerdos(db, t, avisar)
  for (const c of db.chatsTrabajo) {
    if (c.contratante.tipo !== 'usuario' || t - c.ultimoMensajeEn > VENTANA || !estaAbierto(db, c, t)) continue
    const mensajes = mensajesDe(db, c.id).filter((m) => m.de !== 'sistema')
    const ultimo = mensajes.at(-1)
    // A un "Contraté a" se responde con Aceptar o No, no con una frase.
    if (!ultimo || ultimo.de === 'sistema' || ultimo.tipo === 'acuerdo') continue
    const quien = partesDe(c).find((p) => p !== ultimo.de)!
    if (esReal(quien) || !esReal(ultimo.de)) continue
    const clave = `chat:${ultimo.id}`
    const plan = db.botPlanesTrabajos[clave]
    if (!plan) {
      db.botPlanesTrabajos[clave] = { en: t + seg(20, 90) }
      avisar.add('_')
      continue
    }
    if (plan.hecho || t < plan.en) continue
    plan.hecho = true
    const frases = c.plazaPublicacionId
      ? quien === c.trabajadorId ? FRASES_VENDEDOR : FRASES_COMPRADOR
      : quien === c.trabajadorId ? FRASES_TRABAJADOR : FRASES_CONTRATANTE
    const propios = mensajes.filter((m) => m.de === quien).length
    agregarMensaje(db, c, quien, { tipo: 'texto', texto: frases[propios % frases.length]! }, t)
    avisar.add(ultimo.de)
  }
  for (const [k, plan] of Object.entries(db.botPlanesTrabajos)) {
    // Los de postulación viven mientras la publicación esté activa, para no volver a sortearlos.
    const publicacionId = k.startsWith('post:') ? k.split(':')[1] : undefined
    const vigente = publicacionId ? db.publicaciones.some((p) => p.id === publicacionId && p.estado === 'activa') : plan.en >= t - 2 * TIEMPO.HORA
    if (!vigente) {
      delete db.botPlanesTrabajos[k]
      avisar.add('_')
    }
  }
  return avisar
}

/** Lo llama el Temporizador en cada tick (solo la pestaña líder). */
export function correrBotTrabajos(t = ahora()): Set<string> {
  const db = leer()
  const hay =
    db.alertasTrabajo.some((a) => !a.cerradaEn) ||
    db.chatsTrabajo.some((c) => t - c.ultimoMensajeEn < VENTANA) ||
    db.publicaciones.some((p) => p.estado === 'activa') ||
    db.acuerdosTrabajo.some((a) => a.estado === 'propuesto' || a.estado === 'confirmado' || a.estado === 'terminado') ||
    Object.keys(db.botPlanesTrabajos).length > 0
  if (!hay) return new Set()
  return aplicarSiCambia(pasoTrabajos, t)
}
