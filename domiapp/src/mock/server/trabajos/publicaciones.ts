// V9, Trabajos, entrega 4: publicar (CU-78), recomendar a los trabajadores (CU-79), "Me interesa"
// (CU-80), ver interesados (CU-81) y renovar o cerrar (CU-83). RN-56, RN-57, RN-58, RN-59, RN-63, RN-65.
// La recomendación, el "Me interesa" y los vencimientos también los usan el simulador y los bots.
import type { DatosPublicacion, InteresadoVista, ResumenPublicacion, TrabajosApi, VistaPublicacion } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG } from '@/domain/config'
import { nombreCorto } from '@/domain/formato'
import { cuentaEnPerfil } from '@/domain/rules/acuerdos'
import {
  debeAvisarRenovar,
  elegirDestinatarios,
  explicarProblema,
  fechaPermitida,
  haVencido,
  momentoAvisoRenovar,
  razonNoPostular,
  recibidasHoy,
  renovada,
  revisarTexto,
  sumarRecibida,
  TEXTO_NO_POSTULAR,
  venceEn,
  vigenciaMs,
  type CandidatoRecomendacion,
} from '@/domain/rules/publicaciones'
import { municipiosCercanosDe, relacionConMunicipio } from '@/domain/rules/trabajadores'
import type { CuandoPublicacion, ParteTrabajos, Publicacion, Usuario } from '@/domain/types'
import { esCliente } from '@/domain/types'
import { leer, nuevoId, type DB } from '../../db'
import { ahora } from '../../clock'
import { notificar } from '../notificar'
import { anotar, avisarUsuario, copia, escribir, estadoEfectivo, red, usuarioDeSesion } from '../util'
import { visiblesEnOficio } from './busqueda'
import { agregarMensaje, crearChat } from './chat'
import { oficiosVisibles, perfilDe, vistaTrabajador } from './nucleo'
import { calificacionComoContratante } from './acuerdos'

const T = CONFIG.trabajos
const DESCRIPCION = { minimo: 10, maximo: 500 }
const MAXIMO_CUPOS = 20

const nombreOficio = (db: DB, id: string) => db.oficios.find((o) => o.id === id)?.nombre ?? 'Oficio'
const nombreMunicipio = (db: DB, id: string) => db.municipios.find((m) => m.id === id)?.nombre ?? id

export function publicacionObligatoria(db: DB, id: string): Publicacion {
  const p = db.publicaciones.find((x) => x.id === id)
  if (!p) throw new ApiError('no_encontrado', 'Esta publicación ya no existe')
  return p
}

/** Trabajadores ya contratados en la publicación (RN-60: acuerdos confirmados). */
export function contratadosEn(db: DB, publicacionId: string): number {
  return db.acuerdosTrabajo.filter((a) => a.publicacionId === publicacionId && cuentaEnPerfil(a)).length
}

const esAutor = (p: Publicacion, usuarioId: string) => p.autor.tipo === 'usuario' && p.autor.id === usuarioId

/** Nombre de quien publicó: un usuario o un negocio. */
export function autorDe(db: DB, autor: ParteTrabajos): ResumenPublicacion['autor'] {
  if (autor.tipo === 'negocio') return { nombre: db.negocios.find((n) => n.id === autor.id)?.nombre ?? 'Negocio', esNegocio: true }
  const u = db.usuarios.find((x) => x.id === autor.id)
  return { nombre: u ? nombreCorto(u.nombre) : 'Usuario', esNegocio: false, foto: u?.foto }
}

/** Decisión 12: es de uno de sus oficios visibles y de un municipio al que va (o vecino, si se amplió). */
export function esParaTrabajador(db: DB, u: Usuario, p: Publicacion): boolean {
  if (esAutor(p, u.id)) return false
  const perfil = perfilDe(db, u.id)
  if (!perfil || !oficiosVisibles(db, u, perfil).includes(p.oficioId)) return false
  return relacionConMunicipio(perfil, p.municipioId, p.ampliada) !== null
}

