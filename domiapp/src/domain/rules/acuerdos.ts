// V9, Trabajos: acuerdos ("Contraté a"), plazos para calificar y cuándo sigue abierto el chat
// (RN-52, RN-60, RN-61; CU-82, CU-84; decisiones 20, 22, 23 y 25). Funciones puras.
import { CONFIG, TIEMPO } from '@/domain/config'
import type { AcuerdoTrabajo, CalificacionContratante } from '@/domain/types'

const T = CONFIG.trabajos

/** RN-60: confirmado por los dos (cuenta en el perfil del trabajador). */
export function cuentaEnPerfil(a: Pick<AcuerdoTrabajo, 'confirmadoEn'>): boolean {
  return a.confirmadoEn !== undefined
}

/** RN-61: hasta cuándo se puede calificar (15 días desde que se marcó terminado, provisional). */
export function venceCalificacion(terminadoEn: number): number {
  return terminadoEn + T.diasParaCalificar * TIEMPO.DIA
}

/** Decisión 20 (CU-84 manda sobre RN-60): solo se califica un trabajo terminado y dentro del plazo. */
export function puedeCalificar(a: Pick<AcuerdoTrabajo, 'estado' | 'terminadoEn'>, t: number): boolean {
  return a.estado === 'terminado' && a.terminadoEn !== undefined && t < venceCalificacion(a.terminadoEn)
}

/** Los dos ya se calificaron. */
export function calificadoPorAmbos(a: Pick<AcuerdoTrabajo, 'calificaciones'>): boolean {
  return Boolean(a.calificaciones.alTrabajador && a.calificaciones.alContratante)
}

/** Decisión 22: a los 30 días de confirmado sin "terminado", el sistema pregunta "¿Ya terminó?". */
export function debePreguntarTermino(a: Pick<AcuerdoTrabajo, 'estado' | 'confirmadoEn' | 'preguntaTerminoEn'>, t: number): boolean {
  return a.estado === 'confirmado' && !a.preguntaTerminoEn && a.confirmadoEn !== undefined && t >= a.confirmadoEn + T.preguntarTerminoTrasDias * TIEMPO.DIA
}

/** Decisión 22: sin respuesta en 7 días más, se marca terminado solo. */
export function debeTerminarSolo(a: Pick<AcuerdoTrabajo, 'estado' | 'preguntaTerminoEn'>, t: number): boolean {
  return a.estado === 'confirmado' && a.preguntaTerminoEn !== undefined && t >= a.preguntaTerminoEn + T.terminarSoloTrasDias * TIEMPO.DIA
}

/** El acuerdo todavía mantiene abierto el chat (RN-52): falta confirmar, terminar o calificar. */
export function acuerdoPendiente(a: Pick<AcuerdoTrabajo, 'estado' | 'terminadoEn' | 'calificaciones'>, t: number): boolean {
  if (a.estado === 'propuesto' || a.estado === 'confirmado') return true
  return a.estado === 'terminado' && !calificadoPorAmbos(a) && puedeCalificar(a, t)
}

/** Lo que decide si un chat de Trabajos sigue abierto. */
export interface EstadoChatTrabajo {
  cerradoPorReporte: boolean
  /** Sin publicación = chat que empezó desde un perfil. */
  tienePublicacion: boolean
  publicacionActiva: boolean
  acuerdos: readonly Pick<AcuerdoTrabajo, 'estado' | 'terminadoEn' | 'calificaciones'>[]
  ultimoMensajeEn: number
}

/**
 * RN-52 y decisión 23: abierto mientras la publicación esté activa o haya un trabajo sin calificar.
 * Un chat de perfil (sin publicación) sigue abierto hasta 15 días sin mensajes (provisional).
 * Cerrado = queda en el historial, de solo lectura. Un reporte lo cierra siempre (CU-77 3a).
 */
export function chatAbierto(c: EstadoChatTrabajo, t: number): boolean {
  if (c.cerradoPorReporte) return false
  if (c.acuerdos.some((a) => acuerdoPendiente(a, t))) return true
  if (c.tienePublicacion) return c.publicacionActiva
  return t < c.ultimoMensajeEn + T.chatPerfilInactivoDias * TIEMPO.DIA
}

/** RN-61: promedio de estrellas (0 sin reseñas), redondeado a un decimal. */
export function promedioEstrellas(estrellas: readonly number[]): number {
  if (!estrellas.length) return 0
  return Math.round((estrellas.reduce((s, e) => s + e, 0) / estrellas.length) * 10) / 10
}

/** Decisión 25: calificación como contratante, en porcentajes. Solo la ven los trabajadores. */
export function resumenContratante(cals: readonly CalificacionContratante[]): { total: number; pagoPct: number; tratoPct: number } {
  const total = cals.length
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0)
  return {
    total,
    pagoPct: pct(cals.filter((c) => c.pagoLoAcordado).length),
    tratoPct: pct(cals.filter((c) => c.respetoElTrato).length),
  }
}
