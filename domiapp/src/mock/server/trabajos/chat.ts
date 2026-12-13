// V9, Trabajos, entrega 3: chat de Trabajos (CU-77). No es temporal como el de los servicios: sigue
// abierto mientras la publicación esté activa o haya un trabajo sin calificar, y un chat que empezó en
// un perfil, hasta 15 días sin mensajes (RN-52, decisión 23). El teléfono solo se comparte si cada
// uno toca "Compartir mi número" (RN-51, decisión 24). Lo usan la API y los bots.
// V10, La Plaza (CU-101): el mismo chat sirve para hablar con el vendedor de una publicación del
// Mercado (`plazaPublicacionId`). Esas conversaciones no salen en Trabajos ni tienen "Contraté a".
import type { NuevoMensajeTrabajo, ResumenChatTrabajo, TrabajosApi, VistaChatTrabajo } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG } from '@/domain/config'
import { nombreCorto } from '@/domain/formato'
import { chatAbierto } from '@/domain/rules/acuerdos'
import { formatearCelular } from '@/domain/rules/validacion'
import type { ChatTrabajo, MensajeTrabajo, ParteTrabajos } from '@/domain/types'
import { esCliente } from '@/domain/types'
import { leer, nuevoId, type DB } from '../../db'
import { ahora } from '../../clock'
import { notificar } from '../notificar'
import { avisarUsuario, copia, escribir, estadoEfectivo, red, usuarioDeSesion } from '../util'
import { oficiosVisibles, perfilDe } from './nucleo'
import { acuerdosDeChat, calificacionComoContratante, razonNoContratar, vistaAcuerdo } from './acuerdos'
import { recogidaVista } from '../plaza/recogidaVista'

const MAXIMO_TEXTO = 1000
const AVISO_INICIO = 'Acuerden aquí el precio, la fecha y los detalles. DomiApp no cobra comisión ni interviene en el pago.'
/** RN-83 */
export const AVISO_INICIO_PLAZA =
  'Acuerden aquí el precio y la forma de pago. DomiApp no participa en el pago: revisa el producto antes de pagar. Si quieres que te lo lleven, toca "Pedir que me lo traigan".'

export function mensajesDe(db: DB, chatId: string): MensajeTrabajo[] {
  return db.mensajesTrabajo.filter((m) => m.chatId === chatId).sort((a, b) => a.en - b.en)
}

/** Ids de las dos partes (el negocio también; actúa desde el simulador). */
export function partesDe(c: ChatTrabajo): [string, string] {
  return [c.contratante.id, c.trabajadorId]
}

export function esParte(c: ChatTrabajo, usuarioId: string): boolean {
  return partesDe(c).includes(usuarioId)
}

/** RN-52 y decisión 23. */
export function estaAbierto(db: DB, c: ChatTrabajo, t: number): boolean {
  const publicacion = c.publicacionId ? db.publicaciones.find((p) => p.id === c.publicacionId) : undefined
  return chatAbierto(
    {
      cerradoPorReporte: Boolean(c.cerradoPorReporte),
      tienePublicacion: Boolean(c.publicacionId),
      publicacionActiva: publicacion?.estado === 'activa',
      acuerdos: db.acuerdosTrabajo.filter((a) => a.chatId === c.id),
      ultimoMensajeEn: c.ultimoMensajeEn,
    },
    t,
  )
}

/** Chat de perfil (sin publicación) todavía abierto entre un contratante y un trabajador. */
export function chatAbiertoCon(db: DB, contratanteId: string, trabajadorId: string, t: number): ChatTrabajo | undefined {
  return db.chatsTrabajo.find((c) => c.contratante.id === contratanteId && c.trabajadorId === trabajadorId && !c.publicacionId && estaAbierto(db, c, t))
}

function nombreDeParte(db: DB, p: ParteTrabajos): { nombre: string; foto?: string } {
  if (p.tipo === 'negocio') return { nombre: db.negocios.find((n) => n.id === p.id)?.nombre ?? 'Negocio' }
  const u = db.usuarios.find((x) => x.id === p.id)
  return { nombre: u ? nombreCorto(u.nombre) : 'Usuario', foto: u?.foto }
}

/** Mensajes del otro que todavía no leyó (los del sistema no cuentan). */
export function noLeidos(db: DB, c: ChatTrabajo, usuarioId: string): number {
  return mensajesDe(db, c.id)
    .slice(c.leidos[usuarioId] ?? 0)
    .filter((m) => m.de !== usuarioId && m.de !== 'sistema').length
}

