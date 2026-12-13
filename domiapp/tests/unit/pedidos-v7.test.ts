import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { leer, mutar } from '@/mock/db'
import { ahora, avanzar } from '@/mock/clock'
import { admin } from '@/mock/server/admin'
import { avanzarBusquedas } from '@/mock/server/servicios'
import { cuentaDelDia } from '@/mock/server/rodamiento'
import { avanzarRutas, correrBotNegocios } from '@/mock/bots/negocios'
import { correrBots } from '@/mock/bots/servicios'
import { quitarPresencia } from '@/mock/presencia'
import { CONFIG, TIEMPO } from '@/domain/config'
import { montosPedido, precioRuta, rutaCompletaMinimo, subtotalPedido } from '@/domain/rules/pedidos'
import { precioSinMinimo, salidaDelDia } from '@/domain/rules/rutas'
import { claveDia } from '@/domain/rules/rodamiento'
import { esPrestador, type Pedido, type Punto, type Servicio } from '@/domain/types'
import { baseLimpia, otroTelefono } from './preparar'

// Las rutas sembradas salen a las 6 y 7 p. m.: con la hora real de la máquina (p. ej. 5:30 p. m.)
// la de hoy ya cerró. Se fija la fecha "real" a las 9 a. m. para que las pruebas no dependan de la hora.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 7, 9, 0, 0))
})
afterAll(() => {
  vi.useRealTimers()
})

const CENTRO: Punto = { lat: 5.9322, lng: -73.6156 }
const cerca = (norte: number, este = 0): Punto => ({ lat: CENTRO.lat + norte / 111_320, lng: CENTRO.lng + este / 110_800 })
const CASA = { texto: 'Calle 9 # 7-34', punto: cerca(250, -180) }

const pedido = (id: string): Pedido => leer().pedidos.find((p) => p.id === id)!
const servicio = (id: string): Servicio => leer().servicios.find((s) => s.id === id)!

async function como(id: string) {
  otroTelefono()
  await api.auth.entrarComoDemo(id)
}

/** Pone el reloj simulado hoy a la hora dada (las rutas sembradas salen a las 6 y 7 p. m.). */
function relojA(hhmm: string) {
  avanzar(salidaDelDia(ahora(), hhmm) - ahora())
  avanzarRutas()
}

/** Deja correr al negocio simulado: programa, pasa el tiempo y ejecuta. */
function negocioActua(seg = 31) {
  correrBotNegocios()
  avanzar(seg * 1000)
  correrBotNegocios()
}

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

/** El prestador acepta el servicio, llega al negocio y valida la recogida (código que le da el negocio). */
async function recoger(sid: string, pid: string) {
  await como(pid)
  const oferta = await api.servicios.ofertaActual()
  expect(oferta?.servicioId).toBe(sid)
  await api.servicios.aceptar(sid)
  avanzar(90 * TIEMPO.MIN)
  await api.servicios.marcarLlegada(sid)
  const msgs = await api.chat.mensajes(sid)
  const delNegocio = msgs.find((m) => m.texto?.startsWith('El negocio te da el código'))
  expect(delNegocio?.texto).toContain(servicio(sid).codigos.recogida)
  return api.servicios.validarCodigo(sid, servicio(sid).codigos.recogida)
}

