// Textos cortos que comparten las pantallas del servicio del prestador.
import type { OfertaServicio, VistaServicio } from '@/api'
import type { EstadoServicio, FormaPago, Servicio, SubtipoMandado, TipoServicio } from '@/domain/types'
import { dinero } from '@/domain/formato'

const TIPO: Record<TipoServicio, string> = {
  personas: 'Llevar a una persona',
  pedido: 'Pedido a negocio',
  mandado: 'Mandado',
  acarreo: 'Acarreo',
}
const SUBTIPO: Record<SubtipoMandado, string> = {
  paquete: 'Recoger un paquete',
  compras: 'Mandado de compras',
  pago: 'Pago o consignación',
}

export function nombreTipo(tipo: TipoServicio, subtipo?: SubtipoMandado, paraNino?: boolean): string {
  if (tipo === 'personas' && paraNino) return 'Traslado de un niño'
  return tipo === 'mandado' && subtipo ? SUBTIPO[subtipo] : TIPO[tipo]
}

/** Lo mínimo para nombrar un servicio u oferta. */
export interface ClaseServicio {
  tipo: TipoServicio
  subtipo?: SubtipoMandado
  paraNino?: boolean
  // --- V7 (opcionales: el servidor puede no mandarlos aún) ---
  /** Nombre del negocio de un pedido (CU-40). */
  negocio?: string
  /** Ruta compartida con varias entregas (CU-71). */
  esRutaCompartida?: boolean
  /** Número de entregas de la ruta. */
  numEntregas?: number
}

/** Clase de una oferta, con el negocio y la ruta (V7). */
export function claseDeOferta(o: OfertaServicio): ClaseServicio {
  return {
    tipo: o.tipo,
    subtipo: o.subtipo,
    paraNino: o.paraNino,
    negocio: o.pedido?.negocio,
    esRutaCompartida: !!o.ruta,
    numEntregas: o.ruta?.entregas,
  }
}

/** Clase de un servicio visto por el prestador, con el negocio y la ruta (V7). */
export function claseDeVista(v: VistaServicio): ClaseServicio {
  const s = v.servicio
  return {
    tipo: s.tipo,
    subtipo: s.subtipo,
    paraNino: s.paraNino,
    negocio: v.pedido?.negocio.nombre,
    esRutaCompartida: !!s.esRutaCompartida,
    numEntregas: v.entregas?.length ?? s.entregas?.length,
  }
}

/** "4 entregas" · "1 entrega" */
export const textoEntregas = (n: number) => `${n} ${n === 1 ? 'entrega' : 'entregas'}`

/** "Traslado de un niño", "Mandado de compras", "Pedido de Empanadas Doña Rosa", "Ruta compartida · 4 entregas"… */
export function nombreDe(x: ClaseServicio): string {
  if (x.tipo === 'pedido') {
    if (x.esRutaCompartida) return x.numEntregas ? `Ruta compartida · ${textoEntregas(x.numEntregas)}` : 'Ruta compartida'
    return x.negocio ? `Pedido de ${x.negocio}` : TIPO.pedido
  }
  return nombreTipo(x.tipo, x.subtipo, x.paraNino)
}

const EMOJI_SUBTIPO: Record<SubtipoMandado, string> = { paquete: '📦', compras: '🛒', pago: '🧾' }

/** Ícono por tipo y subtipo. */
export function emojiDe(x: ClaseServicio): string {
  if (x.tipo === 'personas' && x.paraNino) return '🧒'
  if (x.tipo === 'pedido' && x.esRutaCompartida) return '🚐'
  if (x.tipo === 'mandado' && x.subtipo) return EMOJI_SUBTIPO[x.subtipo]
  return EMOJI_TIPO[x.tipo]
}

/** Qué significa el punto A y el punto B en cada servicio. */
export function etiquetasPuntos(x: ClaseServicio): { a: string; b: string } {
  if (x.tipo === 'personas') return { a: x.paraNino ? 'Recoger al niño' : 'Recoger al pasajero', b: 'Llevar a' }
  if (x.tipo === 'acarreo') return { a: 'Cargar', b: 'Descargar' }
  if (x.tipo === 'pedido') return { a: 'Recoger en el negocio', b: x.esRutaCompartida ? 'Entregas' : 'Entregar al cliente' }
  if (x.tipo === 'mandado' && x.subtipo === 'compras') return { a: 'Comprar en', b: 'Entregar' }
  if (x.tipo === 'mandado' && x.subtipo === 'pago') return { a: 'Recoger el dinero', b: 'Pagar en' }
  return { a: 'Recoger', b: 'Entregar' }
}

export const NOMBRE_TAMANO: Record<'pequeno' | 'mediano' | 'grande', string> = {
  pequeno: 'Pequeña',
  mediano: 'Mediana',
  grande: 'Grande',
}

/** Ícono por tipo (sin subtipo). Prefiere emojiDe(). */
export const EMOJI_TIPO: Record<TipoServicio, string> = {
  personas: '🧍',
  pedido: '🛍️',
  mandado: '📦',
  acarreo: '🚚',
}

export const NOMBRE_ESTADO: Record<EstadoServicio, string> = {
  programado: 'Programado',
  buscando: 'Buscando prestador',
  acordando_precio: 'Acordando precio',
  en_camino_recoger: 'En camino a recoger',
  en_camino_entregar: 'En camino a entregar',
  finalizado: 'Finalizado',
  cancelado: 'Cancelado',
  archivado: 'Caso archivado',
}

export const TONO_ESTADO: Record<EstadoServicio, 'neutro' | 'marca' | 'exito' | 'alerta' | 'peligro' | 'info'> = {
  programado: 'info',
  buscando: 'info',
  acordando_precio: 'alerta',
  en_camino_recoger: 'marca',
  en_camino_entregar: 'marca',
  finalizado: 'exito',
  cancelado: 'neutro',
  archivado: 'peligro',
}

export const ESTADOS_FINALES: readonly EstadoServicio[] = ['finalizado', 'cancelado', 'archivado']
export const esFinal = (e: EstadoServicio) => ESTADOS_FINALES.includes(e)

export const NOMBRE_PAGO: Record<FormaPago, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  directo: 'Efectivo o transferencia',
}

/** 850 m · 2,3 km */
export function distancia(m: number): string {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`
  return `${(m / 1000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} km`
}

/** Valor del servicio: tarifa fija, precio acordado o null si sigue por acordar. */
export function valorDe(s: Servicio): number | null {
  return s.tarifa ?? s.precioPropuesto ?? null
}

export function textoValor(s: Servicio): string {
  const v = valorDe(s)
  return v == null ? 'Por acordar' : dinero(v)
}
