// V9, Trabajos, entrega 5: "Contraté a" (CU-82) y calificación de los dos lados (CU-84). RN-60, RN-61,
// decisiones 20, 21, 22 y 25. El acuerdo vive en el chat: allí se propone, se acepta, se marca
// terminado y se califica. Lo usan la API, el simulador (el negocio contrata) y los bots.
import type { DatosCalificarContratante, DatosCalificarTrabajador, ResumenContratante, TrabajosApi, VistaAcuerdo } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG, TIEMPO } from '@/domain/config'
import { fecha, nombreCorto } from '@/domain/formato'
import { calificadoPorAmbos, debePreguntarTermino, debeTerminarSolo, puedeCalificar, resumenContratante, venceCalificacion } from '@/domain/rules/acuerdos'
import { cuposLlenos } from '@/domain/rules/publicaciones'
import type { AcuerdoTrabajo, ChatTrabajo, ParteTrabajos, Usuario } from '@/domain/types'
import { leer, nuevoId, type DB } from '../../db'
import { ahora } from '../../clock'
import { notificar } from '../notificar'
import { anotar, avisarUsuario, copia, escribir, estadoEfectivo, red, usuarioDeSesion } from '../util'
import { agregarMensaje, estaAbierto } from './chat'
import { oficiosVisibles, perfilDe } from './nucleo'
import { cerrarPublicacion, contratadosEn } from './publicaciones'

const T = CONFIG.trabajos
const MAXIMO_RESENA = 300
const MAXIMO_RESPUESTA = 300
const ESTRELLAS = { minimo: 1, maximo: 5 }

// ---------- lecturas ----------

export function acuerdosDeChat(db: DB, chatId: string): AcuerdoTrabajo[] {
  return db.acuerdosTrabajo.filter((a) => a.chatId === chatId).sort((a, b) => a.propuestoEn - b.propuestoEn)
}

function nombreDeParte(db: DB, p: ParteTrabajos): { nombre: string; foto?: string; esNegocio: boolean } {
  if (p.tipo === 'negocio') return { nombre: db.negocios.find((n) => n.id === p.id)?.nombre ?? 'Negocio', esNegocio: true }
  const u = db.usuarios.find((x) => x.id === p.id)
  return { nombre: u ? nombreCorto(u.nombre) : 'Usuario', foto: u?.foto, esNegocio: false }
}

const nombreOficio = (db: DB, id: string) => db.oficios.find((o) => o.id === id)?.nombre ?? 'Oficio'

/** Oficio del trabajo: el de la publicación o, si empezó en un perfil, los oficios visibles del trabajador. */
function oficioDe(db: DB, a: AcuerdoTrabajo): string {
  const p = a.publicacionId ? db.publicaciones.find((x) => x.id === a.publicacionId) : undefined
  if (p) return nombreOficio(db, p.oficioId)
  const u = db.usuarios.find((x) => x.id === a.trabajadorId)
  const perfil = perfilDe(db, a.trabajadorId)
  const nombres = u && perfil ? oficiosVisibles(db, u, perfil).map((id) => nombreOficio(db, id)) : []
  return nombres.join(', ') || 'Trabajo'
}

/** Decisión 25: cómo lo califican los trabajadores como contratante. Sin calificaciones = undefined. */
export function calificacionComoContratante(db: DB, parte: ParteTrabajos): ResumenContratante | undefined {
  const cals = db.acuerdosTrabajo.flatMap((a) =>
    a.contratante.tipo === parte.tipo && a.contratante.id === parte.id && a.calificaciones.alContratante ? [a.calificaciones.alContratante] : [],
  )
  return cals.length ? resumenContratante(cals) : undefined
}

