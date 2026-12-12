// V9, Trabajos, entrega 3: buscar trabajadores (CU-75), ver su perfil (CU-76) y "Avísame" (CU-85).
// RN-49 (sinónimos), RN-50 (verificados), RN-53 (municipio y cercanos), RN-54 y RN-55 (orden), RN-66.
import type { AlertaTrabajoVista, BusquedaTrabajadores, ResultadoBusquedaTrabajadores, TrabajosApi, VistaTrabajador } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG, TIEMPO } from '@/domain/config'
import { esBusquedaDeNegocio, oficiosParecidos, reconocerOficio } from '@/domain/rules/oficios'
import { disponibleHoy, relacionConMunicipio, separarPorCercania, type TrabajadorParaOrden } from '@/domain/rules/trabajadores'
import type { AlertaTrabajo, Oficio, Usuario } from '@/domain/types'
import { leer, nuevoId, type DB } from '../../db'
import { ahora } from '../../clock'
import { notificar } from '../notificar'
import { anotar, avisarUsuario, copia, escribir, red, usuarioDeSesion } from '../util'
import { chatAbiertoCon } from './chat'
import { oficiosVisibles, perfilDe, vistaTrabajador } from './nucleo'

const T = CONFIG.trabajos

type Candidato = TrabajadorParaOrden & { vista: VistaTrabajador }

const nombreMunicipio = (db: DB, id: string) => db.municipios.find((m) => m.id === id)?.nombre ?? id

/** Trabajadores visibles en el oficio (RN-50, RN-63, RN-64), con lo que el orden necesita. */
export function visiblesEnOficio(db: DB, oficioId: string, t: number, excepto?: string): Candidato[] {
  return db.perfilesTrabajador.flatMap((p) => {
    if (p.usuarioId === excepto) return []
    const u = db.usuarios.find((x) => x.id === p.usuarioId)
    if (!u || !oficiosVisibles(db, u, p).includes(oficioId)) return []
    const vista = vistaTrabajador(db, u, p, t)
    return [{ id: u.id, municipioBaseId: p.municipioBaseId, municipios: p.municipios, disponibleHasta: p.disponibleHasta, estrellas: vista.estrellas, totalResenas: vista.totalResenas, trabajosConfirmados: vista.trabajosConfirmados, respuestaMin: vista.respuestaMin, vista }]
  })
}

/** El oficio de la búsqueda: el que tocó en la lista o el que reconoce lo que escribió. */
function oficioDe(db: DB, b: BusquedaTrabajadores): Oficio | null {
  if (b.oficioId) return db.oficios.find((o) => o.id === b.oficioId && o.activo) ?? null
  return b.texto ? reconocerOficio(b.texto, db.oficios) : null
}

export function buscarTrabajadores(db: DB, u: Usuario, b: BusquedaTrabajadores, t: number): ResultadoBusquedaTrabajadores {
  const municipioId = u.municipioId
  const oficio = oficioDe(db, b)
  const texto = b.texto?.trim() ?? ''
  const esNegocio = !oficio && esBusquedaDeNegocio(texto)
  const base: ResultadoBusquedaTrabajadores = {
    oficio: oficio && { id: oficio.id, nombre: oficio.nombre },
    // CU-75 2a. A quien busca un negocio no se le sugieren oficios (decisión 14).
    parecidos: oficio || esNegocio ? [] : oficiosParecidos(texto, db.oficios).map((o) => ({ id: o.id, nombre: o.nombre })),
    esNegocio,
    municipio: { id: municipioId, nombre: nombreMunicipio(db, municipioId) },
    propios: [],
    cercanos: [],
    ocultosPorFiltros: 0,
    enVecinos: 0,
  }
  if (!oficio) return base

  const todos = visiblesEnOficio(db, oficio.id, t, u.id)
  const queVan = todos.filter((c) => relacionConMunicipio(c, municipioId, b.ampliado) !== null)
  const pasan = queVan.filter(
    (c) =>
      (!b.disponiblesHoy || disponibleHoy(c.disponibleHasta, t)) &&
      (!b.verificados || c.vista.insignias.includes('verificado')) &&
      (b.cercanos !== false || c.municipioBaseId === municipioId),
  )
  // Con `ampliado`, los vecinos que no marcaron el municipio también cuentan como cercanos.
  const ampliados = pasan.map((c) => (b.ampliado && relacionConMunicipio(c, municipioId) === null ? { ...c, municipios: [...c.municipios, municipioId] } : c))
  const { propios, cercanos } = separarPorCercania(ampliados, municipioId, t)
  return {
    ...base,
    propios: propios.map((c) => c.vista),
    cercanos: cercanos.map((c) => c.vista),
    ocultosPorFiltros: queVan.length - pasan.length,
    enVecinos: b.ampliado ? 0 : todos.filter((c) => relacionConMunicipio(c, municipioId) === null && relacionConMunicipio(c, municipioId, true) !== null).length,
    alerta: alertasActivas(db, u.id, t)
      .filter((a) => a.oficioId === oficio.id && a.municipioId === municipioId)
      .map((a) => vistaAlerta(db, a))[0],
  }
}

// ---------- CU-85 "Avísame" ----------

