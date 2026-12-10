// ¿Quién es "real"? Un usuario es real si algún teléfono (pestaña) con su sesión dio señales de
// vida hace menos de PRESENCIA_MS (tiempo real, no simulado): cada llamada a la API con sesión
// marca presencia y, además, cada pestaña late cada 5 s (mock/index.ts). Si no es real, los bots
// actúan por él. Se guarda en su propia clave de localStorage, fuera de la base, para que el
// latido no despierte a todas las pestañas con un aviso de "cambio".
import { CLAVE_PRESENCIA } from './db'

export const PRESENCIA_MS = 15_000
export const LATIDO_MS = 5_000

function leerTodo(): Record<string, number> {
  if (typeof localStorage === 'undefined') return {}
  try {
    return JSON.parse(localStorage.getItem(CLAVE_PRESENCIA) ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}

function guardarTodo(p: Record<string, number>): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(CLAVE_PRESENCIA, JSON.stringify(p))
  } catch {
    // sin espacio: la presencia no es crítica
  }
}

export function marcarPresente(usuarioId: string, ahoraReal = Date.now()): void {
  const p = leerTodo()
  if ((p[usuarioId] ?? 0) >= ahoraReal - 1000) return // evita escribir varias veces por segundo
  p[usuarioId] = ahoraReal
  for (const [id, t] of Object.entries(p)) if (t < ahoraReal - 10 * PRESENCIA_MS) delete p[id]
  guardarTodo(p)
}

export function quitarPresencia(usuarioId: string): void {
  const p = leerTodo()
  if (!(usuarioId in p)) return
  delete p[usuarioId]
  guardarTodo(p)
}

/** true si una persona maneja a este usuario desde algún teléfono. */
export function esReal(usuarioId: string, ahoraReal = Date.now()): boolean {
  const t = leerTodo()[usuarioId]
  return t !== undefined && ahoraReal - t < PRESENCIA_MS
}
