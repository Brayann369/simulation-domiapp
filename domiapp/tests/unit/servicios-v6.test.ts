import { beforeEach, describe, expect, it } from 'vitest'
import { api, type SolicitudServicio } from '@/api'
import { leer, mutar } from '@/mock/db'
import { ahora, avanzar } from '@/mock/clock'
import { admin } from '@/mock/server/admin'
import { avanzarBusquedas } from '@/mock/server/servicios'
import { correrBots } from '@/mock/bots/servicios'
import { quitarPresencia } from '@/mock/presencia'
import { CONFIG, TIEMPO } from '@/domain/config'
import { calcularTarifa, recargoCompras } from '@/domain/rules/tarifa'
import { esDelicado, etapaCodigo, exigeVerificado, puedeFinalizar } from '@/domain/rules/tipos'
import { ordenarResponsables } from '@/domain/rules/asignacion'
import { esPrestador, type Punto, type Servicio } from '@/domain/types'
import { baseLimpia, otroTelefono } from './preparar'

const CENTRO: Punto = { lat: 5.9322, lng: -73.6156 }
const cerca = (norte: number, este = 0): Punto => ({ lat: CENTRO.lat + norte / 111_320, lng: CENTRO.lng + este / 110_800 })

const TRASLADO: SolicitudServicio = {
  tipo: 'personas',
  origen: { texto: 'Parque principal', punto: cerca(0) },
  destino: { texto: 'Hospital', punto: cerca(700) },
  formaPago: 'efectivo',
}
const NINO: SolicitudServicio = { ...TRASLADO, paraNino: true, recibe: { nombre: 'Abuela Rosa' } }
const COMPRAS: SolicitudServicio = {
  tipo: 'mandado',
  subtipo: 'compras',
  origen: { texto: 'Plaza de mercado', punto: cerca(0) },
  destino: { texto: 'Calle 9 # 7-34', punto: cerca(700) },
  formaPago: 'efectivo',
  listaCompras: [{ texto: 'Tomate', cantidad: '1 libra' }, { texto: 'Yuca', cantidad: '1 libra' }, { texto: 'Arroz' }],
}
const PAGO: SolicitudServicio = {
  tipo: 'mandado',
  subtipo: 'pago',
  origen: { texto: 'Casa', punto: cerca(0) },
  destino: { texto: 'Efecty del parque', punto: cerca(700) },
  formaPago: 'efectivo',
  pago: { que: 'Recibo de la luz', donde: 'Efecty del parque', valor: 85_000 },
}
const ACARREO: SolicitudServicio = {
  tipo: 'acarreo',
  origen: { texto: 'Ferretería', punto: cerca(0) },
  destino: { texto: 'Finca', punto: cerca(700) },
  formaPago: 'efectivo',
  carga: { descripcion: 'Bultos de cemento', cantidad: '10', tamano: 'grande' },
}

function servicio(id: string): Servicio {
  return leer().servicios.find((s) => s.id === id)!
}

/** Solo estos prestadores quedan activos, en este orden de cercanía al origen. */
function soloEnTurno(ids: string[]) {
  mutar((db) => {
    for (const p of db.usuarios.filter(esPrestador)) {
      const i = ids.indexOf(p.id)
      p.rechazos = { dia: '', cantidad: 0 }
      p.retardo = { minutos: 0 }
      if (i < 0) {
        p.disponibilidad = { activo: false }
        continue
      }
      p.disponibilidad = { activo: true, desde: ahora(), serviciosTurno: 0 }
      p.ubicacion = cerca(-100 - 200 * i)
    }
  })
}

async function como(id: string) {
  otroTelefono()
  await api.auth.entrarComoDemo(id)
}

async function pedir(sol: SolicitudServicio, cliente = 'c-verificado'): Promise<string> {
  await como(cliente)
  const v = await api.servicios.solicitar(sol)
  avanzarBusquedas()
  return v.servicio.id
}

/** El prestador acepta y llega al origen. */
async function aceptarYLlegar(id: string, pid: string) {
  await como(pid)
  await api.servicios.aceptar(id)
  avanzar(5 * TIEMPO.MIN)
  return api.servicios.marcarLlegada(id)
}

