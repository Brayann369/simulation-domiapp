// V9, Trabajos: quién aparece en búsquedas y recomendaciones y en qué orden (RN-50, RN-53, RN-54,
// RN-55; decisiones 8 y 9 del plan). Funciones puras.
import dayjs from 'dayjs'
import { CONFIG } from '@/domain/config'
import type { Oficio } from '@/domain/types'

const T = CONFIG.trabajos

/** Lo que el orden necesita saber de un trabajador. Las cifras las calcula el servidor. */
export interface TrabajadorParaOrden {
  id: string
  municipioBaseId: string
  municipios: readonly string[]
  disponibleHasta?: number
  /** Promedio de estrellas de sus reseñas (0 si no tiene). */
  estrellas: number
  totalResenas: number
  /** RN-60: trabajos confirmados por los dos. */
  trabajosConfirmados: number
  /** Mediana de minutos hasta su primer mensaje en los chats de Trabajos. Sin datos = undefined. */
  respuestaMin?: number
}

/** RN-54: medianoche del día de `t` (cuando se apaga "Disponible hoy"). */
export function medianocheDe(t: number): number {
  return dayjs(t).add(1, 'day').startOf('day').valueOf()
}

export function disponibleHoy(disponibleHasta: number | undefined, t: number): boolean {
  return disponibleHasta !== undefined && t < disponibleHasta
}

/** RN-55: con menos de 3 trabajos confirmados (provisional) cuenta como nuevo. */
export function esNuevo(trabajosConfirmados: number): boolean {
  return trabajosConfirmados < T.trabajosParaDejarDeSerNuevo
}

/** Decisión 9: municipios vecinos. */
export function municipiosCercanosDe(municipioId: string): readonly string[] {
  return T.municipiosCercanos[municipioId] ?? []
}

/** Municipios a los que va: el base y los que marcó (RN-53). */
export function municipiosQueAtiende(t: Pick<TrabajadorParaOrden, 'municipioBaseId' | 'municipios'>): string[] {
  return [...new Set([t.municipioBaseId, ...t.municipios])]
}

/**
 * RN-53: 'propio' si su municipio base es el del usuario; 'cercano' si vive en otro y marcó que va
 * al del usuario; null si no va. Con `ampliado` (CU-79 1a, decisión 10) también cuenta como cercano
 * quien vive en un municipio vecino aunque no lo haya marcado.
 */
export function relacionConMunicipio(
  t: Pick<TrabajadorParaOrden, 'municipioBaseId' | 'municipios'>,
  municipioId: string,
  ampliado = false,
): 'propio' | 'cercano' | null {
  if (t.municipioBaseId === municipioId) return 'propio'
  if (t.municipios.includes(municipioId)) return 'cercano'
  if (ampliado && municipiosCercanosDe(municipioId).includes(t.municipioBaseId)) return 'cercano'
  return null
}

/** Lo que decide si un trabajador se ve en un oficio (RN-50, RN-63, RN-64). */
export interface EstadoVisibilidad {
  perfilActivo: boolean
  cuentaActiva: boolean
  oculto: boolean
  /** Nivel verificado: cliente con CU-02 aprobado, o prestador con la selfie aprobada. */
  verificado: boolean
  /** El oficio es de la lista (no un "Otro" pendiente). */
  oficioAprobado: boolean
}

/** RN-50: ¿aparece en búsquedas y recomendaciones de este oficio? */
export function visibleEnOficio(e: EstadoVisibilidad, oficio: Pick<Oficio, 'activo' | 'exigeVerificado'>): boolean {
  if (!e.perfilActivo || !e.cuentaActiva || e.oculto || !e.oficioAprobado || !oficio.activo) return false
  return !oficio.exigeVerificado || e.verificado
}

/** Estrellas con un promedio previo: quien tiene una sola reseña de 5 no le gana a quien tiene veinte de 4,8. */
export function estrellasAjustadas(estrellas: number, total: number): number {
  const { promedio, peso } = T.orden.estrellasPrevias
  return (estrellas * total + promedio * peso) / (total + peso)
}

/** De 0 a 1: más alto cuanto más rápido responde. */
export function puntajeRespuesta(respuestaMin: number | undefined): number {
  const o = T.orden
  if (respuestaMin === undefined) return o.respuestaNeutra
  const r = 1 - (respuestaMin - o.respuestaRapidaMin) / (o.respuestaLentaMin - o.respuestaRapidaMin)
  return Math.min(1, Math.max(0, r))
}

/** RN-55 (decisión 8): cercanía, estrellas y rapidez para responder, de 0 a 1. */
export function puntaje(t: TrabajadorParaOrden, municipioId: string): number {
  const o = T.orden
  const rel = relacionConMunicipio(t, municipioId)
  const cercania = rel === 'propio' ? o.cercaniaPropio : rel === 'cercano' ? o.cercaniaCercano : 0
  return (
    o.pesos.cercania * cercania +
    o.pesos.estrellas * (estrellasAjustadas(t.estrellas, t.totalResenas) / 5) +
    o.pesos.respuesta * puntajeRespuesta(t.respuestaMin)
  )
}

/**
 * RN-55: deja a los nuevos en los puestos reservados (3 y 6, provisional) si no llegaron a ellos
 * por su puntaje. Los demás conservan su orden.
 */
export function reservarPuestosNuevos<X extends TrabajadorParaOrden>(ordenados: readonly X[], puestos: readonly number[] = T.orden.puestosNuevos): X[] {
  const pendientes = [...ordenados]
  const r: X[] = []
  while (pendientes.length) {
    const puesto = r.length + 1
    const i = puestos.includes(puesto) ? pendientes.findIndex((x) => esNuevo(x.trabajosConfirmados)) : -1
    r.push(pendientes.splice(i >= 0 ? i : 0, 1)[0]!)
  }
  return r
}

/**
 * RN-54 y RN-55 (decisión 8): primero el bloque de los disponibles hoy y después el de los demás.
 * Dentro de cada bloque, por puntaje y con los puestos reservados para nuevos.
 */
export function ordenarTrabajadores<X extends TrabajadorParaOrden>(lista: readonly X[], municipioId: string, t: number): X[] {
  const porPuntaje = (a: X, b: X) => puntaje(b, municipioId) - puntaje(a, municipioId) || a.id.localeCompare(b.id)
  const disponibles = lista.filter((x) => disponibleHoy(x.disponibleHasta, t)).sort(porPuntaje)
  const demas = lista.filter((x) => !disponibleHoy(x.disponibleHasta, t)).sort(porPuntaje)
  return [...reservarPuestosNuevos(disponibles), ...reservarPuestosNuevos(demas)]
}

/** RN-53: los del municipio del usuario y, aparte, los "Cercanos", cada lista ya ordenada. */
export function separarPorCercania<X extends TrabajadorParaOrden>(lista: readonly X[], municipioId: string, t: number): { propios: X[]; cercanos: X[] } {
  const de = (rel: 'propio' | 'cercano') => lista.filter((x) => relacionConMunicipio(x, municipioId) === rel)
  return {
    propios: ordenarTrabajadores(de('propio'), municipioId, t),
    cercanos: ordenarTrabajadores(de('cercano'), municipioId, t),
  }
}
