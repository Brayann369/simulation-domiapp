// V10, La Plaza, Fase 5: servidor simulado del Mercado conectado. Límites (RN-72, RN-74), vender y
// renovar (CU-96, CU-97), vencimiento con aviso (CU-112, RN-73), escribir al vendedor (CU-101, RN-83) y
// pedir que me lo traigan con el mandado y la dirección del vendedor oculta (CU-102, RN-88).
import { beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/api'
import type { NuevaPublicacionPlaza } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG, TIEMPO } from '@/domain/config'
import { resumenParaChat } from '@/domain/rules/llevarme'
import { TEXTO_DONDE_VENDEDOR } from '@/domain/rules/plaza/mercado'
import type { Lugar, Prestador } from '@/domain/types'
import { leer } from '@/mock/db'
import { ahora, avanzar } from '@/mock/clock'
import { escribir } from '@/mock/server/util'
import * as N from '@/mock/server/nucleo'
import { avanzarMercado } from '@/mock/server/plaza/mercado'
import { crearPublicacion } from '@/mock/server/plaza/publicaciones'
import { pasoPlaza, plazaMercadoSim } from '@/mock/bots/plaza'
import { PLAZA_NEGOCIO } from '@/mock/seed/plaza'
import { baseLimpia, otroTelefono } from './preparar'

const P = CONFIG.plaza
const ANDRES = 'c-verificado'
const LAURA = 'c-basico'
const BICI = 'pl-m-bici'
const MOCHILAS = 'pl-m-mochilas'
const CASA: Lugar = { texto: 'Calle 9 # 7-34', referencia: { texto: 'Barrio San Luis, casa esquinera' }, punto: { lat: 5.9351234, lng: -73.6198765 } }

async function como(id: string) {
  otroTelefono()
  await api.auth.entrarComoDemo(id)
}

async function codigoDe(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    return e instanceof ApiError ? e.codigo : String(e)
  }
  return null
}

const foto = { tipo: 'imagen' as const, ref: '/plaza/hueco.svg', refMiniatura: '/plaza/hueco.svg', ancho: 640, alto: 480 }
const venta = (titulo = 'Licuadora Oster'): NuevaPublicacionPlaza => ({ seccion: 'mercado', categoria: 'hogar', titulo, texto: 'Funciona perfecto, poco uso.', precio: 80_000, medios: [foto] })
const titulos = (usuarioId: string) => (leer().notificaciones?.[usuarioId] ?? []).map((n) => n.titulo)
const pub = (id: string) => leer().plazaPublicaciones.find((p) => p.id === id)!

beforeEach(() => baseLimpia())

describe('RN-72: límite de activas en el Mercado', () => {
  it('Andrés llega a 5 (con la bicicleta) y la sexta pide marcar alguna como vendida; al vender, cabe otra', async () => {
    await como(ANDRES)
    for (let i = 1; i < P.maxActivasMercado; i++) await api.plaza.publicar(venta(`Cosa número ${i}`))
    expect(await codigoDe(api.plaza.publicar(venta('Una más')))).toBe('limite_activas')
    await api.plaza.marcarVendida(BICI)
    expect(pub(BICI).estado).toBe('vendida')
    await expect(api.plaza.publicar(venta('Ahora sí'))).resolves.toMatchObject({ estado: 'publicada' })
  })

  it('en Comunidad no hay límite de activas', async () => {
    await como(ANDRES)
    for (let i = 1; i < P.maxActivasMercado; i++) await api.plaza.publicar(venta(`Cosa número ${i}`))
    await expect(api.plaza.publicar({ seccion: 'comunidad', categoria: 'preguntas', texto: '¿Alguien sabe a qué hora abre la notaría?', medios: [] })).resolves.toBeTruthy()
  })
})

describe('RN-74: una promoción al día por negocio', () => {
  it('la segunda promoción del mismo día se rechaza; al día siguiente vuelve a poder', () => {
    avanzar(TIEMPO.DIA) // la del seed fue hoy
    const negocio = { tipo: 'negocio' as const, id: PLAZA_NEGOCIO }
    const promo: NuevaPublicacionPlaza = { seccion: 'comunidad', categoria: 'promociones', texto: 'Pan de queso a mitad de precio toda la tarde', medios: [] }
    escribir((db) => crearPublicacion(db, negocio, 'barbosa', promo, ahora()))
    expect(() => escribir((db) => crearPublicacion(db, negocio, 'barbosa', promo, ahora()))).toThrow(/promoción de hoy/)
    avanzar(TIEMPO.DIA)
    expect(() => escribir((db) => crearPublicacion(db, negocio, 'barbosa', promo, ahora()))).not.toThrow()
  })

  it('la promoción trae el negocio para el botón Pedir', async () => {
    await como(LAURA)
    const p = await api.plaza.detalle('pl-c-promo')
    expect(p.negocioId).toBe(PLAZA_NEGOCIO)
  })
})

