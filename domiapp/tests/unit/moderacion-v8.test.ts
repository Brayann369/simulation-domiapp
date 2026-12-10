// V8: moderación (CU-57, CU-58, CU-59, CU-31, CU-61) y notificaciones del servidor simulado.
import { beforeEach, describe, expect, it } from 'vitest'
import { api, type SolicitudServicio } from '@/api'
import { DB_VERSION, leer, migrarDesdeV5, mutar, type DB } from '@/mock/db'
import { ahora, avanzar } from '@/mock/clock'
import { admin } from '@/mock/server/admin'
import { moderacionAdmin } from '@/mock/server/moderacion'
import { AVISO_CHAT_REABIERTO, AVISO_EVALUACION } from '@/mock/server/moderacionNucleo'
import { MAXIMO_NOTIFICACIONES, notificar } from '@/mock/server/notificar'
import { avanzarBusquedas } from '@/mock/server/servicios'
import { PRESTADOR_CON_QUEJAS, SERVICIO_ARCHIVADO_SEED } from '@/mock/seed'
import { CONFIG, TIEMPO } from '@/domain/config'
import { esPrestador, type Punto, type Servicio } from '@/domain/types'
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

async function como(id: string) {
  otroTelefono()
  await api.auth.entrarComoDemo(id)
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

const servicio = (id: string): Servicio => leer().servicios.find((s) => s.id === id)!

/** Servicio sembrado ya finalizado del cliente con un domiciliario (no el de las 5 quejas). */
function finalizadoDe(clienteId: string, saltar = 0): Servicio {
  const s = leer()
    .servicios.filter(
      (x) =>
        x.clienteId === clienteId &&
        x.estado === 'finalizado' &&
        x.tipo !== 'acarreo' &&
        x.prestadorId &&
        x.prestadorId !== PRESTADOR_CON_QUEJAS &&
        !leer().quejas.some((q) => q.servicioId === x.id),
    )
    .sort((a, b) => b.creadoEn - a.creadoEn)[saltar]
  if (!s) throw new Error('sin servicio sembrado')
  return s
}

/** Pide un paquete con un solo domiciliario en turno y lo lleva hasta el estado indicado. */
async function servicioCon(pid: string, hasta: 'aceptado' | 'en_origen' | 'finalizado', cliente = 'c-basico'): Promise<string> {
  soloEnTurno([pid])
  await como(cliente)
  const v = await api.servicios.solicitar(PAQUETE)
  avanzarBusquedas()
  const id = v.servicio.id
  const codigos = servicio(id).codigos
  await como(pid)
  await api.servicios.aceptar(id)
  if (hasta === 'aceptado') return id
  avanzar(2 * TIEMPO.MIN)
  await api.servicios.marcarLlegada(id)
  if (hasta === 'en_origen') return id
  await api.servicios.validarCodigo(id, codigos.recogida)
  avanzar(10 * TIEMPO.MIN)
  await api.servicios.marcarLlegada(id)
  await api.servicios.validarCodigo(id, codigos.entrega)
  await api.servicios.finalizar(id)
  return id
}

const titulos = (usuarioId: string) => (leer().notificaciones[usuarioId] ?? []).map((n) => n.titulo)

describe('V8: datos sembrados de moderación', () => {
  beforeEach(baseLimpia)

  it('el Cliente verificado tiene 2 quejas y un caso archivado; el domiciliario, 5 quejas del mes', async () => {
    expect(leer().version).toBe(DB_VERSION)
    await como('c-verificado')
    const mias = await api.moderacion.misQuejas()
    expect(mias).toHaveLength(2)
    expect(mias.map((q) => q.estado).sort()).toEqual(['en_revision', 'resuelta'])
    // RN-23: la etiqueta no trae el nombre del domiciliario.
    for (const q of mias) {
      expect(q.contra.etiqueta).toMatch(/^Tu domiciliario del \d{1,2} [a-z]+$/)
      const p = leer().usuarios.find((u) => u.id === leer().quejas.find((x) => x.id === q.id)!.contra.id)!
      expect(q.contra.etiqueta).not.toContain(p.nombre.split(' ')[0]!)
    }
    const casos = await api.moderacion.casos()
    expect(casos[0]).toMatchObject({ servicioId: SERVICIO_ARCHIVADO_SEED, estado: 'abierto', titulo: 'Servicio archivado' })
    expect((await api.servicios.obtener(SERVICIO_ARCHIVADO_SEED)).caso?.estado).toBe('abierto')
    expect(await api.notificaciones.sinLeer()).toBe(1)

    await como(PRESTADOR_CON_QUEJAS)
    const r = await api.moderacion.quejasRecibidas()
    expect(r).toMatchObject({ delMes: 5, maximo: CONFIG.quejas.maximoMes })
    expect(r.lista.some((q) => q.automatica && q.autor === 'sistema')).toBe(true)
    expect(moderacionAdmin.enEvaluacion()).toEqual([])
  })

  it('migra una base de la V7 sin perder las quejas automáticas', () => {
    const vieja = JSON.parse(JSON.stringify(leer())) as DB
    vieja.version = 5
    ;(vieja as unknown as { quejas: unknown[] }).quejas = [{ prestadorId: 'p-04', servicioId: 's-x', en: ahora(), motivo: 'Canceló un servicio que había aceptado' }]
    const v = vieja as unknown as Partial<DB>
    delete v.casos
    delete v.notificaciones
    delete v.preferenciasNotif
    delete v.bloqueos
    const db = migrarDesdeV5(vieja)
    expect(db.version).toBe(DB_VERSION)
    expect(db.quejas[0]).toMatchObject({ automatica: true, autor: 'sistema', contra: { tipo: 'prestador', id: 'p-04' }, servicioId: 's-x' })
    expect(db.quejas.filter((q) => q.contra.id === PRESTADOR_CON_QUEJAS)).toHaveLength(5)
    expect(Array.isArray(db.casos) && Array.isArray(db.bloqueos)).toBe(true)
    // Correrla dos veces no duplica los datos de ejemplo.
    expect(migrarDesdeV5(db).quejas).toHaveLength(db.quejas.length)
  })
})

describe('V8: bloquear a un domiciliario (CU-57, RN-24)', () => {
  beforeEach(baseLimpia)

  it('el bloqueado nunca vuelve a recibir servicios de ese cliente; al desbloquear sí', async () => {
    const s = finalizadoDe('c-basico')
    const pid = s.prestadorId!
    await como('c-basico')
    const antes = await api.servicios.obtener(s.id)
    expect(antes.puedeV8).toEqual({ bloquear: true, quejarse: true })
    await api.moderacion.bloquearPrestador(s.id, 'Manejaba muy rápido')
    await expect(api.moderacion.bloquearPrestador(s.id)).rejects.toMatchObject({ codigo: 'no_permitido' })
    expect((await api.servicios.obtener(s.id)).puedeV8?.bloquear).toBe(false)
    const lista = await api.moderacion.bloqueados()
    expect(lista).toHaveLength(1)
    expect(lista[0]).toMatchObject({ prestadorId: pid, motivo: 'Manejaba muy rápido' })
    expect(lista[0]!.etiqueta).toMatch(/^Domiciliario de tu servicio del \d{1,2} [a-z]+ · /)

    // Solo él y otro en turno, él más cerca: la oferta va al otro, y cotizar no lo cuenta.
    const otro = pid === 'p-01' ? 'p-02' : 'p-01'
    soloEnTurno([pid, otro])
    expect((await api.servicios.cotizar(PAQUETE)).prestadoresDisponibles).toBe(1)
    const v = await api.servicios.solicitar(PAQUETE)
    avanzarBusquedas()
    expect(servicio(v.servicio.id).busqueda?.oferta?.prestadorId).toBe(otro)
    // Aunque el otro rechace y solo quede el bloqueado libre, no se le ofrece.
    await como(otro)
    await api.servicios.rechazar(v.servicio.id)
    avanzar(1000)
    avanzarBusquedas()
    expect(servicio(v.servicio.id).busqueda?.oferta).toBeUndefined()
    expect(servicio(v.servicio.id).eventos.some((e) => e.prestadorId === pid)).toBe(false)
    await como('c-basico')
    await api.servicios.cancelar(v.servicio.id)

    await api.moderacion.desbloquear(pid)
    expect(await api.moderacion.bloqueados()).toEqual([])
    await expect(api.moderacion.desbloquear(pid)).rejects.toMatchObject({ codigo: 'no_encontrado' })
    soloEnTurno([pid, otro])
    const w = await api.servicios.solicitar(PAQUETE)
    avanzarBusquedas()
    expect(servicio(w.servicio.id).busqueda?.oferta?.prestadorId).toBe(pid)
  })

  it('un prestador no puede bloquear y un servicio en curso no se bloquea', async () => {
    const id = await servicioCon('p-04', 'aceptado')
    await expect(api.moderacion.bloquearPrestador(id)).rejects.toMatchObject({ codigo: 'no_permitido' })
    await como('c-basico')
    await expect(api.moderacion.bloquearPrestador(id)).rejects.toMatchObject({ codigo: 'no_permitido' })
    expect((await api.servicios.obtener(id)).puedeV8?.bloquear).toBe(false)
  })
})

describe('V8: quejas (CU-58, CU-59, CU-26 2a, RN-25, RN-30)', () => {
  beforeEach(baseLimpia)

  it('queja de cobro: una por servicio, abre caso y le llega al prestador', async () => {
    const s = finalizadoDe('c-verificado')
    await como('c-verificado')
    await expect(api.moderacion.presentarQueja({ servicioId: s.id, categoria: 'cobro', descripcion: 'corta' })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    const q = await api.moderacion.presentarQueja({ servicioId: s.id, categoria: 'cobro', descripcion: 'Me cobró $3.000 más de lo que decía la app', foto: 'data:image/png;base64,AAA' })
    expect(q).toMatchObject({ estado: 'recibida', autor: 'cliente', contra: { tipo: 'prestador' }, foto: 'data:image/png;base64,AAA' })
    await expect(api.moderacion.presentarQueja({ servicioId: s.id, categoria: 'trato', descripcion: 'Otra queja por el mismo servicio' })).rejects.toMatchObject({
      codigo: 'no_permitido',
    })
    expect((await api.servicios.obtener(s.id)).puedeV8?.quejarse).toBe(false)
    const casos = await api.moderacion.casos()
    expect(casos.find((c) => c.servicioId === s.id)).toMatchObject({ titulo: 'Reclamo por cobro', estado: 'abierto' })
    expect(titulos(s.prestadorId!)).toContain('Recibiste una queja')

    // El administrador la pone en revisión y la responde: le llega al cliente.
    moderacionAdmin.marcarEnRevision(q.id)
    expect(() => moderacionAdmin.marcarEnRevision(q.id)).toThrow()
    moderacionAdmin.responderQueja(q.id, 'Le devolvimos la diferencia por transferencia.')
    const mias = await api.moderacion.misQuejas()
    expect(mias.find((x) => x.id === q.id)).toMatchObject({ estado: 'resuelta', respuesta: 'Le devolvimos la diferencia por transferencia.' })
    expect(titulos('c-verificado').slice(0, 2)).toEqual(['Respondimos tu queja', 'Tu queja está en revisión'])
  })

  it('el prestador se queja del cliente (no pagó) y una queja de un pedido va contra el negocio', async () => {
    const s = finalizadoDe('c-basico')
    await como(s.prestadorId!)
    const q = await api.moderacion.presentarQueja({ servicioId: s.id, categoria: 'no_pago', descripcion: 'El cliente no me pagó el servicio' })
    expect(q.contra).toEqual({ tipo: 'cliente', etiqueta: expect.stringMatching(/^Cliente de tu servicio del /) })
    expect(q.autor).toBe('prestador')
    // No es queja contra prestador: no suma a sus quejas del mes.
    expect((await api.moderacion.quejasRecibidas()).lista.some((x) => x.id === q.id)).toBe(false)

    await como('c-verificado')
    const qp = await api.moderacion.presentarQueja({ pedidoId: 'pd-seed-entregado', categoria: 'producto', descripcion: 'Una empanada llegó fría y aplastada' })
    expect(qp.contra).toEqual({ tipo: 'negocio', etiqueta: 'Empanadas Doña Rosa' })
    await expect(api.moderacion.presentarQueja({ pedidoId: 'no-existe', categoria: 'producto', descripcion: 'Una empanada llegó fría' })).rejects.toMatchObject({
      codigo: 'no_encontrado',
    })
    await expect(api.moderacion.presentarQueja({ categoria: 'producto', descripcion: 'Sin servicio ni pedido' })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
  })

  it('a la sexta queja del mes: aviso de evaluación y el administrador suspende 7 días', async () => {
    moderacionAdmin.sembrarQuejas(PRESTADOR_CON_QUEJAS, 1)
    await como(PRESTADOR_CON_QUEJAS)
    const r = await api.moderacion.quejasRecibidas()
    expect(r.delMes).toBe(6)
    expect(r.delMes >= r.maximo).toBe(true)
    expect(titulos(PRESTADOR_CON_QUEJAS)).toContain(AVISO_EVALUACION)
    expect(moderacionAdmin.enEvaluacion()).toEqual([{ prestadorId: PRESTADOR_CON_QUEJAS, nombre: expect.any(String), delMes: 6 }])
    expect(leer().bitacora.some((b) => b.texto.includes('en evaluación'))).toBe(true)
    // Una séptima no repite el aviso.
    moderacionAdmin.sembrarQuejas(PRESTADOR_CON_QUEJAS, 1)
    expect(titulos(PRESTADOR_CON_QUEJAS).filter((t) => t === AVISO_EVALUACION)).toHaveLength(1)

    admin.suspender(PRESTADOR_CON_QUEJAS)
    expect(moderacionAdmin.enEvaluacion()).toEqual([])
    expect(titulos(PRESTADOR_CON_QUEJAS)[0]).toBe('Cuenta suspendida')
    avanzar(CONFIG.quejas.suspensionDias * TIEMPO.DIA + 1000)
    admin.levantarSuspension(PRESTADOR_CON_QUEJAS, 'sistema')
    expect(titulos(PRESTADOR_CON_QUEJAS)[0]).toBe('Tu cuenta está activa de nuevo')
  })

  it('las quejas automáticas por cancelar (RN-30) cuentan en las del mes', async () => {
    const id = await servicioCon('p-04', 'aceptado')
    await api.servicios.cancelarComoPrestador(id, 'otro')
    const r = await api.moderacion.quejasRecibidas()
    expect(r.delMes).toBe(1)
    expect(r.lista[0]).toMatchObject({ automatica: true, autor: 'sistema', servicioId: id, contra: { tipo: 'prestador', etiqueta: expect.stringMatching(/^Tu servicio del /) } })
    expect(titulos('p-04')).toContain('Queja automática')
    expect(titulos('c-basico')[0]).toBe('Tu domiciliario canceló')
  })
})

describe('V8: chat reabierto por reclamo (CU-31)', () => {
  beforeEach(baseLimpia)

  it('el administrador lo reabre, los dos escriben y luego lo cierra', async () => {
    const s = finalizadoDe('c-verificado')
    const pid = s.prestadorId!
    await como('c-verificado')
    await expect(api.chat.mensajes(s.id)).rejects.toMatchObject({ codigo: 'no_permitido' })
    expect((await api.servicios.obtener(s.id)).chatReabierto).toBe(false)

    moderacionAdmin.reabrirChat(s.id)
    expect(() => moderacionAdmin.reabrirChat(s.id)).toThrow()
    expect(moderacionAdmin.serviciosTerminados()[0]).toMatchObject({ id: s.id, chatReabierto: true })
    const v = await api.servicios.obtener(s.id)
    expect(v).toMatchObject({ chatReabierto: true, chatVisible: true, mensajesSinLeer: 1 })
    expect(v.puede.chatear).toBe(true)
    expect(v.prestador).toBeUndefined() // RN-23: sigue sin datos del prestador
    const msgs = await api.chat.mensajes(s.id)
    expect(msgs.at(-1)).toMatchObject({ de: 'sistema', texto: AVISO_CHAT_REABIERTO })
    await api.chat.enviar(s.id, { texto: 'Me cobró de más' })
    expect(titulos('c-verificado')).toContain('Chat reabierto')

    await como(pid)
    expect((await api.servicios.obtener(s.id)).chatReabierto).toBe(true)
    await api.chat.enviar(s.id, { texto: 'Fue lo acordado por el chat' })
    expect((await api.chat.mensajes(s.id)).map((m) => m.texto)).toEqual([AVISO_CHAT_REABIERTO, 'Me cobró de más', 'Fue lo acordado por el chat'])

    moderacionAdmin.cerrarChat(s.id)
    expect(() => moderacionAdmin.cerrarChat(s.id)).toThrow()
    await expect(api.chat.enviar(s.id, { texto: 'Hola' })).rejects.toMatchObject({ codigo: 'no_permitido' })
    expect((await api.servicios.obtener(s.id)).chatVisible).toBe(false)
  })
})

describe('V8: casos en atención al cliente (CU-61)', () => {
  beforeEach(baseLimpia)

  it('falta de código: el caso se ve en el servicio y el administrador lo resuelve', async () => {
    const id = await servicioCon('p-04', 'en_origen')
    await api.servicios.reportarFaltaCodigo(id)
    await como('c-basico')
    const v = await api.servicios.obtener(id)
    expect(v.caso).toMatchObject({ titulo: 'Servicio archivado', estado: 'abierto' })
    expect(v.puedeV8?.bloquear).toBe(false) // archivado: no es finalizado ni cancelado
    const caso = (await api.moderacion.casos()).find((c) => c.servicioId === id)!
    expect(titulos('c-basico')[0]).toBe('Caso abierto: Servicio archivado')

    expect(() => moderacionAdmin.resolverCaso(caso.id, '  ')).toThrow()
    moderacionAdmin.resolverCaso(caso.id, 'Hablamos con las dos partes y el paquete se entregó al día siguiente.')
    expect(() => moderacionAdmin.resolverCaso(caso.id, 'otra vez')).toThrow()
    expect((await api.servicios.obtener(id)).caso).toMatchObject({ estado: 'resuelto', resolucion: expect.stringContaining('día siguiente') })
    expect(titulos('c-basico')[0]).toBe('Caso resuelto: Servicio archivado')
    // El prestador también lo ve.
    await como('p-04')
    expect((await api.moderacion.casos()).some((c) => c.id === caso.id)).toBe(true)
    expect(moderacionAdmin.casos()[0]!.estado).toBe('abierto') // los abiertos (el sembrado) primero
  })

  it('mandado de compras cancelado con compras hechas abre un caso', async () => {
    soloEnTurno(['p-04'])
    await como('c-verificado')
    const v = await api.servicios.solicitar({
      ...PAQUETE,
      subtipo: 'compras',
      listaCompras: [{ texto: 'Leche' }, { texto: 'Pan' }],
      lugares: ['Tienda de la esquina'],
    })
    avanzarBusquedas()
    const id = v.servicio.id
    await como('p-04')
    await api.servicios.aceptar(id)
    avanzar(5 * TIEMPO.MIN)
    await api.servicios.marcarLlegada(id)
    await api.servicios.actualizarCompras(id, [{ id: 'i1', comprado: true, precio: 4500 }])
    await como('c-verificado')
    await api.servicios.cancelar(id)
    const casos = await api.moderacion.casos()
    expect(casos.find((c) => c.servicioId === id)).toMatchObject({ titulo: 'Mandado cancelado con compras', estado: 'abierto' })
    expect(titulos('p-04')).toContain('El cliente canceló el servicio')
  })
})

describe('V8: notificaciones', () => {
  beforeEach(baseLimpia)

  it('se generan en los momentos importantes del servicio y llevan a la pantalla correcta', async () => {
    const id = await servicioCon('p-04', 'finalizado')
    await como('c-basico')
    const lista = await api.notificaciones.listar()
    expect(lista.map((n) => n.titulo).slice(0, 4)).toEqual([
      'Servicio finalizado',
      'Tu domiciliario llegó al destino',
      'Tu domiciliario llegó',
      expect.stringMatching(/aceptó tu servicio$/),
    ])
    expect(lista[0]!.ir).toEqual({ name: 'c-servicio', params: { id } })
    expect(lista.every((n, i) => i === 0 || lista[i - 1]!.en >= n.en)).toBe(true)
    const sinLeer = await api.notificaciones.sinLeer()
    expect(sinLeer).toBe(lista.filter((n) => !n.leida).length)
    await api.notificaciones.marcarLeidas([lista[0]!.id])
    expect(await api.notificaciones.sinLeer()).toBe(sinLeer - 1)
    await api.notificaciones.marcarLeidas()
    expect(await api.notificaciones.sinLeer()).toBe(0)
    const version = leer().bitacora.length
    await api.notificaciones.marcarLeidas() // nada que marcar: no escribe
    expect(leer().bitacora.length).toBe(version)
  })

  it('cuenta, rodamiento y pedidos; máximo 50 por usuario; preferencias', async () => {
    admin.aprobarVerificacion('c-pendiente')
    expect(leer().notificaciones['c-pendiente']![0]).toMatchObject({ titulo: 'Verificación aprobada', ir: { name: 'c-perfil' } })
    admin.rechazarVerificacion('c-basico', 'La foto está borrosa')
    expect(leer().notificaciones['c-basico']![0]).toMatchObject({ titulo: 'Verificación rechazada', ir: { name: 'c-verificar' } })
    admin.aprobarPrestador('p-12')
    expect(titulos('p-12')[0]).toBe('Registro aprobado')
    admin.rechazarPrestador('p-12', ['soat'], 'El SOAT está vencido')
    expect(titulos('p-12')[0]).toBe('Revisa tus documentos')

    // Pedido: el negocio confirma y luego confirma el pago (CU-37, CU-39).
    mutar((db) => {
      const base = db.pedidos.find((p) => p.id === 'pd-seed-entregado')!
      db.pedidos.push({ ...JSON.parse(JSON.stringify(base)), id: 'pd-prueba', estado: 'enviado', servicioId: undefined })
    })
    admin.confirmarPedido('pd-prueba')
    expect(leer().notificaciones['c-verificado']![0]).toMatchObject({ tipo: 'pedido', titulo: 'Empanadas Doña Rosa confirmó tu pedido', ir: { name: 'c-pedido', params: { id: 'pd-prueba' } } })
    mutar((db) => {
      db.pedidos.find((p) => p.id === 'pd-prueba')!.estado = 'pago_en_revision'
    })
    admin.pagoNoAparece('pd-prueba')
    expect(titulos('c-verificado')[0]).toBe('El negocio no ve tu pago')
    mutar((db) => {
      db.pedidos.find((p) => p.id === 'pd-prueba')!.pagoNoAparece = undefined
    })
    admin.confirmarPagoPedido('pd-prueba')
    expect(titulos('c-verificado')[0]).toBe('Pago confirmado')

    // Rodamiento generado a la medianoche, rechazado y confirmado (CU-50, CU-51).
    avanzar(TIEMPO.DIA)
    const { cerrarDiasPendientes } = await import('@/mock/server/rodamiento')
    const creados = cerrarDiasPendientes().filter((r) => r.estado === 'pendiente')
    expect(creados.length).toBeGreaterThan(0)
    const pid = creados[0]!.prestadorId
    expect(leer().notificaciones[pid]![0]).toMatchObject({ tipo: 'rodamiento', ir: { name: 'p-ganancias' } })
    const enRevision = () =>
      mutar((db) => {
        for (const r of db.rodamientos) if (r.prestadorId === pid && r.estado !== 'pagado' && r.estado !== 'sin_cobro') r.estado = 'en_revision'
      })
    enRevision()
    admin.rechazarPagoRodamiento(pid, 'No se ve el valor')
    expect(titulos(pid)[0]).toBe('Comprobante rechazado')
    enRevision()
    admin.confirmarPagoRodamiento(pid)
    expect(titulos(pid)[0]).toBe('Rodamiento confirmado')

    // Máximo 50 por usuario, la más reciente primero.
    mutar((db) => {
      for (let i = 0; i < 60; i++) notificar(db, 'c-basico', { tipo: 'cuenta', titulo: `Aviso ${i}`, texto: 'Prueba' }, ahora() + i)
    })
    await como('c-basico')
    const lista = await api.notificaciones.listar()
    expect(lista).toHaveLength(MAXIMO_NOTIFICACIONES)
    expect(lista[0]!.titulo).toBe('Aviso 59')

    expect(await api.notificaciones.preferencias()).toEqual({ sonido: true, vibracion: true })
    await api.notificaciones.guardarPreferencias({ sonido: false, vibracion: true })
    expect(await api.notificaciones.preferencias()).toEqual({ sonido: false, vibracion: true })
    await como('c-verificado')
    expect(await api.notificaciones.preferencias()).toEqual({ sonido: true, vibracion: true })
    await expect(api.notificaciones.guardarPreferencias({ sonido: 'si' } as never)).rejects.toMatchObject({ codigo: 'datos_invalidos' })
  })
})
