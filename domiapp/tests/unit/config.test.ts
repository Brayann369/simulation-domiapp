import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CONFIG, REGLAS_SIN_CONSTANTE } from '@/domain/config'

describe('config de reglas de negocio', () => {
  it('menciona las 47 RN entre constantes y reglas de proceso', () => {
    const fuente = readFileSync('src/domain/config.ts', 'utf8')
    const faltan: string[] = []
    for (let i = 1; i <= 47; i++) {
      const rn = `RN-${String(i).padStart(2, '0')}`
      if (!fuente.includes(rn)) faltan.push(rn)
    }
    expect(faltan).toEqual([])
    expect(Object.keys(REGLAS_SIN_CONSTANTE).length).toBeGreaterThan(20)
  })

  it('tiene los valores del informe', () => {
    expect(CONFIG.tarifas.minimoPueblo).toBe(3500)
    expect(CONFIG.tiempos.aceptarOfertaMs).toBe(30_000)
    expect(CONFIG.adelantoMaximo).toBe(100_000)
    expect(CONFIG.responsableCalificacionMinima).toBe(4.5)
    expect(CONFIG.retardo.saldoMaximoMin).toBe(60)
  })

  it('V9: menciona las RN-48 a RN-66 de Trabajos (P12)', () => {
    const fuente = readFileSync('src/domain/config.ts', 'utf8')
    const faltan: string[] = []
    for (let i = 48; i <= 66; i++) if (!fuente.includes(`RN-${i}`)) faltan.push(`RN-${i}`)
    expect(faltan).toEqual([])
  })

  it('V9: tiene los valores de Trabajos, decididos y provisionales', () => {
    const t = CONFIG.trabajos
    expect([t.maximoOficios, t.recomendacionesPorDia, t.vigenciaDias, t.vigenciaHoyHoras]).toEqual([3, 5, 7, 24])
    expect([t.trabajosParaDejarDeSerNuevo, t.diasParaCalificar, t.reportesParaOcultar]).toEqual([3, 15, 3])
    expect(t.edadMinima).toBe(18)
    const pesos = t.orden.pesos
    expect(pesos.cercania + pesos.estrellas + pesos.respuesta).toBeCloseTo(1)
    // Los municipios cercanos son vecinos en los dos sentidos.
    for (const [m, vecinos] of Object.entries(t.municipiosCercanos))
      for (const v of vecinos) expect(t.municipiosCercanos[v], `${v} → ${m}`).toContain(m)
  })

  it('V10: menciona las RN-67 a RN-88 de La Plaza (P13)', () => {
    const fuente = readFileSync('src/domain/config.ts', 'utf8')
    const faltan: string[] = []
    for (let i = 67; i <= 88; i++) if (!fuente.includes(`RN-${i}`)) faltan.push(`RN-${i}`)
    expect(faltan).toEqual([])
  })

  it('V10: tiene los valores de La Plaza y categorías sin repetir', () => {
    const p = CONFIG.plaza
    expect([p.aprobadasParaConfiable, p.maxActivasMercado, p.diasVigenciaMercado, p.maxAlertasDiaMunicipio]).toEqual([3, 5, 30, 2])
    expect([p.maxCaracteresPublicacion, p.maxCaracteresComentario, p.maxFotos, p.tamanoPagina]).toEqual([3000, 1000, 5, 20])
    const ids = Object.values(p.categorias).flatMap((l) => l.map((c) => c.id))
    expect(new Set(ids).size).toBe(ids.length)
  })
})