describe('V7: reglas puras', () => {
  it('RN-44: precio de la ruta 18.000 / 4 + 1.500 = 6.000; sin mínimo sube', () => {
    expect(precioRuta(18_000, 4)).toBe(6000)
    expect(precioRuta(16_000, 4)).toBe(5500)
    expect(rutaCompletaMinimo(4, 4)).toBe(true)
    expect(rutaCompletaMinimo(3, 4)).toBe(false)
    const r = { origenMunicipioId: 'velez', destinoMunicipioId: 'barbosa', precioPorPedido: 6000 }
    expect(precioSinMinimo(r, 3)).toBe(7500)
    expect(precioSinMinimo(r, 2)).toBe(10_500)
    expect(precioSinMinimo(r, 8)).toBe(6000)
  })

  it('RN-16: montos por forma de pago y subtotal sin faltantes (totales del carrito)', () => {
    expect(montosPedido(20_000, 3500, 'todo_transferencia')).toEqual({ aTransferir: 23_500, aPagarAlDomiciliario: 0, adelanto: 0 })
    expect(montosPedido(20_000, 3500, 'pedido_transferencia')).toEqual({ aTransferir: 20_000, aPagarAlDomiciliario: 3500, adelanto: 0 })
    expect(montosPedido(20_000, 3500, 'contraentrega')).toEqual({ aTransferir: 0, aPagarAlDomiciliario: 23_500, adelanto: 20_000 })
    expect(subtotalPedido([{ precio: 1500, cantidad: 4 }, { precio: 2500, cantidad: 2, faltante: true }, { precio: 1000, cantidad: 1 }])).toBe(7000)
  })
})

describe('V7: negocios visibles (CU-35, CU-71, RN-38, RN-43)', () => {
  beforeEach(async () => {
    baseLimpia()
    relojA('10:00')
    await como('c-verificado')
  })

  it('filtra por municipio y categoría; otro municipio sin ruta no aparece', async () => {
    const mios = await api.negocios.listar({ alcance: 'mi_municipio' })
    expect(mios.length).toBe(7)
    expect(mios.every((r) => r.municipio === 'Barbosa')).toBe(true)
    // Burger del Parque abre a las 4 p. m.: cerrado y al final.
    expect(mios.find((r) => r.negocio.id === 'n-04')?.abierto).toBe(false)
    expect(mios.at(-1)?.abierto).toBe(false)

    const empanadas = await api.negocios.listar({ alcance: 'mi_municipio', categorias: ['Empanadas', 'Heladerías'] })
    expect(empanadas.map((r) => r.negocio.id).sort()).toEqual(['n-01', 'n-03'])
    expect((await api.negocios.listar({ alcance: 'mi_municipio', texto: 'almojabana' })).map((r) => r.negocio.id)).toEqual(['n-05'])

    const velez = await api.negocios.listar({ alcance: 'otro_municipio', municipioId: 'velez' })
    expect(velez.map((r) => r.negocio.id)).toEqual(['n-08']) // Bocadillos La Veleña no tiene ruta
    expect(velez[0]!.rutaAbierta?.estado).toBe('abierta')
    const cercanos = await api.negocios.listar({ alcance: 'cercanos' })
    expect(cercanos.map((r) => r.negocio.id).sort()).toEqual(['n-08', 'n-10'])
    expect(cercanos.every((r) => (r.distanciaKm ?? 0) > 0)).toBe(true)
    expect(await api.negocios.listar({ alcance: 'cercanos', categorias: ['Asaderos'] })).toHaveLength(1)

    const sinRuta = await api.negocios.obtener('n-09')
    expect(sinRuta.puedePedir).toBe(false)
    await expect(api.pedidos.enviar({ negocioId: 'n-09', items: [{ productoId: 'n-09-p0', cantidad: 1 }] })).rejects.toMatchObject({ codigo: 'no_permitido' })
    await expect(api.pedidos.enviar({ negocioId: 'n-04', items: [{ productoId: 'n-04-p0', cantidad: 1 }] })).rejects.toMatchObject({ codigo: 'no_permitido' })

    // Al cerrar la ruta de Vélez, el piqueteadero deja de aparecer.
    const ruta = leer().rutas.find((r) => r.negocioId === 'n-08' && r.estado === 'abierta')!
    admin.cerrarRuta(ruta.id)
    expect(await api.negocios.listar({ alcance: 'otro_municipio', municipioId: 'velez' })).toEqual([])
  })

  it('detalle, favoritos, categorías y rutas', async () => {
    const d = await api.negocios.obtener('n-01')
    expect(d.puedePedir).toBe(true)
    expect(d.productos.length).toBe(6)
    expect(d.resenas.length).toBeGreaterThanOrEqual(2)
    expect(d.resenas.length).toBeLessThanOrEqual(4)
    expect(d.negocio.cuenta?.numero).toBeTruthy()
    await api.negocios.marcarFavorito('n-01', true)
    await api.negocios.marcarFavorito('n-08', true)
    expect((await api.negocios.favoritos()).map((r) => r.negocio.id)).toEqual(['n-01', 'n-08'])
    await api.negocios.marcarFavorito('n-01', false)
    expect((await api.negocios.favoritos()).map((r) => r.favorito)).toEqual([true])
    expect(await api.negocios.categorias()).toContain('Comida típica')
    const rutas = await api.negocios.rutas()
    expect(rutas).toHaveLength(2)
    expect(rutas[0]).toMatchObject({ origen: 'Vélez', destino: 'Barbosa' })
    expect(rutas[0]!.ruta.precioPorPedido).toBe(6000)
    expect(rutas[0]!.faltanParaMinimo).toBeGreaterThan(0)
  })
})