function resumenDe(db: DB, p: Publicacion, u: Usuario): ResumenPublicacion {
  return {
    id: p.id,
    tipo: p.tipo,
    oficio: { id: p.oficioId, nombre: nombreOficio(db, p.oficioId) },
    descripcion: p.descripcion,
    municipio: { id: p.municipioId, nombre: nombreMunicipio(db, p.municipioId) },
    sector: p.sector,
    cuando: p.cuando,
    presupuesto: p.presupuesto,
    empleo: p.empleo,
    foto: p.fotos[0],
    autor: autorDe(db, p.autor),
    estado: p.estado,
    creadaEn: p.creadaEn,
    venceEn: p.venceEn,
    interesados: p.interesados.length,
    propia: esAutor(p, u.id),
    meInteresa: p.interesados.some((i) => i.trabajadorId === u.id),
    paraMi: esParaTrabajador(db, u, p),
    // Decisión 25: la calificación como contratante solo la ven los trabajadores.
    calificacionAutor: !esAutor(p, u.id) && perfilDe(db, u.id) ? calificacionComoContratante(db, p.autor) : undefined,
    enRevision: esAutor(p, u.id) && p.oculta ? true : undefined,
  }
}

// ---------- CU-79: recomendación ----------

/** Trabajadores visibles del oficio que van al municipio de la publicación (o a uno vecino si se amplió). */
function candidatos(db: DB, p: Publicacion, t: number) {
  const autorId = p.autor.tipo === 'usuario' ? p.autor.id : undefined
  return visiblesEnOficio(db, p.oficioId, t, autorId).filter((c) => relacionConMunicipio(c, p.municipioId, p.ampliada) !== null)
}

/**
 * CU-79 pasos 2 y 3 (decisión 11): notifica a los que todavía no recibieron esta publicación,
 * respetando "silenciar", el límite de 5 al día y el tope de 15 por publicación.
 * `hayCandidatos` = false cuando nadie del oficio va a ese municipio (CU-79 1a).
 */
export function recomendar(db: DB, p: Publicacion, t: number): { notificados: string[]; hayCandidatos: boolean } {
  const todos = candidatos(db, p, t)
  const nuevos = todos
    .filter((c) => !p.notificadosA.includes(c.id))
    .map((c): CandidatoRecomendacion & { id: string } => ({
      ...c,
      silenciado: Boolean(perfilDe(db, c.id)?.silenciado),
      recibidasHoy: recibidasHoy(db.recomendacionesDia[c.id], t),
    }))
  const cupo = Math.max(0, T.maximoNotificadosPorPublicacion - p.notificadosA.length)
  const elegidos = elegirDestinatarios(nuevos, p.municipioId, t).slice(0, cupo)
  const oficio = nombreOficio(db, p.oficioId).toLowerCase()
  for (const c of elegidos) {
    notificar(
      db,
      c.id,
      {
        tipo: 'trabajos',
        titulo: p.tipo === 'empleo' ? `Empleo de ${oficio} en ${nombreMunicipio(db, p.municipioId)}` : `Buscan ${oficio} en ${p.sector}`,
        texto: p.descripcion.slice(0, 80),
        ir: { name: 'trabajos-publicacion', params: { id: p.id } },
      },
      t,
    )
    db.recomendacionesDia[c.id] = sumarRecibida(db.recomendacionesDia[c.id], t)
    p.notificadosA.push(c.id)
  }
  return { notificados: elegidos.map((c) => c.id), hayCandidatos: todos.length > 0 }
}

// ---------- CU-78: publicar ----------

function invalido(mensaje: string): never {
  throw new ApiError('datos_invalidos', mensaje)
}

function validarCuando(c: CuandoPublicacion, t: number): CuandoPublicacion {
  if (c?.tipo === 'hoy' || c?.tipo === 'semana') return { tipo: c.tipo }
  if (c?.tipo === 'fecha' && fechaPermitida(c.dia, t)) return { tipo: 'fecha', dia: c.dia }
  return invalido(`Elige para cuándo: hoy, esta semana o un día de los próximos ${T.vigenciaDias}`)
}

