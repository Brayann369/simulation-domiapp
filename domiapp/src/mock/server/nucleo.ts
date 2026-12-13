// Núcleo del servicio (CU-17..CU-29, CU-53, CU-54, CU-66, CU-67) sobre la base simulada.
// Funciones que operan dentro de mutar(): reciben la base, el servicio, quién actúa y el instante.
// Las usan la API (servicios.ts / chat.ts, con el usuario de la sesión) y los bots (con el
// usuario por el que actúan). Toda validación ocurre ANTES de cambiar algo, para que un error
// no deje cambios a medias. Toda transición pasa por domain/rules/estados.ts.
// V6: las diferencias por tipo (personas, niño, compras, pago, acarreo) salen de domain/rules/tipos.ts.
// V7: servicios de tipo 'pedido' que crea el negocio (CU-40), programados (RN-19) y rutas
// compartidas con varias entregas (CU-71). Lo propio del pedido vive en pedidosNucleo.ts.
import { lugarDelVendedor } from '@/domain/rules/plaza/mercado'
import type {
  ClientePublico,
  OfertaServicio,
  PrestadorPublico,
  ResponsableDisponible,
  SolicitudServicio,
  VistaServicio,
  Cotizacion,
} from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG } from '@/domain/config'
import { dinero, hora, nombreCorto } from '@/domain/formato'
import { ordenarCandidatos, ordenarResponsables } from '@/domain/rules/asignacion'
import {
  conPaquete,
  faltaReferencia,
  limpiarReferencia,
  normalizarTrayecto,
  puedeAcordarOtroPrecio,
  puntosConocidos,
  resumenParaChat,
  tarifaBaseDe,
  tarifaBaseDelServicio,
  trayectoIncierto,
} from '@/domain/rules/llevarme'
import { estrellasValidas, sumarCalificacion } from '@/domain/rules/calificacion'
import { codigoCorrecto, etapaActual, generarCodigos } from '@/domain/rules/codigos'
import { enCurso, esFinal, registrarEvento, transicionar } from '@/domain/rules/estados'
import { distanciaM, fueraDelCasco } from '@/domain/rules/geo'
import { rechazosDelDia } from '@/domain/rules/retardos'
import { claveDia } from '@/domain/rules/rodamiento'
import { crearRecorrido, distanciaRutaM, llego, msRestantes, posicionEn } from '@/domain/rules/ruta'
import { calcularTarifa } from '@/domain/rules/tarifa'
import { adelantoPasaTope, montosPedido } from '@/domain/rules/pedidos'
import {
  esCompras,
  esDelicado,
  esNino,
  esPago,
  esResponsable,
  esTraslado,
  exigeVerificado,
  pasaTope,
  puedeDevolverNino,
  puedeEditarCompras,
  puedeEmergencia,
  puedeFinalizar,
  puedeFotoEntrega,
  puedeSubirComprobante,
  puntoObjetivo,
  totalCompras,
  vaDeRegreso,
} from '@/domain/rules/tipos'
import type { PerfilResponsable } from '@/api'
import type { CargaAcarreo, Calificacion, Cliente, EntregaRuta, FormaPago, Id, ItemCompra, Lugar, MensajeChat, Negocio, Paquete, PorteMoto, PreferenciasCompra, Prestador, Punto, Referencia, Servicio, VehiculoCarga, Viajero } from '@/domain/types'
import { conListaDetallada, empezoAComprar, errorDeFila, lugaresDe, normalizarFilas, SI_NO_HAY, tarifaBaseCompras } from '@/domain/rules/compras'
import { conPagoAbierto, MAXIMO_QUE } from '@/domain/rules/pago'
import { avisoOtroVehiculo, cargaExplicada, conCargaDetallada, esVehiculoCarga, MAXIMO_QUE_ES, VEHICULOS_CARGA } from '@/domain/rules/acarreo'
import { esCliente, esPrestador } from '@/domain/types'
import { nuevoId, type DB, type EstadoChat } from '../db'
import { anotar, buscarPrestador, buscarUsuario, copia, estadoEfectivo } from './util'
import { aplicarRechazo, deudaRodamiento, volverALaFilaTrasServicio } from './trabajo'
import * as P from './pedidosNucleo'
import * as M from './moderacionNucleo'
import { comentariosDeMuestra } from '../seed/resenas'
import { notificar, notificarClientes } from './notificar'

export type Lado = 'cliente' | 'prestador'

export const MENSAJE_RN32 =
  'Entendemos que tuviste un inconveniente; te rogamos evitar volver a cancelar un servicio. Todo nos cuesta.'
export const SIGUIENTE_VERSION = 'Llega en la siguiente versión'

// ---------- Búsquedas de apoyo ----------

export function servicioDe(db: DB, id: string): Servicio {
  const s = db.servicios.find((x) => x.id === id)
  if (!s) throw new ApiError('no_encontrado', 'No encontramos ese servicio')
  return s
}

function clienteDe(db: DB, id: string): Cliente {
  const u = buscarUsuario(db, id)
  if (!esCliente(u)) throw new ApiError('no_permitido', 'No es un cliente')
  return u
}

/** Lado desde el que mira el usuario; no_encontrado si el servicio no es suyo. */
export function ladoDe(s: Servicio, usuarioId: string): Lado {
  if (s.clienteId === usuarioId || esClienteDeRuta(s, usuarioId)) return 'cliente'
  if (s.prestadorId === usuarioId) return 'prestador'
  throw new ApiError('no_encontrado', 'No encontramos ese servicio')
}

/** CU-71: el usuario tiene una entrega en esta ruta compartida. */
export function esClienteDeRuta(s: Servicio, usuarioId: string): boolean {
  return Boolean(s.entregas?.some((e) => e.clienteId === usuarioId))
}

/** El servicio es del cliente (dueño o con una entrega en la ruta). */
export function esDelCliente(s: Servicio, usuarioId: string): boolean {
  return s.clienteId === usuarioId || esClienteDeRuta(s, usuarioId)
}

/** Cliente de la etapa actual: en una ruta, el de la parada en curso. */
export function clienteEnTurno(s: Servicio): string {
  return s.entregas?.length ? (s.entregas[s.entregaActual ?? 0]?.clienteId ?? s.clienteId) : s.clienteId
}

/** V7: servicio de un pedido a un negocio (o de una ruta compartida). */
export function esDePedido(s: Servicio): boolean {
  return s.tipo === 'pedido' && Boolean(s.pedidoId || s.entregas?.length)
}

function exigirCliente(s: Servicio, usuarioId: string): void {
  if (s.clienteId !== usuarioId) throw new ApiError('no_encontrado', 'No encontramos ese servicio')
}

function exigirPrestador(s: Servicio, usuarioId: string): void {
  if (s.prestadorId !== usuarioId) throw new ApiError('no_encontrado', 'Este servicio ya no está a tu cargo')
}

function noPermitido(mensaje: string): never {
  throw new ApiError('no_permitido', mensaje)
}

/** Interesados en un cambio del servicio: cliente, prestador asignado y prestador con oferta. */
export function interesados(s: Servicio): string[] {
  const ids = [s.clienteId, s.prestadorId, s.busqueda?.oferta?.prestadorId, ...(s.entregas ?? []).map((e) => e.clienteId)]
  return [...new Set(ids.filter((x): x is string => Boolean(x)))]
}

function palabraPrestador(p: Prestador): string {
  return p.rol === 'conductor_carga' ? 'conductor' : 'domiciliario'
}

function duracionBusqueda(s: Servicio): number {
  return s.tipo === 'acarreo' ? CONFIG.tiempos.busquedaAcarreoMs : CONFIG.tiempos.busquedaMs
}

function nuevaRonda(s: Servicio, ronda: number, t: number, descartados: Id[] = []): void {
  s.busqueda = { ronda, iniciadaEn: t, venceEn: t + duracionBusqueda(s), descartados }
}

/** RN-34: fuera del casco urbano o en otro municipio distinto al del cliente. */
export function esFueraDelPueblo(db: DB, p: Punto, municipioCliente: string): boolean {
  const m = [...db.municipios].sort((a, b) => distanciaM(p, a.centro) - distanciaM(p, b.centro))[0]
  if (!m) return false
  return m.id !== municipioCliente || fueraDelCasco(p, m)
}

/** Posición del prestador ahora: sobre su recorrido o donde quedó. */
export function posicionActual(s: Servicio, p: Prestador, t: number): Punto {
  return s.recorrido && enCurso(s.estado) ? posicionEn(s.recorrido, t) : p.ubicacion
}

// ---------- Chat ----------

function mensajesDe(db: DB, servicioId: string): MensajeChat[] {
  return db.mensajes.filter((m) => m.servicioId === servicioId)
}

export function estadoChat(db: DB, servicioId: string): EstadoChat {
  return db.chats[servicioId] ?? { desde: 0, leidos: { cliente: 0, prestador: 0 } }
}

/** Mensajes que ven cliente y prestador actual (lo de prestadores anteriores queda guardado, oculto). */
export function mensajesVisibles(db: DB, servicioId: string): MensajeChat[] {
  return mensajesDe(db, servicioId).slice(estadoChat(db, servicioId).desde)
}

/** Mensajes que ve este usuario (V7: los de sistema dirigidos a otro quedan ocultos). */
export function mensajesPara(db: DB, servicioId: string, usuarioId: string): MensajeChat[] {
  return mensajesVisibles(db, servicioId).filter((m) => !m.paraUsuarioId || m.paraUsuarioId === usuarioId)
}

export function sinLeer(db: DB, s: Servicio, lado: Lado, usuarioId?: string): number {
  if (!s.chatVisible) return 0
  const todos = mensajesDe(db, s.id)
  const ch = estadoChat(db, s.id)
  return todos
    .slice(Math.max(ch.desde, ch.leidos[lado]))
    .filter((m) => m.de !== lado && (!usuarioId || !m.paraUsuarioId || m.paraUsuarioId === usuarioId)).length
}

/** Marca leído; devuelve true si cambió algo. */
export function marcarLeido(db: DB, s: Servicio, lado: Lado): boolean {
  const total = mensajesDe(db, s.id).length
  const ch = estadoChat(db, s.id)
  if (ch.leidos[lado] === total) return false
  db.chats[s.id] = { ...ch, leidos: { ...ch.leidos, [lado]: total } }
  return true
}

/** Abre el chat para un prestador nuevo: lo anterior queda oculto para los dos. */
function abrirChat(db: DB, s: Servicio): void {
  const total = mensajesDe(db, s.id).length
  db.chats[s.id] = { desde: total, leidos: { cliente: total, prestador: total } }
  s.chatVisible = true
}

export function agregarMensaje(db: DB, s: Servicio, m: Omit<MensajeChat, 'id' | 'servicioId'>): MensajeChat {
  const msg: MensajeChat = { id: nuevoId('m'), servicioId: s.id, ...m }
  db.mensajes.push(msg)
  // Quien escribe ya leyó todo lo anterior.
  if (m.de !== 'sistema') marcarLeido(db, s, m.de)
  return msg
}

function sistema(db: DB, s: Servicio, texto: string, t: number, paraUsuarioId?: string): void {
  agregarMensaje(db, s, { de: 'sistema', tipo: 'texto', texto, en: t, ...(paraUsuarioId ? { paraUsuarioId } : {}) })
}

/** Foto, video y audio de una referencia, cada uno en su mensaje. */
function publicarAdjuntos(db: DB, s: Servicio, r: Referencia | undefined, titulo: string, t: number): void {
  if (r?.foto) agregarMensaje(db, s, { de: 'cliente', tipo: 'foto', texto: titulo, foto: r.foto, en: t })
  if (r?.video) agregarMensaje(db, s, { de: 'cliente', tipo: 'video', texto: titulo, video: { ...r.video }, en: t })
  if (r?.audio) agregarMensaje(db, s, { de: 'cliente', tipo: 'audio', texto: titulo, audio: { ...r.audio }, en: t })
}

/**
 * "Llevarme", paquete y compras (Diseños 2 y 3) y pago (Diseño 2): lo que el cliente escogió, como primeros mensajes del chat. Se publica cada vez que un
 * prestador acepta, porque abrirChat() oculta lo anterior.
 */
