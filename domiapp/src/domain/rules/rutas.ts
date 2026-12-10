// V7 (CU-69, CU-70, RN-43 a RN-47): reglas puras para armar rutas compartidas. Las usa el seed y
// el Temporizador del servidor simulado.
import { CONFIG } from '../config'
import type { ItemPedido, Pedido, Producto, Punto, RutaCompartida } from '../types'
import { precioRuta, subtotalPedido } from './pedidos'
import { distanciaM } from './geo'

/** Plantilla de una ruta que un negocio ofrece todos los días. */
export interface PlantillaRuta {
  negocioId: string
  origenMunicipioId: string
  destinoMunicipioId: string
  /** Hora de salida "HH:mm". */
  sale: string
}

/** RN-44: tarifa del trayecto entre dos municipios (en cualquier sentido). */
export function tarifaEntreMunicipios(a: string, b: string): number | undefined {
  return CONFIG.rutaCompartida.tarifasEntreMunicipios.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))?.tarifa
}

/** Instante de "HH:mm" en el día de t, más `dias` días. */
export function salidaDelDia(t: number, hhmm: string, dias = 0): number {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date(t)
  d.setDate(d.getDate() + dias)
  d.setHours(h ?? 0, m ?? 0, 0, 0)
  return d.getTime()
}

/** Próxima salida en la que todavía se puede pedir (hoy si no ha cerrado; si no, mañana). */
export function proximaSalida(t: number, hhmm: string): number {
  const hoy = salidaDelDia(t, hhmm)
  return t < hoy - CONFIG.rutaCompartida.cierreAntesDeSalirMs ? hoy : salidaDelDia(t, hhmm, 1)
}

/** Ruta nueva, abierta, con el precio fijo de RN-44. */
export function armarRuta(id: string, p: PlantillaRuta, saleEn: number): RutaCompartida {
  const tarifa = tarifaEntreMunicipios(p.origenMunicipioId, p.destinoMunicipioId) ?? 0
  const minimo = CONFIG.rutaCompartida.minimoPorDefecto
  return {
    id,
    negocioId: p.negocioId,
    origenMunicipioId: p.origenMunicipioId,
    destinoMunicipioId: p.destinoMunicipioId,
    saleEn,
    cierraEn: saleEn - CONFIG.rutaCompartida.cierreAntesDeSalirMs,
    cupos: CONFIG.rutaCompartida.cuposPorDefecto,
    minimo,
    precioPorPedido: precioRuta(tarifa, minimo),
    pedidos: [],
    estado: 'abierta',
  }
}

/**
 * CU-70 2a (supuesto del prototipo): sin el mínimo, el negocio propone repartir el trayecto entre
 * los pedidos que sí hay: tarifa / pedidos + recargo. Nunca menos que el precio original.
 */
export function precioSinMinimo(r: Pick<RutaCompartida, 'origenMunicipioId' | 'destinoMunicipioId' | 'precioPorPedido'>, pedidos: number): number {
  const tarifa = tarifaEntreMunicipios(r.origenMunicipioId, r.destinoMunicipioId) ?? 0
  return Math.max(r.precioPorPedido, precioRuta(tarifa, Math.max(1, pedidos)))
}

/** Orden de las paradas: siempre la más cercana al punto donde va el domiciliario. */
export function ordenarParadas<T extends { destino?: { punto: Punto } }>(desde: Punto, pedidos: T[]): T[] {
  const quedan = [...pedidos]
  const orden: T[] = []
  let aqui = desde
  while (quedan.length) {
    quedan.sort((a, b) => distanciaM(aqui, a.destino!.punto) - distanciaM(aqui, b.destino!.punto))
    const sig = quedan.shift()!
    orden.push(sig)
    aqui = sig.destino!.punto
  }
  return orden
}

/** Pedido de un cliente bot ya tomado en una ruta (seed y relleno de rutas): listo, contraentrega. */
export function armarPedidoEnRuta(o: {
  id: string
  ruta: RutaCompartida
  clienteId: string
  productos: Producto[]
  destino: { texto: string; punto: Punto }
  rand: () => number
  t: number
}): Pedido {
  const cuantos = 1 + Math.floor(o.rand() * 2)
  const usados = new Set<number>()
  const items: ItemPedido[] = []
  for (let k = 0; k < cuantos && o.productos.length; k++) {
    let i = Math.floor(o.rand() * o.productos.length)
    while (usados.has(i) && usados.size < o.productos.length) i = (i + 1) % o.productos.length
    usados.add(i)
    const pr = o.productos[i]!
    items.push({ id: `it${k + 1}`, productoId: pr.id, nombre: pr.nombre, precio: pr.precio, cantidad: 1 + Math.floor(o.rand() * 2) })
  }
  const subtotal = subtotalPedido(items)
  const domicilio = o.ruta.precioPorPedido
  return {
    id: o.id,
    negocioId: o.ruta.negocioId,
    clienteId: o.clienteId,
    items,
    subtotal,
    domicilio,
    total: subtotal + domicilio,
    destino: { texto: o.destino.texto, punto: { ...o.destino.punto } },
    formaPago: 'contraentrega',
    estado: 'preparando',
    rutaId: o.ruta.id,
    creadoEn: o.t,
    actualizadoEn: o.t,
  }
}
