// V7 (P06): pedidos a negocios, chat persistente con el negocio, reseñas y rutas compartidas sobre
// la base simulada. Igual que nucleo.ts: funciones que operan dentro de mutar(), reciben la base,
// quién actúa y el instante del reloj simulado, y validan todo ANTES de cambiar algo. Las usan la
// API del cliente (pedidos.ts, negocios.ts, chatNegocio.ts), las acciones del negocio del
// simulador (admin.ts), el bot del negocio y el Temporizador.
import type { ResumenNegocio, RutaVista, VistaPedido, VistaServicio } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG } from '@/domain/config'
import { dinero, hora } from '@/domain/formato'
import { estrellasValidas, sumarCalificacion } from '@/domain/rules/calificacion'
import { generarCodigos } from '@/domain/rules/codigos'
import { distanciaM } from '@/domain/rules/geo'
import { adelantoPasaTope, montosPedido, negocioAbierto, rutaCompletaMinimo, subtotalPedido } from '@/domain/rules/pedidos'
import { distanciaRutaM } from '@/domain/rules/ruta'
import { armarPedidoEnRuta, armarRuta, ordenarParadas, precioSinMinimo, proximaSalida, salidaDelDia } from '@/domain/rules/rutas'
import { calcularTarifa } from '@/domain/rules/tarifa'
import type {
  Cliente,
  EntregaRuta,
  EstadoPedido,
  FormaPagoPedido,
  ItemPedido,
  MensajeNegocio,
  Negocio,
  Pedido,
  Punto,
  RutaCompartida,
  Servicio,
} from '@/domain/types'
import { esCliente } from '@/domain/types'
import { nuevoId, type DB } from '../db'
import { BOTS_CLIENTE, PLANTILLAS_RUTA, idRuta } from '../seed'
import { anotar, buscarUsuario, copia, estadoEfectivo } from './util'
import * as N from './nucleo'
import { notificar } from './notificar'

/** V8: notificación al cliente del pedido, que lleva a su pantalla. */
function avisarPedido(db: DB, p: Pedido, titulo: string, texto: string, t: number): void {
  notificar(db, p.clienteId, { tipo: 'pedido', titulo, texto, ir: { name: 'c-pedido', params: { id: p.id } } }, t)
}

const FORMAS: readonly FormaPagoPedido[] = ['todo_transferencia', 'pedido_transferencia', 'contraentrega']
/** Estados en los que el pedido todavía no tiene domiciliario (se puede cancelar). */
const ANTES_DE_DOMICILIARIO: readonly EstadoPedido[] = ['enviado', 'confirmado', 'esperando_pago', 'pago_en_revision', 'preparando']

function noPermitido(mensaje: string): never {
  throw new ApiError('no_permitido', mensaje)
}

function datosInvalidos(mensaje: string): never {
  throw new ApiError('datos_invalidos', mensaje)
}

// ---------- Búsquedas de apoyo ----------

export function negocioDe(db: DB, id: string): Negocio {
  const n = db.negocios.find((x) => x.id === id)
  if (!n) throw new ApiError('no_encontrado', 'No encontramos ese negocio')
  return n
}

export function pedidoDe(db: DB, id: string): Pedido {
  const p = db.pedidos.find((x) => x.id === id)
  if (!p) throw new ApiError('no_encontrado', 'No encontramos ese pedido')
  return p
}

export function rutaDe(db: DB, id: string): RutaCompartida {
  const r = db.rutas.find((x) => x.id === id)
  if (!r) throw new ApiError('no_encontrado', 'No encontramos esa ruta')
  return r
}

export function clienteDe(db: DB, id: string): Cliente {
  const u = buscarUsuario(db, id)
  if (!esCliente(u)) noPermitido('Solo disponible para clientes')
  return u
}

function pedidoDelCliente(db: DB, clienteId: string, id: string): Pedido {
  const p = pedidoDe(db, id)
  if (p.clienteId !== clienteId) throw new ApiError('no_encontrado', 'No encontramos ese pedido')
  return p
}

export const pedidoTerminado = (p: Pedido): boolean => p.estado === 'entregado' || p.estado === 'cancelado'

export function nombreMunicipio(db: DB, id: string): string {
  return db.municipios.find((m) => m.id === id)?.nombre ?? id
}

/** Municipio más cercano a un punto. */
export function municipioDePunto(db: DB, p: Punto): string {
  return [...db.municipios].sort((a, b) => distanciaM(p, a.centro) - distanciaM(p, b.centro))[0]?.id ?? ''
}

function centroDe(db: DB, municipioId: string): Punto {
  return db.municipios.find((m) => m.id === municipioId)?.centro ?? db.municipios[0]!.centro
}

/** Minutos desde la medianoche del instante t (hora local del reloj simulado). */
export function minutosDelDia(t: number): number {
  const d = new Date(t)
  return d.getHours() * 60 + d.getMinutes()
}

export const estaAbierto = (n: Negocio, t: number): boolean => negocioAbierto(n.abre, n.cierra, minutosDelDia(t))

/** "07:00" → "7:00 a. m." (como el resto de horas de la app). */
export function horaTexto(hhmm: string): string {
  return hora(salidaDelDia(0, hhmm))
}

/** RN-09: tarifa del domicilio desde el negocio hasta el punto (el negocio la fija: nunca "por acordar"). */
export function tarifaDomicilio(desde: Punto, hasta: Punto): number {
  return calcularTarifa({ tipo: 'pedido', distanciaM: distanciaRutaM(desde, hasta), fueraDelPueblo: false }).tarifa ?? CONFIG.tarifas.minimoPueblo
}

function tocar(p: Pedido, t: number): void {
  p.actualizadoEn = t
}