function publicarResumen(db: DB, s: Servicio, t: number): void {
  if (!s.viajero && !s.paquete && !s.preferenciasCompra && !conPagoAbierto(s) && !conCargaDetallada(s)) return
  agregarMensaje(db, s, { de: 'cliente', tipo: 'texto', texto: resumenParaChat(s), en: t })
  const lugar = (l: Lugar, nombre: string) => {
    if (!l.sinPunto) agregarMensaje(db, s, { de: 'cliente', tipo: 'ubicacion', texto: nombre, punto: { ...l.punto }, en: t })
    publicarAdjuntos(db, s, l.referencia, nombre, t)
  }
  if (s.preferenciasCompra) {
    // El origen es solo el centro del pueblo: no se comparte como ubicación.
    agregarMensaje(db, s, { de: 'cliente', tipo: 'lista', texto: 'Lista de compras', en: t })
    const audio = s.preferenciasCompra.audioNotas
    if (audio) agregarMensaje(db, s, { de: 'cliente', tipo: 'audio', texto: 'Notas', audio: { ...audio }, en: t })
  } else lugar(s.origen, conPagoAbierto(s) ? 'Dónde recoger el dinero' : conCargaDetallada(s) ? 'Dónde se carga' : 'Punto de recogida')
  if (!s.destinoPorDefinir) lugar(s.destino, s.viajero ? 'Destino' : conPagoAbierto(s) ? 'Dónde pagar' : conCargaDetallada(s) ? 'Dónde se descarga' : 'Punto de entrega')
  if (conCargaDetallada(s)) {
    publicarAdjuntos(db, s, s.carga?.referencia, 'La carga', t)
    const audio = s.carga?.audioNotas
    if (audio) agregarMensaje(db, s, { de: 'cliente', tipo: 'audio', texto: 'Notas', audio: { ...audio }, en: t })
  }
  publicarAdjuntos(db, s, s.pago?.referencia, 'El recibo', t)
  publicarAdjuntos(db, s, s.paquete?.referencia, 'El paquete', t)
  publicarAdjuntos(db, s, s.viajero?.referencia, s.viajero?.quien === 'nino' ? 'Sobre el niño' : 'Sobre quien viaja', t)
}

/** CU-28 */
export function enviarMensaje(db: DB, s: Servicio, usuarioId: string, m: { texto?: string; foto?: string; punto?: Punto }, t: number): MensajeChat {
  const lado = ladoDe(s, usuarioId)
  if (!s.chatVisible) noPermitido('El chat de este servicio ya no está disponible')
  const texto = m.texto?.trim()
  if (!texto && !m.foto && !m.punto) throw new ApiError('datos_invalidos', 'Escribe un mensaje')
  if (texto && texto.length > 500) throw new ApiError('datos_invalidos', 'El mensaje es muy largo')
  return agregarMensaje(db, s, {
    de: lado,
    tipo: m.foto ? 'foto' : m.punto ? 'ubicacion' : 'texto',
    texto: texto || undefined,
    foto: m.foto,
    punto: m.punto,
    en: t,
  })
}

// ---------- Cotizar y solicitar (CU-17, CU-18, CU-44, CU-49) ----------

/** Centro del pueblo del cliente: punto aproximado de las direcciones que no están en el mapa. */
function centroDe(db: DB, cliente: Cliente): Punto {
  return (db.municipios.find((m) => m.id === cliente.municipioId) ?? db.municipios[0]!).centro
}

export function cotizacion(db: DB, cliente: Cliente, pedida: SolicitudServicio, t: number): Cotizacion {
  const sol = normalizarTrayecto(pedida, centroDe(db, cliente))
  const fuera = puntosConocidos(sol).some((p) => esFueraDelPueblo(db, p, cliente.municipioId))
  const dist = distanciaRutaM(sol.origen.punto, sol.destino.punto)
  // El acarreo siempre es por acordar: sin descarga o sin punto no hay tarifa base.
  const base = !fuera && trayectoIncierto(sol) && sol.tipo !== 'acarreo'
  const filas = conListaDetallada(sol) ? normalizarFilas(sol.listaCompras ?? []) : undefined
  const lugares = filas ? lugaresDe(filas).length : limpiarLugares(sol.lugares).length
  const renglones = filas ? filas.length : (sol.listaCompras?.filter((i) => i.texto?.trim()).length ?? 0)
  const tarifaBase = filas ? tarifaBaseCompras(lugares, renglones) : tarifaBaseDe(sol.tipo)
  const { tarifa, motivoPorAcordar } = base ? { tarifa: tarifaBase, motivoPorAcordar: undefined } : calcularTarifa({
    tipo: sol.tipo,
    subtipo: sol.tipo === 'mandado' ? (sol.subtipo ?? 'paquete') : undefined,
    distanciaM: dist,
    fueraDelPueblo: fuera,
    lugares,
    renglones,
  })
  const vehiculoRef = sol.tipo === 'acarreo' ? 'camioneta' : 'moto'
  const duracionMin = Math.round(crearRecorrido(sol.origen.punto, sol.destino.punto, vehiculoRef, t).duracionMs / 60_000)
  const disponibles = esDelicado(normalizada(sol))
    ? responsablesLibres(db, sol.origen.punto, cliente, t)
    : ordenarCandidatos(
        { tipo: sol.tipo, origen: sol.origen },
        db.usuarios.filter(esPrestador),
        { ahora: t, ocupados: ocupados(db), bloqueados: cliente.bloqueados, descartados: [], conRodamientoPendiente: conDeuda(db) },
      )
  const motos = (porte: PorteMoto) => disponibles.filter((p) => p.vehiculo.tipo === 'moto' && p.vehiculo.porte === porte).length
  return {
    distanciaM: dist,
    fueraDelPueblo: fuera,
    tarifa,
    motivoPorAcordar,
    duracionMin: Math.max(1, duracionMin),
    prestadoresDisponibles: disponibles.length,
    ...(base ? { tarifaBase: true } : {}),
    ...(sol.tipo === 'personas' ? { motos: { grande: motos('grande'), bajita: motos('bajita') } } : {}),
    ...(conCargaDetallada(sol) ? { vehiculosCarga: Object.fromEntries(VEHICULOS_CARGA.map((v) => [v, disponibles.filter((p) => p.vehiculo.tipo === v).length])) as Record<VehiculoCarga, number> } : {}),
  }
}

/** Para quién es el viaje, ya limpio. El nombre de otra persona es opcional. */
function viajeroDe(v: Viajero): Viajero {
  if (!['yo', 'nino', 'otra'].includes(v.quien)) throw new ApiError('datos_invalidos', 'Dinos quién viaja')
  const nombre = v.nombre?.trim().slice(0, 80)
  const r: Viajero = { quien: v.quien }
  if (v.quien === 'otra' && nombre) r.nombre = nombre
  const ref = limpiarReferencia(v.referencia)
  if (ref) r.referencia = ref
  return r
}

/** Acarreo del Diseño 2, ya limpio: hace falta explicar la carga con algo y un vehículo válido (o "No sé"). */
function cargaDetallada(c: CargaAcarreo): CargaAcarreo {
  if (c.vehiculo !== 'no_se' && !esVehiculoCarga(c.vehiculo)) throw new ApiError('datos_invalidos', 'Elige un vehículo')
  // Lo escrito va en `descripcion`; la referencia guarda solo foto, video y audio.
  const descripcion = (c.descripcion?.trim() || c.referencia?.texto?.trim() || '').slice(0, MAXIMO_QUE_ES)
  const referencia = limpiarReferencia(c.referencia && { ...c.referencia, texto: undefined })
  if (!cargaExplicada({ descripcion, referencia })) throw new ApiError('datos_invalidos', 'Cuéntanos qué hay que llevar: escríbelo, o manda una foto, un video o un audio')
  const r: CargaAcarreo = { descripcion, vehiculo: c.vehiculo }
  if (referencia) r.referencia = referencia
  if (referencia?.foto) r.foto = referencia.foto
  if (c.audioNotas) r.audioNotas = { ...c.audioNotas }
  return r
}

/** Quién paga y las ayudas del paquete, ya limpios. */
function paqueteDe(p: Paquete): Paquete {
  if (p.paga !== 'cliente' && p.paga !== 'recibe') throw new ApiError('datos_invalidos', 'Dinos quién paga')
  const ref = limpiarReferencia(p.referencia)
  return ref ? { paga: p.paga, referencia: ref } : { paga: p.paga }
}

/** Qué hacer si no hay algo, aviso del tope y audio de las notas, ya limpios. */
function preferenciasDe(p: PreferenciasCompra): PreferenciasCompra {
  if (!(p.siNoHay in SI_NO_HAY)) throw new ApiError('datos_invalidos', 'Dinos qué hacer si no hay un producto')
  const r: PreferenciasCompra = { siNoHay: p.siNoHay }
  if (p.pasaTope) r.pasaTope = true
  if (p.audioNotas) r.audioNotas = { ...p.audioNotas }
  return r
}

/** Pago del Diseño 2: basta con decir qué se paga o mandar foto, audio o datos; dónde y valor son opcionales. */
function pagoAbierto(sol: SolicitudServicio): NonNullable<Servicio['pago']> {
  const p = sol.pago!
  const que = (p.que ?? '').trim().slice(0, MAXIMO_QUE)
  const referencia = limpiarReferencia(p.referencia)
  if (!que && !referencia) throw new ApiError('datos_invalidos', 'Cuéntanos qué hay que pagar, o sube la foto o un audio del recibo')
  const valor = p.valor ?? 0
  if (!Number.isInteger(valor) || valor < 0 || valor > 50_000_000) throw new ApiError('datos_invalidos', 'Escribe el valor a pagar en pesos')
  const donde = sol.destinoPorDefinir ? '' : (p.donde ?? '').trim().slice(0, 80) || sol.destino.texto.trim()
  const r: NonNullable<Servicio['pago']> = { que, donde, valor, abierto: true }
  if (referencia) r.referencia = referencia
  return r
}

/** Lista de los Diseños 2 y 3: cada fila con su lugar, foto y audio. Los lugares salen de las filas. */
function listaDetallada(sol: SolicitudServicio): Partial<Servicio> {
  const filas = sol.listaCompras ?? []
  const mala = filas.map(errorDeFila).find(Boolean)
  if (mala) throw new ApiError('datos_invalidos', mala)
  const listaCompras = normalizarFilas(filas)
  if (!listaCompras.length) throw new ApiError('datos_invalidos', 'Agrega al menos un producto a la lista')
  if (listaCompras.length > CONFIG.maximoRenglonesCompra) throw new ApiError('datos_invalidos', `La lista puede tener hasta ${CONFIG.maximoRenglonesCompra} productos`)
  if (listaCompras.filter((i) => i.foto).length > CONFIG.maximoFotosCompra) throw new ApiError('datos_invalidos', `La lista puede tener hasta ${CONFIG.maximoFotosCompra} fotos`)
  const lugares = lugaresDe(listaCompras)
  return lugares.length ? { listaCompras, lugares } : { listaCompras }
}

function limpiarLugares(lugares?: string[]): string[] {
  return (lugares ?? []).map((l) => l?.trim()).filter((l): l is string => Boolean(l))
}

/** Tipo, subtipo y niño tal como quedan en el servicio. */
function normalizada(sol: SolicitudServicio) {
  return {
    tipo: sol.tipo,
    subtipo: sol.tipo === 'mandado' ? (sol.subtipo ?? 'paquete') : undefined,
    paraNino: sol.tipo === 'personas' && Boolean(sol.paraNino),
  }
}

const MENSAJE_SIN_VERIFICAR: Record<string, string> = {
  personas: 'Para pedir que te lleven, primero verifica tu identidad',
  nino: 'Para el traslado de un niño, primero verifica tu identidad',
  pago: 'Para pagos o consignaciones, primero verifica tu identidad',
}

