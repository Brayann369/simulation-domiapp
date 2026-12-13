// RN-03, RN-17, RN-46, RN-32, CU-50, CU-52: rodamiento diario. Funciones puras.
import dayjs from 'dayjs'
import { CONFIG } from '@/domain/config'
import type { Rodamiento } from '@/domain/types'

const FORMATO_DIA = 'YYYY-MM-DD'
const CLAVE_DIA = /^\d{4}-\d{2}-\d{2}$/

/**
 * Máximo de días que devuelve diasPorCerrar. Si el reloj simulado saltó más que esto, solo se
 * cierran los 31 días más recientes (terminando en ayer) para no generar cientos de rodamientos.
 */
export const MAX_DIAS_POR_CERRAR = 31

/** Clave de día YYYY-MM-DD en hora local para un instante del reloj simulado. */
export function claveDia(t: number): string {
  return dayjs(t).format(FORMATO_DIA)
}

/** Inicio (00:00 local) del día del instante t. */
export function inicioDelDia(t: number): number {
  return dayjs(t).startOf('day').valueOf()
}

/** Instante en que termina el periodo gratis: lanzamiento + 60 días. */
export function finPeriodoGratis(fechaLanzamiento: number): number {
  return dayjs(fechaLanzamiento).add(CONFIG.periodoGratisDias, 'day').valueOf()
}

/** RN-03: el día `t` está dentro de los primeros 60 días desde el lanzamiento. */
export function enPeriodoGratis(fechaLanzamiento: number, t: number): boolean {
  return t < finPeriodoGratis(fechaLanzamiento)
}

/** Días que le quedan al periodo gratis (0 si terminó, redondeado hacia arriba) y cuándo termina. */
export function periodoGratis(fechaLanzamiento: number, ahora: number): { activo: boolean; diasRestantes: number; terminaEn: number } {
  const terminaEn = finPeriodoGratis(fechaLanzamiento)
  const activo = ahora < terminaEn
  // diff de dayjs cuenta días de calendario (no se corre con el horario de verano).
  const diasRestantes = activo ? Math.ceil(dayjs(terminaEn).diff(ahora, 'day', true)) : 0
  return { activo, diasRestantes, terminaEn }
}

export interface EntradaRodamiento {
  servicios: number
  rutasCompartidas: number
  cancelacionesCliente: number
  periodoGratis: boolean
  /** Saldo a favor que trae de días anteriores. */
  aFavorAnterior: number
  /** V10 (RN-86): reportes de La Plaza que se publicaron ese día. */
  premiosReporte?: number
}

export interface CalculoRodamiento {
  /** $200 por servicio y $400 por ruta compartida; 0 en periodo gratis. */
  comision: number
  /** $500 por cada viaje perdido por cancelación del cliente (también en periodo gratis). */
  compensacion: number
  /** V10 (RN-86): premio por reportes publicados en La Plaza (también en periodo gratis). */
  premio: number
  aFavorAplicado: number
  /** max(0, comision − compensacion − premio − aFavorAnterior) */
  aPagar: number
  /** Lo que sobra a favor del prestador para el día siguiente. */
  aFavor: number
}

/**
 * CU-50: comisión del día menos la compensación por cancelaciones (RN-32), menos el premio por
 * reportes publicados en La Plaza (RN-86) y menos el saldo a favor que traía. Lo que sobra queda a favor. `servicios` y `rutasCompartidas` se cobran por separado (RN-46).
 * aFavorAplicado es lo que se usó del saldo anterior para cubrir lo que quedaba por pagar.
 */
export function calcularRodamiento(e: EntradaRodamiento): CalculoRodamiento {
  const { porServicio, porRutaCompartida } = CONFIG.comision
  const comision = e.periodoGratis ? 0 : e.servicios * porServicio + e.rutasCompartidas * porRutaCompartida
  const compensacion = e.cancelacionesCliente * CONFIG.compensacionCancelacion
  const premio = Math.max(0, e.premiosReporte ?? 0) * CONFIG.plaza.premioReportePesos
  const anterior = Math.max(0, e.aFavorAnterior)
  const deuda = comision - compensacion - premio
  const aFavorAplicado = Math.min(anterior, Math.max(0, deuda))
  const aPagar = Math.max(0, deuda - anterior)
  const aFavor = Math.max(0, anterior - deuda)
  return { comision, compensacion, premio, aFavorAplicado, aPagar, aFavor }
}

const ESTADOS_QUE_BLOQUEAN: ReadonlySet<Rodamiento['estado']> = new Set(['pendiente', 'rechazado', 'en_revision'])

/** CU-52: rodamientos que impiden trabajar (pendiente, rechazado o en_revision con aPagar > 0). */
export function rodamientosQueBloquean(rodamientos: Rodamiento[]): Rodamiento[] {
  return rodamientos.filter((r) => r.aPagar > 0 && ESTADOS_QUE_BLOQUEAN.has(r.estado))
}

/**
 * Días (claves YYYY-MM-DD) entre el último cierre (excluido) y ayer (incluido), en orden.
 * Vacío si ya está al día. Sin último cierre (o con uno inválido) devuelve solo ayer.
 * Devuelve como máximo MAX_DIAS_POR_CERRAR: los más recientes.
 */
export function diasPorCerrar(ultimoCierre: string, ahora: number): string[] {
  const ayer = dayjs(ahora).startOf('day').subtract(1, 'day')
  // dayjs lee 'YYYY-MM-DD' en hora local.
  const cierre = CLAVE_DIA.test(ultimoCierre) ? dayjs(ultimoCierre) : null
  if (!cierre?.isValid()) return [ayer.format(FORMATO_DIA)]
  let desde = cierre.startOf('day').add(1, 'day')
  const tope = ayer.subtract(MAX_DIAS_POR_CERRAR - 1, 'day')
  if (desde.isBefore(tope)) desde = tope
  const dias: string[] = []
  for (let d = desde; !d.isAfter(ayer); d = d.add(1, 'day')) dias.push(d.format(FORMATO_DIA))
  return dias
}
