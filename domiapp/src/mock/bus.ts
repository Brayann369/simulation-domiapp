// Bus de eventos entre pestañas. Cada pestaña simula un teléfono; el bus hace de "tiempo real".
// Los nombres de evento son los que luego tendrá el WebSocket del backend real.
import type { AlertaPlaza } from '@/api/contratos'

export type EventoBus =
  | { tipo: 'db' }
  | { tipo: 'sms'; deviceId: string; celular: string; codigo: string }
  | { tipo: 'sesion:cerrada'; usuarioId: string; deviceId: string; motivo: string }
  | { tipo: 'usuario:actualizado'; usuarioId: string }
  | { tipo: 'bitacora' }
  /** V10 (CU-109): noticia urgente con alerta; cada pestaña mira si es de su municipio. */
  | { tipo: 'plaza:alerta'; alerta: AlertaPlaza }

type Oyente = (e: EventoBus) => void

const oyentes = new Set<Oyente>()
let canal: BroadcastChannel | null = null

function obtenerCanal(): BroadcastChannel | null {
  if (canal || typeof BroadcastChannel === 'undefined') return canal
  canal = new BroadcastChannel('domiapp')
  canal.onmessage = (m: MessageEvent<EventoBus>) => oyentes.forEach((o) => o(m.data))
  return canal
}

/** Emite a esta pestaña y a las demás. */
export function emitir(e: EventoBus): void {
  oyentes.forEach((o) => o(e))
  obtenerCanal()?.postMessage(e)
}

export function escuchar(o: Oyente): () => void {
  obtenerCanal()
  oyentes.add(o)
  return () => oyentes.delete(o)
}