/** Datos propios de cada tipo (CU-33, CU-43, CU-45, CU-48). Lanza datos_invalidos si faltan. */
function datosDelTipo(sol: SolicitudServicio): Partial<Servicio> {
  const n = normalizada(sol)
  const extra: Partial<Servicio> = {}
  const recibe = sol.recibe?.nombre?.trim()
  if (recibe) extra.recibe = { nombre: recibe.slice(0, 80) }
  if (n.paraNino) extra.paraNino = true
  if (conListaDetallada(sol)) Object.assign(extra, listaDetallada(sol))
  else if (esCompras(n)) {
    const items = (sol.listaCompras ?? []).filter((i) => i?.texto?.trim())
    if (!items.length) throw new ApiError('datos_invalidos', 'Escribe la lista de compras')
    if (items.length > CONFIG.maximoRenglonesCompra) throw new ApiError('datos_invalidos', `La lista puede tener hasta ${CONFIG.maximoRenglonesCompra} renglones`)
    extra.listaCompras = items.map(
      (i, k): ItemCompra => ({ id: `i${k + 1}`, texto: i.texto.trim().slice(0, 120), cantidad: i.cantidad?.trim() || undefined }),
    )
    const lugares = limpiarLugares(sol.lugares)
    if (lugares.length) extra.lugares = lugares
  }
  if (esPago(n) && conPagoAbierto(sol)) extra.pago = pagoAbierto(sol)
  else if (esPago(n)) {
    const p = sol.pago
    if (!p?.que?.trim() || !p.donde?.trim()) throw new ApiError('datos_invalidos', 'Indica qué vas a pagar y dónde')
    if (!Number.isInteger(p.valor) || p.valor <= 0 || p.valor > 50_000_000) throw new ApiError('datos_invalidos', 'Escribe el valor a pagar en pesos')
    extra.pago = { que: p.que.trim(), donde: p.donde.trim(), valor: p.valor }
  }
  if (conCargaDetallada(sol)) extra.carga = cargaDetallada(sol.carga!)
  else if (sol.tipo === 'acarreo') {
    const c = sol.carga
    if (!c?.descripcion?.trim() || !c.cantidad?.trim()) throw new ApiError('datos_invalidos', 'Describe la carga: qué es y cuánto')
    if (!c.tamano || !['pequeno', 'mediano', 'grande'].includes(c.tamano)) throw new ApiError('datos_invalidos', 'Elige el tamaño de la carga')
    extra.carga = { descripcion: c.descripcion.trim(), cantidad: c.cantidad.trim(), tamano: c.tamano, foto: c.foto || undefined }
  }
  return extra
}

function habilitado(sol: SolicitudServicio): boolean {
  return CONFIG.serviciosHabilitados.some((h) => h.tipo === sol.tipo && (h.subtipo === undefined || h.subtipo === (sol.subtipo ?? 'paquete')))
}

/** CU-17: crea el servicio en 'buscando'. */
export function solicitar(db: DB, clienteId: string, pedida: SolicitudServicio, t: number): Servicio {
  const cliente = clienteDe(db, clienteId)
  if (estadoEfectivo(cliente, t).estadoCuenta !== 'activa') noPermitido('Tu cuenta está suspendida, así que no puedes pedir servicios')
  const n = normalizada(pedida)
  if (exigeVerificado(n) && cliente.nivel !== 'verificado')
    throw new ApiError('sin_verificar', MENSAJE_SIN_VERIFICAR[n.paraNino ? 'nino' : esPago(n) ? 'pago' : 'personas']!)
  if (!habilitado(pedida)) noPermitido(SIGUIENTE_VERSION)
  if (pedida.tipo === 'pedido') noPermitido('Los pedidos a negocios se hacen desde la pestaña Negocios')
  if (db.servicios.some((s) => s.clienteId === cliente.id && !esFinal(s.estado)))
    throw new ApiError('servicio_en_curso', 'Ya tienes un servicio sin terminar')
  const pagos: FormaPago[] = pedida.tipo === 'personas' || conPaquete(pedida) || conListaDetallada(pedida) || conPagoAbierto(pedida) || conCargaDetallada(pedida) ? ['efectivo', 'transferencia', 'directo'] : ['efectivo', 'transferencia']
  if (!pagos.includes(pedida.formaPago)) throw new ApiError('datos_invalidos', 'Elige cómo vas a pagar')
  if (!pedida.origen?.texto?.trim() || (!pedida.destino?.texto?.trim() && (!pedida.destinoPorDefinir || conPaquete(pedida) || conListaDetallada(pedida)))) throw new ApiError('datos_invalidos', 'Indica el origen y el destino')
  const sol = normalizarTrayecto(pedida, centroDe(db, cliente))
  if (faltaReferencia(sol.origen) || faltaReferencia(sol.destino))
    throw new ApiError('datos_invalidos', 'Esa dirección no está en el mapa: agrega una nota, una foto, un video o un audio para que sepan llegar')
  const viajero = sol.viajero ? viajeroDe(sol.viajero) : undefined
  const paquete = sol.paquete ? paqueteDe(sol.paquete) : undefined
  const preferencias = sol.preferenciasCompra ? preferenciasDe(sol.preferenciasCompra) : undefined
  if (sol.moto && sol.moto !== 'grande' && sol.moto !== 'bajita') throw new ApiError('datos_invalidos', 'Elige moto grande o bajita')
  // En compras sin lugar elegido el origen es el centro del municipio y puede coincidir con el destino.
  if (!esCompras(n) && !trayectoIncierto(sol) && distanciaM(sol.origen.punto, sol.destino.punto) < 20) throw new ApiError('datos_invalidos', 'El origen y el destino son el mismo lugar')
  const extra = datosDelTipo(sol)
  // RN-12 / CU-47: el servicio delicado se ofrece solo al responsable que eligió el cliente.
  let elegido: Prestador | undefined
  if (esDelicado(n)) {
    const libres = responsablesLibres(db, sol.origen.punto, cliente, t)
    if (!libres.length) noPermitido('No hay domiciliarios responsables en turno')
    if (!sol.responsableId) throw new ApiError('datos_invalidos', 'Elige un domiciliario responsable')
    elegido = libres.find((p) => p.id === sol.responsableId)
    if (!elegido) noPermitido('Ese domiciliario responsable ya no está disponible. Elige otro')
  }
  const c = cotizacion(db, cliente, sol, t)
  const s: Servicio = {
    id: nuevoId('s'),
    tipo: sol.tipo,
    subtipo: n.subtipo,
    clienteId: cliente.id,
    origen: { ...sol.origen, texto: sol.origen.texto.trim(), punto: { ...sol.origen.punto } },
    destino: { ...sol.destino, texto: sol.destino.texto.trim(), punto: { ...sol.destino.punto } },
    descripcion: sol.descripcion?.trim() || undefined,
    notas: sol.notas?.trim() || undefined,
    distanciaM: c.distanciaM,
    fueraDelPueblo: c.fueraDelPueblo,
    tarifa: c.tarifa,
    formaPago: sol.formaPago,
    codigos: generarCodigos(),
    estado: 'buscando',
    eventos: [],
    creadoEn: t,
    chatVisible: false,
    desacuerdos: 0,
    ...extra,
  }
  if (elegido) s.responsableElegidoId = elegido.id
  if (sol.destinoPorDefinir) s.destinoPorDefinir = true
  if (viajero) s.viajero = viajero
  if (sol.moto) s.moto = sol.moto
  if (paquete) s.paquete = paquete
  if (preferencias) s.preferenciasCompra = preferencias
  if (c.tarifaBase) s.tarifaBase = true
  nuevaRonda(s, 1, t)
  registrarEvento(s, 'creado', 'cliente', t, elegido ? `Responsable elegido: ${elegido.id}` : undefined)
  db.servicios.push(s)
  anotar(
    db,
    'sistema',
    `${cliente.nombre} pidió un servicio (${s.tipo}${s.subtipo ? ' · ' + s.subtipo : ''}${s.paraNino ? ' · niño' : ''}${s.fueraDelPueblo ? ', fuera del pueblo' : ''})${elegido ? ` y eligió a ${elegido.nombre}` : ''}`,
  )
  return s
}

// ---------- V7: servicio de un pedido (CU-40) o de una ruta compartida (CU-71) ----------

export interface DatosServicioPedido {
  clienteId: string
  negocio: Negocio
  destino: { texto: string; punto: Punto }
  /** Domicilio (RN-09) o suma de los precios fijos de la ruta (RN-44). */
  tarifa: number
  /** Lo que el domiciliario paga en el negocio (contraentrega). */
  adelanto: number
  pedidoId?: string
  programadoPara?: number
  entregas?: EntregaRuta[]
  rutaId?: string
  descripcion?: string
}

/**
 * Lo crea el negocio: origen = negocio, destino = cliente (o la primera parada), cobro en efectivo.
 * Si sale más tarde queda 'programado' hasta `programadoPara - buscarAntesDeProgramadoMs`.
 */
export function crearServicioPedido(db: DB, d: DatosServicioPedido, t: number): Servicio {
  const programado = d.programadoPara !== undefined && t < d.programadoPara - CONFIG.buscarAntesDeProgramadoMs
  const origen = { texto: `${d.negocio.nombre} · ${d.negocio.direccion}`, punto: { ...d.negocio.punto } }
  let distancia = 0
  let desde = origen.punto
  for (const p of d.entregas?.length ? d.entregas.map((e) => e.destino.punto) : [d.destino.punto]) {
    distancia += distanciaRutaM(desde, p)
    desde = p
  }
  const s: Servicio = {
    id: nuevoId('s'),
    tipo: 'pedido',
    clienteId: d.clienteId,
    negocioId: d.negocio.id,
    origen,
    destino: { texto: d.destino.texto, punto: { ...d.destino.punto } },
    descripcion: d.descripcion,
    distanciaM: distancia,
    fueraDelPueblo: false,
    tarifa: d.tarifa,
    formaPago: 'efectivo',
    codigos: generarCodigos(),
    estado: programado ? 'programado' : 'buscando',
    eventos: [],
    creadoEn: t,
    chatVisible: false,
    desacuerdos: 0,
  }
  if (d.pedidoId) s.pedidoId = d.pedidoId
  if (d.adelanto > 0) s.adelanto = d.adelanto
  if (d.programadoPara !== undefined) s.programadoPara = d.programadoPara
  if (d.entregas?.length) {
    s.entregas = d.entregas
    s.entregaActual = 0
    s.esRutaCompartida = true
    s.rutaId = d.rutaId
  }
  if (!programado) nuevaRonda(s, 1, t)
  registrarEvento(s, 'creado', 'negocio', t, programado ? `Programado para las ${hora(d.programadoPara!)}` : undefined)
  db.servicios.push(s)
  return s
}

/** RN-19 / CU-40: los programados empiezan a buscar `buscarAntesDeProgramadoMs` antes de salir. */
export function activarProgramados(db: DB, t: number): Set<string> {
  const avisar = new Set<string>()
  for (const s of db.servicios) {
    if (s.estado !== 'programado' || s.programadoPara === undefined || t < s.programadoPara - CONFIG.buscarAntesDeProgramadoMs) continue
    transicionar(s, 'buscando', 'sistema', t, 'busqueda_programada')
    nuevaRonda(s, 1, t)
    interesados(s).forEach((x) => avisar.add(x))
  }
  return avisar
}

/** CU-71: sólo domiciliarios del municipio de origen de la ruta; si no hay ninguno libre, cualquiera. */
function prestadoresPara(db: DB, s: Servicio, todos: Prestador[]): Prestador[] {
  if (!s.esRutaCompartida || !s.negocioId) return todos
  const muni = db.negocios.find((n) => n.id === s.negocioId)?.municipioId
  const locales = todos.filter((p) => p.municipioId === muni && p.disponibilidad.activo)
  return locales.length ? locales : todos
}

// ---------- Motor de asignación (CU-20, CU-22, CU-66, RN-28, RN-29) ----------

/** Prestadores con un servicio en curso o con una oferta vigente. */
function ocupados(db: DB): Set<Id> {
  const r = new Set<Id>()
  for (const s of db.servicios) {
    if (s.prestadorId && enCurso(s.estado)) r.add(s.prestadorId)
    if (s.estado === 'buscando' && s.busqueda?.oferta) r.add(s.busqueda.oferta.prestadorId)
  }
  return r
}

function conDeuda(db: DB): Set<Id> {
  return new Set(db.usuarios.filter(esPrestador).filter((p) => deudaRodamiento(db, p.id) > 0).map((p) => p.id))
}

/** CU-47: responsables libres para un cliente (sin límite; la API recorta la lista). */
export function responsablesLibres(db: DB, origen: Punto, cliente: Cliente, t: number): Prestador[] {
  return ordenarResponsables(origen, db.usuarios.filter(esPrestador), {
    ahora: t,
    ocupados: ocupados(db),
    bloqueados: cliente.bloqueados,
    descartados: [],
    conRodamientoPendiente: conDeuda(db),
  })
}