describe('V6: reglas por tipo (funciones puras)', () => {
  it('tarifas: personas mínimo $3.500, compras y pago entre $4.000 y $10.000, acarreo por acordar', () => {
    expect(calcularTarifa({ tipo: 'personas', distanciaM: 400, fueraDelPueblo: false }).tarifa).toBe(CONFIG.tarifas.minimoPueblo)
    const base = calcularTarifa({ tipo: 'mandado', subtipo: 'compras', distanciaM: 400, fueraDelPueblo: false, lugares: 1, renglones: 3 })
    expect(base.tarifa).toBe(4000)
    expect(calcularTarifa({ tipo: 'mandado', subtipo: 'compras', distanciaM: 0, fueraDelPueblo: false, renglones: 2 }).tarifa).toBe(4000)
    // 3 lugares (+$2.000) y 10 renglones (+$1.000)
    expect(recargoCompras(3, 10)).toBe(3000)
    expect(calcularTarifa({ tipo: 'mandado', subtipo: 'compras', distanciaM: 400, fueraDelPueblo: false, lugares: 3, renglones: 10 }).tarifa).toBe(7000)
    expect(calcularTarifa({ tipo: 'mandado', subtipo: 'compras', distanciaM: 400, fueraDelPueblo: false, lugares: 9, renglones: 40 }).tarifa).toBe(10000)
    // Pago: ida y vuelta (2 km × 2 = 4 km → 2,5 km extra × $700 = $1.750 → $6.000)
    expect(calcularTarifa({ tipo: 'mandado', subtipo: 'pago', distanciaM: 2000, fueraDelPueblo: false }).tarifa).toBe(6000)
    expect(calcularTarifa({ tipo: 'mandado', subtipo: 'pago', distanciaM: 60_000, fueraDelPueblo: false }).tarifa).toBe(10000)
    const a = calcularTarifa({ tipo: 'acarreo', distanciaM: 900, fueraDelPueblo: false })
    expect(a.tarifa).toBeNull()
    expect(a.motivoPorAcordar).toContain('12.000')
    expect(calcularTarifa({ tipo: 'mandado', subtipo: 'compras', distanciaM: 900, fueraDelPueblo: true }).tarifa).toBeNull()
  })

  it('verificación, delicados y etapas de código', () => {
    expect(exigeVerificado({ tipo: 'personas' })).toBe(true)
    expect(exigeVerificado({ tipo: 'mandado', subtipo: 'pago' })).toBe(true)
    expect(exigeVerificado({ tipo: 'mandado', subtipo: 'compras' })).toBe(false)
    expect(exigeVerificado({ tipo: 'acarreo' })).toBe(false)
    expect(esDelicado({ tipo: 'personas', paraNino: true })).toBe(true)
    expect(esDelicado({ tipo: 'personas' })).toBe(false)
    expect(esDelicado({ tipo: 'mandado', subtipo: 'pago' })).toBe(true)
    const s = (extra: Partial<Servicio>): Servicio => ({
      id: 's',
      tipo: 'personas',
      clienteId: 'c',
      origen: { texto: 'A', punto: CENTRO },
      destino: { texto: 'B', punto: cerca(800) },
      fueraDelPueblo: false,
      tarifa: 3500,
      formaPago: 'efectivo',
      codigos: { recogida: '1111', entrega: '2222' },
      estado: 'en_camino_recoger',
      eventos: [],
      creadoEn: 0,
      ...extra,
    })
    expect(etapaCodigo(s({}))).toBe('recogida')
    expect(etapaCodigo(s({ estado: 'en_camino_entregar' }))).toBeNull()
    expect(puedeFinalizar(s({ estado: 'en_camino_entregar', llegadaEn: 1 }))).toBe(true)
    expect(puedeFinalizar(s({ estado: 'en_camino_entregar', llegadaEn: 1, paraNino: true }))).toBe(false)
    expect(puedeFinalizar(s({ estado: 'en_camino_entregar', llegadaEn: 1, paraNino: true, fotoEntrega: 'x' }))).toBe(true)
    expect(etapaCodigo(s({ tipo: 'mandado', subtipo: 'compras' }))).toBeNull()
    expect(etapaCodigo(s({ tipo: 'mandado', subtipo: 'compras', estado: 'en_camino_entregar' }))).toBe('entrega')
    expect(etapaCodigo(s({ tipo: 'mandado', subtipo: 'pago' }))).toBe('recogida')
    expect(etapaCodigo(s({ tipo: 'mandado', subtipo: 'pago', estado: 'en_camino_entregar' }))).toBeNull()
    expect(etapaCodigo(s({ tipo: 'mandado', subtipo: 'pago', estado: 'en_camino_entregar', comprobante: { foto: 'x', total: 1, en: 1 } }))).toBe('entrega')
    expect(etapaCodigo(s({ tipo: 'acarreo', estado: 'en_camino_entregar' }))).toBe('entrega')
  })

  it('responsables: aprobados con 4,5 o más, libres, ordenados por calificación y distancia', () => {
    const db = leer()
    const lista = ordenarResponsables(CENTRO, db.usuarios.filter(esPrestador), { ahora: ahora(), ocupados: new Set(['p-02']), bloqueados: [], descartados: [] })
    expect(lista.map((p) => p.id)).toEqual(['p-01', 'p-03'])
    expect(lista.every((p) => p.responsable && p.calificacion >= CONFIG.responsableCalificacionMinima)).toBe(true)
  })
})

