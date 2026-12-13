// V10, La Plaza, Fase 5: el Mercado conectado. Marcar vendida (CU-96), renovar (CU-97), vencimiento y
// aviso previo (CU-112, RN-73), escribir al vendedor (CU-101, RN-83) y "Pedir que me lo traigan"
// (CU-102, RN-88). La conversación es el chat de Trabajos con `plazaPublicacionId`; el mandado se pide
// con la pantalla de siempre ("Recoger un paquete") y aquí solo se pone el origen real y se enlaza.
import type { PlazaApi, SolicitudServicio } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { TIEMPO } from '@/domain/config'
import { nombreCorto } from '@/domain/formato'
import { transicionar } from '@/domain/rules/plaza/estados'
import { debeAvisarVencimiento, diasParaVencer, errorLimiteActivas, errorPedirRecogida, haVencido, recogidaEnCurso } from '@/domain/rules/plaza/mercado'
import type { ChatTrabajo, Lugar, PublicacionPlaza, Servicio, SolicitudRecogidaPlaza, Usuario } from '@/domain/types'
import { esCliente } from '@/domain/types'
import { leer, nuevoId, type DB } from '../../db'
import { ahora } from '../../clock'
import { notificar } from '../notificar'
import { anotar, avisarUsuario, copia, escribir, red, usuarioDeSesion } from '../util'
import { crearChatPlaza, esChatPlaza, esParte, estaAbierto, mensajeDelSistema, resumen } from '../trabajos/chat'
import { esAutor, miradaDe, perfilOCrear, publicacionObligatoria, vista } from './nucleo'
import { recogidaVista } from './recogidaVista'

const titulo = (p: PublicacionPlaza) => p.titulo ?? 'tu publicación'
const nombreDe = (db: DB, id: string) => nombreCorto(db.usuarios.find((u) => u.id === id)?.nombre ?? 'Vecino')
const IR_MIAS = { name: 'plaza-mias' }
const irChat = (chatId: string) => ({ name: 'trabajos-chat', params: { id: chatId } })

function propiaDelMercado(db: DB, usuarioId: string, publicacionId: string): PublicacionPlaza {
  const p = publicacionObligatoria(db, publicacionId)
  if (!esAutor(p, usuarioId)) throw new ApiError('no_permitido', 'Solo quien la publicó puede hacer esto')
  if (p.seccion !== 'mercado') throw new ApiError('transicion_invalida', 'Solo las publicaciones del Mercado se venden o se renuevan')
  return p
}

// ---------- CU-96 y CU-97 ----------

/** CU-96: pasa a vendida. Las solicitudes que esperaban al vendedor se cierran. */
export function marcarVendidaComo(db: DB, usuarioId: string, publicacionId: string, t: number): PublicacionPlaza {
  const p = propiaDelMercado(db, usuarioId, publicacionId)
  Object.assign(p, transicionar(p, 'vender', 'autor', t))
  for (const r of db.plazaRecogidas.filter((x) => x.publicacionId === p.id && x.estado === 'esperando_vendedor')) {
    responder(db, r, false, t, undefined, 'Ya se vendió')
  }
  anotar(db, 'sistema', `La Plaza: ${nombreDe(db, usuarioId)} marcó como vendida «${titulo(p)}»`)
  return p
}

/** CU-97, RN-73: vuelve al Mercado por 30 días más, si le cabe otra activa (RN-72). */
export function renovarComo(db: DB, usuarioId: string, publicacionId: string, t: number): PublicacionPlaza {
  const p = propiaDelMercado(db, usuarioId, publicacionId)
  const siguiente = transicionar(p, 'renovar', 'autor', t)
  const error = errorLimiteActivas(db.plazaPublicaciones, p.autor, perfilOCrear(db, p.autor))
  if (error) throw new ApiError('limite_activas', error)
  Object.assign(p, siguiente)
  delete p.avisoVencimientoEn
  anotar(db, 'sistema', `La Plaza: ${nombreDe(db, usuarioId)} renovó «${titulo(p)}»`)
  return p
}

/**
 * CU-112 y RN-73: vence las publicaciones del Mercado que cumplieron 30 días y avisa 3 días antes. Lo
 * llama el Temporizador (y el simulador al adelantar el reloj). Devuelve a quién avisar.
 */
