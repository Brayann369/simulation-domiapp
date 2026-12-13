// V10, La Plaza, Fase 4: reglas puras de alertas y fijadas (RN-75, RN-76), reportes (RN-86), premio en
// el rodamiento y verificación de cuentas (CU-110).
import { describe, expect, it } from 'vitest'
import { CONFIG, TIEMPO } from '@/domain/config'
import {
  alertasDelDia,
  errorFijar,
  errorUrgente,
  fijadaADesplazar,
  fijadaHastaUrgente,
  hayCupoAlerta,
  puedeFijar,
  puedeMarcarUrgente,
} from '@/domain/rules/plaza/alertas'
import { errorCambiarRol, errorVerificar } from '@/domain/rules/plaza/cuentas'
import {
  CREDITO_ANONIMO,
  creditoReporte,
  errorReporte,
  errorRevisarReporte,
  premiosDelDia,
  puedeReportar,
  reportesDelDia,
  reportesRestantes,
} from '@/domain/rules/plaza/reportes'
import { calcularRodamiento } from '@/domain/rules/rodamiento'
import type { PublicacionPlaza, ReportePlaza } from '@/domain/types'

const P = CONFIG.plaza
// Mediodía de un día cualquiera, para no cruzar la medianoche al sumar horas.
const T = new Date(2026, 11, 10, 12, 0, 0).getTime()

type Fijable = Pick<PublicacionPlaza, 'id' | 'estado' | 'municipioId' | 'seccion' | 'fijadaHasta' | 'urgente' | 'publicadaEn'>
const pub = (id: string, extra: Partial<Fijable> = {}): Fijable => ({
  id,
  estado: 'publicada',
  municipioId: 'barbosa',
  seccion: 'noticia',
  urgente: false,
  publicadaEn: T - TIEMPO.HORA,
  ...extra,
})

describe('RN-75: alertas por municipio al día', () => {
  it('cuenta solo las del día y el municipio', () => {
    const pubs = [
      { municipioId: 'barbosa', alertaEnviadaEn: T - TIEMPO.HORA },
      { municipioId: 'barbosa', alertaEnviadaEn: T - TIEMPO.DIA }, // ayer
      { municipioId: 'velez', alertaEnviadaEn: T },
      { municipioId: 'barbosa' }, // urgente sin alerta
    ]
    expect(alertasDelDia(pubs, 'barbosa', T)).toBe(1)
    expect(hayCupoAlerta(pubs, 'barbosa', T)).toBe(true)
  })

  it(`con ${P.maxAlertasDiaMunicipio} hoy ya no hay cupo; al día siguiente sí`, () => {
    const pubs = Array.from({ length: P.maxAlertasDiaMunicipio }, () => ({ municipioId: 'barbosa', alertaEnviadaEn: T }))
    expect(hayCupoAlerta(pubs, 'barbosa', T)).toBe(false)
    expect(hayCupoAlerta(pubs, 'barbosa', T + TIEMPO.DIA)).toBe(true)
  })

  it('una urgente queda fijada 6 horas, o más si ya lo estaba por más tiempo', () => {
    expect(fijadaHastaUrgente(undefined, T)).toBe(T + P.horasFijadaUrgente * TIEMPO.HORA)
    expect(fijadaHastaUrgente(T + 24 * TIEMPO.HORA, T)).toBe(T + 24 * TIEMPO.HORA)
  })

  it('marcan urgente la entidad oficial y el administrador; el reportero y el moderador no', () => {
    expect(puedeMarcarUrgente({ verificacion: 'entidad', rol: 'usuario' })).toBe(true)
    expect(puedeMarcarUrgente({ verificacion: 'ninguna', rol: 'admin' })).toBe(true)
    expect(puedeMarcarUrgente({ verificacion: 'reportero', rol: 'usuario' })).toBe(false)
    expect(puedeMarcarUrgente({ verificacion: 'ninguna', rol: 'moderador' })).toBe(false)
  })

  it('solo una noticia publicada que todavía no es urgente', () => {
    expect(errorUrgente({ seccion: 'noticia', estado: 'publicada', urgente: false })).toBeNull()
    expect(errorUrgente({ seccion: 'comunidad', estado: 'publicada', urgente: false })).toMatch(/noticia/)
    expect(errorUrgente({ seccion: 'noticia', estado: 'pendiente', urgente: false })).toMatch(/está en La Plaza/)
    expect(errorUrgente({ seccion: 'noticia', estado: 'publicada', urgente: true })).toMatch(/ya es urgente/)
  })
})