/** El acuerdo como lo ve una de las dos partes. */
export function vistaAcuerdo(db: DB, a: AcuerdoTrabajo, yo: string, t: number): VistaAcuerdo {
  const soyTrabajador = a.trabajadorId === yo
  const otro = soyTrabajador ? a.contratante : ({ tipo: 'usuario', id: a.trabajadorId } as const)
  const p = a.publicacionId ? db.publicaciones.find((x) => x.id === a.publicacionId) : undefined
  const mia = soyTrabajador ? a.calificaciones.alContratante : a.calificaciones.alTrabajador
  const recibida = soyTrabajador ? a.calificaciones.alTrabajador : a.calificaciones.alContratante
  return {
    id: a.id,
    estado: a.estado,
    chatId: a.chatId,
    soyTrabajador,
    otro: { id: otro.id, ...nombreDeParte(db, otro) },
    trabajador: nombreDeParte(db, { tipo: 'usuario', id: a.trabajadorId }).nombre,
    publicacion: p && { id: p.id, oficio: nombreOficio(db, p.oficioId), tipo: p.tipo },
    oficio: oficioDe(db, a),
    propuestoEn: a.propuestoEn,
    confirmadoEn: a.confirmadoEn,
    terminadoEn: a.terminadoEn,
    terminaSoloEn: a.estado === 'confirmado' && a.preguntaTerminoEn !== undefined ? a.preguntaTerminoEn + T.terminarSoloTrasDias * TIEMPO.DIA : undefined,
    calificarHasta: a.terminadoEn !== undefined ? venceCalificacion(a.terminadoEn) : undefined,
    puedoCalificar: !mia && puedeCalificar(a, t),
    yaCalifique: Boolean(mia),
    meCalificaron: Boolean(recibida),
    resenaRecibida: soyTrabajador ? a.calificaciones.alTrabajador : undefined,
    puedoResponder: soyTrabajador && Boolean(a.calificaciones.alTrabajador) && !a.calificaciones.alTrabajador?.respuesta,
  }
}

// ---------- CU-82: "Contraté a" ----------

/**
 * Por qué el contratante no puede tocar "Contraté a" en este chat (undefined = sí puede).
 * Decisión 21: en un trabajo puntual hay una sola propuesta pendiente a la vez; en un empleo se
 * contrata hasta llenar los cupos; desde un perfil se crea el acuerdo sin publicación.
 */
export function razonNoContratar(db: DB, c: ChatTrabajo, t: number): string | undefined {
  if (!estaAbierto(db, c, t)) return 'Este chat ya está cerrado'
  const propios = acuerdosDeChat(db, c.id)
  if (propios.some((a) => a.estado === 'propuesto')) return 'Ya le preguntaste: espera su respuesta'
  const trabajador = nombreDeParte(db, { tipo: 'usuario', id: c.trabajadorId }).nombre
  if (!c.publicacionId) {
    if (propios.some((a) => a.estado === 'confirmado' || a.estado === 'terminado')) return `Ya tienes un trabajo acordado con ${trabajador}`
    return undefined
  }
  if (propios.some((a) => a.estado !== 'rechazado')) return `Ya contrataste a ${trabajador} en esta publicación`
  const p = db.publicaciones.find((x) => x.id === c.publicacionId)
  if (!p || p.estado !== 'activa') return 'La publicación ya se cerró'
  const pendientes = db.acuerdosTrabajo.filter((a) => a.publicacionId === p.id && a.estado === 'propuesto')
  if (p.tipo === 'puntual') {
    const otro = pendientes[0]
    if (otro) return `Ya le preguntaste a ${nombreDeParte(db, { tipo: 'usuario', id: otro.trabajadorId }).nombre}: espera su respuesta antes de contratar a otra persona`
    return undefined
  }
  if (cuposLlenos(p, contratadosEn(db, p.id) + pendientes.length)) return 'Ya tienes propuestas para todos los cupos: espera sus respuestas'
  return undefined
}

/** CU-82 pasos 1 y 2: crea el acuerdo propuesto, lo pone en el chat y le pregunta al trabajador. */
export function contratarEnChat(db: DB, c: ChatTrabajo, t: number): AcuerdoTrabajo {
  const razon = razonNoContratar(db, c, t)
  if (razon) throw new ApiError('no_permitido', razon)
  const a: AcuerdoTrabajo = {
    id: nuevoId('acu'),
    contratante: { ...c.contratante },
    trabajadorId: c.trabajadorId,
    publicacionId: c.publicacionId,
    chatId: c.id,
    estado: 'propuesto',
    propuestoEn: t,
    calificaciones: {},
  }
  db.acuerdosTrabajo.push(a)
  const quien = nombreDeParte(db, c.contratante).nombre
  const trabajador = nombreDeParte(db, { tipo: 'usuario', id: c.trabajadorId }).nombre
  agregarMensaje(db, c, c.contratante.id, { tipo: 'acuerdo', acuerdoId: a.id, texto: `Contraté a ${trabajador}` }, t, false)
  notificar(db, a.trabajadorId, { tipo: 'trabajos', titulo: `¿${quien} te contrató?`, texto: `Confirma si acordaron el trabajo de ${oficioDe(db, a).toLowerCase()}.`, ir: { name: 'trabajos-chat', params: { id: c.id } } }, t)
  anotar(db, 'sistema', `${quien} tocó "Contraté a" ${trabajador} (CU-82)`)
  return a
}