describe('CU-96 y CU-97: vender y renovar', () => {
  it('solo el autor marca vendida, y solo una publicada del Mercado', async () => {
    await como(LAURA)
    expect(await codigoDe(api.plaza.marcarVendida(BICI))).toBe('no_permitido')
    await como(ANDRES)
    const v = await api.plaza.detalle(BICI)
    expect(v.puede.vender).toBe(true)
    await api.plaza.marcarVendida(BICI)
    expect(await codigoDe(api.plaza.marcarVendida(BICI))).toBe('transicion_invalida')
    expect(await codigoDe(api.plaza.renovar(BICI))).toBe('transicion_invalida')
  })
})

describe('CU-112, RN-73: vencimiento y aviso', () => {
  it('a 27 días llega el aviso (una vez); a los 30 vence; al renovar vuelve por 30 días más', async () => {
    await como(ANDRES)
    const p = await api.plaza.publicar(venta())
    avanzar(27 * TIEMPO.DIA + TIEMPO.MIN)
    escribir((db) => avanzarMercado(db, ahora()))
    expect(titulos(ANDRES).filter((x) => x.startsWith('Tu publicación vence en'))).toHaveLength(1)
    expect(pub(p.id).avisoVencimientoEn).toBeDefined()
    escribir((db) => avanzarMercado(db, ahora()))
    expect(titulos(ANDRES).filter((x) => x.startsWith('Tu publicación vence en'))).toHaveLength(1)

    avanzar(3 * TIEMPO.DIA)
    escribir((db) => avanzarMercado(db, ahora()))
    expect(pub(p.id).estado).toBe('vencida')
    expect(titulos(ANDRES)).toContain('Tu publicación venció')
    const vencida = await api.plaza.detalle(p.id)
    expect(vencida.puede.renovar).toBe(true)
    expect(vencida.puede.vender).toBe(false)

    const r = await api.plaza.renovar(p.id)
    expect(r.estado).toBe('publicada')
    expect(pub(p.id).venceEn).toBeGreaterThanOrEqual(ahora() + P.diasVigenciaMercado * TIEMPO.DIA - 60_000)
    expect(pub(p.id).avisoVencimientoEn).toBeUndefined()
  })

  it('renovar respeta el límite de activas', async () => {
    await como(ANDRES)
    const p = await api.plaza.publicar(venta())
    avanzar((P.diasVigenciaMercado + 1) * TIEMPO.DIA)
    escribir((db) => avanzarMercado(db, ahora()))
    expect(pub(p.id).estado).toBe('vencida')
    for (let i = 0; i < P.maxActivasMercado; i++) await api.plaza.publicar(venta(`Otra cosa ${i}`))
    expect(await codigoDe(api.plaza.renovar(p.id))).toBe('limite_activas')
  })

  it('el simulador adelanta 27 días y los avisos salen de una vez', () => {
    plazaMercadoSim.adelantarDias(27)
    plazaMercadoSim.adelantarDias(3)
    expect(pub(BICI).estado).toBe('vencida')
  })
})

describe('CU-101: escribir al vendedor', () => {
  it('abre una conversación con el aviso de RN-83, la reutiliza y no sale en los chats de Trabajos', async () => {
    await como(LAURA)
    const { chatId } = await api.plaza.contactarVendedor(BICI)
    expect((await api.plaza.contactarVendedor(BICI)).chatId).toBe(chatId)
    await api.trabajos.enviar(chatId, { texto: '¿Todavía la tiene?' })

    const chat = await api.trabajos.chat(chatId)
    expect(chat.plaza).toMatchObject({ publicacionId: BICI, soyVendedor: false })
    expect(chat.oficios).toEqual([])
    expect(chat.puedeContratar).toBeFalsy()
    expect(chat.mensajes[0]!.texto).toMatch(/no participa en el pago/)
    expect((await api.trabajos.chats()).some((c) => c.id === chatId)).toBe(false)
    expect((await api.plaza.chats()).map((c) => c.id)).toContain(chatId)

    await como(ANDRES)
    expect(titulos(ANDRES)).toContain('Mensaje de Laura Gómez')
    const suyos = await api.plaza.chats()
    expect(suyos.find((c) => c.id === chatId)).toMatchObject({ noLeidos: 1, plaza: { soyVendedor: true } })
    expect((await api.trabajos.chats()).some((c) => c.id === chatId)).toBe(false)
  })

  it('no se escribe sobre una publicación propia', async () => {
    await como(ANDRES)
    expect(await codigoDe(api.plaza.contactarVendedor(BICI))).toBe('transicion_invalida')
  })
})

