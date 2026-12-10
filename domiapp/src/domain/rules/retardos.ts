// RN-05, RN-06, RN-42: retardos del domiciliario. Funciones puras: reciben el instante actual
// del reloj simulado y nunca leen el reloj por su cuenta.
import dayjs from 'dayjs'
import { CONFIG, TIEMPO } from '@/domain/config'
import type { RechazosDia, SaldoRetardo } from '@/domain/types'

const R = CONFIG.retardo

/**
 * Suma una falta al saldo con tope de 60 min (RN-42) y registra la hora de la falta.
 * Si el saldo anterior ya había vencido, la falta empieza desde 0. Una "falta" de 0 minutos
 * (o menos) no es falta: devuelve el saldo igual y no renueva el vencimiento.
 */
export function sumarFalta(saldo: SaldoRetardo, minutos: number, en: number): SaldoRetardo {
  if (minutos <= 0) return saldo
  const vigente = vencerSaldo(saldo, en)
  return {
    minutos: Math.min(R.saldoMaximoMin, vigente.minutos + minutos),
    ultimaFaltaEn: en,
  }
}

/** Instante en que vence el saldo (7 días después de la última falta), o undefined si no hay falta. */
export function venceEn(saldo: SaldoRetardo): number | undefined {
  if (saldo.ultimaFaltaEn === undefined) return undefined
  return dayjs(saldo.ultimaFaltaEn).add(R.venceTrasDias, 'day').valueOf()
}

/**
 * RN-42: el saldo vence (queda en 0) 7 días después de la última falta. Justo a los 7 días
 * ya está vencido. Al vencer se borra ultimaFaltaEn: ya no queda nada por vencer.
 */
export function vencerSaldo(saldo: SaldoRetardo, ahora: number): SaldoRetardo {
  const vence = venceEn(saldo)
  if (vence === undefined || ahora < vence) return saldo
  return { minutos: 0 }
}

/** Minutos de espera al volver a la fila: 0 sin saldo; 5, o 10 si el saldo pasa de 30; nunca más que el saldo. */
export function minutosDeEspera(saldoMin: number): number {
  if (saldoMin <= 0) return 0
  const espera = saldoMin > R.umbralEsperaAltaMin ? R.esperaAltaMin : R.esperaNormalMin
  return Math.min(espera, saldoMin)
}

/**
 * RN-42: al volver a la fila (iniciar turno o terminar un servicio) calcula la espera, la
 * descuenta del saldo y dice hasta cuándo espera. Primero aplica el vencimiento.
 * Si el saldo queda en 0 por descuento se conserva ultimaFaltaEn: no afecta nada (un saldo en 0
 * no genera espera) y deja ver cuándo fue la última falta.
 */
export function volverALaFila(saldo: SaldoRetardo, ahora: number): { saldo: SaldoRetardo; esperaMin: number; vuelveEn: number } {
  const vigente = vencerSaldo(saldo, ahora)
  const esperaMin = minutosDeEspera(vigente.minutos)
  return {
    saldo: esperaMin === 0 ? vigente : { ...vigente, minutos: vigente.minutos - esperaMin },
    esperaMin,
    vuelveEn: ahora + esperaMin * TIEMPO.MIN,
  }
}

/** RN-05: estado del turno mínimo de 3 horas. */
export function estadoTurno(iniciadoEn: number, ahora: number): { cumplido: boolean; cumpleEn: number; faltaMs: number } {
  const cumpleEn = iniciadoEn + CONFIG.turno.minimoMs
  return { cumplido: ahora >= cumpleEn, cumpleEn, faltaMs: Math.max(0, cumpleEn - ahora) }
}

/** RN-05 / CU-14: minutos de retardo al terminar el turno (30 si no cumplió 3 h, si no 0). */
export function retardoAlTerminar(iniciadoEn: number, ahora: number): number {
  return estadoTurno(iniciadoEn, ahora).cumplido ? 0 : CONFIG.turno.retardoTurnoIncompletoMin
}

/** Excepciones de CU-16: no cuentan como rechazo. */
export type ExcepcionRechazo = 'fuera_del_pueblo' | 'desacuerdo_precio' | 'nadie_aparecio'

/**
 * RN-06 / CU-16: registra un rechazo del día `dia` (YYYY-MM-DD). Si el registro es de otro día,
 * empieza en 0. Con excepción no cuenta. Devuelve el nuevo registro y los minutos a sumar
 * (10 desde el tercero, 0 los dos primeros). Con excepción el registro igual queda con el día
 * de hoy (su conteo del día, sin cambios).
 */
export function registrarRechazo(registro: RechazosDia, dia: string, excepcion?: ExcepcionRechazo): { registro: RechazosDia; minutos: number } {
  const hoy: RechazosDia = { dia, cantidad: rechazosDelDia(registro, dia) }
  if (excepcion) return { registro: hoy, minutos: 0 }
  const cantidad = hoy.cantidad + 1
  const minutos = cantidad > CONFIG.rechazos.gratisPorDia ? CONFIG.rechazos.retardoPorRechazoMin : 0
  return { registro: { dia, cantidad }, minutos }
}

/** Rechazos que lleva hoy (0 si el registro es de otro día). */
export function rechazosDelDia(registro: RechazosDia, dia: string): number {
  return registro.dia === dia ? registro.cantidad : 0
}