describe('V6: traslado de personas (CU-32, RN-35)', () => {
  beforeEach(baseLimpia)

  it('cliente básico rechazado; solo código de recogida; finaliza en el destino sin código', async () => {
    soloEnTurno(['p-04'])
    await como('c-basico')
    await expect(api.servicios.solicitar(TRASLADO)).rejects.toMatchObject({ codigo: 'sin_verificar' })
    await expect(api.servicios.solicitar({ ...PAGO, responsableId: 'p-01' })).rejects.toMatchObject({ codigo: 'sin_verificar' })
    await expect(api.servicios.solicitar({ ...TRASLADO, tipo: 'pedido' })).rejects.toMatchObject({ codigo: 'no_permitido' })

    const id = await pedir(TRASLADO)
    expect(servicio(id).tarifa).toBe(3500)
    const { recogida } = servicio(id).codigos
    const llegada = await aceptarYLlegar(id, 'p-04')
    expect(llegada.etapaCodigo).toBe('recogida')
    expect(llegada.puedeV6.emergencia).toBe(true)
    const enRuta = await api.servicios.validarCodigo(id, recogida)
    expect(enRuta.servicio.estado).toBe('en_camino_entregar')
    expect(enRuta.etapaCodigo).toBeNull()
    expect(enRuta.puede.finalizar).toBe(false)
    await expect(api.servicios.finalizar(id)).rejects.toMatchObject({ codigo: 'no_permitido' })
    avanzar(10 * TIEMPO.MIN)
    const destino = await api.servicios.marcarLlegada(id)
    expect(destino.etapaCodigo).toBeNull()
    expect(destino.puede.validarCodigo).toBe(false)
    expect(destino.puede.finalizar).toBe(true)
    const fin = await api.servicios.finalizar(id)
    expect(fin.servicio.estado).toBe('finalizado')
    expect(fin.servicio.entregaValidadaEn).toBeUndefined()
    // Compras sin lugar: origen = destino se acepta con la tarifa mínima.
    await como('c-basico')
    const mismo = await api.servicios.solicitar({ ...COMPRAS, origen: { texto: 'Centro', punto: cerca(0) }, destino: { texto: 'Casa', punto: cerca(0) } })
    expect(mismo.servicio.tarifa).toBe(CONFIG.tarifas.mandadoMin)
  })
})