export function avanzarMercado(db: DB, t: number): Set<string> {
  const avisar = new Set<string>()
  for (const p of db.plazaPublicaciones) {
    const autorId = p.autor.tipo === 'usuario' ? p.autor.id : undefined
    if (haVencido(p, t)) {
      Object.assign(p, transicionar(p, 'vencer', 'sistema', t))
      notificar(db, autorId, { tipo: 'plaza', titulo: 'Tu publicación venció', texto: `«${titulo(p)}» ya no sale en el Mercado. Renuévala si todavía lo vendes.`, ir: IR_MIAS }, t)
      anotar(db, 'sistema', `La Plaza: venció «${titulo(p)}»`)
      avisar.add(autorId ?? '_')
    } else if (debeAvisarVencimiento(p, t)) {
      p.avisoVencimientoEn = t
      const dias = diasParaVencer(p.venceEn!, t)
      notificar(db, autorId, { tipo: 'plaza', titulo: `Tu publicación vence en ${dias === 1 ? '1 día' : `${dias} días`}`, texto: `«${titulo(p)}». Si ya lo vendiste, márcala como vendida; si no, podrás renovarla.`, ir: IR_MIAS }, t)
      avisar.add(autorId ?? '_')
    }
  }
  return avisar
}

// ---------- CU-101: escribir al vendedor ----------

/** Conversación abierta del comprador sobre esa publicación, o una nueva con el aviso de RN-83. */
export function conversacionCon(db: DB, compradorId: string, p: PublicacionPlaza, t: number): ChatTrabajo {
  const error = errorPedirRecogida(p, compradorId)
  if (error) throw new ApiError(p.autor.tipo === 'negocio' ? 'no_permitido' : 'transicion_invalida', error)
  const actual = db.chatsTrabajo.find((c) => c.plazaPublicacionId === p.id && c.contratante.id === compradorId && estaAbierto(db, c, t))
  return actual ?? crearChatPlaza(db, compradorId, p.autor.id, p.id, t)
}

// ---------- CU-102: pedir que me lo traigan ----------

function recogidaObligatoria(db: DB, id: string): SolicitudRecogidaPlaza {
  const r = db.plazaRecogidas.find((x) => x.id === id)
  if (!r) throw new ApiError('no_encontrado', 'Esta solicitud ya no existe')
  return r
}

/** Crea la solicitud (o devuelve la que sigue en curso) y le avisa al vendedor. */
export function pedirRecogidaComo(db: DB, comprador: Usuario, publicacionId: string, t: number): SolicitudRecogidaPlaza {
  if (!esCliente(comprador)) throw new ApiError('no_permitido', 'Los domicilios se piden desde la app de clientes')
  const p = publicacionObligatoria(db, publicacionId)
  const error = errorPedirRecogida(p, comprador.id)
  if (error) throw new ApiError(p.autor.tipo === 'negocio' ? 'no_permitido' : 'transicion_invalida', error)
  const enCurso = db.plazaRecogidas.find((r) => r.publicacionId === p.id && r.compradorId === comprador.id && recogidaEnCurso(r))
  if (enCurso) return enCurso
  const c = conversacionCon(db, comprador.id, p, t)
  const r: SolicitudRecogidaPlaza = { id: nuevoId('plr'), publicacionId: p.id, compradorId: comprador.id, vendedorId: p.autor.id, chatId: c.id, estado: 'esperando_vendedor', creadaEn: t }
  db.plazaRecogidas.push(r)
  const quien = nombreCorto(comprador.nombre)
  mensajeDelSistema(db, c, `${quien} pidió que se lo lleven. El vendedor confirma dónde se recoge; su dirección solo la ve el domiciliario.`, t)
  c.ultimoMensajeEn = t
  notificar(db, p.autor.id, { tipo: 'plaza', titulo: `${quien} quiere que le lleven «${titulo(p)}»`, texto: 'Confirma dónde se recoge. Tu dirección solo la ve el domiciliario.', ir: irChat(c.id) }, t)
  anotar(db, 'sistema', `La Plaza: ${quien} pidió que le lleven «${titulo(p)}»`)
  return r
}

function lugarValido(d: Lugar | undefined): Lugar {
  const texto = d?.texto?.trim()
  const { lat, lng } = d?.punto ?? {}
  if (!d || !texto || typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng))
    throw new ApiError('datos_invalidos', 'Elige dónde se recoge')
  return { texto, punto: { lat, lng }, sinPunto: d.sinPunto || undefined, referencia: d.referencia }
}