/** CU-47: lista para que el cliente elija (máximo CONFIG.responsablesEnLista). */
export function responsablesDisponibles(db: DB, origen: Punto, clienteId: string, t: number): ResponsableDisponible[] {
  const cliente = clienteDe(db, clienteId)
  return responsablesLibres(db, origen, cliente, t)
    .slice(0, CONFIG.responsablesEnLista)
    .map((p) => ({ ...prestadorPublico(p), distanciaM: distanciaRutaM(p.ubicacion, origen) }))
}

/** Diseño 2 de pago: perfil para decidir a quién elegir. Completa con comentarios de muestra si tiene pocos. */
export function perfilResponsable(db: DB, prestadorId: string, t: number): PerfilResponsable {
  const u = db.usuarios.find((x) => x.id === prestadorId)
  const p = u && esPrestador(u) ? u : undefined
  if (!p || !esResponsable(p) || estadoEfectivo(p, t).estadoCuenta !== 'activa')
    throw new ApiError('no_encontrado', 'Ese domiciliario ya no está disponible')
  const calificaciones = db.servicios
    .filter((s) => s.prestadorId === p.id)
    .map((s) => s.calificaciones?.alPrestador)
    .filter((c): c is Calificacion => Boolean(c))
  const conAspectos = calificaciones.filter((c) => c.aspectos)
  const promedio = (k: 'atencion' | 'recorrido' | 'presentacion') =>
    conAspectos.length ? Math.round((conAspectos.reduce((a, c) => a + c.aspectos![k], 0) / conAspectos.length) * 10) / 10 : p.calificacion
  const reales = calificaciones
    .filter((c) => c.comentario)
    .map((c) => ({ estrellas: c.estrellas, texto: c.comentario!, en: c.en }))
    .sort((a, b) => b.en - a.en)
  const comentarios = [...reales, ...comentariosDeMuestra(p.id, p.calificacion, t)].slice(0, CONFIG.comentariosEnPerfil)
  return copia({
    id: p.id,
    nombre: nombreCorto(p.nombre),
    foto: p.foto,
    calificacion: p.calificacion,
    totalCalificaciones: p.totalCalificaciones,
    totalServicios: p.totalServicios,
    desde: p.creadoEn,
    vehiculo: { tipo: p.vehiculo.tipo, marca: p.vehiculo.marca, color: p.vehiculo.color, porte: p.vehiculo.porte },
    aspectos: { atencion: promedio('atencion'), recorrido: promedio('recorrido'), presentacion: promedio('presentacion') },
    comentarios,
  })
}

/** CU-47 3a: el elegido no aceptó (o ya no está); el cliente debe elegir otro. */
function pedirOtraEleccion(s: Servicio, t: number, detalle: string): void {
  if (!s.responsableElegidoId) return
  s.esperandoEleccion = true
  registrarEvento(s, 'elegir_otro_responsable', 'sistema', t, detalle, undefined)
}

function excepcion(s: Servicio) {
  return s.fueraDelPueblo ? ('fuera_del_pueblo' as const) : undefined
}

function cancelarPorCobertura(db: DB, s: Servicio, t: number, actor: 'sistema' | 'cliente'): void {
  if (actor === 'sistema') transicionar(s, 'cancelado', 'sistema', t, 'cancelado_sin_respuesta', 'El cliente no respondió si quería otra ronda')
  else transicionar(s, 'cancelado', 'cliente', t, 'cancelado_por_cliente', 'No quiso otra ronda de búsqueda')
  s.canceladoPor = actor
  if (s.busqueda) {
    s.busqueda.preguntaHasta = undefined
    s.busqueda.oferta = undefined
  }
  s.chatVisible = false
  anotar(
    db,
    'admin',
    `Poca cobertura: el servicio ${s.id} (${s.tipo}) desde "${s.origen.texto}" se canceló sin prestador tras ${s.busqueda?.ronda ?? 1} ${s.busqueda?.ronda === 1 ? 'ronda' : 'rondas'}`,
  )
}

/**
 * Un paso del motor para todos los servicios en 'buscando'. Devuelve los usuarios a avisar
 * (vacío = no cambió nada).
 */
export function procesarBusquedas(db: DB, t: number): Set<string> {
  const avisar = new Set<string>()
  const buscando = db.servicios.filter((s) => s.estado === 'buscando')
  if (!buscando.length) return avisar

  // 1) Ofertas vencidas, fin de ronda y preguntas sin respuesta.
  for (const s of buscando) {
    if (!s.busqueda) nuevaRonda(s, 1, t)
    const b = s.busqueda!
    if (b.oferta && t >= b.oferta.venceEn) {
      const pid = b.oferta.prestadorId
      aplicarRechazo(db, pid, excepcion(s)) // RN-28: dejarla vencer cuenta como rechazo
      registrarEvento(s, 'oferta_vencida', 'sistema', t, undefined, pid)
      b.descartados.push(pid)
      b.oferta = undefined
      pedirOtraEleccion(s, t, 'El responsable elegido no respondió')
      avisar.add(pid).add(s.clienteId)
    }
    // CU-47 3a: mientras el cliente elige otro responsable la ronda no corre.
    if (s.esperandoEleccion) continue
    if (b.preguntaHasta !== undefined) {
      if (t >= b.preguntaHasta) {
        cancelarPorCobertura(db, s, t, 'sistema')
        avisar.add(s.clienteId)
      }
      continue
    }
    if (!b.oferta && t >= b.venceEn && esDePedido(s)) {
      // V7: el negocio sigue buscando domiciliario (el cliente no responde la pregunta de CU-66).
      nuevaRonda(s, b.ronda + 1, t, [])
      registrarEvento(s, 'otra_ronda', 'negocio', t, `Ronda ${b.ronda + 1}`)
      avisar.add(s.clienteId)
      continue
    }
    if (!b.oferta && t >= b.venceEn) {
      b.preguntaHasta = t + CONFIG.tiempos.respuestaOtraRondaMs // CU-66
      registrarEvento(s, 'ronda_terminada', 'sistema', t, `Ronda ${b.ronda}`)
      avisar.add(s.clienteId)
    }
  }

  // 2) Ofertas nuevas al siguiente candidato (RN-11, RN-42).
  const ocup = ocupados(db)
  const deuda = conDeuda(db)
  const prestadores = db.usuarios.filter(esPrestador)
  for (const s of buscando) {
    const b = s.busqueda
    if (s.estado !== 'buscando' || !b || b.oferta || b.preguntaHasta !== undefined || t >= b.venceEn) continue
    const cliente = db.usuarios.find((u) => u.id === s.clienteId)
    const bloqueados = cliente && esCliente(cliente) ? cliente.bloqueados : []
    if (s.esperandoEleccion) continue
    const opciones = { ahora: t, ocupados: ocup, bloqueados, descartados: b.descartados, conRodamientoPendiente: deuda }
    let candidatos = ordenarCandidatos(s, prestadoresPara(db, s, prestadores), opciones)
    if (!candidatos.length && s.esRutaCompartida) candidatos = ordenarCandidatos(s, prestadores, opciones)
    let primero: Prestador | undefined = candidatos[0]
    if (s.responsableElegidoId) {
      // RN-12: solo al responsable elegido. Si ya no está libre (salvo que tenga otra oferta vigente), el cliente elige otro.
      const elegidoId = s.responsableElegidoId
      primero = candidatos.find((p) => p.id === elegidoId && esResponsable(p))
      if (!primero) {
        const conOtraOferta = db.servicios.some((x) => x.id !== s.id && x.estado === 'buscando' && x.busqueda?.oferta?.prestadorId === elegidoId)
        if (!conOtraOferta) {
          pedirOtraEleccion(s, t, 'El responsable elegido ya no está disponible')
          avisar.add(s.clienteId)
        }
        continue
      }
    }
    if (!primero) continue // nadie libre: se reintenta en el siguiente tick
    b.oferta = { prestadorId: primero.id, desde: t, venceEn: t + CONFIG.tiempos.aceptarOfertaMs }
    registrarEvento(s, 'oferta', 'sistema', t, undefined, primero.id)
    ocup.add(primero.id)
    avisar.add(primero.id).add(s.clienteId)
  }
  return avisar
}

/** Servicio con oferta vigente para este prestador. */
export function ofertaPara(db: DB, prestadorId: string, t: number): Servicio | undefined {
  return db.servicios.find(
    (s) => s.estado === 'buscando' && s.busqueda?.oferta?.prestadorId === prestadorId && t < s.busqueda.oferta.venceEn,
  )
}

export function vistaOferta(db: DB, s: Servicio, p: Prestador, t: number): OfertaServicio {
  const cliente = db.usuarios.find((u) => u.id === s.clienteId)
  const yaVan = rechazosDelDia(p.rechazos, claveDia(t))
  // Las referencias (fotos, videos, audios y notas para llegar) solo las ve quien acepta.
  const sinReferencia = (l: Lugar): Lugar => ({ ...l, referencia: undefined })
  return copia({
    servicioId: s.id,
    tipo: s.tipo,
    subtipo: s.subtipo,
    // V10, La Plaza (RN-88): la dirección del vendedor solo la ve quien acepta.
    origen: s.plaza ? lugarDelVendedor(s.origen, 'candidato') : sinReferencia(s.origen),
    destino: sinReferencia(s.destino),
    destinoPorDefinir: s.destinoPorDefinir,
    tarifaBase: s.tarifaBase,
    moto: s.moto,
    paga: s.paquete?.paga,
    compras: s.preferenciasCompra && { lugares: s.lugares ?? [], pasaTope: Boolean(s.preferenciasCompra.pasaTope) },
    descripcion: s.descripcion,
    distanciaRecogerM: distanciaRutaM(p.ubicacion, s.origen.punto),
    distanciaM: s.distanciaM ?? distanciaRutaM(s.origen.punto, s.destino.punto),
    tarifa: s.tarifa,
    fueraDelPueblo: s.fueraDelPueblo,
    clienteVerificado: Boolean(cliente && esCliente(cliente) && cliente.nivel === 'verificado'),
    formaPago: s.formaPago,
    venceEn: s.busqueda!.oferta!.venceEn,
    rechazoSumaRetardo: p.rol === 'domiciliario' && !s.fueraDelPueblo && yaVan + 1 > CONFIG.rechazos.gratisPorDia,
    paraNino: s.paraNino || undefined,
    elegido: s.responsableElegidoId === p.id || undefined,
    listaCompras: s.listaCompras?.length,
    pago: s.pago && { que: s.pago.que, donde: s.pago.donde, valor: s.pago.valor, abierto: s.pago.abierto },
    carga: s.carga && { descripcion: s.carga.descripcion, cantidad: s.carga.cantidad, tamano: s.carga.tamano, foto: s.carga.foto, vehiculo: s.carga.vehiculo },
    ...datosOfertaPedido(db, s),
  })
}

/** V7: lo que la oferta muestra de un pedido o de una ruta (CU-40, CU-71). */
function datosOfertaPedido(db: DB, s: Servicio): Partial<OfertaServicio> {
  if (s.tipo !== 'pedido') return {}
  const o: Partial<OfertaServicio> = { adelanto: s.adelanto, programadoPara: s.programadoPara }
  const n = db.negocios.find((x) => x.id === s.negocioId)
  if (s.entregas?.length) {
    const r = db.rutas.find((x) => x.id === s.rutaId)
    o.ruta = { entregas: s.entregas.length, destinoMunicipio: r ? P.nombreMunicipio(db, r.destinoMunicipioId) : s.destino.texto }
    return o
  }
  const p = s.pedidoId ? db.pedidos.find((x) => x.id === s.pedidoId) : undefined
  if (p) {
    const forma = p.formaPago ?? 'contraentrega'
    o.pedido = {
      negocio: n?.nombre ?? 'Negocio',
      formaPago: forma,
      productos: p.items.filter((i) => !i.faltante).reduce((x, i) => x + i.cantidad, 0),
      cobrarAlEntregar: montosPedido(p.subtotal, p.domicilio, forma).aPagarAlDomiciliario,
    }
  }
  return o
}

function exigirOferta(s: Servicio, prestadorId: string, t: number): void {
  const o = s.busqueda?.oferta
  if (s.estado !== 'buscando' || !o || o.prestadorId !== prestadorId || t >= o.venceEn)
    throw new ApiError('no_encontrado', 'La oferta ya no está disponible')
}

/** Pone al prestador en camino hacia el origen. */
function arrancarHaciaOrigen(s: Servicio, p: Prestador, t: number): void {
  s.recorrido = crearRecorrido(p.ubicacion, s.origen.punto, p.vehiculo.tipo, t)
  s.llegadaEn = undefined
}

