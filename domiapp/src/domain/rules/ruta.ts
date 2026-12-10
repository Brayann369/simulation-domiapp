// Trayectos simulados del prestador. Funciones puras: la posición se calcula con el reloj, así
// el cliente puede animar el marcador sin pedirle nada al servidor.
// Supuestos del prototipo: distancia por calles = línea recta × 1,3; velocidad media por vehículo
// (CONFIG.ruta); interpolación lineal entre origen y destino; mínimo 1 minuto.
import { CONFIG } from '@/domain/config'
import type { Punto, Recorrido, TipoVehiculo } from '@/domain/types'
import { distanciaM } from './geo'

/** Distancia aproximada por calles entre dos puntos, en metros. */
export function distanciaRutaM(desde: Punto, hasta: Punto): number {
  return Math.round(distanciaM(desde, hasta) * CONFIG.ruta.factorCalles)
}

/** Duración del trayecto en ms según el vehículo (mínimo 1 min). */
export function duracionMs(desde: Punto, hasta: Punto, vehiculo: TipoVehiculo): number {
  const metrosPorMs = (CONFIG.ruta.velocidadKmH[vehiculo] * 1000) / 3_600_000
  return Math.max(CONFIG.ruta.duracionMinimaMs, Math.round(distanciaRutaM(desde, hasta) / metrosPorMs))
}

/** Crea el trayecto de `desde` a `hasta` con la velocidad del vehículo. */
export function crearRecorrido(desde: Punto, hasta: Punto, vehiculo: TipoVehiculo, inicioEn: number): Recorrido {
  return { desde: { ...desde }, hasta: { ...hasta }, inicioEn, duracionMs: duracionMs(desde, hasta, vehiculo) }
}

function avance(r: Recorrido, t: number): number {
  if (r.duracionMs <= 0) return 1
  return Math.min(1, Math.max(0, (t - r.inicioEn) / r.duracionMs))
}

/** Posición en el instante t (en `hasta` si ya llegó). */
export function posicionEn(r: Recorrido, t: number): Punto {
  const f = avance(r, t)
  if (f >= 1) return { ...r.hasta }
  return { lat: r.desde.lat + (r.hasta.lat - r.desde.lat) * f, lng: r.desde.lng + (r.hasta.lng - r.desde.lng) * f }
}

/** Minutos que faltan para llegar (0 si ya llegó), redondeado hacia arriba. */
export function minutosRestantes(r: Recorrido, t: number): number {
  const falta = r.inicioEn + r.duracionMs - t
  return falta <= 0 ? 0 : Math.ceil(falta / 60_000)
}

/** true si en t ya llegó al final del trayecto. */
export function llego(r: Recorrido, t: number): boolean {
  return t >= r.inicioEn + r.duracionMs
}

/** Milisegundos que faltan para llegar (0 si ya llegó). */
export function msRestantes(r: Recorrido, t: number): number {
  return Math.max(0, r.inicioEn + r.duracionMs - t)
}
