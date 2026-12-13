// V10, La Plaza (P13), Fase 2: comentarios con respuestas de un nivel, Me gusta y a quién se avisa.
// RN-78 (un Me gusta por usuario y publicación), RN-79 (comentario hasta CONFIG.plaza.maxCaracteresComentario,
// respuestas de un solo nivel). Funciones puras: el servidor simulado las usa dentro de `escribir`.
import { ApiError } from '@/api/errores'
import { CONFIG } from '@/domain/config'
import type { AutorPlaza, ComentarioPlaza, EstadoComentarioPlaza, MeGustaPlaza, PublicacionPlaza } from '@/domain/types'
import type { ActorPlaza } from './estados'

/** Solo se comenta y se da Me gusta en lo que está publicado. */
export const admiteInteraccion = (p: Pick<PublicacionPlaza, 'estado'>) => p.estado === 'publicada'

/** RN-79: el mensaje para la persona, o null si el texto sirve. */
export function errorComentario(texto: string): string | null {
  const t = texto.trim()
  if (!t) return 'Escribe tu comentario'
  const max = CONFIG.plaza.maxCaracteresComentario
  if (t.length > max) return `El comentario puede tener hasta ${max.toLocaleString('es-CO')} caracteres`
  return null
}

export type PadreResuelto = { ok: true; padreId?: string } | { ok: false; error: string }

/**
 * RN-79, un solo nivel: responder a una respuesta cuelga del mismo hilo (el comentario raíz).
 * El padre debe ser de la misma publicación y seguir visible.
 */
export function resolverPadre(padre: ComentarioPlaza | undefined, padreId: string | undefined, publicacionId: string): PadreResuelto {
  if (!padreId) return { ok: true }
  if (!padre || padre.publicacionId !== publicacionId) return { ok: false, error: 'Ese comentario ya no existe' }
  if (padre.estado !== 'visible') return { ok: false, error: 'Ese comentario ya no se puede responder' }
  return { ok: true, padreId: padre.padreId ?? padre.id }
}

export interface Hilo {
  comentario: ComentarioPlaza
  respuestas: ComentarioPlaza[]
}

const porFecha = (a: ComentarioPlaza, b: ComentarioPlaza) => a.creadoEn - b.creadoEn || (a.id < b.id ? -1 : 1)

const esVisible = (c: ComentarioPlaza) => c.estado === 'visible'

/**
 * Hilos de una publicación, del más antiguo al más nuevo. Las respuestas que no se ven no salen; un
 * comentario raíz que no se ve solo sale (como "eliminado") si tiene respuestas que se ven. `seVe`
 * permite que el autor vea lo suyo oculto (Fase 3).
 */
export function hilos(comentarios: ComentarioPlaza[], publicacionId: string, seVe: (c: ComentarioPlaza) => boolean = esVisible): Hilo[] {
  const propios = comentarios.filter((c) => c.publicacionId === publicacionId)
  return propios
    .filter((c) => !c.padreId)
    .sort(porFecha)
    .map((c) => ({ comentario: c, respuestas: propios.filter((r) => r.padreId === c.id && seVe(r)).sort(porFecha) }))
    .filter((h) => seVe(h.comentario) || h.respuestas.length > 0)
}

// --- Fase 3: estados del comentario (P13, sección 8) ---

export type AccionComentario = 'ocultar' | 'restablecer' | 'retirar' | 'eliminar'

interface FilaComentario {
  desde: readonly EstadoComentarioPlaza[]
  accion: AccionComentario
  hacia: EstadoComentarioPlaza
  quien: readonly ActorPlaza[]
}

