// V8: textos de moderación (quejas, casos, notificaciones) y la línea de tiempo del servicio.
import type { Component } from 'vue'
import { Bike, Bell, Hammer, Newspaper, ShieldAlert, ShoppingBag, Store, UserCheck, Wallet } from 'lucide-vue-next'
import type { CasoAtencion, CategoriaQueja, QuejaVista, TipoNotificacion } from '@/api'
import type { EventoServicio } from '@/domain/types'
import { dinero } from '@/domain/formato'

export type Tono = 'neutro' | 'marca' | 'exito' | 'alerta' | 'peligro' | 'info'

/** Clases de los chips de filtro y de categoría (área táctil de 44 px). */
export const CHIP = 'inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-4 text-sm font-medium ring-1 transition'
export const chipClase = (activo: boolean) =>
  activo ? 'bg-tinta text-white ring-tinta' : 'bg-white text-stone-700 ring-stone-200'

// ---------- quejas (CU-58, CU-59) ----------

export const CATEGORIA_QUEJA: Record<CategoriaQueja, { texto: string; emoji: string }> = {
  cobro: { texto: 'Cobro', emoji: '💸' },
  trato: { texto: 'Trato', emoji: '🗣️' },
  demora: { texto: 'Demora', emoji: '⏱️' },
  producto: { texto: 'Producto', emoji: '📦' },
  seguridad: { texto: 'Seguridad', emoji: '🛡️' },
  no_pago: { texto: 'No pagó', emoji: '🚫' },
  otro: { texto: 'Otro', emoji: '💬' },
}

/** Categorías que ve cada rol en el formulario. */
export const CATEGORIAS_DE: Record<'cliente' | 'prestador', CategoriaQueja[]> = {
  cliente: ['cobro', 'trato', 'demora', 'producto', 'seguridad', 'otro'],
  prestador: ['no_pago', 'trato', 'seguridad', 'otro'],
}

export const ESTADO_QUEJA: Record<QuejaVista['estado'], { texto: string; tono: Tono }> = {
  recibida: { texto: 'Recibida', tono: 'info' },
  en_revision: { texto: 'En revisión', tono: 'alerta' },
  resuelta: { texto: 'Resuelta', tono: 'exito' },
}

export const ESTADO_CASO: Record<CasoAtencion['estado'], { texto: string; tono: Tono }> = {
  abierto: { texto: 'En atención', tono: 'alerta' },
  resuelto: { texto: 'Resuelto', tono: 'exito' },
}

// ---------- notificaciones ----------

export const ICONO_NOTIFICACION: Record<TipoNotificacion, { icono: Component; clase: string }> = {
  servicio: { icono: Bike, clase: 'bg-marca-50 text-marca-600' },
  pedido: { icono: ShoppingBag, clase: 'bg-sky-50 text-sky-700' },
  cuenta: { icono: UserCheck, clase: 'bg-emerald-50 text-emerald-700' },
  rodamiento: { icono: Wallet, clase: 'bg-amber-50 text-amber-700' },
  moderacion: { icono: ShieldAlert, clase: 'bg-rose-50 text-rose-700' },
  negocio: { icono: Store, clase: 'bg-violet-50 text-violet-700' },
  trabajos: { icono: Hammer, clase: 'bg-lime-50 text-lime-800' },
  plaza: { icono: Newspaper, clase: 'bg-sky-50 text-sky-800' },
}
export const iconoNotificacion = (t: TipoNotificacion) => ICONO_NOTIFICACION[t] ?? { icono: Bell, clase: 'bg-stone-100 text-stone-600' }

// ---------- línea de tiempo (vista del cliente, sin datos del prestador: RN-23) ----------

/** Eventos internos de la búsqueda que no le dicen nada al cliente. */
const OCULTOS = new Set(['oferta', 'oferta_rechazada', 'oferta_vencida'])

