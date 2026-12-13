// CU-50, CU-51: rodamiento diario. El cálculo es de domain/rules/rodamiento.ts; aquí se cuentan
// los servicios del día, se guarda el rodamiento y se recibe el comprobante.
import type { ResumenRodamiento, RodamientoApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG, TIEMPO } from '@/domain/config'
import { dinero } from '@/domain/formato'
import { vencerSaldo } from '@/domain/rules/retardos'
import { premiosDelDia } from '@/domain/rules/plaza/reportes'
import {
  calcularRodamiento,
  claveDia,
  diasPorCerrar,
  enPeriodoGratis,
  periodoGratis,
  rodamientosQueBloquean,
} from '@/domain/rules/rodamiento'
import type { Prestador, Rodamiento } from '@/domain/types'
import { esPrestador } from '@/domain/types'
import { leer, type DB } from '../db'
import { ahora } from '../clock'
import { notificar } from './notificar'
import { anotar, avisarUsuario, comoPrestador, copia, escribir, instanteDeDia, red, usuarioDeSesion } from './util'

/** Lo que trabajó un prestador en un día: servicios, rutas compartidas, viajes perdidos y reportes de La Plaza publicados (RN-86). */
export function cuentaDelDia(db: DB, prestadorId: string, dia: string) {
  let servicios = 0
  let rutasCompartidas = 0
  let cancelacionesCliente = 0
  for (const s of db.servicios) {
    if (s.prestadorId !== prestadorId) continue
    if (s.estado === 'finalizado' && s.finalizadoEn !== undefined && claveDia(s.finalizadoEn) === dia) {
      if (s.esRutaCompartida) rutasCompartidas++
      else servicios++
    } else if (s.estado === 'cancelado') {
      const ev = s.eventos.find((e) => e.tipo === 'cancelado_por_cliente')
      if (ev && claveDia(ev.en) === dia) cancelacionesCliente++
    }
  }
  const premiosReporte = premiosDelDia(db.plazaReportes ?? [], prestadorId, dia)
  return { servicios, rutasCompartidas, cancelacionesCliente, premiosReporte }
}

function rodamientosDe(db: DB, prestadorId: string): Rodamiento[] {
  return db.rodamientos
    .filter((r) => r.prestadorId === prestadorId)
    .sort((a, b) => (a.dia === b.dia ? b.generadoEn - a.generadoEn : a.dia < b.dia ? 1 : -1))
}

/** Saldo a favor que trae el prestador: el de su rodamiento más reciente. */
function aFavorActual(db: DB, prestadorId: string): number {
  return rodamientosDe(db, prestadorId)[0]?.aFavor ?? 0
}

function calcularResumen(db: DB, p: Prestador, t = ahora()): ResumenRodamiento {
  const historial = rodamientosDe(db, p.id)
  const porPagar = rodamientosQueBloquean(historial)
  const aFavor = historial[0]?.aFavor ?? 0
  const hoy = cuentaDelDia(db, p.id, claveDia(t))
  const estimado = calcularRodamiento({
    ...hoy,
    periodoGratis: enPeriodoGratis(db.config.fechaLanzamiento, t),
    aFavorAnterior: aFavor,
  }).aPagar

  const hoyClave = claveDia(t)
  const desdeSemana = t - 7 * TIEMPO.DIA
  let cobradoHoy = 0
  let semana = 0
  let serviciosSemana = 0
  for (const s of db.servicios) {
    if (s.prestadorId !== p.id || s.estado !== 'finalizado' || s.finalizadoEn === undefined || s.tarifa === null) continue
    if (claveDia(s.finalizadoEn) === hoyClave) cobradoHoy += s.tarifa
    if (s.finalizadoEn >= desdeSemana && s.finalizadoEn <= t) {
      semana += s.tarifa
      serviciosSemana++
    }
  }

  return copia({
    porPagar,
    totalPorPagar: porPagar.filter((r) => r.estado === 'pendiente' || r.estado === 'rechazado').reduce((x, r) => x + r.aPagar, 0),
    enRevision: historial.some((r) => r.estado === 'en_revision'),
    periodoGratis: periodoGratis(db.config.fechaLanzamiento, t),
    aFavor,
    hoy: { ...hoy, estimado },
    cuenta: { ...CONFIG.cuentaDomiApp },
    historial,
    cobrado: { hoy: cobradoHoy, semana, serviciosSemana },
  })
}

