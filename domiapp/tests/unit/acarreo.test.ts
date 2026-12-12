// "Acarreo", Diseño 2: vehículo que ordena la búsqueda, carga explicada con texto, foto, video o audio,
// descarga opcional, resumen en el chat y conductor que se retira sin castigo.
import { beforeEach, describe, expect, it } from 'vitest'
import { api, type SolicitudServicio } from '@/api'
import { ajusteVehiculo, avisoOtroVehiculo, cargaExplicada, conCargaDetallada, resumenDeAcarreo } from '@/domain/rules/acarreo'
import { normalizarTrayecto } from '@/domain/rules/llevarme'
import { esPrestador, type Punto, type Servicio } from '@/domain/types'
import { ahora } from '@/mock/clock'
import { DB_VERSION, leer, migrarDesdeV7, mutar } from '@/mock/db'
import { avanzarBusquedas } from '@/mock/server/servicios'
import { baseLimpia, otroTelefono } from './preparar'

const CENTRO: Punto = { lat: 5.9322, lng: -73.6156 }
const cerca = (norte: number): Punto => ({ lat: CENTRO.lat + norte / 111_320, lng: CENTRO.lng })
const AUDIO = { id: 'arch-a', segundos: 8 }
const CASA = { texto: 'Vereda El Hatillo, casa amarilla', punto: cerca(9_999), sinPunto: true, referencia: { texto: 'Después del puente, a la izquierda' } }
const BODEGA = { texto: 'Calle 5 # 3-20', punto: cerca(900) }

const DISENO_1: SolicitudServicio = {
  tipo: 'acarreo',
  origen: { texto: 'Casa', punto: cerca(0) },
  destino: BODEGA,
  formaPago: 'efectivo',
  descripcion: 'Nevera',
  carga: { descripcion: 'Nevera', cantidad: '1', tamano: 'mediano' },
}
/** Lo mínimo del Diseño 2: dónde se carga y algo que explique la carga. */
const DETALLADO: SolicitudServicio = {
  tipo: 'acarreo',
  origen: CASA,
  destino: CASA,
  destinoPorDefinir: true,
  formaPago: 'directo',
  carga: { descripcion: '', vehiculo: 'no_se', referencia: { foto: 'data:carga' } },
}

const servicio = (id: string): Servicio => leer().servicios.find((s) => s.id === id)!
async function como(id: string) {
  otroTelefono()
  await api.auth.entrarComoDemo(id)
}
async function pedir(sol: SolicitudServicio): Promise<string> {
  await como('c-verificado')
  const v = await api.servicios.solicitar(sol)
  avanzarBusquedas()
  return v.servicio.id
}
/** Activa solo estos conductores, todos a la misma distancia. */
function activos(...ids: string[]) {
  mutar((db) => {
    for (const p of db.usuarios.filter(esPrestador)) {
      p.rechazos = { dia: '', cantidad: 0 }
      const activo = ids.includes(p.id)
      p.disponibilidad = activo ? { activo: true, desde: ahora(), serviciosTurno: 0 } : { activo: false }
      p.ubicacion = cerca(-300)
    }
  })
}

beforeEach(() => {
  baseLimpia()
  activos('k-01', 'k-03', 'k-04')
})

