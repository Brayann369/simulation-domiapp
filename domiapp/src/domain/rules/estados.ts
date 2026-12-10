// Máquina de estados del servicio (sección 9 del informe). Toda transición del servidor pasa
// por transicionar(): valida, cambia el estado y deja el evento con hora y actor.
import { ApiError } from '@/api/errores'
import type { ActorServicio, EstadoServicio, EventoServicio, Id, Servicio } from '@/domain/types'

export const TRANSICIONES: Readonly<Record<EstadoServicio, readonly EstadoServicio[]>> = {
  // → cancelado: el pedido o la ruta se cancelaron antes de salir (V7).
  programado: ['buscando', 'cancelado'],
  buscando: ['acordando_precio', 'en_camino_recoger', 'cancelado'],
  acordando_precio: ['en_camino_recoger', 'buscando', 'cancelado'],
  // → buscando: el prestador canceló (CU-67) y se busca otro.
  en_camino_recoger: ['en_camino_entregar', 'buscando', 'cancelado', 'archivado'],
  en_camino_entregar: ['finalizado', 'cancelado', 'archivado'],
  finalizado: [],
  cancelado: [],
  archivado: [],
}

const FINALES: ReadonlySet<EstadoServicio> = new Set(['finalizado', 'cancelado', 'archivado'])
const EN_CURSO: ReadonlySet<EstadoServicio> = new Set(['acordando_precio', 'en_camino_recoger', 'en_camino_entregar'])

/** Con prestador asignado y sin terminar. */
export function enCurso(estado: EstadoServicio): boolean {
  return EN_CURSO.has(estado)
}

/** Terminado: finalizado, cancelado o archivado. */
export function esFinal(estado: EstadoServicio): boolean {
  return FINALES.has(estado)
}

export function puedeTransicionar(de: EstadoServicio, a: EstadoServicio): boolean {
  return TRANSICIONES[de].includes(a)
}

/** Agrega un evento sin cambiar el estado (oferta, llegada, precio propuesto…). */
export function registrarEvento(
  s: Servicio,
  tipo: string,
  actor: ActorServicio,
  en: number,
  detalle?: string,
  prestadorId: Id | undefined = s.prestadorId,
): EventoServicio {
  const ev: EventoServicio = { tipo, en, actor }
  if (detalle !== undefined) ev.detalle = detalle
  if (prestadorId !== undefined) ev.prestadorId = prestadorId
  s.eventos.push(ev)
  return ev
}

/**
 * Cambia el estado si la transición está permitida y agrega el evento. El evento lleva el
 * prestador asignado en ese momento (de ahí sale la compensación de RN-32). Lanza
 * ApiError('no_permitido') si la transición no existe.
 */
export function transicionar(
  s: Servicio,
  a: EstadoServicio,
  actor: ActorServicio,
  en: number,
  tipoEvento: string,
  detalle?: string,
): Servicio {
  if (!puedeTransicionar(s.estado, a))
    throw new ApiError('no_permitido', 'Esa acción ya no se puede hacer con este servicio')
  s.estado = a
  registrarEvento(s, tipoEvento, actor, en, detalle)
  return s
}
