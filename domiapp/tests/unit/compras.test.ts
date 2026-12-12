// "Mandado de compras" con los Diseños 2 y 3: filas con foto o audio, lugares, base con recargos, resumen y chat.
import { beforeEach, describe, expect, it } from 'vitest'
import { api, type SolicitudServicio } from '@/api'
import { TIEMPO } from '@/domain/config'
import { errorDeFila, filaVacia, leerRenglon, lugaresDe, normalizarFilas } from '@/domain/rules/compras'
import { esPrestador, type Punto, type Servicio } from '@/domain/types'
import { ahora, avanzar } from '@/mock/clock'
import { leer, mutar } from '@/mock/db'
import { avanzarBusquedas } from '@/mock/server/servicios'
import { baseLimpia, otroTelefono } from './preparar'

const CENTRO: Punto = { lat: 5.9322, lng: -73.6156 }
const cerca = (norte: number): Punto => ({ lat: CENTRO.lat + norte / 111_320, lng: CENTRO.lng })
const AUDIO = { id: 'arch-a', segundos: 8 }
const A_MANO = { texto: 'Casa azul detrás de la cancha', punto: cerca(9_999), sinPunto: true }
const JABON = { texto: 'Jabón de polvo', cantidad: '2 kg', lugar: 'Ara', foto: 'data:jabon' }