describe('RN-76: máximo 3 fijadas por pestaña y municipio', () => {
  const fijada = (id: string, horas: number, extra: Partial<Fijable> = {}) => pub(id, { fijadaHasta: T + horas * TIEMPO.HORA, ...extra })

  it('solo fija el administrador', () => {
    expect(puedeFijar({ rol: 'admin' })).toBe(true)
    expect(puedeFijar({ rol: 'moderador' })).toBe(false)
  })

  it('con 3 vigentes no deja fijar otra; las vencidas y las de otra pestaña o municipio no cuentan', () => {
    const tres = [fijada('a', 1), fijada('b', 2), fijada('c', 3)]
    expect(errorFijar(tres, pub('d'), 24, T)).toMatch(/Ya hay 3 fijadas/)
    const otras = [fijada('a', 1), fijada('b', 2), fijada('c', -1), fijada('e', 5, { seccion: 'comunidad' }), fijada('f', 5, { municipioId: 'velez' })]
    expect(errorFijar(otras, pub('d'), 24, T)).toBeNull()
  })

  it('volver a fijar una que ya está fijada (para cambiar la hora) sí se puede', () => {
    const tres = [fijada('a', 1), fijada('b', 2), fijada('c', 3)]
    expect(errorFijar(tres, tres[0]!, 48, T)).toBeNull()
  })

  it('pide horas válidas y una publicación en La Plaza', () => {
    expect(errorFijar([], pub('d'), 0, T)).toMatch(/horas/)
    expect(errorFijar([], pub('d', { estado: 'pendiente' }), 24, T)).toMatch(/está en La Plaza/)
  })

  it('una urgente siempre se fija: desplaza la no urgente que vence primero', () => {
    const tres = [fijada('a', 5, { urgente: true }), fijada('b', 9), fijada('c', 2)]
    expect(fijadaADesplazar(tres, pub('nueva'), T)).toBe('c')
    expect(fijadaADesplazar(tres.slice(0, 2), pub('nueva'), T)).toBeUndefined()
  })

  it('si todas son urgentes, desplaza la que vence primero', () => {
    const tres = [fijada('a', 5, { urgente: true }), fijada('b', 1, { urgente: true }), fijada('c', 3, { urgente: true })]
    expect(fijadaADesplazar(tres, pub('nueva'), T)).toBe('b')
  })
})