function textoDe(m: MensajeTrabajo): string {
  if (m.tipo === 'foto') return m.texto ? `📷 ${m.texto}` : '📷 Foto'
  if (m.tipo === 'audio') return '🎤 Nota de voz'
  if (m.tipo === 'numero') return '📞 Compartió su número'
  if (m.tipo === 'acuerdo') return `🤝 ${m.texto ?? 'Contraté a'}`
  return m.texto ?? ''
}

export function resumen(db: DB, c: ChatTrabajo, yo: string, t: number): ResumenChatTrabajo {
  const soyTrabajador = c.trabajadorId === yo
  const trabajador = c.plazaPublicacionId ? undefined : db.usuarios.find((u) => u.id === c.trabajadorId)
  const perfil = perfilDe(db, c.trabajadorId)
  const otro = soyTrabajador ? { id: c.contratante.id, ...nombreDeParte(db, c.contratante) } : { id: c.trabajadorId, ...nombreDeParte(db, { tipo: 'usuario', id: c.trabajadorId }) }
  const ultimo = mensajesDe(db, c.id).filter((m) => m.de !== 'sistema').at(-1)
  return {
    id: c.id,
    otro,
    soyTrabajador,
    oficios: trabajador && perfil ? oficiosVisibles(db, trabajador, perfil).map((id) => db.oficios.find((o) => o.id === id)!.nombre) : [],
    ultimo: ultimo && { texto: textoDe(ultimo), en: ultimo.en, mio: ultimo.de === yo },
    noLeidos: noLeidos(db, c, yo),
    abierto: estaAbierto(db, c, t),
    publicacion: publicacionDe(db, c),
    plaza: plazaDe(db, c, yo),
  }
}

/** V10: la publicación del Mercado de la conversación, para el encabezado "Conversación sobre". */
function plazaDe(db: DB, c: ChatTrabajo, yo: string): ResumenChatTrabajo['plaza'] {
  if (!c.plazaPublicacionId) return undefined
  const p = db.plazaPublicaciones.find((x) => x.id === c.plazaPublicacionId)
  const foto = p?.medios.slice().sort((a, b) => a.orden - b.orden)[0]
  return { publicacionId: c.plazaPublicacionId, titulo: p?.titulo ?? 'Publicación del Mercado', foto: foto?.refMiniatura, soyVendedor: c.trabajadorId === yo }
}

/** V10: conversación de La Plaza (CU-101). */
export const esChatPlaza = (c: ChatTrabajo) => Boolean(c.plazaPublicacionId)

function publicacionDe(db: DB, c: ChatTrabajo): ResumenChatTrabajo['publicacion'] {
  const p = c.publicacionId ? db.publicaciones.find((x) => x.id === c.publicacionId) : undefined
  return p && { id: p.id, oficio: db.oficios.find((o) => o.id === p.oficioId)?.nombre ?? 'Oficio', tipo: p.tipo }
}

function motivoCerrado(db: DB, c: ChatTrabajo, t: number): string | undefined {
  if (estaAbierto(db, c, t)) return undefined
  if (c.cerradoPorReporte) return 'Este chat se cerró por un reporte.'
  if (db.acuerdosTrabajo.some((a) => a.chatId === c.id && a.estado === 'cerrado')) return 'El trabajo terminó y se cerró la calificación: el chat quedó en tu historial.'
  if (c.publicacionId) return 'La publicación se cerró: el chat quedó en tu historial.'
  if (c.plazaPublicacionId) return `Pasaron ${CONFIG.trabajos.chatPerfilInactivoDias} días sin mensajes: la conversación quedó en tu historial. Si quieres seguir, escribe de nuevo desde la publicación.`
  return `Pasaron ${CONFIG.trabajos.chatPerfilInactivoDias} días sin mensajes: el chat quedó en tu historial. Si quieres seguir, escríbele de nuevo desde su perfil.`
}

/**
 * Agrega un mensaje y avisa al otro. La notificación solo sale cuando el otro tenía todo leído, para
 * no mandar una por cada mensaje.
 */
