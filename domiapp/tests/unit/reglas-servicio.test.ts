import { describe, expect, it } from 'vitest'
import { CONFIG } from '@/domain/config'
import { calcularTarifa, precioSugerido } from '@/domain/rules/tarifa'
import { TRANSICIONES, enCurso, esFinal, transicionar } from '@/domain/rules/estados'
import { codigoCorrecto, etapaActual, generarCodigos } from '@/domain/rules/codigos'
import { ordenarCandidatos } from '@/domain/rules/asignacion'
import { crearRecorrido, distanciaRutaM, llego, minutosRestantes, posicionEn } from '@/domain/rules/ruta'
import { sumarCalificacion } from '@/domain/rules/calificacion'
import type { EstadoServicio, Prestador, Punto, Servicio } from '@/domain/types'

const CENTRO: Punto = { lat: 5.9322, lng: -73.6156 }
const norte = (m: number): Punto => ({ lat: CENTRO.lat + m / 111_320, lng: CENTRO.lng })

function servicio(estado: EstadoServicio, extra: Partial<Servicio> = {}): Servicio {
  return {
    id: 's-1',
    tipo: 'mandado',
    subtipo: 'paquete',
    clienteId: 'c-1',
    origen: { texto: 'A', punto: CENTRO },
    destino: { texto: 'B', punto: norte(800) },
    fueraDelPueblo: false,
    tarifa: 4000,
    formaPago: 'efectivo',
    codigos: { recogida: '1234', entrega: '5678' },
    estado,
    eventos: [],
    creadoEn: 0,
    ...extra,
  }
}

function prestador(id: string, rol: Prestador['rol'], metros: number, extra: Partial<Prestador> = {}): Prestador {
  return {
    id,
    rol,
    nombre: id,
    celular: '3100000000',
    celularVerificado: true,
    municipioId: 'barbosa',
    estadoCuenta: 'activa',
    creadoEn: 0,
    calificacion: 4.5,
    totalCalificaciones: 1,
    cedula: '1',
    vehiculo: { tipo: rol === 'domiciliario' ? 'moto' : 'camioneta', placa: 'AAA11A', marca: 'X', color: 'Rojo' },
    documentos: [],
    responsable: false,
    totalServicios: 0,
    ubicacion: norte(metros),
    disponibilidad: { activo: true },
    retardo: { minutos: 0 },
    rechazos: { dia: '', cantidad: 0 },
    ...extra,
  }
}

describe('tarifa (RN-09, RN-34, CU-18)', () => {
  it('personas y pedido: mínimo $3.500 en distancias cortas y sube por km', () => {
    expect(calcularTarifa({ tipo: 'personas', distanciaM: 500, fueraDelPueblo: false }).tarifa).toBe(3500)
    expect(calcularTarifa({ tipo: 'pedido', distanciaM: 1500, fueraDelPueblo: false }).tarifa).toBe(3500)
    // 3 km: 1,5 km extra × $700 = $1.050 → $4.550 → redondeo a $5.000
    expect(calcularTarifa({ tipo: 'personas', distanciaM: 3000, fueraDelPueblo: false }).tarifa).toBe(5000)
  })

  it('mandado (paquete) entre $4.000 y $10.000', () => {
    expect(calcularTarifa({ tipo: 'mandado', subtipo: 'paquete', distanciaM: 300, fueraDelPueblo: false }).tarifa).toBe(CONFIG.tarifas.mandadoMin)
    expect(calcularTarifa({ tipo: 'mandado', subtipo: 'paquete', distanciaM: 50_000, fueraDelPueblo: false }).tarifa).toBe(CONFIG.tarifas.mandadoMax)
    const medio = calcularTarifa({ tipo: 'mandado', distanciaM: 4000, fueraDelPueblo: false }).tarifa!
    expect(medio % 500).toBe(0)
    expect(medio).toBeGreaterThan(4000)
  })

  it('fuera del pueblo y acarreo quedan por acordar', () => {
    expect(calcularTarifa({ tipo: 'mandado', distanciaM: 900, fueraDelPueblo: true })).toEqual({ tarifa: null, motivoPorAcordar: 'Fuera del pueblo' })
    const a = calcularTarifa({ tipo: 'acarreo', distanciaM: 900, fueraDelPueblo: false })
    expect(a.tarifa).toBeNull()
    expect(a.motivoPorAcordar).toMatch(/chat/)
    expect(precioSugerido({ tipo: 'acarreo', distanciaM: 900, fueraDelPueblo: false })).toBeGreaterThanOrEqual(CONFIG.tarifas.acarreoDesde)
  })
})

describe('máquina de estados', () => {
  it('permite las transiciones de la tabla y registra el evento', () => {
    const s = servicio('buscando', { prestadorId: 'p-1' })
    transicionar(s, 'en_camino_recoger', 'prestador', 10, 'asignado')
    expect(s.estado).toBe('en_camino_recoger')
    expect(s.eventos).toEqual([{ tipo: 'asignado', en: 10, actor: 'prestador', prestadorId: 'p-1' }])
    transicionar(s, 'buscando', 'prestador', 11, 'cancelado_por_prestador')
    expect(s.estado).toBe('buscando')
  })

  it('prohíbe las demás', () => {
    expect(() => transicionar(servicio('buscando'), 'finalizado', 'prestador', 0, 'x')).toThrow(expect.objectContaining({ codigo: 'no_permitido' }))
    expect(() => transicionar(servicio('finalizado'), 'cancelado', 'cliente', 0, 'x')).toThrow()
    expect(() => transicionar(servicio('en_camino_entregar'), 'buscando', 'prestador', 0, 'x')).toThrow()
    expect(() => transicionar(servicio('programado'), 'en_camino_recoger', 'sistema', 0, 'x')).toThrow()
    for (const f of ['finalizado', 'cancelado', 'archivado'] as const) {
      expect(TRANSICIONES[f]).toEqual([])
      expect(esFinal(f)).toBe(true)
    }
    expect(enCurso('acordando_precio')).toBe(true)
    expect(enCurso('buscando')).toBe(false)
  })
})