/** CU-21 */
export function aceptar(db: DB, s: Servicio, prestadorId: string, t: number): void {
  exigirOferta(s, prestadorId, t)
  const p = buscarPrestador(db, prestadorId)
  if (estadoEfectivo(p, t).estadoCuenta !== 'activa' || !p.disponibilidad.activo)
    noPermitido('Debes estar en turno (o activo) para aceptar servicios')
  if (db.servicios.some((x) => x.id !== s.id && x.prestadorId === p.id && enCurso(x.estado)))
    throw new ApiError('servicio_en_curso', 'Ya tienes un servicio en curso')
  s.prestadorId = p.id
  s.busqueda!.oferta = undefined
  const conPrecio = s.tarifa !== null
  transicionar(s, conPrecio ? 'en_camino_recoger' : 'acordando_precio', 'prestador', t, 'asignado')
  if (conPrecio) arrancarHaciaOrigen(s, p, t)
  else s.recorrido = undefined
  abrirChat(db, s)
  publicarResumen(db, s, t)
  sistema(db, s, `${nombreCorto(p.nombre)} aceptó tu servicio`, t)
  const otroVehiculo = avisoOtroVehiculo(s.carga?.vehiculo, p.vehiculo.tipo)
  if (otroVehiculo) sistema(db, s, otroVehiculo, t)
  if (conCargaDetallada(s)) sistema(db, s, 'Pregunta lo que necesites. Si no puedes hacer este acarreo, toca "No lo puedo hacer": no cuenta como rechazo', t, p.id)
  if (s.tarifaBase)
    sistema(db, s, `Tarifa base ${dinero(tarifaBaseDelServicio(s))} dentro del pueblo. Si el viaje es más largo, acuerden el precio antes de ${s.preferenciasCompra ? 'empezar a comprar' : 'salir'}`, t)
  if (!conPrecio) sistema(db, s, 'La tarifa es por acordar: conversen el precio y el prestador lo registra aquí', t)
  if (esDePedido(s)) P.alAceptarServicio(db, s, t)
  notificarClientes(
    db,
    s,
    esDePedido(s)
      ? { tipo: 'pedido', titulo: 'Tu pedido ya tiene domiciliario', texto: `${nombreCorto(p.nombre)} va por tu pedido al negocio` }
      : {
          tipo: 'servicio',
          titulo: `${nombreCorto(p.nombre)} aceptó tu servicio`,
          texto: conPrecio ? `Tu ${palabraPrestador(p)} va en camino` : 'La tarifa es por acordar: revisa el chat',
        },
    t,
  )
  anotar(db, 'sistema', `${p.nombre} aceptó el servicio ${s.id}`)
}

/** CU-22 */
export function rechazar(db: DB, s: Servicio, prestadorId: string, t: number): void {
  exigirOferta(s, prestadorId, t)
  aplicarRechazo(db, prestadorId, excepcion(s))
  registrarEvento(s, 'oferta_rechazada', 'prestador', t, undefined, prestadorId)
  s.busqueda!.descartados.push(prestadorId)
  s.busqueda!.oferta = undefined
  pedirOtraEleccion(s, t, 'El responsable elegido rechazó')
}

/** CU-47 3a: el cliente elige otro responsable; la ronda vuelve a empezar con él. */
export function elegirResponsable(db: DB, s: Servicio, clienteId: string, prestadorId: string, t: number): void {
  exigirCliente(s, clienteId)
  if (s.estado !== 'buscando' || !s.esperandoEleccion) noPermitido('Este servicio no está esperando que elijas un responsable')
  const cliente = clienteDe(db, clienteId)
  const p = responsablesLibres(db, s.origen.punto, cliente, t).find((x) => x.id === prestadorId)
  if (!p) noPermitido('Ese domiciliario responsable ya no está disponible. Elige otro')
  const b = s.busqueda
  s.responsableElegidoId = p.id
  s.esperandoEleccion = false
  nuevaRonda(s, b?.ronda ?? 1, t, (b?.descartados ?? []).filter((x) => x !== p.id))
  registrarEvento(s, 'responsable_elegido', 'cliente', t, p.id, undefined)
  anotar(db, 'sistema', `${cliente.nombre} eligió a ${p.nombre} como responsable de ${s.id}`)
}

/** CU-66 */
export function otraRonda(db: DB, s: Servicio, clienteId: string, seguir: boolean, t: number): void {
  exigirCliente(s, clienteId)
  const b = s.busqueda
  if (s.estado !== 'buscando' || !b || b.preguntaHasta === undefined || t >= b.preguntaHasta)
    noPermitido('Ya no está la pregunta de otra ronda')
  if (seguir) {
    nuevaRonda(s, b.ronda + 1, t)
    registrarEvento(s, 'otra_ronda', 'cliente', t, `Ronda ${b.ronda + 1}`)
  } else {
    cancelarPorCobertura(db, s, t, 'cliente')
  }
}

// ---------- Precio por acordar (CU-19, RN-10, RN-33) ----------

export function proponerPrecio(db: DB, s: Servicio, prestadorId: string, valor: number, t: number): void {
  exigirPrestador(s, prestadorId)
  if (s.estado !== 'acordando_precio' && !puedeAcordarOtroPrecio(s)) noPermitido('Este servicio ya tiene precio')
  if (!Number.isInteger(valor) || valor < 1000 || valor > 2_000_000) throw new ApiError('datos_invalidos', 'Escribe un precio válido en pesos')
  // Una propuesta anterior sin respuesta queda reemplazada.
  for (const m of mensajesVisibles(db, s.id)) if (m.precio?.estado === 'propuesto') m.precio.estado = 'rechazado'
  s.precioPropuesto = valor
  registrarEvento(s, 'precio_propuesto', 'prestador', t, String(valor))
  agregarMensaje(db, s, { de: 'prestador', tipo: 'precio', precio: { valor, estado: 'propuesto' }, en: t })
}

/** Siguieron sin que el cliente respondiera: la propuesta se cae y queda la tarifa base. */
function caducarPropuesta(db: DB, s: Servicio, que: string, t: number): void {
  if (s.precioPropuesto === undefined) return
  for (const m of mensajesVisibles(db, s.id)) if (m.precio?.estado === 'propuesto') m.precio.estado = 'rechazado'
  s.precioPropuesto = undefined
  sistema(db, s, `${que} sin acordar otro precio: sigue la tarifa base de ${dinero(tarifaBaseDelServicio(s))}`, t)
}

export function responderPrecio(db: DB, s: Servicio, clienteId: string, acepta: boolean, t: number): void {
  exigirCliente(s, clienteId)
  if ((s.estado !== 'acordando_precio' && !puedeAcordarOtroPrecio(s)) || s.precioPropuesto === undefined) noPermitido('No hay un precio por responder')
  const p = buscarPrestador(db, s.prestadorId!)
  const valor = s.precioPropuesto
  const tarjeta = [...mensajesVisibles(db, s.id)].reverse().find((m) => m.precio?.estado === 'propuesto')
  if (tarjeta?.precio) tarjeta.precio.estado = acepta ? 'aceptado' : 'rechazado'
  s.precioPropuesto = undefined
  if (s.estado === 'en_camino_recoger') {
    // Tarifa base: el viaje no se detiene. Sin acuerdo sigue la base y el prestador decide si continúa.
    registrarEvento(s, acepta ? 'precio_aceptado' : 'precio_rechazado', 'cliente', t, String(valor))
    if (acepta) {
      s.tarifa = valor
      s.precioAcordado = true
      sistema(db, s, `Precio acordado: ${dinero(valor)}`, t)
    } else {
      s.sinAcuerdoBase = true
      sistema(db, s, `Sin acuerdo de precio: sigue la tarifa base de ${dinero(tarifaBaseDelServicio(s))}`, t)
    }
    return
  }
  if (acepta) {
    s.tarifa = valor
    transicionar(s, 'en_camino_recoger', 'cliente', t, 'precio_aceptado', String(valor))
    arrancarHaciaOrigen(s, p, t)
    sistema(db, s, 'Precio acordado. Tu prestador va en camino', t)
    return
  }
  // RN-33: sin acuerdo no hay rechazo ni retardo; se busca otro prestador conservando los códigos.
  transicionar(s, 'buscando', 'cliente', t, 'precio_rechazado', String(valor))
  s.desacuerdos = (s.desacuerdos ?? 0) + 1
  const descartados = [...(s.busqueda?.descartados ?? []), p.id]
  nuevaRonda(s, s.busqueda?.ronda ?? 1, t, descartados)
  soltarPrestador(s, p, t)
  pedirOtraEleccion(s, t, 'Sin acuerdo de precio con el responsable')
  anotar(db, 'sistema', `Sin acuerdo de precio con ${p.nombre} en ${s.id} (${s.desacuerdos} seguidos)`)
}

/** Acarreo del Diseño 2: mientras acuerdan el precio, el conductor puede decir que no lo toma. */
function puedeRetirarse(s: Servicio): boolean {
  return conCargaDetallada(s) && s.estado === 'acordando_precio'
}

/** Acarreo del Diseño 2: el conductor habló con el cliente y no lo toma. Sin rechazo ni queja; se busca otro. */
export function retirarse(db: DB, s: Servicio, prestadorId: string, t: number): void {
  exigirPrestador(s, prestadorId)
  if (!puedeRetirarse(s)) noPermitido('Ya no puedes retirarte de este servicio')
  const p = buscarPrestador(db, prestadorId)
  for (const m of mensajesVisibles(db, s.id)) if (m.precio?.estado === 'propuesto') m.precio.estado = 'rechazado'
  transicionar(s, 'buscando', 'prestador', t, 'prestador_se_retira', 'El conductor no puede hacer este acarreo; buscamos otro')
  const descartados = [...(s.busqueda?.descartados ?? []), p.id]
  soltarPrestador(s, p, t)
  nuevaRonda(s, s.busqueda?.ronda ?? 1, t, descartados)
  notificarClientes(db, s, { tipo: 'servicio', titulo: 'Buscamos otro conductor', texto: `${nombreCorto(p.nombre)} no puede hacer este acarreo` }, t)
  anotar(db, 'sistema', `${p.nombre} se retiró del acarreo ${s.id} tras hablar con el cliente (sin castigo)`)
}

/** El servicio queda sin prestador (vuelve a buscar). */
function soltarPrestador(s: Servicio, p: Prestador, t: number): void {
  p.ubicacion = posicionActual(s, p, t)
  s.prestadorId = undefined
  s.recorrido = undefined
  s.llegadaEn = undefined
  s.precioPropuesto = undefined
  s.chatVisible = false
  // El siguiente compra todo desde el inicio: lo ya comprado lo resuelve este con atención al cliente.
  for (const x of s.listaCompras ?? []) {
    x.comprado = undefined
    x.precio = undefined
    x.noHabia = undefined
  }
  s.transferenciaAcordada = undefined
  // Lo que acordó (o no) con este prestador no compromete al siguiente.
  if (s.tarifaBase) {
    s.tarifa = tarifaBaseDelServicio(s)
    s.precioAcordado = undefined
    s.sinAcuerdoBase = undefined
  }
}

// ---------- En camino, llegada y códigos (CU-23, CU-24, CU-25, RN-13, RN-14, RN-31) ----------

/** Puede marcar "Llegué": llegó según el recorrido o le falta menos de 1 min (GPS simulado). */
export function puedeLlegar(s: Servicio, t: number): boolean {
  if ((s.estado !== 'en_camino_recoger' && s.estado !== 'en_camino_entregar') || s.llegadaEn !== undefined) return false
  if (s.estado === 'en_camino_entregar' && s.entregaValidadaEn !== undefined) return false
  return !s.recorrido || llego(s.recorrido, t) || msRestantes(s.recorrido, t) <= CONFIG.ruta.llegadaAnticipadaMs
}

function textoLlegada(s: Servicio, alOrigen: boolean, regreso: boolean): string {
  if (alOrigen) return esCompras(s) ? 'Ya está en el lugar de compra' : 'Ya está en el punto de recogida'
  return esPago(s) && !regreso ? 'Ya está en el lugar de pago' : 'Ya está en el punto de entrega'
}