function sistema(db: DB, a: AcuerdoTrabajo, texto: string, t: number) {
  db.mensajesTrabajo.push({ id: nuevoId('mt'), chatId: a.chatId, de: 'sistema', tipo: 'sistema', texto, en: t })
  const c = db.chatsTrabajo.find((x) => x.id === a.chatId)
  if (c) c.ultimoMensajeEn = t
}

/**
 * CU-82 paso 3 y 3a: el trabajador acepta (cuenta en su perfil, RN-60; la puntual se cierra y el
 * empleo, si llenó los cupos) o dice que no (la publicación sigue abierta). Devuelve a quién avisar.
 */
export function responderAcuerdo(db: DB, a: AcuerdoTrabajo, acepta: boolean, t: number): string[] {
  if (a.estado !== 'propuesto') throw new ApiError('no_permitido', 'Ya respondiste esta contratación')
  const avisar: string[] = []
  const trabajador = nombreDeParte(db, { tipo: 'usuario', id: a.trabajadorId }).nombre
  const contratanteId = a.contratante.tipo === 'usuario' ? a.contratante.id : undefined
  const oficio = oficioDe(db, a).toLowerCase()
  const ir = { name: 'trabajos-chat', params: { id: a.chatId } }
  if (!acepta) {
    a.estado = 'rechazado'
    a.cerradoEn = t
    sistema(db, a, `${trabajador} dijo que todavía no acordaron el trabajo.`, t)
    const sigue = a.publicacionId && db.publicaciones.find((p) => p.id === a.publicacionId)?.estado === 'activa'
    notificar(db, contratanteId, { tipo: 'trabajos', titulo: `${trabajador} no aceptó`, texto: sigue ? 'Tu publicación sigue abierta: puedes contratar a otra persona.' : 'Pueden seguir hablando en el chat.', ir }, t)
    anotar(db, 'sistema', `${trabajador} no aceptó la contratación (CU-82 3a)`)
  } else {
    a.estado = 'confirmado'
    a.confirmadoEn = t
    sistema(db, a, `${trabajador} aceptó: el trabajo quedó acordado. Cuando termine, cualquiera de los dos lo marca como terminado y se califican.`, t)
    notificar(db, contratanteId, { tipo: 'trabajos', titulo: `${trabajador} aceptó el trabajo`, texto: `Quedó acordado el trabajo de ${oficio}.`, ir }, t)
    anotar(db, 'sistema', `${trabajador} aceptó el trabajo de ${oficio} (RN-60)`)
    const p = a.publicacionId ? db.publicaciones.find((x) => x.id === a.publicacionId) : undefined
    if (p?.estado === 'activa') {
      if (p.tipo === 'puntual') avisar.push(...cerrarPublicacion(db, p, 'contratado', t))
      else if (cuposLlenos(p, contratadosEn(db, p.id))) avisar.push(...cerrarPublicacion(db, p, 'cupos_llenos', t))
    }
  }
  if (contratanteId) avisar.push(contratanteId)
  return avisar
}

