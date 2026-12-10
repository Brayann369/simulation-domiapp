import { beforeEach, describe, expect, it } from 'vitest'
import { api, type SolicitudServicio } from '@/api'
import { leer, mutar } from '@/mock/db'
import { ahora, avanzar } from '@/mock/clock'
import { admin } from '@/mock/server/admin'
import { avanzarBusquedas } from '@/mock/server/servicios'
import { MENSAJE_RN32 } from '@/mock/server/nucleo'
import { correrBots } from '@/mock/bots/servicios'
import { cerrarDiasPendientes, cuentaDelDia } from '@/mock/server/rodamiento'
import { tieneServicioEnCurso } from '@/mock/server/trabajo'
import { CONFIG, TIEMPO } from '@/domain/config'
import { claveDia } from '@/domain/rules/rodamiento'
import { rechazosDelDia } from '@/domain/rules/retardos'
import { esPrestador, type Prestador, type Punto, type Servicio } from '@/domain/types'
import { baseLimpia, otroTelefono } from './preparar'

const CENTRO: Punto = { lat: 5.9322, lng: -73.6156 }
const cerca = (norte: number, este = 0): Punto => ({ lat: CENTRO.lat + norte / 111_320, lng: CENTRO.lng + este / 110_800 })

const PAQUETE: SolicitudServicio = {
  tipo: 'mandado',
  subtipo: 'paquete',
  origen: { texto: 'Parque principal', punto: cerca(0) },
  destino: { texto: 'Calle 9 # 7-34', punto: cerca(700) },
  formaPago: 'efectivo',
  descripcion: 'Sobre con documentos',
}
/** Destino en una vereda (fuera del casco urbano): tarifa por acordar. */
const A_LA_VEREDA: SolicitudServicio = { ...PAQUETE, destino: { texto: 'Vereda La Palma', punto: cerca(4000) } }

function prestador(id: string): Prestador {
  const u = leer().usuarios.find((x) => x.id === id)
  if (!u || !esPrestador(u)) throw new Error(id)
  return u
}

function servicio(id: string): Servicio {
  return leer().servicios.find((s) => s.id === id)!
}

/** Solo estos domiciliarios quedan en turno, en este orden de cercanía al origen. */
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

function rechazosHoy(id: string): number {
  return rechazosDelDia(prestador(id).rechazos, claveDia(ahora()))
}

/** El cliente pide y el motor ofrece; devuelve el id del servicio. */
async function pedir(sol = PAQUETE, cliente = 'c-basico'): Promise<string> {
  await como(cliente)
  const v = await api.servicios.solicitar(sol)
  avanzarBusquedas()
  return v.servicio.id
}

/** Pide, el prestador acepta y llega al origen. */
async function asignadoYEnOrigen(pid = 'p-04'): Promise<string> {
  soloEnTurno([pid])
  const id = await pedir()
  await como(pid)
  await api.servicios.aceptar(id)
  avanzar(2 * TIEMPO.MIN)
  await api.servicios.marcarLlegada(id)
  return id
}