const BASE: SolicitudServicio = {
  tipo: 'mandado',
  subtipo: 'compras',
  origen: { texto: 'Centro de Barbosa', punto: CENTRO },
  destino: { texto: 'Hospital', punto: cerca(700) },
  formaPago: 'directo',
  listaCompras: [JABON],
  preferenciasCompra: { siNoHay: 'preguntar' },
}
const COMPLETO: SolicitudServicio = {
  ...BASE,
  destino: { ...A_MANO, referencia: { texto: 'Portón negro', foto: 'data:casa' } },
  listaCompras: [JABON, { texto: '' }, { texto: '', audio: AUDIO, lugar: 'ara' }, { texto: ' ', cantidad: '3', foto: 'data:crema', lugar: 'D1' }],
  notas: 'Llamar al llegar',
  preferenciasCompra: { siNoHay: 'parecido', pasaTope: true, audioNotas: AUDIO },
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
async function aceptar(id: string, prestador = 'p-01') {
  await como(prestador)
  return api.servicios.aceptar(id)
}
async function llegar(id: string) {
  avanzar(30 * TIEMPO.MIN)
  return api.servicios.marcarLlegada(id)
}

beforeEach(() => {
  baseLimpia()
  mutar((db) => {
    for (const p of db.usuarios.filter(esPrestador)) {
      const i = ['p-01', 'p-02'].indexOf(p.id)
      p.rechazos = { dia: '', cantidad: 0 }
      p.retardo = { minutos: 0 }
      p.disponibilidad = i < 0 ? { activo: false } : { activo: true, desde: ahora(), serviciosTurno: 0 }
      if (i >= 0) p.ubicacion = cerca(-100 - 200 * i)
    }
  })
})

describe('filas de la lista', () => {
  it('vale el nombre, solo un audio, o una foto con la cantidad', () => {
    expect(errorDeFila({ texto: 'Arroz' })).toBeNull()
    expect(errorDeFila({ audio: AUDIO })).toBeNull()
    expect(errorDeFila({ foto: 'data:x', cantidad: '2' })).toBeNull()
    expect(errorDeFila({ foto: 'data:x' })).toContain('cantidad')
    expect(errorDeFila({ cantidad: '2 kg' })).toContain('Escribe qué es')
    expect(errorDeFila({ lugar: 'Ara' })).toContain('Escribe qué es')
    expect(filaVacia({ texto: ' ', cantidad: '' })).toBe(true)
    expect(errorDeFila({ texto: ' ' })).toBeNull()
  })

  it('entiende "producto, cantidad, lugar" escrito de corrido', () => {
    expect(leerRenglon('Jabón de polvo, 2 kg, Ara')).toEqual({ texto: 'Jabón de polvo', cantidad: '2 kg', lugar: 'Ara' })
    expect(leerRenglon('Huevos, una cubeta')).toEqual({ texto: 'Huevos', cantidad: 'una cubeta' })
    expect(leerRenglon('Arroz, lentejas y frijol')).toEqual({ texto: 'Arroz, lentejas y frijol' })
    expect(leerRenglon('Pan, unidades sueltas')).toEqual({ texto: 'Pan, unidades sueltas' })
    expect(leerRenglon(' Leche ')).toEqual({ texto: 'Leche' })
  })

  it('las filas sin texto quedan con un nombre y las vacías se van', () => {
    const filas = normalizarFilas(COMPLETO.listaCompras!)
    expect(filas.map((f) => f.texto)).toEqual(['Jabón de polvo', 'Producto 2 (audio)', 'Producto 3 (foto)'])
    expect(filas.map((f) => f.lugar)).toEqual(['Ara', 'Ara', 'D1'])
  })

  it('el mismo lugar escrito distinto cuenta una vez', () => {
    expect(lugaresDe([{ lugar: 'Droguería  Central' }, { lugar: ' drogueria central ' }, { lugar: '' }, {}])).toEqual(['Droguería Central'])
  })

  it('el servidor rechaza listas vacías, incompletas o con demasiadas fotos', async () => {
    await como('c-verificado')
    const con = (listaCompras: SolicitudServicio['listaCompras']) => api.servicios.solicitar({ ...BASE, listaCompras })
    await expect(con([{ texto: ' ' }])).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    await expect(con([{ texto: '', foto: 'data:x' }])).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    await expect(con(Array.from({ length: 16 }, () => JABON))).rejects.toMatchObject({ message: expect.stringContaining('15 fotos') })
    await expect(con(Array.from({ length: 41 }, () => ({ texto: 'x' })))).rejects.toMatchObject({ message: expect.stringContaining('40 productos') })
  })
})

describe('precio', () => {
  it('cada lugar distinto después del primero suma $1.000 y cada 5 productos $500', async () => {
    await como('c-verificado')
    const precio = async (lista: SolicitudServicio['listaCompras']) => (await api.servicios.cotizar({ ...BASE, listaCompras: lista })).tarifa
    expect(await precio([JABON])).toBe(4_000)
    expect(await precio([JABON, { texto: '', audio: AUDIO, lugar: 'ARA' }])).toBe(4_000)
    expect(await precio([JABON, { texto: '', audio: AUDIO, lugar: 'D1' }])).toBe(5_000)
    expect(await precio([JABON, JABON, JABON, JABON, { texto: '', cantidad: '1', foto: 'data:x' }])).toBe(4_500)
  })

  it('sin punto en el mapa cobra la base con recargos, también al cambiar de domiciliario', async () => {
    const id = await pedir(COMPLETO)
    expect(servicio(id)).toMatchObject({ tarifaBase: true, tarifa: 5_000, lugares: ['Ara', 'D1'] })
    await aceptar(id)
    await api.servicios.proponerPrecio(id, 9_000)
    await como('c-verificado')
    expect((await api.servicios.responderPrecio(id, true)).servicio.tarifa).toBe(9_000)
    await como('p-01')
    await api.servicios.cancelarComoPrestador(id, 'otro')
    expect(servicio(id)).toMatchObject({ estado: 'buscando', tarifa: 5_000 })
    avanzarBusquedas()
    await aceptar(id, 'p-02')
    expect((await api.chat.mensajes(id)).filter((m) => m.tipo === 'lista')).toHaveLength(1)
  })

  it('otro precio solo se propone antes de la primera compra', async () => {
    const id = await pedir(COMPLETO)
    await aceptar(id)
    await api.servicios.proponerPrecio(id, 9_000)
    await llegar(id)
    const v = await api.servicios.actualizarCompras(id, [{ id: 'i1', comprado: true, precio: 18_000 }])
    expect(v.puede.proponerPrecio).toBe(false)
    expect(v.servicio).toMatchObject({ tarifa: 5_000 })
    expect(v.servicio.precioPropuesto).toBeUndefined()
    const mensajes = await api.chat.mensajes(id)
    expect(mensajes.some((m) => m.texto?.includes('Empezó la compra sin acordar otro precio'))).toBe(true)
  })
})

describe('dirección de entrega', () => {
  it('si no está en el mapa exige una referencia', async () => {
    await como('c-verificado')
    await expect(api.servicios.solicitar({ ...BASE, destino: A_MANO })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
  })
})

describe('lo que recibe el domiciliario', () => {
  it('la oferta dice lugares y si pasa del tope, sin fotos ni referencias', async () => {
    const id = await pedir(COMPLETO)
    await como('p-01')
    const o = (await api.servicios.ofertaActual())!
    expect(o).toMatchObject({ servicioId: id, listaCompras: 3, compras: { lugares: ['Ara', 'D1'], pasaTope: true } })
    expect(JSON.stringify(o)).not.toContain('data:')
  })

  it('el chat empieza con el resumen y la lista en un solo mensaje, una vez por domiciliario', async () => {
    const id = await pedir(COMPLETO)
    await aceptar(id)
    const m = (await api.chat.mensajes(id)).filter((x) => x.de === 'cliente')
    expect(m.map((x) => x.tipo)).toEqual(['texto', 'lista', 'audio', 'foto'])
    expect(m[0]!.texto).toBe(
      [
        'Mandado de compras: 3 productos',
        'Entrega: Casa azul detrás de la cancha (no está en el mapa)',
        'Referencia de la entrega: Portón negro',
        'Si no hay algo: trae algo parecido',
        'Creo que pasa de $100.000: acordemos cómo hacemos antes de comprar',
        'Notas: Llamar al llegar',
      ].join('\n'),
    )
    expect(JSON.stringify(m)).not.toContain('data:jabon')
  })

  it('si el cliente avisó que pasa del tope, pueden acordar la transferencia antes de comprar', async () => {
    const id = await pedir(COMPLETO)
    const v = await aceptar(id)
    expect(v.puedeV6.acordarTransferencia).toBe(true)
    expect((await api.servicios.acordarTransferencia(id)).servicio.transferenciaAcordada).toBe(true)
  })

  it('al terminar se ocultan fotos y audios de la lista, y quedan los productos', async () => {
    const id = await pedir(COMPLETO)
    await aceptar(id)
    await llegar(id)
    await api.servicios.actualizarCompras(id, [{ id: 'i1', comprado: true, precio: 18_000 }, { id: 'i2', noHabia: true }, { id: 'i3', comprado: true, precio: 5_000 }])
    await api.servicios.subirComprobante(id, 'data:factura', 23_000)
    await llegar(id)
    await api.servicios.validarCodigo(id, servicio(id).codigos.entrega)
    const v = await api.servicios.finalizar(id)
    expect(v.servicio.listaCompras!.map((i) => i.texto)).toEqual(['Jabón de polvo', 'Producto 2 (audio)', 'Producto 3 (foto)'])
    expect(JSON.stringify([v.servicio.listaCompras, v.servicio.preferenciasCompra])).not.toMatch(/data:|arch-a/)
  })
})

describe('compras a medias', () => {
  const casosDe = (id: string) => leer().casos.filter((c) => c.servicioId === id)

  it('si el domiciliario cancela, el siguiente recibe la lista desde cero y el caso es solo del primero', async () => {
    const id = await pedir(COMPLETO)
    await aceptar(id)
    await api.servicios.acordarTransferencia(id)
    await llegar(id)
    await api.servicios.actualizarCompras(id, [{ id: 'i1', comprado: true, precio: 18_000 }, { id: 'i2', noHabia: true }])
    await api.servicios.cancelarComoPrestador(id, 'otro')
    avanzarBusquedas()
    const v = await aceptar(id, 'p-02')

    expect(v.servicio).toMatchObject({ estado: 'en_camino_recoger', prestadorId: 'p-02' })
    expect(v.servicio.transferenciaAcordada).toBeUndefined()
    expect(v.puedeV6.acordarTransferencia).toBe(true)
    expect(v.compras!.total).toBe(0)
    expect(v.servicio.listaCompras).toEqual([
      { id: 'i1', ...JABON },
      { id: 'i2', texto: 'Producto 2 (audio)', audio: AUDIO, lugar: 'Ara' },
      { id: 'i3', texto: 'Producto 3 (foto)', cantidad: '3', foto: 'data:crema', lugar: 'D1' },
    ])

    const [caso, ...mas] = casosDe(id)
    expect(mas).toEqual([])
    expect(caso).toMatchObject({ titulo: 'Compras a medias', usuarioIds: ['c-verificado', 'p-01'] })
    expect(caso!.motivo).toMatch(/canceló cuando ya había comprado por \$\s?18\.000.*sigue con otro domiciliario/)
    expect(v.caso).toBeUndefined()
  })

  it('si el siguiente también cancela con compras, se abre otro caso', async () => {
    const id = await pedir(BASE)
    for (const p of ['p-01', 'p-02']) {
      await aceptar(id, p)
      await llegar(id)
      await api.servicios.actualizarCompras(id, [{ id: 'i1', comprado: true, precio: 6_000 }])
      await api.servicios.cancelarComoPrestador(id, 'otro')
      avanzarBusquedas()
    }
    expect(casosDe(id).map((c) => c.usuarioIds)).toEqual([['c-verificado', 'p-01'], ['c-verificado', 'p-02']])
  })

  it('si cancela sin haber comprado no hay caso', async () => {
    const id = await pedir(BASE)
    await aceptar(id)
    await llegar(id)
    await api.servicios.cancelarComoPrestador(id, 'otro')
    expect(casosDe(id)).toEqual([])
  })
})

describe('aviso de llegada al cliente', () => {
  it('dice el lugar de compra o de pago, no el punto de recogida o de entrega', async () => {
    const ultimo = () => leer().notificaciones['c-verificado']![0]!.texto
    const compras = await pedir(BASE)
    await aceptar(compras)
    await llegar(compras)
    expect(ultimo()).toBe('Ya está en el lugar de compra')
    await como('c-verificado')
    await api.servicios.cancelar(compras)

    const pago = await pedir({ ...BASE, subtipo: 'pago', formaPago: 'efectivo', responsableId: 'p-02', listaCompras: undefined, preferenciasCompra: undefined, pago: { que: 'Recibo de la luz', donde: 'Efecty', valor: 50_000 } })
    await aceptar(pago, 'p-02')
    await llegar(pago)
    expect(ultimo()).toBe('Ya está en el punto de recogida')
    await api.servicios.validarCodigo(pago, servicio(pago).codigos.recogida)
    await llegar(pago)
    expect(ultimo()).toBe('Ya está en el lugar de pago')
  })
})

describe('compras del Diseño 1', () => {
  it('siguen como siempre: sin datos nuevos, sin resumen y con forma de pago', async () => {
    const uno: SolicitudServicio = { ...BASE, preferenciasCompra: undefined }
    await como('c-verificado')
    await expect(api.servicios.solicitar(uno)).rejects.toMatchObject({ message: 'Elige cómo vas a pagar' })
    const id = await pedir({ ...uno, formaPago: 'efectivo', lugares: ['D1'] })
    expect(servicio(id).listaCompras).toEqual([{ id: 'i1', texto: 'Jabón de polvo', cantidad: '2 kg' }])
    expect(servicio(id).lugares).toEqual(['D1'])
    await aceptar(id)
    expect((await api.chat.mensajes(id)).filter((m) => m.de === 'cliente')).toEqual([])
  })
})