export function agregarMensaje(
  db: DB,
  c: ChatTrabajo,
  de: string,
  m: Omit<MensajeTrabajo, 'id' | 'chatId' | 'de' | 'en'>,
  t: number,
  /** false cuando ya sale otro aviso (p. ej. "Le interesa tu publicación"). */
  avisar = true,
): MensajeTrabajo {
  const otro = partesDe(c).find((p) => p !== de)!
  const teniaPendientes = noLeidos(db, c, otro) > 0
  const mensaje: MensajeTrabajo = { id: nuevoId('mt'), chatId: c.id, de, en: t, ...m }
  db.mensajesTrabajo.push(mensaje)
  c.ultimoMensajeEn = t
  c.leidos[de] = mensajesDe(db, c.id).length
  if (avisar && !teniaPendientes && c.contratante.tipo === 'usuario') {
    const quien = nombreDeParte(db, de === c.trabajadorId ? { tipo: 'usuario', id: de } : c.contratante).nombre
    notificar(db, otro, { tipo: c.plazaPublicacionId ? 'plaza' : 'trabajos', titulo: `Mensaje de ${quien}`, texto: textoDe(mensaje).slice(0, 80), ir: { name: 'trabajos-chat', params: { id: c.id } } }, t)
  }
  return mensaje
}

/** V10, CU-101: conversación entre comprador y vendedor sobre una publicación, con el aviso de RN-83. */
export function crearChatPlaza(db: DB, compradorId: string, vendedorId: string, publicacionId: string, t: number): ChatTrabajo {
  const c: ChatTrabajo = { id: nuevoId('cht'), contratante: { tipo: 'usuario', id: compradorId }, trabajadorId: vendedorId, plazaPublicacionId: publicacionId, creadoEn: t, ultimoMensajeEn: t, leidos: {} }
  db.chatsTrabajo.push(c)
  db.mensajesTrabajo.push({ id: nuevoId('mt'), chatId: c.id, de: 'sistema', tipo: 'sistema', texto: AVISO_INICIO_PLAZA, en: t })
  return c
}

/** V10: mensaje del sistema en una conversación (no cuenta como no leído ni reabre la inactividad). */
export function mensajeDelSistema(db: DB, c: ChatTrabajo, texto: string, t: number): void {
  db.mensajesTrabajo.push({ id: nuevoId('mt'), chatId: c.id, de: 'sistema', tipo: 'sistema', texto, en: t })
}

/** CU-77 paso 2: crea el chat de un perfil con el aviso de RN-62. */
export function crearChat(db: DB, contratante: ParteTrabajos, trabajadorId: string, t: number, publicacionId?: string): ChatTrabajo {
  const c: ChatTrabajo = { id: nuevoId('cht'), contratante, trabajadorId, publicacionId, creadoEn: t, ultimoMensajeEn: t, leidos: {} }
  db.chatsTrabajo.push(c)
  db.mensajesTrabajo.push({ id: nuevoId('mt'), chatId: c.id, de: 'sistema', tipo: 'sistema', texto: AVISO_INICIO, en: t })
  return c
}

function chatDeSesion(db: DB, chatId: string) {
  const u = usuarioDeSesion(db)
  const c = db.chatsTrabajo.find((x) => x.id === chatId)
  if (!c) throw new ApiError('no_encontrado', 'Este chat ya no existe')
  if (!esParte(c, u.id)) throw new ApiError('no_permitido', 'Este chat no es tuyo')
  return { u, c }
}

function puedeEscribir(db: DB, c: ChatTrabajo, estadoCuenta: string, t: number) {
  if (estadoCuenta === 'suspendida') throw new ApiError('no_permitido', 'Tu cuenta está suspendida')
  if (!estaAbierto(db, c, t)) throw new ApiError('no_permitido', motivoCerrado(db, c, t)!)
}

/** Valida el mensaje antes de guardarlo. */
function contenido(m: NuevoMensajeTrabajo): Omit<MensajeTrabajo, 'id' | 'chatId' | 'de' | 'en'> {
  const texto = m.texto?.trim()
  if (texto && texto.length > MAXIMO_TEXTO) throw new ApiError('datos_invalidos', `El mensaje puede tener hasta ${MAXIMO_TEXTO} letras`)
  if (m.foto) {
    if (!m.foto.startsWith('data:image/')) throw new ApiError('datos_invalidos', 'La foto no es válida')
    return { tipo: 'foto', foto: m.foto, texto: texto || undefined }
  }
  if (m.audio) {
    if (!m.audio.id || m.audio.segundos < 1 || m.audio.segundos > CONFIG.referencia.audioSeg) throw new ApiError('datos_invalidos', 'La nota de voz no es válida')
    return { tipo: 'audio', audio: { id: m.audio.id, segundos: m.audio.segundos } }
  }
  if (!texto) throw new ApiError('datos_invalidos', 'Escribe un mensaje')
  return { tipo: 'texto', texto }
}