describe('V6: traslado de un niño (CU-33, CU-34, CU-47, RN-12, RN-27)', () => {
  beforeEach(baseLimpia)

  it('sin responsables en turno no deja continuar', async () => {
    soloEnTurno(['p-04', 'p-06'])
    await como('c-verificado')
    expect(await api.servicios.responsablesDisponibles(cerca(0))).toEqual([])
    await expect(api.servicios.solicitar({ ...NINO, responsableId: 'p-01' })).rejects.toMatchObject({
      codigo: 'no_permitido',
      message: 'No hay domiciliarios responsables en turno',
    })
  })

  it('la oferta va solo al elegido; si rechaza, el cliente elige otro', async () => {
    soloEnTurno(['p-04', 'p-03', 'p-01'])
    await como('c-verificado')
    const lista = await api.servicios.responsablesDisponibles(cerca(0))
    expect(lista.map((r) => r.id)).toEqual(['p-01', 'p-03'])
    expect(lista[0]).toMatchObject({ responsable: true, nombre: 'Carlos Ruiz' })
    expect(lista[0]!.distanciaM).toBeGreaterThan(0)
    await expect(api.servicios.solicitar(NINO)).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    await expect(api.servicios.solicitar({ ...NINO, responsableId: 'p-04' })).rejects.toMatchObject({ codigo: 'no_permitido' })

    const id = await pedir({ ...NINO, responsableId: 'p-01' })
    expect(servicio(id).busqueda?.oferta?.prestadorId).toBe('p-01') // p-04 está más cerca pero no es responsable
    await como('p-01')
    const oferta = await api.servicios.ofertaActual()
    expect(oferta).toMatchObject({ paraNino: true, elegido: true })
    await api.servicios.rechazar(id)
    avanzarBusquedas()
    expect(servicio(id).esperandoEleccion).toBe(true)
    expect(servicio(id).busqueda?.oferta).toBeUndefined()

    await como('c-verificado')
    expect((await api.servicios.obtener(id)).puedeV6.elegirOtroResponsable).toBe(true)
    await expect(api.servicios.elegirResponsable(id, 'p-04')).rejects.toMatchObject({ codigo: 'no_permitido' })
    const v = await api.servicios.elegirResponsable(id, 'p-03')
    expect(v.servicio.esperandoEleccion).toBe(false)
    avanzarBusquedas()
    expect(servicio(id).busqueda?.oferta?.prestadorId).toBe('p-03')

    // Si la deja vencer, también se pide elegir otro (no pasa al siguiente).
    avanzar(CONFIG.tiempos.aceptarOfertaMs + 1000)
    avanzarBusquedas()
    expect(servicio(id).esperandoEleccion).toBe(true)
    expect(servicio(id).busqueda?.oferta).toBeUndefined()
  })

  it('no finaliza sin la foto de entrega; la foto llega al chat', async () => {
    soloEnTurno(['p-01'])
    const id = await pedir({ ...NINO, responsableId: 'p-01' })
    await aceptarYLlegar(id, 'p-01')
    await api.servicios.validarCodigo(id, servicio(id).codigos.recogida)
    avanzar(10 * TIEMPO.MIN)
    const v = await api.servicios.marcarLlegada(id)
    expect(v.puede.finalizar).toBe(false)
    expect(v.puedeV6.fotoEntrega).toBe(true)
    expect(v.puedeV6.devolverNino).toBe(false)
    await expect(api.servicios.finalizar(id)).rejects.toMatchObject({ codigo: 'no_permitido' })
    await expect(api.servicios.devolverNino(id)).rejects.toMatchObject({ codigo: 'no_permitido' })
    const conFoto = await api.servicios.subirFotoEntrega(id, 'data:image/png;base64,AAA')
    expect(conFoto.puede.finalizar).toBe(true)
    expect((await api.chat.mensajes(id)).at(-1)).toMatchObject({ de: 'prestador', tipo: 'foto', foto: 'data:image/png;base64,AAA' })
    expect((await api.servicios.finalizar(id)).servicio.estado).toBe('finalizado')
  })

  it('nadie lo recibe: tras 3 min lo devuelve al origen y allí finaliza con foto', async () => {
    soloEnTurno(['p-01'])
    const id = await pedir({ ...NINO, responsableId: 'p-01' })
    await aceptarYLlegar(id, 'p-01')
    await api.servicios.validarCodigo(id, servicio(id).codigos.recogida)
    avanzar(10 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(id)
    avanzar(CONFIG.tiempos.esperaEntregaNinoMs + 1000)
    expect((await api.servicios.obtener(id)).puedeV6.devolverNino).toBe(true)
    const vuelta = await api.servicios.devolverNino(id)
    expect(vuelta.servicio.devolucion).toBe(true)
    expect(vuelta.servicio.llegadaEn).toBeUndefined()
    expect(vuelta.recorrido?.hasta).toEqual(servicio(id).origen.punto)
    expect(vuelta.puede.finalizar).toBe(false)
    avanzar(10 * TIEMPO.MIN)
    const llego = await api.servicios.marcarLlegada(id)
    expect(llego.servicio.eventos.at(-1)?.tipo).toBe('llegada_regreso')
    await expect(api.servicios.finalizar(id)).rejects.toMatchObject({ codigo: 'no_permitido' })
    await api.servicios.subirFotoEntrega(id, 'data:image/png;base64,BBB')
    const fin = await api.servicios.finalizar(id)
    expect(fin.servicio.estado).toBe('finalizado')
    const p01 = leer().usuarios.find((u) => u.id === 'p-01')
    expect(p01 && esPrestador(p01) ? p01.ubicacion : null).toEqual(servicio(id).origen.punto)
  })

  it('bots: escenario "Nadie recibe al niño" termina con devolución y foto', async () => {
    admin.escenario('nadie_recibe_nino')
    soloEnTurno(['p-01'])
    const id = await pedir({ ...NINO, responsableId: 'p-01' })
    for (let i = 0; i < 400 && servicio(id).estado !== 'finalizado'; i++) {
      avanzar(5000)
      avanzarBusquedas()
      correrBots()
    }
    const s = servicio(id)
    expect(s.estado).toBe('finalizado')
    expect(s.devolucion).toBe(true)
    expect(s.fotoEntrega).toBeTruthy()
  })
})

describe('V6: mandado de compras (CU-43, CU-46, CU-65, RN-15, RN-35)', () => {
  beforeEach(baseLimpia)

  it('la factura reemplaza la recogida; el tope bloquea hasta acordar transferencia; código de entrega', async () => {
    soloEnTurno(['p-04'])
    const id = await pedir(COMPRAS, 'c-basico') // compras no exige verificación
    const s0 = servicio(id)
    expect(s0.listaCompras?.map((i) => i.id)).toEqual(['i1', 'i2', 'i3'])
    await como('p-04')
    expect((await api.servicios.ofertaActual())?.listaCompras).toBe(3)
    const llegada = await aceptarYLlegar(id, 'p-04')
    expect(llegada.etapaCodigo).toBeNull()
    expect(llegada.puede.validarCodigo).toBe(false)
    expect(llegada.puedeV6).toMatchObject({ editarCompras: true, subirComprobante: true, acordarTransferencia: false, emergencia: false })

    let v = await api.servicios.actualizarCompras(id, [
      { id: 'i1', comprado: true, precio: 60_000 },
      { id: 'i2', comprado: true, precio: 50_000 },
      { id: 'i3', noHabia: true, comprado: false, precio: 0 },
    ])
    expect(v.compras).toEqual({ total: 110_000, tope: CONFIG.adelantoMaximo, pasaTope: true })
    expect(v.puedeV6.acordarTransferencia).toBe(true)
    const textos = (await api.chat.mensajes(id)).map((m) => m.texto)
    expect(textos).toContain('No había: Arroz')
    await expect(api.servicios.subirComprobante(id, 'data:factura', 110_000)).rejects.toMatchObject({
      codigo: 'no_permitido',
      message: 'La compra pasa de $100.000: acuerden una transferencia por el chat',
    })
    v = await api.servicios.acordarTransferencia(id)
    expect(v.servicio.transferenciaAcordada).toBe(true)
    expect((await api.chat.mensajes(id)).at(-1)?.de).toBe('sistema')

    v = await api.servicios.subirComprobante(id, 'data:factura', 110_000)
    expect(v.servicio.estado).toBe('en_camino_entregar')
    expect(v.servicio.llegadaEn).toBeUndefined()
    expect(v.etapaCodigo).toBe('entrega')
    expect((await api.chat.mensajes(id)).at(-1)).toMatchObject({ tipo: 'foto', texto: 'Factura: $110.000' })
    await expect(api.servicios.actualizarCompras(id, [{ id: 'i3', comprado: true }])).rejects.toMatchObject({ codigo: 'no_permitido' })

    avanzar(10 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(id)
    await api.servicios.validarCodigo(id, s0.codigos.entrega)
    expect((await api.servicios.finalizar(id)).servicio.estado).toBe('finalizado')
    await como('c-basico')
    const vc = await api.servicios.obtener(id)
    expect(vc.prestador).toBeUndefined()
    expect(vc.servicio.listaCompras).toHaveLength(3)
    expect(vc.servicio.comprobante?.total).toBe(110_000)
    expect(vc.compras?.total).toBe(110_000)
  })

  it('bots: escenario "Compra de más de $100.000" acuerda transferencia y termina', async () => {
    admin.escenario('compra_cara')
    soloEnTurno(['p-04'])
    const id = await pedir(COMPRAS)
    quitarPresencia('c-verificado') // el cliente lo maneja el bot
    for (let i = 0; i < 400 && servicio(id).estado !== 'finalizado'; i++) {
      avanzar(5000)
      avanzarBusquedas()
      correrBots()
    }
    const s = servicio(id)
    expect(s.estado).toBe('finalizado')
    expect(s.transferenciaAcordada).toBe(true)
    expect(s.comprobante!.total).toBeGreaterThan(CONFIG.adelantoMaximo)
    expect(s.comprobante!.foto.startsWith('data:image/svg+xml')).toBe(true)
  })
})

describe('V6: pago de servicios o consignación (CU-45, RN-36)', () => {
  beforeEach(baseLimpia)

  it('código de recogida primero, recibo en el lugar de pago, regreso y código de entrega', async () => {
    soloEnTurno(['p-04', 'p-02'])
    const id = await pedir({ ...PAGO, responsableId: 'p-02' })
    const { recogida, entrega } = servicio(id).codigos
    expect(servicio(id).busqueda?.oferta?.prestadorId).toBe('p-02')
    await como('p-02')
    expect(await api.servicios.ofertaActual()).toMatchObject({ elegido: true, pago: { valor: 85_000 } })
    const llegada = await aceptarYLlegar(id, 'p-02')
    expect(llegada.etapaCodigo).toBe('recogida')
    expect(llegada.puedeV6.subirComprobante).toBe(false)
    await api.servicios.validarCodigo(id, recogida)
    avanzar(10 * TIEMPO.MIN)
    const enPago = await api.servicios.marcarLlegada(id)
    expect(enPago.etapaCodigo).toBeNull()
    expect(enPago.puedeV6.subirComprobante).toBe(true)
    const r = await api.servicios.subirComprobante(id, 'data:recibo', 85_000)
    expect(r.servicio.estado).toBe('en_camino_entregar')
    expect(r.recorrido?.hasta).toEqual(servicio(id).origen.punto)
    expect(r.etapaCodigo).toBe('entrega')
    expect(r.puede.validarCodigo).toBe(false) // aún no llega
    expect((await api.chat.mensajes(id)).some((m) => m.tipo === 'foto' && m.texto === 'Recibo: $85.000')).toBe(true)
    avanzar(10 * TIEMPO.MIN)
    const deVuelta = await api.servicios.marcarLlegada(id)
    expect(deVuelta.puede.validarCodigo).toBe(true)
    await api.servicios.validarCodigo(id, entrega)
    expect((await api.servicios.finalizar(id)).servicio.estado).toBe('finalizado')
  })
})

describe('V6: bots de servicios delicados', () => {
  beforeEach(baseLimpia)

  async function correr(id: string, hasta: (s: Servicio) => boolean) {
    for (let i = 0; i < 400 && !hasta(servicio(id)); i++) {
      avanzar(5000)
      avanzarBusquedas()
      correrBots()
    }
  }

  it('el pago llega a finalizado: recibo y regreso al origen', async () => {
    admin.configurarBots({ probAceptar: 1 })
    soloEnTurno(['p-02'])
    const id = await pedir({ ...PAGO, responsableId: 'p-02' })
    quitarPresencia('c-verificado')
    await correr(id, (s) => s.estado === 'finalizado')
    const s = servicio(id)
    expect(s.estado).toBe('finalizado')
    expect(s.comprobante?.total).toBe(85_000)
    expect(s.eventos.map((e) => e.tipo)).toContain('llegada_regreso')
  })

  it('si los responsables no aceptan, el bot cliente elige otro y al final cancela', async () => {
    admin.configurarBots({ probAceptar: 0 })
    soloEnTurno(['p-01', 'p-03'])
    const id = await pedir({ ...NINO, responsableId: 'p-01' })
    quitarPresencia('c-verificado')
    await correr(id, (s) => s.estado === 'cancelado')
    const s = servicio(id)
    expect(s.estado).toBe('cancelado')
    expect(s.eventos.filter((e) => e.tipo === 'responsable_elegido').map((e) => e.detalle)).toEqual(['p-03'])
  })
})

describe('V6: acarreo (CU-48, RN-08)', () => {
  beforeEach(baseLimpia)

  it('solo conductores de carga, búsqueda de 10 min y precio por acordar', async () => {
    soloEnTurno(['p-04', 'k-01'])
    await como('c-basico')
    await expect(api.servicios.solicitar({ ...ACARREO, carga: undefined })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    const cot = await api.servicios.cotizar(ACARREO)
    expect(cot.tarifa).toBeNull()
    expect(cot.prestadoresDisponibles).toBe(1)
    const id = await pedir(ACARREO, 'c-basico')
    const s = servicio(id)
    expect(s.busqueda!.venceEn - s.creadoEn).toBe(CONFIG.tiempos.busquedaAcarreoMs)
    expect(s.busqueda?.oferta?.prestadorId).toBe('k-01')
    await como('k-01')
    expect((await api.servicios.ofertaActual())?.carga?.descripcion).toBe('Bultos de cemento')
    await api.servicios.rechazar(id)
    avanzarBusquedas()
    expect(servicio(id).busqueda?.oferta).toBeUndefined() // nunca se ofrece al domiciliario p-04
    soloEnTurno(['k-03'])
    avanzarBusquedas()
    await como('k-03')
    const v = await api.servicios.aceptar(id)
    expect(v.servicio.estado).toBe('acordando_precio')
    await api.servicios.proponerPrecio(id, 15_000)
  })
})

describe('V6: botón de emergencia (CU-64, RN-37)', () => {
  beforeEach(baseLimpia)

  it('alerta al administrador con la ubicación y al contacto de confianza; solo en traslados', async () => {
    soloEnTurno(['p-04'])
    const id = await pedir(TRASLADO)
    await como('p-04')
    await api.servicios.aceptar(id)
    await expect(api.servicios.emergencia(id)).rejects.toMatchObject({ codigo: 'no_permitido' }) // aún en camino a recoger
    avanzar(5 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(id)
    await api.servicios.validarCodigo(id, servicio(id).codigos.recogida)
    await como('c-verificado')
    expect((await api.servicios.obtener(id)).puedeV6.emergencia).toBe(true)
    expect(await api.servicios.emergencia(id)).toEqual({ contactoAvisado: true })
    const s = servicio(id)
    expect(s.emergencias).toHaveLength(1)
    expect(s.emergencias![0]).toMatchObject({ por: 'cliente', contactoAvisado: true })
    expect(s.emergencias![0]!.punto.lat).toBeCloseTo(servicio(id).origen.punto.lat, 4)
    expect(s.emergencias![0]!.punto.lng).toBeCloseTo(servicio(id).origen.punto.lng, 4)
    const bit = leer().bitacora
    const alerta = bit.find((b) => b.tipo === 'admin' && b.texto.startsWith('🚨 EMERGENCIA'))
    expect(alerta?.texto).toContain(id)
    expect(alerta?.texto).toContain('Andrés Pardo Suárez')
    expect(alerta?.texto).toContain('Yesid Moreno Patiño')
    expect(alerta?.texto).toContain('ubicación')
    expect(bit.some((b) => b.tipo === 'admin' && b.texto.startsWith('Alerta enviada a Marta Suárez'))).toBe(true)
    expect((await api.chat.mensajes(id)).at(-1)?.texto).toContain('123')

    // El prestador también puede; un paquete nunca.
    await como('p-04')
    expect(await api.servicios.emergencia(id)).toEqual({ contactoAvisado: true })
    await api.servicios.cancelarComoPrestador(id, 'nadie_aparecio').catch(() => undefined)
  })

  it('no aplica a mandados', async () => {
    soloEnTurno(['p-04'])
    const id = await pedir({ ...COMPRAS })
    await aceptarYLlegar(id, 'p-04')
    await expect(api.servicios.emergencia(id)).rejects.toMatchObject({ codigo: 'no_permitido' })
  })
})
