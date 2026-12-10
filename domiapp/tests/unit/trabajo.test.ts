import { beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/api'
import { leer, mutar } from '@/mock/db'
import { ahora, avanzar } from '@/mock/clock'
import { admin } from '@/mock/server/admin'
import { cerrarDiasPendientes } from '@/mock/server/rodamiento'
import { PRESTADOR_CON_DEUDA } from '@/mock/seed'
import { CONFIG, TIEMPO } from '@/domain/config'
import { claveDia, rodamientosQueBloquean } from '@/domain/rules/rodamiento'
import { esPrestador, type Prestador } from '@/domain/types'
import { baseLimpia } from './preparar'

const COMPROBANTE = 'data:image/jpeg;base64,AAAA'

function prestador(id: string): Prestador {
  const u = leer().usuarios.find((x) => x.id === id)
  if (!u || !esPrestador(u)) throw new Error(`no existe ${id}`)
  return u
}

/** Deja al prestador fuera de turno, sin saldo de retardo ni rechazos. */
function reiniciarPrestador(id: string, retardoMin = 0) {
  mutar((db) => {
    const p = db.usuarios.find((x) => x.id === id) as Prestador
    p.disponibilidad = { activo: false }
    p.retardo = retardoMin ? { minutos: retardoMin, ultimaFaltaEn: ahora() } : { minutos: 0 }
    p.rechazos = { dia: '', cantidad: 0 }
  })
}

describe('seed V3', () => {
  beforeEach(baseLimpia)

  it('solo el domiciliario con deuda queda bloqueado al abrir', () => {
    const db = leer()
    const bloqueados = db.usuarios
      .filter(esPrestador)
      .filter((p) => rodamientosQueBloquean(db.rodamientos.filter((r) => r.prestadorId === p.id)).length)
      .map((p) => p.id)
    expect(bloqueados).toEqual([PRESTADOR_CON_DEUDA])
    expect(db.ultimoCierre).toBe(claveDia(ahora() - TIEMPO.DIA))
  })

  it('la cuenta demo "Domiciliario" tiene 35 min de saldo y un rechazo hoy', async () => {
    await api.auth.entrarComoDemo('p-05')
    const r = await api.trabajo.resumen()
    expect(r.retardo.saldoMin).toBe(35)
    expect(r.retardo.venceEn).toBeGreaterThan(ahora())
    expect(r.rechazosHoy).toBe(1)
    expect(r.activo).toBe(false)
  })
})

describe('CU-52 rodamiento pendiente bloquea el turno', () => {
  beforeEach(baseLimpia)

  it('con deuda no inicia; tras pagar sigue en revisión; al confirmar ya puede', async () => {
    await api.auth.entrarComoDemo(PRESTADOR_CON_DEUDA)
    const antes = await api.trabajo.resumen()
    expect(antes.deudaRodamiento).toBeGreaterThan(0)
    await expect(api.trabajo.iniciarTurno()).rejects.toMatchObject({ codigo: 'rodamiento_pendiente' })

    const pagado = await api.rodamiento.pagar(COMPROBANTE)
    expect(pagado.enRevision).toBe(true)
    expect(pagado.totalPorPagar).toBe(0)
    await expect(api.rodamiento.pagar(COMPROBANTE)).rejects.toMatchObject({ codigo: 'nada_que_pagar' })
    await expect(api.trabajo.iniciarTurno()).rejects.toMatchObject({ codigo: 'rodamiento_pendiente' })

    expect(admin.pagosEnRevision().map((p) => p.prestadorId)).toEqual([PRESTADOR_CON_DEUDA])
    admin.confirmarPagoRodamiento(PRESTADOR_CON_DEUDA)
    const r = await api.trabajo.iniciarTurno()
    expect(r.activo).toBe(true)
    expect(r.deudaRodamiento).toBe(0)
  })

  it('si el administrador rechaza el comprobante vuelve a deber', async () => {
    await api.auth.entrarComoDemo(PRESTADOR_CON_DEUDA)
    await api.rodamiento.pagar(COMPROBANTE)
    admin.rechazarPagoRodamiento(PRESTADOR_CON_DEUDA, 'No se ve el valor')
    const r = await api.rodamiento.resumen()
    expect(r.totalPorPagar).toBeGreaterThan(0)
    expect(r.porPagar[0]?.motivoRechazo).toBe('No se ve el valor')
  })
})

describe('CU-12 / CU-13 / CU-14 turno del domiciliario', () => {
  beforeEach(baseLimpia)

  it('terminar a las 2 h exige aceptar 30 min; el siguiente inicio espera 5 min', async () => {
    reiniciarPrestador('p-01')
    await api.auth.entrarComoDemo('p-01')
    const inicio = await api.trabajo.iniciarTurno()
    expect(inicio.vuelveALaFilaEn).toBeUndefined()
    expect(inicio.minimoCumplidoEn).toBe(inicio.iniciadoEn! + CONFIG.turno.minimoMs)
    await expect(api.trabajo.iniciarTurno()).rejects.toMatchObject({ codigo: 'ya_en_turno' })

    avanzar(2 * TIEMPO.HORA)
    await expect(api.trabajo.terminarTurno()).rejects.toMatchObject({
      codigo: 'turno_incompleto',
      message: 'Si terminas ahora se te suman 30 minutos de retardo',
    })
    const fin = await api.trabajo.terminarTurno({ aceptaRetardo: true })
    expect(fin.activo).toBe(false)
    expect(fin.retardo.saldoMin).toBe(30)
    await expect(api.trabajo.terminarTurno()).rejects.toMatchObject({ codigo: 'fuera_de_turno' })

    const otra = await api.trabajo.iniciarTurno()
    expect(otra.vuelveALaFilaEn! - ahora()).toBeGreaterThan(4.9 * TIEMPO.MIN)
    expect(otra.vuelveALaFilaEn! - ahora()).toBeLessThanOrEqual(5 * TIEMPO.MIN)
    expect(otra.retardo.saldoMin).toBe(25)
  })

  it('terminar tras 3 h no suma retardo', async () => {
    reiniciarPrestador('p-01')
    await api.auth.entrarComoDemo('p-01')
    await api.trabajo.iniciarTurno()
    avanzar(3 * TIEMPO.HORA + TIEMPO.MIN)
    const fin = await api.trabajo.terminarTurno()
    expect(fin.retardo.saldoMin).toBe(0)
  })

  it('con saldo de más de 30 min espera 10', async () => {
    await api.auth.entrarComoDemo('p-05')
    const r = await api.trabajo.iniciarTurno()
    expect(r.vuelveALaFilaEn! - ahora()).toBeGreaterThan(9.9 * TIEMPO.MIN)
    expect(r.retardo.saldoMin).toBe(25)
    avanzar(11 * TIEMPO.MIN)
    expect((await api.trabajo.resumen()).vuelveALaFilaEn).toBeUndefined()
  })

  it('un servicio en curso impide terminar el turno', async () => {
    reiniciarPrestador('p-01')
    await api.auth.entrarComoDemo('p-01')
    await api.trabajo.iniciarTurno()
    mutar((db) => {
      const base = db.servicios.find((s) => s.prestadorId === 'p-01')!
      db.servicios.push({ ...base, id: 's-curso', estado: 'en_camino_recoger', finalizadoEn: undefined })
    })
    avanzar(4 * TIEMPO.HORA)
    expect((await api.trabajo.resumen()).tieneServicioEnCurso).toBe(true)
    await expect(api.trabajo.terminarTurno({ aceptaRetardo: true })).rejects.toMatchObject({ codigo: 'servicio_en_curso' })
  })

  it('el domiciliario no usa activar', async () => {
    await api.auth.entrarComoDemo('p-01')
    await expect(api.trabajo.activar(true)).rejects.toMatchObject({ codigo: 'no_permitido' })
  })
})

describe('CU-15 conductor de carga', () => {
  beforeEach(baseLimpia)

  it('se activa y desactiva sin retardos; no inicia turno', async () => {
    await api.auth.entrarComoDemo('k-01')
    const off = await api.trabajo.activar(false)
    expect(off.activo).toBe(false)
    expect(off.retardo.saldoMin).toBe(0)
    const on = await api.trabajo.activar(true)
    expect(on.activo).toBe(true)
    expect(on.minimoCumplidoEn).toBeUndefined()
    expect(on.rechazosHoy).toBe(0)
    expect(prestador('k-01').retardo.minutos).toBe(0)
    await expect(api.trabajo.iniciarTurno()).rejects.toMatchObject({ codigo: 'no_permitido' })
    await expect(api.trabajo.terminarTurno()).rejects.toMatchObject({ codigo: 'no_permitido' })
  })
})

describe('CU-50 cierre diario', () => {
  beforeEach(baseLimpia)

  function esperadoDeHoy() {
    const db = leer()
    const hoy = claveDia(ahora())
    const porPrestador = new Map<string, { servicios: number; rutas: number; cancelaciones: number }>()
    const de = (id: string) => {
      if (!porPrestador.has(id)) porPrestador.set(id, { servicios: 0, rutas: 0, cancelaciones: 0 })
      return porPrestador.get(id)!
    }
    for (const s of db.servicios) {
      if (!s.prestadorId) continue
      if (s.estado === 'finalizado' && s.finalizadoEn && claveDia(s.finalizadoEn) === hoy) {
        if (s.esRutaCompartida) de(s.prestadorId).rutas++
        else de(s.prestadorId).servicios++
      }
      if (s.estado === 'cancelado' && s.eventos.some((e) => e.tipo === 'cancelado_por_cliente' && claveDia(e.en) === hoy))
        de(s.prestadorId).cancelaciones++
    }
    return { hoy, porPrestador }
  }

  it('al pasar al día siguiente genera el rodamiento de los servicios sembrados de hoy', () => {
    const { hoy, porPrestador } = esperadoDeHoy()
    expect(porPrestador.has('p-05')).toBe(true)
    expect(porPrestador.has('k-01') || porPrestador.has('k-03')).toBe(true)
    expect([...porPrestador.values()].some((x) => x.rutas > 0)).toBe(true)
    expect([...porPrestador.values()].some((x) => x.cancelaciones > 0)).toBe(true)

    avanzar(TIEMPO.DIA)
    const creados = cerrarDiasPendientes()
    expect(cerrarDiasPendientes()).toEqual([]) // idempotente
    expect(leer().ultimoCierre).toBe(hoy)
    expect(creados.map((r) => r.prestadorId).sort()).toEqual([...porPrestador.keys()].sort())

    let total = 0
    for (const r of creados) {
      const e = porPrestador.get(r.prestadorId)!
      expect(r.dia).toBe(hoy)
      expect(r.periodoGratis).toBe(false)
      expect(r.servicios).toBe(e.servicios)
      expect(r.rutasCompartidas).toBe(e.rutas)
      expect(r.comision).toBe(e.servicios * 200 + e.rutas * 400)
      expect(r.compensacion).toBe(e.cancelaciones * 500)
      expect(r.aPagar).toBe(Math.max(0, r.comision - r.compensacion))
      expect(r.estado).toBe(r.aPagar > 0 ? 'pendiente' : 'sin_cobro')
      total += r.aPagar
    }
    expect(leer().bitacora.some((b) => b.texto.startsWith(`Rodamiento del ${hoy}:`) && b.texto.includes(`${creados.length} prestadores`))).toBe(true)
    expect(total).toBeGreaterThan(0)
  })

  it('el rodamiento generado bloquea al domiciliario hasta pagar', async () => {
    reiniciarPrestador('p-05')
    avanzar(TIEMPO.DIA)
    cerrarDiasPendientes()
    await api.auth.entrarComoDemo('p-05')
    const r = await api.rodamiento.resumen()
    expect(r.totalPorPagar).toBeGreaterThan(0)
    await expect(api.trabajo.iniciarTurno()).rejects.toMatchObject({ codigo: 'rodamiento_pendiente' })
  })

  it('con periodo gratis la comisión es 0 (y la compensación se acumula a favor)', () => {
    admin.fijarPeriodoGratis(true)
    avanzar(TIEMPO.DIA)
    const creados = cerrarDiasPendientes()
    expect(creados.length).toBeGreaterThan(0)
    for (const r of creados) {
      expect(r.periodoGratis).toBe(true)
      expect(r.comision).toBe(0)
      expect(r.aPagar).toBe(0)
      expect(r.estado).toBe('sin_cobro')
    }
    expect(creados.some((r) => r.aFavor >= 500)).toBe(true)
  })

  it('vence el saldo de retardo a los 7 días sin faltas', () => {
    avanzar(7 * TIEMPO.DIA)
    cerrarDiasPendientes()
    expect(prestador('p-05').retardo.minutos).toBe(0)
  })
})

describe('CU-16 / RN-06 rechazos', () => {
  beforeEach(baseLimpia)

  it('los dos primeros rechazos del día son gratis; el tercero suma 10 min', async () => {
    reiniciarPrestador('p-01')
    expect(admin.sumarRechazo('p-01').minutos).toBe(0)
    expect(admin.sumarRechazo('p-01').minutos).toBe(0)
    expect(admin.sumarRechazo('p-01').minutos).toBe(10)
    expect(prestador('p-01').retardo.minutos).toBe(10)
    await api.auth.entrarComoDemo('p-01')
    expect((await api.trabajo.resumen()).rechazosHoy).toBe(3)
  })

  it('el conductor de carga no cuenta rechazos ni retardos', () => {
    expect(() => admin.sumarRechazo('k-01')).toThrow()
    expect(() => admin.sumarRetardo('k-01', 30)).toThrow()
  })

  it('sumarRetardo respeta el tope de 60 min', () => {
    admin.sumarRetardo('p-05', 30)
    expect(prestador('p-05').retardo.minutos).toBe(60)
  })
})