function recalcular(p: Pedido): void {
  p.subtotal = subtotalPedido(p.items)
  p.total = p.subtotal + p.domicilio
}

function resumenItems(p: Pedido): string {
  const vivos = p.items.filter((i) => !i.faltante)
  if (!vivos.length) return p.textoLibre ?? 'Pedido'
  return vivos.map((i) => `${i.cantidad} × ${i.nombre}`).join(', ')
}

/** Pedidos de la ruta que no se cancelaron. */
export function pedidosVivos(db: DB, r: RutaCompartida): Pedido[] {
  return r.pedidos.map((id) => db.pedidos.find((p) => p.id === id)).filter((p): p is Pedido => Boolean(p) && p!.estado !== 'cancelado')
}

// ---------- Chat con el negocio (CU-30) ----------

export const chatIdDe = (negocioId: string, clienteId: string): string => `${negocioId}:${clienteId}`

export function mensajesDeChat(db: DB, chatId: string): MensajeNegocio[] {
  return db.mensajesNegocio.filter((m) => m.chatId === chatId)
}

export function escribirEnChat(db: DB, negocioId: string, clienteId: string, m: Omit<MensajeNegocio, 'id' | 'chatId'>): MensajeNegocio {
  const chatId = chatIdDe(negocioId, clienteId)
  const msg: MensajeNegocio = { id: nuevoId('mn'), chatId, ...m }
  db.mensajesNegocio.push(msg)
  // Quien escribe ya leyó todo lo anterior.
  if (m.de === 'cliente') db.chatsNegocio[chatId] = mensajesDeChat(db, chatId).length
  return msg
}

export function sinLeerCliente(db: DB, chatId: string): number {
  return mensajesDeChat(db, chatId)
    .slice(db.chatsNegocio[chatId] ?? 0)
    .filter((m) => m.de !== 'cliente').length
}

/** Marca leído; devuelve true si cambió algo. */
export function marcarLeidoCliente(db: DB, chatId: string): boolean {
  const total = mensajesDeChat(db, chatId).length
  if ((db.chatsNegocio[chatId] ?? 0) === total) return false
  db.chatsNegocio[chatId] = total
  return true
}

/** CU-30: mensaje del cliente al negocio. */
export function enviarAlNegocio(db: DB, clienteId: string, negocioId: string, m: { texto?: string; foto?: string; punto?: Punto }, t: number): MensajeNegocio {
  clienteDe(db, clienteId)
  negocioDe(db, negocioId)
  const texto = m.texto?.trim()
  if (!texto && !m.foto && !m.punto) datosInvalidos('Escribe un mensaje')
  if (texto && texto.length > 500) datosInvalidos('El mensaje es muy largo')
  return escribirEnChat(db, negocioId, clienteId, {
    de: 'cliente',
    tipo: m.foto ? 'foto' : m.punto ? 'ubicacion' : 'texto',
    texto: texto || undefined,
    foto: m.foto,
    punto: m.punto ? { ...m.punto } : undefined,
    en: t,
  })
}

/** El negocio escribe en el chat del pedido (lo usan el bot y las acciones del simulador). */
export function delNegocio(db: DB, p: Pick<Pedido, 'negocioId' | 'clienteId'>, texto: string, t: number): MensajeNegocio {
  return escribirEnChat(db, p.negocioId, p.clienteId, { de: 'negocio', tipo: 'texto', texto, en: t })
}

function deSistema(db: DB, p: Pick<Pedido, 'negocioId' | 'clienteId'>, texto: string, t: number): void {
  escribirEnChat(db, p.negocioId, p.clienteId, { de: 'sistema', tipo: 'sistema', texto, en: t })
}

// ---------- Pedido del cliente (CU-36, CU-37, CU-38) ----------

export interface DatosPedido {
  negocioId: string
  items: { productoId: string; cantidad: number; nota?: string }[]
  textoLibre?: string
  notas?: string
  rutaId?: string
}

