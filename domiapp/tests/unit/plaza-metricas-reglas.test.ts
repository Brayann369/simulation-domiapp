// V10, La Plaza, Fase 6: reglas puras de las métricas (P13, sección 10).
import { describe, expect, it } from 'vitest'
import { CONFIG, TIEMPO } from '@/domain/config'
import { calcularMetricas, registrarCompartido, registrarVisita, ultimosDias } from '@/domain/rules/plaza/metricas'
import { claveDia } from '@/domain/rules/rodamiento'
import type { ActividadDiaPlaza } from '@/domain/types'

// Mediodía de un día cualquiera (reloj simulado).
const T = new Date(2026, 11, 13, 12, 0, 0).getTime()
const hace = (dias: number, horas = 0) => T - dias * TIEMPO.DIA - horas * TIEMPO.HORA
const pub = (municipioId: string, publicadaEn?: number, extra: { estado?: 'publicada' | 'pendiente'; alertaEnviadaEn?: number } = {}) => ({
  municipioId,
  estado: extra.estado ?? 'publicada',
  publicadaEn,
  alertaEnviadaEn: extra.alertaEnviadaEn,
})

describe('ultimosDias', () => {
  it('devuelve n claves seguidas, de la más antigua a hoy', () => {
    const d = ultimosDias(T, 7)
    expect(d).toHaveLength(7)
    expect(d[6]).toBe(claveDia(T))
    expect(d[0]).toBe(claveDia(hace(6)))
    expect(new Set(d).size).toBe(7)
  })

  it('también a las 00:00 y a las 23:59', () => {
    const inicio = new Date(2026, 11, 13, 0, 0, 0).getTime()
    const fin = new Date(2026, 11, 13, 23, 59, 0).getTime()
    expect(ultimosDias(inicio, 3)).toEqual(ultimosDias(fin, 3))
  })
})

describe('registrarVisita y registrarCompartido', () => {
  it('cuenta a cada persona una vez por día y municipio', () => {
    const a: ActividadDiaPlaza[] = []
    expect(registrarVisita(a, 'barbosa', 'u1', T)).toBe(true)
    expect(registrarVisita(a, 'barbosa', 'u1', T + TIEMPO.HORA)).toBe(false)
    expect(registrarVisita(a, 'velez', 'u1', T)).toBe(true)
    expect(registrarVisita(a, 'barbosa', 'u1', T + TIEMPO.DIA)).toBe(true)
    expect(a).toHaveLength(3)
    expect(a.find((x) => x.municipioId === 'barbosa' && x.dia === claveDia(T))?.visitantes).toEqual(['u1'])
  })

  it('suma los compartidos en el día', () => {
    const a: ActividadDiaPlaza[] = []
    registrarCompartido(a, 'barbosa', T)
    registrarCompartido(a, 'barbosa', T)
    expect(a).toEqual([{ municipioId: 'barbosa', dia: claveDia(T), visitantes: [], compartidos: 2 }])
  })
})

describe('calcularMetricas', () => {
  const actividad: ActividadDiaPlaza[] = [
    { municipioId: 'barbosa', dia: claveDia(T), visitantes: ['u1', 'u2'], compartidos: 1 },
    { municipioId: 'barbosa', dia: claveDia(hace(1)), visitantes: ['u1', 'u3'], compartidos: 2 },
    // Fuera del periodo y de otro municipio: no cuentan.
    { municipioId: 'barbosa', dia: claveDia(hace(30)), visitantes: ['u9'], compartidos: 5 },
    { municipioId: 'velez', dia: claveDia(T), visitantes: ['u7'], compartidos: 4 },
  ]
  const publicaciones = [
    pub('barbosa', hace(0, 2)),
    pub('barbosa', hace(0, 3), { alertaEnviadaEn: hace(0, 3) }),
    pub('barbosa', hace(1)),
    pub('barbosa', hace(20)),
    pub('barbosa', undefined, { estado: 'pendiente' }),
    pub('velez', hace(0, 1)),
  ]
  const mandados = [
    { municipioId: 'barbosa', en: hace(0, 1) },
    { municipioId: 'barbosa', en: hace(2) },
    { municipioId: 'velez', en: hace(0, 1) },
  ]
  const m = calcularMetricas({ publicaciones, actividad, mandados }, 'barbosa', T)

  it('una fila por día del periodo, con lo de cada día', () => {
    expect(m.dias).toHaveLength(CONFIG.plaza.diasMetricas)
    expect(m.dias.at(-1)).toEqual({ dia: claveDia(T), publicaciones: 2, visitantes: 2, compartidos: 1, mandados: 1 })
    expect(m.dias.at(-2)).toEqual({ dia: claveDia(hace(1)), publicaciones: 1, visitantes: 2, compartidos: 2, mandados: 0 })
    expect(m.dias.at(-3)?.mandados).toBe(1)
  })

  it('los totales cuentan a cada persona una vez y dejan por fuera lo viejo y lo de otros municipios', () => {
    expect(m.totales).toEqual({ publicaciones: 3, visitantes: 3, compartidos: 3, mandados: 2, pendientes: 1, alertasHoy: 1 })
  })

  it('sin datos, todo en cero', () => {
    const vacio = calcularMetricas({ publicaciones: [], actividad: [], mandados: [] }, 'guepsa', T, 3)
    expect(vacio.dias.map((d) => d.publicaciones + d.visitantes + d.compartidos + d.mandados)).toEqual([0, 0, 0])
    expect(vacio.totales.visitantes).toBe(0)
  })
})
