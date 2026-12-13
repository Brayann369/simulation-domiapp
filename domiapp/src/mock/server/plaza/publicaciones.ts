// V10, La Plaza, Fase 1: feed (CU-89), detalle (CU-90), publicar (CU-92 a CU-94), editar y eliminar
// (CU-95), mis publicaciones y mi perfil. RN-67, RN-68, RN-69, RN-71, RN-79, RN-80, RN-87.
import type { CambiosPublicacionPlaza, MiPerfilPlaza, NuevaPublicacionPlaza, NuevoMedioPlaza, PlazaApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG } from '@/domain/config'
import { transicionar, venceMercado } from '@/domain/rules/plaza/estados'
import { paginaFeed } from '@/domain/rules/plaza/feed'
import { estadoInicial, esModerador, publicaSinRevision, puedePublicarEn, seccionesPermitidas } from '@/domain/rules/plaza/niveles'
import { sancionActiva } from '@/domain/rules/plaza/sanciones'
import { puedeMarcarUrgente } from '@/domain/rules/plaza/alertas'
import { puedeReportar } from '@/domain/rules/plaza/reportes'
import { registrarVisita } from '@/domain/rules/plaza/metricas'
import { claveDia } from '@/domain/rules/rodamiento'
import { errorLimiteActivas, errorPromocion, esPromocion } from '@/domain/rules/plaza/mercado'
import { alertaSiSalio, aplicarUrgente, emitirAlerta } from './noticias'
import { errorPublicacion, SECCIONES_PLAZA, type DatosAValidar } from '@/domain/rules/plaza/validacion'
import type { MedioPlaza, PerfilPlaza, PublicacionPlaza, SeccionPlaza } from '@/domain/types'
import { leer, nuevoId, type DB } from '../../db'
import { ahora } from '../../clock'
import { anotar, copia, escribir, red, usuarioDeSesion } from '../util'
import {
  autorUsuario,
  esAutor,
  exigirSinSancion,
  exigirTextoPermitido,
  miradaDe,
  perfilLectura,
  perfilOCrear,
  publicacionObligatoria,
  publicacionVisible,
  vista,
} from './nucleo'

const NOMBRE_SECCION: Record<SeccionPlaza, string> = { noticia: 'Noticias', comunidad: 'Comunidad', mercado: 'Mercado' }

/** Referencias de fotos (o videos) ya guardadas; el servidor les pone id y orden. */
export function mediosDe(lista: readonly NuevoMedioPlaza[] | undefined, prefijo: string): MedioPlaza[] {
  return (lista ?? []).map((m, i): MedioPlaza => {
    if (!m || typeof m.ref !== 'string' || !m.ref || (m.tipo !== 'imagen' && m.tipo !== 'video'))
      throw new ApiError('datos_invalidos', 'Una de las fotos no se guardó bien. Vuelve a agregarla')
    return {
      id: `${prefijo}-m${i + 1}`,
      tipo: m.tipo,
      ref: m.ref,
      refMiniatura: m.refMiniatura || m.ref,
      ancho: Math.round(m.ancho) || 0,
      alto: Math.round(m.alto) || 0,
      duracionSeg: m.duracionSeg,
      orden: i + 1,
    }
  })
}

/** Deja solo lo que corresponde a la sección (título y precio son del Mercado). */
function datosLimpios(seccion: SeccionPlaza, d: Omit<NuevaPublicacionPlaza, 'seccion' | 'municipioId'>, medios: MedioPlaza[]): DatosAValidar {
  const mercado = seccion === 'mercado'
  return {
    seccion,
    categoria: d.categoria,
    titulo: mercado ? d.titulo?.trim() : undefined,
    texto: (d.texto ?? '').trim(),
    precio: mercado ? (d.precio === null ? null : d.precio === undefined ? undefined : Number(d.precio)) : undefined,
    medios,
  }
}

/** Lanza el error del contrato si los datos no cumplen las reglas. */
function validar(d: DatosAValidar, perfil: PerfilPlaza, comoModerador = false): void {
  if (SECCIONES_PLAZA.includes(d.seccion) && !comoModerador && !puedePublicarEn(d.seccion, perfil))
    throw new ApiError('no_permitido', 'En Noticias solo publican entidades oficiales, reporteros verificados y el equipo de DomiApp')
  const error = errorPublicacion(d, perfil)
  if (error) throw new ApiError('datos_invalidos', error)
}

/** Datos que solo pone el servidor (Fase 4: noticia desde un reporte, CU-107). */
export interface ExtraPublicacion {
  /** Un moderador publica en Noticias a partir de un reporte. */
  comoModerador?: boolean
  creditoReportero?: string
  reporteOrigenId?: string
}

