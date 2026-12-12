// V9, entrega 3: buscar y contactar (CU-75, CU-76, CU-77, CU-85; RN-49 a RN-55).
import { beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/api'
import { leer, mutar } from '@/mock/db'
import { ahora, avanzar } from '@/mock/clock'
import { TIEMPO } from '@/domain/config'
import { medianocheDe } from '@/domain/rules/trabajadores'
import { pasoTrabajos } from '@/mock/bots/trabajos'
import { trabajosAdmin } from '@/mock/server/trabajos/admin'
import { CLIENTE_CON_OFICIO } from '@/mock/seed/trabajos'
import { baseLimpia, otroTelefono } from './preparar'

async function como(id: string) {
  otroTelefono()
  await api.auth.entrarComoDemo(id)
}

const ids = (l: { usuarioId: string }[]) => l.map((t) => t.usuarioId)

/** Un paso de los bots de Trabajos sobre la base real. */
function bots() {
  mutar((db) => void pasoTrabajos(db, ahora()))
}

describe('CU-75 Buscar trabajadores', () => {
  beforeEach(baseLimpia)

  it('RN-49 y RN-53: "pañete" da los albañiles de Barbosa y después los cercanos', async () => {
    await como('c-basico')
    const r = await api.trabajos.buscar({ texto: 'PAÑETE' })
    expect(r.oficio?.id).toBe('albanil')
    expect(r.municipio.id).toBe('barbosa')
    expect(ids(r.propios)).toEqual([CLIENTE_CON_OFICIO])
    expect(ids(r.cercanos)).toEqual(['c-tr-03'])
    // El perfil público nunca trae el celular (RN-51).
    expect(JSON.stringify(r)).not.toMatch(/30110000\d\d/)
  })

  it('quien busca no se ve a sí mismo', async () => {
    await como(CLIENTE_CON_OFICIO)
    const r = await api.trabajos.buscar({ oficioId: 'albanil' })
    expect([...ids(r.propios), ...ids(r.cercanos)]).not.toContain(CLIENTE_CON_OFICIO)
  })

  it('RN-50: el de aseo sin verificar no aparece; filtros de verificados, disponibles hoy y cercanos', async () => {
    await como('c-basico')
    const aseo = await api.trabajos.buscar({ texto: 'señora del aseo' })
    expect(ids(aseo.propios)).toEqual(['c-tr-01'])
    expect((await api.trabajos.buscar({ oficioId: 'pintor', verificados: true })).propios).toEqual([])
    const pintores = await api.trabajos.buscar({ oficioId: 'pintor' })
    expect(ids(pintores.propios)).toEqual([CLIENTE_CON_OFICIO])
    expect(ids(pintores.cercanos)).toEqual(['c-tr-06'])
    const soloBarbosa = await api.trabajos.buscar({ oficioId: 'pintor', cercanos: false })
    expect(soloBarbosa.cercanos).toEqual([])
    expect(soloBarbosa.ocultosPorFiltros).toBe(1)
    const hoy = await api.trabajos.buscar({ oficioId: 'pintor', disponiblesHoy: true })
    expect(hoy.propios).toEqual([])
    expect(hoy.ocultosPorFiltros).toBe(2)
  })

  it('RN-54: el disponible hoy sale primero', async () => {
    await como('c-tr-03')
    await api.trabajos.disponibleHoy(true)
    await como('c-basico')
    const r = await api.trabajos.buscar({ oficioId: 'albanil', cercanos: true })
    expect(r.cercanos[0]!.insignias).toContain('disponible_hoy')
    avanzar(medianocheDe(ahora()) - ahora() + 1000)
    expect((await api.trabajos.buscar({ oficioId: 'albanil', disponiblesHoy: true })).cercanos).toEqual([])
  })

  it('CU-75 2a: sugiere los parecidos; RN-66: a quien busca un negocio no le sugiere oficios', async () => {
    await como('c-basico')
    const r = await api.trabajos.buscar({ texto: 'plomeo' })
    expect(r.oficio).toBeNull()
    expect(r.parecidos.map((o) => o.id)).toContain('plomero')
    const negocio = await api.trabajos.buscar({ texto: 'empanadas' })
    expect(negocio).toMatchObject({ oficio: null, esNegocio: true, parecidos: [] })
  })

  it('CU-75 2b: sin nadie en el municipio, ampliar trae a los de municipios vecinos', async () => {
    await como('c-basico')
    const r = await api.trabajos.buscar({ texto: 'celulares' })
    expect(r.oficio?.id).toBe('tecnico-celulares')
    expect([...r.propios, ...r.cercanos]).toEqual([])
    expect(r.enVecinos).toBe(1)
    const ampliado = await api.trabajos.buscar({ texto: 'celulares', ampliado: true })
    expect(ids(ampliado.cercanos)).toEqual(['c-tr-09'])
  })
})

describe('CU-76 Perfil de un trabajador', () => {
  beforeEach(baseLimpia)

  it('trae reseñas con respuesta, sin el celular; el oculto no se puede ver', async () => {
    await como('c-basico')
    const p = await api.trabajos.perfilTrabajador('c-tr-01')
    expect(p.esYo).toBe(false)
    expect(p.resenas.some((r) => r.respuesta)).toBe(true)
    expect(JSON.stringify(p)).not.toContain('3011000001')
    await expect(api.trabajos.perfilTrabajador('c-tr-02')).rejects.toMatchObject({ codigo: 'no_encontrado' })
    await como(CLIENTE_CON_OFICIO)
    expect((await api.trabajos.perfilTrabajador(CLIENTE_CON_OFICIO)).esYo).toBe(true)
  })
})

describe('CU-77 Chat de Trabajos', () => {
  beforeEach(baseLimpia)

  it('abre un solo chat por trabajador, queda sin leer para el otro y le llega un aviso', async () => {
    await como('c-basico')
    const { chatId } = await api.trabajos.abrirChat(CLIENTE_CON_OFICIO)
    expect((await api.trabajos.abrirChat(CLIENTE_CON_OFICIO)).chatId).toBe(chatId)
    expect((await api.trabajos.perfilTrabajador(CLIENTE_CON_OFICIO)).chatId).toBe(chatId)
    await api.trabajos.enviar(chatId, { texto: 'Buenas, necesito una pared' })
    await api.trabajos.enviar(chatId, { foto: 'data:image/jpeg;base64,AAAA' })
    await api.trabajos.enviar(chatId, { audio: { id: 'arch-1', segundos: 5 } })
    await expect(api.trabajos.enviar(chatId, { texto: '   ' })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    // Una sola notificación aunque lleguen tres mensajes.
    expect(leer().notificaciones[CLIENTE_CON_OFICIO]!.filter((n) => n.tipo === 'trabajos')).toHaveLength(1)

    await como(CLIENTE_CON_OFICIO)
    const lista = await api.trabajos.chats()
    const resumen = lista.find((c) => c.id === chatId)!
    expect(resumen).toMatchObject({ soyTrabajador: true, noLeidos: 3, abierto: true, ultimo: { texto: '🎤 Nota de voz', mio: false } })
    const vista = await api.trabajos.chat(chatId)
    expect(vista.mensajes.map((m) => m.tipo)).toEqual(['sistema', 'texto', 'foto', 'audio'])
    expect((await api.trabajos.chats()).find((c) => c.id === chatId)!.noLeidos).toBe(0)
  })

  it('RN-51: el número solo se ve si lo comparte', async () => {
    await como('c-basico')
    const { chatId } = await api.trabajos.abrirChat(CLIENTE_CON_OFICIO)
    await api.trabajos.enviar(chatId, { texto: 'Hola' })
    await como(CLIENTE_CON_OFICIO)
    let vista = await api.trabajos.chat(chatId)
    expect(JSON.stringify(vista)).not.toContain(leer().usuarios.find((u) => u.id === 'c-basico')!.celular)
    expect(vista.compartiNumero).toBe(false)
    const m = await api.trabajos.compartirNumero(chatId)
    expect(m).toMatchObject({ tipo: 'numero', numero: '3011000000' })
    vista = await api.trabajos.chat(chatId)
    expect(vista.compartiNumero).toBe(true)
  })

  it('no deja escribirse a sí mismo, ni contratar desde la app de prestadores, ni ver chats ajenos', async () => {
    await como(CLIENTE_CON_OFICIO)
    await expect(api.trabajos.abrirChat(CLIENTE_CON_OFICIO)).rejects.toMatchObject({ codigo: 'no_permitido' })
    await expect(api.trabajos.abrirChat('c-tr-02')).rejects.toMatchObject({ codigo: 'no_encontrado' })
    const { chatId } = await api.trabajos.abrirChat('c-tr-01')
    await como('p-06')
    await expect(api.trabajos.abrirChat(CLIENTE_CON_OFICIO)).rejects.toMatchObject({ codigo: 'no_permitido' })
    await expect(api.trabajos.chat(chatId)).rejects.toMatchObject({ codigo: 'no_permitido' })
  })

  it('el trabajador sin teléfono abierto responde solo; a un bot no le responde otro bot', async () => {
    await como('c-basico')
    const { chatId } = await api.trabajos.abrirChat('c-tr-04')
    await api.trabajos.enviar(chatId, { texto: '¿Arregla una llave que gotea?' })
    bots()
    avanzar(2 * TIEMPO.MIN)
    bots()
    const vista = await api.trabajos.chat(chatId)
    expect(vista.mensajes.at(-1)).toMatchObject({ de: 'c-tr-04', tipo: 'texto' })
    // El trabajador bot no vuelve a escribir solo.
    avanzar(2 * TIEMPO.MIN)
    bots()
    expect((await api.trabajos.chat(chatId)).mensajes).toHaveLength(vista.mensajes.length)

    // El vecino bot del simulador le escribe a un trabajador sin teléfono: nadie responde.
    trabajosAdmin.escribirComoVecino('c-tr-05')
    const escrito = leer().mensajesTrabajo.at(-1)!
    expect(escrito.de).toBe('c-bot-1')
    bots()
    avanzar(2 * TIEMPO.MIN)
    bots()
    expect(leer().mensajesTrabajo.filter((m) => m.chatId === escrito.chatId && m.en > escrito.en)).toHaveLength(0)
  })

  it('RN-52 (decisión 23): a los 15 días sin mensajes pasa al historial y se abre otro', async () => {
    await como('c-basico')
    const { chatId } = await api.trabajos.abrirChat(CLIENTE_CON_OFICIO)
    await api.trabajos.enviar(chatId, { texto: 'Hola' })
    avanzar(16 * TIEMPO.DIA)
    const vista = await api.trabajos.chat(chatId)
    expect(vista.abierto).toBe(false)
    expect(vista.motivoCerrado).toMatch(/15 días/)
    await expect(api.trabajos.enviar(chatId, { texto: '¿Sigue?' })).rejects.toMatchObject({ codigo: 'no_permitido' })
    expect((await api.trabajos.abrirChat(CLIENTE_CON_OFICIO)).chatId).not.toBe(chatId)
  })
})

describe('CU-85 Avísame', () => {
  beforeEach(baseLimpia)

  it('avisa cuando alguien registra el oficio en el municipio y la alerta se cierra', async () => {
    await como('c-basico')
    await expect(api.trabajos.crearAlerta('albanil')).rejects.toMatchObject({ codigo: 'no_permitido' })
    const a = await api.trabajos.crearAlerta('fotografo')
    expect((await api.trabajos.crearAlerta('fotografo')).id).toBe(a.id)
    expect((await api.trabajos.buscar({ oficioId: 'fotografo' })).alerta?.id).toBe(a.id)
    bots()
    expect(leer().notificaciones['c-basico']?.some((n) => n.titulo.includes('fotógrafo'))).toBeFalsy()

    await como('c-verificado')
    await api.trabajos.registrarOficios({ mayorDeEdad: true, oficios: [{ oficioId: 'fotografo', anios: 3 }], municipioBaseId: 'velez', municipios: [] })
    bots()
    const aviso = leer().notificaciones['c-basico']!.find((n) => n.tipo === 'trabajos')!
    expect(aviso.ir).toEqual({ name: 'c-trabajador', params: { id: 'c-verificado' } })
    await como('c-basico')
    expect(await api.trabajos.alertas()).toEqual([])
  })

  it('vence a los 30 días y se puede cancelar', async () => {
    await como('c-basico')
    const a = await api.trabajos.crearAlerta('musico')
    await api.trabajos.cancelarAlerta(a.id)
    expect(await api.trabajos.alertas()).toEqual([])
    await api.trabajos.crearAlerta('musico')
    avanzar(31 * TIEMPO.DIA)
    bots()
    expect(leer().alertasTrabajo.find((x) => x.oficioId === 'musico' && !x.cerradaEn)).toBeUndefined()
    expect(leer().alertasTrabajo.find((x) => x.oficioId === 'musico')!.motivoCierre).toBe('vencida')
  })
})