/** CU-84 paso 1: el trabajo terminó (lo marca una de las partes o el sistema, decisión 22). */
export function terminarAcuerdo(db: DB, a: AcuerdoTrabajo, por: string | 'sistema', t: number): string[] {
  if (a.estado !== 'confirmado') throw new ApiError('no_permitido', a.estado === 'propuesto' ? 'El trabajador todavía no ha aceptado' : 'Este trabajo ya está terminado')
  a.estado = 'terminado'
  a.terminadoEn = t
  const hasta = fecha(venceCalificacion(t))
  const ir = { name: 'trabajos-chat', params: { id: a.chatId } }
  const partes = [a.contratante.tipo === 'usuario' ? a.contratante.id : undefined, a.trabajadorId].filter((x): x is string => Boolean(x))
  if (por === 'sistema') {
    sistema(db, a, `Nadie respondió si el trabajo terminó: lo marcamos terminado. Tienen hasta el ${hasta} para calificarse.`, t)
    for (const id of partes) notificar(db, id, { tipo: 'trabajos', titulo: 'Marcamos el trabajo como terminado', texto: `Califica a la otra persona antes del ${hasta}.`, ir }, t)
    return partes
  }
  const quien = por === a.trabajadorId ? nombreDeParte(db, { tipo: 'usuario', id: por }).nombre : nombreDeParte(db, a.contratante).nombre
  sistema(db, a, `${quien} marcó el trabajo como terminado. Tienen hasta el ${hasta} para calificarse.`, t)
  const otro = partes.find((id) => id !== por)
  notificar(db, otro, { tipo: 'trabajos', titulo: 'Trabajo terminado', texto: `${quien} lo marcó como terminado. Califícalo antes del ${hasta}.`, ir }, t)
  return otro ? [otro] : []
}

function cerrarSiAmbos(a: AcuerdoTrabajo, t: number) {
  if (!calificadoPorAmbos(a)) return
  a.estado = 'cerrado'
  a.cerradoEn = t
}

function validarCalificable(a: AcuerdoTrabajo, ya: unknown, t: number) {
  if (ya) throw new ApiError('no_permitido', 'Ya calificaste este trabajo')
  if (a.estado === 'rechazado') throw new ApiError('no_permitido', 'Este trabajo no quedó acordado')
  if (a.estado === 'propuesto' || a.estado === 'confirmado') throw new ApiError('no_permitido', 'Se califica cuando el trabajo esté terminado')
  if (!puedeCalificar(a, t)) throw new ApiError('no_permitido', `Pasaron los ${T.diasParaCalificar} días para calificar`)
}

/** CU-84 pasos 2 y 3 (RN-61): del contratante al trabajador. Pública. */
export function calificarAlTrabajador(db: DB, a: AcuerdoTrabajo, d: DatosCalificarTrabajador, t: number): void {
  validarCalificable(a, a.calificaciones.alTrabajador, t)
  if (!Number.isInteger(d.estrellas) || d.estrellas < ESTRELLAS.minimo || d.estrellas > ESTRELLAS.maximo) throw new ApiError('datos_invalidos', 'Elige de 1 a 5 estrellas')
  const etiquetas = [...new Set(d.etiquetas ?? [])]
  if (etiquetas.some((e) => !(T.etiquetasTrabajador as readonly string[]).includes(e))) throw new ApiError('datos_invalidos', 'Hay una etiqueta que no conocemos')
  const resena = d.resena?.trim() || undefined
  if (resena && resena.length > MAXIMO_RESENA) throw new ApiError('datos_invalidos', `La reseña puede tener hasta ${MAXIMO_RESENA} letras`)
  a.calificaciones.alTrabajador = { estrellas: d.estrellas, etiquetas, resena, en: t }
  cerrarSiAmbos(a, t)
  const quien = nombreDeParte(db, a.contratante).nombre
  notificar(db, a.trabajadorId, { tipo: 'trabajos', titulo: `${quien} te calificó`, texto: `${'★'.repeat(d.estrellas)}${resena ? ` «${resena.slice(0, 60)}»` : ''}`, ir: { name: 'trabajos-acuerdos' } }, t)
  anotar(db, 'sistema', `${quien} calificó a ${nombreDeParte(db, { tipo: 'usuario', id: a.trabajadorId }).nombre} con ${d.estrellas} estrellas (CU-84)`)
}

/** CU-84 paso 4 (RN-61, decisión 25): del trabajador al contratante. Solo la ven los trabajadores. */
export function calificarAlContratante(db: DB, a: AcuerdoTrabajo, d: DatosCalificarContratante, t: number): void {
  validarCalificable(a, a.calificaciones.alContratante, t)
  if (typeof d.pagoLoAcordado !== 'boolean' || typeof d.respetoElTrato !== 'boolean') throw new ApiError('datos_invalidos', 'Responde las dos preguntas')
  a.calificaciones.alContratante = { pagoLoAcordado: d.pagoLoAcordado, respetoElTrato: d.respetoElTrato, en: t }
  cerrarSiAmbos(a, t)
  anotar(db, 'sistema', `${nombreDeParte(db, { tipo: 'usuario', id: a.trabajadorId }).nombre} calificó a ${nombreDeParte(db, a.contratante).nombre} como contratante (RN-61)`)
}