function responder(db: DB, r: SolicitudRecogidaPlaza, acepta: boolean, t: number, direccion?: Lugar, motivo?: string): void {
  if (r.estado !== 'esperando_vendedor') throw new ApiError('transicion_invalida', 'Esta solicitud ya tiene respuesta')
  const c = db.chatsTrabajo.find((x) => x.id === r.chatId)
  const p = db.plazaPublicaciones.find((x) => x.id === r.publicacionId)
  const vendedor = nombreDe(db, r.vendedorId)
  r.respondidaEn = t
  if (acepta) {
    r.direccion = lugarValido(direccion)
    r.estado = 'confirmada'
    if (c) mensajeDelSistema(db, c, `${vendedor} confirmó la recogida. Ya puedes pedir el domicilio.`, t)
    notificar(db, r.compradorId, { tipo: 'plaza', titulo: 'Ya puedes pedir el domicilio', texto: `${vendedor} confirmó la recogida de «${p ? titulo(p) : 'tu compra'}».`, ir: irChat(r.chatId) }, t)
  } else {
    r.estado = 'rechazada'
    r.motivoRechazo = motivo?.trim() || undefined
    if (c) mensajeDelSistema(db, c, `${vendedor} no puede entregarlo a domicilio${r.motivoRechazo ? `: ${r.motivoRechazo}` : ''}.`, t)
    notificar(db, r.compradorId, { tipo: 'plaza', titulo: 'No se puede recoger', texto: `${vendedor} no puede entregar «${p ? titulo(p) : 'tu compra'}» a domicilio.`, ir: irChat(r.chatId) }, t)
  }
  if (c) c.ultimoMensajeEn = t
}

/** CU-102 paso 4: el vendedor confirma (con la dirección) o dice que no. */
export function responderRecogidaComo(db: DB, vendedorId: string, solicitudId: string, acepta: boolean, t: number, direccion?: Lugar, motivo?: string): SolicitudRecogidaPlaza {
  const r = recogidaObligatoria(db, solicitudId)
  if (r.vendedorId !== vendedorId) throw new ApiError('no_permitido', 'Solo el vendedor responde esta solicitud')
  responder(db, r, acepta, t, direccion, motivo)
  return r
}

/** Dónde recoge un vendedor que no tiene teléfono abierto: su primera dirección o una del pueblo. */
export function direccionDeBot(db: DB, vendedorId: string, municipioId: string): Lugar {
  const u = db.usuarios.find((x) => x.id === vendedorId)
  const g = u && esCliente(u) ? u.direcciones[0] : undefined
  if (g) return { texto: g.texto, referencia: g.referencia ? { texto: g.referencia } : undefined, punto: { ...g.punto } }
  const urbanas = db.direcciones.filter((d) => d.municipioId === municipioId && !d.rural)
  const d = urbanas[[...vendedorId].reduce((s, ch) => s + ch.charCodeAt(0), 0) % Math.max(1, urbanas.length)]
  if (d) return { texto: d.texto, referencia: d.referencia ? { texto: d.referencia } : undefined, punto: { ...d.punto } }
  const m = db.municipios.find((x) => x.id === municipioId) ?? db.municipios[0]!
  return { texto: `Centro de ${m.nombre}`, punto: { ...m.centro } }
}

// ---------- El mandado (lo llama servicios.ts) ----------

/**
 * Si la solicitud trae `plazaRecogidaId`, la valida y pone como origen la dirección que confirmó el
 * vendedor (RN-88: lo que mande el cliente como origen se ignora).
 */
export function conOrigenDeRecogida(db: DB, clienteId: string, sol: SolicitudServicio): { sol: SolicitudServicio; recogida?: SolicitudRecogidaPlaza } {
  if (!sol.plazaRecogidaId) return { sol }
  const r = db.plazaRecogidas.find((x) => x.id === sol.plazaRecogidaId)
  if (!r || r.compradorId !== clienteId) throw new ApiError('no_encontrado', 'Esta solicitud de La Plaza ya no existe')
  if (sol.tipo !== 'mandado' || sol.subtipo !== 'paquete') throw new ApiError('datos_invalidos', 'Lo de La Plaza se pide como "Recoger un paquete"')
  if (r.servicioId) throw new ApiError('no_permitido', 'Ya pediste el domicilio de este producto')
  if (r.estado !== 'confirmada' || !r.direccion) throw new ApiError('no_permitido', 'El vendedor todavía no confirma dónde se recoge')
  return { sol: { ...sol, origen: copia(r.direccion) }, recogida: r }
}

