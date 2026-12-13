// V10, La Plaza: máquina de estados de una publicación (P13 sección 8; RN-71, RN-73, RN-87).
// La tabla es la del documento; cualquier otra combinación lanza `transicion_invalida`. Pura: devuelve
// una copia, nunca cambia la publicación que recibe, y nada se borra (RN-87).
import { ApiError } from '@/api/errores'
import { CONFIG, TIEMPO } from '@/domain/config'
import type { EstadoPublicacionPlaza, PublicacionPlaza } from '@/domain/types'

export type AccionPlaza = 'aprobar' | 'rechazar' | 'ocultar' | 'restablecer' | 'retirar' | 'vender' | 'vencer' | 'renovar' | 'editar' | 'eliminar'

/** Quién hace la acción. El administrador actúa como moderador. */
export type ActorPlaza = 'autor' | 'moderador' | 'sistema'

export interface FilaTransicion {
  desde: readonly EstadoPublicacionPlaza[]
  accion: AccionPlaza
  /** Estado al que llega. En `editar` depende del nivel: ver `transicionar`. */
  hacia: EstadoPublicacionPlaza
  quien: readonly ActorPlaza[]
  soloMercado?: boolean
  pideMotivo?: boolean
}

const TODOS: readonly EstadoPublicacionPlaza[] = ['pendiente', 'publicada', 'rechazada', 'oculta', 'vendida', 'vencida', 'eliminada']

/** Sección 8 de P13. Las dos primeras filas (publicación nueva) están en `estadoInicial` (niveles.ts). */
export const TRANSICIONES: readonly FilaTransicion[] = [
  { desde: ['pendiente'], accion: 'aprobar', hacia: 'publicada', quien: ['moderador'] },
  { desde: ['pendiente'], accion: 'rechazar', hacia: 'rechazada', quien: ['moderador'], pideMotivo: true },
  // 3 denuncias (sistema) u ocultar con motivo (moderador).
  { desde: ['publicada'], accion: 'ocultar', hacia: 'oculta', quien: ['sistema', 'moderador'], pideMotivo: true },
  { desde: ['oculta'], accion: 'restablecer', hacia: 'publicada', quien: ['moderador'] },
  { desde: ['oculta', 'publicada'], accion: 'retirar', hacia: 'eliminada', quien: ['moderador'], pideMotivo: true },
  { desde: ['publicada'], accion: 'vender', hacia: 'vendida', quien: ['autor'], soloMercado: true },
  { desde: ['publicada'], accion: 'vencer', hacia: 'vencida', quien: ['sistema'], soloMercado: true },
  { desde: ['vencida'], accion: 'renovar', hacia: 'publicada', quien: ['autor'], soloMercado: true },
  // RN-71: si un Nuevo edita una publicada, vuelve a pendiente. Un confiable la deja publicada, y una
  // pendiente sigue pendiente (decisión 6 del plan de la v10).
  { desde: ['pendiente', 'publicada'], accion: 'editar', hacia: 'pendiente', quien: ['autor'] },
  // "Cualquiera → Eliminar": desde cualquier estado menos la propia eliminada.
  { desde: TODOS.filter((e) => e !== 'eliminada'), accion: 'eliminar', hacia: 'eliminada', quien: ['autor'] },
]

export interface OpcionesTransicion {
  motivo?: string
  /** Solo en `editar`: el autor publica sin revisión (confiable o verificado). */
  sinRevision?: boolean
}

const VERBO: Record<AccionPlaza, string> = {
  aprobar: 'aprobar',
  rechazar: 'rechazar',
  ocultar: 'ocultar',
  restablecer: 'restablecer',
  retirar: 'retirar',
  vender: 'marcar como vendida',
  vencer: 'vencer',
  renovar: 'renovar',
  editar: 'editar',
  eliminar: 'eliminar',
}

export function filaDe(p: Pick<PublicacionPlaza, 'estado' | 'seccion'>, accion: AccionPlaza, actor: ActorPlaza): FilaTransicion | undefined {
  return TRANSICIONES.find(
    (f) => f.accion === accion && f.desde.includes(p.estado) && f.quien.includes(actor) && (!f.soloMercado || p.seccion === 'mercado'),
  )
}

export function puedeTransicionar(p: Pick<PublicacionPlaza, 'estado' | 'seccion'>, accion: AccionPlaza, actor: ActorPlaza): boolean {
  return filaDe(p, accion, actor) !== undefined
}

/** Fin de la vigencia en el Mercado (RN-73), contada desde `desde`. */
export function venceMercado(desde: number): number {
  return desde + CONFIG.plaza.diasVigenciaMercado * TIEMPO.DIA
}

/**
 * Aplica una acción de la tabla. Lanza `transicion_invalida` si la tabla no la permite y
 * `datos_invalidos` si la acción pide un motivo que no llegó.
 */
export function transicionar(
  p: PublicacionPlaza,
  accion: AccionPlaza,
  actor: ActorPlaza,
  ahora: number,
  op: OpcionesTransicion = {},
): PublicacionPlaza {
  const fila = filaDe(p, accion, actor)
  if (!fila) throw new ApiError('transicion_invalida', `No se puede ${VERBO[accion]} esta publicación ahora`)
  const motivo = op.motivo?.trim()
  if (fila.pideMotivo && !motivo && actor === 'moderador') throw new ApiError('datos_invalidos', 'Escribe el motivo')

  const hacia: EstadoPublicacionPlaza =
    accion === 'editar' ? (p.estado === 'publicada' && op.sinRevision ? 'publicada' : 'pendiente') : fila.hacia
  const nueva: PublicacionPlaza = { ...p, estado: hacia }

  if (fila.pideMotivo || accion === 'eliminar') nueva.motivoEstado = motivo || undefined
  else if (hacia === 'publicada' || hacia === 'pendiente') delete nueva.motivoEstado
  if (accion === 'editar') nueva.editadaEn = ahora
  // Al salir al feed por primera vez cuenta la fecha de publicación, y en el Mercado empieza su vigencia.
  if (hacia === 'publicada' && p.estado !== 'publicada' && !nueva.publicadaEn) {
    nueva.publicadaEn = ahora
    if (p.seccion === 'mercado') nueva.venceEn = venceMercado(ahora)
  }
  if (accion === 'renovar') nueva.venceEn = venceMercado(ahora)
  return nueva
}