/** CU-36 / CU-69: envía el pedido por el chat; con ruta, toma un cupo. */
export function enviarPedido(db: DB, clienteId: string, d: DatosPedido, t: number): Pedido {
  const c = clienteDe(db, clienteId)
  if (estadoEfectivo(c, t).estadoCuenta !== 'activa') noPermitido('Tu cuenta está suspendida, así que no puedes hacer pedidos')
  const n = negocioDe(db, d.negocioId)
  const items = (d.items ?? []).filter(Boolean)
  const texto = d.textoLibre?.trim()
  if (!items.length && !texto) datosInvalidos('Agrega productos o escríbele al negocio lo que quieres')
  if (texto && texto.length > 500) datosInvalidos('El pedido escrito es muy largo')
  if (items.length > 40) datosInvalidos('El pedido puede tener hasta 40 productos')
  const lineas: ItemPedido[] = items.map((i, k) => {
    const pr = db.productos.find((x) => x.id === i.productoId && x.negocioId === n.id)
    if (!pr) datosInvalidos('Uno de los productos ya no está en el catálogo')
    if (!Number.isInteger(i.cantidad) || i.cantidad < 1 || i.cantidad > 50) datosInvalidos('Revisa las cantidades')
    return { id: `it${k + 1}`, productoId: pr.id, nombre: pr.nombre, precio: pr.precio, cantidad: i.cantidad, nota: i.nota?.trim().slice(0, 120) || undefined }
  })
  let ruta: RutaCompartida | undefined
  if (d.rutaId) {
    ruta = rutaDe(db, d.rutaId)
    if (ruta.negocioId !== n.id) noPermitido('Esa ruta es de otro negocio')
    if (ruta.estado !== 'abierta' || t >= ruta.cierraEn) noPermitido('Esa ruta ya cerró. Mira las otras rutas abiertas')
    if (ruta.destinoMunicipioId !== c.municipioId) noPermitido(`Esa ruta no llega a ${nombreMunicipio(db, c.municipioId)}`)
    const vivos = pedidosVivos(db, ruta)
    if (vivos.length >= ruta.cupos) noPermitido('La ruta ya no tiene cupos')
    if (vivos.some((p) => p.clienteId === c.id)) noPermitido('Ya tienes un pedido en esta ruta')
  } else {
    if (n.municipioId !== c.municipioId)
      noPermitido(`${n.nombre} es de ${nombreMunicipio(db, n.municipioId)}: solo puedes pedirle en una de sus rutas compartidas`)
    if (!estaAbierto(n, t)) noPermitido(`${n.nombre} está cerrado ahora. Abre a las ${horaTexto(n.abre)}`)
  }
  const domicilio = ruta ? ruta.precioPorPedido : tarifaDomicilio(n.punto, centroDe(db, c.municipioId))
  const p: Pedido = {
    id: nuevoId('pd'),
    negocioId: n.id,
    clienteId: c.id,
    items: lineas,
    textoLibre: texto || undefined,
    notas: d.notas?.trim().slice(0, 300) || undefined,
    subtotal: 0,
    domicilio,
    total: 0,
    estado: 'enviado',
    rutaId: ruta?.id,
    creadoEn: t,
    actualizadoEn: t,
  }
  recalcular(p)
  db.pedidos.push(p)
  if (ruta) ruta.pedidos.push(p.id)
  escribirEnChat(db, n.id, c.id, { de: 'cliente', tipo: 'pedido', pedidoId: p.id, texto: resumenItems(p), en: t })
  anotar(db, 'sistema', `${c.nombre} le envió un pedido a ${n.nombre}${ruta ? ` en la ruta de las ${hora(ruta.saleEn)}` : ''} (${p.id})`)
  return p
}

/** Valor que el negocio le pone a un pedido escrito a mano (supuesto del prototipo). */
function valorTextoLibre(texto: string): number {
  return Math.min(60_000, 8_000 + Math.round((texto.length * 300) / 1000) * 1000)
}

/**
 * CU-37: el negocio confirma productos y total. Con `faltante` marca el último producto como
 * agotado (CU-37 2a; necesita al menos 2 productos). `exigirFaltante` lanza error si no se puede.
 */
export function confirmarPedido(db: DB, id: string, t: number, o: { faltante?: boolean; exigirFaltante?: boolean } = {}): void {
  const p = pedidoDe(db, id)
  if (p.estado !== 'enviado') noPermitido(p.estado === 'cancelado' ? 'El cliente canceló ese pedido' : 'Ese pedido ya está confirmado')
  const n = negocioDe(db, p.negocioId)
  const vivos = p.items.filter((i) => !i.faltante)
  if (o.faltante && vivos.length < 2 && o.exigirFaltante) noPermitido('El pedido necesita al menos 2 productos para marcar uno como faltante')
  if (!p.items.length && p.textoLibre) {
    p.items = [{ id: 'it1', nombre: p.textoLibre.slice(0, 80), precio: valorTextoLibre(p.textoLibre), cantidad: 1 }]
  }
  const falta = o.faltante && vivos.length >= 2 ? vivos[vivos.length - 1] : undefined
  if (falta) falta.faltante = true
  if (!p.rutaId && p.destino) p.domicilio = tarifaDomicilio(n.punto, p.destino.punto)
  recalcular(p)
  p.estado = 'confirmado'
  tocar(p, t)
  if (falta) delNegocio(db, p, `Qué pena, se nos acabó ${falta.nombre}. Le confirmamos lo demás`, t)
  const ruta = p.rutaId ? rutaDe(db, p.rutaId) : undefined
  delNegocio(
    db,
    p,
    ruta
      ? `Confirmado: ${dinero(p.subtotal)} del pedido + ${dinero(p.domicilio)} de la ruta = ${dinero(p.total)}. La ruta sale a las ${hora(ruta.saleEn)}. Indíquenos la dirección y cómo va a pagar`
      : `Confirmado: ${dinero(p.subtotal)} del pedido + ${dinero(p.domicilio)} de domicilio = ${dinero(p.total)}. Indíquenos la dirección y cómo va a pagar`,
    t,
  )
  avisarPedido(db, p, `${n.nombre} confirmó tu pedido`, `Total ${dinero(p.total)}${falta ? ` (no había ${falta.nombre})` : ''}. Indica la dirección y cómo vas a pagar`, t)
  anotar(db, 'negocio', `${n.nombre} confirmó el pedido ${p.id}${falta ? ` (faltó ${falta.nombre})` : ''}`)
}

