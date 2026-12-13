// V10, La Plaza, Fase 3: denuncias (CU-103), ocultamiento automático (CU-113), resolver denuncias
// (CU-106: restablecer o retirar), sanciones (CU-111) y palabras prohibidas. Las funciones con `db`
// corren dentro de `escribir` y también las usa el simulador (`plazaAdmin`), que actúa como el
// moderador o el administrador elegido.
import type { DenunciasAgrupadasPlaza, PlazaApi, SancionPlazaVista, TipoObjetivoModeracion } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { recortar, totalVisibles, transicionarComentario } from '@/domain/rules/plaza/comentarios'
import { abiertasDe, agruparAbiertas, cerrarDenuncias, debeOcultarse, errorDenuncia, yaDenuncio } from '@/domain/rules/plaza/denuncias'
import { transicionar } from '@/domain/rules/plaza/estados'
import { limpiarLista } from '@/domain/rules/plaza/filtro'
import { crearSancion, errorLevantar, errorSancion, perfilTrasRetiro } from '@/domain/rules/plaza/sanciones'
import { fechaHora } from '@/domain/formato'
import type { ComentarioPlaza, MotivoDenunciaPlaza, PublicacionPlaza, SancionPlaza, TipoSancionPlaza } from '@/domain/types'
import { leer, nuevoId, type DB } from '../../db'
import { ahora } from '../../clock'
import { notificar } from '../notificar'
import { anotar, copia, escribir, red, usuarioDeSesion } from '../util'
import { moderadorObligatorio } from './moderacion'
import { autorUsuario, autorVista, esAutor, exigirSinSancion, perfilLectura, perfilOCrear, publicacionObligatoria, registrarAccion, vista } from './nucleo'

export const SISTEMA = 'sistema'

const resumen = (p: PublicacionPlaza) => recortar(p.titulo ?? p.texto)
const irA = (p: PublicacionPlaza) => ({ name: 'plaza-publicacion', params: { id: p.id } })

function comentarioObligatorio(db: DB, id: string): ComentarioPlaza {
  const c = db.plazaComentarios.find((x) => x.id === id)
  if (!c) throw new ApiError('no_encontrado', 'Ese comentario ya no existe')
  return c
}

function tipoValido(tipo: string): asserts tipo is TipoObjetivoModeracion {
  if (tipo !== 'publicacion' && tipo !== 'comentario') throw new ApiError('datos_invalidos', 'Solo se moderan publicaciones y comentarios')
}

/** Contador de denuncias abiertas del elemento (se ve en PlazaSim). */
function actualizarTotal(db: DB, tipo: TipoObjetivoModeracion, id: string): void {
  const total = abiertasDe(db.plazaDenuncias, tipo, id).length
  if (tipo === 'publicacion') publicacionObligatoria(db, id).totalDenuncias = total
  else comentarioObligatorio(db, id).totalDenuncias = total
}

function recontarComentarios(db: DB, publicacionId: string): void {
  const p = db.plazaPublicaciones.find((x) => x.id === publicacionId)
  if (p) p.totalComentarios = totalVisibles(db.plazaComentarios, publicacionId)
}

// ---------- CU-103 y CU-113 ----------

