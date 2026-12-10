// V8: reglas puras de moderación y casos que faltaban para la cobertura de domain/rules.
import { describe, expect, it } from 'vitest'
import {
  abreCaso,
  CATEGORIAS_QUEJA,
  claveMes,
  diaCorto,
  enEvaluacion,
  errorQueja,
  etiquetaCliente,
  etiquetaPrestador,
  llegaAlMaximo,
  mismoMes,
  NOMBRE_CATEGORIA,
  quejasDelMes,
} from '@/domain/rules/moderacion'
import {
  correoOpcionalSchema,
  enmascararCelular,
  errorDe,
  formatearCelular,
  formatoPlacaEjemplo,
  normalizarPlaca,
} from '@/domain/rules/validacion'
import { formatearDistancia } from '@/domain/rules/geo'
import { ordenarCandidatos, ordenarResponsables, type OpcionesAsignacion } from '@/domain/rules/asignacion'
import type { Prestador } from '@/domain/types'

const DIC_5 = new Date(2026, 11, 5, 10, 0).getTime()
const DIC_31 = new Date(2026, 11, 31, 23, 0).getTime()
const ENE_1 = new Date(2027, 0, 1, 0, 30).getTime()

describe('V8: reglas de moderación', () => {
  it('mes del reloj simulado y quejas del mes (RN-25)', () => {
    expect(claveMes(DIC_5)).toBe('2026-12')
    expect(mismoMes(DIC_5, DIC_31)).toBe(true)
    expect(mismoMes(DIC_31, ENE_1)).toBe(false)
    const quejas = [{ en: DIC_5 }, { en: DIC_31 }, { en: ENE_1 }]
    expect(quejasDelMes(quejas, DIC_5)).toHaveLength(2)
    expect(quejasDelMes(quejas, ENE_1)).toHaveLength(1)
  })

  it('evaluación al llegar a 6 quejas, avisando una sola vez', () => {
    expect(enEvaluacion(5)).toBe(false)
    expect(enEvaluacion(6)).toBe(true)
    expect(llegaAlMaximo(5, 6)).toBe(true)
    expect(llegaAlMaximo(6, 7)).toBe(false)
    expect(llegaAlMaximo(3, 4)).toBe(false)
  })

  it('solo seguridad y cobro abren caso (CU-61)', () => {
    expect(CATEGORIAS_QUEJA.filter(abreCaso)).toEqual(['cobro', 'seguridad'])
    expect(NOMBRE_CATEGORIA.no_pago).toBe('No pagó')
  })

  it('valida la queja (CU-58)', () => {
    expect(errorQueja({ categoria: 'trato', descripcion: 'Me trató muy mal en la entrega' })).toBeNull()
    expect(errorQueja({ categoria: 'inventada', descripcion: 'Me trató muy mal en la entrega' })).toMatch(/categoría/)
    expect(errorQueja({ categoria: 'trato', descripcion: '   corto  ' })).toMatch(/mínimo/)
    expect(errorQueja({ categoria: 'trato', descripcion: 'x'.repeat(1001) })).toMatch(/larga/)
  })

  it('etiquetas sin datos del prestador ni del cliente (RN-23)', () => {
    expect(diaCorto(DIC_5)).toBe('5 dic')
    expect(etiquetaPrestador('domiciliario', DIC_5)).toBe('Tu domiciliario del 5 dic')
    expect(etiquetaPrestador('conductor_carga', ENE_1)).toBe('Tu conductor del 1 ene')
    expect(etiquetaCliente(DIC_5)).toBe('Cliente de tu servicio del 5 dic')
  })
})

describe('V8: casos restantes de validación, geo y asignación', () => {
  it('correo, placas y celulares', () => {
    expect(errorDe(correoOpcionalSchema, '')).toBeNull()
    expect(errorDe(correoOpcionalSchema, 'ana@correo.co')).toBeNull()
    expect(errorDe(correoOpcionalSchema, 'ana@')).not.toBeNull()
    expect(normalizarPlaca('abc-12d')).toBe('ABC12D')
    expect(formatoPlacaEjemplo('moto')).toBe('ABC12D')
    expect(formatoPlacaEjemplo('camion')).toBe('ABC123')
    expect(formatearCelular('3001112233')).toBe('300 111 2233')
    expect(formatearCelular('123')).toBe('123')
    expect(enmascararCelular('3001112233')).toBe('300 *** 2233')
    expect(enmascararCelular('12')).toBe('12')
  })

  it('distancias legibles', () => {
    expect(formatearDistancia(347)).toBe('350 m')
    expect(formatearDistancia(1520)).toBe('1,5 km')
  })

  it('un bloqueado nunca está entre los candidatos ni los responsables (RN-24)', () => {
    const base = (id: string, norte: number): Prestador =>
      ({
        id,
        rol: 'domiciliario',
        estadoCuenta: 'activa',
        responsable: true,
        calificacion: 4.9,
        ubicacion: { lat: 5.9322 + norte / 111_320, lng: -73.6156 },
        disponibilidad: { activo: true },
      }) as Prestador
    const prestadores = [base('p-a', 100), base('p-b', 300)]
    const o: OpcionesAsignacion = { ahora: 0, ocupados: new Set(), bloqueados: ['p-a'], descartados: [] }
    const origen = { texto: 'Parque', punto: { lat: 5.9322, lng: -73.6156 } }
    expect(ordenarCandidatos({ tipo: 'mandado', origen }, prestadores, o).map((p) => p.id)).toEqual(['p-b'])
    expect(ordenarResponsables(origen.punto, prestadores, o).map((p) => p.id)).toEqual(['p-b'])
    expect(ordenarCandidatos({ tipo: 'mandado', origen }, prestadores, { ...o, bloqueados: [] }).map((p) => p.id)).toEqual(['p-a', 'p-b'])
  })
})