/** CU-37 paso 3 / RN-16: dirección y forma de pago. En ruta el domicilio no cambia (RN-44). */
export function definirEntrega(db: DB, clienteId: string, id: string, destino: { texto: string; punto: Punto }, forma: FormaPagoPedido, t: number): void {
  const p = pedidoDelCliente(db, clienteId, id)
  const puede = p.estado === 'confirmado' || (p.estado === 'esperando_pago' && !p.comprobante)
  if (!puede) noPermitido(p.estado === 'enviado' ? 'Espera a que el negocio confirme tu pedido' : 'Ya no se puede cambiar la entrega de este pedido')
  if (!FORMAS.includes(forma)) datosInvalidos('Elige cómo vas a pagar')
  const texto = destino?.texto?.trim()
  if (!texto || !destino.punto || !Number.isFinite(destino.punto.lat) || !Number.isFinite(destino.punto.lng)) datosInvalidos('Indica la dirección de entrega')
  const n = negocioDe(db, p.negocioId)
  if (p.rutaId) {
    const r = rutaDe(db, p.rutaId)
    if (municipioDePunto(db, destino.punto) !== r.destinoMunicipioId) datosInvalidos(`La ruta solo entrega en ${nombreMunicipio(db, r.destinoMunicipioId)}`)
  } else {
    p.domicilio = tarifaDomicilio(n.punto, destino.punto)
  }
  p.destino = { texto: texto.slice(0, 160), punto: { lat: destino.punto.lat, lng: destino.punto.lng } }
  p.formaPago = forma
  recalcular(p)
  tocar(p, t)
  if (forma === 'contraentrega') {
    p.estado = 'preparando'
    deSistema(db, p, `Pagarás ${dinero(p.total)} al domiciliario al recibir. ${n.nombre} ya está preparando tu pedido`, t)
    return
  }
  p.estado = 'esperando_pago'
  const { aTransferir } = montosPedido(p.subtotal, p.domicilio, forma)
  const cuenta = n.cuenta
  delNegocio(
    db,
    p,
    `Listo. Transfiera ${dinero(aTransferir)}${cuenta ? ` a ${cuenta.banco} ${cuenta.numero} (${cuenta.titular})` : ''} y envíenos el comprobante por aquí`,
    t,
  )
}

/** CU-38 */
export function subirComprobante(db: DB, clienteId: string, id: string, foto: string, t: number): void {
  const p = pedidoDelCliente(db, clienteId, id)
  const puede = p.estado === 'esperando_pago' || (p.estado === 'pago_en_revision' && p.pagoNoAparece)
  if (!puede) noPermitido(p.estado === 'pago_en_revision' ? 'El negocio ya está revisando tu comprobante' : 'Este pedido no espera un comprobante')
  if (!foto) datosInvalidos('Sube la foto del comprobante')
  p.comprobante = foto
  p.pagoNoAparece = undefined
  p.estado = 'pago_en_revision'
  tocar(p, t)
  escribirEnChat(db, p.negocioId, p.clienteId, { de: 'cliente', tipo: 'foto', foto, texto: 'Comprobante de la transferencia', en: t })
}

function exigirRevision(p: Pedido): void {
  if (p.estado !== 'pago_en_revision' || p.pagoNoAparece) noPermitido('Ese pedido no tiene un comprobante por revisar')
}

/** CU-39: el negocio confirma la transferencia. */
export function confirmarPago(db: DB, id: string, t: number): void {
  const p = pedidoDe(db, id)
  exigirRevision(p)
  p.estado = 'preparando'
  tocar(p, t)
  delNegocio(db, p, '¡Nos llegó el pago, gracias! Ya estamos preparando su pedido', t)
  avisarPedido(db, p, 'Pago confirmado', `${negocioDe(db, p.negocioId).nombre} recibió tu transferencia y está preparando tu pedido`, t)
  anotar(db, 'negocio', `${negocioDe(db, p.negocioId).nombre} confirmó el pago del pedido ${p.id}`)
}

/** CU-39 1a: el negocio no ve la transferencia; el cliente puede volver a subir el comprobante. */
export function marcarPagoNoAparece(db: DB, id: string, t: number): void {
  const p = pedidoDe(db, id)
  exigirRevision(p)
  p.pagoNoAparece = true
  tocar(p, t)
  delNegocio(db, p, 'No nos aparece la transferencia. Revise con su banco y vuelva a enviar el comprobante. Si ya le descontaron, escríbanos por aquí', t)
  avisarPedido(db, p, 'El negocio no ve tu pago', 'Revisa con tu banco y vuelve a enviar el comprobante', t)
  anotar(db, 'negocio', `${negocioDe(db, p.negocioId).nombre}: no aparece el pago del pedido ${p.id}`)
}

/** Resumen del pedido para el servicio (VistaServicio.pedido). */
export function resumenParaServicio(db: DB, pedidoId: string): VistaServicio['pedido'] {
  const p = db.pedidos.find((x) => x.id === pedidoId)
  if (!p) return undefined
  const n = db.negocios.find((x) => x.id === p.negocioId)
  const forma = p.formaPago ?? 'contraentrega'
  return {
    id: p.id,
    negocio: { id: p.negocioId, nombre: n?.nombre ?? 'Negocio', emoji: n?.emoji ?? '🛍️' },
    items: p.items.filter((i) => !i.faltante).map((i) => ({ nombre: i.nombre, cantidad: i.cantidad })),
    subtotal: p.subtotal,
    domicilio: p.domicilio,
    formaPago: forma,
    cobrarAlEntregar: montosPedido(p.subtotal, p.domicilio, forma).aPagarAlDomiciliario,
  }
}

function descripcionServicio(n: Negocio, pedidos: Pedido[]): string {
  if (pedidos.length === 1) return `Pedido de ${n.nombre}: ${resumenItems(pedidos[0]!)}`.slice(0, 200)
  return `Ruta compartida de ${n.nombre}: ${pedidos.length} pedidos`
}

/**
 * CU-40 / RN-19: el negocio pide domiciliario, inmediato o programado (~20 min). El servicio es
 * de tipo 'pedido': origen = negocio, destino = cliente; en contraentrega el domiciliario adelanta
 * el pedido.
 */