/** Denuncia de un usuario. Devuelve si el elemento quedó oculto. */
export function denunciarComo(
  db: DB,
  usuarioId: string,
  d: { tipoObjetivo: TipoObjetivoModeracion; objetivoId: string; motivo: MotivoDenunciaPlaza; detalle?: string },
  t: number,
): { oculto: boolean } {
  tipoValido(d.tipoObjetivo)
  exigirSinSancion(db, autorUsuario(usuarioId), 'denunciar', t)
  const error = errorDenuncia(d)
  if (error) throw new ApiError('datos_invalidos', error)

  let publicacionId: string
  if (d.tipoObjetivo === 'publicacion') {
    const p = db.plazaPublicaciones.find((x) => x.id === d.objetivoId)
    if (!p || p.estado !== 'publicada') throw new ApiError('no_encontrado', 'Esta publicación ya no está disponible')
    if (esAutor(p, usuarioId)) throw new ApiError('no_permitido', 'No puedes denunciar tu propia publicación')
    publicacionId = p.id
  } else {
    const c = db.plazaComentarios.find((x) => x.id === d.objetivoId)
    const p = c && db.plazaPublicaciones.find((x) => x.id === c.publicacionId)
    if (!c || c.estado !== 'visible' || !p || p.estado !== 'publicada') throw new ApiError('no_encontrado', 'Ese comentario ya no está disponible')
    if (c.autor.tipo === 'usuario' && c.autor.id === usuarioId) throw new ApiError('no_permitido', 'No puedes denunciar tu propio comentario')
    publicacionId = p.id
  }
  // RN-78: una por persona y elemento.
  if (yaDenuncio(db.plazaDenuncias, d.tipoObjetivo, d.objetivoId, usuarioId)) throw new ApiError('no_permitido', 'Ya lo denunciaste. Un moderador lo revisará')

  db.plazaDenuncias.push({
    id: nuevoId('pld'),
    tipoObjetivo: d.tipoObjetivo,
    objetivoId: d.objetivoId,
    publicacionId,
    denuncianteId: usuarioId,
    motivo: d.motivo,
    detalle: d.detalle?.trim() || undefined,
    estado: 'abierta',
    creadaEn: t,
  })
  actualizarTotal(db, d.tipoObjetivo, d.objetivoId)
  const abiertas = abiertasDe(db.plazaDenuncias, d.tipoObjetivo, d.objetivoId)
  // RN-77: con 3 personas distintas se oculta hasta que un moderador lo revise.
  if (!debeOcultarse(abiertas)) return { oculto: false }
  ocultarContenido(db, d.tipoObjetivo, d.objetivoId, `La denunciaron ${abiertas.length} vecinos; un moderador la está revisando`, SISTEMA, t)
  return { oculto: true }
}

// ---------- CU-106 ----------

/** Ocultar con motivo: el sistema (por denuncias) o un moderador. */
export function ocultarContenido(db: DB, tipo: TipoObjetivoModeracion, id: string, motivo: string, quien: string, t: number): void {
  tipoValido(tipo)
  const actor = quien === SISTEMA ? 'sistema' : 'moderador'
  if (actor === 'moderador') moderadorObligatorio(db, quien)
  if (tipo === 'publicacion') {
    const p = publicacionObligatoria(db, id)
    Object.assign(p, transicionar(p, 'ocultar', actor, t, { motivo }))
    if (p.autor.tipo === 'usuario')
      notificar(db, p.autor.id, { tipo: 'plaza', titulo: 'Ocultamos tu publicación mientras la revisamos', texto: resumen(p), ir: irA(p) }, t)
  } else {
    const c = comentarioObligatorio(db, id)
    if (!motivo.trim()) throw new ApiError('datos_invalidos', 'Escribe el motivo')
    Object.assign(c, transicionarComentario(c, 'ocultar', actor, t, motivo))
    recontarComentarios(db, c.publicacionId)
    if (c.autor.tipo === 'usuario')
      notificar(db, c.autor.id, { tipo: 'plaza', titulo: 'Ocultamos tu comentario mientras lo revisamos', texto: recortar(c.texto), ir: { name: 'plaza-publicacion', params: { id: c.publicacionId } } }, t)
  }
  registrarAccion(db, { moderadorId: quien, accion: 'ocultar', tipoObjetivo: tipo, objetivoId: id, motivo: motivo.trim() }, t)
}

