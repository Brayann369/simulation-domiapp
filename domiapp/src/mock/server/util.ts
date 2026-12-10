import { ApiError } from '@/api/errores'
import type { EntradaBitacora, Prestador, Sesion, Usuario } from '@/domain/types'
import { esPrestador } from '@/domain/types'
import { leerSesionGuardada } from '@/platform/storage'
import { AlmacenamientoLlenoError, leer, mutar, nuevoId, type DB } from '../db'
import { ahora } from '../clock'
import { emitir } from '../bus'
import { marcarPresente } from '../presencia'

/** Latencia de red simulada. Las lecturas son rápidas; las escrituras tardan más. */
export async function red(tipo: 'lectura' | 'escritura' = 'escritura'): Promise<void> {
  if (!leer().config.latencia) return
  const ms = tipo === 'lectura' ? 80 + Math.random() * 120 : 300 + Math.random() * 600
  await new Promise((r) => setTimeout(r, ms))
}

/** mutar() que traduce el error de almacenamiento a un ApiError. */
export function escribir<T>(fn: (db: DB) => T): T {
  try {
    return mutar(fn)
  } catch (e) {
    if (e instanceof AlmacenamientoLlenoError)
      throw new ApiError('almacenamiento_lleno', 'El teléfono simulado se quedó sin espacio. Reinicia los datos desde el simulador.')
    throw e
  }
}

export function anotar(db: DB, tipo: EntradaBitacora['tipo'], texto: string): void {
  db.bitacora.unshift({ id: nuevoId('b'), en: ahora(), tipo, texto })
  db.bitacora.length = Math.min(db.bitacora.length, 200)
}

export function buscarUsuario(db: DB, id: string): Usuario {
  const u = db.usuarios.find((x) => x.id === id)
  if (!u) throw new ApiError('no_encontrado', 'No encontramos ese usuario')
  return u
}

export function avisarUsuario(usuarioId: string): void {
  emitir({ tipo: 'usuario:actualizado', usuarioId })
}

/** CU-60 (anticipado): una suspensión vencida ya no bloquea. */
export function estadoEfectivo(u: Usuario, t = ahora()): Usuario {
  if (u.estadoCuenta === 'suspendida' && u.suspendidaHasta && u.suspendidaHasta <= t) {
    return { ...u, estadoCuenta: 'activa', suspendidaHasta: undefined }
  }
  return u
}

export function copia<T>(v: T): T {
  // Igual que pasar por la red: sirve también con objetos reactivos de Vue (Proxy),
  // que structuredClone no puede copiar.
  return JSON.parse(JSON.stringify(v)) as T
}

/** Usuario dueño de la sesión de este "teléfono". */
export function usuarioDeSesion(db: DB): Usuario {
  const s = leerSesionGuardada<Sesion>()
  if (!s) throw new ApiError('sin_sesion', 'Tu sesión terminó. Vuelve a entrar.')
  const u = buscarUsuario(db, s.usuarioId)
  marcarPresente(u.id)
  return u
}

export function comoPrestador(u: Usuario): Prestador {
  if (!esPrestador(u)) throw new ApiError('no_permitido', 'Solo disponible para prestadores')
  return u
}

export function buscarPrestador(db: DB, id: string): Prestador {
  const u = buscarUsuario(db, id)
  if (!esPrestador(u)) throw new ApiError('no_permitido', 'No es un prestador')
  return u
}

/** Instante (mediodía local) de una clave de día YYYY-MM-DD. */
export function instanteDeDia(dia: string): number {
  const [a, m, d] = dia.split('-').map(Number)
  return new Date(a!, (m ?? 1) - 1, d ?? 1, 12).getTime()
}