/**
 * Crea la publicación con el estado que corresponde al perfil (RN-69). La usan la API y el simulador.
 * Si viene urgente y sale publicada, la fija y, con cupo, envía la alerta (CU-109): el llamador emite el
 * evento con `alertaSiSalio` después de escribir.
 */
export function crearPublicacion(db: DB, autor: PublicacionPlaza['autor'], municipioId: string, d: NuevaPublicacionPlaza, t: number, extra: ExtraPublicacion = {}): PublicacionPlaza {
  if (!db.municipios.some((m) => m.id === municipioId)) throw new ApiError('datos_invalidos', 'Elige un municipio válido')
  const perfil = perfilOCrear(db, autor)
  // CU-91: las reglas se aceptan una vez, antes de la primera publicación.
  if (autor.tipo === 'usuario' && !perfil.aceptoReglasEn)
    throw new ApiError('reglas_no_aceptadas', 'Antes de tu primera publicación, lee y acepta las reglas de La Plaza')
  exigirSinSancion(db, autor, 'publicar', t)
  const id = nuevoId('pl')
  const medios = mediosDe(d.medios, id)
  const datos = datosLimpios(d.seccion, d, medios)
  validar(datos, perfil, extra.comoModerador)
  if (d.urgente && (datos.seccion !== 'noticia' || !puedeMarcarUrgente(perfil)))
    throw new ApiError('no_permitido', 'Solo las entidades oficiales y el equipo de DomiApp marcan una noticia como urgente')
  exigirTextoPermitido(db, datos.titulo, datos.texto)
  // Fase 5: RN-72 (activas en el Mercado) y RN-74 (una promoción al día).
  if (datos.seccion === 'mercado') {
    const e = errorLimiteActivas(db.plazaPublicaciones, autor, perfil)
    if (e) throw new ApiError('limite_activas', e)
  }
  if (esPromocion(datos)) {
    const e = errorPromocion(db.plazaPublicaciones, autor, t)
    if (e) throw new ApiError('limite_promociones', e)
  }
  const estado = estadoInicial(perfil)
  const p: PublicacionPlaza = {
    id,
    autor,
    municipioId,
    seccion: datos.seccion,
    categoria: datos.categoria,
    titulo: datos.titulo,
    texto: datos.texto,
    precio: datos.precio,
    estado,
    urgente: false,
    medios,
    totalComentarios: 0,
    totalMeGusta: 0,
    totalDenuncias: 0,
    creadaEn: t,
    creditoReportero: extra.creditoReportero,
    reporteOrigenId: extra.reporteOrigenId,
  }
  if (estado === 'publicada') {
    p.publicadaEn = t
    if (p.seccion === 'mercado') p.venceEn = venceMercado(t)
  }
  db.plazaPublicaciones.push(p)
  if (d.urgente && estado === 'publicada') aplicarUrgente(db, p, autor.tipo === 'usuario' ? autor.id : 'sistema', t)
  return p
}

/** `miPerfil` y `aceptarReglas`. */
function miPerfilDe(db: DB, usuarioId: string, t: number): MiPerfilPlaza {
  const perfil = perfilLectura(db, autorUsuario(usuarioId))
  const s = sancionActiva(db.plazaSanciones, usuarioId, t)
  return {
    ...perfil,
    secciones: seccionesPermitidas(perfil),
    sinRevision: publicaSinRevision(perfil),
    aprobadasParaConfiable: CONFIG.plaza.aprobadasParaConfiable,
    sancion: s ? { id: s.id, tipo: s.tipo, motivo: s.motivo, desde: s.desde, hasta: s.hasta } : undefined,
    puedeMarcarUrgente: puedeMarcarUrgente(perfil),
    puedeReportar: puedeReportar(db.usuarios.find((u) => u.id === usuarioId)?.rol ?? 'cliente'),
  }
}

const yaEntroHoy = (db: DB, municipioId: string, usuarioId: string, t: number) => {
  const dia = claveDia(t)
  return db.plazaActividad.some((a) => a.municipioId === municipioId && a.dia === dia && a.visitantes.includes(usuarioId))
}

function nombreAutor(db: DB, p: PublicacionPlaza): string {
  return p.autor.tipo === 'negocio'
    ? (db.negocios.find((n) => n.id === p.autor.id)?.nombre ?? 'Negocio')
    : (db.usuarios.find((u) => u.id === p.autor.id)?.nombre ?? p.autor.id)
}

