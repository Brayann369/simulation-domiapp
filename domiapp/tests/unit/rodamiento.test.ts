import { describe, expect, it } from 'vitest'
import {
  calcularRodamiento,
  claveDia,
  diasPorCerrar,
  enPeriodoGratis,
  inicioDelDia,
  MAX_DIAS_POR_CERRAR,
  periodoGratis,
  rodamientosQueBloquean,
  type EntradaRodamiento,
} from '@/domain/rules/rodamiento'
import { TIEMPO } from '@/domain/config'
import type { EstadoRodamiento, Rodamiento } from '@/domain/types'

const T0 = new Date(2026, 11, 6, 10, 0).getTime()
const LANZAMIENTO = new Date(2026, 9, 1, 0, 0).getTime()
/** Día n desde el lanzamiento a las 00:00 local (sin depender del horario de verano). */
const dia = (n: number) => new Date(2026, 9, 1 + n).getTime()

const entrada = (e: Partial<EntradaRodamiento>): EntradaRodamiento => ({
  servicios: 0,
  rutasCompartidas: 0,
  cancelacionesCliente: 0,
  periodoGratis: false,
  aFavorAnterior: 0,
  ...e,
})

describe('días del reloj', () => {
  it('clave e inicio del día en hora local', () => {
    expect(claveDia(T0)).toBe('2026-12-06')
    expect(claveDia(new Date(2026, 11, 6, 23, 59).getTime())).toBe('2026-12-06')
    expect(inicioDelDia(T0)).toBe(new Date(2026, 11, 6).getTime())
  })
})

describe('periodo gratis (RN-03)', () => {
  it('día 59 sí, día 60 no', () => {
    expect(enPeriodoGratis(LANZAMIENTO, dia(0))).toBe(true)
    expect(enPeriodoGratis(LANZAMIENTO, dia(59))).toBe(true)
    expect(enPeriodoGratis(LANZAMIENTO, dia(60) - 1)).toBe(true)
    expect(enPeriodoGratis(LANZAMIENTO, dia(60))).toBe(false)
  })

  it('días restantes redondeados hacia arriba', () => {
    expect(periodoGratis(LANZAMIENTO, dia(59) + TIEMPO.HORA)).toEqual({
      activo: true,
      diasRestantes: 1,
      terminaEn: dia(60),
    })
    expect(periodoGratis(LANZAMIENTO, dia(10)).diasRestantes).toBe(50)
    expect(periodoGratis(LANZAMIENTO, dia(61))).toMatchObject({ activo: false, diasRestantes: 0 })
  })
})

describe('cálculo del rodamiento (CU-50)', () => {
  it('$200 por servicio y $400 por ruta compartida', () => {
    expect(calcularRodamiento(entrada({ servicios: 5, rutasCompartidas: 2 }))).toEqual({
      comision: 1800,
      compensacion: 0,
      premio: 0,
      aFavorAplicado: 0,
      aPagar: 1800,
      aFavor: 0,
    })
  })

  it('compensación de $500 por cancelación, fuera del periodo gratis', () => {
    const r = calcularRodamiento(entrada({ servicios: 4, cancelacionesCliente: 1 }))
    expect(r).toMatchObject({ comision: 800, compensacion: 500, aPagar: 300, aFavor: 0 })
  })

  it('en periodo gratis no hay comisión pero la compensación queda a favor', () => {
    const r = calcularRodamiento(entrada({ servicios: 10, rutasCompartidas: 3, cancelacionesCliente: 2, periodoGratis: true }))
    expect(r).toEqual({ comision: 0, compensacion: 1000, premio: 0, aFavorAplicado: 0, aPagar: 0, aFavor: 1000 })
  })

  it('descuenta el saldo a favor anterior y arrastra lo que sobra', () => {
    expect(calcularRodamiento(entrada({ servicios: 5, aFavorAnterior: 300 }))).toMatchObject({
      aFavorAplicado: 300,
      aPagar: 700,
      aFavor: 0,
    })
    expect(calcularRodamiento(entrada({ servicios: 1, aFavorAnterior: 500 }))).toMatchObject({
      aFavorAplicado: 200,
      aPagar: 0,
      aFavor: 300,
    })
    expect(calcularRodamiento(entrada({ servicios: 1, cancelacionesCliente: 1, aFavorAnterior: 100 }))).toMatchObject({
      aFavorAplicado: 0,
      aPagar: 0,
      aFavor: 400,
    })
  })
})

describe('rodamientos que bloquean (CU-52)', () => {
  const rod = (estado: EstadoRodamiento, aPagar: number): Rodamiento => ({
    id: `${estado}-${aPagar}`,
    prestadorId: 'p1',
    dia: '2026-12-05',
    servicios: 0,
    rutasCompartidas: 0,
    cancelacionesCliente: 0,
    periodoGratis: false,
    comision: aPagar,
    compensacion: 0,
    aFavorAplicado: 0,
    aPagar,
    aFavor: 0,
    estado,
    generadoEn: T0,
  })

  it('solo pendiente, rechazado o en revisión con algo por pagar', () => {
    const todos = [
      rod('pendiente', 400),
      rod('rechazado', 200),
      rod('en_revision', 600),
      rod('pagado', 400),
      rod('sin_cobro', 0),
      rod('pendiente', 0),
    ]
    expect(rodamientosQueBloquean(todos).map((r) => r.id)).toEqual(['pendiente-400', 'rechazado-200', 'en_revision-600'])
  })
})

describe('días por cerrar', () => {
  it('vacío si ya está al día', () => {
    expect(diasPorCerrar('2026-12-05', T0)).toEqual([])
  })
  it('un día', () => {
    expect(diasPorCerrar('2026-12-04', T0)).toEqual(['2026-12-05'])
  })
  it('varios días en orden, cruzando el mes', () => {
    expect(diasPorCerrar('2026-11-29', T0)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ])
  })
  it('sin último cierre devuelve solo ayer', () => {
    expect(diasPorCerrar('', T0)).toEqual(['2026-12-05'])
  })
  it(`nunca más de ${MAX_DIAS_POR_CERRAR} días: los más recientes`, () => {
    const dias = diasPorCerrar('2025-01-01', T0)
    expect(dias).toHaveLength(MAX_DIAS_POR_CERRAR)
    expect(dias.at(-1)).toBe('2026-12-05')
    expect(dias[0]).toBe('2026-11-05')
  })
})