export function pedirDomiciliario(db: DB, id: string, programado: boolean, t: number): Servicio {
  const p = pedidoDe(db, id)
  if (p.rutaId) noPermitido('Los pedidos en ruta salen con la ruta')
  if (p.estado !== 'preparando' || p.servicioId) noPermitido('Ese pedido no está listo para pedir domiciliario')
  const n = negocioDe(db, p.negocioId)
  const montos = montosPedido(p.subtotal, p.domicilio, p.formaPago ?? 'contraentrega')
  const saleEn = programado ? t + CONFIG.pedidos.salidaProgramadaMs : undefined
  const s = N.crearServicioPedido(
    db,
    {
      clienteId: p.clienteId,
      negocio: n,
      destino: p.destino!,
      tarifa: p.domicilio,
      adelanto: montos.adelanto,
      pedidoId: p.id,
      programadoPara: saleEn,
      descripcion: descripcionServicio(n, [p]),
    },
    t,
  )
  p.estado = 'con_domiciliario'
  p.servicioId = s.id
  p.saleEn = saleEn
  tocar(p, t)
  delNegocio(
    db,
    p,
    saleEn
      ? `Su pedido sale en unos 20 minutos (${hora(saleEn)}). Le avisamos cuando el domiciliario lo recoja`
      : 'Ya pedimos su domiciliario. Puede ver el seguimiento desde el pedido',
    t,
  )
  anotar(db, 'negocio', `${n.nombre} pidió domiciliario ${saleEn ? `programado para las ${hora(saleEn)}` : 'inmediato'} para ${p.id}${adelantoPasaTope(montos.adelanto) ? ' (adelanto de más de $100.000, RN-41)' : ''}`)
  return s
}

/** Solo antes de que haya domiciliario. */
export function cancelarPedido(db: DB, clienteId: string, id: string, t: number): void {
  const p = pedidoDelCliente(db, clienteId, id)
  if (!ANTES_DE_DOMICILIARIO.includes(p.estado))
    noPermitido(p.estado === 'con_domiciliario' ? 'Tu pedido ya tiene domiciliario. Escríbele al negocio' : 'Este pedido ya terminó')
  cancelarInterno(db, p, 'cliente', t)
  deSistema(db, p, 'Cancelaste el pedido', t)
  anotar(db, 'sistema', `El cliente canceló el pedido ${p.id}`)
}

function cancelarInterno(db: DB, p: Pedido, por: NonNullable<Pedido['canceladoPor']>, t: number): void {
  p.estado = 'cancelado'
  p.canceladoPor = por
  tocar(p, t)
  if (!p.rutaId) return
  const r = rutaDe(db, p.rutaId)
  if (r.estado === 'abierta') r.pedidos = r.pedidos.filter((x) => x !== p.id) // libera el cupo
}

/** CU-70 2a: el cliente acepta (sale igual con el precio mayor) o rechaza (su pedido se cancela). */
export function responderPropuestaRuta(db: DB, clienteId: string, id: string, acepta: boolean, t: number): void {
  const p = pedidoDelCliente(db, clienteId, id)
  const prop = p.propuestaRuta
  if (!prop || prop.estado !== 'propuesta' || p.estado === 'cancelado') noPermitido('No hay una propuesta por responder')
  if (acepta) {
    prop.estado = 'aceptada'
    p.domicilio = prop.domicilio
    recalcular(p)
    tocar(p, t)
    deSistema(db, p, `Aceptaste el nuevo valor de la ruta (${dinero(prop.domicilio)}). La ruta sale igual`, t)
  } else {
    prop.estado = 'rechazada'
    cancelarInterno(db, p, 'cliente', t)
    deSistema(db, p, 'Rechazaste el nuevo valor y tu pedido se canceló', t)
  }
  resolverSinMinimo(db, rutaDe(db, p.rutaId!), t)
}

/** CU-55: una reseña por pedido entregado; actualiza la calificación del negocio. */
export function resenar(db: DB, clienteId: string, pedidoId: string, estrellas: number, texto: string | undefined, t: number): void {
  const p = pedidoDelCliente(db, clienteId, pedidoId)
  if (p.estado !== 'entregado') noPermitido('Solo puedes reseñar un pedido entregado')
  if (p.resenado) noPermitido('Ya reseñaste este pedido')
  if (!estrellasValidas(estrellas)) datosInvalidos('Elige de 1 a 5 estrellas')
  const comentario = texto?.trim()
  if (comentario && comentario.length > 300) datosInvalidos('La reseña es muy larga')
  const c = clienteDe(db, clienteId)
  const n = negocioDe(db, p.negocioId)
  const partes = c.nombre.split(/\s+/).filter(Boolean)
  db.resenas.push({
    id: nuevoId('rs'),
    negocioId: n.id,
    clienteId: c.id,
    autor: `${partes[0] ?? 'Cliente'}${partes[1] ? ` ${partes[1][0]}.` : ''}`,
    estrellas,
    texto: comentario || undefined,
    pedidoId: p.id,
    en: t,
  })
  const nuevo = sumarCalificacion(n.calificacion, n.totalResenas, estrellas)
  n.calificacion = nuevo.calificacion
  n.totalResenas = nuevo.totalCalificaciones
  p.resenado = true
  tocar(p, t)
  anotar(db, 'sistema', `${c.nombre} reseñó a ${n.nombre} con ${estrellas} ★`)
}

// ---------- Servicio ↔ pedido (lo llama nucleo.ts) ----------

function pedidosDelServicio(db: DB, s: Servicio): Pedido[] {
  const ids = s.entregas?.length ? s.entregas.map((e) => e.pedidoId) : s.pedidoId ? [s.pedidoId] : []
  return ids.map((id) => db.pedidos.find((p) => p.id === id)).filter((p): p is Pedido => Boolean(p))
}

/** Un domiciliario aceptó el servicio. */
export function alAceptarServicio(db: DB, s: Servicio, t: number): void {
  for (const p of pedidosDelServicio(db, s)) if (p.estado === 'con_domiciliario') deSistema(db, p, 'Tu domiciliario va por tu pedido al negocio', t)
}

