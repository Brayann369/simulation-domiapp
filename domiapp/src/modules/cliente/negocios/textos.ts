// V7: ayudas de presentación de negocios, pedidos y rutas compartidas (app del cliente).
import dayjs from 'dayjs'
import type { AlcanceNegocios } from '@/api'
import type { EstadoPedido, EstadoRuta, MensajeNegocio, Producto } from '@/domain/types'

type Tono = 'neutro' | 'marca' | 'exito' | 'alerta' | 'peligro' | 'info'

export const ALCANCES: { id: AlcanceNegocios; texto: string }[] = [
  { id: 'mi_municipio', texto: 'Mi municipio' },
  { id: 'otro_municipio', texto: 'Otro municipio' },
  { id: 'cercanos', texto: 'Pueblos cercanos' },
]

export const ESTADO_PEDIDO_TEXTO: Record<EstadoPedido, string> = {
  enviado: 'Enviado al negocio',
  confirmado: 'Confirmado: elige la entrega',
  esperando_pago: 'Esperando tu transferencia',
  pago_en_revision: 'Esperando confirmación',
  preparando: 'Preparando',
  con_domiciliario: 'Con el domiciliario',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
}

export const ESTADO_PEDIDO_TONO: Record<EstadoPedido, Tono> = {
  enviado: 'info',
  confirmado: 'alerta',
  esperando_pago: 'alerta',
  pago_en_revision: 'info',
  preparando: 'marca',
  con_domiciliario: 'marca',
  entregado: 'exito',
  cancelado: 'neutro',
}

export const pedidoTerminado = (e: EstadoPedido) => e === 'entregado' || e === 'cancelado'

export const ESTADO_RUTA_TEXTO: Record<EstadoRuta, string> = {
  abierta: 'Recibe pedidos',
  lista: 'Completa: sale a la hora',
  sin_minimo: 'No completó el mínimo',
  en_curso: 'En camino',
  finalizada: 'Finalizada',
  cancelada: 'Cancelada',
}

/** Hora en formato colombiano: "6:00 p. m.". */
export function horaCo(t: number): string {
  const d = dayjs(t)
  return `${d.format('h:mm')} ${d.hour() < 12 ? 'a. m.' : 'p. m.'}`
}

/** "HH:mm" del horario del negocio → "7:00 a. m.". */
export function horaHorario(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  return horaCo(dayjs().hour(h ?? 0).minute(m ?? 0).valueOf())
}

/** "hoy 6:00 p. m.", "mañana 7:00 a. m." o "12 dic, 6:00 p. m.". */
export function cuando(t: number, ahora: number): string {
  const d = dayjs(t)
  const hoy = dayjs(ahora)
  if (d.isSame(hoy, 'day')) return `hoy ${horaCo(t)}`
  if (d.isSame(hoy.add(1, 'day'), 'day')) return `mañana ${horaCo(t)}`
  return `${d.format('D MMM')}, ${horaCo(t)}`
}

/** "en 25 min", "en 2 h 10 min" o "ya pasó". */
export function faltaPara(t: number, ahora: number): string {
  const min = Math.ceil((t - ahora) / 60000)
  if (min <= 0) return 'ya pasó'
  if (min < 60) return `en ${min} min`
  const h = Math.floor(min / 60)
  const r = min % 60
  return r ? `en ${h} h ${r} min` : `en ${h} h`
}

export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** Catálogo agrupado por sección, en el orden en que aparecen. */
export function porSeccion(productos: Producto[]): { seccion: string; productos: Producto[] }[] {
  const grupos = new Map<string, Producto[]>()
  for (const p of productos) {
    const s = p.seccion || 'Otros'
    const lista = grupos.get(s) ?? []
    lista.push(p)
    grupos.set(s, lista)
  }
  return [...grupos].map(([seccion, productos]) => ({ seccion, productos }))
}

/** Vista previa del último mensaje de un chat con un negocio. */
export function previaMensaje(m?: MensajeNegocio): string {
  if (!m) return 'Sin mensajes todavía'
  const quien = m.de === 'cliente' ? 'Tú: ' : ''
  if (m.tipo === 'pedido') return `${quien}🧾 Pedido`
  if (m.tipo === 'foto') return `${quien}📷 Foto${m.texto ? ` · ${m.texto}` : ''}`
  if (m.tipo === 'ubicacion') return `${quien}📍 Ubicación`
  return `${quien}${m.texto ?? ''}`
}

/** true si la cadena es una imagen (data URL o enlace) y no un emoji. */
export const esImagen = (s: string) => /^(data:|https?:|blob:|\/)/.test(s)