function alertasActivas(db: DB, usuarioId: string, t: number): AlertaTrabajo[] {
  return db.alertasTrabajo.filter((a) => a.usuarioId === usuarioId && !a.cerradaEn && a.venceEn > t)
}

function vistaAlerta(db: DB, a: AlertaTrabajo): AlertaTrabajoVista {
  return { id: a.id, oficioId: a.oficioId, oficio: db.oficios.find((o) => o.id === a.oficioId)?.nombre ?? 'Oficio', municipio: nombreMunicipio(db, a.municipioId), venceEn: a.venceEn }
}

/** Decisión 13: alguien visible del oficio vive en el municipio, va a él o vive en uno vecino. */
function hayParaAlerta(db: DB, a: Pick<AlertaTrabajo, 'oficioId' | 'municipioId' | 'usuarioId'>, t: number): string | undefined {
  return visiblesEnOficio(db, a.oficioId, t, a.usuarioId).find((c) => relacionConMunicipio(c, a.municipioId, true) !== null)?.id
}

/**
 * CU-85: avisa a quien tiene una alerta cuando aparece alguien para ese oficio (se registra, agrega
 * el municipio, lo verifican o aprueba su registro asistido) y cierra las vencidas. La llama el
 * Temporizador; devuelve los usuarios a avisar.
 */
export function revisarAlertas(db: DB, t: number): Set<string> {
  const avisar = new Set<string>()
  for (const a of db.alertasTrabajo) {
    if (a.cerradaEn) continue
    if (a.venceEn <= t) {
      a.cerradaEn = t
      a.motivoCierre = 'vencida'
      avisar.add(a.usuarioId)
      continue
    }
    const trabajadorId = hayParaAlerta(db, a, t)
    if (!trabajadorId) continue
    a.cerradaEn = t
    a.motivoCierre = 'aviso'
    const oficio = db.oficios.find((o) => o.id === a.oficioId)?.nombre ?? 'el oficio que buscabas'
    notificar(db, a.usuarioId, { tipo: 'trabajos', titulo: `Ya hay ${oficio.toLowerCase()} en tu zona`, texto: 'Alguien registró el oficio que buscabas. Míralo y escríbele.', ir: { name: 'c-trabajador', params: { id: trabajadorId } } }, t)
    anotar(db, 'sistema', `Alerta de Trabajos cumplida: ${oficio} en ${nombreMunicipio(db, a.municipioId)} (CU-85)`)
    avisar.add(a.usuarioId)
  }
  return avisar
}

// ---------- API ----------

type MetodosBusqueda = Pick<TrabajosApi, 'buscar' | 'perfilTrabajador' | 'crearAlerta' | 'alertas' | 'cancelarAlerta'>

export const busquedaTrabajosMock: MetodosBusqueda = {
  async buscar(b) {
    await red('lectura')
    const db = leer()
    return copia(buscarTrabajadores(db, usuarioDeSesion(db), b, ahora()))
  },

  async perfilTrabajador(usuarioId) {
    await red('lectura')
    const db = leer()
    const yo = usuarioDeSesion(db)
    const u = db.usuarios.find((x) => x.id === usuarioId)
    const p = perfilDe(db, usuarioId)
    const t = ahora()
    if (!u || !p || (u.id !== yo.id && !oficiosVisibles(db, u, p).length)) throw new ApiError('no_encontrado', 'Este perfil ya no está disponible')
    return copia({ ...vistaTrabajador(db, u, p, t), esYo: u.id === yo.id, chatId: chatAbiertoCon(db, yo.id, u.id, t)?.id })
  },

  async crearAlerta(oficioId) {
    await red()
    const r = escribir((db) => {
      const u = usuarioDeSesion(db)
      const t = ahora()
      const oficio = db.oficios.find((o) => o.id === oficioId && o.activo)
      if (!oficio) throw new ApiError('no_encontrado', 'Ese oficio ya no está en la lista')
      const existente = alertasActivas(db, u.id, t).find((a) => a.oficioId === oficioId && a.municipioId === u.municipioId)
      if (existente) return vistaAlerta(db, existente)
      if (hayParaAlerta(db, { oficioId, municipioId: u.municipioId, usuarioId: u.id }, t))
        throw new ApiError('no_permitido', 'Ya hay trabajadores de ese oficio en tu zona. Búscalos de nuevo.')
      const a: AlertaTrabajo = { id: nuevoId('al'), usuarioId: u.id, oficioId, municipioId: u.municipioId, creadaEn: t, venceEn: t + T.alertaVigenciaDias * TIEMPO.DIA }
      db.alertasTrabajo.push(a)
      return vistaAlerta(db, a)
    })
    return copia(r)
  },

  async alertas() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    return copia(alertasActivas(db, u.id, ahora()).map((a) => vistaAlerta(db, a)))
  },

  async cancelarAlerta(id) {
    await red()
    let usuarioId = ''
    escribir((db) => {
      const u = usuarioDeSesion(db)
      usuarioId = u.id
      const a = db.alertasTrabajo.find((x) => x.id === id && x.usuarioId === u.id)
      if (!a) throw new ApiError('no_encontrado', 'Esa alerta ya no existe')
      db.alertasTrabajo = db.alertasTrabajo.filter((x) => x !== a)
    })
    avisarUsuario(usuarioId)
  },
}
