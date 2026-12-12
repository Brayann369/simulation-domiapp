// "Pago o consignación", Diseño 2: dónde pagar y valor opcionales, foto o audio del recibo, resumen en el chat
// y perfil de los responsables. Además, los retratos de los domiciliarios de prueba.
import { beforeEach, describe, expect, it } from 'vitest'
import { api, type SolicitudServicio } from '@/api'
import { TIEMPO } from '@/domain/config'
import { conPagoAbierto, nombreDelPago, textoValor } from '@/domain/rules/pago'
import { esPrestador, type Punto, type Servicio } from '@/domain/types'
import { ahora, avanzar } from '@/mock/clock'
import { leer, migrarDesdeV7, mutar } from '@/mock/db'
import { avanzarBusquedas } from '@/mock/server/servicios'
import { baseLimpia, otroTelefono } from './preparar'

const CENTRO: Punto = { lat: 5.9322, lng: -73.6156 }
const cerca = (norte: number): Punto => ({ lat: CENTRO.lat + norte / 111_320, lng: CENTRO.lng })
const AUDIO = { id: 'arch-a', segundos: 8 }
const CASA = { texto: 'Casa azul detrás de la cancha', punto: cerca(9_999), sinPunto: true, referencia: { texto: 'Portón negro' } }
const EFECTY = { texto: 'Efecty del parque', punto: cerca(700) }