export function marcarLlegada(db: DB, s: Servicio, prestadorId: string, t: number): void {
  exigirPrestador(s, prestadorId)
  if (s.estado !== 'en_camino_recoger' && s.estado !== 'en_camino_entregar') noPermitido('Este servicio no está en camino')
  if (s.llegadaEn !== undefined) noPermitido('Ya marcaste que llegaste')
  if (!puedeLlegar(s, t)) noPermitido('Todavía no llegas al punto')
  const p = buscarPrestador(db, prestadorId)
  const alOrigen = s.estado === 'en_camino_recoger'
  const regreso = vaDeRegreso(s)
  p.ubicacion = { ...puntoObjetivo(s) }
  s.recorrido = undefined
  s.llegadaEn = t
  registrarEvento(s, alOrigen ? 'llegada_origen' : regreso ? 'llegada_regreso' : 'llegada_destino', 'prestador', t)
  const quien = `Tu ${palabraPrestador(p)}`
  if (!(s.tipo === 'pedido' && alOrigen)) {
    const enRuta = s.entregas?.length ? (s.entregaActual ?? 0) : undefined
    notificarClientes(
      db,
      s,
      {
        tipo: s.tipo === 'pedido' ? 'pedido' : 'servicio',
        titulo: s.tipo === 'pedido' ? 'Tu domiciliario llegó con tu pedido' : alOrigen ? `${quien} llegó` : `${quien} llegó al destino`,
        texto: s.tipo === 'pedido' ? 'Ten listo el código de entrega' : textoLlegada(s, alOrigen, regreso),
      },
      t,
      enRuta,
    )
  }
  if (s.tipo === 'pedido') {
    llegadaPedido(db, s, p, alOrigen, t)
    return
  }
  let texto = alOrigen ? `${quien} llegó` : `${quien} llegó al destino`
  if (alOrigen && esCompras(s)) texto = `${quien} llegó al lugar de compra`
  else if (!alOrigen && esPago(s) && !regreso) texto = `${quien} llegó a ${s.pago?.donde || 'donde va a pagar'}`
  else if (regreso) texto = s.devolucion ? `${quien} volvió con el niño al punto de partida` : `${quien} volvió con el recibo`
  sistema(db, s, texto, t)
}

/** V7: llegada al negocio (el negocio le dice el código de recogida) o a una entrega. */
function llegadaPedido(db: DB, s: Servicio, p: Prestador, alOrigen: boolean, t: number): void {
  if (alOrigen) {
    sistema(db, s, `Tu domiciliario llegó al negocio por tu pedido`, t)
    sistema(db, s, `El negocio te da el código: ${s.codigos.recogida}`, t, p.id)
    if (s.adelanto) {
      const aviso = adelantoPasaTope(s.adelanto)
        ? ` Pasa de ${dinero(CONFIG.adelantoMaximo)}: acuérdenlo con el negocio (RN-41)`
        : ''
      sistema(db, s, `Paga ${dinero(s.adelanto)} del pedido en el negocio (contraentrega).${aviso}`, t, p.id)
    }
    return
  }
  const e = s.entregas?.[s.entregaActual ?? 0]
  if (e) {
    e.llegadaEn = t
    sistema(db, s, `Tu domiciliario llegó con tu pedido`, t, e.clienteId)
    return
  }
  sistema(db, s, `Tu domiciliario llegó con tu pedido`, t)
}

/** CU-71: pasa a la siguiente parada, o deja finalizar si era la última. */
function siguienteParada(s: Servicio, p: Prestador, t: number): void {
  const sig = (s.entregaActual ?? 0) + 1
  const e = s.entregas?.[sig]
  s.llegadaEn = undefined
  if (!e) {
    s.entregaValidadaEn = t
    return
  }
  s.entregaActual = sig
  s.destino = { texto: e.destino.texto, punto: { ...e.destino.punto } }
  s.recorrido = crearRecorrido(p.ubicacion, e.destino.punto, p.vehiculo.tipo, t)
}

export function validarCodigo(db: DB, s: Servicio, prestadorId: string, codigo: string, t: number): void {
  exigirPrestador(s, prestadorId)
  const etapa = etapaActual(s)
  if (!etapa) noPermitido('No hay un código por validar')
  if (s.llegadaEn === undefined) noPermitido('Primero marca que llegaste')
  if (!codigoCorrecto(s, codigo)) throw new ApiError('codigo_invalido', 'Ese código no es. Pídelo de nuevo')
  const p = buscarPrestador(db, prestadorId)
  if (etapa === 'recogida') {
    caducarPropuesta(db, s, 'Salieron', t)
    transicionar(s, 'en_camino_entregar', 'prestador', t, 'recogida_validada')
    s.recogidaValidadaEn = t
    s.llegadaEn = undefined
    s.recorrido = crearRecorrido(s.origen.punto, s.destino.punto, p.vehiculo.tipo, t)
    sistema(db, s, `Recogida validada`, t)
    if (esDePedido(s)) {
      P.alRecoger(db, s, t)
      const cobrar = s.entregas?.length ? undefined : (s.pedidoId && P.resumenParaServicio(db, s.pedidoId)?.cobrarAlEntregar) || 0
      if (cobrar) sistema(db, s, `Al entregar cobra ${dinero(cobrar)}`, t, p.id)
    }
  } else if (s.entregas?.length) {
    const i = s.entregaActual ?? 0
    const e = s.entregas[i]!
    e.entregadaEn = t
    registrarEvento(s, 'entrega_validada', 'prestador', t, `Entrega ${i + 1} de ${s.entregas.length}`)
    sistema(db, s, `Entrega ${i + 1} de ${s.entregas.length} validada`, t)
    P.alEntregarParada(db, e, t)
    siguienteParada(s, p, t)
  } else {
    s.entregaValidadaEn = t
    registrarEvento(s, 'entrega_validada', 'prestador', t)
    sistema(db, s, `Entrega validada`, t)
  }
}

/** CU-25: sin código no se presta el servicio; el caso queda archivado para atención al cliente. */
export function reportarFaltaCodigo(db: DB, s: Servicio, prestadorId: string, t: number): void {
  exigirPrestador(s, prestadorId)
  const etapa = etapaActual(s)
  if (!etapa) noPermitido('No hay un código pendiente')
  if (s.llegadaEn === undefined) noPermitido('Primero marca que llegaste')
  const p = buscarPrestador(db, prestadorId)
  transicionar(s, 'archivado', 'prestador', t, 'falta_codigo', `Sin código de ${etapa}`)
  p.ubicacion = posicionActual(s, p, t)
  s.recorrido = undefined
  s.chatVisible = false
  if (esDePedido(s)) P.alTerminarSinEntregar(db, s, 'el domiciliario no recibió el código', t)
  anotar(db, 'admin', `Caso archivado: ${p.nombre} no recibió el código de ${etapa} en ${s.id}. Atención al cliente debe comunicarse con las partes`)
  // CU-61: el caso queda visible para el cliente (o los clientes de la ruta) y el prestador.
  M.abrirCaso(
    db,
    s,
    {
      titulo: 'Servicio archivado',
      motivo: `El ${palabraPrestador(p)} no recibió el código de ${etapa}. Atención al cliente se comunicará contigo`,
      usuarioIds: [s.clienteId, ...(s.entregas ?? []).map((e) => e.clienteId), p.id],
    },
    t,
  )
}

/** CU-26 */
export function finalizar(db: DB, s: Servicio, prestadorId: string, t: number): void {
  exigirPrestador(s, prestadorId)
  if (!puedeFinalizar(s)) {
    if (esNino(s) && s.estado === 'en_camino_entregar' && s.llegadaEn !== undefined) noPermitido('Primero toma la foto de la entrega del niño')
    if (esTraslado(s)) noPermitido('Primero marca que llegaste al destino')
    noPermitido('Primero valida el código de entrega')
  }
  const p = buscarPrestador(db, prestadorId)
  const donde = { ...puntoObjetivo(s) }
  transicionar(s, 'finalizado', 'prestador', t, 'finalizado')
  s.finalizadoEn = t
  s.chatVisible = false
  s.recorrido = undefined
  s.llegadaEn = undefined
  p.ubicacion = donde
  p.totalServicios += 1
  volverALaFilaTrasServicio(db, p.id) // RN-42 y serviciosTurno; la comisión sale en el cierre diario
  if (esDePedido(s)) P.alFinalizarServicio(db, s, t)
  else
    notificarClientes(db, s, { tipo: 'servicio', titulo: 'Servicio finalizado', texto: `Cuéntanos cómo te fue: califica a tu ${palabraPrestador(p)}` }, t)
  anotar(db, 'sistema', `${p.nombre} finalizó el servicio ${s.id}${s.esRutaCompartida ? ' (ruta compartida)' : ''}`)
}

// ---------- Cancelaciones (CU-27, CU-67, RN-30, RN-31, RN-32) ----------

/** CU-27. Devuelve el mensaje de RN-32 si ya había prestador asignado. */
export function cancelarComoCliente(db: DB, s: Servicio, clienteId: string, t: number): string | undefined {
  exigirCliente(s, clienteId)
  if (esFinal(s.estado)) noPermitido('Este servicio ya terminó')
  if (esDePedido(s)) noPermitido('Este domicilio lo pidió el negocio. Escríbele al negocio si necesitas cancelar')
  const p = s.prestadorId ? buscarPrestador(db, s.prestadorId) : undefined
  transicionar(s, 'cancelado', 'cliente', t, 'cancelado_por_cliente', p ? undefined : 'Sin prestador asignado')
  s.canceladoPor = 'cliente'
  s.chatVisible = false
  if (s.busqueda) {
    s.busqueda.oferta = undefined
    s.busqueda.preguntaHasta = undefined
  }
  if (!p) return undefined
  if (M.teniaCompras(s)) casoCompras(db, s, p, t)
  notificar(
    db,
    p.id,
    { tipo: 'servicio', titulo: 'El cliente canceló el servicio', texto: `Te compensamos ${dinero(CONFIG.compensacionCancelacion)} en el rodamiento`, ir: { name: 'p-inicio' } },
    t,
  )
  // El prestador queda libre donde iba; el evento lleva su id para los $500 del rodamiento.
  p.ubicacion = posicionActual({ ...s, estado: 'en_camino_recoger' }, p, t)
  s.recorrido = undefined
  anotar(db, 'sistema', `El cliente canceló ${s.id} con ${p.nombre} asignado (RN-32: $${CONFIG.compensacionCancelacion} para el prestador)`)
  return MENSAJE_RN32
}

/** CU-61: mandado cancelado con compras hechas. */
function casoCompras(db: DB, s: Servicio, p: Prestador, t: number): void {
  M.abrirCaso(
    db,
    s,
    {
      titulo: 'Mandado cancelado con compras',
      motivo: `El mandado se canceló cuando ya había compras por ${dinero(s.comprobante?.total ?? totalCompras(s))}. Atención al cliente acordará qué pasa con lo comprado`,
      usuarioIds: [s.clienteId, p.id],
    },
    t,
  )
}

/** CU-67: el domiciliario deja las compras a medias y el mandado sigue con otro. Cada cancelación es un caso aparte. */
function casoComprasAMedias(db: DB, s: Servicio, p: Prestador, t: number): void {
  const total = totalCompras(s)
  const nombre = nombreCorto(p.nombre)
  M.abrirCaso(
    db,
    s,
    {
      titulo: 'Compras a medias',
      motivo: `${nombre} canceló cuando ya había comprado${total > 0 ? ` por ${dinero(total)}` : ' productos'}. Debe comunicarse con atención al cliente. El mandado sigue con otro domiciliario, que compra todo desde el inicio`,
      usuarioIds: [s.clienteId, p.id],
      aparte: true,
    },
    t,
  )
}

export function puedeCancelarPorNoShow(s: Servicio, t: number): boolean {
  return etapaActual(s) !== null && s.llegadaEn !== undefined && t >= s.llegadaEn + CONFIG.tiempos.esperaNoShowMs
}

