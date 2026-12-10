// Ayudas de presentación del servicio para la app del cliente.
import type { VistaServicio } from '@/api'
import type { EstadoServicio, Punto, Servicio, TipoServicio, SubtipoMandado } from '@/domain/types'
import { minutosRestantes, posicionEn } from '@/domain/rules/ruta'

export const ESTADO_TEXTO: Record<EstadoServicio, string> = {
  programado: 'Programado',
  buscando: 'Buscando domiciliario',
  acordando_precio: 'Acordando el precio',
  en_camino_recoger: 'Va a recoger',
  en_camino_entregar: 'En camino a entregar',
  finalizado: 'Finalizado',
  cancelado: 'Cancelado',
  archivado: 'En atención al cliente',
}

export const ESTADO_TONO: Record<EstadoServicio, 'neutro' | 'marca' | 'exito' | 'alerta' | 'peligro' | 'info'> = {
  programado: 'info',
  buscando: 'marca',
  acordando_precio: 'alerta',
  en_camino_recoger: 'marca',
  en_camino_entregar: 'marca',
  finalizado: 'exito',
  cancelado: 'neutro',
  archivado: 'alerta',
}

export const terminado = (e: EstadoServicio) => e === 'finalizado' || e === 'cancelado' || e === 'archivado'

/** V7: datos extra para nombrar un pedido a negocio o una ruta compartida (todos opcionales). */
export interface ExtraNombre {
  /** Nombre del negocio del pedido. */
  negocio?: string
  esRutaCompartida?: boolean
}

export function nombreServicio(
  tipo: TipoServicio,
  subtipo?: SubtipoMandado,
  paraNino?: boolean,
  extra?: ExtraNombre,
): { emoji: string; texto: string } {
  if (tipo === 'mandado') {
    if (subtipo === 'compras') return { emoji: '🛒', texto: 'Mandado de compras' }
    if (subtipo === 'pago') return { emoji: '🧾', texto: 'Pago o consignación' }
    return { emoji: '📦', texto: 'Paquete' }
  }
  if (tipo === 'personas') return paraNino ? { emoji: '🧒', texto: 'Traslado de un niño' } : { emoji: '🏍️', texto: 'Traslado' }
  if (tipo === 'pedido') {
    const texto = extra?.negocio ? `Pedido de ${extra.negocio}` : 'Pedido a un negocio'
    if (extra?.esRutaCompartida) return { emoji: '🚐', texto: `${texto} · ruta compartida` }
    return { emoji: '🛍️', texto }
  }
  return { emoji: '🚚', texto: 'Acarreo' }
}

/** Nombre y emoji de un servicio visto por el cliente, con el negocio y la ruta si es un pedido (V7). */
export function nombreDeVista(v: VistaServicio): { emoji: string; texto: string } {
  const s = v.servicio
  return nombreServicio(s.tipo, s.subtipo, s.paraNino, {
    negocio: v.pedido?.negocio.nombre,
    esRutaCompartida: !!s.esRutaCompartida,
  })
}

// ---------- V6: tipos que el cliente puede pedir (ruta /c/pedir/:tipo) ----------

export type TipoPedido = 'paquete' | 'llevarme' | 'compras' | 'pago' | 'acarreo'

export interface InfoPedido {
  titulo: string
  emoji: string
  tipo: TipoServicio
  subtipo?: SubtipoMandado
  /** RN-26: exige cliente verificado. */
  verificado: boolean
}

export const PEDIDOS: Record<TipoPedido, InfoPedido> = {
  llevarme: { titulo: 'Llevarme', emoji: '🏍️', tipo: 'personas', verificado: true },
  paquete: { titulo: 'Recoger un paquete', emoji: '📦', tipo: 'mandado', subtipo: 'paquete', verificado: false },
  compras: { titulo: 'Mandado de compras', emoji: '🛒', tipo: 'mandado', subtipo: 'compras', verificado: false },
  pago: { titulo: 'Pago o consignación', emoji: '🧾', tipo: 'mandado', subtipo: 'pago', verificado: true },
  acarreo: { titulo: 'Acarreo', emoji: '🚚', tipo: 'acarreo', verificado: false },
}

export const esTipoPedido = (x: string): x is TipoPedido => x in PEDIDOS

/** Tipo de pedido de un servicio ya creado ('paquete' si es un tipo que el cliente no pide desde aquí). */
export function tipoPedidoDe(s: Pick<Servicio, 'tipo' | 'subtipo'>): TipoPedido {
  if (s.tipo === 'personas') return 'llevarme'
  if (s.tipo === 'acarreo') return 'acarreo'
  if (s.tipo === 'mandado' && (s.subtipo === 'compras' || s.subtipo === 'pago')) return s.subtipo
  return 'paquete'
}

export const TAMANO_CARGA = {
  pequeno: { texto: 'Pequeño', detalle: 'Cabe en un motocarro' },
  mediano: { texto: 'Mediano', detalle: 'Unos muebles, varios bultos' },
  grande: { texto: 'Grande', detalle: 'Trasteo o carga pesada' },
} as const

/** "1,2 km" o "350 m". */
export function distanciaTexto(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`
}

/**
 * CU-47 3a: nombres de los responsables que el cliente ha visto en esta sesión, para decir
 * "<nombre> no pudo tomar el servicio" (el servidor no devuelve al prestador mientras no acepte).
 */
export const nombresResponsables = new Map<string, string>()

/** Posición del prestador ahora (animada con el reloj simulado, sin pedir nada al servidor). */
export function posicionPrestador(v: VistaServicio, t: number): Punto | undefined {
  if (v.recorrido) {
    try {
      return posicionEn(v.recorrido, t)
    } catch {
      return v.recorrido.desde
    }
  }
  return v.posicionPrestador
}

/** Minutos que le faltan al prestador para llegar, o null si no hay trayecto. */
export function minutosParaLlegar(v: VistaServicio, t: number): number | null {
  if (!v.recorrido) return null
  try {
    return minutosRestantes(v.recorrido, t)
  } catch {
    return null
  }
}

/** Hora del primer evento de ese tipo. */
export function horaEvento(s: Servicio, tipo: string): number | undefined {
  return s.eventos.find((e) => e.tipo === tipo)?.en
}

/** Instante del último evento de ese tipo. */
export function ultimoEvento(s: Servicio, tipo: string): number | undefined {
  let ultimo: number | undefined
  for (const e of s.eventos) if (e.tipo === tipo && (ultimo === undefined || e.en > ultimo)) ultimo = e.en
  return ultimo
}

const dos = (n: number) => String(n).padStart(2, '0')

/** 4:32 (redondea hacia arriba para no mostrar 0:00 antes de tiempo). */
export function mmss(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${dos(s % 60)}`
}