describe('códigos (RN-13)', () => {
  it('dos códigos distintos de 4 dígitos', () => {
    for (let i = 0; i < 200; i++) {
      const c = generarCodigos()
      expect(c.recogida).toMatch(/^\d{4}$/)
      expect(c.entrega).toMatch(/^\d{4}$/)
      expect(c.recogida).not.toBe(c.entrega)
    }
    // Aunque el generador repita, salen distintos.
    const c = generarCodigos(() => 0.5)
    expect(c.recogida).not.toBe(c.entrega)
  })

  it('etapa actual y validación', () => {
    expect(etapaActual(servicio('buscando'))).toBeNull()
    const s = servicio('en_camino_recoger')
    expect(etapaActual(s)).toBe('recogida')
    expect(codigoCorrecto(s, '1234')).toBe(true)
    expect(codigoCorrecto(s, '5678')).toBe(false)
    const e = servicio('en_camino_entregar', { recogidaValidadaEn: 1 })
    expect(etapaActual(e)).toBe('entrega')
    expect(codigoCorrecto(e, ' 5678 ')).toBe(true)
    expect(etapaActual({ ...e, entregaValidadaEn: 2 })).toBeNull()
  })
})

describe('asignación (CU-20, RN-11, RN-24, RN-42)', () => {
  const ahora = 1_000_000
  const opciones = { ahora, ocupados: new Set<string>(), bloqueados: [], descartados: [] }

  it('ordena por distancia al origen y deja al final a los que esperan para volver a la fila', () => {
    const lista = [
      prestador('lejos', 'domiciliario', 900),
      prestador('cerca', 'domiciliario', 100),
      prestador('espera', 'domiciliario', 10, { disponibilidad: { activo: true, vuelveALaFilaEn: ahora + 60_000 } }),
      prestador('yaVolvio', 'domiciliario', 500, { disponibilidad: { activo: true, vuelveALaFilaEn: ahora - 1 } }),
    ]
    expect(ordenarCandidatos(servicio('buscando'), lista, opciones).map((p) => p.id)).toEqual(['cerca', 'yaVolvio', 'lejos', 'espera'])
  })

  it('excluye por rol, turno, cuenta, ocupados, rodamiento, bloqueados y descartados', () => {
    const lista = [
      prestador('ok', 'domiciliario', 400),
      prestador('carga', 'conductor_carga', 10),
      prestador('fuera', 'domiciliario', 10, { disponibilidad: { activo: false } }),
      prestador('suspendido', 'domiciliario', 10, { estadoCuenta: 'suspendida', suspendidaHasta: ahora + 1 }),
      prestador('ocupado', 'domiciliario', 10),
      prestador('deuda', 'domiciliario', 10),
      prestador('bloq', 'domiciliario', 10),
      prestador('desc', 'domiciliario', 10),
    ]
    const r = ordenarCandidatos(servicio('buscando'), lista, {
      ahora,
      ocupados: new Set(['ocupado']),
      conRodamientoPendiente: new Set(['deuda']),
      bloqueados: ['bloq'],
      descartados: ['desc'],
    })
    expect(r.map((p) => p.id)).toEqual(['ok'])
    expect(ordenarCandidatos(servicio('buscando', { tipo: 'acarreo' }), lista, opciones).map((p) => p.id)).toEqual(['carga'])
  })
})

describe('ruta simulada', () => {
  it('interpola, cuenta minutos y llega', () => {
    const r = crearRecorrido(CENTRO, norte(2000), 'moto', 0)
    // 2 km × 1,3 = 2,6 km a 25 km/h ≈ 6,24 min
    const d = distanciaRutaM(CENTRO, norte(2000))
    expect(Math.abs(d - 2600)).toBeLessThan(10)
    expect(r.duracionMs).toBe(Math.round(d / (25_000 / 3_600_000)))
    const mitad = posicionEn(r, r.duracionMs / 2)
    expect(mitad.lat).toBeCloseTo((CENTRO.lat + norte(2000).lat) / 2, 6)
    expect(minutosRestantes(r, 0)).toBe(7)
    expect(minutosRestantes(r, r.duracionMs)).toBe(0)
    expect(llego(r, r.duracionMs - 1)).toBe(false)
    expect(llego(r, r.duracionMs)).toBe(true)
    expect(posicionEn(r, r.duracionMs * 5)).toEqual(norte(2000))
    expect(posicionEn(r, -10)).toEqual(CENTRO)
  })

  it('dura al menos un minuto y el camión es más lento que la moto', () => {
    expect(crearRecorrido(CENTRO, norte(5), 'moto', 0).duracionMs).toBe(60_000)
    expect(crearRecorrido(CENTRO, norte(3000), 'camion', 0).duracionMs).toBeGreaterThan(crearRecorrido(CENTRO, norte(3000), 'moto', 0).duracionMs)
  })
})

describe('calificación', () => {
  it('actualiza el promedio', () => {
    expect(sumarCalificacion(4, 1, 5)).toEqual({ calificacion: 4.5, totalCalificaciones: 2 })
    expect(sumarCalificacion(0, 0, 3)).toEqual({ calificacion: 3, totalCalificaciones: 1 })
  })
})
