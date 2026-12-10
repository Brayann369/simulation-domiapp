// RN-09, RN-10, RN-34, CU-18: tarifa del servicio. Funciones puras.
// Lo que dice el informe: mínimo $3.500 dentro del pueblo para personas y pedidos; mandados de
// $4.000 a $10.000; acarreos con precio por acordar (desde $12.000); fuera del pueblo, por acordar.
// SUPUESTOS DEL PROTOTIPO (CONFIG.tarifas): la tarifa base cubre 1,5 km de recorrido, cada km
// adicional suma $700 y el valor se redondea a $500 hacia arriba.
// V6: compras suman $1.000 por cada lugar después del primero y $500 por cada 5 renglones; el pago
// o consignación se cobra por la distancia de ida y vuelta (recoge el dinero y vuelve con el
// recibo). Ambos quedan entre $4.000 y $10.000.
import { CONFIG } from '@/domain/config'
import type { SubtipoMandado, TipoServicio } from '@/domain/types'

export interface EntradaTarifa {
  tipo: TipoServicio
  subtipo?: SubtipoMandado
  /** Distancia por calles del origen al destino. */
  distanciaM: number
  fueraDelPueblo: boolean
  /** Compras: lugares donde comprar que indicó el cliente (0 o 1 = sin recargo). */
  lugares?: number
  /** Compras: renglones de la lista. */
  renglones?: number
}

export interface ResultadoTarifa {
  /** null = "por acordar". */
  tarifa: number | null
  motivoPorAcordar?: string
}

const T = CONFIG.tarifas

export const MOTIVO_FUERA_DEL_PUEBLO = 'Fuera del pueblo'
export const MOTIVO_ACARREO = `Por acordar en el chat · desde ${'$'}${CONFIG.tarifas.acarreoDesde.toLocaleString('es-CO')}`

function redondearArriba(v: number): number {
  return Math.ceil(v / T.redondeo) * T.redondeo
}

/** Recargo por los km que pasan de los incluidos. */
function porDistancia(distanciaM: number): number {
  const km = Math.max(0, distanciaM / 1000 - T.kmIncluidos)
  return km * T.porKm
}

/** CU-43: recargo por lugares extra y por tamaño de la lista. */
export function recargoCompras(lugares: number, renglones: number): number {
  return Math.max(0, lugares - 1) * T.porLugarExtra + Math.floor(Math.max(0, renglones) / T.renglonesPorRecargo) * T.porRenglones
}

/** CU-18 */
export function calcularTarifa(e: EntradaTarifa): ResultadoTarifa {
  if (e.fueraDelPueblo) return { tarifa: null, motivoPorAcordar: MOTIVO_FUERA_DEL_PUEBLO }
  if (e.tipo === 'acarreo') return { tarifa: null, motivoPorAcordar: MOTIVO_ACARREO }
  if (e.tipo === 'mandado') {
    let v = T.mandadoMin
    if (e.subtipo === 'pago') v += porDistancia(e.distanciaM * T.factorIdaYVueltaPago)
    else v += porDistancia(e.distanciaM)
    if (e.subtipo === 'compras') v += recargoCompras(e.lugares ?? 0, e.renglones ?? 0)
    return { tarifa: Math.min(T.mandadoMax, Math.max(T.mandadoMin, redondearArriba(v))) }
  }
  return { tarifa: Math.max(T.minimoPueblo, redondearArriba(T.minimoPueblo + porDistancia(e.distanciaM))) }
}

/**
 * Precio que propone el bot prestador cuando la tarifa es por acordar (supuesto del prototipo):
 * la tarifa del pueblo (o $12.000 + km en acarreos) y × 1,5 si es fuera del pueblo.
 */
export function precioSugerido(e: EntradaTarifa): number {
  const base =
    e.tipo === 'acarreo'
      ? redondearArriba(T.acarreoDesde + porDistancia(e.distanciaM))
      : (calcularTarifa({ ...e, fueraDelPueblo: false }).tarifa ?? T.minimoPueblo)
  return e.fueraDelPueblo ? redondearArriba(base * T.factorFueraDelPuebloBot) : base
}
