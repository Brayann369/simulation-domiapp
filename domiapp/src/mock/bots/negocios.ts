// V7: bot del negocio (CU-37, CU-39, CU-40 lado negocio) y de los clientes de pedidos que no tienen
// un teléfono abierto. Solo corre en la pestaña líder desde el tick. Como los demás bots, cada
// acción se programa en db.botPlanesNegocio con el reloj simulado (nunca setTimeout).
// - El negocio responde el chat con frases cortas, confirma pedidos en 5–30 s (en el escenario
//   "Falta un producto" marca uno como agotado), confirma comprobantes (o, en "Pago no aparece",
//   avisa que no le llegó el primero) y, al quedar `preparando`, pide domiciliario inmediato o
//   programado (~20 min). Las propuestas de las rutas sin mínimo salen del Temporizador.
// - El cliente bot da la dirección y la forma de pago, sube el comprobante, acepta la propuesta de
//   la ruta y a veces deja una reseña.
import { ApiError } from '@/api/errores'
import { TIEMPO } from '@/domain/config'
import { montosPedido } from '@/domain/rules/pedidos'
import type { FormaPagoPedido, Pedido } from '@/domain/types'
import { esCliente } from '@/domain/types'
import { leer, type DB } from '../db'
import { ahora } from '../clock'
import { esReal } from '../presencia'
import { aplicarSiCambia } from '../server/servicios'
import * as P from '../server/pedidosNucleo'
import { fotoComprobanteTransferencia } from './fotos'

const FRASES_NEGOCIO = [
  '¡Con gusto! Ya le confirmamos',
  'Claro que sí, vecino',
  'Listo, aquí estamos pendientes',
  'Gracias por escribirnos 🙌',
  'Ya mismo le averiguamos',
  'Con todo el gusto',
]
const RESENAS_BOT = ['Muy rico y llegó rápido', 'Buena atención', 'Todo bien empacado', undefined]
const FORMAS_BOT: FormaPagoPedido[] = ['contraentrega', 'pedido_transferencia', 'todo_transferencia']

interface Ctx {
  db: DB
  t: number
  avisar: Set<string>
}

function seg(a: number, b: number): number {
  return Math.round((a + Math.random() * Math.max(0, b - a)) * 1000)
}

/** Programa una acción; devuelve la decisión cuando le llega el turno, o null si todavía no. */
function cuando(c: Ctx, clave: string, demoraMs: number, decidir?: () => boolean): { si: boolean } | null {
  const plan = c.db.botPlanesNegocio[clave]
  if (!plan) {
    c.db.botPlanesNegocio[clave] = { en: c.t + demoraMs, si: decidir?.() }
    c.avisar.add('_')
    return null
  }
  if (plan.hecho || c.t < plan.en) return null
  plan.hecho = true
  return { si: plan.si ?? true }
}

/** Ejecuta una acción; si la regla la rechaza (p. ej. el cliente ya canceló) no pasa nada. */
function intentar(c: Ctx, p: Pedido, fn: () => void): void {
  try {
    fn()
    c.avisar.add(p.clienteId)
  } catch (e) {
    if (!(e instanceof ApiError)) throw e
  }
}

function botNegocio(c: Ctx, p: Pedido): void {
  const { db, t } = c
  const cfg = db.config.bots
  const [a, b] = cfg.demoraNegocioSeg
  if (p.estado === 'enviado') {
    if (cuando(c, `${p.id}:confirmar`, seg(a, b))) intentar(c, p, () => P.confirmarPedido(db, p.id, t, { faltante: cfg.faltaProducto }))
    return
  }
  if (p.estado === 'pago_en_revision' && !p.pagoNoAparece) {
    // Una decisión por cada comprobante (el cliente puede volver a subirlo).
    if (cuando(c, `${p.id}:pago:${p.actualizadoEn}`, seg(a, b))) {
      const yaFallo = Boolean(db.botPlanesNegocio[`${p.id}:noaparecio`])
      if (cfg.pagoNoAparece && !yaFallo) {
        db.botPlanesNegocio[`${p.id}:noaparecio`] = { en: t, hecho: true }
        intentar(c, p, () => P.marcarPagoNoAparece(db, p.id, t))
      } else intentar(c, p, () => P.confirmarPago(db, p.id, t))
    }
    return
  }
  if (p.estado === 'preparando' && !p.rutaId && !p.servicioId) {
    const r = cuando(c, `${p.id}:domiciliario`, seg(10, 20), () => Math.random() < cfg.probProgramado)
    if (r) intentar(c, p, () => P.pedirDomiciliario(db, p.id, r.si, t))
  }
}

