// V10, La Plaza, Fase 5: reglas puras del Mercado. Límites (RN-72, RN-74), vencimiento y aviso
// (RN-73), "Pedir que me lo traigan" (CU-102) y privacidad de la dirección del vendedor (RN-88).
import { describe, expect, it } from 'vitest'
import { CONFIG, TIEMPO } from '@/domain/config'
import { claveDia } from '@/domain/rules/rodamiento'
import {
  activasEnMercado,
  cuentaComoActiva,
  debeAvisarVencimiento,
  diasParaVencer,
  errorLimiteActivas,
  errorPedirRecogida,
  errorPromocion,
  esPromocion,
  haVencido,
  lugarDelVendedor,
  maxActivasMercado,
  promocionesDelDia,
  puedePedirDomicilio,
  puntoAproximado,
  recogidaEnCurso,
  TEXTO_DONDE_VENDEDOR,
  veDireccionVendedor,
} from '@/domain/rules/plaza/mercado'
import type { AutorPlaza, EstadoPublicacionPlaza, PublicacionPlaza, SeccionPlaza } from '@/domain/types'

const P = CONFIG.plaza
const T0 = new Date(2026, 11, 10, 9, 0).getTime()
const ANA: AutorPlaza = { tipo: 'usuario', id: 'ana' }
const PAN: AutorPlaza = { tipo: 'negocio', id: 'n-pan' }

let n = 0
function pub(o: Partial<PublicacionPlaza> & { estado?: EstadoPublicacionPlaza; seccion?: SeccionPlaza } = {}): PublicacionPlaza {
  n++
  return {
    id: `p${n}`,
    autor: ANA,
    municipioId: 'barbosa',
    seccion: 'mercado',
    categoria: 'otros',
    titulo: 'Bicicleta',
    texto: 'Bicicleta en buen estado',
    precio: 100_000,
    estado: 'publicada',
    urgente: false,
    medios: [],
    totalComentarios: 0,
    totalMeGusta: 0,
    totalDenuncias: 0,
    creadaEn: T0,
    publicadaEn: T0,
    venceEn: T0 + P.diasVigenciaMercado * TIEMPO.DIA,
    ...o,
  }
}

describe('RN-72: publicaciones activas en el Mercado', () => {
  it('cuentan las pendientes y las publicadas del Mercado, no las demás', () => {
    expect(cuentaComoActiva(pub({ estado: 'pendiente' }))).toBe(true)
    expect(cuentaComoActiva(pub())).toBe(true)
    for (const estado of ['vendida', 'vencida', 'eliminada', 'rechazada', 'oculta'] as const) expect(cuentaComoActiva(pub({ estado }))).toBe(false)
    expect(cuentaComoActiva(pub({ seccion: 'comunidad' }))).toBe(false)
  })

  it('5 para un usuario y 10 para un negocio verificado', () => {
    expect(maxActivasMercado({ verificacion: 'ninguna' })).toBe(P.maxActivasMercado)
    expect(maxActivasMercado({ verificacion: 'entidad' })).toBe(P.maxActivasMercado)
    expect(maxActivasMercado({ verificacion: 'negocio' })).toBe(P.maxActivasMercadoNegocio)
  })

  it('con 4 activas cabe otra; con 5 sugiere marcar alguna como vendida', () => {
    const otras = [pub({ autor: PAN }), pub({ estado: 'vendida' }), pub({ estado: 'vencida' })]
    const cuatro = [...Array.from({ length: P.maxActivasMercado - 1 }, () => pub()), ...otras]
    expect(activasEnMercado(cuatro, ANA)).toBe(P.maxActivasMercado - 1)
    expect(errorLimiteActivas(cuatro, ANA, { verificacion: 'ninguna' })).toBeNull()
    const cinco = [...cuatro, pub({ estado: 'pendiente' })]
    expect(errorLimiteActivas(cinco, ANA, { verificacion: 'ninguna' })).toMatch(/vendida/)
  })

  it('el negocio verificado llega a 10', () => {
    const nueve = Array.from({ length: P.maxActivasMercadoNegocio - 1 }, () => pub({ autor: PAN }))
    expect(errorLimiteActivas(nueve, PAN, { verificacion: 'negocio' })).toBeNull()
    expect(errorLimiteActivas([...nueve, pub({ autor: PAN })], PAN, { verificacion: 'negocio' })).not.toBeNull()
  })
})

describe('RN-74: una promoción al día por negocio', () => {
  const promo = (creadaEn: number, autor = PAN) => pub({ autor, seccion: 'comunidad', categoria: 'promociones', creadaEn, precio: undefined, titulo: undefined })

  it('es promoción la categoría Promociones de Comunidad', () => {
    expect(esPromocion(promo(T0))).toBe(true)
    expect(esPromocion(pub({ seccion: 'comunidad', categoria: 'eventos' }))).toBe(false)
  })

  it('cuenta las de ese día (aunque las haya eliminado) y no las de otros negocios ni las de ayer', () => {
    const lista = [promo(T0 - TIEMPO.DIA), promo(T0, { tipo: 'negocio', id: 'n-otro' })]
    expect(promocionesDelDia(lista, PAN, claveDia(T0))).toBe(0)
    expect(errorPromocion(lista, PAN, T0)).toBeNull()
    const conUna = [...lista, { ...promo(T0 + TIEMPO.HORA), estado: 'eliminada' as const }]
    expect(promocionesDelDia(conUna, PAN, claveDia(T0))).toBe(1)
    expect(errorPromocion(conUna, PAN, T0 + 2 * TIEMPO.HORA)).toMatch(/Mañana/)
    expect(errorPromocion(conUna, PAN, T0 + TIEMPO.DIA)).toBeNull()
  })
})

