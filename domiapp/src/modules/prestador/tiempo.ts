import dayjs from 'dayjs'

const dos = (n: number) => String(n).padStart(2, '0')

/** 01:23:45 */
export function hhmmss(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${dos(Math.floor(s / 3600))}:${dos(Math.floor((s % 3600) / 60))}:${dos(s % 60)}`
}

/** 04:59 (redondea hacia arriba para que no muestre 00:00 antes de tiempo). */
export function mmss(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${dos(Math.floor(s / 60))}:${dos(s % 60)}`
}

/** 1 h 05 min · 25 min */
export function horasMinutos(ms: number): string {
  const min = Math.max(0, Math.ceil(ms / 60_000))
  const h = Math.floor(min / 60)
  const m = min % 60
  return h > 0 ? `${h} h ${dos(m)} min` : `${m} min`
}

/** Día de un rodamiento (YYYY-MM-DD) → "lun. 7 dic". */
export function diaCorto(dia: string): string {
  return dayjs(dia).format('ddd D MMM')
}

/** 01:05 (horas:minutos, redondea los minutos hacia arriba). */
export function hhmm(ms: number): string {
  const min = Math.max(0, Math.ceil(ms / 60_000))
  return `${dos(Math.floor(min / 60))}:${dos(min % 60)}`
}