describe('reglas del acarreo detallado', () => {
  it('solo los pedidos con vehículo son del Diseño 2', () => {
    expect(conCargaDetallada(DISENO_1)).toBe(false)
    expect(conCargaDetallada(DETALLADO)).toBe(true)
  })

  it('la carga se explica con texto, foto, video o audio', () => {
    expect(cargaExplicada({ descripcion: '  ' })).toBe(false)
    expect(cargaExplicada({ descripcion: '', referencia: { texto: ' ' } })).toBe(false)
    expect(cargaExplicada({ descripcion: 'Nevera' })).toBe(true)
    expect(cargaExplicada({ descripcion: '', referencia: { audio: AUDIO } })).toBe(true)
  })

  it('primero el vehículo pedido, luego los más grandes y al final los más pequeños; "No sé" no ordena', () => {
    const orden = (['motocarro_carga', 'camioneta', 'camion', 'camion_grande'] as const).map((t) => ajusteVehiculo(t, 'camion'))
    expect(orden[2]).toBe(0)
    expect(orden[3]).toBeLessThan(orden[1]!)
    expect(orden[1]).toBeLessThan(orden[0]!)
    expect(ajusteVehiculo('motocarro_carga', 'no_se')).toBe(0)
    expect(ajusteVehiculo('camion_grande', undefined)).toBe(0)
  })

  it('avisa si va otro vehículo, y no si pidió consejo', () => {
    expect(avisoOtroVehiculo('camion', 'camion_grande')).toBe('Pediste turbo sencilla, pero no había. Va uno más grande: camión.')
    expect(avisoOtroVehiculo('camion', 'camion')).toBeNull()
    expect(avisoOtroVehiculo('no_se', 'camioneta')).toBeNull()
  })

  it('sin descarga, el destino queda "donde diga el cliente" con el punto de carga; el Diseño 1 no cambia', () => {
    const n = normalizarTrayecto(DETALLADO, CENTRO)
    expect(n.destino).toEqual({ texto: 'Donde diga el cliente', punto: CENTRO })
    expect(n.origen).toMatchObject({ sinPunto: true, referencia: { texto: 'Después del puente, a la izquierda' } })
    expect(normalizarTrayecto(DISENO_1, CENTRO)).toEqual({ ...DISENO_1, destinoPorDefinir: undefined, viajero: undefined, moto: undefined, paquete: undefined, preferenciasCompra: undefined })
  })

  it('el resumen del chat dice qué es, el vehículo, dónde se carga y que la descarga se acuerda', () => {
    const s = { ...normalizarTrayecto(DETALLADO, CENTRO), destinoPorDefinir: true, notas: 'Segundo piso' } as unknown as Servicio
    expect(resumenDeAcarreo(s, { descripcion: 'Nevera', vehiculo: 'camioneta', referencia: { foto: 'x' } })).toBe(
      [
        'Carga: Nevera (también mandé foto)',
        'Vehículo: Camioneta de estacas',
        'Carga en: Vereda El Hatillo, casa amarilla (no está en el mapa)',
        'Referencia de la carga: Después del puente, a la izquierda',
        'Descarga en: lo acordamos por aquí',
        'Notas: Segundo piso',
      ].join('\n'),
    )
  })
})

describe('pedir un acarreo detallado', () => {
  it('sin descarga ni texto: precio por acordar, pago directo y la foto como carga', async () => {
    await como('c-verificado')
    const c = await api.servicios.cotizar(DETALLADO)
    expect(c).toMatchObject({ tarifa: null, vehiculosCarga: { motocarro_carga: 1, camioneta: 1, camion: 0, camion_grande: 1 } })
    expect(c.tarifaBase).toBeUndefined()
    const id = await pedir(DETALLADO)
    expect(servicio(id)).toMatchObject({
      destinoPorDefinir: true,
      destino: { texto: 'Donde diga el cliente' },
      formaPago: 'directo',
      carga: { descripcion: '', vehiculo: 'no_se', referencia: { foto: 'data:carga' }, foto: 'data:carga' },
    })
  })

  it('sin explicar la carga, o con un vehículo que no existe, no se puede pedir', async () => {
    await como('c-verificado')
    await expect(api.servicios.solicitar({ ...DETALLADO, carga: { descripcion: ' ', vehiculo: 'no_se' } })).rejects.toThrow('Cuéntanos qué hay que llevar')
    await expect(api.servicios.solicitar({ ...DETALLADO, carga: { descripcion: 'Nevera', vehiculo: 'avion' as never } })).rejects.toThrow('Elige un vehículo')
  })

  it('lo escrito queda como descripción y la referencia guarda solo foto, video y audio', async () => {
    const id = await pedir({ ...DETALLADO, carga: { descripcion: '', vehiculo: 'camioneta', referencia: { texto: ' Colchón ', audio: AUDIO } } })
    expect(servicio(id).carga).toEqual({ descripcion: 'Colchón', vehiculo: 'camioneta', referencia: { audio: AUDIO } })
  })

  it('el Diseño 1 se pide como siempre', async () => {
    const id = await pedir(DISENO_1)
    expect(servicio(id).carga).toEqual({ descripcion: 'Nevera', cantidad: '1', tamano: 'mediano', foto: undefined })
    expect(servicio(id).destinoPorDefinir).toBeUndefined()
  })
})

