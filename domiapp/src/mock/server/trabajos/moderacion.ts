// V9, Trabajos, entrega 6: reportes (CU-86) y su revisión por el administrador (CU-88). RN-63,
// decisión 26: con 3 reportes de usuarios distintos la publicación o el perfil se ocultan hasta la
// revisión; un reporte desde el chat lo cierra para los dos. Lo oculto no sale en búsquedas,
// recomendaciones ni Ofertas y no se abren chats nuevos con él; los chats que ya existen siguen.
import type { ObjetivoReporte, TrabajosApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { nombreCorto } from '@/domain/formato'
import { debeOcultar, NOMBRE_MOTIVO_REPORTE } from '@/domain/rules/reportes'
import type { MotivoReporte, ReporteTrabajos } from '@/domain/types'
import { nuevoId, type DB } from '../../db'
import { ahora } from '../../clock'
import { notificar } from '../notificar'
import { anotar, avisarUsuario, escribir, red, usuarioDeSesion } from '../util'
import { esParte, partesDe } from './chat'
import { perfilDe } from './nucleo'

const MAXIMO_TEXTO = 300

const mismoObjetivo = (a: ObjetivoReporte, b: ObjetivoReporte) => a.tipo === b.tipo && a.id === b.id

export function reportesDe(db: DB, objetivo: ObjetivoReporte): ReporteTrabajos[] {
  return db.reportesTrabajo.filter((r) => mismoObjetivo(r.objetivo, objetivo))
}

const nombreOficio = (db: DB, id: string) => db.oficios.find((o) => o.id === id)?.nombre ?? 'Oficio'

/**
 * Quién responde por lo reportado: el autor de la publicación (si es un usuario), el dueño del perfil
 * o, en un chat, la otra parte de quien reportó. undefined si es un negocio.
 */
export function responsableDe(db: DB, objetivo: ObjetivoReporte): string | undefined {
  if (objetivo.tipo === 'perfil') return objetivo.id
  if (objetivo.tipo === 'publicacion') {
    const p = db.publicaciones.find((x) => x.id === objetivo.id)
    return p?.autor.tipo === 'usuario' ? p.autor.id : undefined
  }
  const c = db.chatsTrabajo.find((x) => x.id === objetivo.id)
  if (!c) return undefined
  const reportantes = new Set(reportesDe(db, objetivo).map((r) => r.autorId))
  const otro = partesDe(c).find((id) => !reportantes.has(id))
  return otro && db.usuarios.some((u) => u.id === otro) ? otro : undefined
}

/** Texto corto de lo reportado, para el simulador y la bitácora. */
export function describirObjetivo(db: DB, objetivo: ObjetivoReporte): string {
  if (objetivo.tipo === 'publicacion') {
    const p = db.publicaciones.find((x) => x.id === objetivo.id)
    return p ? `Publicación de ${nombreOficio(db, p.oficioId).toLowerCase()}: «${p.descripcion.slice(0, 70)}»` : 'Publicación'
  }
  if (objetivo.tipo === 'perfil') return `Perfil de ${db.usuarios.find((u) => u.id === objetivo.id)?.nombre ?? objetivo.id}`
  const c = db.chatsTrabajo.find((x) => x.id === objetivo.id)
  const nombres = c ? partesDe(c).map((id) => db.usuarios.find((u) => u.id === id)?.nombre ?? db.negocios.find((n) => n.id === id)?.nombre ?? id) : []
  return `Chat entre ${nombres.join(' y ') || 'dos personas'}`
}

/** Oculta o vuelve a mostrar lo reportado (RN-63). El chat se cierra o se vuelve a abrir. */
export function marcarOculto(db: DB, objetivo: ObjetivoReporte, oculto: boolean): void {
  if (objetivo.tipo === 'publicacion') {
    const p = db.publicaciones.find((x) => x.id === objetivo.id)
    if (p) p.oculta = oculto || undefined
  } else if (objetivo.tipo === 'perfil') {
    const perfil = perfilDe(db, objetivo.id)
    if (perfil) perfil.oculto = oculto || undefined
  } else if (!oculto) {
    const c = db.chatsTrabajo.find((x) => x.id === objetivo.id)
    if (c) c.cerradoPorReporte = undefined
  }
}

/** CU-86: guarda el reporte y aplica sus efectos. Devuelve a quién avisar. */
export function crearReporte(db: DB, autorId: string, objetivo: ObjetivoReporte, motivo: MotivoReporte, texto: string | undefined, t: number): string[] {
  if (!(motivo in NOMBRE_MOTIVO_REPORTE)) throw new ApiError('datos_invalidos', 'Elige el motivo del reporte')
  const limpio = texto?.trim() || undefined
  if (motivo === 'otro' && !limpio) throw new ApiError('datos_invalidos', 'Cuéntanos qué pasó')
  if (limpio && limpio.length > MAXIMO_TEXTO) throw new ApiError('datos_invalidos', `Puedes escribir hasta ${MAXIMO_TEXTO} letras`)
  const avisar: string[] = []

  if (objetivo.tipo === 'publicacion') {
    const p = db.publicaciones.find((x) => x.id === objetivo.id)
    if (!p) throw new ApiError('no_encontrado', 'Esta publicación ya no existe')
    if (p.autor.tipo === 'usuario' && p.autor.id === autorId) throw new ApiError('no_permitido', 'No puedes reportar tu propia publicación')
  } else if (objetivo.tipo === 'perfil') {
    if (!perfilDe(db, objetivo.id)) throw new ApiError('no_encontrado', 'Este perfil ya no existe')
    if (objetivo.id === autorId) throw new ApiError('no_permitido', 'No puedes reportar tu propio perfil')
  } else {
    const c = db.chatsTrabajo.find((x) => x.id === objetivo.id)
    if (!c) throw new ApiError('no_encontrado', 'Este chat ya no existe')
    if (!esParte(c, autorId)) throw new ApiError('no_permitido', 'Este chat no es tuyo')
  }
  if (reportesDe(db, objetivo).some((r) => r.autorId === autorId && r.estado === 'pendiente')) {
    throw new ApiError('no_permitido', 'Ya lo reportaste: lo estamos revisando')
  }

  db.reportesTrabajo.push({ id: nuevoId('rep'), autorId, objetivo: { ...objetivo }, motivo, texto: limpio, en: t, estado: 'pendiente' })
  const quien = nombreCorto(db.usuarios.find((u) => u.id === autorId)?.nombre ?? 'Alguien')
  anotar(db, 'admin', `Reporte (${NOMBRE_MOTIVO_REPORTE[motivo]}) de ${quien}: ${describirObjetivo(db, objetivo)}`)

  if (objetivo.tipo === 'chat') {
    // CU-77 3a: se cierra para los dos; el otro solo ve que se cerró por un reporte.
    const c = db.chatsTrabajo.find((x) => x.id === objetivo.id)!
    c.cerradoPorReporte = { por: autorId, en: t }
    db.mensajesTrabajo.push({ id: nuevoId('mt'), chatId: c.id, de: 'sistema', tipo: 'sistema', texto: 'Este chat se cerró por un reporte. DomiApp lo va a revisar.', en: t })
    avisar.push(...partesDe(c))
    return avisar
  }

  const yaOculto = objetivo.tipo === 'publicacion' ? db.publicaciones.find((x) => x.id === objetivo.id)?.oculta : perfilDe(db, objetivo.id)?.oculto
  if (!yaOculto && debeOcultar(reportesDe(db, objetivo))) {
    marcarOculto(db, objetivo, true)
    const responsable = responsableDe(db, objetivo)
    const publicacion = objetivo.tipo === 'publicacion'
    notificar(
      db,
      responsable,
      {
        tipo: 'trabajos',
        titulo: publicacion ? 'Tu publicación está en revisión' : 'Tu perfil está en revisión',
        texto: publicacion ? 'Otros usuarios la reportaron. No se muestra hasta que la revisemos.' : 'Otros usuarios lo reportaron. No apareces en búsquedas hasta que lo revisemos.',
        ir: publicacion ? { name: 'trabajos-publicacion', params: { id: objetivo.id } } : { name: 'trabajos-mi-perfil' },
      },
      t,
    )
    anotar(db, 'admin', `${describirObjetivo(db, objetivo)} quedó oculto por reportes (RN-63)`)
    if (responsable) avisar.push(responsable)
    avisar.push('_')
  }
  return avisar
}

// ---------- API ----------

export const moderacionTrabajosMock: Pick<TrabajosApi, 'reportar'> = {
  async reportar(objetivo, motivo, texto) {
    await red()
    let avisar: string[] = []
    escribir((db) => {
      const u = usuarioDeSesion(db)
      avisar = crearReporte(db, u.id, objetivo, motivo, texto, ahora())
    })
    new Set(avisar).forEach(avisarUsuario)
  },
}