describe('V4: solicitar y asignar (CU-17, CU-20, CU-21, CU-22)', () => {
  beforeEach(baseLimpia)

  it('no hay servicios activos al arrancar y el seed es coherente', () => {
    const db = leer()
    expect(db.servicios.every((s) => ['finalizado', 'cancelado', 'archivado'].includes(s.estado))).toBe(true)
    expect(db.servicios.every((s) => /^\d{4}$/.test(s.codigos.recogida) && s.codigos.recogida !== s.codigos.entrega)).toBe(true)
    expect(db.servicios.some((s) => s.calificaciones?.alPrestador)).toBe(true)
    expect(db.mensajes).toEqual([])
  })

  it('el paquete se ofrece al más cercano; dejarla vencer suma rechazo y pasa al siguiente', async () => {
    soloEnTurno(['p-04', 'p-01'])
    await como('c-basico')
    const cot = await api.servicios.cotizar(PAQUETE)
    expect(cot.tarifa).toBe(CONFIG.tarifas.mandadoMin)
    expect(cot.fueraDelPueblo).toBe(false)
    expect(cot.prestadoresDisponibles).toBe(2)
    const v = await api.servicios.solicitar(PAQUETE)
    expect(v.servicio.estado).toBe('buscando')
    expect(v.servicio.codigos.recogida).toMatch(/^\d{4}$/)
    expect(v.servicio.busqueda?.venceEn).toBe(v.servicio.creadoEn + CONFIG.tiempos.busquedaMs)
    await expect(api.servicios.solicitar(PAQUETE)).rejects.toMatchObject({ codigo: 'servicio_en_curso' })

    avanzarBusquedas()
    await como('p-04')
    const oferta = await api.servicios.ofertaActual()
    expect(oferta?.servicioId).toBe(v.servicio.id)
    expect(oferta?.tarifa).toBe(CONFIG.tarifas.mandadoMin)
    expect(JSON.stringify(oferta)).not.toContain(v.servicio.codigos.recogida)

    avanzar(CONFIG.tiempos.aceptarOfertaMs + 1000)
    avanzarBusquedas()
    expect(rechazosHoy('p-04')).toBe(1)
    expect(await api.servicios.ofertaActual()).toBeNull()
    await expect(api.servicios.aceptar(v.servicio.id)).rejects.toMatchObject({ codigo: 'no_encontrado' })
    expect(servicio(v.servicio.id).busqueda?.oferta?.prestadorId).toBe('p-01')
    expect(servicio(v.servicio.id).eventos.map((e) => e.tipo)).toEqual(['creado', 'oferta', 'oferta_vencida', 'oferta'])
  })

  it('rechazar descarta al prestador en la ronda; el pedido a un negocio no se pide aquí', async () => {
    soloEnTurno(['p-04', 'p-01'])
    await como('c-basico')
    await expect(api.servicios.solicitar({ ...PAQUETE, tipo: 'pedido', subtipo: undefined })).rejects.toMatchObject({ codigo: 'no_permitido', message: 'Los pedidos a negocios se hacen desde la pestaña Negocios' })
    await expect(api.servicios.solicitar({ ...PAQUETE, tipo: 'personas', subtipo: undefined })).rejects.toMatchObject({ codigo: 'sin_verificar' })
    const id = await pedir()
    await como('p-04')
    await api.servicios.rechazar(id)
    expect(rechazosHoy('p-04')).toBe(1)
    avanzarBusquedas()
    expect(servicio(id).busqueda?.oferta?.prestadorId).toBe('p-01')
    expect(servicio(id).busqueda?.descartados).toEqual(['p-04'])
  })

  it('el cliente suspendido no puede pedir', async () => {
    await como('c-suspendido')
    await expect(api.servicios.solicitar(PAQUETE)).rejects.toMatchObject({ codigo: 'no_permitido' })
  })

  it('"nadie acepta": a los 5 min pregunta otra ronda; sin respuesta en 3 min se cancela con alerta de poca cobertura', async () => {
    soloEnTurno([])
    const id = await pedir()
    avanzar(CONFIG.tiempos.busquedaMs + 1000)
    avanzarBusquedas()
    const v = await api.servicios.obtener(id)
    expect(v.servicio.busqueda?.preguntaHasta).toBeGreaterThan(ahora())
    avanzar(CONFIG.tiempos.respuestaOtraRondaMs + 1000)
    avanzarBusquedas()
    const fin = await api.servicios.obtener(id)
    expect(fin.servicio.estado).toBe('cancelado')
    expect(fin.servicio.canceladoPor).toBe('sistema')
    expect(leer().bitacora.some((b) => b.tipo === 'admin' && b.texto.startsWith('Poca cobertura'))).toBe(true)
  })

  it('otra ronda (CU-66): sí reinicia la búsqueda; no cancela', async () => {
    soloEnTurno([])
    const id = await pedir()
    avanzar(CONFIG.tiempos.busquedaMs + 1000)
    avanzarBusquedas()
    const v = await api.servicios.otraRonda(id, true)
    expect(v.servicio.busqueda?.ronda).toBe(2)
    expect(v.servicio.busqueda?.preguntaHasta).toBeUndefined()
    avanzar(CONFIG.tiempos.busquedaMs + 1000)
    avanzarBusquedas()
    await api.servicios.otraRonda(id, false)
    expect(servicio(id).estado).toBe('cancelado')
  })
})