/** CU-67 */
export function cancelarComoPrestador(db: DB, s: Servicio, prestadorId: string, motivo: 'nadie_aparecio' | 'otro', t: number): void {
  exigirPrestador(s, prestadorId)
  const p = buscarPrestador(db, prestadorId)
  if (motivo === 'nadie_aparecio') {
    if (!puedeCancelarPorNoShow(s, t)) noPermitido('Espera 3 minutos desde que llegaste antes de cancelar')
    if (s.entregas?.length && s.estado === 'en_camino_entregar') {
      // CU-71: nadie recibió en esta parada; ese pedido se cancela y la ruta sigue.
      const i = s.entregaActual ?? 0
      registrarEvento(s, 'nadie_aparecio', 'prestador', t, `Entrega ${i + 1} de ${s.entregas.length}`)
      P.alFallarParada(db, s.entregas[i]!, t)
      sistema(db, s, `Nadie recibió la entrega ${i + 1}; el domiciliario sigue con la ruta`, t)
      anotar(db, 'admin', `${p.nombre} no pudo entregar la parada ${i + 1} de la ruta ${s.id}: nadie apareció`)
      siguienteParada(s, p, t)
      return
    }
    const llevaba = s.estado === 'en_camino_entregar'
    transicionar(s, 'cancelado', 'prestador', t, 'nadie_aparecio')
    s.canceladoPor = 'prestador'
    s.chatVisible = false
    s.recorrido = undefined
    anotar(db, llevaba ? 'admin' : 'sistema', `${p.nombre} canceló ${s.id} porque nadie apareció (sin castigo)${llevaba ? '. Llevaba el paquete: atención al cliente debe resolver' : ''}`)
    if (esDePedido(s)) P.alTerminarSinEntregar(db, s, 'nadie lo recibió en la dirección', t)
    else notificarClientes(db, s, { tipo: 'servicio', titulo: 'Servicio cancelado', texto: `Tu ${palabraPrestador(p)} esperó y nadie apareció en el punto` }, t)
    if (M.teniaCompras(s)) casoCompras(db, s, p, t)
    else if (llevaba && !esDePedido(s))
      M.abrirCaso(
        db,
        s,
        { titulo: 'Entrega sin recibir', motivo: 'Nadie recibió en el destino. Atención al cliente acordará la devolución', usuarioIds: [s.clienteId, p.id] },
        t,
      )
    return
  }
  if (s.estado !== 'acordando_precio' && s.estado !== 'en_camino_recoger')
    noPermitido('Ya recogiste; si no puedes entregar, comunícate con atención al cliente')
  const fuera = s.fueraDelPueblo
  aplicarRechazo(db, p.id, s.sinAcuerdoBase ? 'desacuerdo_precio' : excepcion(s))
  if (!fuera && !s.sinAcuerdoBase) M.quejaAutomatica(db, p, s, t)
  if (M.teniaCompras(s)) casoComprasAMedias(db, s, p, t)
  notificarClientes(db, s, { tipo: 'servicio', titulo: `Tu ${palabraPrestador(p)} canceló`, texto: 'Estamos buscando otro' }, t)
  transicionar(s, 'buscando', 'prestador', t, 'cancelado_por_prestador', 'Tu domiciliario canceló; buscamos otro')
  sistema(db, s, `Tu ${palabraPrestador(p)} canceló; buscamos otro`, t)
  soltarPrestador(s, p, t)
  nuevaRonda(s, (s.busqueda?.ronda ?? 1) + 1, t, [p.id])
  pedirOtraEleccion(s, t, 'El responsable canceló')
}

// ---------- Calificaciones (CU-53, CU-54) ----------

export function calificarPrestador(db: DB, s: Servicio, clienteId: string, c: Omit<Calificacion, 'en'>, t: number): void {
  exigirCliente(s, clienteId)
  if (s.estado !== 'finalizado' || !s.prestadorId) noPermitido('Solo puedes calificar un servicio finalizado')
  if (s.calificaciones?.alPrestador) noPermitido('Ya calificaste este servicio')
  if (!estrellasValidas(c.estrellas)) throw new ApiError('datos_invalidos', 'Elige de 1 a 5 estrellas')
  const a = c.aspectos
  if (a && ![a.atencion, a.recorrido, a.presentacion].every(estrellasValidas)) throw new ApiError('datos_invalidos', 'Califica cada aspecto de 1 a 5')
  const p = buscarPrestador(db, s.prestadorId)
  s.calificaciones = { ...s.calificaciones, alPrestador: { ...copia(c), comentario: c.comentario?.trim() || undefined, en: t } }
  Object.assign(p, sumarCalificacion(p.calificacion, p.totalCalificaciones, c.estrellas))
}

export function calificarCliente(db: DB, s: Servicio, prestadorId: string, c: Omit<Calificacion, 'en' | 'aspectos'>, t: number): void {
  exigirPrestador(s, prestadorId)
  if (s.estado !== 'finalizado') noPermitido('Solo puedes calificar un servicio finalizado')
  if (s.calificaciones?.alCliente) noPermitido('Ya calificaste este servicio')
  if (!estrellasValidas(c.estrellas)) throw new ApiError('datos_invalidos', 'Elige de 1 a 5 estrellas')
  const cliente = clienteDe(db, s.clienteId)
  s.calificaciones = { ...s.calificaciones, alCliente: { estrellas: c.estrellas, comentario: c.comentario?.trim() || undefined, en: t } }
  Object.assign(cliente, sumarCalificacion(cliente.calificacion, cliente.totalCalificaciones, c.estrellas))
}

/** CU-29: llamada enmascarada. */
export function llamar(db: DB, s: Servicio, usuarioId: string): { conectada: boolean } {
  const lado = ladoDe(s, usuarioId)
  if (!enCurso(s.estado) || !s.prestadorId) return { conectada: false }
  const c = buscarUsuario(db, s.clienteId)
  const p = buscarUsuario(db, s.prestadorId)
  anotar(db, 'sistema', `Llamada enmascarada entre ${nombreCorto(lado === 'cliente' ? c.nombre : p.nombre)} y ${nombreCorto(lado === 'cliente' ? p.nombre : c.nombre)} (${s.id})`)
  return { conectada: true }
}

// ---------- V6: emergencia, compras, comprobantes y niño (CU-34, CU-43, CU-45, CU-46, CU-64, CU-65) ----------

function textoPunto(p: Punto): string {
  return `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`
}

/** CU-64 / RN-37: alerta al administrador (bitácora) y al contacto de confianza del cliente. */
export function emergencia(db: DB, s: Servicio, usuarioId: string, t: number): { contactoAvisado: boolean } {
  const lado = ladoDe(s, usuarioId)
  if (!puedeEmergencia(s) || !s.prestadorId) noPermitido('El botón de emergencia es solo para traslados en curso')
  const p = buscarPrestador(db, s.prestadorId)
  const c = clienteDe(db, s.clienteId)
  const punto = posicionActual(s, p, t)
  const contacto = c.contactoConfianza
  s.emergencias = [...(s.emergencias ?? []), { por: lado, en: t, punto: { ...punto }, contactoAvisado: Boolean(contacto) }]
  registrarEvento(s, 'emergencia', lado, t, textoPunto(punto))
  const quien = lado === 'cliente' ? `el cliente ${c.nombre}` : `el domiciliario ${p.nombre}`
  anotar(
    db,
    'admin',
    `🚨 EMERGENCIA en servicio ${s.id} (${s.paraNino ? 'traslado de un niño' : 'traslado'}, ${s.origen.texto} → ${s.destino.texto}), activada por ${quien} (ubicación ${textoPunto(punto)}). ` +
      `Cliente: ${c.nombre}, cel. ${c.celular}. Domiciliario: ${p.nombre}, cel. ${p.celular}, ${p.vehiculo.marca} ${p.vehiculo.color} placa ${p.vehiculo.placa}`,
  )
  if (contacto) anotar(db, 'admin', `Alerta enviada a ${contacto.nombre} (${contacto.celular}) con la ubicación ${textoPunto(punto)} del servicio ${s.id}`)
  sistema(
    db,
    s,
    `🚨 Se activó el botón de emergencia. Avisamos al administrador${contacto ? ` y a ${contacto.nombre}` : ''} con la ubicación. Si lo necesitas, llama al 123`,
    t,
  )
  return { contactoAvisado: Boolean(contacto) }
}

/** CU-43: el prestador marca renglones (comprado, precio real, "no había"). */
export function actualizarCompras(
  db: DB,
  s: Servicio,
  prestadorId: string,
  items: { id: string; comprado?: boolean; precio?: number; noHabia?: boolean }[],
  t: number,
): void {
  exigirPrestador(s, prestadorId)
  if (!esCompras(s)) noPermitido('Este servicio no tiene lista de compras')
  if (!puedeEditarCompras(s)) noPermitido(s.comprobante ? 'Ya subiste la factura' : 'Primero marca que llegaste al lugar de compra')
  const lista = s.listaCompras ?? []
  for (const it of items) {
    if (!lista.some((x) => x.id === it.id)) throw new ApiError('datos_invalidos', 'Ese renglón no está en la lista')
    if (it.precio !== undefined && (!Number.isInteger(it.precio) || it.precio < 0 || it.precio > 10_000_000))
      throw new ApiError('datos_invalidos', 'Escribe un precio válido en pesos')
  }
  const antes = totalCompras(s)
  const nuevosNoHabia: string[] = []
  for (const it of items) {
    const x = lista.find((r) => r.id === it.id)!
    if (it.noHabia !== undefined) {
      if (it.noHabia && !x.noHabia) nuevosNoHabia.push(x.texto)
      x.noHabia = it.noHabia || undefined
      if (it.noHabia) x.comprado = false
    }
    if (it.comprado !== undefined) {
      x.comprado = it.comprado
      if (it.comprado) x.noHabia = undefined
    }
    if (it.precio !== undefined) x.precio = it.precio
  }
  if (nuevosNoHabia.length) sistema(db, s, `No había: ${nuevosNoHabia.join(', ')}`, t) // CU-43 2b
  if (empezoAComprar(s)) caducarPropuesta(db, s, 'Empezó la compra', t)
  const total = totalCompras(s)
  if (pasaTope(total) && !pasaTope(antes) && !s.transferenciaAcordada)
    sistema(db, s, `La compra va en ${dinero(total)} y pasa de ${dinero(CONFIG.adelantoMaximo)}: acuerden una transferencia por el chat`, t)
}

/**
 * CU-65: factura (compras) o recibo (pago). La factura reemplaza el código de recogida (RN-35) y
 * pasa a "en camino a entregar"; el recibo pone al prestador de regreso al origen (RN-36).
 */
export function subirComprobante(db: DB, s: Servicio, prestadorId: string, foto: string, total: number, t: number): void {
  exigirPrestador(s, prestadorId)
  if (!esCompras(s) && !esPago(s)) noPermitido('Este servicio no lleva factura ni recibo')
  if (!puedeSubirComprobante(s)) {
    if (s.comprobante) noPermitido(esCompras(s) ? 'Ya subiste la factura' : 'Ya subiste el recibo')
    noPermitido(esCompras(s) ? 'Primero marca que llegaste al lugar de compra' : 'Primero llega a donde se paga')
  }
  if (!foto) throw new ApiError('datos_invalidos', 'Toma la foto')
  if (!Number.isInteger(total) || total <= 0 || total > 50_000_000) throw new ApiError('datos_invalidos', 'Escribe el total en pesos')
  if (esCompras(s) && (pasaTope(Math.max(total, totalCompras(s)))) && !s.transferenciaAcordada)
    noPermitido(`La compra pasa de ${dinero(CONFIG.adelantoMaximo)}: acuerden una transferencia por el chat`) // RN-15, CU-46
  const p = buscarPrestador(db, prestadorId)
  s.comprobante = { foto, total, en: t }
  if (esCompras(s)) {
    caducarPropuesta(db, s, 'Terminó la compra', t)
    agregarMensaje(db, s, { de: 'prestador', tipo: 'foto', foto, texto: `Factura: ${dinero(total)}`, en: t })
    transicionar(s, 'en_camino_entregar', 'prestador', t, 'factura_subida', String(total))
    s.recogidaValidadaEn = t
    s.llegadaEn = undefined
    s.recorrido = crearRecorrido(s.origen.punto, s.destino.punto, p.vehiculo.tipo, t)
  } else {
    agregarMensaje(db, s, { de: 'prestador', tipo: 'foto', foto, texto: `Recibo: ${dinero(total)}`, en: t })
    registrarEvento(s, 'recibo_subido', 'prestador', t, String(total))
    s.llegadaEn = undefined
    s.recorrido = crearRecorrido(s.destino.punto, s.origen.punto, p.vehiculo.tipo, t)
    sistema(db, s, 'Pago hecho. Tu domiciliario vuelve con el recibo', t)
  }
}

