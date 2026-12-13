// V10, La Plaza (Fase 4): noticias urgentes, alertas y fijadas (CU-108, CU-109; RN-75, RN-76).
// Funciones puras: reciben el instante del reloj simulado y nunca lo leen por su cuenta.
import { CONFIG, TIEMPO } from '@/domain/config'
import { claveDia } from '@/domain/rules/rodamiento'
import type { PerfilPlaza, PublicacionPlaza } from '@/domain/types'
import { fijadaVigente } from './feed'

const P = CONFIG.plaza

type ParaAlerta = Pick<PublicacionPlaza, 'municipioId' | 'alertaEnviadaEn'>
type ParaFijar = Pick<PublicacionPlaza, 'id' | 'estado' | 'municipioId' | 'seccion' | 'fijadaHasta' | 'urgente' | 'publicadaEn'>

/** Sección 3: marcan urgente las entidades oficiales y el administrador (el reportero y el moderador no). */
export function puedeMarcarUrgente(p: Pick<PerfilPlaza, 'verificacion' | 'rol'>): boolean {
  return p.rol === 'admin' || p.verificacion === 'entidad'
}

/** Sección 3: fijar y quitar fijadas es del administrador. */
export function puedeFijar(p: Pick<PerfilPlaza, 'rol'>): boolean {
  return p.rol === 'admin'
}

/** RN-75: alertas que ya salieron hoy (día del reloj simulado) en el municipio. */
export function alertasDelDia(pubs: readonly ParaAlerta[], municipioId: string, t: number): number {
  const hoy = claveDia(t)
  return pubs.filter((p) => p.municipioId === municipioId && p.alertaEnviadaEn !== undefined && claveDia(p.alertaEnviadaEn) === hoy).length
}

/** RN-75: máximo 2 alertas por municipio al día. */
export function hayCupoAlerta(pubs: readonly ParaAlerta[], municipioId: string, t: number): boolean {
  return alertasDelDia(pubs, municipioId, t) < P.maxAlertasDiaMunicipio
}

/** RN-75: una urgente queda fijada 6 horas (o más, si ya estaba fijada por más tiempo). */
export function fijadaHastaUrgente(actual: number | undefined, t: number): number {
  return Math.max(actual ?? 0, t + P.horasFijadaUrgente * TIEMPO.HORA)
}

/** Fijadas vigentes de la pestaña y el municipio de `p`, sin contar a `p`. */
export function otrasFijadas<X extends ParaFijar>(pubs: readonly X[], p: ParaFijar, t: number): X[] {
  return pubs.filter((x) => x.id !== p.id && x.estado === 'publicada' && x.municipioId === p.municipioId && x.seccion === p.seccion && fijadaVigente(x, t))
}

/** RN-76: error al fijar a mano, o null. Las urgentes no pasan por aquí (ver `fijadaADesplazar`). */
export function errorFijar(pubs: readonly ParaFijar[], p: ParaFijar, horas: number, t: number): string | null {
  if (p.estado !== 'publicada') return 'Solo se fija una publicación que está en La Plaza'
  if (!Number.isFinite(horas) || horas <= 0) return 'Elige por cuántas horas la fijas'
  if (!fijadaVigente(p, t) && otrasFijadas(pubs, p, t).length >= P.maxFijadasPorPestana)
    return `Ya hay ${P.maxFijadasPorPestana} fijadas en esta pestaña. Quita una antes de fijar otra`
  return null
}

/**
 * RN-75 y RN-76 juntas: una urgente siempre se fija. Si la pestaña ya tiene 3 fijadas, se quita la que
 * vence primero entre las que no son urgentes (si todas lo son, la que vence primero). Devuelve su id, o
 * undefined si hay cupo o la urgente ya estaba fijada.
 */
export function fijadaADesplazar(pubs: readonly ParaFijar[], urgente: ParaFijar, t: number): string | undefined {
  if (fijadaVigente(urgente, t)) return undefined
  const otras = otrasFijadas(pubs, urgente, t)
  if (otras.length < P.maxFijadasPorPestana) return undefined
  const porVencer = (a: ParaFijar, b: ParaFijar) => (a.fijadaHasta ?? 0) - (b.fijadaHasta ?? 0) || (a.id < b.id ? -1 : 1)
  const candidatas = otras.some((x) => !x.urgente) ? otras.filter((x) => !x.urgente) : otras
  return [...candidatas].sort(porVencer)[0]?.id
}

/** Error al marcar urgente una publicación que ya existe, o null. */
export function errorUrgente(p: Pick<PublicacionPlaza, 'seccion' | 'estado' | 'urgente'>): string | null {
  if (p.seccion !== 'noticia') return 'Solo una noticia se marca como urgente'
  if (p.estado !== 'publicada') return 'Solo se marca urgente una noticia que está en La Plaza'
  if (p.urgente) return 'Esta noticia ya es urgente'
  return null
}