/** visible → oculto (3 denuncias o moderador) → visible (restablecer) o eliminado (retirar). El autor elimina en cualquier momento. */
export const TRANSICIONES_COMENTARIO: readonly FilaComentario[] = [
  { desde: ['visible'], accion: 'ocultar', hacia: 'oculto', quien: ['sistema', 'moderador'] },
  { desde: ['oculto'], accion: 'restablecer', hacia: 'visible', quien: ['moderador'] },
  { desde: ['visible', 'oculto'], accion: 'retirar', hacia: 'eliminado', quien: ['moderador'] },
  { desde: ['visible', 'oculto'], accion: 'eliminar', hacia: 'eliminado', quien: ['autor'] },
]

export function puedeTransicionarComentario(c: Pick<ComentarioPlaza, 'estado'>, accion: AccionComentario, actor: ActorPlaza): boolean {
  return TRANSICIONES_COMENTARIO.some((f) => f.accion === accion && f.desde.includes(c.estado) && f.quien.includes(actor))
}

/** Pura: devuelve una copia. `transicion_invalida` si la tabla no lo permite. */
export function transicionarComentario(c: ComentarioPlaza, accion: AccionComentario, actor: ActorPlaza, t: number, motivo?: string): ComentarioPlaza {
  const fila = TRANSICIONES_COMENTARIO.find((f) => f.accion === accion && f.desde.includes(c.estado) && f.quien.includes(actor))
  if (!fila) throw new ApiError('transicion_invalida', 'Ese comentario ya no admite esa acción')
  const nuevo: ComentarioPlaza = { ...c, estado: fila.hacia }
  if (fila.hacia === 'eliminado') nuevo.eliminadoEn = t
  if (accion === 'restablecer') {
    delete nuevo.motivoEstado
    nuevo.totalDenuncias = 0
  } else if (motivo?.trim()) nuevo.motivoEstado = motivo.trim()
  return nuevo
}

/** El total de la publicación: comentarios y respuestas visibles. */
export const totalVisibles = (comentarios: ComentarioPlaza[], publicacionId: string) =>
  comentarios.filter((c) => c.publicacionId === publicacionId && c.estado === 'visible').length

/** RN-78: pone o quita el Me gusta de un usuario. Devuelve la lista nueva y el cambio del contador. */
export function alternarMeGusta(
  lista: MeGustaPlaza[],
  publicacionId: string,
  usuarioId: string,
  t: number,
): { lista: MeGustaPlaza[]; meGusta: boolean; delta: 1 | -1 } {
  const es = (m: MeGustaPlaza) => m.publicacionId === publicacionId && m.usuarioId === usuarioId
  if (lista.some(es)) return { lista: lista.filter((m) => !es(m)), meGusta: false, delta: -1 }
  return { lista: [...lista, { publicacionId, usuarioId, creadoEn: t }], meGusta: true, delta: 1 }
}

export type MotivoAviso = 'comentario' | 'respuesta'

/**
 * CU-114: a quién se avisa de un comentario nuevo. Al autor del comentario que se responde ("respuesta")
 * y al de la publicación ("comentario"), nunca a quien escribe y una sola vez por persona.
 * Los negocios no son cuentas: no reciben notificaciones. Los Me gusta no avisan.
 */
export function destinatarios(publicacion: AutorPlaza, padre: AutorPlaza | undefined, escribe: AutorPlaza): { usuarioId: string; motivo: MotivoAviso }[] {
  const igual = (a: AutorPlaza, b: AutorPlaza) => a.tipo === b.tipo && a.id === b.id
  const fuera: { usuarioId: string; motivo: MotivoAviso }[] = []
  if (padre && padre.tipo === 'usuario' && !igual(padre, escribe)) fuera.push({ usuarioId: padre.id, motivo: 'respuesta' })
  if (publicacion.tipo === 'usuario' && !igual(publicacion, escribe) && !fuera.some((d) => d.usuarioId === publicacion.id))
    fuera.push({ usuarioId: publicacion.id, motivo: 'comentario' })
  return fuera
}

/** Texto corto para notificaciones y listas. */
export function recortar(texto: string, max = 60): string {
  const t = texto.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}