/** Valida y limpia lo que llega del formulario (CU-78 pasos 2 a 5). */
function validarDatos(db: DB, d: DatosPublicacion, t: number): Omit<Publicacion, 'id' | 'autor' | 'municipioId' | 'estado' | 'creadaEn' | 'venceEn' | 'renovaciones' | 'interesados' | 'notificadosA'> {
  if (d.tipo !== 'puntual' && d.tipo !== 'empleo') invalido('Elige si es un trabajo o un empleo')
  if (!db.oficios.some((o) => o.id === d.oficioId && o.activo)) invalido('Elige el oficio')
  const descripcion = d.descripcion?.trim() ?? ''
  if (descripcion.length < DESCRIPCION.minimo) invalido('Cuenta un poco más de lo que necesitas')
  if (descripcion.length > DESCRIPCION.maximo) invalido(`La descripción puede tener hasta ${DESCRIPCION.maximo} letras`)
  const sector = d.sector?.trim() ?? ''
  if (sector.length < 2 || sector.length > 60) invalido('Escribe el barrio o la vereda')
  const fotos = d.fotos ?? []
  if (fotos.length > T.maximoFotosPublicacion) invalido(`Puedes poner hasta ${T.maximoFotosPublicacion} fotos`)
  if (fotos.some((f) => typeof f !== 'string' || !f.startsWith('data:image/'))) invalido('Hay una foto que no es válida')
  const p = d.presupuesto
  if (p !== undefined && p !== 'a_convenir' && (!Number.isInteger(p) || p <= 0 || p > 100_000_000)) invalido('Revisa el presupuesto')
  let empleo: Publicacion['empleo']
  if (d.tipo === 'empleo') {
    const e = d.empleo
    if (!e || !Number.isInteger(e.cupos) || e.cupos < 1 || e.cupos > MAXIMO_CUPOS) invalido(`Los cupos van de 1 a ${MAXIMO_CUPOS}`)
    const horario = e.horario?.trim() ?? ''
    const pago = e.pago?.trim() ?? ''
    if (horario.length < 2 || horario.length > 80) invalido('Escribe el horario')
    if (pago.length < 2 || pago.length > 80) invalido('Escribe cuánto y cómo se paga')
    empleo = { cupos: e.cupos, horario, pago }
  }
  // CU-78 5a y RN-63: se revisa todo lo que escribió.
  const problema = revisarTexto([descripcion, sector, empleo?.horario, empleo?.pago].filter(Boolean).join(' . '))
  if (problema) throw new ApiError('texto_no_permitido', explicarProblema(problema))
  return { tipo: d.tipo, oficioId: d.oficioId, descripcion, sector, cuando: validarCuando(d.cuando, t), fotos: [...fotos], presupuesto: p, empleo }
}

/** CU-78 y CU-79: crea la publicación y la recomienda. La usan la API y el simulador (negocios). */
export function crearPublicacion(db: DB, autor: ParteTrabajos, municipioId: string, d: DatosPublicacion, t: number) {
  const datos = validarDatos(db, d, t)
  const p: Publicacion = {
    id: nuevoId('pub'),
    autor,
    municipioId,
    ...datos,
    estado: 'activa',
    creadaEn: t,
    venceEn: venceEn(datos.cuando, t),
    renovaciones: 0,
    interesados: [],
    notificadosA: [],
  }
  db.publicaciones.push(p)
  const r = recomendar(db, p, t)
  anotar(db, 'sistema', `Publicación de ${nombreOficio(db, p.oficioId)} en ${nombreMunicipio(db, municipioId)} (${autorDe(db, autor).nombre}): se notificó a ${r.notificados.length} trabajador(es)`)
  return { p, notificados: r.notificados, sinTrabajadores: !r.hayCandidatos }
}

// ---------- CU-80: "Me interesa" ----------

/** CU-80: valida, abre el chat con el mensaje y avisa a quien publicó. La usan la API y los bots. */
export function postular(db: DB, u: Usuario, p: Publicacion, mensaje: string, t: number): { chatId: string } {
  const perfil = perfilDe(db, u.id)
  if (!perfil) throw new ApiError('no_permitido', 'Para postularte necesitas un perfil de trabajador')
  if (estadoEfectivo(u, t).estadoCuenta === 'suspendida') throw new ApiError('no_permitido', 'Tu cuenta está suspendida')
  const razon = razonNoPostular(p, { id: u.id, oficiosVisibles: oficiosVisibles(db, u, perfil) }, contratadosEn(db, p.id))
  if (razon) throw new ApiError('no_permitido', TEXTO_NO_POSTULAR[razon])
  const texto = mensaje.trim()
  if (!texto) invalido('Escribe un mensaje corto para quien publicó')
  if (texto.length > T.maximoMensajeInteres) invalido(`El mensaje puede tener hasta ${T.maximoMensajeInteres} letras`)
  const c = crearChat(db, p.autor, u.id, t, p.id)
  // Sale un solo aviso: "le interesa tu publicación" (no además el del mensaje).
  agregarMensaje(db, c, u.id, { tipo: 'texto', texto }, t, false)
  p.interesados.push({ trabajadorId: u.id, mensaje: texto, en: t, chatId: c.id })
  const oficio = nombreOficio(db, p.oficioId).toLowerCase()
  if (p.autor.tipo === 'usuario') {
    notificar(db, p.autor.id, { tipo: 'trabajos', titulo: `A ${nombreCorto(u.nombre)} le interesa tu publicación`, texto: texto.slice(0, 80), ir: { name: 'trabajos-publicacion', params: { id: p.id } } }, t)
  }
  anotar(db, 'sistema', `${nombreCorto(u.nombre)} dijo "Me interesa" en la publicación de ${oficio} (${autorDe(db, p.autor).nombre})`)
  return { chatId: c.id }
}