export const plazaPublicacionesMock: Pick<PlazaApi, 'feed' | 'detalle' | 'miPerfil' | 'misPublicaciones' | 'publicar' | 'editar' | 'eliminar' | 'aceptarReglas'> = {
  async feed(f) {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    if (!SECCIONES_PLAZA.includes(f.seccion)) throw new ApiError('datos_invalidos', 'Esa sección no existe')
    if (!db.municipios.some((m) => m.id === f.municipioId)) throw new ApiError('datos_invalidos', 'Elige un municipio válido')
    const t = ahora()
    // Fase 6 (métricas): la primera vez del día que la persona abre el feed de ese municipio.
    if (!f.cursor && !yaEntroHoy(db, f.municipioId, u.id, t)) escribir((d) => registrarVisita(d.plazaActividad, f.municipioId, u.id, t))
    const pagina = paginaFeed(db.plazaPublicaciones, f, t, f.cursor)
    const mirada = miradaDe(db, u.id)
    return copia({ items: pagina.items.map((p) => vista(db, p, mirada, t)), siguiente: pagina.siguiente })
  },

  async detalle(publicacionId) {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const mirada = miradaDe(db, u.id)
    // Lo que no está publicado solo lo ven su autor y los moderadores.
    return copia(vista(db, publicacionVisible(db, publicacionId, mirada), mirada, ahora()))
  },

  async miPerfil() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    return copia(miPerfilDe(db, u.id, ahora()))
  },

  async aceptarReglas() {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      const t = ahora()
      const perfil = perfilOCrear(db, autorUsuario(u.id))
      perfil.aceptoReglasEn ??= t
      return copia(miPerfilDe(db, u.id, t))
    })
  },

  async misPublicaciones() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const t = ahora()
    const mirada = miradaDe(db, u.id)
    return copia(
      db.plazaPublicaciones
        .filter((p) => esAutor(p, u.id))
        .sort((a, b) => b.creadaEn - a.creadaEn || (a.id < b.id ? 1 : -1))
        .map((p) => vista(db, p, mirada, t)),
    )
  },

  async publicar(d) {
    await red()
    const { publicada, alerta } = escribir((db) => {
      const u = usuarioDeSesion(db)
      const autor = autorUsuario(u.id)
      const perfil = perfilOCrear(db, autor)
      const municipioId = d.municipioId && perfil.rol === 'admin' ? d.municipioId : u.municipioId
      const t = ahora()
      const p = crearPublicacion(db, autor, municipioId, d, t)
      anotar(db, 'sistema', `La Plaza: ${u.nombre} publicó en ${NOMBRE_SECCION[p.seccion]}${p.estado === 'pendiente' ? ' (en revisión)' : ''}${p.urgente ? ' (urgente)' : ''}`)
      return { publicada: copia(vista(db, p, miradaDe(db, u.id), t)), alerta: alertaSiSalio(db, p, t) }
    })
    emitirAlerta(alerta)
    return publicada
  },

  async editar(publicacionId, cambios: CambiosPublicacionPlaza) {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      const p = publicacionObligatoria(db, publicacionId)
      if (!esAutor(p, u.id)) throw new ApiError('no_permitido', 'Solo quien la publicó puede editarla')
      exigirSinSancion(db, p.autor, 'publicar', ahora())
      const perfil = perfilOCrear(db, autorUsuario(u.id))
      const medios = cambios.medios ? mediosDe(cambios.medios, `${p.id}-e${Date.now().toString(36)}`) : p.medios
      const datos = datosLimpios(
        p.seccion,
        {
          categoria: cambios.categoria ?? p.categoria,
          titulo: cambios.titulo ?? p.titulo,
          texto: cambios.texto ?? p.texto,
          precio: 'precio' in cambios ? cambios.precio : p.precio,
          medios: [],
        },
        medios,
      )
      validar(datos, perfil)
      exigirTextoPermitido(db, datos.titulo, datos.texto)
      const t = ahora()
      // RN-71: un nuevo que edita una publicada la devuelve a revisión.
      const siguiente = transicionar(p, 'editar', 'autor', t, { sinRevision: publicaSinRevision(perfil) })
      Object.assign(p, siguiente, { categoria: datos.categoria, titulo: datos.titulo, texto: datos.texto, precio: datos.precio, medios })
      anotar(db, 'sistema', `La Plaza: ${nombreAutor(db, p)} editó una publicación${p.estado === 'pendiente' ? ' (vuelve a revisión)' : ''}`)
      return copia(vista(db, p, miradaDe(db, u.id), t))
    })
  },

  async eliminar(publicacionId) {
    await red()
    escribir((db) => {
      const u = usuarioDeSesion(db)
      const p = publicacionObligatoria(db, publicacionId)
      if (!esAutor(p, u.id) && !esModerador(perfilLectura(db, autorUsuario(u.id))))
        throw new ApiError('no_permitido', 'Solo quien la publicó puede eliminarla')
      if (!esAutor(p, u.id)) throw new ApiError('no_permitido', 'Para quitar una publicación ajena, usa Retirar desde la moderación')
      // RN-87: solo cambia el estado; el contenido se conserva para atender reclamos.
      Object.assign(p, transicionar(p, 'eliminar', 'autor', ahora()))
      anotar(db, 'sistema', `La Plaza: ${u.nombre} eliminó una publicación`)
    })
  },
}
