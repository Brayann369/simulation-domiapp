// V9, Trabajos: reportes de publicaciones, perfiles y chats (RN-63, CU-86, CU-88; decisión 26). Funciones puras.
import { CONFIG } from '@/domain/config'
import type { MotivoReporte, ReporteTrabajos } from '@/domain/types'

/** Usuarios distintos con un reporte pendiente (los descartados por el administrador ya no cuentan). */
export function reportantesDistintos(reportes: readonly Pick<ReporteTrabajos, 'autorId' | 'estado'>[]): number {
  return new Set(reportes.filter((r) => r.estado === 'pendiente').map((r) => r.autorId)).size
}

/** RN-63: con 3 reportes de usuarios distintos (provisional) se oculta hasta que el administrador lo revise. */
export function debeOcultar(reportes: readonly Pick<ReporteTrabajos, 'autorId' | 'estado'>[]): boolean {
  return reportantesDistintos(reportes) >= CONFIG.trabajos.reportesParaOcultar
}

export const NOMBRE_MOTIVO_REPORTE: Record<MotivoReporte, string> = {
  cobro: 'Cobro por postularse o estafa',
  oferta_falsa: 'Oferta falsa',
  ilegal: 'Trabajo ilegal',
  ofensas: 'Ofensas',
  otro: 'Otro',
}
