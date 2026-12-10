// Reloj simulado (el actor "Temporizador" del informe). Todas las pestañas comparten el mismo
// reloj porque vive en la base. Nunca usar Date.now() directo para reglas de negocio.
import { leer, mutar } from './db'

export function ahora(): number {
  const { baseReal, baseSim, velocidad } = leer().reloj
  return baseSim + (Date.now() - baseReal) * velocidad
}

export function velocidad(): number {
  return leer().reloj.velocidad
}

export function fijarVelocidad(v: number): void {
  const t = ahora()
  mutar((db) => {
    db.reloj = { baseReal: Date.now(), baseSim: t, velocidad: v }
  })
}

export function avanzar(ms: number): void {
  const t = ahora()
  mutar((db) => {
    db.reloj = { ...db.reloj, baseReal: Date.now(), baseSim: t + ms }
  })
}
