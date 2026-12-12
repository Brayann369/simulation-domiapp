// "Recoger un paquete" con los Diseños 2 y 3: direcciones sin punto, referencias, quién paga y resumen en el chat.
import { beforeEach, describe, expect, it } from 'vitest'
import { api, type SolicitudServicio } from '@/api'
import { TIEMPO } from '@/domain/config'
import { esPrestador, type Punto, type Servicio } from '@/domain/types'
import { ahora, avanzar } from '@/mock/clock'
import { leer, mutar } from '@/mock/db'
import { avanzarBusquedas } from '@/mock/server/servicios'
import { baseLimpia, otroTelefono } from './preparar'

const CENTRO: Punto = { lat: 5.9322, lng: -73.6156 }
const cerca = (norte: number): Punto => ({ lat: CENTRO.lat + norte / 111_320, lng: CENTRO.lng })
const AUDIO = { id: 'arch-a', segundos: 8 }
const ORIGEN = { texto: 'Parque principal', punto: cerca(0) }
const DESTINO = { texto: 'Hospital', punto: cerca(700) }
const A_MANO = { texto: 'Casa azul detrás de la cancha', punto: cerca(9_999), sinPunto: true }

const DISENO_1: SolicitudServicio = { tipo: 'mandado', subtipo: 'paquete', origen: ORIGEN, destino: DESTINO, formaPago: 'efectivo', descripcion: 'Sobre' }
const PAQUETE: SolicitudServicio = { tipo: 'mandado', subtipo: 'paquete', origen: ORIGEN, destino: DESTINO, formaPago: 'directo', paquete: { paga: 'cliente' } }
const COMPLETO: SolicitudServicio = {
  ...PAQUETE,
  origen: { ...ORIGEN, referencia: { texto: 'Al lado de la panadería', foto: 'data:lugar' } },
  destino: { ...A_MANO, referencia: { audio: AUDIO } },
  descripcion: 'Documentos, Es frágil',
  recibe: { nombre: 'Doña Marta' },
  notas: 'Timbre dañado',
  paquete: { paga: 'recibe', referencia: { foto: 'data:paquete' } },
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

describe('direcciones que no están en el mapa', () => {
  it('exigen una referencia, en la recogida y en la entrega', async () => {
    await como('c-verificado')
    for (const lado of ['origen', 'destino'] as const) {
      await expect(api.servicios.solicitar({ ...PAQUETE, [lado]: A_MANO })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
      const c = await api.servicios.cotizar({ ...PAQUETE, [lado]: { ...A_MANO, referencia: { foto: 'data:f' } } })
      expect(c).toMatchObject({ tarifa: 4000, tarifaBase: true, fueraDelPueblo: false })
    }
    const v = await api.servicios.solicitar({ ...PAQUETE, origen: { ...A_MANO, referencia: { audio: AUDIO } } })
    expect(v.servicio.origen).toMatchObject({ punto: CENTRO, sinPunto: true, referencia: { audio: AUDIO } })
  })

  it('con los dos puntos en el mapa cuesta lo mismo que en el Diseño 1', async () => {
    await como('c-verificado')
    const c = await api.servicios.cotizar(PAQUETE)
    expect(c).toEqual(await api.servicios.cotizar(DISENO_1))
    expect(c.tarifaBase).toBeUndefined()
  })

  it('el destino es obligatorio', async () => {
    await como('c-verificado')
    const sinDestino = { ...PAQUETE, destino: { texto: ' ', punto: CENTRO }, destinoPorDefinir: true }
    await expect(api.servicios.solicitar(sinDestino)).rejects.toMatchObject({ codigo: 'datos_invalidos' })
  })
})

describe('precio con tarifa base', () => {
  it('se puede acordar otro antes de recoger; si no hay acuerdo sigue en $4.000', async () => {
    const id = await pedir(COMPLETO)
    expect((await aceptar(id)).puede.proponerPrecio).toBe(true)
    await api.servicios.proponerPrecio(id, 9_000)
    await como('c-verificado')
    expect((await api.servicios.responderPrecio(id, false)).servicio.tarifa).toBe(4000)
    expect((await api.chat.mensajes(id)).at(-1)!.texto).toMatch(/4\.000/)
    await como('p-01')
    await api.servicios.proponerPrecio(id, 8_000)
    await como('c-verificado')
    expect((await api.servicios.responderPrecio(id, true)).servicio.tarifa).toBe(8000)
    await como('p-01')
    await api.servicios.cancelarComoPrestador(id, 'otro')
    expect(servicio(id).tarifa).toBe(4000)
  })
})

describe('resumen en el chat', () => {
  it('la oferta dice a quién cobrarle, sin las referencias, y el resumen entra al aceptar', async () => {
    const id = await pedir(COMPLETO)
    await como('p-01')
    const o = (await api.servicios.ofertaActual())!
    expect(o).toMatchObject({ paga: 'recibe', descripcion: 'Documentos, Es frágil', formaPago: 'directo' })
    expect(JSON.stringify(o)).not.toMatch(/panadería|data:|arch-/)
    await api.servicios.aceptar(id)
    const m = (await api.chat.mensajes(id)).filter((x) => x.de === 'cliente')
    expect(m[0]!.texto).toBe(
      [
        'Paquete: Documentos, Es frágil',
        'Recogida: Parque principal',
        'Referencia de la recogida: Al lado de la panadería',
        'Entrega: Casa azul detrás de la cancha (no está en el mapa)',
        'Lo recibe: Doña Marta',
        'Paga: quien recibe',
        'Notas: Timbre dañado',
      ].join('\n'),
    )
    expect(m.slice(1).map((x) => [x.tipo, x.texto])).toEqual([
      ['ubicacion', 'Punto de recogida'],
      ['foto', 'Punto de recogida'],
      ['audio', 'Punto de entrega'],
      ['foto', 'El paquete'],
    ])
  })

  it('sin llenar nada del paquete también sale, y lo dice', async () => {
    const id = await pedir(PAQUETE)
    expect(servicio(id).descripcion).toBeUndefined()
    await aceptar(id)
    const [primero] = await api.chat.mensajes(id)
    expect(primero!.texto).toMatch(/^Paquete: no dijo qué se lleva/)
    expect(primero!.texto).toContain('Paga: quien hizo el pedido')
  })

  it('el siguiente domiciliario lo recibe una sola vez', async () => {
    const id = await pedir(COMPLETO)
    await aceptar(id)
    await api.servicios.cancelarComoPrestador(id, 'otro')
    avanzarBusquedas()
    await aceptar(id, 'p-02')
    expect((await api.chat.mensajes(id)).filter((x) => x.texto?.startsWith('Paquete:'))).toHaveLength(1)
  })

  it('al terminar ya no se ven las referencias', async () => {
    const id = await pedir(COMPLETO)
    await aceptar(id)
    for (const etapa of ['recogida', 'entrega'] as const) {
      avanzar(15 * TIEMPO.MIN)
      await api.servicios.marcarLlegada(id)
      await api.servicios.validarCodigo(id, servicio(id).codigos[etapa])
    }
    const { servicio: s } = await api.servicios.finalizar(id)
    expect(s.estado).toBe('finalizado')
    expect([s.origen.referencia, s.destino.referencia, s.paquete!.referencia]).toEqual([undefined, undefined, undefined])
    expect(s.paquete!.paga).toBe('recibe')
  })
})

describe('lo demás sigue igual', () => {
  it('el paquete del Diseño 1 no publica resumen ni acepta pago directo o direcciones sin punto', async () => {
    await como('c-verificado')
    await expect(api.servicios.solicitar({ ...DISENO_1, formaPago: 'directo' })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    expect((await api.servicios.cotizar({ ...DISENO_1, origen: A_MANO })).tarifaBase).toBeUndefined()
    const id = await pedir(DISENO_1)
    await aceptar(id)
    expect((await api.chat.mensajes(id)).every((x) => x.de === 'sistema')).toBe(true)
  })

  it('los otros servicios ignoran estos datos y se valida quién paga', async () => {
    await como('c-verificado')
    await expect(api.servicios.solicitar({ ...PAQUETE, paquete: { paga: 'nadie' as 'cliente' } })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    const compras: SolicitudServicio = { ...PAQUETE, subtipo: 'compras', formaPago: 'efectivo', listaCompras: [{ texto: 'Arroz' }] }
    await expect(api.servicios.solicitar({ ...compras, formaPago: 'directo' })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    expect((await api.servicios.solicitar(compras)).servicio.paquete).toBeUndefined()
  })
})