/** El domiciliario recogió en el negocio. */
export function alRecoger(db: DB, s: Servicio, t: number): void {
  for (const p of pedidosDelServicio(db, s)) if (p.estado === 'con_domiciliario') deSistema(db, p, 'Tu pedido salió del negocio y va en camino', t)
}

/** Ruta: se entregó una parada (CU-71). */
export function alEntregarParada(db: DB, e: EntregaRuta, t: number): void {
  const p = db.pedidos.find((x) => x.id === e.pedidoId)
  if (!p || p.estado !== 'con_domiciliario') return
  p.estado = 'entregado'
  tocar(p, t)
  deSistema(db, p, 'Tu pedido fue entregado. ¡Gracias por pedir! Cuéntanos cómo te fue con una reseña', t)
  avisarPedido(db, p, 'Tu pedido fue entregado', 'Cuéntanos cómo te fue con una reseña', t)
}

/** Ruta: nadie recibió en una parada; ese pedido se cancela y la ruta sigue. */
export function alFallarParada(db: DB, e: EntregaRuta, t: number): void {
  const p = db.pedidos.find((x) => x.id === e.pedidoId)
  if (!p || p.estado !== 'con_domiciliario') return
  p.estado = 'cancelado'
  p.canceladoPor = 'sistema'
  tocar(p, t)
  deSistema(db, p, 'Nadie recibió tu pedido en la dirección y el domiciliario siguió con la ruta. Escríbenos para resolverlo', t)
}

/** CU-26: el servicio finalizó → pedido entregado (o ruta finalizada). */
export function alFinalizarServicio(db: DB, s: Servicio, t: number): void {
  if (s.rutaId) {
    const r = db.rutas.find((x) => x.id === s.rutaId)
    if (r) r.estado = 'finalizada'
    return
  }
  for (const p of pedidosDelServicio(db, s)) {
    if (p.estado !== 'con_domiciliario') continue
    p.estado = 'entregado'
    tocar(p, t)
    deSistema(db, p, 'Tu pedido fue entregado. ¡Gracias por pedir! Cuéntanos cómo te fue con una reseña', t)
    avisarPedido(db, p, 'Tu pedido fue entregado', 'Cuéntanos cómo te fue con una reseña', t)
  }
}

/** El servicio se canceló o se archivó sin entregar. */
export function alTerminarSinEntregar(db: DB, s: Servicio, motivo: string, t: number): void {
  if (s.rutaId) {
    const r = db.rutas.find((x) => x.id === s.rutaId)
    if (r) r.estado = 'cancelada'
  }
  for (const p of pedidosDelServicio(db, s)) {
    if (p.estado !== 'con_domiciliario') continue
    p.estado = 'cancelado'
    p.canceladoPor = 'sistema'
    tocar(p, t)
    deSistema(db, p, `No pudimos entregar tu pedido: ${motivo}. Escríbenos para resolverlo`, t)
    avisarPedido(db, p, 'No pudimos entregar tu pedido', `${motivo.charAt(0).toUpperCase()}${motivo.slice(1)}`, t)
  }
}

// ---------- Rutas compartidas (CU-69, CU-70, CU-71) ----------

export function rutaVista(db: DB, r: RutaCompartida, clienteId?: string): RutaVista {
  const n = db.negocios.find((x) => x.id === r.negocioId)
  const vivos = pedidosVivos(db, r)
  return copia({
    ruta: r,
    negocio: { id: r.negocioId, nombre: n?.nombre ?? 'Negocio', emoji: n?.emoji ?? '🛍️' },
    origen: nombreMunicipio(db, r.origenMunicipioId),
    destino: nombreMunicipio(db, r.destinoMunicipioId),
    cuposLibres: Math.max(0, r.cupos - vivos.length),
    faltanParaMinimo: Math.max(0, r.minimo - vivos.length),
    miPedidoId: clienteId ? vivos.find((p) => p.clienteId === clienteId)?.id : undefined,
  })
}

/** Rutas abiertas hacia un municipio (en las que todavía se puede pedir). */
export function rutasAbiertasHacia(db: DB, municipioId: string, t: number): RutaCompartida[] {
  return db.rutas.filter((r) => r.estado === 'abierta' && r.destinoMunicipioId === municipioId && t < r.cierraEn).sort((a, b) => a.saleEn - b.saleEn)
}

/** Un cliente bot toma un cupo de la ruta (pedido ya listo, contraentrega). */
function sumarPedidoBot(db: DB, r: RutaCompartida, t: number): boolean {
  const vivos = pedidosVivos(db, r)
  if (vivos.length >= r.cupos) return false
  const bot = BOTS_CLIENTE.find((b) => !vivos.some((p) => p.clienteId === b.id) && db.usuarios.some((u) => u.id === b.id))
  if (!bot) return false
  const destinos = db.direcciones.filter((d) => d.municipioId === r.destinoMunicipioId && !d.rural)
  const d = destinos[Math.floor(Math.random() * destinos.length)]
  const p = armarPedidoEnRuta({
    id: nuevoId('pd'),
    ruta: r,
    clienteId: bot.id,
    productos: db.productos.filter((x) => x.negocioId === r.negocioId),
    destino: d ? { texto: d.texto, punto: d.punto } : { texto: `Parque principal de ${nombreMunicipio(db, r.destinoMunicipioId)}`, punto: centroDe(db, r.destinoMunicipioId) },
    rand: Math.random,
    t,
  })
  db.pedidos.push(p)
  r.pedidos.push(p.id)
  escribirEnChat(db, p.negocioId, p.clienteId, { de: 'cliente', tipo: 'pedido', pedidoId: p.id, texto: resumenItems(p), en: t })
  return true
}

