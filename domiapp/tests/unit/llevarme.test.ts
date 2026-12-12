// "Llevarme" con destino opcional, direcciones sin punto en el mapa, referencias y resumen en el chat.
import { beforeEach, describe, expect, it } from 'vitest'
import { api, type SolicitudServicio } from '@/api'
import { CONFIG, TIEMPO } from '@/domain/config'
import { avisoOtraMoto, lugarDeGuardada, lugarIncierto, referenciaVacia, TARIFA_BASE } from '@/domain/rules/llevarme'
import { esPrestador, type MensajeChat, type Punto, type Servicio } from '@/domain/types'
import { correrBots } from '@/mock/bots/servicios'
import { ahora, avanzar } from '@/mock/clock'
import { leer, migrarDesdeV6, mutar } from '@/mock/db'
import { quitarPresencia } from '@/mock/presencia'
import { avanzarBusquedas } from '@/mock/server/servicios'
import { baseLimpia, otroTelefono } from './preparar'

const CENTRO: Punto = { lat: 5.9322, lng: -73.6156 }
const cerca = (norte: number): Punto => ({ lat: CENTRO.lat + norte / 111_320, lng: CENTRO.lng })
const AUDIO = { id: 'arch-a', segundos: 8 }
const VIDEO = { id: 'arch-v', segundos: 12 }
const ORIGEN = { texto: 'Parque principal', punto: cerca(0) }
const DESTINO = { texto: 'Hospital', punto: cerca(700) }
const A_MANO = { texto: 'Casa azul detrás de la cancha', punto: cerca(9_999), sinPunto: true }

const SIN_DESTINO: SolicitudServicio = {
  tipo: 'personas',
  origen: ORIGEN,
  destino: ORIGEN,
  destinoPorDefinir: true,
  formaPago: 'efectivo',
  viajero: { quien: 'yo' },
}

const servicio = (id: string): Servicio => leer().servicios.find((s) => s.id === id)!

function soloEnTurno(ids: string[]) {
  mutar((db) => {
    for (const p of db.usuarios.filter(esPrestador)) {
      const i = ids.indexOf(p.id)
      p.rechazos = { dia: '', cantidad: 0 }
      p.retardo = { minutos: 0 }
      p.disponibilidad = i < 0 ? { activo: false } : { activo: true, desde: ahora(), serviciosTurno: 0 }
      if (i >= 0) p.ubicacion = cerca(-100 - 200 * i)
    }
  })
}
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
async function recoger(id: string) {
  avanzar(10 * TIEMPO.MIN)
  await api.servicios.marcarLlegada(id)
  return api.servicios.validarCodigo(id, servicio(id).codigos.recogida)
}

beforeEach(() => {
  baseLimpia()
  soloEnTurno(['p-01', 'p-02'])
})