const precio = (d?: string) => {
  const n = Number(d)
  return d && Number.isFinite(n) && n > 0 ? dinero(n) : null
}
/** Solo se muestran detalles que no identifican a nadie ("Entrega 2 de 3", "Ronda 2"). */
const detalleSeguro = (d?: string) => (d && /^(Entrega|Ronda) \d+( de \d+)?$/.test(d) ? d : null)

/** Texto legible de un evento del servicio para el cliente, o null si no se muestra. */
export function textoEvento(e: EventoServicio): string | null {
  if (OCULTOS.has(e.tipo)) return null
  const extra = detalleSeguro(e.detalle)
  const con = (t: string) => (extra ? `${t} · ${extra}` : t)
  switch (e.tipo) {
    case 'creado':
      return e.actor === 'negocio' ? 'El negocio pidió el domiciliario' : 'Pediste el servicio'
    case 'busqueda_programada':
      return 'Empezó la búsqueda del domiciliario'
    case 'responsable_elegido':
      return 'Elegiste un domiciliario responsable'
    case 'elegir_otro_responsable':
      return 'Tu responsable no pudo tomarlo'
    case 'otra_ronda':
      return con(e.actor === 'cliente' ? 'Pediste otra ronda de búsqueda' : 'Nueva ronda de búsqueda')
    case 'ronda_terminada':
      return con('Terminó la ronda sin domiciliario')
    case 'asignado':
      return 'Un domiciliario aceptó'
    case 'precio_propuesto': {
      const p = precio(e.detalle)
      return p ? `Te propusieron ${p}` : 'Te propusieron un precio'
    }
    case 'precio_aceptado':
      return 'Aceptaste el precio'
    case 'precio_rechazado':
      return 'No aceptaste el precio'
    case 'llegada_origen':
      return 'Llegó al punto de recogida'
    case 'llegada_destino':
      return con('Llegó al punto de entrega')
    case 'llegada_regreso':
      return 'Volvió con el recibo'
    case 'recogida_validada':
      return 'Se validó el código de recogida'
    case 'factura_subida': {
      const p = precio(e.detalle)
      return p ? `Subió la factura de las compras (${p})` : 'Subió la factura de las compras'
    }
    case 'recibo_subido':
      return 'Subió el recibo del pago'
    case 'transferencia_acordada':
      return 'Acordaron pago por transferencia'
    case 'foto_entrega':
      return 'Tomó la foto de la entrega'
    case 'devolucion':
      return 'El niño volvió con quien lo envió'
    case 'entrega_validada':
      return con('Se validó la entrega')
    case 'emergencia':
      return 'Se activó el botón de emergencia'
    case 'finalizado':
      return 'Servicio finalizado'
    case 'cancelado_por_cliente':
      return 'Cancelaste el servicio'
    case 'cancelado_por_prestador':
      return 'El domiciliario canceló; buscamos otro'
    case 'cancelado_sin_respuesta':
      return 'Se canceló porque no respondiste'
    case 'nadie_aparecio':
      return con('El domiciliario no encontró a nadie')
    case 'falta_codigo':
      return 'Pasó a atención al cliente: faltó un código'
    case 'chat_reabierto':
      return 'Atención al cliente reabrió el chat'
    case 'chat_cerrado':
      return 'Atención al cliente cerró el chat'
    default: {
      const t = e.tipo.replace(/_/g, ' ').trim()
      return t ? t[0]!.toUpperCase() + t.slice(1) : null
    }
  }
}

/** Eventos visibles en orden, con su texto. */
export function lineaDeTiempo(eventos: EventoServicio[]): { en: number; texto: string; tono: Tono }[] {
  return [...eventos]
    .sort((a, b) => a.en - b.en)
    .flatMap((e) => {
      const texto = textoEvento(e)
      if (!texto) return []
      const tono: Tono =
        e.tipo === 'finalizado'
          ? 'exito'
          : e.tipo.startsWith('cancelado') || e.tipo === 'nadie_aparecio'
            ? 'neutro'
            : e.tipo === 'falta_codigo' || e.tipo === 'emergencia'
              ? 'peligro'
              : 'marca'
      return [{ en: e.en, texto, tono }]
    })
}
