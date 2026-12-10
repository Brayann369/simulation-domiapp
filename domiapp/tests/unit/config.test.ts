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
})