/** CU-46: cliente y domiciliario acordaron una transferencia para pasar de $100.000. */
export function acordarTransferencia(db: DB, s: Servicio, usuarioId: string, t: number): void {
  const lado = ladoDe(s, usuarioId)
  if (!esCompras(s)) noPermitido('Solo aplica a mandados de compras')
  if (s.estado !== 'en_camino_recoger' || s.comprobante) noPermitido('Ya no se puede acordar la transferencia')
  if (s.transferenciaAcordada) noPermitido('Ya acordaron la transferencia')
  s.transferenciaAcordada = true
  registrarEvento(s, 'transferencia_acordada', lado, t)
  sistema(db, s, `Acordaron una transferencia para la compra de más de ${dinero(CONFIG.adelantoMaximo)}. DomiApp no interviene en ese pago`, t)
}

/** CU-34: foto de la entrega del niño; se envía por el chat a quien lo envió y deja finalizar. */
export function subirFotoEntrega(db: DB, s: Servicio, prestadorId: string, foto: string, t: number): void {
  exigirPrestador(s, prestadorId)
  if (!esNino(s)) noPermitido('La foto de entrega es para el traslado de un niño')
  if (!puedeFotoEntrega(s)) noPermitido(s.fotoEntrega ? 'Ya enviaste la foto' : 'Primero marca que llegaste')
  if (!foto) throw new ApiError('datos_invalidos', 'Toma la foto')
  s.fotoEntrega = foto
  registrarEvento(s, 'foto_entrega', 'prestador', t, s.devolucion ? 'Devuelto a quien lo envió' : undefined)
  agregarMensaje(db, s, {
    de: 'prestador',
    tipo: 'foto',
    foto,
    texto: s.devolucion ? 'Foto de la entrega del niño a quien lo envió' : `Foto de la entrega del niño${s.recibe ? ` a ${s.recibe.nombre}` : ''}`,
    en: t,
  })
}

/** CU-34 1a: nadie recibió al niño tras 3 min: vuelve al origen con él. */
export function devolverNino(db: DB, s: Servicio, prestadorId: string, t: number): void {
  exigirPrestador(s, prestadorId)
  if (!esNino(s)) noPermitido('Solo aplica al traslado de un niño')
  if (s.devolucion) noPermitido('Ya vas de regreso con el niño')
  if (s.fotoEntrega) noPermitido('Ya entregaste al niño')
  if (!puedeDevolverNino(s, t)) noPermitido('Espera 3 minutos en el destino y comunícate con quien lo envió antes de devolverlo')
  const p = buscarPrestador(db, prestadorId)
  s.devolucion = true
  s.llegadaEn = undefined
  s.recorrido = crearRecorrido(s.destino.punto, s.origen.punto, p.vehiculo.tipo, t)
  registrarEvento(s, 'devolucion', 'prestador', t)
  sistema(db, s, `Nadie recibió al niño en el destino. ${nombreCorto(p.nombre)} lo trae de vuelta al punto de partida`, t)
  anotar(db, 'admin', `Devolución de niño en ${s.id}: nadie lo recibió en "${s.destino.texto}"; ${p.nombre} vuelve a "${s.origen.texto}"`)
}

// ---------- Vista (lo que ve cada uno) ----------

function prestadorPublico(p: Prestador): PrestadorPublico {
  return {
    id: p.id,
    nombre: nombreCorto(p.nombre),
    foto: p.foto,
    rol: p.rol,
    vehiculo: { tipo: p.vehiculo.tipo, placa: p.vehiculo.placa, marca: p.vehiculo.marca, color: p.vehiculo.color, porte: p.vehiculo.porte },
    calificacion: p.calificacion,
    totalServicios: p.totalServicios,
    desde: p.creadoEn,
    responsable: p.responsable,
  }
}

function clientePublico(c: Cliente): ClientePublico {
  return { id: c.id, nombre: nombreCorto(c.nombre), foto: c.foto, verificado: c.nivel === 'verificado', calificacion: c.calificacion }
}

/**
 * VistaServicio con la regla de visibilidad: el prestador nunca ve los códigos; al terminar
 * (finalizado, cancelado o archivado) ninguno ve datos del otro ni el chat (RN-21, RN-23).
 */
export function vista(db: DB, s: Servicio, lado: Lado, t: number, usuarioId?: string): VistaServicio {
  const servicio = copia(s)
  const quien = usuarioId ?? (lado === 'cliente' ? s.clienteId : s.prestadorId)
  // V10, La Plaza (RN-88): el comprador no ve la dirección del vendedor.
  if (lado === 'cliente' && s.plaza) servicio.origen = lugarDelVendedor(s.origen, 'comprador')
  if (lado === 'prestador') {
    servicio.codigos = { recogida: '', entrega: '' }
    if (servicio.entregas) servicio.entregas = servicio.entregas.map((e) => ({ ...e, codigo: '' }))
  }
  // V7: el cliente de un pedido solo ve (y da) el código de entrega; en ruta, el de su parada.
  const miParada = lado === 'cliente' && s.entregas ? s.entregas.findIndex((e) => e.clienteId === quien) : -1
  if (lado === 'cliente' && esDePedido(s)) {
    const mia = s.entregas?.[miParada]
    servicio.codigos = { recogida: '', entrega: s.entregas?.length ? (mia?.codigo ?? '') : s.codigos.entrega }
    if (s.entregas) {
      servicio.entregas = undefined
      if (mia) servicio.destino = { texto: mia.destino.texto, punto: { ...mia.destino.punto } }
    }
  }
  const final = esFinal(s.estado)
  const activo = enCurso(s.estado) && Boolean(s.prestadorId)
  const pu = s.prestadorId ? db.usuarios.find((u) => u.id === s.prestadorId) : undefined
  const p = pu && esPrestador(pu) ? pu : undefined
  const cu = db.usuarios.find((u) => u.id === clienteEnTurno(s))
  const c = cu && esCliente(cu) ? cu : undefined
  if (final) {
    servicio.recorrido = undefined
    servicio.chatVisible = false
    // RN-21 / RN-23: fotos, videos y audios se ocultan junto con el chat.
    servicio.origen.referencia = undefined
    servicio.destino.referencia = undefined
    if (servicio.viajero) servicio.viajero.referencia = undefined
    if (servicio.paquete) servicio.paquete.referencia = undefined
    if (servicio.pago) servicio.pago.referencia = undefined
  }
  // CU-31: con el chat reabierto por un reclamo, el chat vuelve a verse aunque haya terminado.
  const reabierto = M.chatReabierto(db, s)
  if (final && !reabierto && servicio.preferenciasCompra) {
    servicio.preferenciasCompra.audioNotas = undefined
    for (const i of servicio.listaCompras ?? []) i.foto = i.audio = undefined
  }
  if (reabierto) servicio.chatVisible = true
  const chatVisible = (Boolean(s.chatVisible) && !final) || reabierto
  const soyPrestador = lado === 'prestador'
  const soyCliente = lado === 'cliente'
  const etapa = etapaActual(s)
  const v: VistaServicio = {
    servicio,
    soy: lado,
    prestador: activo && p && soyCliente ? prestadorPublico(p) : undefined,
    cliente: activo && c && soyPrestador ? clientePublico(c) : undefined,
    recorrido: activo && s.recorrido ? copia(s.recorrido) : undefined,
    posicionPrestador: activo && p ? posicionActual(s, p, t) : undefined,
    chatVisible,
    mensajesSinLeer: chatVisible ? sinLeer(db, s, lado, quien) : 0,
    puede: {
      cancelar: soyCliente
        ? !final && !esDePedido(s)
        : activo && (s.estado === 'acordando_precio' || s.estado === 'en_camino_recoger'),
      llamar: activo,
      chatear: (activo && chatVisible) || reabierto,
      marcarLlegada: soyPrestador && activo && puedeLlegar(s, t),
      validarCodigo: soyPrestador && activo && etapa !== null && s.llegadaEn !== undefined,
      proponerPrecio: soyPrestador && activo && (s.estado === 'acordando_precio' || puedeAcordarOtroPrecio(s)),
      responderPrecio: soyCliente && (s.estado === 'acordando_precio' || puedeAcordarOtroPrecio(s)) && s.precioPropuesto !== undefined,
      finalizar: soyPrestador && activo && puedeFinalizar(s),
      cancelarPorNoShow: soyPrestador && activo && puedeCancelarPorNoShow(s, t),
      calificar:
        s.estado === 'finalizado' && (soyCliente ? !s.calificaciones?.alPrestador : !s.calificaciones?.alCliente),
    },
    esperaNoShowHasta: activo && s.llegadaEn !== undefined ? s.llegadaEn + CONFIG.tiempos.esperaNoShowMs : undefined,
    sugerirSubirValor: soyCliente && (s.desacuerdos ?? 0) >= CONFIG.desacuerdosAntesDeSugerirSubir ? true : undefined,
    puedeV6: {
      emergencia: activo && puedeEmergencia(s),
      elegirOtroResponsable: soyCliente && s.estado === 'buscando' && Boolean(s.esperandoEleccion),
      editarCompras: soyPrestador && activo && puedeEditarCompras(s),
      subirComprobante: soyPrestador && activo && puedeSubirComprobante(s),
      acordarTransferencia:
        soyPrestador && activo && esCompras(s) && s.estado === 'en_camino_recoger' && !s.comprobante && !s.transferenciaAcordada &&
        (pasaTope(totalCompras(s)) || Boolean(s.preferenciasCompra?.pasaTope)),
      fotoEntrega: soyPrestador && activo && puedeFotoEntrega(s),
      devolverNino: soyPrestador && activo && puedeDevolverNino(s, t),
      ...(soyPrestador && activo && puedeRetirarse(s) ? { retirarse: true } : {}),
    },
    etapaCodigo: soyPrestador && activo ? etapa : null,
    chatReabierto: reabierto,
    puedeV8: puedeV8(db, s, lado, quien),
  }
  const caso = M.casoPara(db, s.id, quien)
  if (caso) v.caso = caso
  if (esCompras(s)) {
    const total = totalCompras(s)
    v.compras = { total, tope: CONFIG.adelantoMaximo, pasaTope: pasaTope(total) }
  }
  if (s.tipo === 'pedido') datosVistaPedido(db, s, v, miParada)
  return copia(v)
}

/** CU-57 / CU-58: acciones de moderación de quien mira. */
function puedeV8(db: DB, s: Servicio, lado: Lado, quien: string | undefined): NonNullable<VistaServicio['puedeV8']> {
  if (!quien || !s.prestadorId) return { bloquear: false, quejarse: false }
  const yaSeQuejo = M.yaSeQuejo(db, quien, { servicioId: s.id })
  if (lado === 'prestador') return { bloquear: false, quejarse: (esFinal(s.estado) || enCurso(s.estado)) && !yaSeQuejo }
  const cu = db.usuarios.find((u) => u.id === quien)
  const yaBloqueado = Boolean(cu && esCliente(cu) && cu.bloqueados.includes(s.prestadorId))
  return {
    bloquear: (s.estado === 'finalizado' || s.estado === 'cancelado') && !yaBloqueado,
    quejarse: (esFinal(s.estado) || enCurso(s.estado)) && !yaSeQuejo,
  }
}

/**
 * V7: resumen del pedido y paradas de la ruta. El prestador ve todas las paradas sin códigos (y el
 * pedido de la parada en curso); el cliente ve todas las paradas pero solo la suya con código y
 * dirección, y `entregaActual` es el índice de su parada.
 */
function datosVistaPedido(db: DB, s: Servicio, v: VistaServicio, miParada: number): void {
  const entregas = s.entregas
  if (!entregas?.length) {
    if (s.pedidoId) v.pedido = P.resumenParaServicio(db, s.pedidoId)
    return
  }
  if (v.soy === 'prestador') {
    v.entregaActual = s.entregaActual ?? 0
    v.entregas = entregas.map((e) => {
      const u = db.usuarios.find((x) => x.id === e.clienteId)
      return { ...copia(e), codigo: undefined, nombreCliente: u ? nombreCorto(u.nombre) : undefined }
    })
    const actual = entregas[v.entregaActual]
    if (actual) v.pedido = P.resumenParaServicio(db, actual.pedidoId)
    return
  }
  const mia = entregas[miParada]
  v.entregaActual = Math.max(0, miParada)
  v.entregas = entregas.map((e, i) =>
    i === miParada
      ? copia(e)
      : { pedidoId: '', clienteId: '', destino: { texto: 'Otra entrega', punto: { ...(mia ?? e).destino.punto } }, llegadaEn: e.llegadaEn, entregadaEn: e.entregadaEn },
  )
  if (mia) v.pedido = P.resumenParaServicio(db, mia.pedidoId)
}