/** Restablecer: vuelve a mostrarlo si estaba oculto y descarta las denuncias abiertas (el conteo vuelve a cero). */
export function restablecerContenido(db: DB, tipo: TipoObjetivoModeracion, id: string, moderadorId: string, t: number): void {
  tipoValido(tipo)
  const { u } = moderadorObligatorio(db, moderadorId)
  if (tipo === 'publicacion') {
    const p = publicacionObligatoria(db, id)
    if (p.estado === 'oculta') {
      Object.assign(p, transicionar(p, 'restablecer', 'moderador', t))
      delete p.motivoEstado
      if (p.autor.tipo === 'usuario') notificar(db, p.autor.id, { tipo: 'plaza', titulo: 'Tu publicación volvió a La Plaza', texto: resumen(p), ir: irA(p) }, t)
    } else if (p.estado !== 'publicada') throw new ApiError('transicion_invalida', 'Esa publicación ya no se puede restablecer')
  } else {
    const c = comentarioObligatorio(db, id)
    if (c.estado === 'oculto') {
      Object.assign(c, transicionarComentario(c, 'restablecer', 'moderador', t))
      recontarComentarios(db, c.publicacionId)
    } else if (c.estado !== 'visible') throw new ApiError('transicion_invalida', 'Ese comentario ya no se puede restablecer')
  }
  db.plazaDenuncias = cerrarDenuncias(db.plazaDenuncias, tipo, id, 'descartada', moderadorId, t)
  actualizarTotal(db, tipo, id)
  registrarAccion(db, { moderadorId, accion: 'restablecer', tipoObjetivo: tipo, objetivoId: id }, t)
  anotar(db, 'admin', `La Plaza: ${u.nombre} restableció ${tipo === 'publicacion' ? 'una publicación' : 'un comentario'}`)
}

/** Retirar con motivo: pasa a eliminado, acepta las denuncias y, si es una publicación, el autor vuelve a Nuevo (RN-70). */
export function retirarContenido(db: DB, tipo: TipoObjetivoModeracion, id: string, motivo: string, moderadorId: string, t: number): void {
  tipoValido(tipo)
  const { u } = moderadorObligatorio(db, moderadorId)
  if (tipo === 'publicacion') {
    const p = publicacionObligatoria(db, id)
    Object.assign(p, transicionar(p, 'retirar', 'moderador', t, { motivo }))
    const perfil = perfilOCrear(db, p.autor)
    const eraConfiable = perfil.nivel === 'confiable'
    Object.assign(perfil, perfilTrasRetiro())
    if (p.autor.tipo === 'usuario') {
      notificar(db, p.autor.id, { tipo: 'plaza', titulo: 'Retiramos tu publicación de La Plaza', texto: `Motivo: ${p.motivoEstado}`, ir: { name: 'plaza-mias' } }, t)
      if (eraConfiable)
        notificar(db, p.autor.id, { tipo: 'plaza', titulo: 'Tus publicaciones volverán a revisión', texto: 'Por romper las reglas, un moderador revisará tus próximas publicaciones.', ir: { name: 'plaza-reglas' } }, t)
    }
  } else {
    const c = comentarioObligatorio(db, id)
    if (!motivo.trim()) throw new ApiError('datos_invalidos', 'Escribe el motivo del retiro')
    Object.assign(c, transicionarComentario(c, 'retirar', 'moderador', t, motivo))
    recontarComentarios(db, c.publicacionId)
    if (c.autor.tipo === 'usuario')
      notificar(db, c.autor.id, { tipo: 'plaza', titulo: 'Retiramos tu comentario de La Plaza', texto: `Motivo: ${motivo.trim()}`, ir: { name: 'plaza-reglas' } }, t)
  }
  db.plazaDenuncias = cerrarDenuncias(db.plazaDenuncias, tipo, id, 'aceptada', moderadorId, t)
  actualizarTotal(db, tipo, id)
  registrarAccion(db, { moderadorId, accion: 'retirar', tipoObjetivo: tipo, objetivoId: id, motivo: motivo.trim() }, t)
  anotar(db, 'admin', `La Plaza: ${u.nombre} retiró ${tipo === 'publicacion' ? 'una publicación' : 'un comentario'} (${motivo.trim()})`)
}

// ---------- CU-111 ----------

export const vistaSancion = (s: SancionPlaza): SancionPlazaVista => ({ id: s.id, tipo: s.tipo, motivo: s.motivo, desde: s.desde, hasta: s.hasta })

