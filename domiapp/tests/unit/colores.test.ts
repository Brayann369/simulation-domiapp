import { describe, expect, it } from 'vitest'
import { COLORES, contraste, CONTRASTE_MINIMO, legible, NARANJA, paleta } from '@/design/colores'

const BLANCO = '#ffffff'

describe('colores de marca para comparar', () => {
  it('mide el contraste como la WCAG', () => {
    expect(contraste('#000000', BLANCO)).toBeCloseTo(21)
    expect(contraste(BLANCO, BLANCO)).toBe(1)
    expect(contraste(NARANJA, BLANCO)).toBeGreaterThan(4.6)
  })

  it.each(COLORES)('$nombre se lee con texto blanco, y sus tonos oscuros sobre los claros', ({ hex }) => {
    const p = paleta(hex)
    expect(legible(hex)).toBe(hex)
    expect(p[500]).toBe(hex)
    expect(contraste(hex, BLANCO)).toBeGreaterThanOrEqual(CONTRASTE_MINIMO)
    expect(contraste(p[700], p[50])).toBeGreaterThanOrEqual(CONTRASTE_MINIMO)
    expect(contraste(p[700], p[100])).toBeGreaterThanOrEqual(CONTRASTE_MINIMO)
  })

  it.each(['#ffffff', '#ffee00', '#7fffd4'])('%s es muy claro: lo oscurece lo justo', (hex) => {
    const r = contraste(legible(hex), BLANCO)
    expect(r).toBeGreaterThanOrEqual(CONTRASTE_MINIMO)
    expect(r).toBeLessThan(5)
  })
})