/**
 * CU-70: cierre a la hora límite. Con el mínimo → 'lista'. Sin el mínimo → 'sin_minimo' y el
 * negocio propone por chat un domicilio mayor a cada cliente (o 'cancelada' si no hay pedidos).
 * Fuera del escenario "Ruta sin mínimo", los clientes bot de última hora completan el mínimo.
 */
export function cerrarRuta(db: DB, r: RutaCompartida, t: number): void {
  if (r.estado !== 'abierta') noPermitido('Esa ruta ya está cerrada')
  if (!db.config.bots.rutaSinMinimo) while (pedidosVivos(db, r).length < r.minimo && sumarPedidoBot(db, r, t));
  const n = negocioDe(db, r.negocioId)
  const vivos = pedidosVivos(db, r)
  if (rutaCompletaMinimo(vivos.length, r.minimo)) {
    r.estado = 'lista'
    for (const p of vivos) deSistema(db, p, `¡Tu ruta sale! ${n.nombre} sale hacia ${nombreMunicipio(db, r.destinoMunicipioId)} a las ${hora(r.saleEn)}`, t)
    anotar(db, 'sistema', `Ruta de ${n.nombre} cerrada con ${vivos.length} pedidos: sale a las ${hora(r.saleEn)}`)
    return
  }
  if (!vivos.length) {
    r.estado = 'cancelada'
    anotar(db, 'sistema', `Ruta de ${n.nombre} cerrada sin pedidos`)
    return
  }
  r.estado = 'sin_minimo'
  const nuevo = precioSinMinimo(r, vivos.length)
  for (const p of vivos) {
    p.propuestaRuta = { domicilio: nuevo, estado: 'propuesta' }
    tocar(p, t)
    delNegocio(
      db,
      p,
      `La ruta no completó el mínimo de ${r.minimo} pedidos (van ${vivos.length}). Podemos salir igual si el domicilio queda en ${dinero(nuevo)} (antes ${dinero(p.domicilio)}). ¿Acepta? Si no, cancelamos su pedido`,
      t,
    )
  }
  anotar(db, 'negocio', `${n.nombre}: la ruta no completó el mínimo (${vivos.length} de ${r.minimo}). Propone ${dinero(nuevo)} por pedido`)
}

/** CU-70 2a: cuando nadie tiene la propuesta pendiente, la ruta sale con quienes aceptaron o se cancela. */
function resolverSinMinimo(db: DB, r: RutaCompartida, t: number): void {
  if (r.estado !== 'sin_minimo') return
  const vivos = pedidosVivos(db, r)
  if (vivos.some((p) => p.propuestaRuta?.estado === 'propuesta')) return
  const n = negocioDe(db, r.negocioId)
  if (!vivos.length) {
    r.estado = 'cancelada'
    anotar(db, 'negocio', `${n.nombre} canceló la ruta de las ${hora(r.saleEn)}: nadie aceptó el nuevo valor`)
    return
  }
  r.estado = 'lista'
  for (const p of vivos) deSistema(db, p, `¡Tu ruta sale! ${n.nombre} sale a las ${hora(r.saleEn)}`, t)
  anotar(db, 'negocio', `${n.nombre}: la ruta sale igual con ${vivos.length} pedidos`)
}

/** A la hora de buscar domiciliario: servicio con una entrega por pedido listo (CU-71). */
function salirRuta(db: DB, r: RutaCompartida, t: number): void {
  const n = negocioDe(db, r.negocioId)
  const vivos = pedidosVivos(db, r)
  const listos = vivos.filter((p) => p.estado === 'preparando' && p.destino && p.formaPago)
  for (const p of vivos.filter((x) => !listos.includes(x))) {
    cancelarInterno(db, p, 'sistema', t)
    deSistema(db, p, 'La ruta salió y tu pedido no alcanzó a quedar listo (faltó la dirección o el pago). Escríbenos si ya pagaste', t)
  }
  if (!listos.length) {
    r.estado = 'cancelada'
    anotar(db, 'sistema', `Ruta de ${n.nombre} cancelada: ningún pedido quedó listo`)
    return
  }
  const usados = new Set<string>()
  const entregas: EntregaRuta[] = ordenarParadas(n.punto, listos).map((p) => {
    let codigo = generarCodigos().entrega
    while (usados.has(codigo)) codigo = generarCodigos().entrega
    usados.add(codigo)
    return {
      pedidoId: p.id,
      clienteId: p.clienteId,
      destino: { texto: p.destino!.texto, punto: { ...p.destino!.punto } },
      codigo,
      cobrarAlEntregar: montosPedido(p.subtotal, p.domicilio, p.formaPago!).aPagarAlDomiciliario,
    }
  })
  const adelanto = listos.reduce((x, p) => x + montosPedido(p.subtotal, p.domicilio, p.formaPago!).adelanto, 0)
  const s = N.crearServicioPedido(
    db,
    {
      clienteId: entregas[0]!.clienteId,
      negocio: n,
      destino: entregas[0]!.destino,
      tarifa: listos.reduce((x, p) => x + p.domicilio, 0),
      adelanto,
      programadoPara: r.saleEn,
      entregas,
      rutaId: r.id,
      descripcion: descripcionServicio(n, listos),
    },
    t,
  )
  r.estado = 'en_curso'
  r.servicioId = s.id
  for (const p of listos) {
    p.estado = 'con_domiciliario'
    p.servicioId = s.id
    p.saleEn = r.saleEn
    tocar(p, t)
    deSistema(db, p, 'Ya estamos buscando el domiciliario de la ruta. Puedes ver el seguimiento desde el pedido', t)
  }
  anotar(db, 'sistema', `La ruta de ${n.nombre} busca domiciliario: ${entregas.length} entregas (comisión ${dinero(CONFIG.comision.porRutaCompartida)})`)
}