// ---------- CU-83: cerrar, vencer, avisar para renovar ----------

/**
 * CU-83 y CU-82: cierra la publicación y les avisa a los interesados que no quedaron contratados.
 * Devuelve a quiénes se les avisó.
 */
export function cerrarPublicacion(db: DB, p: Publicacion, motivo: 'ya_consegui' | 'contratado' | 'cupos_llenos', t: number): string[] {
  p.estado = 'cerrada'
  p.motivoCierre = motivo
  const contratados = new Set(db.acuerdosTrabajo.filter((a) => a.publicacionId === p.id && cuentaEnPerfil(a)).map((a) => a.trabajadorId))
  const oficio = nombreOficio(db, p.oficioId).toLowerCase()
  const avisar = p.interesados.map((i) => i.trabajadorId).filter((id) => !contratados.has(id))
  const titulo = motivo === 'cupos_llenos' ? 'Se llenaron los cupos' : 'Ya consiguieron a alguien'
  for (const id of avisar) {
    notificar(db, id, { tipo: 'trabajos', titulo, texto: `La publicación de ${oficio} en ${p.sector} se cerró. Gracias por tu interés.`, ir: { name: 'trabajos-publicacion', params: { id: p.id } } }, t)
  }
  return avisar
}

/** CU-83 1a y RN-59: vence las publicaciones y pregunta si quieren renovar. Devuelve a quién avisar. */
export function avanzarPublicaciones(db: DB, t: number): Set<string> {
  const avisar = new Set<string>()
  for (const p of db.publicaciones) {
    if (p.estado !== 'activa') continue
    const autorId = p.autor.tipo === 'usuario' ? p.autor.id : undefined
    const oficio = nombreOficio(db, p.oficioId).toLowerCase()
    if (haVencido(p, t)) {
      p.estado = 'vencida'
      p.motivoCierre = 'vencida'
      notificar(db, autorId, { tipo: 'trabajos', titulo: 'Tu publicación venció', texto: `La de ${oficio} ya no se muestra. Si todavía lo necesitas, renuévala.`, ir: { name: 'trabajos-publicacion', params: { id: p.id } } }, t)
      for (const i of p.interesados) {
        notificar(db, i.trabajadorId, { tipo: 'trabajos', titulo: 'Una publicación venció', texto: `La de ${oficio} en ${p.sector} se cerró sin acuerdo.`, ir: { name: 'trabajos-publicacion', params: { id: p.id } } }, t)
        avisar.add(i.trabajadorId)
      }
      anotar(db, 'sistema', `Venció la publicación de ${oficio} (${autorDe(db, p.autor).nombre})`)
      if (autorId) avisar.add(autorId)
      else avisar.add('_')
      continue
    }
    if (debeAvisarRenovar(p, t)) {
      p.avisoRenovarEnviado = true
      const falta = p.cuando.tipo === 'hoy' ? 'en 2 horas' : 'mañana'
      notificar(db, autorId, { tipo: 'trabajos', titulo: '¿Todavía lo necesitas?', texto: `Tu publicación de ${oficio} vence ${falta}. Renuévala si aún no consigues a nadie.`, ir: { name: 'trabajos-publicacion', params: { id: p.id } } }, t)
      avisar.add(autorId ?? '_')
    }
  }
  return avisar
}

// ---------- Vistas ----------

/** CU-79 1a: no hay ningún trabajador del oficio para ese municipio. */
function sinTrabajadores(db: DB, p: Publicacion, t: number): boolean {
  return candidatos(db, p, t).length === 0
}

