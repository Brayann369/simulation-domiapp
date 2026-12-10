// V8: CU-57 (bloquear), CU-58 / CU-26 2a (quejas), CU-59 (quejas del mes), CU-61 (casos) para quien
// tiene la sesión, y las acciones del administrador en /sim (responder quejas, resolver casos,
// reabrir y cerrar chats, suspender al llegar a 6 quejas). La lógica compartida vive en moderacionNucleo.ts.
import type { CategoriaQueja, ModeracionApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG } from '@/domain/config'
import { esFinal } from '@/domain/rules/estados'
import { abreCaso, errorQueja, NOMBRE_CATEGORIA } from '@/domain/rules/moderacion'
import type { Servicio } from '@/domain/types'
import { esCliente, esPrestador } from '@/domain/types'
import { leer, type Caso, type DB, type Queja } from '../db'
import { ahora } from '../clock'
import { anotar, avisarUsuario, buscarUsuario, comoPrestador, copia, escribir, red, usuarioDeSesion } from './util'
import * as N from './nucleo'
import * as M from './moderacionNucleo'
import { notificar } from './notificar'

function noPermitido(mensaje: string): never {
  throw new ApiError('no_permitido', mensaje)
}

function servicioTerminadoDelCliente(db: DB, servicioId: string, clienteId: string): Servicio {
  const s = N.servicioDe(db, servicioId)
  if (!N.esDelCliente(s, clienteId)) throw new ApiError('no_encontrado', 'No encontramos ese servicio')
  return s
}

