// V10, La Plaza: niveles, verificación y permisos para publicar (RN-68, RN-69, RN-71, RN-74, RN-80).
// Funciones puras.
import { CONFIG } from '@/domain/config'
import type { EstadoPublicacionPlaza, NivelPlaza, PerfilPlaza, SeccionPlaza } from '@/domain/types'

const P = CONFIG.plaza

/** Lo mínimo de una sanción para saber si está vigente (las de La Plaza están en sanciones.ts). */
export interface SancionParaNivel {
  desde: number
  /** null = permanente */
  hasta: number | null
}

export function sancionVigente(sanciones: readonly SancionParaNivel[], t: number): boolean {
  return sanciones.some((s) => s.desde <= t && (s.hasta === null || s.hasta > t))
}

/** Entidad oficial, reportero o negocio. */
export function esVerificado(p: Pick<PerfilPlaza, 'verificacion'>): boolean {
  return p.verificacion !== 'ninguna'
}

export function esModerador(p: Pick<PerfilPlaza, 'rol'>): boolean {
  return p.rol === 'moderador' || p.rol === 'admin'
}

/** RN-69 y sección 3: confiables, verificados, moderadores y administradores publican sin revisión previa. */
export function publicaSinRevision(p: Pick<PerfilPlaza, 'nivel' | 'verificacion' | 'rol'>): boolean {
  return p.nivel === 'confiable' || esVerificado(p) || esModerador(p)
}

/** Estado de una publicación nueva (sección 8, primeras dos filas). */
export function estadoInicial(p: Pick<PerfilPlaza, 'nivel' | 'verificacion' | 'rol'>): Extract<EstadoPublicacionPlaza, 'pendiente' | 'publicada'> {
  return publicaSinRevision(p) ? 'publicada' : 'pendiente'
}

/** RN-68: en Noticias solo publican administradores, entidades oficiales y reporteros verificados. */
export function puedePublicarEn(seccion: SeccionPlaza, p: Pick<PerfilPlaza, 'verificacion' | 'rol'>): boolean {
  if (seccion !== 'noticia') return true
  return p.rol === 'admin' || p.verificacion === 'entidad' || p.verificacion === 'reportero'
}

/** Secciones en las que puede publicar, en el orden de las pestañas. */
export function seccionesPermitidas(p: Pick<PerfilPlaza, 'verificacion' | 'rol'>): SeccionPlaza[] {
  return (['noticia', 'comunidad', 'mercado'] as const).filter((s) => puedePublicarEn(s, p))
}

/** RN-67 y RN-74: categorías de la sección que puede usar (Promociones solo para negocios verificados). */
export function categoriasPermitidas(seccion: SeccionPlaza, p: Pick<PerfilPlaza, 'verificacion'>) {
  return P.categorias[seccion].filter((c) => !c.soloNegocios || p.verificacion === 'negocio')
}

/**
 * RN-69: nivel después de una aprobación. Con 3 aprobadas y sin sanción vigente pasa a confiable.
 * Nunca baja: la vuelta a nuevo es RN-70 (retiro por un moderador).
 */
export function nivelTrasAprobar(actual: NivelPlaza, aprobadas: number, sanciones: readonly SancionParaNivel[], t: number): NivelPlaza {
  if (actual === 'confiable') return actual
  return aprobadas >= P.aprobadasParaConfiable && !sancionVigente(sanciones, t) ? 'confiable' : 'nuevo'
}

/** Perfil con el que empieza cualquier cuenta en La Plaza. */
export function perfilInicial(autor: PerfilPlaza['autor']): PerfilPlaza {
  return { autor, nivel: 'nuevo', verificacion: 'ninguna', rol: 'usuario', publicacionesAprobadas: 0 }
}