function puedeRenovar(p: Publicacion, t: number): boolean {
  return (p.estado === 'activa' && t >= momentoAvisoRenovar(p)) || p.estado === 'vencida'
}

function vistaDe(db: DB, p: Publicacion, u: Usuario, t: number): VistaPublicacion {
  const vista: VistaPublicacion = { ...resumenDe(db, p, u), fotos: p.fotos, motivoCierre: p.motivoCierre, renovaciones: p.renovaciones }
  if (vista.propia) {
    vista.listaInteresados = p.interesados.flatMap((i): InteresadoVista[] => {
      const w = db.usuarios.find((x) => x.id === i.trabajadorId)
      const perfil = perfilDe(db, i.trabajadorId)
      const acuerdo = db.acuerdosTrabajo.filter((a) => a.chatId === i.chatId).sort((a, b) => b.propuestoEn - a.propuestoEn)[0]
      return w && perfil ? [{ trabajador: vistaTrabajador(db, w, perfil, t), mensaje: i.mensaje, en: i.en, chatId: i.chatId, acuerdo: acuerdo?.estado }] : []
    })
    if (p.tipo === 'empleo') vista.contratados = contratadosEn(db, p.id)
    vista.notificados = p.notificadosA.length
    vista.sinTrabajadores = p.estado === 'activa' && sinTrabajadores(db, p, t)
    vista.puedeAmpliar = p.estado === 'activa' && !p.ampliada && municipiosCercanosDe(p.municipioId).length > 0
    vista.puedeRenovar = puedeRenovar(p, t)
    return vista
  }
  const perfil = perfilDe(db, u.id)
  if (perfil) {
    const razon = razonNoPostular(p, { id: u.id, oficiosVisibles: oficiosVisibles(db, u, perfil) }, contratadosEn(db, p.id))
    vista.puedePostularse = razon === null
    vista.noPuedePostularse = razon ? TEXTO_NO_POSTULAR[razon] : undefined
    vista.miChatId = p.interesados.find((i) => i.trabajadorId === u.id)?.chatId
  }
  return vista
}

/** RN-65: lo que se muestra en Ofertas (nunca lo oculto por reportes). */
const visible = (p: Publicacion) => p.estado === 'activa' && !p.oculta
const recientes = (a: ResumenPublicacion, b: ResumenPublicacion) => b.creadaEn - a.creadaEn

// ---------- API ----------

type MetodosPublicaciones = Pick<
  TrabajosApi,
  'publicar' | 'ofertas' | 'publicacion' | 'misPublicaciones' | 'ofertasParaMi' | 'meInteresa' | 'cerrar' | 'renovar' | 'ampliarACercanos' | 'silenciarRecomendaciones'
>

function propiaDeSesion(db: DB, id: string) {
  const u = usuarioDeSesion(db)
  const p = publicacionObligatoria(db, id)
  if (!esAutor(p, u.id)) throw new ApiError('no_permitido', 'Esta publicación no es tuya')
  return { u, p }
}

