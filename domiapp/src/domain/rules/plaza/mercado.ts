// V10, La Plaza, Fase 5: el Mercado conectado. Límites de publicaciones activas (RN-72), promociones
// de negocios (RN-74), vencimiento y aviso previo (RN-73), "Pedir que me lo traigan" (CU-102) y la
// privacidad de la dirección del vendedor (RN-88). Funciones puras: los números están en CONFIG.plaza.
import { CONFIG, TIEMPO } from '@/domain/config'
import { claveDia } from '@/domain/rules/rodamiento'
import type { AutorPlaza, EstadoRecogidaPlaza, Lugar, PerfilPlaza, Punto, PublicacionPlaza } from '@/domain/types'

const P = CONFIG.plaza

const mismo = (a: AutorPlaza, b: AutorPlaza) => a.tipo === b.tipo && a.id === b.id

// ---------- RN-72: publicaciones activas en el Mercado ----------

/** Activa = pendiente o publicada (RN-72). */
export function cuentaComoActiva(p: Pick<PublicacionPlaza, 'seccion' | 'estado'>): boolean {
  return p.seccion === 'mercado' && (p.estado === 'pendiente' || p.estado === 'publicada')
}

export function activasEnMercado(pubs: readonly PublicacionPlaza[], autor: AutorPlaza): number {
  return pubs.filter((p) => mismo(p.autor, autor) && cuentaComoActiva(p)).length
}

/** 5 por usuario; 10 para los negocios verificados. */
export function maxActivasMercado(perfil: Pick<PerfilPlaza, 'verificacion'>): number {
  return perfil.verificacion === 'negocio' ? P.maxActivasMercadoNegocio : P.maxActivasMercado
}

/** Mensaje si ya no le cabe otra activa en el Mercado (al publicar o al renovar). */
export function errorLimiteActivas(pubs: readonly PublicacionPlaza[], autor: AutorPlaza, perfil: Pick<PerfilPlaza, 'verificacion'>): string | null {
  const max = maxActivasMercado(perfil)
  if (activasEnMercado(pubs, autor) < max) return null
  return `Ya tienes ${max} publicaciones activas en el Mercado. Marca alguna como vendida o elimínala para publicar otra`
}

// ---------- RN-74: promociones de negocios ----------

export function esPromocion(p: Pick<PublicacionPlaza, 'seccion' | 'categoria'>): boolean {
  return p.seccion === 'comunidad' && p.categoria === 'promociones'
}

/** Promociones que el negocio creó ese día (todas cuentan, aunque después las elimine). */
export function promocionesDelDia(pubs: readonly PublicacionPlaza[], autor: AutorPlaza, dia: string): number {
  return pubs.filter((p) => mismo(p.autor, autor) && esPromocion(p) && claveDia(p.creadaEn) === dia).length
}

export function errorPromocion(pubs: readonly PublicacionPlaza[], autor: AutorPlaza, t: number): string | null {
  if (promocionesDelDia(pubs, autor, claveDia(t)) < P.maxPromocionesDiaNegocio) return null
  return P.maxPromocionesDiaNegocio === 1 ? 'Ya publicaste la promoción de hoy. Mañana puedes publicar otra' : `Ya publicaste las ${P.maxPromocionesDiaNegocio} promociones de hoy`
}

// ---------- RN-73: vencimiento ----------

export function haVencido(p: Pick<PublicacionPlaza, 'seccion' | 'estado' | 'venceEn'>, t: number): boolean {
  return p.seccion === 'mercado' && p.estado === 'publicada' && p.venceEn !== undefined && t >= p.venceEn
}

/** Faltan 3 días o menos y todavía no se avisó. */
export function debeAvisarVencimiento(p: Pick<PublicacionPlaza, 'seccion' | 'estado' | 'venceEn' | 'avisoVencimientoEn'>, t: number): boolean {
  if (p.seccion !== 'mercado' || p.estado !== 'publicada' || p.venceEn === undefined || p.avisoVencimientoEn !== undefined) return false
  return t >= p.venceEn - P.diasAvisoVencimiento * TIEMPO.DIA && t < p.venceEn
}

/** Días que le faltan (redondeado hacia arriba), para el texto "Vence en N días". */
export function diasParaVencer(venceEn: number, t: number): number {
  return Math.max(0, Math.ceil((venceEn - t) / TIEMPO.DIA))
}

// ---------- CU-102: pedir que me lo traigan ----------

/** Mensaje si el comprador no puede pedir que se lo lleven. */
export function errorPedirRecogida(p: Pick<PublicacionPlaza, 'seccion' | 'estado' | 'autor'>, compradorId: string): string | null {
  if (p.seccion !== 'mercado') return 'Solo se piden a domicilio los productos del Mercado'
  if (p.estado !== 'publicada') return 'Esta publicación ya no está disponible'
  if (p.autor.tipo === 'usuario' && p.autor.id === compradorId) return 'Es tu propia publicación'
  if (p.autor.tipo === 'negocio') return 'Este negocio vende por su tienda en DomiApp: pídelo desde allá'
  return null
}

/** Una solicitud sigue en curso mientras espera al vendedor, o confirmada y sin mandado. */
export function recogidaEnCurso(r: { estado: EstadoRecogidaPlaza; servicioId?: string }): boolean {
  return r.estado === 'esperando_vendedor' || (r.estado === 'confirmada' && !r.servicioId)
}

/** El comprador pide el mandado solo con la recogida confirmada y sin mandado todavía. */
export function puedePedirDomicilio(r: { estado: EstadoRecogidaPlaza; servicioId?: string }): boolean {
  return r.estado === 'confirmada' && !r.servicioId
}

// ---------- RN-88: la dirección del vendedor ----------

/**
 * Quién mira el origen de un mandado de La Plaza: el comprador (cliente del mandado), el vendedor, un
 * domiciliario al que le llega la oferta (candidato) o el que la aceptó (asignado).
 */
export type QuienMiraRecogida = 'comprador' | 'vendedor' | 'candidato' | 'asignado'

export function veDireccionVendedor(quien: QuienMiraRecogida): boolean {
  return quien === 'vendedor' || quien === 'asignado'
}

export const TEXTO_DONDE_VENDEDOR = 'Donde el vendedor (La Plaza)'

/** Redondea el punto para que no señale la casa (unos 100 m con 3 decimales). */
export function puntoAproximado(p: Punto): Punto {
  const f = 10 ** P.decimalesPuntoAproximado
  return { lat: Math.round(p.lat * f) / f, lng: Math.round(p.lng * f) / f }
}

/** El origen tal como lo ve cada quien: la dirección completa, o un texto fijo y el punto aproximado. */
export function lugarDelVendedor(real: Lugar, quien: QuienMiraRecogida): Lugar {
  if (veDireccionVendedor(quien)) return real
  return { texto: TEXTO_DONDE_VENDEDOR, punto: puntoAproximado(real.punto) }
}