describe('el conductor', () => {
  it('se le ofrece primero a quien tiene el vehículo pedido y, si no hay, a uno más grande', async () => {
    const id = await pedir({ ...DETALLADO, carga: { descripcion: 'Trasteo', vehiculo: 'camioneta' } })
    expect(servicio(id).busqueda?.oferta?.prestadorId).toBe('k-01')
    mutar((db) => (db.servicios = db.servicios.filter((s) => s.id !== id)))
    activos('k-03', 'k-04')
    const otro = await pedir({ ...DETALLADO, carga: { descripcion: 'Trasteo', vehiculo: 'camion' } })
    expect(servicio(otro).busqueda?.oferta?.prestadorId).toBe('k-04')
  })

  it('al aceptar le llega el resumen con la foto y el audio de las notas, y el aviso si es otro vehículo', async () => {
    activos('k-04')
    const id = await pedir({ ...DETALLADO, notas: 'Hay escaleras', carga: { descripcion: 'Nevera', vehiculo: 'camion', referencia: { foto: 'data:carga' }, audioNotas: AUDIO } })
    await como('k-04')
    const oferta = (await api.servicios.ofertaActual())!
    expect(oferta.carga).toEqual({ descripcion: 'Nevera', foto: 'data:carga', vehiculo: 'camion' })
    await api.servicios.aceptar(id)
    const m = await api.chat.mensajes(id)
    const delCliente = m.filter((x) => x.de === 'cliente')
    expect(delCliente[0]!.texto).toContain('Vehículo: Turbo sencilla')
    expect(delCliente.map((x) => [x.tipo, x.texto])).toEqual([
      ['texto', delCliente[0]!.texto],
      ['foto', 'La carga'],
      ['audio', 'Notas'],
    ])
    expect(m.some((x) => x.texto === 'Pediste turbo sencilla, pero no había. Va uno más grande: camión.')).toBe(true)
    expect((await api.servicios.obtener(id)).puedeV6.retirarse).toBe(true)
  })

  it('se retira sin rechazo ni queja mientras acuerdan el precio, y se busca otro', async () => {
    activos('k-01', 'k-04')
    const id = await pedir({ ...DETALLADO, carga: { descripcion: 'Nevera', vehiculo: 'camioneta' } })
    await como('k-01')
    await api.servicios.aceptar(id)
    const quejas = leer().quejas.length
    await api.servicios.retirarse(id)
    const s = servicio(id)
    expect(s.estado).toBe('buscando')
    expect(s.prestadorId).toBeUndefined()
    expect(s.busqueda?.descartados).toContain('k-01')
    expect(leer().quejas).toHaveLength(quejas)
    const k01 = leer().usuarios.find((u) => u.id === 'k-01')
    expect(k01 && esPrestador(k01) && k01.rechazos.cantidad).toBe(0)
    avanzarBusquedas()
    expect(servicio(id).busqueda?.oferta?.prestadorId).toBe('k-04')
  })

  it('en un acarreo del Diseño 1 no se puede retirar', async () => {
    const id = await pedir(DISENO_1)
    const quien = servicio(id).busqueda!.oferta!.prestadorId
    await como(quien)
    await api.servicios.aceptar(id)
    expect((await api.servicios.obtener(id)).puedeV6.retirarse).toBeUndefined()
    await expect(api.servicios.retirarse(id)).rejects.toThrow('Ya no puedes retirarte')
  })
})

describe('conductor de prueba con camión grande', () => {
  it('una base anterior lo recibe sin perder nada', () => {
    const vieja = structuredClone(leer())
    vieja.version = 7
    vieja.usuarios = vieja.usuarios.filter((u) => u.id !== 'k-04')
    const servicios = vieja.servicios.length
    const db = migrarDesdeV7(vieja)
    expect(db.version).toBe(DB_VERSION)
    expect(db.usuarios.find((u) => u.id === 'k-04')).toMatchObject({ rol: 'conductor_carga', vehiculo: { tipo: 'camion_grande' } })
    expect(db.servicios).toHaveLength(servicios)
    expect(migrarDesdeV7(db).usuarios.filter((u) => u.id === 'k-04')).toHaveLength(1)
  })
})