describe('CU-102 y RN-88: pedir que me lo traigan', () => {
  async function lauraPide() {
    await como(LAURA)
    const r = await api.plaza.pedirQueMeLoTraigan(BICI)
    await como(ANDRES)
    return api.plaza.responderRecogida(r.id, true, CASA)
  }

  it('el vendedor confirma con su dirección; el comprador no la ve en ninguna parte', async () => {
    await como(LAURA)
    const r = await api.plaza.pedirQueMeLoTraigan(BICI)
    expect(r.estado).toBe('esperando_vendedor')
    expect((await api.plaza.pedirQueMeLoTraigan(BICI)).id).toBe(r.id)
    expect(await codigoDe(api.plaza.responderRecogida(r.id, true, CASA))).toBe('no_permitido')

    await como(ANDRES)
    expect(titulos(ANDRES).some((x) => x.includes('quiere que le lleven'))).toBe(true)
    const confirmada = await api.plaza.responderRecogida(r.id, true, CASA)
    expect(confirmada.origen?.texto).toBe(CASA.texto)

    await como(LAURA)
    expect(titulos(LAURA)).toContain('Ya puedes pedir el domicilio')
    const vista = await api.plaza.recogida(r.id)
    expect(vista.puedePedirDomicilio).toBe(true)
    expect(vista.origen?.texto).toBe(TEXTO_DONDE_VENDEDOR)
    const detalle = await api.plaza.detalle(BICI)
    const chat = await api.trabajos.chat(r.chatId)
    for (const lo of [vista, detalle, chat]) expect(JSON.stringify(lo)).not.toMatch(/Calle 9|esquinera/)
  })

  it('el mandado sale con la dirección real como origen, aunque el cliente mande otra', async () => {
    const r = await lauraPide()
    await como(LAURA)
    const destino: Lugar = { texto: 'Carrera 4 # 10-15', punto: { lat: 5.94, lng: -73.61 } }
    const otro: Lugar = { texto: 'Mi casa inventada', punto: { lat: 5.95, lng: -73.6 } }
    const sol = { tipo: 'mandado' as const, subtipo: 'paquete' as const, origen: otro, destino, formaPago: 'directo' as const, descripcion: 'Bicicleta', paquete: { paga: 'cliente' as const }, plazaRecogidaId: r.id }
    await expect(api.servicios.cotizar(sol)).resolves.toBeTruthy()
    const v = await api.servicios.solicitar(sol)

    // El cliente (comprador) ve "Donde el vendedor"; en la base está la dirección real.
    expect(v.servicio.origen.texto).toBe(TEXTO_DONDE_VENDEDOR)
    expect(JSON.stringify(v)).not.toMatch(/Calle 9|esquinera|inventada/)
    const s = leer().servicios.find((x) => x.id === v.servicio.id)!
    expect(s.origen.texto).toBe(CASA.texto)
    expect(s.plaza).toEqual({ recogidaId: r.id, publicacionId: BICI })
    expect(resumenParaChat(s)).not.toMatch(/Calle 9|esquinera/)
    expect(JSON.stringify((await api.servicios.historial()).find((x) => x.servicio.id === s.id))).not.toMatch(/Calle 9|esquinera/)

    // El domiciliario: en la oferta, aproximado; ya asignado, la dirección completa.
    const db = leer()
    const prestador = db.usuarios.find((u) => u.id === 'p-01') as Prestador
    const conOferta = { ...s, busqueda: { ...s.busqueda!, oferta: { prestadorId: 'p-01', desde: ahora(), venceEn: ahora() + 30_000 } } }
    expect(N.vistaOferta(db, conOferta, prestador, ahora()).origen.texto).toBe(TEXTO_DONDE_VENDEDOR)
    expect(N.vista(db, { ...s, prestadorId: 'p-01' }, 'prestador', ahora()).servicio.origen.texto).toBe(CASA.texto)

    // El vendedor recibe el código de recogida por la conversación.
    const chat = leer().mensajesTrabajo.filter((m) => m.chatId === r.chatId).map((m) => m.texto ?? '')
    expect(chat.some((t) => t.includes(s.codigos.recogida))).toBe(true)
    expect(titulos(ANDRES).some((x) => x.startsWith('Va un domiciliario'))).toBe(true)
    // Una segunda vez: ya tiene mandado.
    expect(await codigoDe(api.servicios.solicitar(sol))).toBe('no_permitido')
  })

  it('sin confirmar, o con el mandado ya pedido, no deja pedirlo', async () => {
    await como(LAURA)
    const r = await api.plaza.pedirQueMeLoTraigan(BICI)
    const sol = { tipo: 'mandado' as const, subtipo: 'paquete' as const, origen: CASA, destino: { texto: 'Carrera 4', punto: { lat: 5.94, lng: -73.61 } }, formaPago: 'efectivo' as const, descripcion: 'Bici', plazaRecogidaId: r.id }
    expect(await codigoDe(api.servicios.solicitar(sol))).toBe('no_permitido')
    expect(await codigoDe(api.servicios.solicitar({ ...sol, tipo: 'personas', subtipo: undefined }))).toBe('datos_invalidos')
  })

  it('el vendedor puede decir que no, con motivo; el comprador puede volver a pedir', async () => {
    await como(LAURA)
    const r = await api.plaza.pedirQueMeLoTraigan(BICI)
    await como(ANDRES)
    const no = await api.plaza.responderRecogida(r.id, false, undefined, 'Ya está apartada')
    expect(no).toMatchObject({ estado: 'rechazada', motivoRechazo: 'Ya está apartada' })
    await como(LAURA)
    expect(titulos(LAURA)).toContain('No se puede recoger')
    expect((await api.plaza.pedirQueMeLoTraigan(BICI)).id).not.toBe(r.id)
  })

  it('al marcarla vendida se cierran las solicitudes que esperaban al vendedor', async () => {
    await como(LAURA)
    const r = await api.plaza.pedirQueMeLoTraigan(BICI)
    await como(ANDRES)
    await api.plaza.marcarVendida(BICI)
    expect(leer().plazaRecogidas.find((x) => x.id === r.id)).toMatchObject({ estado: 'rechazada', motivoRechazo: 'Ya se vendió' })
  })

  it('desde la app de prestadores no se pide domicilio', async () => {
    await como('p-01')
    expect(await codigoDe(api.plaza.pedirQueMeLoTraigan(BICI))).toBe('no_permitido')
  })
})

