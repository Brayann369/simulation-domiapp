// V10, La Plaza (P13), Fase 3: sanciones (CU-111, RN-85) y vuelta a Nuevo (RN-70). La sanción solo
// cubre La Plaza: el sancionado lee y da Me gusta, pero no publica, comenta ni denuncia, y su cuenta de
// DomiApp sigue activa. Funciones puras; los tiempos salen del reloj simulado que les pasan.
import { CONFIG, TIEMPO } from '@/domain/config'
import type { PerfilPlaza, RolPlaza, SancionPlaza, TipoSancionPlaza } from '@/domain/types'

export const TIPOS_SANCION: readonly TipoSancionPlaza[] = ['un_dia', 'siete_dias', 'permanente']

/** Duración en milisegundos; null = permanente. */
export function duracion(tipo: TipoSancionPlaza): number | null {
  if (tipo === 'un_dia') return CONFIG.plaza.diasSancionCorta * TIEMPO.DIA
  if (tipo === 'siete_dias') return CONFIG.plaza.diasSancionLarga * TIEMPO.DIA
  return null
}

/** RN-85: el moderador sanciona hasta 7 días; la permanente es del administrador. El mensaje, o null. */
export function errorSancion(rol: RolPlaza, tipo: TipoSancionPlaza, motivo: string): string | null {
  if (rol === 'usuario') return 'Solo los moderadores de La Plaza pueden sancionar'
  if (!TIPOS_SANCION.includes(tipo)) return 'Ese tipo de sanción no existe'
  if (tipo === 'permanente' && rol !== 'admin') return 'La sanción permanente solo la pone un administrador'
  if (!motivo.trim()) return 'Escribe el motivo de la sanción'
  return null
}

export function crearSancion(
  d: { id: string; usuarioId: string; tipo: TipoSancionPlaza; motivo: string; aplicadaPor: string; publicacionId?: string },
  t: number,
): SancionPlaza {
  const ms = duracion(d.tipo)
  return { ...d, motivo: d.motivo.trim(), desde: t, hasta: ms === null ? null : t + ms }
}

export const estaVigente = (s: SancionPlaza, t: number) => !s.levantadaEn && s.desde <= t && (s.hasta === null || s.hasta > t)

/** La sanción que manda ahora: la permanente o la que termina más tarde. */
export function sancionActiva(sanciones: readonly SancionPlaza[], usuarioId: string, t: number): SancionPlaza | undefined {
  return sanciones
    .filter((s) => s.usuarioId === usuarioId && estaVigente(s, t))
    .sort((a, b) => (b.hasta ?? Infinity) - (a.hasta ?? Infinity))[0]
}

/** Vigentes de un usuario, en el formato que usa RN-69 (`nivelTrasAprobar`). */
export const vigentesDe = (sanciones: readonly SancionPlaza[], usuarioId: string, t: number) =>
  sanciones.filter((s) => s.usuarioId === usuarioId && estaVigente(s, t))

/** Levantar: solo el administrador levanta una permanente (quien puede ponerla). El mensaje, o null. */
export function errorLevantar(rol: RolPlaza, s: SancionPlaza | undefined, t: number): string | null {
  if (rol === 'usuario') return 'Solo los moderadores de La Plaza pueden levantar sanciones'
  if (!s || !estaVigente(s, t)) return 'Esa sanción ya no está vigente'
  if (s.tipo === 'permanente' && rol !== 'admin') return 'La sanción permanente solo la levanta un administrador'
  return null
}

/** RN-70: al retirarle una publicación por romper las reglas, vuelve a Nuevo y empieza de cero las aprobadas. */
export function perfilTrasRetiro(): Pick<PerfilPlaza, 'nivel' | 'publicacionesAprobadas'> {
  return { nivel: 'nuevo', publicacionesAprobadas: 0 }
}