export const publicacionesTrabajosMock: MetodosPublicaciones = {
  async publicar(d) {
    await red()
    let notificados: string[] = []
    const r = escribir((db) => {
      const u = usuarioDeSesion(db)
      // Decisión 5: el domiciliario solo actúa como trabajador.
      if (!esCliente(u)) throw new ApiError('no_permitido', 'Desde la app de prestadores no se publican trabajos')
      if (estadoEfectivo(u).estadoCuenta === 'suspendida') throw new ApiError('no_permitido', 'Tu cuenta está suspendida')
      const hecho = crearPublicacion(db, { tipo: 'usuario', id: u.id }, u.municipioId, d, ahora())
      notificados = hecho.notificados
      return { id: hecho.p.id, notificados: hecho.notificados.length, sinTrabajadores: hecho.sinTrabajadores }
    })
    notificados.forEach(avisarUsuario)
    return r
  },

  async ofertas(filtro) {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    return copia(
      db.publicaciones
        .filter((p) => visible(p) && !esAutor(p, u.id))
        .map((p) => resumenDe(db, p, u))
        .filter((r) => (filtro?.paraMi ? r.paraMi : r.paraMi || r.municipio.id === u.municipioId))
        .sort(recientes),
    )
  },

  async publicacion(id) {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const p = publicacionObligatoria(db, id)
    if (p.oculta && !esAutor(p, u.id)) throw new ApiError('no_encontrado', 'Esta publicación está en revisión')
    return copia(vistaDe(db, p, u, ahora()))
  },

  async misPublicaciones() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const orden = (r: ResumenPublicacion) => (r.estado === 'activa' ? 0 : 1)
    return copia(
      db.publicaciones
        .filter((p) => esAutor(p, u.id))
        .map((p) => resumenDe(db, p, u))
        .sort((a, b) => orden(a) - orden(b) || recientes(a, b)),
    )
  },

  async ofertasParaMi() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const perfil = perfilDe(db, u.id)
    if (!perfil) throw new ApiError('no_encontrado', 'Todavía no tienes perfil de trabajador')
    const t = ahora()
    return copia({
      publicaciones: db.publicaciones
        .filter((p) => visible(p) && esParaTrabajador(db, u, p))
        .map((p) => resumenDe(db, p, u))
        .sort(recientes),
      silenciado: Boolean(perfil.silenciado),
      recibidasHoy: recibidasHoy(db.recomendacionesDia[u.id], t),
      maximoDia: T.recomendacionesPorDia,
    })
  },

  async meInteresa(publicacionId, mensaje) {
    await red()
    let autorId: string | undefined
    const r = escribir((db) => {
      const u = usuarioDeSesion(db)
      const p = publicacionObligatoria(db, publicacionId)
      if (p.oculta) throw new ApiError('no_permitido', TEXTO_NO_POSTULAR.cerrada)
      autorId = p.autor.tipo === 'usuario' ? p.autor.id : undefined
      return postular(db, u, p, mensaje, ahora())
    })
    if (autorId) avisarUsuario(autorId)
    return r
  },

  async cerrar(publicacionId) {
    await red()
    let avisar: string[] = []
    escribir((db) => {
      const { p } = propiaDeSesion(db, publicacionId)
      if (p.estado !== 'activa') throw new ApiError('no_permitido', 'Esta publicación ya está cerrada')
      avisar = cerrarPublicacion(db, p, 'ya_consegui', ahora())
      anotar(db, 'sistema', `Publicación de ${nombreOficio(db, p.oficioId).toLowerCase()} cerrada: "Ya conseguí" (CU-83)`)
    })
    avisar.forEach(avisarUsuario)
  },

  async renovar(publicacionId) {
    await red()
    escribir((db) => {
      const { p } = propiaDeSesion(db, publicacionId)
      const t = ahora()
      if (!puedeRenovar(p, t)) {
        throw new ApiError('no_permitido', p.estado === 'activa' ? 'Todavía no hace falta renovarla: te avisamos un día antes de que venza' : 'Esta publicación ya se cerró')
      }
      // Una vencida vuelve con una vigencia completa desde ahora; una activa suma otra a la que tenía.
      p.venceEn = p.estado === 'vencida' ? t + vigenciaMs(p.cuando) : renovada(p)
      p.estado = 'activa'
      p.motivoCierre = undefined
      p.avisoRenovarEnviado = false
      p.renovaciones += 1
      anotar(db, 'sistema', `Publicación de ${nombreOficio(db, p.oficioId)} renovada (CU-83)`)
    })
  },

  async ampliarACercanos(publicacionId) {
    await red()
    let notificados: string[] = []
    const r = escribir((db) => {
      const { p } = propiaDeSesion(db, publicacionId)
      if (p.estado !== 'activa') throw new ApiError('no_permitido', 'Esta publicación ya está cerrada')
      if (p.ampliada) throw new ApiError('no_permitido', 'Ya la ampliaste a los municipios cercanos')
      if (p.oculta) throw new ApiError('no_permitido', 'Tu publicación está en revisión')
      p.ampliada = true
      notificados = recomendar(db, p, ahora()).notificados
      anotar(db, 'sistema', `Publicación de ${nombreOficio(db, p.oficioId)} ampliada a municipios cercanos: ${notificados.length} trabajador(es) más`)
      return { notificados: notificados.length }
    })
    notificados.forEach(avisarUsuario)
    return r
  },

  async silenciarRecomendaciones(silenciar) {
    await red()
    escribir((db) => {
      const u = usuarioDeSesion(db)
      const perfil = perfilDe(db, u.id)
      if (!perfil) throw new ApiError('no_encontrado', 'Todavía no tienes perfil de trabajador')
      perfil.silenciado = silenciar
    })
  },
}