export const rodamientoMock: RodamientoApi = {
  async resumen() {
    await red('lectura')
    const db = leer()
    return calcularResumen(db, comoPrestador(usuarioDeSesion(db)))
  },

  /** CU-51 */
  async pagar(comprobante) {
    if (!comprobante) throw new ApiError('datos_invalidos', 'Sube la foto del comprobante')
    await red()
    let prestadorId = ''
    const r = escribir((db) => {
      const p = comoPrestador(usuarioDeSesion(db))
      prestadorId = p.id
      const t = ahora()
      const aPagar = db.rodamientos.filter(
        (r) => r.prestadorId === p.id && (r.estado === 'pendiente' || r.estado === 'rechazado') && r.aPagar > 0,
      )
      if (!aPagar.length) throw new ApiError('nada_que_pagar', 'No tienes rodamiento por pagar')
      const total = aPagar.reduce((x, r) => x + r.aPagar, 0)
      for (const r of aPagar) {
        r.estado = 'en_revision'
        r.comprobante = comprobante
        r.enviadoEn = t
        r.motivoRechazo = undefined
      }
      anotar(db, 'admin', `Comprobante de rodamiento recibido de ${p.nombre} por ${dinero(total)}`)
      return calcularResumen(db, p, t)
    })
    avisarUsuario(prestadorId)
    return r
  },
}

// ---------- Cierre diario (CU-50) — lo dispara el Temporizador ----------

/** true si hay días sin cerrar (lectura barata para el tick de cada segundo). */
export function hayDiasPorCerrar(t = ahora()): boolean {
  return diasPorCerrar(leer().ultimoCierre, t).length > 0
}

/**
 * CU-50: cierra cada día pendiente entre el último cierre y ayer. Genera el rodamiento de cada
 * prestador (cuenta activa o suspendida) que trabajó o perdió viajes por cancelación del cliente,
 * vence saldos de retardo (RN-42) y actualiza ultimoCierre. Devuelve los rodamientos creados.
 */
export function cerrarDiasPendientes(): Rodamiento[] {
  const t = ahora()
  if (!hayDiasPorCerrar(t)) return []
  const afectados = new Set<string>()
  const creados = escribir((db) => {
    const dias = diasPorCerrar(db.ultimoCierre, t)
    const nuevos: Rodamiento[] = []
    const prestadores = db.usuarios
      .filter(esPrestador)
      .filter((p) => p.estadoCuenta === 'activa' || p.estadoCuenta === 'suspendida')
    for (const dia of dias) {
      const gratis = enPeriodoGratis(db.config.fechaLanzamiento, instanteDeDia(dia))
      let total = 0
      let cuantos = 0
      for (const p of prestadores) {
        const id = `rod-${p.id}-${dia}`
        if (db.rodamientos.some((r) => r.id === id)) continue
        const cuenta = cuentaDelDia(db, p.id, dia)
        if (cuenta.servicios + cuenta.rutasCompartidas + cuenta.cancelacionesCliente + cuenta.premiosReporte === 0) continue
        const c = calcularRodamiento({ ...cuenta, periodoGratis: gratis, aFavorAnterior: aFavorActual(db, p.id) })
        const r: Rodamiento = {
          id,
          prestadorId: p.id,
          dia,
          ...cuenta,
          periodoGratis: gratis,
          ...c,
          estado: c.aPagar === 0 ? 'sin_cobro' : 'pendiente',
          generadoEn: t,
        }
        db.rodamientos.push(r)
        nuevos.push(r)
        if (r.estado === 'pendiente')
          notificar(db, p.id, { tipo: 'rodamiento', titulo: `Rodamiento del ${dia}`, texto: `Tienes ${dinero(r.aPagar)} por pagar`, ir: { name: 'p-ganancias' } }, t)
        afectados.add(p.id)
        total += c.aPagar
        cuantos++
      }
      anotar(db, 'sistema', `Rodamiento del ${dia}: ${cuantos} ${cuantos === 1 ? 'prestador' : 'prestadores'}, ${dinero(total)}`)
    }
    // RN-42: el saldo de retardo vence a los 7 días sin faltas.
    for (const p of db.usuarios.filter(esPrestador)) {
      if (p.rol !== 'domiciliario' || p.retardo.minutos === 0) continue
      const saldo = vencerSaldo(p.retardo, t)
      if (saldo.minutos !== p.retardo.minutos) {
        p.retardo = saldo
        afectados.add(p.id)
        anotar(db, 'sistema', `Venció el saldo de retardo de ${p.nombre}`)
      }
    }
    db.ultimoCierre = dias[dias.length - 1]!
    return copia(nuevos)
  })
  afectados.forEach(avisarUsuario)
  return creados
}
