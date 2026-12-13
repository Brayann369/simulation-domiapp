// V10, La Plaza (Fase 4): reportes de los domiciliarios (CU-104, CU-107; RN-86). Funciones puras.
import { CONFIG } from '@/domain/config'
import { claveDia } from '@/domain/rules/rodamiento'
import type { ReportePlaza, Rol } from '@/domain/types'

const P = CONFIG.plaza

export const CREDITO_ANONIMO = 'Reportado por un domiciliario DomiApp'

/** Sección 3: los reportes los envían los domiciliarios (no los conductores de carga). */
export function puedeReportar(rol: Rol): boolean {
  return rol === 'domiciliario'
}

/** RN-86: reportes que el domiciliario envió hoy (día del reloj simulado), en cualquier estado. */
export function reportesDelDia(reportes: readonly Pick<ReportePlaza, 'domiciliarioId' | 'creadoEn'>[], domiciliarioId: string, t: number): number {
  const hoy = claveDia(t)
  return reportes.filter((r) => r.domiciliarioId === domiciliarioId && claveDia(r.creadoEn) === hoy).length
}

/** RN-86: cuántos le quedan hoy. */
export function reportesRestantes(enviadosHoy: number): number {
  return Math.max(0, P.maxReportesDiaDomiciliario - enviadosHoy)
}

export interface DatosReporte {
  texto: string
  fotos: number
}

/** CU-104: una línea y de 1 a 3 fotos. Error listo para mostrar, o null. */
export function errorReporte(d: DatosReporte): string | null {
  const texto = d.texto.trim()
  if (texto.length < P.minCaracteresReporte) return 'Escribe en una línea qué está pasando'
  if (texto.length > P.maxCaracteresReporte) return `Máximo ${P.maxCaracteresReporte} caracteres: cuéntalo en una línea`
  if (/[\r\n]/.test(texto)) return 'Escríbelo en una sola línea'
  if (d.fotos < 1) return 'Toma al menos una foto'
  if (d.fotos > P.maxFotosReporte) return `Máximo ${P.maxFotosReporte} fotos`
  return null
}

/** CU-107: el crédito de la noticia. Con el nombre solo si el domiciliario lo eligió. */
export function creditoReporte(mostrarNombre: boolean, nombre: string): string {
  return mostrarNombre && nombre.trim() ? `Reportado por ${nombre.trim()}, domiciliario DomiApp` : CREDITO_ANONIMO
}

/** Solo se revisa un reporte nuevo. */
export function errorRevisarReporte(r: Pick<ReportePlaza, 'estado'>): string | null {
  return r.estado === 'nuevo' ? null : 'Este reporte ya se revisó'
}

/**
 * RN-86: reportes con premio que se publicaron ese día (clave YYYY-MM-DD). El rodamiento de ese día
 * descuenta `premioReportePesos` por cada uno.
 */
export function premiosDelDia(reportes: readonly Pick<ReportePlaza, 'domiciliarioId' | 'estado' | 'premioAplicado' | 'revisadoEn'>[], domiciliarioId: string, dia: string): number {
  return reportes.filter(
    (r) => r.domiciliarioId === domiciliarioId && r.estado === 'publicado' && r.premioAplicado && r.revisadoEn !== undefined && claveDia(r.revisadoEn) === dia,
  ).length
}