export function sancionarUsuario(
  db: DB,
  usuarioId: string,
  tipo: TipoSancionPlaza,
  motivo: string,
  moderadorId: string,
  t: number,
  publicacionId?: string,
): SancionPlaza {
  const { u: moderador, perfil } = moderadorObligatorio(db, moderadorId)
  const error = errorSancion(perfil.rol, tipo, motivo)
  const sinPermiso = perfil.rol === 'usuario' || (tipo === 'permanente' && perfil.rol !== 'admin')
  if (error) throw new ApiError(sinPermiso ? 'no_permitido' : 'datos_invalidos', error)
  const u = db.usuarios.find((x) => x.id === usuarioId)
  if (!u) throw new ApiError('no_encontrado', 'Esa cuenta no existe')
  if (usuarioId === moderadorId) throw new ApiError('no_permitido', 'No puedes sancionarte a ti mismo')
  if (perfilLectura(db, autorUsuario(usuarioId)).rol === 'admin') throw new ApiError('no_permitido', 'A un administrador no se le sanciona en La Plaza')
  const s = crearSancion({ id: nuevoId('pls'), usuarioId, tipo, motivo, aplicadaPor: moderadorId, publicacionId }, t)
  db.plazaSanciones.push(s)
  registrarAccion(db, { moderadorId, accion: 'sancionar', tipoObjetivo: 'usuario', objetivoId: usuarioId, motivo: s.motivo }, t)
  const hasta = s.hasta === null ? 'de forma permanente' : `hasta el ${fechaHora(s.hasta)}`
  notificar(
    db,
    usuarioId,
    { tipo: 'plaza', titulo: `No puedes publicar ni comentar en La Plaza ${hasta}`, texto: `Motivo: ${s.motivo}. Tu cuenta de DomiApp sigue activa.`, ir: { name: 'plaza-reglas' } },
    t,
  )
  anotar(db, 'admin', `La Plaza: ${moderador.nombre} sancionó a ${u.nombre} (${tipo})`)
  return s
}

export function levantarSancionDe(db: DB, sancionId: string, moderadorId: string, t: number): void {
  const { u: moderador, perfil } = moderadorObligatorio(db, moderadorId)
  const s = db.plazaSanciones.find((x) => x.id === sancionId)
  const error = errorLevantar(perfil.rol, s, t)
  if (error || !s) throw new ApiError(s ? 'no_permitido' : 'no_encontrado', error ?? 'Esa sanción no existe')
  s.levantadaEn = t
  s.levantadaPor = moderadorId
  registrarAccion(db, { moderadorId, accion: 'levantar_sancion', tipoObjetivo: 'usuario', objetivoId: s.usuarioId }, t)
  notificar(db, s.usuarioId, { tipo: 'plaza', titulo: 'Ya puedes volver a publicar en La Plaza', texto: 'Recuerda las reglas: La Plaza es de todos los vecinos.', ir: { name: 'plaza-reglas' } }, t)
  anotar(db, 'admin', `La Plaza: ${moderador.nombre} levantó una sanción`)
}

// ---------- Palabras prohibidas (administrador) ----------

export function guardarPalabras(db: DB, lista: readonly string[], moderadorId: string, t: number): string[] {
  const { perfil } = moderadorObligatorio(db, moderadorId)
  if (perfil.rol !== 'admin') throw new ApiError('no_permitido', 'Solo un administrador cambia la lista de palabras prohibidas')
  db.plazaPalabras = limpiarLista(lista)
  registrarAccion(db, { moderadorId, accion: 'palabras', tipoObjetivo: 'palabras', objetivoId: 'lista', motivo: `${db.plazaPalabras.length} palabras` }, t)
  return db.plazaPalabras
}

// ---------- Vistas de moderación ----------

