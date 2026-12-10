import { describe, expect, it } from 'vitest'
import { celularSchema, cedulaSchema, errorDe, nombreSchema, placaValida } from '@/domain/rules/validacion'
import { distanciaM, fueraDelCasco } from '@/domain/rules/geo'
import { MUNICIPIOS } from '@/mock/seed'

describe('validaciones', () => {
  it('celular colombiano', () => {
    expect(errorDe(celularSchema, '300 111 2233')).toBeNull()
    expect(errorDe(celularSchema, '6011112233')).not.toBeNull()
    expect(errorDe(celularSchema, '30011122')).not.toBeNull()
  })
  it('nombre con apellido', () => {
    expect(errorDe(nombreSchema, 'Laura')).not.toBeNull()
    expect(errorDe(nombreSchema, 'Laura Gómez')).toBeNull()
  })
  it('cédula', () => {
    expect(errorDe(cedulaSchema, '1.098.765.432')).toBeNull()
    expect(errorDe(cedulaSchema, '123')).not.toBeNull()
  })
  it('placas de carro y moto', () => {
    expect(placaValida('carro', 'abc-123')).toBe(true)
    expect(placaValida('carro', 'ABC12D')).toBe(false)
    expect(placaValida('moto', 'ABC12D')).toBe(true)
    expect(placaValida('moto', 'ABC123')).toBe(false)
  })
})

describe('geo', () => {
  const barbosa = MUNICIPIOS[0]!
  it('distancia de un grado de latitud ≈ 111 km', () => {
    expect(distanciaM({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeGreaterThan(110_000)
  })
  it('el centro está dentro del casco y Vélez fuera', () => {
    expect(fueraDelCasco(barbosa.centro, barbosa)).toBe(false)
    expect(fueraDelCasco(MUNICIPIOS[2]!.centro, barbosa)).toBe(true)
  })
})