/** Enlaza el mandado con la solicitud y le pasa al vendedor el código de recogida por la conversación. */
export function enlazarMandado(db: DB, r: SolicitudRecogidaPlaza, s: Servicio, t: number): void {
  r.servicioId = s.id
  s.plaza = { recogidaId: r.id, publicacionId: r.publicacionId }
  const c = db.chatsTrabajo.find((x) => x.id === r.chatId)
  const p = db.plazaPublicaciones.find((x) => x.id === r.publicacionId)
  const comprador = nombreDe(db, r.compradorId)
  if (c) {
    mensajeDelSistema(db, c, `${comprador} pidió el domicilio. Cuando llegue el domiciliario, entrégale el producto y dile este código de recogida: ${s.codigos.recogida}.`, t)
    c.ultimoMensajeEn = t
  }
  notificar(db, r.vendedorId, { tipo: 'plaza', titulo: `Va un domiciliario por «${p ? titulo(p) : 'el producto'}»`, texto: `El código de recogida está en la conversación con ${comprador}.`, ir: irChat(r.chatId) }, t)
  anotar(db, 'sistema', `La Plaza: ${comprador} pidió el domicilio de «${p ? titulo(p) : r.publicacionId}» (${s.id})`)
}

// ---------- API ----------

function vistaPara(db: DB, p: PublicacionPlaza, usuarioId: string, t: number) {
  return copia(vista(db, p, miradaDe(db, usuarioId), t))
}

export const plazaMercadoMock: Pick<PlazaApi, 'marcarVendida' | 'renovar' | 'contactarVendedor' | 'pedirQueMeLoTraigan' | 'responderRecogida' | 'recogida' | 'chats'> = {
  async marcarVendida(publicacionId) {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      const t = ahora()
      return vistaPara(db, marcarVendidaComo(db, u.id, publicacionId, t), u.id, t)
    })
  },

  async renovar(publicacionId) {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      const t = ahora()
      return vistaPara(db, renovarComo(db, u.id, publicacionId, t), u.id, t)
    })
  },

  async contactarVendedor(publicacionId) {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      const p = publicacionObligatoria(db, publicacionId)
      return { chatId: conversacionCon(db, u.id, p, ahora()).id }
    })
  },

  async pedirQueMeLoTraigan(publicacionId) {
    await red()
    let vendedor = ''
    const r = escribir((db) => {
      const u = usuarioDeSesion(db)
      const r = pedirRecogidaComo(db, u, publicacionId, ahora())
      vendedor = r.vendedorId
      return recogidaVista(db, r, u.id)
    })
    avisarUsuario(vendedor)
    return copia(r)
  },

  async responderRecogida(solicitudId, acepta, direccion, motivo) {
    await red()
    let comprador = ''
    const r = escribir((db) => {
      const u = usuarioDeSesion(db)
      const r = responderRecogidaComo(db, u.id, solicitudId, acepta, ahora(), direccion, motivo)
      comprador = r.compradorId
      return recogidaVista(db, r, u.id)
    })
    avisarUsuario(comprador)
    return copia(r)
  },

  async recogida(solicitudId) {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const r = recogidaObligatoria(db, solicitudId)
    if (r.compradorId !== u.id && r.vendedorId !== u.id) throw new ApiError('no_encontrado', 'Esta solicitud ya no existe')
    return copia(recogidaVista(db, r, u.id))
  },

  async chats() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const t = ahora()
    return copia(
      db.chatsTrabajo
        .filter((c) => esChatPlaza(c) && esParte(c, u.id))
        .map((c) => resumen(db, c, u.id, t))
        .sort((a, b) => Number(b.abierto) - Number(a.abierto) || (b.ultimo?.en ?? 0) - (a.ultimo?.en ?? 0)),
    )
  },
}

/** Días de vigencia que le quedan a una publicación (para el simulador). */
export const diasRestantes = (p: PublicacionPlaza, t: number) => (p.venceEn ? Math.ceil((p.venceEn - t) / TIEMPO.DIA) : undefined)