// ---------- API ----------

type MetodosChat = Pick<TrabajosApi, 'abrirChat' | 'chats' | 'chat' | 'enviar' | 'compartirNumero'>

export const chatTrabajosMock: MetodosChat = {
  async abrirChat(trabajadorId) {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      const t = ahora()
      // Decisión 5: el domiciliario solo actúa como trabajador.
      if (!esCliente(u)) throw new ApiError('no_permitido', 'Desde la app de prestadores no se contrata a trabajadores')
      if (estadoEfectivo(u).estadoCuenta === 'suspendida') throw new ApiError('no_permitido', 'Tu cuenta está suspendida')
      if (trabajadorId === u.id) throw new ApiError('no_permitido', 'Ese es tu propio perfil')
      const trabajador = db.usuarios.find((x) => x.id === trabajadorId)
      const perfil = perfilDe(db, trabajadorId)
      if (!trabajador || !perfil || !oficiosVisibles(db, trabajador, perfil).length) throw new ApiError('no_encontrado', 'Este perfil ya no está disponible')
      const c = chatAbiertoCon(db, u.id, trabajadorId, t) ?? crearChat(db, { tipo: 'usuario', id: u.id }, trabajadorId, t)
      return { chatId: c.id }
    })
  },

  async chats() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const t = ahora()
    return copia(
      db.chatsTrabajo
        .filter((c) => esParte(c, u.id) && !esChatPlaza(c))
        .map((c) => resumen(db, c, u.id, t))
        .sort((a, b) => Number(b.abierto) - Number(a.abierto) || (b.ultimo?.en ?? 0) - (a.ultimo?.en ?? 0)),
    )
  },

  async chat(chatId) {
    await red('lectura')
    const previo = chatDeSesion(leer(), chatId)
    // Marca como leído solo si hay algo nuevo: escribir siempre volvería a pedir los datos en bucle.
    if ((previo.c.leidos[previo.u.id] ?? 0) < mensajesDe(leer(), chatId).length) {
      escribir((db) => {
        const r = chatDeSesion(db, chatId)
        r.c.leidos[r.u.id] = mensajesDe(db, chatId).length
      })
    }
    const db = leer()
    const { u, c } = chatDeSesion(db, chatId)
    const t = ahora()
    const vista: VistaChatTrabajo = {
      ...resumen(db, c, u.id, t),
      mensajes: mensajesDe(db, chatId),
      motivoCerrado: motivoCerrado(db, c, t),
      compartiNumero: mensajesDe(db, chatId).some((m) => m.de === u.id && m.tipo === 'numero'),
      acuerdos: acuerdosDeChat(db, c.id).map((a) => vistaAcuerdo(db, a, u.id, t)),
    }
    if (esChatPlaza(c)) {
      const r = db.plazaRecogidas.filter((x) => x.chatId === c.id).sort((a, b) => b.creadaEn - a.creadaEn)[0]
      if (r) vista.recogida = recogidaVista(db, r, u.id)
    } else if (c.trabajadorId === u.id) {
      vista.calificacionContratante = calificacionComoContratante(db, c.contratante)
    } else {
      vista.noPuedeContratar = razonNoContratar(db, c, t)
      vista.puedeContratar = !vista.noPuedeContratar
    }
    return copia(vista)
  },

  async enviar(chatId, m) {
    const datos = contenido(m)
    await red()
    let otro = ''
    const r = escribir((db) => {
      const { u, c } = chatDeSesion(db, chatId)
      const t = ahora()
      puedeEscribir(db, c, estadoEfectivo(u).estadoCuenta, t)
      otro = partesDe(c).find((p) => p !== u.id)!
      return agregarMensaje(db, c, u.id, datos, t)
    })
    avisarUsuario(otro)
    return copia(r)
  },

  async compartirNumero(chatId) {
    await red()
    let otro = ''
    const r = escribir((db) => {
      const { u, c } = chatDeSesion(db, chatId)
      const t = ahora()
      puedeEscribir(db, c, estadoEfectivo(u).estadoCuenta, t)
      otro = partesDe(c).find((p) => p !== u.id)!
      return agregarMensaje(db, c, u.id, { tipo: 'numero', numero: u.celular, texto: `Mi número es ${formatearCelular(u.celular)}` }, t)
    })
    avisarUsuario(otro)
    return copia(r)
  },
}