describe('tarifa base', () => {
  it('sin destino cobra $3.500 y no exige que el origen y el destino sean distintos', async () => {
    await como('c-verificado')
    const c = await api.servicios.cotizar(SIN_DESTINO)
    expect(c).toMatchObject({ tarifa: 3500, tarifaBase: true, fueraDelPueblo: false })
    const v = await api.servicios.solicitar(SIN_DESTINO)
    expect(v.servicio).toMatchObject({ tarifa: TARIFA_BASE, tarifaBase: true, destinoPorDefinir: true, destino: { texto: 'Destino por definir' } })
  })

  it('con los dos puntos exactos se calcula como siempre', async () => {
    await como('c-verificado')
    const c = await api.servicios.cotizar({ ...SIN_DESTINO, destino: DESTINO, destinoPorDefinir: undefined })
    expect(c.tarifaBase).toBeUndefined()
  })

  it('si la recogida queda fuera del pueblo es por acordar aunque falte el destino', async () => {
    await como('c-verificado')
    const c = await api.servicios.cotizar({ ...SIN_DESTINO, origen: { texto: 'Vereda', punto: cerca(2_500) } })
    expect(c).toMatchObject({ tarifa: null, fueraDelPueblo: true })
    expect(c.tarifaBase).toBeUndefined()
  })

  it('los demás servicios no aceptan destino por definir ni direcciones sin punto', async () => {
    await como('c-verificado')
    const c = await api.servicios.cotizar({ ...SIN_DESTINO, tipo: 'mandado', subtipo: 'paquete', destino: DESTINO })
    expect(c.tarifaBase).toBeUndefined()
    await expect(api.servicios.solicitar({ ...SIN_DESTINO, tipo: 'mandado', subtipo: 'paquete' })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
  })
})

describe('direcciones que no están en el mapa', () => {
  it('exigen al menos una referencia y usan el centro del pueblo como punto aproximado', async () => {
    await como('c-verificado')
    await expect(api.servicios.solicitar({ ...SIN_DESTINO, origen: A_MANO })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    await expect(api.servicios.solicitar({ ...SIN_DESTINO, origen: { ...A_MANO, referencia: { texto: '   ' } } })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    const v = await api.servicios.solicitar({ ...SIN_DESTINO, origen: { ...A_MANO, referencia: { audio: AUDIO } } })
    expect(v.servicio.origen).toMatchObject({ texto: A_MANO.texto, punto: CENTRO, sinPunto: true, referencia: { audio: AUDIO } })
    expect(lugarIncierto(v.servicio, true)).toBe(true)
  })

  it('un destino escrito a mano también usa la tarifa base', async () => {
    await como('c-verificado')
    const c = await api.servicios.cotizar({ ...SIN_DESTINO, destinoPorDefinir: undefined, destino: { ...A_MANO, referencia: { texto: 'Portón verde' } } })
    expect(c).toMatchObject({ tarifa: 3500, tarifaBase: true })
  })
})

describe('resumen en el chat', () => {
  const COMPLETO: SolicitudServicio = {
    ...SIN_DESTINO,
    origen: { ...ORIGEN, referencia: { texto: 'Al lado de la panadería', foto: 'data:foto', video: VIDEO, audio: AUDIO } },
    notas: 'Llevo un maletín',
    viajero: { quien: 'otra', nombre: 'Rosa Pardo' },
  }

  it('entra como primeros mensajes cuando alguien acepta, y la oferta no muestra las referencias', async () => {
    const id = await pedir(COMPLETO)
    await como('p-01')
    const o = (await api.servicios.ofertaActual())!
    expect(o).toMatchObject({ destinoPorDefinir: true, tarifaBase: true })
    expect(JSON.stringify(o)).not.toMatch(/panadería|data:foto|arch-/)
    await api.servicios.aceptar(id)
    const m = await api.chat.mensajes(id)
    expect(m.slice(0, 5).map((x: MensajeChat) => [x.de, x.tipo])).toEqual([
      ['cliente', 'texto'],
      ['cliente', 'ubicacion'],
      ['cliente', 'foto'],
      ['cliente', 'video'],
      ['cliente', 'audio'],
    ])
    expect(m[0]!.texto).toBe(
      'Viaja: Rosa Pardo\nRecogida: Parque principal\nReferencia de la recogida: Al lado de la panadería\nDestino: por definir\nNotas: Llevo un maletín',
    )
    expect(m[3]!.video).toEqual(VIDEO)
    expect(m[4]!.audio).toEqual(AUDIO)
  })

  it('se publica otra vez, sin repetirse, para el siguiente domiciliario', async () => {
    const id = await pedir(COMPLETO)
    await aceptar(id)
    await api.servicios.cancelarComoPrestador(id, 'otro')
    avanzarBusquedas()
    await aceptar(id, 'p-02')
    const m = await api.chat.mensajes(id)
    expect(m.filter((x) => x.texto?.startsWith('Viaja:'))).toHaveLength(1)
    expect(m[0]!.texto).toMatch(/^Viaja: Rosa Pardo/)
  })

  it('lo pedido con el Diseño 1 no publica resumen', async () => {
    const id = await pedir({ tipo: 'personas', origen: ORIGEN, destino: DESTINO, formaPago: 'efectivo' })
    await aceptar(id)
    expect((await api.chat.mensajes(id)).every((x) => x.de === 'sistema')).toBe(true)
  })

  it('al terminar ya no se ven las referencias', async () => {
    const id = await pedir(COMPLETO)
    await aceptar(id)
    await recoger(id)
    avanzar(5 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(id)
    const fin = await api.servicios.finalizar(id)
    expect(fin.servicio.estado).toBe('finalizado')
    expect(fin.servicio.origen.referencia).toBeUndefined()
    await expect(api.chat.mensajes(id)).rejects.toMatchObject({ codigo: 'no_permitido' })
  })

  it('si viaja otra persona, el nombre es opcional', async () => {
    const id = await pedir({ ...SIN_DESTINO, viajero: { quien: 'otra', nombre: '  ', referencia: { foto: 'data:foto' } } })
    expect(servicio(id).viajero).toEqual({ quien: 'otra', referencia: { foto: 'data:foto' } })
    await aceptar(id)
    const m = await api.chat.mensajes(id)
    expect(m[0]!.texto).toMatch(/^Viaja: Otra persona/)
    expect(m.some((x) => x.tipo === 'foto' && x.texto === 'Sobre quien viaja')).toBe(true)
  })
})

describe('moto grande o bajita', () => {
  // p-01 bajita, p-02 grande, p-03 carro; en soloEnTurno el primero queda más cerca.
  const ofrecido = (id: string) => servicio(id).busqueda?.oferta?.prestadorId

  it('se ofrece primero a la moto pedida, aunque haya otra más cerca', async () => {
    soloEnTurno(['p-01', 'p-03', 'p-02'])
    expect(ofrecido(await pedir({ ...SIN_DESTINO, moto: 'grande' }))).toBe('p-02')
  })

  it('sin elegir moto manda la distancia, como siempre', async () => {
    soloEnTurno(['p-03', 'p-02', 'p-01'])
    expect(ofrecido(await pedir(SIN_DESTINO))).toBe('p-03')
  })

  it('si no hay de esa, va otra moto antes que un carro', async () => {
    soloEnTurno(['p-03', 'p-01'])
    await como('c-verificado')
    expect((await api.servicios.cotizar({ ...SIN_DESTINO, moto: 'grande' })).motos).toEqual({ grande: 0, bajita: 1 })
    const id = await pedir({ ...SIN_DESTINO, moto: 'grande' })
    expect(ofrecido(id)).toBe('p-01')
    await como('p-01')
    expect((await api.servicios.ofertaActual())!.moto).toBe('grande')
    await api.servicios.aceptar(id)
    expect((await api.chat.mensajes(id))[0]!.texto).toContain('Prefiere: moto grande')
    await como('c-verificado')
    const v = await api.servicios.obtener(id)
    expect(avisoOtraMoto(v.servicio.moto, v.prestador!.vehiculo)).toBe('Pediste moto grande, pero no había. Va una moto bajita.')
  })

  it('no avisa si tocó la pedida o no pidió ninguna', () => {
    expect(avisoOtraMoto('bajita', { tipo: 'moto', porte: 'bajita' })).toBeNull()
    expect(avisoOtraMoto(undefined, { tipo: 'carro' })).toBeNull()
    expect(avisoOtraMoto('bajita', { tipo: 'carro' })).toMatch(/Va un carro/)
    expect(avisoOtraMoto('bajita', { tipo: 'moto' })).toMatch(/Va otra moto/)
  })

  it('el pago directo solo vale en "Llevarme", y los demás tipos ignoran la moto', async () => {
    await como('c-verificado')
    const paquete: SolicitudServicio = { tipo: 'mandado', subtipo: 'paquete', origen: ORIGEN, destino: DESTINO, formaPago: 'efectivo', descripcion: 'Sobre', moto: 'grande' }
    await expect(api.servicios.solicitar({ ...paquete, formaPago: 'directo' })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    expect((await api.servicios.solicitar(paquete)).servicio.moto).toBeUndefined()
  })

  it('una base anterior recibe el tipo de moto sin perder lo demás', () => {
    const vieja = structuredClone(leer())
    vieja.version = 6
    for (const p of vieja.usuarios.filter(esPrestador)) delete p.vehiculo.porte
    const servicios = vieja.servicios.length
    const db = migrarDesdeV6(vieja)
    const porte = (id: string) => db.usuarios.filter(esPrestador).find((p) => p.id === id)!.vehiculo.porte
    expect([porte('p-01'), porte('p-02'), porte('p-03')]).toEqual(['bajita', 'grande', undefined])
    expect(db.servicios).toHaveLength(servicios)
  })
})

describe('acordar otro precio con tarifa base', () => {
  it('si el cliente acepta cambia la tarifa sin detener el viaje, y no se vuelve a proponer', async () => {
    const id = await pedir(SIN_DESTINO)
    const v = await aceptar(id)
    expect(v.servicio.estado).toBe('en_camino_recoger')
    expect(v.puede.proponerPrecio).toBe(true)
    await api.servicios.proponerPrecio(id, 12_000)
    await como('c-verificado')
    const r = await api.servicios.responderPrecio(id, true)
    expect(r.servicio).toMatchObject({ estado: 'en_camino_recoger', tarifa: 12_000, prestadorId: 'p-01' })
    await como('p-01')
    await expect(api.servicios.proponerPrecio(id, 15_000)).rejects.toMatchObject({ codigo: 'no_permitido' })
  })

  it('si no acepta sigue la base y el domiciliario cancela sin castigo', async () => {
    const id = await pedir(SIN_DESTINO)
    await aceptar(id)
    await api.servicios.proponerPrecio(id, 12_000)
    await como('c-verificado')
    const r = await api.servicios.responderPrecio(id, false)
    expect(r.servicio).toMatchObject({ estado: 'en_camino_recoger', tarifa: 3500, prestadorId: 'p-01' })
    const quejas = leer().quejas.length
    await como('p-01')
    await api.servicios.cancelarComoPrestador(id, 'otro')
    expect(leer().quejas).toHaveLength(quejas)
    expect(leer().usuarios.filter(esPrestador).find((p) => p.id === 'p-01')!.rechazos.cantidad).toBe(0)
    expect(servicio(id)).toMatchObject({ estado: 'buscando', tarifa: 3500 })
    expect(servicio(id).sinAcuerdoBase).toBeUndefined()
  })

  it('el precio acordado no compromete al siguiente domiciliario', async () => {
    const id = await pedir(SIN_DESTINO)
    await aceptar(id)
    await api.servicios.proponerPrecio(id, 12_000)
    await como('c-verificado')
    await api.servicios.responderPrecio(id, true)
    await como('p-01')
    await api.servicios.cancelarComoPrestador(id, 'otro')
    expect(servicio(id).tarifa).toBe(3500)
  })

  it('al validar el código la propuesta sin responder se cae y ya no se puede proponer', async () => {
    const id = await pedir(SIN_DESTINO)
    await aceptar(id)
    await api.servicios.proponerPrecio(id, 12_000)
    const v = await recoger(id)
    expect(v.servicio).toMatchObject({ estado: 'en_camino_entregar', tarifa: 3500 })
    expect(v.servicio.precioPropuesto).toBeUndefined()
    expect(v.puede.proponerPrecio).toBe(false)
  })

  it('con destino y puntos exactos no se puede cambiar la tarifa', async () => {
    const id = await pedir({ ...SIN_DESTINO, destinoPorDefinir: undefined, destino: DESTINO })
    const v = await aceptar(id)
    expect(v.puede.proponerPrecio).toBe(false)
    await expect(api.servicios.proponerPrecio(id, 9_000)).rejects.toMatchObject({ codigo: 'no_permitido' })
  })

  it('el bot cliente responde la propuesta', async () => {
    const id = await pedir(SIN_DESTINO)
    await aceptar(id)
    await api.servicios.proponerPrecio(id, 5_000)
    quitarPresencia('c-verificado')
    for (let i = 0; i < 4; i++) {
      correrBots()
      avanzar(3_000)
    }
    expect(servicio(id)).toMatchObject({ tarifa: 5_000, precioAcordado: true })
  })
})

describe('niño sin destino', () => {
  it('se permite, va con responsable y exige la foto de la entrega', async () => {
    const sol: SolicitudServicio = { ...SIN_DESTINO, paraNino: true, viajero: { quien: 'nino', referencia: { foto: 'data:nino', audio: AUDIO } } }
    await como('c-verificado')
    await expect(api.servicios.solicitar(sol)).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    const id = await pedir({ ...sol, responsableId: 'p-01' })
    expect(servicio(id)).toMatchObject({ tarifa: 3500, destinoPorDefinir: true, paraNino: true })
    await aceptar(id)
    expect((await api.chat.mensajes(id)).filter((m) => m.texto === 'Sobre el niño').map((m) => m.tipo)).toEqual(['foto', 'audio'])
    await recoger(id)
    avanzar(5 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(id)
    await expect(api.servicios.finalizar(id)).rejects.toMatchObject({ codigo: 'no_permitido' })
    await api.servicios.subirFotoEntrega(id, 'data:entrega')
    expect((await api.servicios.finalizar(id)).servicio.estado).toBe('finalizado')
  })

  it('si nadie lo recibe lo puede devolver al punto de recogida', async () => {
    const id = await pedir({ ...SIN_DESTINO, paraNino: true, responsableId: 'p-01', viajero: { quien: 'nino' } })
    await aceptar(id)
    await recoger(id)
    avanzar(5 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(id)
    avanzar(CONFIG.tiempos.esperaEntregaNinoMs + 1000)
    expect((await api.servicios.devolverNino(id)).servicio.devolucion).toBe(true)
  })
})

describe('direcciones guardadas con referencia', () => {
  it('guardan foto, video y audio, y el formulario del perfil no los borra', async () => {
    await como('c-verificado')
    await api.perfil.guardarDireccion({ etiqueta: 'Casa de mi mamá', texto: A_MANO.texto, referencia: 'Portón verde', punto: CENTRO, sinPunto: true, adjuntos: { audio: AUDIO } })
    const buscar = () => {
      const u = leer().usuarios.find((x) => x.id === 'c-verificado')!
      return 'direcciones' in u ? u.direcciones.find((d) => d.etiqueta.startsWith('Casa de mi'))! : undefined!
    }
    const g = buscar()
    expect(lugarDeGuardada(g)).toEqual({
      texto: `Casa de mi mamá · ${A_MANO.texto}`,
      punto: CENTRO,
      sinPunto: true,
      referencia: { texto: 'Portón verde', audio: AUDIO },
    })
    await api.perfil.guardarDireccion({ id: g.id, etiqueta: g.etiqueta, texto: g.texto, referencia: 'Portón azul', punto: cerca(100) })
    expect(buscar()).toMatchObject({ referencia: 'Portón azul', adjuntos: { audio: AUDIO } })
    expect(buscar().sinPunto).toBeUndefined()
  })

  it('una referencia sin contenido cuenta como vacía', () => {
    expect(referenciaVacia()).toBe(true)
    expect(referenciaVacia({ texto: ' ' })).toBe(true)
    expect(referenciaVacia({ video: VIDEO })).toBe(false)
  })
})
