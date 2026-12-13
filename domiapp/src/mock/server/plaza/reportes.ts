// V10, La Plaza, Fase 4: reportes de los domiciliarios (CU-104) y su paso a noticia (CU-107). El premio
// se descuenta del rodamiento del día en que se publica (RN-86, decisión del usuario: rodamiento, no retardo).
import type { AlertaPlaza, NoticiaDesdeReporte, NuevoReportePlaza, PlazaApi, PublicacionPlazaVista, ReportePlazaVista } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG } from '@/domain/config'
import { dinero } from '@/domain/formato'
import { puedeMarcarUrgente } from '@/domain/rules/plaza/alertas'
import { creditoReporte, errorReporte, errorRevisarReporte, puedeReportar, reportesDelDia, reportesRestantes } from '@/domain/rules/plaza/reportes'
import type { AutorPlaza, ReportePlaza } from '@/domain/types'
import { esPrestador } from '@/domain/types'
import { leer, nuevoId, type DB } from '../../db'
import { ahora } from '../../clock'
import { notificar } from '../notificar'
import { anotar, copia, escribir, red, usuarioDeSesion } from '../util'
import { moderadorObligatorio } from './moderacion'
import { autorUsuario, exigirSinSancion, exigirTextoPermitido, miradaDe, nombreMunicipio, perfilLectura, registrarAccion, vista } from './nucleo'
import { crearPublicacion, mediosDe } from './publicaciones'
import { alertaSiSalio, emitirAlerta } from './noticias'

const P = CONFIG.plaza

export function reporteVista(db: DB, r: ReportePlaza, paraModerador: boolean): ReportePlazaVista {
  const d = db.usuarios.find((u) => u.id === r.domiciliarioId)
  return {
    id: r.id,
    texto: r.texto,
    fotos: [...r.fotos].sort((a, b) => a.orden - b.orden),
    punto: r.punto,
    municipio: { id: r.municipioId, nombre: nombreMunicipio(db, r.municipioId) },
    mostrarNombre: r.mostrarNombre,
    estado: r.estado,
    publicacionId: r.publicacionId,
    motivoDescarte: r.motivoDescarte,
    premio: r.premioAplicado ? P.premioReportePesos : undefined,
    creadoEn: r.creadoEn,
    revisadoEn: r.revisadoEn,
    domiciliario: paraModerador ? { id: r.domiciliarioId, nombre: d?.nombre ?? r.domiciliarioId } : undefined,
  }
}

function reporteObligatorio(db: DB, id: string): ReportePlaza {
  const r = db.plazaReportes.find((x) => x.id === id)
  if (!r) throw new ApiError('no_encontrado', 'Ese reporte no existe')
  return r
}

/** CU-104 (dentro de `escribir`). La ubicación es la del domiciliario en ese momento. */
export function enviarReporteComo(db: DB, usuarioId: string, r: NuevoReportePlaza, t: number): ReportePlaza {
  const u = db.usuarios.find((x) => x.id === usuarioId)
  if (!u || !esPrestador(u) || !puedeReportar(u.rol)) throw new ApiError('no_permitido', 'Los reportes los envían los domiciliarios')
  exigirSinSancion(db, autorUsuario(usuarioId), 'enviar reportes', t)
  if (reportesDelDia(db.plazaReportes, usuarioId, t) >= P.maxReportesDiaDomiciliario)
    throw new ApiError('limite_reportes', `Ya enviaste ${P.maxReportesDiaDomiciliario} reportes hoy. Mañana puedes enviar más`)
  const error = errorReporte({ texto: r.texto ?? '', fotos: r.fotos?.length ?? 0 })
  if (error) throw new ApiError('datos_invalidos', error)
  const texto = r.texto.trim()
  exigirTextoPermitido(db, texto)
  const id = nuevoId('plr')
  const reporte: ReportePlaza = {
    id,
    domiciliarioId: u.id,
    municipioId: u.municipioId,
    texto,
    fotos: mediosDe(r.fotos, id),
    punto: { ...u.ubicacion },
    mostrarNombre: Boolean(r.mostrarNombre),
    estado: 'nuevo',
    premioAplicado: false,
    creadoEn: t,
  }
  db.plazaReportes.push(reporte)
  anotar(db, 'sistema', `La Plaza: ${u.nombre} envió un reporte`)
  return reporte
}

export function reportesNuevosDe(db: DB, municipioId?: string): ReportePlaza[] {
  return db.plazaReportes
    .filter((r) => r.estado === 'nuevo' && (!municipioId || r.municipioId === municipioId))
    .sort((a, b) => a.creadoEn - b.creadoEn || (a.id < b.id ? -1 : 1))
}

/**
 * Quién firma la noticia: el administrador que la convierte o, si es un moderador, la cuenta del equipo
 * de DomiApp (la primera con rol administrador). El crédito va aparte.
 */
function firmaDeNoticia(db: DB, actorId: string): AutorPlaza {
  if (perfilLectura(db, autorUsuario(actorId)).rol === 'admin') return autorUsuario(actorId)
  const admin = db.plazaPerfiles.find((p) => p.autor.tipo === 'usuario' && p.rol === 'admin')
  return admin ? admin.autor : autorUsuario(actorId)
}