const DISENO_1: SolicitudServicio = {
  tipo: 'mandado',
  subtipo: 'pago',
  origen: { texto: 'Casa', punto: cerca(0) },
  destino: EFECTY,
  formaPago: 'efectivo',
  responsableId: 'p-01',
  pago: { que: 'Recibo de la luz', donde: 'Efecty del parque', valor: 85_000 },
}
/** Lo mínimo del Diseño 2: dónde recoger y qué se paga. */
const ABIERTO: SolicitudServicio = {
  tipo: 'mandado',
  subtipo: 'pago',
  origen: CASA,
  destino: { texto: '', punto: CASA.punto },
  destinoPorDefinir: true,
  formaPago: 'directo',
  responsableId: 'p-01',
  pago: { que: 'Luz, Agua', donde: '', valor: 0, abierto: true },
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

beforeEach(() => {
  baseLimpia()
  mutar((db) => {
    for (const p of db.usuarios.filter(esPrestador)) {
      const i = ['p-01', 'p-02', 'p-03'].indexOf(p.id)
      p.rechazos = { dia: '', cantidad: 0 }
      p.disponibilidad = i < 0 ? { activo: false } : { activo: true, desde: ahora(), serviciosTurno: 0 }
      if (i >= 0) p.ubicacion = cerca(-100 - 200 * i)
    }
  })
})

describe('pedir un pago abierto', () => {
  it('sin dónde pagar ni valor: tarifa base y el domiciliario paga donde le quede más cerca', async () => {
    await como('c-verificado')
    expect(await api.servicios.cotizar(ABIERTO)).toMatchObject({ tarifa: 4_000, tarifaBase: true })
    const id = await pedir(ABIERTO)
    expect(servicio(id)).toMatchObject({
      destinoPorDefinir: true,
      destino: { texto: 'Donde le quede más cerca' },
      pago: { que: 'Luz, Agua', donde: '', valor: 0, abierto: true },
      formaPago: 'directo',
      responsableElegidoId: 'p-01',
    })
    expect(textoValor(servicio(id).pago!)).toBe('Por acordar')
  })

  it('con dirección de pago, "dónde" es esa dirección', async () => {
    const id = await pedir({ ...ABIERTO, origen: { texto: 'Casa', punto: cerca(0) }, destino: EFECTY, destinoPorDefinir: undefined, pago: { ...ABIERTO.pago!, valor: 120_000 } })
    expect(servicio(id).pago).toMatchObject({ donde: 'Efecty del parque', valor: 120_000 })
    expect(servicio(id).tarifaBase).toBeUndefined()
  })

  it('basta con la foto o el audio del recibo', async () => {
    const id = await pedir({ ...ABIERTO, pago: { que: ' ', donde: '', valor: 0, abierto: true, referencia: { audio: AUDIO } } })
    expect(servicio(id).pago).toMatchObject({ que: '', referencia: { audio: AUDIO } })
    expect(nombreDelPago(servicio(id).pago!)).toBe('Pago (escucha el audio)')
  })

  it('sin qué, ni foto ni audio, no deja pedir', async () => {
    await como('c-verificado')
    await expect(api.servicios.solicitar({ ...ABIERTO, pago: { que: '', donde: '', valor: 0, abierto: true, referencia: { texto: ' ' } } })).rejects.toMatchObject({
      codigo: 'datos_invalidos',
    })
    await expect(api.servicios.solicitar({ ...ABIERTO, pago: { ...ABIERTO.pago!, valor: -5 } })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
  })

  it('el Diseño 1 sigue exigiendo dónde y valor, y no acepta pago directo', async () => {
    await como('c-verificado')
    await expect(api.servicios.solicitar({ ...DISENO_1, pago: { que: 'Luz', donde: '', valor: 0 } })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    await expect(api.servicios.solicitar({ ...DISENO_1, formaPago: 'directo' })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    const id = await pedir(DISENO_1)
    expect(servicio(id).pago).toEqual({ que: 'Recibo de la luz', donde: 'Efecty del parque', valor: 85_000 })
    expect(conPagoAbierto(servicio(id))).toBe(false)
    await como('p-01')
    await api.servicios.aceptar(id)
    expect((await api.chat.mensajes(id)).filter((m) => m.de === 'cliente')).toEqual([])
  })
})

describe('lo que recibe el domiciliario', () => {
  const CON_RECIBO: SolicitudServicio = { ...ABIERTO, notas: 'Pedir sello', pago: { ...ABIERTO.pago!, referencia: { foto: 'data:recibo', texto: 'Convenio 1234' } } }

  it('la oferta no trae la foto ni los datos del recibo', async () => {
    const id = await pedir(CON_RECIBO)
    await como('p-01')
    const o = (await api.servicios.ofertaActual())!
    expect(o).toMatchObject({ servicioId: id, destinoPorDefinir: true, pago: { que: 'Luz, Agua', donde: '', valor: 0, abierto: true } })
    expect(JSON.stringify(o)).not.toMatch(/data:recibo|Convenio|Portón/)
  })

  it('al aceptar le llega el resumen con la foto del recibo, y al terminar se oculta', async () => {
    const id = await pedir(CON_RECIBO)
    await como('p-01')
    await api.servicios.aceptar(id)
    const m = (await api.chat.mensajes(id)).filter((x) => x.de === 'cliente')
    expect(m.map((x) => x.tipo)).toEqual(['texto', 'foto'])
    expect(m[0]!.texto).toBe(
      [
        'Pago o consignación: Luz, Agua',
        'Recoger el dinero: Casa azul detrás de la cancha (no está en el mapa)',
        'Referencia: Portón negro',
        'Dónde pagar: donde te quede más cerca',
        'Valor: lo acordamos en persona',
        'Datos del pago: Convenio 1234',
        'Notas: Pedir sello',
      ].join('\n'),
    )
    expect(m[1]).toMatchObject({ texto: 'El recibo', foto: 'data:recibo' })

    // Recoge, paga lo que acordaron y vuelve con el recibo.
    avanzar(30 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(id)
    await api.servicios.validarCodigo(id, servicio(id).codigos.recogida)
    avanzar(30 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(id)
    expect(leer().notificaciones['c-verificado']![0]!.texto).toBe('Ya está en el lugar de pago')
    await api.servicios.subirComprobante(id, 'data:pagado', 64_000)
    avanzar(30 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(id)
    await api.servicios.validarCodigo(id, servicio(id).codigos.entrega)
    const v = await api.servicios.finalizar(id)
    expect(v.servicio.comprobante?.total).toBe(64_000)
    expect(v.servicio.pago?.referencia).toBeUndefined()
  })
})

describe('perfil del responsable', () => {
  it('trae promedios, vehículo y comentarios sin datos de los clientes ni la placa', async () => {
    await como('c-verificado')
    const p = await api.servicios.perfilResponsable('p-01')
    expect(p).toMatchObject({ id: 'p-01', nombre: 'Carlos Ruiz', calificacion: 4.9, vehiculo: { tipo: 'moto', porte: 'bajita', marca: 'Honda CB 125' } })
    expect(p.foto).toMatch(/^data:image\/svg\+xml,/)
    expect(p.comentarios.length).toBe(4)
    expect(p.comentarios.map((c) => c.en)).toEqual([...p.comentarios.map((c) => c.en)].sort((a, b) => b - a))
    for (const k of ['atencion', 'recorrido', 'presentacion'] as const) expect(p.aspectos[k]).toBeGreaterThanOrEqual(1)
    expect(JSON.stringify(p)).not.toMatch(/BRB12C|c-verificado|c-basico|Andrés/)
  })

  it('un domiciliario que no es responsable no tiene perfil para elegir', async () => {
    await como('c-verificado')
    await expect(api.servicios.perfilResponsable('p-04')).rejects.toMatchObject({ codigo: 'no_encontrado' })
    await como('p-01')
    await expect(api.servicios.perfilResponsable('p-02')).rejects.toBeTruthy()
  })
})

describe('retratos de los domiciliarios de prueba', () => {
  it('todos tienen uno, y una base anterior lo recibe sin perder nada', () => {
    expect(leer().usuarios.filter(esPrestador).every((p) => p.foto?.startsWith('data:image/svg+xml,'))).toBe(true)
    const vieja = structuredClone(leer())
    vieja.version = 7
    for (const p of vieja.usuarios.filter(esPrestador)) delete p.foto
    vieja.usuarios.filter(esPrestador)[0]!.foto = 'data:mia'
    const servicios = vieja.servicios.length
    const db = migrarDesdeV7(vieja)
    const fotos = db.usuarios.filter(esPrestador).map((p) => p.foto)
    expect(fotos[0]).toBe('data:mia')
    expect(fotos.slice(1).every((f) => f?.startsWith('data:image/svg+xml,'))).toBe(true)
    expect(db.servicios).toHaveLength(servicios)
  })
})
