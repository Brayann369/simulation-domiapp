import { describe, expect, it } from 'vitest'
import {
  estadoTurno,
  minutosDeEspera,
  rechazosDelDia,
  registrarRechazo,
  retardoAlTerminar,
  sumarFalta,
  vencerSaldo,
  volverALaFila,
} from '@/domain/rules/retardos'
import { TIEMPO } from '@/domain/config'
import type { RechazosDia, SaldoRetardo } from '@/domain/types'

const T0 = new Date(2026, 11, 6, 10, 0).getTime()
const SIN_SALDO: SaldoRetardo = { minutos: 0 }

describe('saldo de retardo (RN-42)', () => {
  it('suma faltas con tope de 60 y registra la hora', () => {
    const s = sumarFalta(sumarFalta(SIN_SALDO, 30, T0), 50, T0 + TIEMPO.HORA)
    expect(s).toEqual({ minutos: 60, ultimaFaltaEn: T0 + TIEMPO.HORA })
    expect(sumarFalta(s, 10, T0 + 2 * TIEMPO.HORA).minutos).toBe(60)
  })

  it('una falta de 0 minutos no cambia nada', () => {
    const s = { minutos: 10, ultimaFaltaEn: T0 }
    expect(sumarFalta(s, 0, T0 + TIEMPO.DIA)).toBe(s)
  })

  it('espera 5 hasta 30 de saldo y 10 desde 31', () => {
    expect(minutosDeEspera(0)).toBe(0)
    expect(minutosDeEspera(30)).toBe(5)
    expect(minutosDeEspera(31)).toBe(10)
    expect(minutosDeEspera(60)).toBe(10)
  })

  it('si el saldo es menor que la espera, espera solo el saldo', () => {
    expect(minutosDeEspera(3)).toBe(3)
    const r = volverALaFila({ minutos: 3, ultimaFaltaEn: T0 }, T0)
    expect(r.esperaMin).toBe(3)
    expect(r.saldo.minutos).toBe(0)
    expect(r.vuelveEn).toBe(T0 + 3 * TIEMPO.MIN)
  })

  it('al volver a la fila descuenta la espera del saldo', () => {
    let s: SaldoRetardo = { minutos: 40, ultimaFaltaEn: T0 }
    const esperas: number[] = []
    for (let i = 0; i < 7; i++) {
      const r = volverALaFila(s, T0 + i * TIEMPO.HORA)
      esperas.push(r.esperaMin)
      expect(r.vuelveEn).toBe(T0 + i * TIEMPO.HORA + r.esperaMin * TIEMPO.MIN)
      s = r.saldo
    }
    expect(esperas).toEqual([10, 5, 5, 5, 5, 5, 5])
    expect(s.minutos).toBe(0)
  })

  it('sin saldo no espera', () => {
    const r = volverALaFila(SIN_SALDO, T0)
    expect(r).toEqual({ saldo: SIN_SALDO, esperaMin: 0, vuelveEn: T0 })
  })

  it('vence 7 días después de la última falta', () => {
    const s = { minutos: 20, ultimaFaltaEn: T0 }
    expect(vencerSaldo(s, T0 + 7 * TIEMPO.DIA - TIEMPO.MIN).minutos).toBe(20)
    expect(vencerSaldo(s, T0 + 7 * TIEMPO.DIA).minutos).toBe(0)
    expect(vencerSaldo(s, T0 + 7 * TIEMPO.DIA + TIEMPO.MIN)).toEqual({ minutos: 0 })
  })

  it('volverALaFila aplica el vencimiento antes de calcular la espera', () => {
    const r = volverALaFila({ minutos: 50, ultimaFaltaEn: T0 }, T0 + 8 * TIEMPO.DIA)
    expect(r.esperaMin).toBe(0)
    expect(r.saldo.minutos).toBe(0)
  })

  it('una falta nueva sobre un saldo vencido empieza desde 0', () => {
    const s = sumarFalta({ minutos: 50, ultimaFaltaEn: T0 }, 10, T0 + 8 * TIEMPO.DIA)
    expect(s.minutos).toBe(10)
  })
})

describe('turno mínimo (RN-05 / CU-14)', () => {
  it('turno de 2 h suma 30 min; de 3 h, 0', () => {
    expect(retardoAlTerminar(T0, T0 + 2 * TIEMPO.HORA)).toBe(30)
    expect(retardoAlTerminar(T0, T0 + 3 * TIEMPO.HORA)).toBe(0)
  })

  it('dice cuándo se cumple y cuánto falta', () => {
    expect(estadoTurno(T0, T0 + TIEMPO.HORA)).toEqual({
      cumplido: false,
      cumpleEn: T0 + 3 * TIEMPO.HORA,
      faltaMs: 2 * TIEMPO.HORA,
    })
    expect(estadoTurno(T0, T0 + 4 * TIEMPO.HORA).faltaMs).toBe(0)
  })
})

describe('rechazos del día (RN-06 / CU-16)', () => {
  const HOY = '2026-12-06'
  const vacio: RechazosDia = { dia: HOY, cantidad: 0 }

  it('dos gratis y 10 min desde el tercero', () => {
    let reg = vacio
    const minutos: number[] = []
    for (let i = 0; i < 4; i++) {
      const r = registrarRechazo(reg, HOY)
      minutos.push(r.minutos)
      reg = r.registro
    }
    expect(minutos).toEqual([0, 0, 10, 10])
    expect(rechazosDelDia(reg, HOY)).toBe(4)
  })

  it.each(['fuera_del_pueblo', 'desacuerdo_precio', 'nadie_aparecio'] as const)('la excepción %s no cuenta', (exc) => {
    const r = registrarRechazo({ dia: HOY, cantidad: 2 }, HOY, exc)
    expect(r).toEqual({ registro: { dia: HOY, cantidad: 2 }, minutos: 0 })
  })

  it('el cambio de día reinicia el conteo', () => {
    const ayer: RechazosDia = { dia: '2026-12-05', cantidad: 5 }
    expect(rechazosDelDia(ayer, HOY)).toBe(0)
    expect(registrarRechazo(ayer, HOY)).toEqual({ registro: { dia: HOY, cantidad: 1 }, minutos: 0 })
  })
})
