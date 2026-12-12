// "Acarreo" del Diseño 2: el cliente elige vehículo (o pide consejo), explica la carga con texto, foto,
// video o audio, y la descarga es opcional. El conductor ve el resumen en el chat y, mientras acuerdan
// el precio, puede retirarse sin castigo. Funciones puras.
import type { CargaAcarreo, Servicio, TipoServicio, TipoVehiculo, VehiculoCarga } from '@/domain/types'

/** Destino de un acarreo sin descarga: se acuerda por el chat. */
export const DESCARGA_POR_DEFINIR = 'Donde diga el cliente'
export const MAXIMO_QUE_ES = 120

export interface InfoVehiculoCarga {
  nombre: string
  capacidad: string
  ejemplo: string
}

/** Del más pequeño al más grande: el orden importa para ofrecer uno más grande si no hay. */
export const VEHICULOS_CARGA: readonly VehiculoCarga[] = ['motocarro_carga', 'camioneta', 'camion', 'camion_grande']

/** Capacidades aproximadas, para orientar al cliente. */
export const INFO_VEHICULO_CARGA: Record<VehiculoCarga, InfoVehiculoCarga> = {
  motocarro_carga: { nombre: 'Motocarguero', capacidad: 'Hasta 500 kg', ejemplo: 'Unos bultos, una nevera o una lavadora' },
  camioneta: { nombre: 'Camioneta de estacas', capacidad: 'Hasta 1 tonelada', ejemplo: 'Como una LUV 2300: muebles y electrodomésticos' },
  camion: { nombre: 'Turbo sencilla', capacidad: 'Hasta 4 toneladas', ejemplo: 'Media mudanza o materiales de obra' },
  camion_grande: { nombre: 'Camión', capacidad: 'Hasta 8 toneladas', ejemplo: 'Mudanza completa o carga pesada' },
}

export const RAPIDAS_ACARREO = ['Mudanza', 'Nevera', 'Muebles', 'Colchón', 'Bultos', 'Materiales', 'Escombros']

export function esVehiculoCarga(v: unknown): v is VehiculoCarga {
  return typeof v === 'string' && (VEHICULOS_CARGA as readonly string[]).includes(v)
}

/** Acarreo pedido con el Diseño 2. Los del Diseño 1 no traen `vehiculo` y siguen como siempre. */
export function conCargaDetallada(t: { tipo: TipoServicio; carga?: Pick<CargaAcarreo, 'vehiculo'> }): boolean {
  return t.tipo === 'acarreo' && t.carga?.vehiculo !== undefined
}

/** Con qué explicó la carga: texto, foto, video o audio. */
export function cargaExplicada(c: Pick<CargaAcarreo, 'descripcion' | 'referencia'>): boolean {
  const r = c.referencia
  return Boolean(c.descripcion?.trim() || r?.texto?.trim() || r?.foto || r?.video || r?.audio)
}

/**
 * Orden para ofrecer un acarreo según el vehículo pedido: 0 el mismo, luego los más grandes (el más
 * cercano en tamaño primero) y al final los más pequeños. Sin vehículo o "No sé", todos valen igual.
 */
export function ajusteVehiculo(tipo: TipoVehiculo, pedido?: CargaAcarreo['vehiculo']): number {
  if (!pedido || pedido === 'no_se') return 0
  const i = VEHICULOS_CARGA.indexOf(pedido)
  const j = (VEHICULOS_CARGA as readonly string[]).indexOf(tipo)
  if (j < 0) return VEHICULOS_CARGA.length * 2
  return j >= i ? j - i : VEHICULOS_CARGA.length + (i - j)
}

/** Nombre del vehículo para el cliente; acepta cualquier tipo (los de domiciliario se dicen en minúscula). */
function nombreDe(tipo: string): string {
  return esVehiculoCarga(tipo) ? INFO_VEHICULO_CARGA[tipo].nombre.toLowerCase() : tipo
}

/** Aviso cuando el conductor que aceptó no tiene el vehículo pedido. */
export function avisoOtroVehiculo(pedido: CargaAcarreo['vehiculo'], real: string): string | null {
  if (!pedido || pedido === 'no_se' || pedido === real) return null
  const grande = (VEHICULOS_CARGA as readonly string[]).indexOf(real) > VEHICULOS_CARGA.indexOf(pedido)
  return `Pediste ${nombreDe(pedido)}, pero no había. Va ${grande ? 'uno más grande' : 'otro vehículo'}: ${nombreDe(real)}.`
}

/** Lo que pidió, en palabras, para el conductor. */
export function textoVehiculoPedido(v: CargaAcarreo['vehiculo']): string | null {
  if (!v) return null
  return v === 'no_se' ? 'No sabe qué vehículo necesita: aconséjale' : `Pidió: ${INFO_VEHICULO_CARGA[v].nombre}`
}

/** Primer mensaje del chat de un acarreo del Diseño 2. Los adjuntos van en mensajes aparte. */
export function resumenDeAcarreo(s: Servicio, c: CargaAcarreo): string {
  const r = c.referencia
  const que = c.descripcion.trim() || r?.texto?.trim()
  const adjuntos = [r?.foto && 'foto', r?.video && 'video', r?.audio && 'audio'].filter(Boolean).join(', ')
  const lineas = [`Carga: ${que || 'mira lo que te mandé'}${que && adjuntos ? ` (también mandé ${adjuntos})` : ''}`]
  if (c.vehiculo) lineas.push(c.vehiculo === 'no_se' ? 'Vehículo: no sé cuál, aconséjame' : `Vehículo: ${INFO_VEHICULO_CARGA[c.vehiculo].nombre}`)
  lineas.push(`Carga en: ${s.origen.texto}${s.origen.sinPunto ? ' (no está en el mapa)' : ''}`)
  if (s.origen.referencia?.texto) lineas.push(`Referencia de la carga: ${s.origen.referencia.texto}`)
  lineas.push(`Descarga en: ${s.destinoPorDefinir ? 'lo acordamos por aquí' : `${s.destino.texto}${s.destino.sinPunto ? ' (no está en el mapa)' : ''}`}`)
  if (!s.destinoPorDefinir && s.destino.referencia?.texto) lineas.push(`Referencia de la descarga: ${s.destino.referencia.texto}`)
  if (s.notas) lineas.push(`Notas: ${s.notas}`)
  else if (c.audioNotas) lineas.push('Notas: te mandé un audio')
  return lineas.join('\n')
}