function botClientePedido(c: Ctx, p: Pedido): void {
  const { db, t } = c
  if (p.propuestaRuta?.estado === 'propuesta' && p.estado !== 'cancelado') {
    if (cuando(c, `${p.id}:propuesta`, seg(8, 15))) intentar(c, p, () => P.responderPropuestaRuta(db, p.clienteId, p.id, true, t))
    return
  }
  if (p.estado === 'confirmado') {
    if (cuando(c, `${p.id}:entrega`, seg(5, 12))) {
      const cliente = db.usuarios.find((u) => u.id === p.clienteId)
      const ruta = p.rutaId ? db.rutas.find((r) => r.id === p.rutaId) : undefined
      const municipio = ruta?.destinoMunicipioId ?? cliente?.municipioId ?? 'barbosa'
      const guardada = cliente && esCliente(cliente) ? cliente.direcciones[0] : undefined
      const opciones = db.direcciones.filter((d) => d.municipioId === municipio && !d.rural)
      const d = guardada ?? opciones[Math.floor(Math.random() * opciones.length)]
      if (!d) return
      const forma = ruta ? 'contraentrega' : FORMAS_BOT[Math.floor(Math.random() * FORMAS_BOT.length)]!
      intentar(c, p, () => P.definirEntrega(db, p.clienteId, p.id, { texto: d.texto, punto: d.punto }, forma, t))
    }
    return
  }
  if (p.estado === 'esperando_pago' || (p.estado === 'pago_en_revision' && p.pagoNoAparece)) {
    if (cuando(c, `${p.id}:comprobante:${p.actualizadoEn}`, seg(6, 12))) {
      const n = db.negocios.find((x) => x.id === p.negocioId)
      const valor = montosPedido(p.subtotal, p.domicilio, p.formaPago ?? 'todo_transferencia').aTransferir
      intentar(c, p, () => P.subirComprobante(db, p.clienteId, p.id, fotoComprobanteTransferencia(valor, n?.cuenta?.banco), t))
    }
    return
  }
  if (p.estado === 'entregado' && !p.resenado && t - p.actualizadoEn < 30 * TIEMPO.MIN) {
    const r = cuando(c, `${p.id}:resena`, seg(15, 40), () => Math.random() < 0.6)
    if (r?.si) {
      const e = Math.random() < 0.75 ? 5 : 4
      intentar(c, p, () => P.resenar(db, p.clienteId, p.id, e, RESENAS_BOT[Math.floor(Math.random() * RESENAS_BOT.length)], t))
    }
  }
}

/** El negocio responde con una frase corta al último mensaje escrito por el cliente. */
function responderChats(c: Ctx): void {
  const ultimos = new Map<string, { i: number; n: number }>()
  c.db.mensajesNegocio.forEach((m, i) => {
    const u = ultimos.get(m.chatId)
    ultimos.set(m.chatId, { i, n: (u?.n ?? 0) + 1 })
  })
  for (const [chatId, { i, n }] of ultimos) {
    const m = c.db.mensajesNegocio[i]!
    if (m.de !== 'cliente' || m.tipo === 'pedido' || c.t - m.en > TIEMPO.HORA) continue
    // Un comprobante lo responde la confirmación del pago, no una frase.
    if (m.tipo === 'foto' && m.texto === 'Comprobante de la transferencia') continue
    if (cuando(c, `chat:${chatId}:${n}`, seg(4, 12))) {
      const [negocioId, clienteId] = chatId.split(':')
      if (!negocioId || !clienteId) continue
      P.delNegocio(c.db, { negocioId, clienteId }, FRASES_NEGOCIO[n % FRASES_NEGOCIO.length]!, c.t)
      c.avisar.add(clienteId)
    }
  }
}

/** Un paso del negocio y de los clientes bot de pedidos. Devuelve los usuarios a avisar. */
export function pasoNegocios(db: DB, t: number): Set<string> {
  const c: Ctx = { db, t, avisar: new Set() }
  for (const p of db.pedidos) {
    const reciente = !P.pedidoTerminado(p) || (p.estado === 'entregado' && !p.resenado && t - p.actualizadoEn < 30 * TIEMPO.MIN)
    if (!reciente) continue
    botNegocio(c, p)
    if (!esReal(p.clienteId)) botClientePedido(c, p)
  }
  responderChats(c)
  for (const [k, plan] of Object.entries(db.botPlanesNegocio)) {
    if (plan.en < t - 2 * TIEMPO.HORA) {
      delete db.botPlanesNegocio[k]
      c.avisar.add('_')
    }
  }
  return c.avisar
}

/** Lo llama el Temporizador en cada tick (solo la pestaña líder). */
export function correrBotNegocios(t = ahora()): Set<string> {
  const db = leer()
  const hay =
    db.pedidos.some((p) => !P.pedidoTerminado(p) || (p.estado === 'entregado' && !p.resenado)) ||
    db.mensajesNegocio.some((m) => m.de === 'cliente' && t - m.en < TIEMPO.HORA) ||
    Object.keys(db.botPlanesNegocio).length > 0
  if (!hay) return new Set()
  return aplicarSiCambia(pasoNegocios, t)
}

/** Temporizador de rutas (CU-70) y apertura de las rutas del día siguiente. */
export function avanzarRutas(t = ahora()): Set<string> {
  return aplicarSiCambia(P.procesarRutas, t)
}