export const moderacionMock: ModeracionApi = {
  /** CU-57 / RN-24 */
  async bloquearPrestador(servicioId, motivo) {
    await red()
    const clienteId = escribir((db) => {
      const u = usuarioDeSesion(db)
      if (!esCliente(u)) noPermitido('Solo los clientes pueden bloquear')
      const s = servicioTerminadoDelCliente(db, servicioId, u.id)
      if (!s.prestadorId) noPermitido('Este servicio no tuvo domiciliario')
      if (s.estado !== 'finalizado' && s.estado !== 'cancelado') noPermitido('Puedes bloquear cuando el servicio termine')
      if (u.bloqueados.includes(s.prestadorId)) noPermitido('Ya bloqueaste a este domiciliario')
      const t = ahora()
      u.bloqueados.push(s.prestadorId)
      db.bloqueos = db.bloqueos.filter((b) => !(b.clienteId === u.id && b.prestadorId === s.prestadorId))
      const m = motivo?.trim().slice(0, 300)
      db.bloqueos.push({ clienteId: u.id, prestadorId: s.prestadorId, servicioId: s.id, desde: t, ...(m ? { motivo: m } : {}) })
      anotar(db, 'admin', `${u.nombre} bloqueó a ${buscarUsuario(db, s.prestadorId).nombre} (servicio ${s.id})${m ? `: ${m}` : ''}`)
      return u.id
    })
    avisarUsuario(clienteId)
  },

  async desbloquear(prestadorId) {
    await red()
    const clienteId = escribir((db) => {
      const u = usuarioDeSesion(db)
      if (!esCliente(u)) noPermitido('Solo los clientes pueden desbloquear')
      if (!u.bloqueados.includes(prestadorId)) throw new ApiError('no_encontrado', 'Ese domiciliario no está bloqueado')
      u.bloqueados = u.bloqueados.filter((x) => x !== prestadorId)
      db.bloqueos = db.bloqueos.filter((b) => !(b.clienteId === u.id && b.prestadorId === prestadorId))
      anotar(db, 'sistema', `${u.nombre} desbloqueó a un domiciliario`)
      return u.id
    })
    avisarUsuario(clienteId)
  },

  async bloqueados() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    if (!esCliente(u)) return []
    return u.bloqueados.map((id) => M.vistaBloqueo(db, u.id, id)).sort((a, b) => b.desde - a.desde)
  },

  /** CU-58 (cliente → prestador o negocio) y CU-26 2a (prestador → cliente). */
  async presentarQueja(q) {
    const error = errorQueja(q)
    if (error) throw new ApiError('datos_invalidos', error)
    if (!q.servicioId && !q.pedidoId) throw new ApiError('datos_invalidos', 'Indica el servicio o el pedido de la queja')
    await red()
    const avisar = new Set<string>()
    const r = escribir((db) => {
      const u = usuarioDeSesion(db)
      const t = ahora()
      const ref = q.servicioId ? { servicioId: q.servicioId } : { pedidoId: q.pedidoId! }
      if (M.yaSeQuejo(db, u.id, ref)) noPermitido(q.servicioId ? 'Ya presentaste una queja por este servicio' : 'Ya presentaste una queja por este pedido')
      let contra: Queja['contra']
      let s: Servicio | undefined
      if (q.servicioId) {
        s = N.servicioDe(db, q.servicioId)
        const lado = N.ladoDe(s, u.id)
        if (!s.prestadorId) noPermitido('Este servicio no tuvo domiciliario')
        contra = lado === 'cliente' ? { tipo: 'prestador', id: s.prestadorId } : { tipo: 'cliente', id: N.clienteEnTurno(s) }
      } else {
        const p = db.pedidos.find((x) => x.id === q.pedidoId && x.clienteId === u.id)
        if (!p) throw new ApiError('no_encontrado', 'No encontramos ese pedido')
        contra = { tipo: 'negocio', id: p.negocioId }
        s = p.servicioId ? db.servicios.find((x) => x.id === p.servicioId) : undefined
      }
      const queja = M.registrarQueja(
        db,
        {
          autor: esCliente(u) ? 'cliente' : 'prestador',
          autorId: u.id,
          contra,
          ...ref,
          categoria: q.categoria,
          descripcion: q.descripcion.trim(),
          ...(q.foto ? { foto: q.foto } : {}),
        },
        t,
      )
      anotar(db, 'admin', `Queja de ${u.nombre} (${NOMBRE_CATEGORIA[q.categoria]}) contra ${contra.tipo} ${contra.id}`)
      // CU-61: las quejas de seguridad o de cobro abren un caso en atención al cliente.
      if (abreCaso(q.categoria) && s)
        M.abrirCaso(
          db,
          s,
          {
            titulo: q.categoria === 'seguridad' ? 'Reclamo de seguridad' : 'Reclamo por cobro',
            motivo: 'Recibimos tu reclamo. Atención al cliente lo revisa y te responde por aquí',
            usuarioIds: [u.id],
            quejaId: queja.id,
          },
          t,
        )
      avisar.add(u.id)
      if (contra.tipo !== 'negocio') avisar.add(contra.id)
      return M.vistaQueja(db, queja, u.id)
    })
    avisar.forEach(avisarUsuario)
    return r
  },

  async misQuejas() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    return db.quejas
      .filter((q) => q.autorId === u.id)
      .sort((a, b) => b.en - a.en)
      .map((q) => M.vistaQueja(db, q, u.id))
  },

  /** CU-59 / RN-25 */
  async quejasRecibidas() {
    await red('lectura')
    const db = leer()
    const p = comoPrestador(usuarioDeSesion(db))
    const lista = M.quejasContraDelMes(db, p.id, ahora()).sort((a, b) => b.en - a.en)
    return { delMes: lista.length, maximo: CONFIG.quejas.maximoMes, lista: lista.map((q) => M.vistaQueja(db, q, p.id)) }
  },

  async casos() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    return db.casos
      .filter((c) => c.usuarioIds.includes(u.id))
      .sort((a, b) => Number(a.estado === 'resuelto') - Number(b.estado === 'resuelto') || b.abiertoEn - a.abiertoEn)
      .map(M.vistaCaso)
  },
}

// ---------- Administrador (solo /sim) ----------

export interface QuejaAdmin extends Queja {
  autorNombre: string
  contraNombre: string
}

function nombre(db: DB, tipo: Queja['contra']['tipo'] | 'usuario', id?: string): string {
  if (!id) return 'Sistema'
  if (tipo === 'negocio') return db.negocios.find((n) => n.id === id)?.nombre ?? id
  return db.usuarios.find((u) => u.id === id)?.nombre ?? id
}

