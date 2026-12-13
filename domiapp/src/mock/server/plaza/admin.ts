// V10, La Plaza: acciones del panel PlazaSim (`/sim`). El simulador actúa como el moderador o el
// administrador sembrados, con las mismas funciones que usa la API (P13, sección 2: "Panel web de
// administración → PlazaSim").
import type { DenunciasAgrupadasPlaza, NoticiaDesdeReporte, PublicacionPlazaVista, ReportePlazaVista, TipoObjetivoModeracion } from '@/api/contratos'
import { fijadaVigente } from '@/domain/rules/plaza/feed'
import { esModerador } from '@/domain/rules/plaza/niveles'
import { sancionActiva } from '@/domain/rules/plaza/sanciones'
import type { MotivoDenunciaPlaza, NivelPlaza, PublicacionPlaza, RolPlaza, SancionPlaza, TipoSancionPlaza, VerificacionPlaza } from '@/domain/types'
import { PLAZA_DOMICILIARIO_REPORTERO } from '../../seed/plaza'
import { leer } from '../../db'
import { ahora } from '../../clock'
import { copia, escribir } from '../util'
import { aprobarPublicacion, pendientesDe, rechazarPublicacion } from './moderacion'
import { autorUsuario, autorVista, perfilLectura, vista } from './nucleo'
import { alertaSiSalio, alertasHoy, cambiarRolDe, desfijarPublicacion, emitirAlerta, fijarPublicacion, marcarUrgenteComo, verificarCuentaDe } from './noticias'
import { convertirYAlertar, descartarReporteDe, enviarReporteComo, reportesNuevosDe, reporteVista } from './reportes'
import { comentarComo } from './interaccion'
import {
  bitacoraDe,
  denunciarComo,
  denunciasAgrupadas,
  guardarPalabras,
  levantarSancionDe,
  nombreModerador,
  ocultarContenido,
  restablecerContenido,
  retirarContenido,
  sancionarUsuario,
} from './denuncias'

/** Fila de la sección Cuentas de PlazaSim. */
export interface CuentaPlazaSim {
  id: string
  nombre: string
  celular: string
  rolCuenta: string
  nivel: NivelPlaza
  verificacion: VerificacionPlaza
  nombreVerificado?: string
  rolPlaza: RolPlaza
  aprobadas: number
  aceptoReglas: boolean
  sancion?: SancionPlaza
  totalSanciones: number
}

export interface AccionBitacoraSim {
  id: string
  quien: string
  accion: string
  tipoObjetivo: string
  objetivoId: string
  motivo?: string
  creadaEn: number
}

export interface ModeradorPlaza {
  id: string
  nombre: string
  rol: 'moderador' | 'admin'
}

export const plazaAdmin = {
  /** Cuentas con rol de moderador o administrador en La Plaza (administradores primero). */
  moderadores(): ModeradorPlaza[] {
    const db = leer()
    return db.plazaPerfiles
      .filter((p) => p.autor.tipo === 'usuario' && esModerador(p))
      .map((p) => ({ id: p.autor.id, nombre: db.usuarios.find((u) => u.id === p.autor.id)?.nombre ?? p.autor.id, rol: p.rol as ModeradorPlaza['rol'] }))
      .sort((a, b) => (a.rol === b.rol ? a.nombre.localeCompare(b.nombre) : a.rol === 'admin' ? -1 : 1))
  },

  /** CU-105: cola de pendientes de todos los municipios, la más antigua primero. */
  pendientes(): PublicacionPlazaVista[] {
    const db = leer()
    const t = ahora()
    return copia(pendientesDe(db).map((p) => vista(db, p, { moderador: true, sancionado: false }, t)))
  },

  aprobar(publicacionId: string, moderadorId: string) {
    escribir((db) => aprobarPublicacion(db, publicacionId, moderadorId, ahora()))
  },

  rechazar(publicacionId: string, motivo: string, moderadorId: string) {
    escribir((db) => rechazarPublicacion(db, publicacionId, motivo, moderadorId, ahora()))
  },

  /** Fase 2: publicadas, la más reciente primero (para "Un vecino comenta"). */
  publicadas(): { id: string; texto: string; autorId?: string }[] {
    return leer()
      .plazaPublicaciones.filter((p) => p.estado === 'publicada')
      .sort((a, b) => (b.publicadaEn ?? 0) - (a.publicadaEn ?? 0))
      .map((p) => ({ id: p.id, texto: p.titulo ?? p.texto, autorId: p.autor.tipo === 'usuario' ? p.autor.id : undefined }))
  },

  /** Fase 2 (CU-98, CU-114): un vecino bot comenta; si es la de una cuenta demo, le llega el aviso. */
  vecinoComenta(publicacionId: string): string {
    return escribir((db) => {
      const pub = db.plazaPublicaciones.find((p) => p.id === publicacionId)
      const autorId = pub?.autor.tipo === 'usuario' ? pub.autor.id : undefined
      const vecinos = VECINOS.filter((id) => id !== autorId && db.usuarios.some((u) => u.id === id))
      const vecino = vecinos[Math.floor(Math.random() * vecinos.length)]!
      const texto = COMENTARIOS_VECINO[Math.floor(Math.random() * COMENTARIOS_VECINO.length)]!
      comentarComo(db, autorUsuario(vecino), publicacionId, texto, undefined, ahora())
      return db.usuarios.find((u) => u.id === vecino)?.nombre ?? vecino
    })
  },
}

