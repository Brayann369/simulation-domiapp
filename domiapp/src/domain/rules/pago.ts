// "Pago o consignación" del Diseño 2: dónde pagar y valor opcionales, y foto o audio del recibo.
import { dinero } from '@/domain/formato'
import type { PagoEncargado, Servicio, SubtipoMandado, TipoServicio } from '@/domain/types'

export const RAPIDAS_PAGO = ['Luz', 'Agua', 'Gas', 'Internet', 'Celular', 'Trámite bancario', 'Impuestos', 'Cuota o crédito', 'Matrícula', 'Giro']
/** Desde este valor se le sugiere al cliente acordar cómo se cuida la plata. */
export const VALOR_ALTO = 500_000
export const MAXIMO_QUE = 120
/** Destino de un pago sin dirección: el domiciliario elige dónde. */
export const DONDE_MAS_CERCA = 'Donde le quede más cerca'

/** Pago pedido con el Diseño 2. Los del Diseño 1 no traen `abierto` y siguen como siempre. */
export function conPagoAbierto(t: { tipo: TipoServicio; subtipo?: SubtipoMandado; pago?: PagoEncargado }): boolean {
  return t.tipo === 'mandado' && t.subtipo === 'pago' && Boolean(t.pago?.abierto)
}

export function nombreDelPago(p: PagoEncargado): string {
  if (p.que) return p.que
  return p.referencia?.foto ? 'Pago (mira la foto del recibo)' : 'Pago (escucha el audio)'
}

export function textoValor(p: PagoEncargado): string {
  return p.valor > 0 ? dinero(p.valor) : 'Por acordar'
}

/** Dónde se paga, dicho al domiciliario. */
export function textoDonde(p: PagoEncargado): string {
  return p.donde || 'donde te quede más cerca'
}

/** Resumen del pedido que llega al chat cuando un domiciliario acepta. */
export function resumenDePago(s: Servicio, p: PagoEncargado): string {
  const lineas = [`Pago o consignación: ${p.que || 'mira la foto o escucha el audio'}`]
  lineas.push(`Recoger el dinero: ${s.origen.texto}${s.origen.sinPunto ? ' (no está en el mapa)' : ''}`)
  if (s.origen.referencia?.texto) lineas.push(`Referencia: ${s.origen.referencia.texto}`)
  lineas.push(`Dónde pagar: ${s.destinoPorDefinir ? 'donde te quede más cerca' : `${s.destino.texto}${s.destino.sinPunto ? ' (no está en el mapa)' : ''}`}`)
  if (!s.destinoPorDefinir && s.destino.referencia?.texto) lineas.push(`Referencia del lugar de pago: ${s.destino.referencia.texto}`)
  lineas.push(`Valor: ${p.valor > 0 ? dinero(p.valor) : 'lo acordamos en persona'}`)
  if (p.referencia?.texto) lineas.push(`Datos del pago: ${p.referencia.texto}`)
  if (s.notas) lineas.push(`Notas: ${s.notas}`)
  return lineas.join('\n')
}