/** Abre la siguiente ruta de cada plantilla para que siempre haya alguna abierta. */
function abrirRutasQueFalten(db: DB, t: number, avisar: Set<string>): void {
  for (const pl of PLANTILLAS_RUTA) {
    if (!db.negocios.some((n) => n.id === pl.negocioId)) continue
    if (db.rutas.some((r) => r.negocioId === pl.negocioId && r.estado === 'abierta' && t < r.cierraEn)) continue
    let saleEn = proximaSalida(t, pl.sale)
    if (db.rutas.some((r) => r.id === idRuta(pl.negocioId, saleEn))) saleEn = salidaDelDia(saleEn, pl.sale, 1)
    const id = idRuta(pl.negocioId, saleEn)
    if (db.rutas.some((r) => r.id === id)) continue
    db.rutas.push(armarRuta(id, pl, saleEn))
    avisar.add('_')
  }
}

/**
 * Temporizador de rutas (CU-70): relleno con clientes bot, cierre a la hora límite, salida
 * (servicio con entregas) a `saleEn - buscarAntesDeProgramadoMs` y rutas nuevas. Devuelve los
 * usuarios a avisar (vacío = no cambió nada).
 */
export function procesarRutas(db: DB, t: number): Set<string> {
  const avisar = new Set<string>()
  const cfg = db.config.bots
  const tocados = (r: RutaCompartida) => pedidosVivos(db, r).forEach((p) => avisar.add(p.clienteId))
  for (const r of db.rutas) {
    if (r.estado === 'abierta') {
      const falta = r.minimo - pedidosVivos(db, r).length
      if (!cfg.rutaSinMinimo && falta > 0 && t < r.cierraEn && t >= r.cierraEn - falta * CONFIG.pedidos.rellenoRutaCadaMs && sumarPedidoBot(db, r, t)) avisar.add('_')
      if (t >= r.cierraEn) {
        cerrarRuta(db, r, t)
        tocados(r)
        avisar.add('_')
      }
    }
    const salida = r.saleEn - CONFIG.buscarAntesDeProgramadoMs
    if (r.estado === 'sin_minimo') {
      if (t >= salida) {
        // Quien no respondió la propuesta a tiempo queda por fuera.
        for (const p of pedidosVivos(db, r).filter((x) => x.propuestaRuta?.estado === 'propuesta')) {
          p.propuestaRuta!.estado = 'rechazada'
          cancelarInterno(db, p, 'sistema', t)
          deSistema(db, p, 'No respondiste la propuesta del negocio a tiempo y tu pedido se canceló', t)
          avisar.add(p.clienteId)
        }
      }
      const antes = r.estado
      resolverSinMinimo(db, r, t)
      if (r.estado !== antes) tocados(r)
    }
    if (r.estado === 'lista' && t >= salida) {
      tocados(r)
      salirRuta(db, r, t)
      avisar.add('_')
    }
  }
  abrirRutasQueFalten(db, t, avisar)
  return avisar
}

// ---------- Vistas ----------

export function vistaPedido(db: DB, p: Pedido, t: number): VistaPedido {
  const n = negocioDe(db, p.negocioId)
  const montos = p.formaPago ? montosPedido(p.subtotal, p.domicilio, p.formaPago) : { aTransferir: 0, aPagarAlDomiciliario: 0 }
  const transfiere = Boolean(p.formaPago && p.formaPago !== 'contraentrega')
  const ruta = p.rutaId ? db.rutas.find((r) => r.id === p.rutaId) : undefined
  void t
  return copia({
    pedido: p,
    negocio: { id: n.id, nombre: n.nombre, emoji: n.emoji, color: n.color, direccion: n.direccion },
    cuentaNegocio: transfiere ? n.cuenta : undefined,
    aTransferir: montos.aTransferir,
    aPagarAlDomiciliario: montos.aPagarAlDomiciliario,
    ruta: ruta ? rutaVista(db, ruta, p.clienteId) : undefined,
    puede: {
      definirEntrega: p.estado === 'confirmado' || (p.estado === 'esperando_pago' && !p.comprobante),
      subirComprobante: p.estado === 'esperando_pago' || (p.estado === 'pago_en_revision' && Boolean(p.pagoNoAparece)),
      cancelar: ANTES_DE_DOMICILIARIO.includes(p.estado),
      responderPropuestaRuta: p.propuestaRuta?.estado === 'propuesta' && p.estado !== 'cancelado',
      resenar: p.estado === 'entregado' && !p.resenado,
    },
  })
}

/** ResumenNegocio para un cliente (RN-38 / RN-43: insignia de ruta abierta hacia su municipio). */
export function resumenNegocio(db: DB, n: Negocio, c: Cliente, t: number): ResumenNegocio {
  const ruta = n.municipioId !== c.municipioId ? rutasAbiertasHacia(db, c.municipioId, t).find((r) => r.negocioId === n.id) : undefined
  const desde = centroDe(db, c.municipioId)
  return copia({
    negocio: n,
    municipio: nombreMunicipio(db, n.municipioId),
    abierto: estaAbierto(n, t),
    favorito: c.favoritos.includes(n.id),
    rutaAbierta: ruta ? { id: ruta.id, saleEn: ruta.saleEn, estado: ruta.estado } : undefined,
    distanciaKm: n.municipioId !== c.municipioId ? Math.round(distanciaM(desde, centroDe(db, n.municipioId)) / 100) / 10 : undefined,
  })
}