function quejaDe(db: DB, id: string): Queja {
  const q = db.quejas.find((x) => x.id === id)
  if (!q) throw new ApiError('no_encontrado', 'No encontramos esa queja')
  return q
}

function casoDe(db: DB, id: string): Caso {
  const c = db.casos.find((x) => x.id === id)
  if (!c) throw new ApiError('no_encontrado', 'No encontramos ese caso')
  return c
}

const CATEGORIAS_PRUEBA: [CategoriaQueja, string][] = [
  ['demora', 'Llegó mucho más tarde de lo que decía la app.'],
  ['trato', 'Fue grosero cuando le pedí que esperara.'],
  ['cobro', 'Cobró más de lo acordado en la app.'],
  ['producto', 'El paquete llegó maltratado.'],
  ['otro', 'No siguió las indicaciones que dejé en las notas.'],
]

export const moderacionAdmin = {
  /** Todas las quejas: las que faltan por resolver primero, luego las más recientes. */
  quejas(): QuejaAdmin[] {
    const db = leer()
    return copia(
      [...db.quejas]
        .sort((a, b) => Number(a.estado === 'resuelta') - Number(b.estado === 'resuelta') || b.en - a.en)
        .map((q) => ({ ...q, autorNombre: nombre(db, 'usuario', q.autorId), contraNombre: nombre(db, q.contra.tipo, q.contra.id) })),
    )
  },

  /** CU-58: la queja pasa a "en revisión". */
  marcarEnRevision(id: string) {
    const autor = escribir((db) => {
      const q = quejaDe(db, id)
      if (q.estado !== 'recibida') noPermitido('Esa queja ya no está recibida')
      q.estado = 'en_revision'
      notificar(db, q.autorId, { tipo: 'moderacion', titulo: 'Tu queja está en revisión', texto: 'Atención al cliente ya la está revisando', ir: { name: 'quejas' } }, ahora())
      anotar(db, 'admin', `Queja ${q.id} en revisión`)
      return q.autorId
    })
    if (autor) avisarUsuario(autor)
  },

  /** CU-58: el administrador responde; con `resolver` la queja queda resuelta. */
  responderQueja(id: string, respuesta: string, resolver = true) {
    const texto = respuesta.trim()
    if (!texto) throw new ApiError('datos_invalidos', 'Escribe la respuesta')
    const autor = escribir((db) => {
      const q = quejaDe(db, id)
      const t = ahora()
      q.respuesta = texto.slice(0, 1000)
      q.respondidaEn = t
      q.estado = resolver ? 'resuelta' : 'en_revision'
      notificar(db, q.autorId, { tipo: 'moderacion', titulo: resolver ? 'Respondimos tu queja' : 'Hay novedades en tu queja', texto: q.respuesta, ir: { name: 'quejas' } }, t)
      anotar(db, 'admin', `Queja ${q.id} ${resolver ? 'resuelta' : 'respondida'}: ${q.respuesta}`)
      return q.autorId
    })
    if (autor) avisarUsuario(autor)
  },

  casos(): Caso[] {
    const db = leer()
    return copia([...db.casos].sort((a, b) => Number(a.estado === 'resuelto') - Number(b.estado === 'resuelto') || b.abiertoEn - a.abiertoEn))
  },

  /** CU-61: resuelve el caso con un texto que ven las partes. */
  resolverCaso(id: string, resolucion: string) {
    const texto = resolucion.trim()
    if (!texto) throw new ApiError('datos_invalidos', 'Escribe cómo se resolvió el caso')
    const ids = escribir((db) => {
      const c = casoDe(db, id)
      if (c.estado === 'resuelto') noPermitido('Ese caso ya está resuelto')
      const t = ahora()
      c.estado = 'resuelto'
      c.resolucion = texto.slice(0, 1000)
      c.resueltoEn = t
      for (const u of c.usuarioIds) notificar(db, u, { tipo: 'moderacion', titulo: `Caso resuelto: ${c.titulo}`, texto: c.resolucion, ir: { name: 'casos' } }, t)
      anotar(db, 'admin', `Caso ${c.id} resuelto: ${c.resolucion}`)
      return c.usuarioIds
    })
    ids.forEach(avisarUsuario)
  },

  /** Servicios terminados con prestador (los más recientes), para reabrir el chat (CU-31). */
  serviciosTerminados(limite = 15): (Servicio & { chatReabierto: boolean })[] {
    const db = leer()
    return copia(
      db.servicios
        .filter((s) => esFinal(s.estado) && s.prestadorId)
        .sort((a, b) => Number(M.chatReabierto(db, b)) - Number(M.chatReabierto(db, a)) || (b.finalizadoEn ?? b.creadoEn) - (a.finalizadoEn ?? a.creadoEn))
        .slice(0, limite)
        .map((s) => ({ ...s, chatReabierto: M.chatReabierto(db, s) })),
    )
  },

  /** CU-31: reabre el chat de un servicio terminado por un reclamo. */
  reabrirChat(servicioId: string) {
    const ids = escribir((db) => {
      const s = N.servicioDe(db, servicioId)
      if (!esFinal(s.estado) || !s.prestadorId) noPermitido('Solo se reabre el chat de un servicio terminado con prestador')
      if (M.chatReabierto(db, s)) noPermitido('El chat ya está reabierto')
      const t = ahora()
      db.chats[s.id] = { ...N.estadoChat(db, s.id), reabierto: true }
      s.chatVisible = true
      N.agregarMensaje(db, s, { de: 'sistema', tipo: 'texto', texto: M.AVISO_CHAT_REABIERTO, en: t })
      const clientes = [s.clienteId, ...(s.entregas ?? []).map((e) => e.clienteId)]
      for (const c of new Set(clientes))
        notificar(db, c, { tipo: 'moderacion', titulo: 'Chat reabierto', texto: M.AVISO_CHAT_REABIERTO, ir: { name: 'chat', params: { id: s.id } } }, t)
      notificar(db, s.prestadorId, { tipo: 'moderacion', titulo: 'Chat reabierto', texto: M.AVISO_CHAT_REABIERTO, ir: { name: 'chat', params: { id: s.id } } }, t)
      anotar(db, 'admin', `Chat del servicio ${s.id} reabierto por un reclamo`)
      return N.interesados(s)
    })
    ids.forEach(avisarUsuario)
  },

  cerrarChat(servicioId: string) {
    const ids = escribir((db) => {
      const s = N.servicioDe(db, servicioId)
      if (!M.chatReabierto(db, s)) noPermitido('Ese chat no está reabierto')
      N.agregarMensaje(db, s, { de: 'sistema', tipo: 'texto', texto: M.AVISO_CHAT_CERRADO, en: ahora() })
      db.chats[s.id] = { ...N.estadoChat(db, s.id), reabierto: false }
      s.chatVisible = false
      anotar(db, 'admin', `Chat del servicio ${s.id} cerrado`)
      return N.interesados(s)
    })
    ids.forEach(avisarUsuario)
  },

  /** RN-25: prestadores con 6 o más quejas este mes y sin suspender. */
  enEvaluacion() {
    return M.prestadoresEnEvaluacion(leer(), ahora())
  },

  /** Quejas del mes de un prestador (para el panel). */
  quejasDelMes(prestadorId: string): number {
    return M.quejasContraDelMes(leer(), prestadorId, ahora()).length
  },

  /** Siembra `n` quejas de prueba de clientes bot contra un prestador. */
  sembrarQuejas(prestadorId: string, n = 1) {
    escribir((db) => {
      const p = buscarUsuario(db, prestadorId)
      if (!esPrestador(p)) noPermitido('Solo se siembran quejas a prestadores')
      const t = ahora()
      for (let i = 0; i < n; i++) {
        const [categoria, descripcion] = CATEGORIAS_PRUEBA[(db.quejas.length + i) % CATEGORIAS_PRUEBA.length]!
        M.registrarQueja(db, { autor: 'cliente', autorId: `c-bot-${((db.quejas.length + i) % 8) + 1}`, contra: { tipo: 'prestador', id: p.id }, categoria, descripcion }, t)
      }
      anotar(db, 'admin', `${n} ${n === 1 ? 'queja de prueba' : 'quejas de prueba'} para ${p.nombre}`)
    })
    avisarUsuario(prestadorId)
  },
}
