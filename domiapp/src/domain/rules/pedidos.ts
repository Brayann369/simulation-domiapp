// V7 (P06): reglas puras de pedidos a negocios y rutas compartidas. Las comparten el servidor
// simulado y las vistas (carrito, detalle del pedido, oferta del domiciliario).
import type { FormaPagoPedido, ItemPedido } from '../types'
import { CONFIG } from '../config'

/** Subtotal del pedido: ítems no faltantes (CU-37 2a). */
export function subtotalPedido(items: Pick<ItemPedido, 'precio' | 'cantidad' | 'faltante'>[]): number {
  return items.reduce((t, i) => (i.faltante ? t : t + i.precio * i.cantidad), 0)
}

/**
 * RN-16: cuánto se transfiere al negocio y cuánto se le paga al domiciliario al recibir.
 * `adelanto` es lo que el domiciliario paga con su dinero en el negocio (solo contraentrega).
 */
export function montosPedido(subtotal: number, domicilio: number, forma: FormaPagoPedido) {
  switch (forma) {
    case 'todo_transferencia':
      return { aTransferir: subtotal + domicilio, aPagarAlDomiciliario: 0, adelanto: 0 }
    case 'pedido_transferencia':
      return { aTransferir: subtotal, aPagarAlDomiciliario: domicilio, adelanto: 0 }
    case 'contraentrega':
      return { aTransferir: 0, aPagarAlDomiciliario: subtotal + domicilio, adelanto: subtotal }
  }
}

/** RN-41: el adelanto del domiciliario pasa del tope; lo resuelven negocio y domiciliario. */
export const adelantoPasaTope = (adelanto: number): boolean => adelanto > CONFIG.adelantoMaximo

/**
 * RN-44: precio fijo por pedido de una ruta compartida = tarifa del trayecto / mínimo + recargo,
 * redondeado a $100. Ejemplo del informe: 18.000 / 4 + 1.500 = 6.000.
 */
export function precioRuta(tarifaTrayecto: number, minimo: number): number {
  const v = tarifaTrayecto / Math.max(1, minimo) + CONFIG.rutaCompartida.recargoPorPedido
  return Math.round(v / 100) * 100
}

/** RN-45 / CU-70: al cierre, la ruta sale solo si completó el mínimo. */
export const rutaCompletaMinimo = (pedidos: number, minimo: number): boolean => pedidos >= minimo

/** ¿El negocio está abierto a esta hora? `abre`/`cierra` en "HH:mm"; admite horarios que pasan la medianoche. */
export function negocioAbierto(abre: string, cierra: string, horaMin: number): boolean {
  const m = (h: string) => {
    const [a, b] = h.split(':').map(Number)
    return (a ?? 0) * 60 + (b ?? 0)
  }
  const a = m(abre)
  const c = m(cierra)
  return a <= c ? horaMin >= a && horaMin < c : horaMin >= a || horaMin < c
}

export const NOMBRE_FORMA_PAGO_PEDIDO: Record<FormaPagoPedido, { titulo: string; detalle: string }> = {
  todo_transferencia: { titulo: 'Transfiero todo al negocio', detalle: 'Pedido + domicilio al negocio' },
  pedido_transferencia: { titulo: 'Transfiero el pedido', detalle: 'El domicilio se lo pagas al domiciliario' },
  contraentrega: { titulo: 'Todo contraentrega', detalle: 'Le pagas todo al domiciliario al recibir' },
}