describe('RN-73: vencimiento y aviso 3 días antes', () => {
  const vence = T0 + P.diasVigenciaMercado * TIEMPO.DIA

  it('avisa desde 3 días antes, una sola vez y solo si sigue publicada', () => {
    const p = pub()
    expect(debeAvisarVencimiento(p, vence - P.diasAvisoVencimiento * TIEMPO.DIA - 1)).toBe(false)
    expect(debeAvisarVencimiento(p, vence - P.diasAvisoVencimiento * TIEMPO.DIA)).toBe(true)
    expect(debeAvisarVencimiento({ ...p, avisoVencimientoEn: vence - TIEMPO.DIA }, vence - TIEMPO.HORA)).toBe(false)
    expect(debeAvisarVencimiento({ ...p, estado: 'vendida' }, vence - TIEMPO.HORA)).toBe(false)
    expect(debeAvisarVencimiento(p, vence)).toBe(false)
  })

  it('vence al cumplir 30 días; Comunidad no vence', () => {
    expect(haVencido(pub(), vence - 1)).toBe(false)
    expect(haVencido(pub(), vence)).toBe(true)
    expect(haVencido(pub({ seccion: 'comunidad' }), vence + TIEMPO.DIA)).toBe(false)
    expect(haVencido(pub({ estado: 'vendida' }), vence + TIEMPO.DIA)).toBe(false)
  })

  it('cuenta los días que faltan hacia arriba', () => {
    expect(diasParaVencer(vence, vence - 3 * TIEMPO.DIA)).toBe(3)
    expect(diasParaVencer(vence, vence - 2.5 * TIEMPO.DIA)).toBe(3)
    expect(diasParaVencer(vence, vence + TIEMPO.HORA)).toBe(0)
  })
})

describe('CU-102: pedir que me lo traigan', () => {
  it('solo publicaciones publicadas del Mercado, de otro usuario', () => {
    expect(errorPedirRecogida(pub(), 'luis')).toBeNull()
    expect(errorPedirRecogida(pub(), 'ana')).toMatch(/propia/)
    expect(errorPedirRecogida(pub({ estado: 'vendida' }), 'luis')).toMatch(/disponible/)
    expect(errorPedirRecogida(pub({ seccion: 'comunidad' }), 'luis')).toMatch(/Mercado/)
    expect(errorPedirRecogida(pub({ autor: PAN }), 'luis')).toMatch(/tienda/)
  })

  it('sigue en curso mientras espera al vendedor o está confirmada sin mandado', () => {
    expect(recogidaEnCurso({ estado: 'esperando_vendedor' })).toBe(true)
    expect(recogidaEnCurso({ estado: 'confirmada' })).toBe(true)
    expect(recogidaEnCurso({ estado: 'confirmada', servicioId: 's1' })).toBe(false)
    expect(recogidaEnCurso({ estado: 'rechazada' })).toBe(false)
    expect(puedePedirDomicilio({ estado: 'confirmada' })).toBe(true)
    expect(puedePedirDomicilio({ estado: 'confirmada', servicioId: 's1' })).toBe(false)
    expect(puedePedirDomicilio({ estado: 'esperando_vendedor' })).toBe(false)
  })
})

describe('RN-88: la dirección del vendedor', () => {
  const casa = { texto: 'Calle 9 # 7-34', referencia: { texto: 'Casa esquinera azul' }, punto: { lat: 5.932_123_4, lng: -73.616_987_6 } }

  it('solo la ven el vendedor y el domiciliario asignado', () => {
    expect(veDireccionVendedor('vendedor')).toBe(true)
    expect(veDireccionVendedor('asignado')).toBe(true)
    expect(veDireccionVendedor('comprador')).toBe(false)
    expect(veDireccionVendedor('candidato')).toBe(false)
    expect(lugarDelVendedor(casa, 'asignado')).toEqual(casa)
  })

  it('el comprador y los candidatos reciben un texto fijo y el punto aproximado, sin referencia', () => {
    for (const quien of ['comprador', 'candidato'] as const) {
      const l = lugarDelVendedor(casa, quien)
      expect(l.texto).toBe(TEXTO_DONDE_VENDEDOR)
      expect(l.referencia).toBeUndefined()
      expect(l.punto).toEqual({ lat: 5.932, lng: -73.617 })
      expect(JSON.stringify(l)).not.toMatch(/Calle 9|esquinera/)
    }
  })

  it('el punto aproximado queda a menos de 100 m del real', () => {
    const a = puntoAproximado(casa.punto)
    const metros = Math.hypot((a.lat - casa.punto.lat) * 111_000, (a.lng - casa.punto.lng) * 111_000)
    expect(metros).toBeLessThan(100)
  })
})
