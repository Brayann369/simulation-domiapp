// V6: reglas propias de cada tipo de servicio (P05, P07, P08). Funciones puras.
//
// Etapas por tipo (quién valida qué):
// - paquete y acarreo: código de recogida en el origen (al cargar) y de entrega en el destino (al descargar).
// - personas (RN-35): solo código de recogida; en el destino el prestador marca "Llegué" y finaliza.
//   Con un niño (RN-27, CU-34) además debe subir la foto de la entrega; si nadie lo recibe, tras
//   3 min puede devolverlo: el recorrido vuelve al origen y allí sube la foto de la entrega a
//   quien lo envió. Nunca se finaliza sin foto.
// - compras (RN-35): no hay código de recogida; en el lugar de compra marca renglones y sube la
//   factura, que hace pasar a "en camino a entregar"; en el destino valida el código de entrega.
//   RN-15: si las compras pasan de $100.000 se necesita una transferencia acordada (CU-46).
// - pago (RN-36): valida el código de recogida donde el cliente (recoge el dinero) → va al lugar
//   de pago (destino) y marca "Llegué" → sube el recibo → el recorrido vuelve al origen → marca
//   "Llegué" de regreso → valida el código de entrega con el cliente → finaliza.
import { CONFIG } from '@/domain/config'
import type { Prestador, Punto, Servicio, TipoServicio, SubtipoMandado } from '@/domain/types'

type TipoYSubtipo = { tipo: TipoServicio; subtipo?: SubtipoMandado; paraNino?: boolean }

export const esCompras = (s: TipoYSubtipo) => s.tipo === 'mandado' && s.subtipo === 'compras'
export const esPago = (s: TipoYSubtipo) => s.tipo === 'mandado' && s.subtipo === 'pago'
export const esTraslado = (s: TipoYSubtipo) => s.tipo === 'personas'
export const esNino = (s: TipoYSubtipo) => s.tipo === 'personas' && Boolean(s.paraNino)

/** RN-26: llevar personas (y niños) y pagos/consignaciones exigen cliente verificado. */
export function exigeVerificado(s: TipoYSubtipo): boolean {
  return esTraslado(s) || esPago(s)
}

/** RN-12: servicios delicados, solo para domiciliarios responsables elegidos por el cliente (CU-47). */
export function esDelicado(s: TipoYSubtipo): boolean {
  return esNino(s) || esPago(s)
}

/** RN-12: aprobado como responsable por el administrador y con 4,5 estrellas o más. */
export function esResponsable(p: Prestador): boolean {
  return p.rol === 'domiciliario' && p.responsable && p.calificacion >= CONFIG.responsableCalificacionMinima
}

/** Si el tipo usa código de recogida (compras no: la factura lo reemplaza, RN-35). */
export function usaCodigoRecogida(s: TipoYSubtipo): boolean {
  return !esCompras(s)
}

/** Si el tipo usa código de entrega (personas no, RN-35). */
export function usaCodigoEntrega(s: TipoYSubtipo): boolean {
  return !esTraslado(s)
}

/** Va de regreso al origen: niño devuelto o pago con el recibo ya subido. */
export function vaDeRegreso(s: Servicio): boolean {
  return s.estado === 'en_camino_entregar' && (Boolean(s.devolucion) || (esPago(s) && Boolean(s.comprobante)))
}

/** Punto al que va (o en el que está) el prestador en la etapa actual. */
export function puntoObjetivo(s: Servicio): Punto {
  if (s.estado === 'en_camino_entregar' && !vaDeRegreso(s)) return s.destino.punto
  return s.origen.punto
}

/** Qué código toca validar ahora, o null si no toca ninguno. */
export function etapaCodigo(s: Servicio): 'recogida' | 'entrega' | null {
  if (s.estado === 'en_camino_recoger' && s.recogidaValidadaEn === undefined) return usaCodigoRecogida(s) ? 'recogida' : null
  if (s.estado === 'en_camino_entregar' && s.entregaValidadaEn === undefined) {
    if (!usaCodigoEntrega(s)) return null
    // En el pago, la entrega es al volver con el recibo.
    if (esPago(s) && !s.comprobante) return null
    return 'entrega'
  }
  return null
}

/** CU-43 / RN-15: suma de lo comprado. */
export function totalCompras(s: Pick<Servicio, 'listaCompras'>): number {
  return (s.listaCompras ?? []).reduce((t, i) => t + (i.comprado && !i.noHabia ? (i.precio ?? 0) : 0), 0)
}

/** RN-15: el adelanto pasa del tope. */
export function pasaTope(total: number): boolean {
  return total > CONFIG.adelantoMaximo
}

/** Puede subir la factura (compras, en el lugar de compra) o el recibo (pago, en el lugar de pago). */
export function puedeSubirComprobante(s: Servicio): boolean {
  if (s.comprobante || s.llegadaEn === undefined) return false
  if (esCompras(s)) return s.estado === 'en_camino_recoger'
  if (esPago(s)) return s.estado === 'en_camino_entregar' && !vaDeRegreso(s)
  return false
}

/** CU-43: marcar renglones en el lugar de compra, antes de la factura. */
export function puedeEditarCompras(s: Servicio): boolean {
  return esCompras(s) && s.estado === 'en_camino_recoger' && s.llegadaEn !== undefined && !s.comprobante
}

/** CU-34: foto de la entrega del niño, en el destino (o en el origen si lo devolvió). */
export function puedeFotoEntrega(s: Servicio): boolean {
  return esNino(s) && s.estado === 'en_camino_entregar' && s.llegadaEn !== undefined && !s.fotoEntrega
}

/** CU-34 1a: tras 3 min en el destino sin foto, puede devolver al niño (una sola vez). */
export function puedeDevolverNino(s: Servicio, t: number): boolean {
  return (
    esNino(s) &&
    s.estado === 'en_camino_entregar' &&
    s.llegadaEn !== undefined &&
    !s.devolucion &&
    !s.fotoEntrega &&
    t >= s.llegadaEn + CONFIG.tiempos.esperaEntregaNinoMs
  )
}

/** CU-26 por tipo: cuándo se puede finalizar. */
export function puedeFinalizar(s: Servicio): boolean {
  if (s.estado !== 'en_camino_entregar') return false
  if (esTraslado(s)) return s.llegadaEn !== undefined && (!esNino(s) || Boolean(s.fotoEntrega))
  return s.entregaValidadaEn !== undefined
}

/** CU-64: botón de emergencia en traslados en curso (con el prestador en el punto o en camino con la persona). */
export function puedeEmergencia(s: Servicio): boolean {
  if (!esTraslado(s)) return false
  return (s.estado === 'en_camino_recoger' && s.llegadaEn !== undefined) || s.estado === 'en_camino_entregar'
}