// --- Fase 3 (CU-103, CU-106, CU-111) ---
export const plazaModeracionSim = {
  denuncias(): DenunciasAgrupadasPlaza[] {
    return copia(denunciasAgrupadas(leer(), ahora()))
  },
  ocultar(tipo: TipoObjetivoModeracion, id: string, motivo: string, actor: string) {
    escribir((db) => ocultarContenido(db, tipo, id, motivo, actor, ahora()))
  },
  restablecer(tipo: TipoObjetivoModeracion, id: string, actor: string) {
    escribir((db) => restablecerContenido(db, tipo, id, actor, ahora()))
  },
  retirar(tipo: TipoObjetivoModeracion, id: string, motivo: string, actor: string) {
    escribir((db) => retirarContenido(db, tipo, id, motivo, actor, ahora()))
  },
  sancionar(usuarioId: string, tipo: TipoSancionPlaza, motivo: string, actor: string, publicacionId?: string) {
    escribir((db) => sancionarUsuario(db, usuarioId, tipo, motivo, actor, ahora(), publicacionId))
  },
  levantar(sancionId: string, actor: string) {
    escribir((db) => levantarSancionDe(db, sancionId, actor, ahora()))
  },

  /** Cuentas por nombre o celular (las de prueba primero si no se escribe nada). */
  cuentas(texto: string, limite = 8): CuentaPlazaSim[] {
    const db = leer()
    const t = ahora()
    const q = texto.trim().toLowerCase()
    const demo = ['c-basico', 'c-verificado', 'c-oficio', 'p-01']
    const lista = q
      ? db.usuarios.filter((u) => u.nombre.toLowerCase().includes(q) || u.celular.includes(q.replace(/\s/g, '')))
      : demo.map((id) => db.usuarios.find((u) => u.id === id)).filter((u) => u !== undefined)
    return copia(
      lista.slice(0, limite).map((u) => {
        const perfil = perfilLectura(db, autorUsuario(u.id))
        return {
          id: u.id,
          nombre: u.nombre,
          celular: u.celular,
          rolCuenta: u.rol,
          nivel: perfil.nivel,
          verificacion: perfil.verificacion,
          nombreVerificado: perfil.nombreVerificado,
          rolPlaza: perfil.rol,
          aprobadas: perfil.publicacionesAprobadas,
          aceptoReglas: Boolean(perfil.aceptoReglasEn),
          sancion: sancionActiva(db.plazaSanciones, u.id, t),
          totalSanciones: db.plazaSanciones.filter((s) => s.usuarioId === u.id).length,
        }
      }),
    )
  },

  bitacora(limite = 30): AccionBitacoraSim[] {
    const db = leer()
    return copia(
      bitacoraDe(db)
        .slice(0, limite)
        .map((a) => ({ id: a.id, quien: nombreModerador(db, a.moderadorId), accion: a.accion, tipoObjetivo: a.tipoObjetivo, objetivoId: a.objetivoId, motivo: a.motivo, creadaEn: a.creadaEn })),
    )
  },

  palabras(): string[] {
    return copia(leer().plazaPalabras)
  },
  guardarPalabras(lista: string[], actor: string): string[] {
    return escribir((db) => copia(guardarPalabras(db, lista, actor, ahora())))
  },

  /** Escenario "Denuncias" (P13, sección 17): vecinos bot denuncian hasta que se oculta sola. */
  vecinosDenuncian(publicacionId: string, motivo: MotivoDenunciaPlaza = 'spam'): number {
    return escribir((db) => {
      const pub = db.plazaPublicaciones.find((p) => p.id === publicacionId)
      const autorId = pub?.autor.tipo === 'usuario' ? pub.autor.id : undefined
      let n = 0
      for (const id of VECINOS) {
        if (id === autorId || !db.usuarios.some((u) => u.id === id)) continue
        if (db.plazaDenuncias.some((d) => d.objetivoId === publicacionId && d.denuncianteId === id)) continue
        const r = denunciarComo(db, id, { tipoObjetivo: 'publicacion', objetivoId: publicacionId, motivo }, ahora())
        n++
        if (r.oculto) break
      }
      return n
    })
  },
}