describe('V7: pedido a un negocio hasta entregado (CU-36 a CU-40, CU-55)', () => {
  beforeEach(() => {
    baseLimpia()
    relojA('10:00')
    soloEnTurno(['p-04', 'k-01'])
  })

  it('contraentrega: chat, confirmación, domiciliario, código del negocio, entrega y reseña', async () => {
    await como('c-verificado')
    const v = await api.pedidos.enviar({ negocioId: 'n-01', items: [{ productoId: 'n-01-p0', cantidad: 4 }, { productoId: 'n-01-p4', cantidad: 2 }] })
    expect(v.pedido.estado).toBe('enviado')
    expect(v.pedido.subtotal).toBe(4 * 1500 + 2 * 2500)
    const chat = await api.chatNegocio.mensajes('n-01')
    expect(chat.at(-1)).toMatchObject({ de: 'cliente', tipo: 'pedido', pedidoId: v.pedido.id })
    await expect(api.pedidos.definirEntrega(v.pedido.id, CASA, 'contraentrega')).rejects.toMatchObject({ codigo: 'no_permitido' })

    negocioActua()
    expect(pedido(v.pedido.id).estado).toBe('confirmado')
    expect((await api.chatNegocio.chats())[0]).toMatchObject({ negocio: { id: 'n-01' } })

    const e = await api.pedidos.definirEntrega(v.pedido.id, CASA, 'contraentrega')
    expect(e.pedido.estado).toBe('preparando')
    expect(e.aPagarAlDomiciliario).toBe(e.pedido.total)
    expect(e.cuentaNegocio).toBeUndefined()
    expect(e.puede.cancelar).toBe(true)

    admin.pedirDomiciliario(v.pedido.id, false)
    const p = pedido(v.pedido.id)
    expect(p.estado).toBe('con_domiciliario')
    const s = servicio(p.servicioId!)
    expect(s).toMatchObject({ tipo: 'pedido', estado: 'buscando', negocioId: 'n-01', pedidoId: p.id, tarifa: p.domicilio, adelanto: p.subtotal, formaPago: 'efectivo' })
    await expect(api.pedidos.cancelar(p.id)).rejects.toMatchObject({ codigo: 'no_permitido' })
    await expect(api.servicios.cancelar(s.id)).rejects.toMatchObject({ codigo: 'no_permitido' })

    avanzarBusquedas()
    expect(s.busqueda?.oferta).toBeUndefined() // copia vieja: se lee de nuevo
    expect(servicio(s.id).busqueda?.oferta?.prestadorId).toBe('p-04') // nunca el conductor de carga
    await como('p-04')
    expect(await api.servicios.ofertaActual()).toMatchObject({ tipo: 'pedido', adelanto: p.subtotal, pedido: { negocio: 'Empanadas Doña Rosa', formaPago: 'contraentrega', productos: 6, cobrarAlEntregar: p.total } })
    const enCamino = await recoger(s.id, 'p-04')
    expect(enCamino.servicio.estado).toBe('en_camino_entregar')
    expect(enCamino.pedido?.cobrarAlEntregar).toBe(p.total)

    // El cliente ve solo el código de entrega y no ve el mensaje del código de recogida.
    await como('c-verificado')
    const vc = await api.servicios.obtener(s.id)
    expect(vc.servicio.codigos).toEqual({ recogida: '', entrega: servicio(s.id).codigos.entrega })
    expect(vc.pedido).toMatchObject({ id: p.id, negocio: { nombre: 'Empanadas Doña Rosa' } })
    expect((await api.chat.mensajes(s.id)).some((m) => m.texto?.startsWith('El negocio te da'))).toBe(false)

    await como('p-04')
    avanzar(30 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(s.id)
    await api.servicios.validarCodigo(s.id, servicio(s.id).codigos.entrega)
    expect((await api.servicios.finalizar(s.id)).servicio.estado).toBe('finalizado')
    expect(pedido(p.id).estado).toBe('entregado')

    await como('c-verificado')
    const fin = await api.pedidos.obtener(p.id)
    expect(fin.puede.resenar).toBe(true)
    const antes = leer().negocios.find((n) => n.id === 'n-01')!
    await api.negocios.resenar(p.id, 5, 'Llegaron calienticas')
    const despues = leer().negocios.find((n) => n.id === 'n-01')!
    expect(despues.totalResenas).toBe(antes.totalResenas + 1)
    expect((await api.negocios.obtener('n-01')).resenas[0]).toMatchObject({ autor: 'Andrés P.', estrellas: 5, texto: 'Llegaron calienticas' })
    await expect(api.negocios.resenar(p.id, 4)).rejects.toMatchObject({ codigo: 'no_permitido' })
  })

  it('transferencia: pago no aparece, nuevo comprobante, domiciliario programado y entregado', async () => {
    admin.escenario('pago_no_aparece')
    admin.configurarBots({ probProgramado: 1 })
    await como('c-verificado')
    const v = await api.pedidos.enviar({ negocioId: 'n-02', items: [{ productoId: 'n-02-p1', cantidad: 1 }, { productoId: 'n-02-p3', cantidad: 2 }] })
    negocioActua()
    const e = await api.pedidos.definirEntrega(v.pedido.id, CASA, 'todo_transferencia')
    expect(e.pedido.estado).toBe('esperando_pago')
    expect(e.aTransferir).toBe(e.pedido.total)
    expect(e.aPagarAlDomiciliario).toBe(0)
    expect(e.cuentaNegocio?.banco).toBeTruthy()

    const r1 = await api.pedidos.subirComprobante(v.pedido.id, 'data:image/png;base64,AAA')
    expect(r1.pedido.estado).toBe('pago_en_revision')
    expect(r1.puede.subirComprobante).toBe(false)
    negocioActua()
    const noAparece = await api.pedidos.obtener(v.pedido.id)
    expect(noAparece.pedido.pagoNoAparece).toBe(true)
    expect(noAparece.puede.subirComprobante).toBe(true)
    expect((await api.chatNegocio.mensajes('n-02')).at(-1)?.texto).toContain('No nos aparece')

    await api.pedidos.subirComprobante(v.pedido.id, 'data:image/png;base64,BBB')
    negocioActua()
    expect(pedido(v.pedido.id).estado).toBe('preparando')
    negocioActua(25) // pide domiciliario programado (~20 min)
    const p = pedido(v.pedido.id)
    expect(p.estado).toBe('con_domiciliario')
    expect(p.saleEn).toBeDefined()
    const sid = p.servicioId!
    expect(servicio(sid).estado).toBe('programado')
    expect(servicio(sid).adelanto).toBeUndefined()
    avanzarBusquedas()
    expect(servicio(sid).estado).toBe('programado')

    avanzar(p.saleEn! - CONFIG.buscarAntesDeProgramadoMs - ahora())
    avanzarBusquedas()
    expect(servicio(sid).estado).toBe('buscando')
    await como('p-04')
    expect(await api.servicios.ofertaActual()).toMatchObject({ programadoPara: p.saleEn, pedido: { formaPago: 'todo_transferencia', cobrarAlEntregar: 0 } })
    await api.servicios.aceptar(sid)
    expect((await api.servicios.programados()).map((x) => x.servicio.id)).toEqual([sid])
    avanzar(90 * TIEMPO.MIN)
    expect(await api.servicios.programados()).toEqual([])
    await api.servicios.marcarLlegada(sid)
    await api.servicios.validarCodigo(sid, servicio(sid).codigos.recogida)
    avanzar(30 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(sid)
    await api.servicios.validarCodigo(sid, servicio(sid).codigos.entrega)
    await api.servicios.finalizar(sid)
    expect(pedido(p.id).estado).toBe('entregado')
  })

  it('falta un producto (CU-37 2a) y cancelar antes del domiciliario', async () => {
    admin.escenario('falta_producto')
    await como('c-basico')
    const v = await api.pedidos.enviar({ negocioId: 'n-03', items: [{ productoId: 'n-03-p0', cantidad: 1 }, { productoId: 'n-03-p1', cantidad: 2 }] })
    negocioActua()
    const p = pedido(v.pedido.id)
    expect(p.estado).toBe('confirmado')
    expect(p.items[1]!.faltante).toBe(true)
    expect(p.subtotal).toBe(9000)
    expect((await api.chatNegocio.mensajes('n-03')).some((m) => m.texto?.includes('se nos acabó Jugo en agua'))).toBe(true)
    const c = await api.pedidos.cancelar(p.id)
    expect(c.pedido).toMatchObject({ estado: 'cancelado', canceladoPor: 'cliente' })
    // Un pedido escrito a mano: el negocio le pone el valor al confirmar.
    const libre = await api.pedidos.enviar({ negocioId: 'n-03', items: [], textoLibre: 'Dos salpicones grandes sin helado' })
    admin.confirmarPedido(libre.pedido.id)
    expect(pedido(libre.pedido.id).subtotal).toBeGreaterThan(0)
    expect(() => admin.confirmarPedido(libre.pedido.id)).toThrow()
  })
})

describe('V7: rutas compartidas (CU-69, CU-70, CU-71)', () => {
  beforeEach(() => {
    baseLimpia()
    relojA('10:00')
    soloEnTurno(['p-04'])
  })

  const rutaVelez = () => leer().rutas.find((r) => r.negocioId === 'n-08' && r.estado !== 'cancelada' && r.saleEn === salidaDelDia(ahora(), '18:00'))!

  it('cierre con mínimo: los clientes bot completan y la ruta queda lista', async () => {
    const r = rutaVelez()
    expect(r.estado).toBe('abierta')
    avanzar(r.cierraEn - ahora())
    avanzarRutas()
    const x = rutaVelez()
    expect(x.estado).toBe('lista')
    expect(x.pedidos.length).toBeGreaterThanOrEqual(x.minimo)
    // Siempre hay alguna ruta abierta: se abrió la de mañana.
    expect(leer().rutas.some((y) => y.negocioId === 'n-08' && y.estado === 'abierta' && y.saleEn > x.saleEn)).toBe(true)
  })

  it('cierre sin mínimo: el negocio propone un precio mayor; quien rechaza queda cancelado', async () => {
    admin.escenario('ruta_sin_minimo')
    await como('c-verificado')
    const r0 = rutaVelez()
    const v = await api.pedidos.enviar({ negocioId: 'n-08', items: [{ productoId: 'n-08-p0', cantidad: 1 }], rutaId: r0.id })
    expect(v.pedido.domicilio).toBe(6000)
    expect(v.ruta?.miPedidoId).toBe(v.pedido.id)
    await expect(api.pedidos.enviar({ negocioId: 'n-08', items: [{ productoId: 'n-08-p0', cantidad: 1 }], rutaId: r0.id })).rejects.toMatchObject({ codigo: 'no_permitido' })
    const n = rutaVelez().pedidos.length
    expect(n).toBeLessThan(4)

    admin.cerrarRuta(r0.id)
    expect(rutaVelez().estado).toBe('sin_minimo')
    const conPropuesta = await api.pedidos.obtener(v.pedido.id)
    expect(conPropuesta.puede.responderPropuestaRuta).toBe(true)
    expect(conPropuesta.pedido.propuestaRuta).toEqual({ domicilio: precioSinMinimo(r0, n), estado: 'propuesta' })
    expect(leer().servicios.some((s) => s.rutaId === r0.id)).toBe(false) // no genera servicio

    const rechazo = await api.pedidos.responderPropuestaRuta(v.pedido.id, false)
    expect(rechazo.pedido.estado).toBe('cancelado')
    negocioActua(16) // los clientes bot aceptan
    expect(rutaVelez().estado).toBe('lista')
    const bots = leer().pedidos.filter((p) => p.rutaId === r0.id && p.estado !== 'cancelado')
    expect(bots.every((p) => p.propuestaRuta?.estado === 'aceptada' && p.domicilio === precioSinMinimo(r0, n))).toBe(true)
  })

  it('ruta con 2 entregas: un código por parada, cada cliente ve solo el suyo, comisión de ruta', async () => {
    admin.escenario('ruta_sin_minimo') // nadie más se suma
    const r0 = rutaVelez()
    mutar((db) => {
      const r = db.rutas.find((x) => x.id === r0.id)!
      r.pedidos = r.pedidos.slice(0, 1)
      r.minimo = 2
    })
    await como('c-verificado')
    const v = await api.pedidos.enviar({ negocioId: 'n-08', items: [{ productoId: 'n-08-p1', cantidad: 1 }], rutaId: r0.id })
    negocioActua()
    await expect(api.pedidos.definirEntrega(v.pedido.id, { texto: 'Parque de Vélez', punto: { lat: 6.0128, lng: -73.673 } }, 'contraentrega')).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    const e = await api.pedidos.definirEntrega(v.pedido.id, CASA, 'pedido_transferencia')
    expect(e.pedido.domicilio).toBe(6000)
    await api.pedidos.subirComprobante(v.pedido.id, 'data:image/png;base64,AAA')
    negocioActua()
    expect(pedido(v.pedido.id).estado).toBe('preparando')

    avanzar(r0.cierraEn - ahora())
    avanzarRutas()
    expect(rutaVelez().estado).toBe('lista')
    avanzar(r0.saleEn - CONFIG.buscarAntesDeProgramadoMs - ahora())
    avanzarRutas()
    const r = rutaVelez()
    expect(r.estado).toBe('en_curso')
    const s = servicio(r.servicioId!)
    expect(s).toMatchObject({ tipo: 'pedido', esRutaCompartida: true, estado: 'buscando', entregaActual: 0, programadoPara: r.saleEn })
    expect(s.entregas).toHaveLength(2)
    expect(pedido(v.pedido.id).estado).toBe('con_domiciliario')
    const mia = s.entregas!.findIndex((x) => x.clienteId === 'c-verificado')

    avanzarBusquedas()
    await como('p-04')
    expect(await api.servicios.ofertaActual()).toMatchObject({ ruta: { entregas: 2, destinoMunicipio: 'Barbosa' } })
    await recoger(s.id, 'p-04')

    // Prestador: todas las paradas, sin códigos, con lo que cobra en cada una.
    const vp = await api.servicios.obtener(s.id)
    expect(vp.entregas).toHaveLength(2)
    expect(vp.entregas!.every((x) => !x.codigo && x.nombreCliente && x.cobrarAlEntregar !== undefined)).toBe(true)
    expect(vp.entregas![mia]!.cobrarAlEntregar).toBe(6000)
    expect(vp.servicio.entregas!.every((x) => x.codigo === '')).toBe(true)
    // Cliente: todas las paradas, solo la suya con código y dirección.
    await como('c-verificado')
    const vc = await api.servicios.obtener(s.id)
    expect(vc.entregaActual).toBe(mia)
    expect(vc.entregas).toHaveLength(2)
    expect(vc.entregas![mia]!.codigo).toBe(s.entregas![mia]!.codigo)
    expect(vc.entregas![1 - mia]!.codigo).toBeUndefined()
    expect(vc.entregas![1 - mia]!.clienteId).toBe('')
    expect(vc.servicio.entregas).toBeUndefined()
    expect(vc.servicio.codigos).toEqual({ recogida: '', entrega: s.entregas![mia]!.codigo })
    expect(vc.pedido?.id).toBe(v.pedido.id)
    expect((await api.servicios.activo())?.servicio.id).toBe(s.id)

    await como('p-04')
    for (let i = 0; i < 2; i++) {
      avanzar(60 * TIEMPO.MIN) // de Vélez a Barbosa son ~13 km
      const llego = await api.servicios.marcarLlegada(s.id)
      expect(llego.entregas![i]!.llegadaEn).toBeDefined()
      expect(llego.puede.finalizar).toBe(false)
      await expect(api.servicios.validarCodigo(s.id, s.entregas![1 - i]!.codigo === s.entregas![i]!.codigo ? 'xxxx' : s.entregas![1 - i]!.codigo)).rejects.toMatchObject({ codigo: 'codigo_invalido' })
      const ok = await api.servicios.validarCodigo(s.id, s.entregas![i]!.codigo)
      expect(pedido(s.entregas![i]!.pedidoId).estado).toBe('entregado')
      expect(ok.entregas![i]!.entregadaEn).toBeDefined()
      expect(ok.puede.finalizar).toBe(i === 1)
    }
    const fin = await api.servicios.finalizar(s.id)
    expect(fin.servicio.estado).toBe('finalizado')
    expect(rutaVelez().estado).toBe('finalizada')
    expect(cuentaDelDia(leer(), 'p-04', claveDia(ahora())).rutasCompartidas).toBe(1)
  })
})

describe('V7: los bots llevan pedidos y rutas solos', () => {
  beforeEach(() => {
    baseLimpia()
    relojA('10:00')
    soloEnTurno(['p-04', 'p-06'])
  })

  /** Ticks del Temporizador con el reloj corriendo de a 20 s. */
  function correr(minutos: number) {
    for (let i = 0; i < minutos * 3; i++) {
      avanzarRutas()
      avanzarBusquedas()
      correrBots()
      correrBotNegocios()
      avanzar(20_000)
    }
  }

  it('pedido de un cliente bot y ruta compartida hasta finalizar', async () => {
    admin.configurarBots({ probAceptar: 1 })
    await como('c-basico')
    const v = await api.pedidos.enviar({ negocioId: 'n-05', items: [{ productoId: 'n-05-p0', cantidad: 6 }, { productoId: 'n-05-p4', cantidad: 2 }] })
    quitarPresencia('c-basico')
    correr(90)
    expect(pedido(v.pedido.id).estado).toBe('entregado')
    expect(servicio(pedido(v.pedido.id).servicioId!).estado).toBe('finalizado')

    const r0 = leer().rutas.find((r) => r.negocioId === 'n-08' && r.saleEn === salidaDelDia(ahora(), '18:00'))!
    avanzar(r0.cierraEn - 15 * TIEMPO.MIN - ahora())
    correr(15 + 50 + 150)
    const r = leer().rutas.find((x) => x.id === r0.id)!
    expect(r.estado).toBe('finalizada')
    const s = servicio(r.servicioId!)
    expect(s.estado).toBe('finalizado')
    expect(s.entregas!.every((e) => e.entregadaEn !== undefined)).toBe(true)
    expect(r.pedidos.map(pedido).filter((p) => p.estado !== 'cancelado').every((p) => p.estado === 'entregado')).toBe(true)
  }, 30_000) // recorre el pedido completo con los bots: tarda más que el límite de 5 s
})