// ---------- tick: "¿Ya terminó?" y plazo para calificar ----------

/**
 * Decisión 22 y RN-61: pregunta "¿Ya terminó?" a los 30 días, lo termina solo 7 días después y cierra
 * la calificación a los 15 días de terminado (el chat pasa al historial, RN-52). Devuelve a quién avisar.
 */
export function avanzarAcuerdos(db: DB, t: number): Set<string> {
  const avisar = new Set<string>()
  for (const a of db.acuerdosTrabajo) {
    if (debePreguntarTermino(a, t)) {
      a.preguntaTerminoEn = t
      const hasta = fecha(t + T.terminarSoloTrasDias * TIEMPO.DIA)
      sistema(db, a, `¿Ya terminó el trabajo? Si ya terminó, márquenlo como terminado para calificarse. Si nadie responde, lo marcamos terminado el ${hasta}.`, t)
      for (const id of [a.contratante.tipo === 'usuario' ? a.contratante.id : undefined, a.trabajadorId]) {
        notificar(db, id, { tipo: 'trabajos', titulo: '¿Ya terminó el trabajo?', texto: `El de ${oficioDe(db, a).toLowerCase()}. Márcalo como terminado para calificar.`, ir: { name: 'trabajos-chat', params: { id: a.chatId } } }, t)
        if (id) avisar.add(id)
      }
      continue
    }
    if (debeTerminarSolo(a, t)) {
      terminarAcuerdo(db, a, 'sistema', t).forEach((id) => avisar.add(id))
      anotar(db, 'sistema', `Trabajo marcado terminado por el sistema tras ${T.preguntarTerminoTrasDias + T.terminarSoloTrasDias} días (decisión 22)`)
      continue
    }
    if (a.estado === 'terminado' && a.terminadoEn !== undefined && t >= venceCalificacion(a.terminadoEn)) {
      a.estado = 'cerrado'
      a.cerradoEn = t
      anotar(db, 'sistema', `Se cerró la calificación de un trabajo de ${oficioDe(db, a).toLowerCase()} (${T.diasParaCalificar} días, RN-61)`)
      avisar.add(a.trabajadorId)
      if (a.contratante.tipo === 'usuario') avisar.add(a.contratante.id)
    }
  }
  return avisar
}

// ---------- API ----------

function acuerdoDeSesion(db: DB, id: string): { u: Usuario; a: AcuerdoTrabajo } {
  const u = usuarioDeSesion(db)
  const a = db.acuerdosTrabajo.find((x) => x.id === id)
  if (!a) throw new ApiError('no_encontrado', 'Este acuerdo ya no existe')
  if (a.trabajadorId !== u.id && !(a.contratante.tipo === 'usuario' && a.contratante.id === u.id)) throw new ApiError('no_permitido', 'Este acuerdo no es tuyo')
  return { u, a }
}

function soloTrabajador(u: Usuario, a: AcuerdoTrabajo) {
  if (a.trabajadorId !== u.id) throw new ApiError('no_permitido', 'Esto lo hace el trabajador')
}

function soloContratante(u: Usuario, a: AcuerdoTrabajo) {
  if (a.trabajadorId === u.id) throw new ApiError('no_permitido', 'Esto lo hace quien contrató')
}

/** Una escritura sobre un acuerdo de la sesión que avisa a la otra parte y devuelve la vista. */
async function sobreAcuerdo(id: string, fn: (db: DB, u: Usuario, a: AcuerdoTrabajo, t: number) => string[] | void): Promise<VistaAcuerdo> {
  await red()
  let avisar: string[] = []
  const r = escribir((db) => {
    const { u, a } = acuerdoDeSesion(db, id)
    if (estadoEfectivo(u).estadoCuenta === 'suspendida') throw new ApiError('no_permitido', 'Tu cuenta está suspendida')
    const t = ahora()
    avisar = fn(db, u, a, t) ?? []
    const otro = a.trabajadorId === u.id ? (a.contratante.tipo === 'usuario' ? a.contratante.id : undefined) : a.trabajadorId
    if (otro) avisar.push(otro)
    return vistaAcuerdo(db, a, u.id, t)
  })
  new Set(avisar).forEach(avisarUsuario)
  return copia(r)
}