export const VECINOS = ['c-bot-1', 'c-bot-2', 'c-bot-3', 'c-bot-4', 'c-bot-5', 'c-bot-6', 'c-bot-7', 'c-bot-8']
const COMENTARIOS_VECINO = ['Gracias por avisar.', '¿Dónde queda exactamente?', 'Compartido con mi familia.', 'Qué buena noticia para el pueblo.', '¿Todavía está disponible?']

// --- Fase 4 (CU-104, CU-107 a CU-110) ---

/** Noticia o publicación de Comunidad para la sección "Fijar y urgente" de PlazaSim. */
export interface PublicadaSim {
  id: string
  seccion: PublicacionPlaza['seccion']
  texto: string
  autor: string
  urgente: boolean
  alertaEnviada: boolean
  fijadaHasta?: number
}

export const plazaNoticiasSim = {
  reportes(): ReportePlazaVista[] {
    const db = leer()
    return copia(reportesNuevosDe(db).map((r) => reporteVista(db, r, true)))
  },
  /** CU-107. Devuelve el id de la noticia. */
  convertir(reporteId: string, noticia: NoticiaDesdeReporte, actor: string): string {
    const { publicada, alerta } = escribir((db) => convertirYAlertar(db, reporteId, noticia, actor, ahora()))
    emitirAlerta(alerta)
    return publicada.id
  },
  descartar(reporteId: string, motivo: string, actor: string) {
    escribir((db) => descartarReporteDe(db, reporteId, motivo, actor, ahora()))
  },

  /** Publicadas de Noticias y Comunidad del municipio, fijadas primero. */
  publicadas(municipioId: string): PublicadaSim[] {
    const db = leer()
    const t = ahora()
    return copia(
      db.plazaPublicaciones
        .filter((p) => p.estado === 'publicada' && p.municipioId === municipioId && p.seccion !== 'mercado')
        .sort((a, b) => Number(fijadaVigente(b, t)) - Number(fijadaVigente(a, t)) || (b.publicadaEn ?? 0) - (a.publicadaEn ?? 0))
        .slice(0, 12)
        .map((p) => ({
          id: p.id,
          seccion: p.seccion,
          texto: p.titulo ?? p.texto,
          autor: autorVista(db, p.autor).nombreVerificado ?? autorVista(db, p.autor).nombre,
          urgente: p.urgente,
          alertaEnviada: Boolean(p.alertaEnviadaEn),
          fijadaHasta: fijadaVigente(p, t) ? p.fijadaHasta : undefined,
        })),
    )
  },
  alertasHoy(municipioId: string): number {
    return alertasHoy(leer(), municipioId, ahora())
  },
  fijar(publicacionId: string, horas: number, actor: string) {
    escribir((db) => fijarPublicacion(db, publicacionId, horas, actor, ahora()))
  },
  desfijar(publicacionId: string, actor: string) {
    escribir((db) => desfijarPublicacion(db, publicacionId, actor, ahora()))
  },
  /** CU-109. true si la alerta salió. */
  urgente(publicacionId: string, actor: string): boolean {
    const { enviada, alerta } = escribir((db) => {
      const t = ahora()
      const ok = marcarUrgenteComo(db, publicacionId, actor, t)
      return { enviada: ok, alerta: alertaSiSalio(db, db.plazaPublicaciones.find((p) => p.id === publicacionId)!, t) }
    })
    emitirAlerta(alerta)
    return enviada
  },
  verificar(usuarioId: string, tipo: VerificacionPlaza, nombre: string, actor: string) {
    escribir((db) => verificarCuentaDe(db, autorUsuario(usuarioId), tipo, nombre, actor, ahora()))
  },
  cambiarRol(usuarioId: string, rol: RolPlaza, actor: string) {
    escribir((db) => cambiarRolDe(db, usuarioId, rol, actor, ahora()))
  },

  /**
   * Escenario "Accidente en el parque" (P13, sección 17), primer paso: un domiciliario bot manda el
   * reporte. El segundo paso lo hace quien prueba: convertirlo en noticia urgente actuando como administrador.
   */
  accidenteEnElParque(): string {
    return escribir((db) => {
      const r = enviarReporteComo(
        db,
        PLAZA_DOMICILIARIO_REPORTERO,
        {
          texto: 'Choque entre un carro y una moto frente al parque principal, hay trancón',
          fotos: [{ tipo: 'imagen', ref: '/plaza/accidente.svg', refMiniatura: '/plaza/accidente.svg', ancho: 640, alto: 480 }],
          mostrarNombre: false,
        },
        ahora(),
      )
      return r.id
    })
  },
}