describe('CU-104 y RN-86: reportes del domiciliario', () => {
  const r = (extra: Partial<ReportePlaza>): ReportePlaza => ({
    id: 'r',
    domiciliarioId: 'p-01',
    municipioId: 'barbosa',
    texto: 'Choque',
    fotos: [],
    punto: { lat: 0, lng: 0 },
    mostrarNombre: false,
    estado: 'nuevo',
    premioAplicado: false,
    creadoEn: T,
    ...extra,
  })

  it('solo los domiciliarios', () => {
    expect(puedeReportar('domiciliario')).toBe(true)
    expect(puedeReportar('conductor_carga')).toBe(false)
    expect(puedeReportar('cliente')).toBe(false)
  })

  it(`cuenta los de hoy en cualquier estado; quedan ${P.maxReportesDiaDomiciliario} al día`, () => {
    const lista = [r({}), r({ estado: 'descartado' }), r({ creadoEn: T - TIEMPO.DIA }), r({ domiciliarioId: 'p-02' })]
    expect(reportesDelDia(lista, 'p-01', T)).toBe(2)
    expect(reportesRestantes(2)).toBe(P.maxReportesDiaDomiciliario - 2)
    expect(reportesRestantes(P.maxReportesDiaDomiciliario + 1)).toBe(0)
  })

  it('una línea y de 1 a 3 fotos', () => {
    expect(errorReporte({ texto: 'Choque en el parque', fotos: 1 })).toBeNull()
    expect(errorReporte({ texto: 'ya', fotos: 1 })).toMatch(/una línea/)
    expect(errorReporte({ texto: 'x'.repeat(P.maxCaracteresReporte + 1), fotos: 1 })).toMatch(/Máximo/)
    expect(errorReporte({ texto: 'Choque\nen el parque', fotos: 1 })).toMatch(/sola línea/)
    expect(errorReporte({ texto: 'Choque en el parque', fotos: 0 })).toMatch(/al menos una foto/)
    expect(errorReporte({ texto: 'Choque en el parque', fotos: P.maxFotosReporte + 1 })).toMatch(/Máximo 3 fotos/)
  })

  it('el crédito lleva el nombre solo si el domiciliario lo eligió', () => {
    expect(creditoReporte(false, 'Carlos Ruiz')).toBe(CREDITO_ANONIMO)
    expect(creditoReporte(true, 'Carlos Ruiz')).toBe('Reportado por Carlos Ruiz, domiciliario DomiApp')
    expect(creditoReporte(true, '  ')).toBe(CREDITO_ANONIMO)
  })

  it('solo se revisa uno nuevo', () => {
    expect(errorRevisarReporte({ estado: 'nuevo' })).toBeNull()
    expect(errorRevisarReporte({ estado: 'publicado' })).toMatch(/ya se revisó/)
  })

  it('el premio cuenta solo los publicados ese día (por el día en que se publicaron)', () => {
    const dia = '2026-12-10'
    const lista = [
      r({ estado: 'publicado', premioAplicado: true, revisadoEn: T }),
      r({ estado: 'publicado', premioAplicado: true, creadoEn: T - TIEMPO.DIA, revisadoEn: T }), // enviado ayer, publicado hoy
      r({ estado: 'publicado', premioAplicado: true, revisadoEn: T + TIEMPO.DIA }), // mañana
      r({ estado: 'descartado', revisadoEn: T }),
      r({ estado: 'nuevo' }),
    ]
    expect(premiosDelDia(lista, 'p-01', dia)).toBe(2)
  })
})

describe('RN-86: el premio se descuenta del rodamiento (decisión del usuario)', () => {
  const base = { servicios: 0, rutasCompartidas: 0, cancelacionesCliente: 0, periodoGratis: false, aFavorAnterior: 0 }

  it(`${P.premioReportePesos} pesos por reporte publicado, restados de la comisión`, () => {
    const c = calcularRodamiento({ ...base, servicios: 10, premiosReporte: 2 })
    expect(c).toMatchObject({ comision: 10 * CONFIG.comision.porServicio, premio: 2 * P.premioReportePesos })
    expect(c.aPagar).toBe(Math.max(0, 10 * CONFIG.comision.porServicio - 2 * P.premioReportePesos))
  })

  it('lo que sobra del premio queda a favor (también en el periodo gratis)', () => {
    const c = calcularRodamiento({ ...base, servicios: 1, periodoGratis: true, premiosReporte: 1 })
    expect(c).toMatchObject({ comision: 0, premio: P.premioReportePesos, aPagar: 0, aFavor: P.premioReportePesos })
  })

  it('sin reportes no cambia nada', () => {
    expect(calcularRodamiento({ ...base, servicios: 3 }).premio).toBe(0)
  })
})

describe('CU-110: verificar cuentas y cambiar roles', () => {
  it('solo el administrador', () => {
    expect(errorVerificar('moderador', 'reportero', undefined, false)).toMatch(/administrador/)
    expect(errorCambiarRol('moderador', 'moderador', false)).toMatch(/administrador/)
  })

  it('la entidad lleva nombre; la insignia de negocio es para negocios', () => {
    expect(errorVerificar('admin', 'entidad', '', false)).toMatch(/nombre de la entidad/)
    expect(errorVerificar('admin', 'entidad', 'Bomberos Barbosa', false)).toBeNull()
    expect(errorVerificar('admin', 'negocio', undefined, false)).toMatch(/negocios/)
    expect(errorVerificar('admin', 'reportero', undefined, true)).toMatch(/solo lleva/)
    expect(errorVerificar('admin', 'negocio', undefined, true)).toBeNull()
    expect(errorVerificar('admin', 'ninguna', undefined, false)).toBeNull()
  })

  it('no cambia su propio rol', () => {
    expect(errorCambiarRol('admin', 'usuario', true)).toMatch(/propio rol/)
    expect(errorCambiarRol('admin', 'moderador', false)).toBeNull()
  })
})