describe('V5: flujo completo con prestador real (CU-23..CU-26, CU-28, CU-29, CU-53, CU-54)', () => {
  beforeEach(baseLimpia)

  it('aceptar → llegada → códigos → finalizar → calificar; chat oculto y sin datos del otro', async () => {
    soloEnTurno(['p-04'])
    const antes = prestador('p-04').totalServicios
    const id = await pedir()
    const codigos = servicio(id).codigos

    await como('p-04')
    const v = await api.servicios.aceptar(id)
    expect(v.servicio.estado).toBe('en_camino_recoger')
    expect(v.servicio.codigos).toEqual({ recogida: '', entrega: '' })
    expect(v.cliente?.nombre).toBe('Laura Gómez')
    expect(v.recorrido).toBeDefined()
    expect(v.chatVisible).toBe(true)
    expect((await api.servicios.activo())?.servicio.id).toBe(id)
    expect(await api.servicios.llamar(id)).toEqual({ conectada: true })
    await api.chat.enviar(id, { texto: 'Voy para allá' })

    // El cliente ve los códigos, al prestador (sin celular) y el mensaje sin leer.
    await como('c-basico')
    const vc = await api.servicios.obtener(id)
    expect(vc.servicio.codigos).toEqual(codigos)
    expect(vc.prestador?.nombre).toBe('Yesid Moreno')
    expect(JSON.stringify(vc.prestador)).not.toContain('3101000004')
    expect(vc.mensajesSinLeer).toBe(2)
    const msgs = await api.chat.mensajes(id)
    expect(msgs.map((m) => m.texto)).toEqual(['Yesid Moreno aceptó tu servicio', 'Voy para allá'])
    expect((await api.servicios.obtener(id)).mensajesSinLeer).toBe(0)

    await como('p-04')
    avanzar(2 * TIEMPO.MIN)
    const llegada = await api.servicios.marcarLlegada(id)
    expect(llegada.esperaNoShowHasta).toBe(llegada.servicio.llegadaEn! + CONFIG.tiempos.esperaNoShowMs)
    expect(llegada.puede.validarCodigo).toBe(true)
    const errado = codigos.recogida === '0000' ? '1111' : '0000'
    await expect(api.servicios.validarCodigo(id, errado)).rejects.toMatchObject({ codigo: 'codigo_invalido', message: 'Ese código no es. Pídelo de nuevo' })
    await expect(api.servicios.validarCodigo(id, codigos.entrega)).rejects.toMatchObject({ codigo: 'codigo_invalido' })
    const enRuta = await api.servicios.validarCodigo(id, codigos.recogida)
    expect(enRuta.servicio.estado).toBe('en_camino_entregar')
    expect(enRuta.servicio.llegadaEn).toBeUndefined()
    await expect(api.servicios.finalizar(id)).rejects.toMatchObject({ codigo: 'no_permitido' })

    avanzar(10 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(id)
    await api.servicios.validarCodigo(id, codigos.entrega)
    const fin = await api.servicios.finalizar(id)
    expect(fin.servicio.estado).toBe('finalizado')
    expect(fin.chatVisible).toBe(false)
    expect(fin.cliente).toBeUndefined()
    expect(fin.puede.calificar).toBe(true)
    await expect(api.chat.mensajes(id)).rejects.toMatchObject({ codigo: 'no_permitido' })
    await api.servicios.calificarCliente(id, { estrellas: 5 })
    await expect(api.servicios.calificarCliente(id, { estrellas: 4 })).rejects.toMatchObject({ codigo: 'no_permitido' })
    expect(await api.servicios.activo()).toBeNull()

    const p = prestador('p-04')
    expect(p.totalServicios).toBe(antes + 1)
    expect(p.disponibilidad.serviciosTurno).toBe(1)
    expect(tieneServicioEnCurso(leer(), 'p-04')).toBe(false)

    await como('c-basico')
    const vf = await api.servicios.obtener(id)
    expect(vf.prestador).toBeUndefined()
    expect(vf.chatVisible).toBe(false)
    expect(vf.puede.llamar).toBe(false)
    await expect(api.chat.mensajes(id)).rejects.toMatchObject({ codigo: 'no_permitido' })
    const calAntes = prestador('p-04').totalCalificaciones
    await api.servicios.calificarPrestador(id, { estrellas: 5, aspectos: { atencion: 5, recorrido: 4, presentacion: 5 }, comentario: 'Muy bien' })
    expect(prestador('p-04').totalCalificaciones).toBe(calAntes + 1)
    await expect(api.servicios.calificarPrestador(id, { estrellas: 5 })).rejects.toMatchObject({ codigo: 'no_permitido' })
    expect((await api.servicios.historial())[0]?.servicio.id).toBe(id)

    // Al cerrar el día el rodamiento incluye el servicio.
    const dia = claveDia(ahora())
    avanzar(TIEMPO.DIA)
    cerrarDiasPendientes()
    const rod = leer().rodamientos.find((r) => r.prestadorId === 'p-04' && r.dia === dia)
    expect(rod?.servicios).toBe(1)
  })

  it('el prestador nunca recibe los códigos', async () => {
    soloEnTurno(['p-04'])
    const id = await pedir()
    const { recogida, entrega } = servicio(id).codigos
    await como('p-04')
    const vistas = [await api.servicios.aceptar(id), await api.servicios.obtener(id), (await api.servicios.activo())!, ...(await api.servicios.historial())]
    for (const v of vistas) {
      expect(v.soy).toBe('prestador')
      expect(v.servicio.codigos).toEqual({ recogida: '', entrega: '' })
    }
    expect(JSON.stringify(vistas[0])).not.toContain(`"${recogida}"`)
    expect(JSON.stringify(vistas[0])).not.toContain(`"${entrega}"`)
  })
})

describe('V4/V5: cancelaciones y casos especiales', () => {
  beforeEach(baseLimpia)

  it('cancelar con prestador asignado devuelve el mensaje de RN-32 y deja el evento para los $500', async () => {
    soloEnTurno(['p-04'])
    const id = await pedir()
    await como('p-04')
    await api.servicios.aceptar(id)
    await como('c-basico')
    const r = await api.servicios.cancelar(id)
    expect(r.mensaje).toBe(MENSAJE_RN32)
    const s = servicio(id)
    expect(s.estado).toBe('cancelado')
    expect(s.eventos.at(-1)).toMatchObject({ tipo: 'cancelado_por_cliente', prestadorId: 'p-04' })
    expect(cuentaDelDia(leer(), 'p-04', claveDia(ahora())).cancelacionesCliente).toBe(1)
    expect(tieneServicioEnCurso(leer(), 'p-04')).toBe(false)
  })

  it('cancelar sin prestador no devuelve mensaje', async () => {
    soloEnTurno([])
    const id = await pedir()
    expect(await api.servicios.cancelar(id)).toEqual({ mensaje: undefined })
    expect(servicio(id).estado).toBe('cancelado')
  })

  it('falta de código → caso archivado', async () => {
    const id = await asignadoYEnOrigen()
    const v = await api.servicios.reportarFaltaCodigo(id)
    expect(v.servicio.estado).toBe('archivado')
    expect(v.chatVisible).toBe(false)
    expect(tieneServicioEnCurso(leer(), 'p-04')).toBe(false)
    expect(leer().bitacora.some((b) => b.tipo === 'admin' && b.texto.startsWith('Caso archivado'))).toBe(true)
  })

  it('nadie aparece: solo se cancela tras 3 min y sin rechazo ni retardo', async () => {
    const id = await asignadoYEnOrigen()
    expect((await api.servicios.obtener(id)).puede.cancelarPorNoShow).toBe(false)
    await expect(api.servicios.cancelarComoPrestador(id, 'nadie_aparecio')).rejects.toMatchObject({ codigo: 'no_permitido' })
    avanzar(CONFIG.tiempos.esperaNoShowMs + 1000)
    expect((await api.servicios.obtener(id)).puede.cancelarPorNoShow).toBe(true)
    await api.servicios.cancelarComoPrestador(id, 'nadie_aparecio')
    expect(servicio(id).estado).toBe('cancelado')
    expect(rechazosHoy('p-04')).toBe(0)
    expect(prestador('p-04').retardo.minutos).toBe(0)
  })

  it('el prestador cancela (CU-67): rechazo, queja y vuelve a buscar con los mismos códigos', async () => {
    soloEnTurno(['p-04', 'p-01'])
    const id = await pedir()
    const codigos = servicio(id).codigos
    await como('p-04')
    await api.servicios.aceptar(id)
    await api.servicios.cancelarComoPrestador(id, 'otro')
    const s = servicio(id)
    expect(s.estado).toBe('buscando')
    expect(s.prestadorId).toBeUndefined()
    expect(s.codigos).toEqual(codigos)
    expect(s.busqueda?.ronda).toBe(2)
    expect(rechazosHoy('p-04')).toBe(1)
    expect(leer().quejas.filter((q) => q.automatica && q.contra.id === 'p-04' && q.servicioId === id)).toHaveLength(1)
    avanzarBusquedas()
    expect(servicio(id).busqueda?.oferta?.prestadorId).toBe('p-01')
  })

  it('tarifa por acordar: propuesta, desacuerdo sin rechazo, sugerencia tras 3 y acuerdo', async () => {
    const ids = ['p-04', 'p-01', 'p-03', 'p-06']
    soloEnTurno(ids)
    await como('c-basico')
    const cot = await api.servicios.cotizar(A_LA_VEREDA)
    expect(cot).toMatchObject({ tarifa: null, fueraDelPueblo: true, motivoPorAcordar: 'Fuera del pueblo' })
    const id = await pedir(A_LA_VEREDA)
    const codigos = servicio(id).codigos
    for (let i = 0; i < 3; i++) {
      avanzarBusquedas()
      const pid = servicio(id).busqueda!.oferta!.prestadorId
      expect(pid).toBe(ids[i])
      await como(pid)
      const v = await api.servicios.aceptar(id)
      expect(v.servicio.estado).toBe('acordando_precio')
      expect(v.puede.proponerPrecio).toBe(true)
      await api.servicios.proponerPrecio(id, 9000)
      await como('c-basico')
      const vc = await api.servicios.obtener(id)
      expect(vc.puede.responderPrecio).toBe(true)
      expect((await api.chat.mensajes(id)).at(-1)?.precio).toEqual({ valor: 9000, estado: 'propuesto' })
      const r = await api.servicios.responderPrecio(id, false)
      expect(r.servicio.estado).toBe('buscando')
      expect(rechazosHoy(pid)).toBe(0)
      expect(r.sugerirSubirValor).toBe(i >= 2 ? true : undefined)
    }
    expect(servicio(id).codigos).toEqual(codigos)
    avanzarBusquedas()
    await como('p-06')
    await api.servicios.aceptar(id)
    await api.servicios.proponerPrecio(id, 12000)
    await como('c-basico')
    const ok = await api.servicios.responderPrecio(id, true)
    expect(ok.servicio.estado).toBe('en_camino_recoger')
    expect(ok.servicio.tarifa).toBe(12000)
    expect(ok.recorrido).toBeDefined()
  })
})

describe('bots del núcleo', () => {
  beforeEach(baseLimpia)

  async function correr(id: string, hasta: (s: Servicio) => boolean) {
    for (let i = 0; i < 400 && !hasta(servicio(id)); i++) {
      avanzar(5000)
      avanzarBusquedas()
      correrBots()
    }
  }

  it('con un prestador bot el paquete llega a finalizado y se califica al cliente', async () => {
    admin.configurarBots({ probAceptar: 1 })
    soloEnTurno(['p-04'])
    const id = await pedir()
    await correr(id, (s) => s.estado === 'finalizado')
    const s = servicio(id)
    expect(s.estado).toBe('finalizado')
    expect(s.prestadorId).toBe('p-04')
    expect(s.calificaciones?.alCliente?.estrellas).toBeGreaterThanOrEqual(4)
  })

  it('escenario "Falta el código" termina archivado y "Prestador cancela" vuelve a buscar', async () => {
    admin.escenario('falta_codigo')
    soloEnTurno(['p-04', 'p-01'])
    const id = await pedir()
    await correr(id, (s) => s.estado === 'archivado')
    expect(servicio(id).estado).toBe('archivado')

    admin.escenario('prestador_cancela')
    await como('c-verificado')
    const v = await api.servicios.solicitar(PAQUETE)
    await correr(v.servicio.id, (s) => s.eventos.some((e) => e.tipo === 'cancelado_por_prestador'))
    expect(servicio(v.servicio.id).eventos.some((e) => e.tipo === 'cancelado_por_prestador')).toBe(true)
    expect(leer().quejas.length).toBeGreaterThan(0)
  })
})