describe('Bots y escenario "Venta con domicilio"', () => {
  it('el vendedor bot confirma solo a los segundos configurados', async () => {
    await como(LAURA)
    const r = await api.plaza.pedirQueMeLoTraigan(MOCHILAS)
    escribir((db) => pasoPlaza(db, ahora()))
    expect(leer().plazaRecogidas.find((x) => x.id === r.id)!.estado).toBe('esperando_vendedor')
    escribir((db) => pasoPlaza(db, ahora() + P.segundosBotConfirmaRecogida * 1000))
    const ya = await api.plaza.recogida(r.id)
    expect(ya).toMatchObject({ estado: 'confirmada', puedePedirDomicilio: true })
    expect(ya.origen?.texto).toBe(TEXTO_DONDE_VENDEDOR)
  })

  it('un vecino bot compra la bicicleta de Andrés; al confirmar, el bot pide el mandado', async () => {
    plazaMercadoSim.ventaConDomicilio(BICI)
    const r = leer().plazaRecogidas.at(-1)!
    expect(r).toMatchObject({ publicacionId: BICI, vendedorId: ANDRES, estado: 'esperando_vendedor' })
    await como(ANDRES)
    await api.plaza.responderRecogida(r.id, true, CASA)
    escribir((db) => pasoPlaza(db, ahora() + P.segundosBotConfirmaRecogida * 1000))
    const listo = leer().plazaRecogidas.find((x) => x.id === r.id)!
    expect(listo.servicioId).toBeDefined()
    const s = leer().servicios.find((x) => x.id === listo.servicioId)!
    expect(s).toMatchObject({ clienteId: r.compradorId, subtipo: 'paquete', estado: 'buscando' })
    expect(s.origen.texto).toBe(CASA.texto)
    expect(plazaMercadoSim.recogidas()[0]).toMatchObject({ servicioId: s.id })
  })
})