export function denunciasAgrupadas(db: DB, t: number, municipioId?: string): DenunciasAgrupadasPlaza[] {
  const mirada = { moderador: true, sancionado: false }
  const fuera: DenunciasAgrupadasPlaza[] = []
  for (const g of agruparAbiertas(db.plazaDenuncias)) {
    const p = db.plazaPublicaciones.find((x) => x.id === g.publicacionId)
    if (!p || (municipioId && p.municipioId !== municipioId)) continue
    const c = g.tipoObjetivo === 'comentario' ? db.plazaComentarios.find((x) => x.id === g.objetivoId) : undefined
    const autor = c ? c.autor : p.autor
    fuera.push({
      tipoObjetivo: g.tipoObjetivo,
      objetivoId: g.objetivoId,
      publicacion: vista(db, p, mirada, t),
      comentario: c ? { id: c.id, texto: c.texto, autor: autorVista(db, c.autor), estado: c.estado } : undefined,
      autorUsuarioId: autor.tipo === 'usuario' ? autor.id : undefined,
      oculto: c ? c.estado === 'oculto' : p.estado === 'oculta',
      total: g.total,
      motivos: g.motivos,
      detalles: g.detalles,
      primera: g.primera,
      ultima: g.ultima,
    })
  }
  return fuera
}

export function bitacoraDe(db: DB, municipioId?: string) {
  if (!municipioId) return db.plazaAcciones
  const delMunicipio = (a: DB['plazaAcciones'][number]) => {
    if (a.tipoObjetivo === 'publicacion') return db.plazaPublicaciones.find((p) => p.id === a.objetivoId)?.municipioId === municipioId
    if (a.tipoObjetivo === 'comentario') {
      const c = db.plazaComentarios.find((x) => x.id === a.objetivoId)
      return db.plazaPublicaciones.find((p) => p.id === c?.publicacionId)?.municipioId === municipioId
    }
    return true
  }
  return db.plazaAcciones.filter(delMunicipio)
}

// ---------- API ----------

type MetodosDenuncias =
  | 'denunciar'
  | 'denunciasAbiertas'
  | 'ocultar'
  | 'restablecer'
  | 'retirar'
  | 'sancionar'
  | 'levantarSancion'
  | 'bitacora'
  | 'palabrasProhibidas'
  | 'guardarPalabrasProhibidas'

export const plazaDenunciasMock: Pick<PlazaApi, MetodosDenuncias> = {
  async denunciar(d) {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      return denunciarComo(db, u.id, d, ahora())
    })
  },

  async denunciasAbiertas(f) {
    await red('lectura')
    const db = leer()
    moderadorObligatorio(db, usuarioDeSesion(db).id)
    return copia(denunciasAgrupadas(db, ahora(), f?.municipioId))
  },

  async ocultar(tipo, id, motivo) {
    await red()
    escribir((db) => ocultarContenido(db, tipo, id, motivo, usuarioDeSesion(db).id, ahora()))
  },

  async restablecer(tipo, id) {
    await red()
    escribir((db) => restablecerContenido(db, tipo, id, usuarioDeSesion(db).id, ahora()))
  },

  async retirar(tipo, id, motivo) {
    await red()
    escribir((db) => retirarContenido(db, tipo, id, motivo, usuarioDeSesion(db).id, ahora()))
  },

  async sancionar(usuarioId, tipo, motivo, publicacionId) {
    await red()
    return escribir((db) => copia(vistaSancion(sancionarUsuario(db, usuarioId, tipo, motivo, usuarioDeSesion(db).id, ahora(), publicacionId))))
  },

  async levantarSancion(sancionId) {
    await red()
    escribir((db) => levantarSancionDe(db, sancionId, usuarioDeSesion(db).id, ahora()))
  },

  async bitacora(f) {
    await red('lectura')
    const db = leer()
    moderadorObligatorio(db, usuarioDeSesion(db).id)
    return copia(bitacoraDe(db, f?.municipioId))
  },

  async palabrasProhibidas() {
    await red('lectura')
    const db = leer()
    const { perfil } = moderadorObligatorio(db, usuarioDeSesion(db).id)
    if (perfil.rol !== 'admin') throw new ApiError('no_permitido', 'Solo un administrador ve la lista de palabras prohibidas')
    return copia(db.plazaPalabras)
  },

  async guardarPalabrasProhibidas(lista) {
    await red()
    return escribir((db) => copia(guardarPalabras(db, lista, usuarioDeSesion(db).id, ahora())))
  },
}

/** Para mostrar quién hizo una acción de la bitácora. */
export function nombreModerador(db: DB, id: string): string {
  if (id === SISTEMA) return 'Sistema'
  return db.usuarios.find((u) => u.id === id)?.nombre ?? id
}
