// V8: crea notificaciones dentro de una escritura (mutar/escribir). Sin dependencias del núcleo,
// para que lo usen nucleo.ts, pedidosNucleo.ts, rodamiento.ts, admin.ts y moderación sin ciclos.
import type { Notificacion, PreferenciasNotificacion } from '@/api/contratos'
import type { Servicio } from '@/domain/types'
import { nuevoId, type DB } from '../db'

export const MAXIMO_NOTIFICACIONES = 50
export const PREFERENCIAS_POR_DEFECTO: PreferenciasNotificacion = { sonido: true, vibracion: true }

export type NuevaNotificacion = Omit<Notificacion, 'id' | 'en' | 'leida'>

/** Agrega la notificación al inicio de la lista del usuario y recorta a 50. */
export function notificar(db: DB, usuarioId: string | undefined, n: NuevaNotificacion, t: number): void {
  if (!usuarioId) return
  db.notificaciones ??= {}
  const lista = (db.notificaciones[usuarioId] ??= [])
  lista.unshift({ id: nuevoId('n'), en: t, leida: false, ...n })
  if (lista.length > MAXIMO_NOTIFICACIONES) lista.length = MAXIMO_NOTIFICACIONES
}

/** Pantalla del servicio según quién la mira (y la del pedido si el cliente pidió a un negocio). */
export function irAServicio(s: Servicio, lado: 'cliente' | 'prestador', pedidoId?: string): NonNullable<Notificacion['ir']> {
  if (lado === 'cliente' && (pedidoId ?? s.pedidoId)) return { name: 'c-pedido', params: { id: (pedidoId ?? s.pedidoId)! } }
  return { name: lado === 'cliente' ? 'c-servicio' : 'p-servicio', params: { id: s.id } }
}

/**
 * Notifica a los clientes de un servicio: el dueño, o en una ruta compartida cada cliente con su
 * pedido (o solo el de la parada indicada).
 */
export function notificarClientes(db: DB, s: Servicio, n: Omit<NuevaNotificacion, 'ir'>, t: number, parada?: number): void {
  if (s.entregas?.length) {
    const entregas = parada === undefined ? s.entregas : [s.entregas[parada]].filter((e) => e !== undefined)
    for (const e of entregas) notificar(db, e.clienteId, { ...n, ir: irAServicio(s, 'cliente', e.pedidoId) }, t)
    return
  }
  notificar(db, s.clienteId, { ...n, ir: irAServicio(s, 'cliente') }, t)
}