/** CU-107 (dentro de `escribir`): publica la noticia con crédito y aplica el premio. */
export function convertirReporteEn(db: DB, reporteId: string, noticia: NoticiaDesdeReporte, actorId: string, t: number) {
  const { perfil: actor } = moderadorObligatorio(db, actorId)
  const r = reporteObligatorio(db, reporteId)
  const error = errorRevisarReporte(r)
  if (error) throw new ApiError('transicion_invalida', error)
  if (noticia.urgente && !puedeMarcarUrgente(actor)) throw new ApiError('no_permitido', 'Solo el administrador marca urgente una noticia desde un reporte')
  const domiciliario = db.usuarios.find((u) => u.id === r.domiciliarioId)
  const medios = noticia.medios ?? r.fotos.map((m) => ({ tipo: m.tipo, ref: m.ref, refMiniatura: m.refMiniatura, ancho: m.ancho, alto: m.alto }))
  const p = crearPublicacion(
    db,
    firmaDeNoticia(db, actorId),
    r.municipioId,
    { seccion: 'noticia', categoria: noticia.categoria, texto: noticia.texto, medios, urgente: noticia.urgente },
    t,
    { comoModerador: true, creditoReportero: creditoReporte(r.mostrarNombre, domiciliario?.nombre ?? ''), reporteOrigenId: r.id },
  )
  Object.assign(r, { estado: 'publicado', publicacionId: p.id, premioAplicado: true, revisadoPor: actorId, revisadoEn: t })
  registrarAccion(db, { moderadorId: actorId, accion: 'convertir_reporte', tipoObjetivo: 'reporte', objetivoId: r.id }, t)
  notificar(
    db,
    r.domiciliarioId,
    {
      tipo: 'plaza',
      titulo: 'Tu reporte salió en La Plaza',
      texto: `Gracias por avisar. Te descontamos ${dinero(P.premioReportePesos)} del rodamiento de hoy.`,
      ir: { name: 'plaza-publicacion', params: { id: p.id } },
    },
    t,
  )
  anotar(db, 'admin', `La Plaza: el reporte de ${domiciliario?.nombre ?? r.domiciliarioId} salió como noticia`)
  return p
}

/** CU-107: se descarta sin penalidad; el domiciliario recibe un aviso. */
export function descartarReporteDe(db: DB, reporteId: string, motivo: string | undefined, actorId: string, t: number): void {
  moderadorObligatorio(db, actorId)
  const r = reporteObligatorio(db, reporteId)
  const error = errorRevisarReporte(r)
  if (error) throw new ApiError('transicion_invalida', error)
  Object.assign(r, { estado: 'descartado', motivoDescarte: motivo?.trim() || undefined, revisadoPor: actorId, revisadoEn: t })
  registrarAccion(db, { moderadorId: actorId, accion: 'descartar_reporte', tipoObjetivo: 'reporte', objetivoId: r.id, motivo: r.motivoDescarte }, t)
  notificar(
    db,
    r.domiciliarioId,
    {
      tipo: 'plaza',
      titulo: 'No publicamos tu reporte',
      texto: `${r.motivoDescarte ? `${r.motivoDescarte}. ` : ''}Gracias por avisar: no te afecta en nada.`,
      ir: { name: 'plaza-reporte' },
    },
    t,
  )
}

/** Convierte y devuelve la vista y la alerta (para emitirla después de escribir). */
export function convertirYAlertar(db: DB, reporteId: string, noticia: NoticiaDesdeReporte, actorId: string, t: number): { publicada: PublicacionPlazaVista; alerta: AlertaPlaza | null } {
  const p = convertirReporteEn(db, reporteId, noticia, actorId, t)
  return { publicada: copia(vista(db, p, miradaDe(db, actorId), t)), alerta: alertaSiSalio(db, p, t) }
}

export const plazaReportesMock: Pick<PlazaApi, 'enviarReporte' | 'misReportes' | 'reportesNuevos' | 'convertirReporte' | 'descartarReporte'> = {
  async enviarReporte(r) {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      return copia(reporteVista(db, enviarReporteComo(db, u.id, r, ahora()), false))
    })
  },

  async misReportes() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const enviadosHoy = reportesDelDia(db.plazaReportes, u.id, ahora())
    return copia({
      reportes: db.plazaReportes
        .filter((r) => r.domiciliarioId === u.id)
        .sort((a, b) => b.creadoEn - a.creadoEn)
        .map((r) => reporteVista(db, r, false)),
      enviadosHoy,
      restantesHoy: reportesRestantes(enviadosHoy),
    })
  },

  async reportesNuevos(f) {
    await red('lectura')
    const db = leer()
    moderadorObligatorio(db, usuarioDeSesion(db).id)
    return copia(reportesNuevosDe(db, f?.municipioId).map((r) => reporteVista(db, r, true)))
  },

  async convertirReporte(reporteId, noticia) {
    await red()
    const { publicada, alerta } = escribir((db) => convertirYAlertar(db, reporteId, noticia, usuarioDeSesion(db).id, ahora()))
    emitirAlerta(alerta)
    return publicada
  },

  async descartarReporte(reporteId, motivo) {
    await red()
    escribir((db) => descartarReporteDe(db, reporteId, motivo, usuarioDeSesion(db).id, ahora()))
  },
}
