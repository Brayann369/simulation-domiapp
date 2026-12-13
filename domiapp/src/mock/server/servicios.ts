// CU-17..CU-29, CU-44, CU-49, CU-53, CU-54, CU-66, CU-67: API del núcleo del servicio para quien
// tiene la sesión. La lógica vive en nucleo.ts; aquí se resuelve la sesión, se escribe en la base
// y se avisa al cliente y al prestador involucrados.
import type { ServiciosApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { enCurso, esFinal } from '@/domain/rules/estados'
import type { Cliente, Servicio, Usuario } from '@/domain/types'
import { esCliente } from '@/domain/types'
import { leer, type DB } from '../db'
import { ahora } from '../clock'
import { avisarUsuario, comoPrestador, copia, escribir, red, usuarioDeSesion } from './util'
import * as N from './nucleo'
import { conOrigenDeRecogida, enlazarMandado } from './plaza/mercado'

function lado(u: Usuario): N.Lado {
  return esCliente(u) ? 'cliente' : 'prestador'
}

function soloCliente(u: Usuario): void {
  if (!esCliente(u)) throw new ApiError('no_permitido', 'Solo disponible para clientes')
}

/** Ejecuta una acción sobre un servicio con el usuario de la sesión y avisa a los involucrados. */
async function operar<T>(id: string, fn: (db: DB, u: Usuario, s: Servicio, t: number) => T): Promise<T> {
  await red()
  const avisar = new Set<string>()
  const r = escribir((db) => {
    const u = usuarioDeSesion(db)
    const s = N.servicioDe(db, id)
    N.interesados(s).forEach((x) => avisar.add(x))
    const out = fn(db, u, s, ahora())
    N.interesados(s).forEach((x) => avisar.add(x))
    return out
  })
  avisar.forEach(avisarUsuario)
  return r
}

/** Corre fn en una copia: si devuelve usuarios a avisar, la aplica de verdad y avisa. */
export function aplicarSiCambia(fn: (db: DB, t: number) => Set<string>, t = ahora()): Set<string> {
  const prueba = fn(copia(leer()), t)
  if (!prueba.size) return prueba
  const avisar = escribir((db) => fn(db, t))
  avisar.forEach(avisarUsuario)
  return avisar
}

/** Motor de asignación: lo llama el Temporizador en cada tick (solo la pestaña líder). */
export function avanzarBusquedas(t = ahora()): Set<string> {
  const db = leer()
  const avisar = new Set<string>()
  // V7: los programados (CU-40, RN-19) empiezan a buscar antes de su hora.
  if (db.servicios.some((s) => s.estado === 'programado')) aplicarSiCambia(N.activarProgramados, t).forEach((x) => avisar.add(x))
  if (!leer().servicios.some((s) => s.estado === 'buscando')) return avisar
  aplicarSiCambia(N.procesarBusquedas, t).forEach((x) => avisar.add(x))
  return avisar
}

/** Servicio sin terminar del usuario (el cliente no ve aquí los programados que aún no buscan). */
function activoDe(db: DB, u: Usuario): Servicio | undefined {
  return esCliente(u)
    ? db.servicios.find((s) => N.esDelCliente(s, u.id) && !esFinal(s.estado) && s.estado !== 'programado')
    : db.servicios.find((s) => s.prestadorId === u.id && enCurso(s.estado))
}

export const serviciosMock: ServiciosApi = {
  async cotizar(sol) {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    soloCliente(u)
    // V10, La Plaza (CU-102): el origen es la dirección que confirmó el vendedor (RN-88).
    return N.cotizacion(db, u as Cliente, conOrigenDeRecogida(db, u.id, sol).sol, ahora())
  },

  async solicitar(sol) {
    await red()
    let vendedor = ''
    const r = escribir((db) => {
      const u = usuarioDeSesion(db)
      soloCliente(u)
      const t = ahora()
      const plaza = conOrigenDeRecogida(db, u.id, sol)
      const s = N.solicitar(db, u.id, plaza.sol, t)
      if (plaza.recogida) {
        enlazarMandado(db, plaza.recogida, s, t)
        vendedor = plaza.recogida.vendedorId
      }
      return N.vista(db, s, 'cliente', t)
    })
    avisarUsuario(r.servicio.clienteId)
    if (vendedor) avisarUsuario(vendedor)
    return r
  },

  async activo() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const s = activoDe(db, u)
    return s ? N.vista(db, s, lado(u), ahora(), u.id) : null
  },

  async obtener(id) {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const s = N.servicioDe(db, id)
    return N.vista(db, s, N.ladoDe(s, u.id), ahora(), u.id)
  },

  async historial() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const t = ahora()
    return db.servicios
      .filter((s) => (esCliente(u) ? N.esDelCliente(s, u.id) : s.prestadorId === u.id))
      .sort((a, b) => b.creadoEn - a.creadoEn)
      .map((s) => N.vista(db, s, lado(u), t, u.id))
  },

  // --- Cliente ---
  otraRonda: (id, seguir) =>
    operar(id, (db, u, s, t) => {
      N.otraRonda(db, s, u.id, seguir, t)
      return N.vista(db, s, 'cliente', t)
    }),

  cancelar: (id) => operar(id, (db, u, s, t) => ({ mensaje: N.cancelarComoCliente(db, s, u.id, t) })),

  responderPrecio: (id, acepta) =>
    operar(id, (db, u, s, t) => {
      N.responderPrecio(db, s, u.id, acepta, t)
      return N.vista(db, s, 'cliente', t)
    }),

  calificarPrestador: (id, c) => operar(id, (db, u, s, t) => N.calificarPrestador(db, s, u.id, c, t)),

  // --- Prestador ---
  async ofertaActual() {
    await red('lectura')
    const db = leer()
    const p = comoPrestador(usuarioDeSesion(db))
    const t = ahora()
    const s = N.ofertaPara(db, p.id, t)
    return s ? N.vistaOferta(db, s, p, t) : null
  },

  aceptar: (id) =>
    operar(id, (db, u, s, t) => {
      N.aceptar(db, s, u.id, t)
      return N.vista(db, s, 'prestador', t)
    }),

  rechazar: (id) => operar(id, (db, u, s, t) => N.rechazar(db, s, u.id, t)),

  proponerPrecio: (id, valor) =>
    operar(id, (db, u, s, t) => {
      N.proponerPrecio(db, s, u.id, valor, t)
      return N.vista(db, s, 'prestador', t)
    }),

  marcarLlegada: (id) =>
    operar(id, (db, u, s, t) => {
      N.marcarLlegada(db, s, u.id, t)
      return N.vista(db, s, 'prestador', t)
    }),

  validarCodigo: (id, codigo) =>
    operar(id, (db, u, s, t) => {
      N.validarCodigo(db, s, u.id, codigo, t)
      return N.vista(db, s, 'prestador', t)
    }),

  reportarFaltaCodigo: (id) =>
    operar(id, (db, u, s, t) => {
      N.reportarFaltaCodigo(db, s, u.id, t)
      return N.vista(db, s, 'prestador', t)
    }),

  finalizar: (id) =>
    operar(id, (db, u, s, t) => {
      N.finalizar(db, s, u.id, t)
      return N.vista(db, s, 'prestador', t)
    }),

  cancelarComoPrestador: (id, motivo) => operar(id, (db, u, s, t) => N.cancelarComoPrestador(db, s, u.id, motivo, t)),

  calificarCliente: (id, c) => operar(id, (db, u, s, t) => N.calificarCliente(db, s, u.id, c, t)),

  // --- Ambos ---
  llamar: (id) => operar(id, (db, u, s) => N.llamar(db, s, u.id)),

  // --- V6 ---
  async responsablesDisponibles(origen) {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    soloCliente(u)
    return N.responsablesDisponibles(db, origen, u.id, ahora())
  },

  async perfilResponsable(prestadorId) {
    await red('lectura')
    const db = leer()
    soloCliente(usuarioDeSesion(db))
    return N.perfilResponsable(db, prestadorId, ahora())
  },

  elegirResponsable: (id, prestadorId) =>
    operar(id, (db, u, s, t) => {
      N.elegirResponsable(db, s, u.id, prestadorId, t)
      return N.vista(db, s, 'cliente', t)
    }),

  emergencia: (id) => operar(id, (db, u, s, t) => N.emergencia(db, s, u.id, t)),

  actualizarCompras: (id, items) =>
    operar(id, (db, u, s, t) => {
      N.actualizarCompras(db, s, u.id, items, t)
      return N.vista(db, s, 'prestador', t)
    }),

  subirComprobante: (id, foto, total) =>
    operar(id, (db, u, s, t) => {
      N.subirComprobante(db, s, u.id, foto, total, t)
      return N.vista(db, s, 'prestador', t)
    }),

  acordarTransferencia: (id) =>
    operar(id, (db, u, s, t) => {
      N.acordarTransferencia(db, s, u.id, t)
      return N.vista(db, s, N.ladoDe(s, u.id), t)
    }),

  subirFotoEntrega: (id, foto) =>
    operar(id, (db, u, s, t) => {
      N.subirFotoEntrega(db, s, u.id, foto, t)
      return N.vista(db, s, 'prestador', t)
    }),

  devolverNino: (id) =>
    operar(id, (db, u, s, t) => {
      N.devolverNino(db, s, u.id, t)
      return N.vista(db, s, 'prestador', t)
    }),

  retirarse: (id) => operar(id, (db, u, s, t) => N.retirarse(db, s, u.id, t)),

  // --- V7 ---
  /** Programados que el prestador ya aceptó y aún no salen (CU-40, CU-71), por hora de salida. */
  async programados() {
    await red('lectura')
    const db = leer()
    const p = comoPrestador(usuarioDeSesion(db))
    const t = ahora()
    return db.servicios
      .filter((s) => s.prestadorId === p.id && s.programadoPara !== undefined && s.programadoPara > t && !esFinal(s.estado))
      .sort((a, b) => a.programadoPara! - b.programadoPara!)
      .map((s) => N.vista(db, s, 'prestador', t, p.id))
  },
}