/** Pendiente para quien mira: falta que alguien haga algo. */
function pendiente(v: VistaAcuerdo): boolean {
  return v.estado === 'propuesto' || v.estado === 'confirmado' || v.puedoCalificar || (v.estado === 'terminado' && !v.meCalificaron)
}

type MetodosAcuerdos = Pick<TrabajosApi, 'contratar' | 'responderContratacion' | 'marcarTerminado' | 'calificarTrabajador' | 'calificarUsuario' | 'responderResena' | 'misTrabajos'>

export const acuerdosTrabajosMock: MetodosAcuerdos = {
  async contratar(chatId) {
    await red()
    let trabajadorId = ''
    const r = escribir((db) => {
      const u = usuarioDeSesion(db)
      const c = db.chatsTrabajo.find((x) => x.id === chatId)
      if (!c) throw new ApiError('no_encontrado', 'Este chat ya no existe')
      if (c.contratante.tipo !== 'usuario' || c.contratante.id !== u.id) throw new ApiError('no_permitido', c.trabajadorId === u.id ? 'Quien contrata es quien toca "Contraté a"' : 'Este chat no es tuyo')
      if (estadoEfectivo(u).estadoCuenta === 'suspendida') throw new ApiError('no_permitido', 'Tu cuenta está suspendida')
      const t = ahora()
      const a = contratarEnChat(db, c, t)
      trabajadorId = a.trabajadorId
      return vistaAcuerdo(db, a, u.id, t)
    })
    avisarUsuario(trabajadorId)
    return copia(r)
  },

  responderContratacion(acuerdoId, acepta) {
    return sobreAcuerdo(acuerdoId, (db, u, a, t) => {
      soloTrabajador(u, a)
      return responderAcuerdo(db, a, acepta, t)
    })
  },

  marcarTerminado(acuerdoId) {
    return sobreAcuerdo(acuerdoId, (db, u, a, t) => terminarAcuerdo(db, a, u.id, t))
  },

  calificarTrabajador(acuerdoId, d) {
    return sobreAcuerdo(acuerdoId, (db, u, a, t) => {
      soloContratante(u, a)
      calificarAlTrabajador(db, a, d, t)
    })
  },

  calificarUsuario(acuerdoId, d) {
    return sobreAcuerdo(acuerdoId, (db, u, a, t) => {
      soloTrabajador(u, a)
      calificarAlContratante(db, a, d, t)
    })
  },

  responderResena(acuerdoId, texto) {
    return sobreAcuerdo(acuerdoId, (db, u, a, t) => {
      soloTrabajador(u, a)
      const c = a.calificaciones.alTrabajador
      if (!c) throw new ApiError('no_permitido', 'Todavía no te han calificado')
      if (c.respuesta) throw new ApiError('no_permitido', 'Ya respondiste esta reseña')
      const limpio = texto.trim()
      if (!limpio) throw new ApiError('datos_invalidos', 'Escribe tu respuesta')
      if (limpio.length > MAXIMO_RESPUESTA) throw new ApiError('datos_invalidos', `La respuesta puede tener hasta ${MAXIMO_RESPUESTA} letras`)
      c.respuesta = { texto: limpio, en: t }
      notificar(db, a.contratante.tipo === 'usuario' ? a.contratante.id : undefined, { tipo: 'trabajos', titulo: `${nombreCorto(u.nombre)} respondió tu reseña`, texto: limpio.slice(0, 80), ir: { name: 'trabajos-acuerdos' } }, t)
    })
  },

  async misTrabajos() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const t = ahora()
    const ultimo = (v: VistaAcuerdo) => Math.max(v.propuestoEn, v.confirmadoEn ?? 0, v.terminadoEn ?? 0)
    return copia(
      db.acuerdosTrabajo
        .filter((a) => a.trabajadorId === u.id || (a.contratante.tipo === 'usuario' && a.contratante.id === u.id))
        .map((a) => vistaAcuerdo(db, a, u.id, t))
        .sort((a, b) => Number(pendiente(b)) - Number(pendiente(a)) || ultimo(b) - ultimo(a)),
    )
  },
}
