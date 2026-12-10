import dayjs from 'dayjs'
import 'dayjs/locale/es'
import relativeTime from 'dayjs/plugin/relativeTime'

dayjs.extend(relativeTime)
dayjs.locale('es')

const pesos = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

/** $3.500 */
export const dinero = (v: number) => pesos.format(v).replace(/\s/g, '')

export const fecha = (t: number) => dayjs(t).format('D MMM YYYY')
export const fechaHora = (t: number) => dayjs(t).format('D MMM, h:mm a')
export const hora = (t: number) => dayjs(t).format('h:mm a')
export const haceCuanto = (t: number, ahora: number) => dayjs(t).from(dayjs(ahora))

/** Antigüedad legible: "2 años", "5 meses", "3 semanas". */
export function antiguedad(desde: number, ahora: number): string {
  const meses = dayjs(ahora).diff(dayjs(desde), 'month')
  if (meses >= 12) {
    const a = Math.floor(meses / 12)
    return `${a} ${a === 1 ? 'año' : 'años'}`
  }
  if (meses >= 1) return `${meses} ${meses === 1 ? 'mes' : 'meses'}`
  const sem = Math.max(1, dayjs(ahora).diff(dayjs(desde), 'week'))
  return `${sem} ${sem === 1 ? 'semana' : 'semanas'}`
}

export function iniciales(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

/** Nombre y primer apellido (RN-38). */
export function nombreCorto(nombre: string): string {
  return nombre.split(/\s+/).slice(0, 2).join(' ')
}
