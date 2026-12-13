// V9, entrega 4: publicar y postularse (CU-78, CU-79, CU-80, CU-81, CU-83; RN-56 a RN-59, RN-65).
import { beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/api'
import type { DatosPublicacion } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { leer, mutar } from '@/mock/db'
import { ahora, avanzar } from '@/mock/clock'
import { TIEMPO } from '@/domain/config'
import { pasoTrabajos } from '@/mock/bots/trabajos'
import { admin } from '@/mock/server/admin'
import { trabajosAdmin } from '@/mock/server/trabajos/admin'
import { CLIENTE_CON_OFICIO } from '@/mock/seed/trabajos'
import { baseLimpia, otroTelefono } from './preparar'

async function como(id: string) {
  otroTelefono()
  await api.auth.entrarComoDemo(id)
}

function bots() {
  mutar((db) => void pasoTrabajos(db, ahora()))
}

function datos(o: Partial<DatosPublicacion> = {}): DatosPublicacion {
  return {
    tipo: 'puntual',
    oficioId: 'albanil',
    descripcion: 'Busco maestro para construir una habitación en el patio',
    sector: 'El Prado',
    cuando: { tipo: 'semana' },
    fotos: [],
    presupuesto: 'a_convenir',
    ...o,
  }
}

const pub = (id: string) => leer().publicaciones.find((p) => p.id === id)!
const titulos = (usuarioId: string) => (leer().notificaciones?.[usuarioId] ?? []).map((n) => n.titulo)

async function codigoDe(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    return e instanceof ApiError ? { codigo: e.codigo, mensaje: e.message } : { codigo: 'otro', mensaje: String(e) }
  }
  return null
}

describe('CU-78 Publicar', () => {
  beforeEach(baseLimpia)

  it('publica en el municipio del usuario y notifica a los albañiles que van a Barbosa', async () => {
    await como('c-basico')
    const r = await api.trabajos.publicar(datos())
    expect(r).toEqual({ id: expect.any(String), notificados: 2, sinTrabajadores: false })
    const p = pub(r.id)
    expect(p.municipioId).toBe('barbosa')
    expect(p.estado).toBe('activa')
    expect(p.venceEn - p.creadaEn).toBe(7 * TIEMPO.DIA)
    expect([...p.notificadosA].sort()).toEqual([CLIENTE_CON_OFICIO, 'c-tr-03'])
    expect(titulos(CLIENTE_CON_OFICIO)[0]).toBe('Buscan albañil / maestro de obra en El Prado')
  })

  it('CU-78 5a: no publica un texto que le cobra al trabajador y dice por qué', async () => {
    await como('c-basico')
    const e = await codigoDe(api.trabajos.publicar(datos({ descripcion: 'Se necesitan ayudantes, pague $20.000 de inscripción para empezar' })))
    expect(e?.codigo).toBe('texto_no_permitido')
    expect(e?.mensaje).toContain('("inscripción")')
    expect(leer().publicaciones).toHaveLength(5)
  })

  it('valida fotos, fecha y empleo; el domiciliario no publica (decisión 5)', async () => {
    await como('c-basico')
    expect((await codigoDe(api.trabajos.publicar(datos({ fotos: Array(4).fill('data:image/png;base64,x') }))))?.codigo).toBe('datos_invalidos')
    const lejos = new Date(ahora() + 10 * TIEMPO.DIA).toISOString().slice(0, 10)
    expect((await codigoDe(api.trabajos.publicar(datos({ cuando: { tipo: 'fecha', dia: lejos } }))))?.codigo).toBe('datos_invalidos')
    expect((await codigoDe(api.trabajos.publicar(datos({ tipo: 'empleo' }))))?.codigo).toBe('datos_invalidos')
    const empleo = await api.trabajos.publicar(datos({ tipo: 'empleo', oficioId: 'recolector', empleo: { cupos: 2, horario: 'Mañanas', pago: '$50.000 el día' } }))
    expect(pub(empleo.id).empleo).toEqual({ cupos: 2, horario: 'Mañanas', pago: '$50.000 el día' })
    await como('p-06')
    expect((await codigoDe(api.trabajos.publicar(datos())))?.codigo).toBe('no_permitido')
  })
})

describe('CU-79 Recomendar a los trabajadores (RN-57)', () => {
  beforeEach(baseLimpia)

  it('máximo 5 al día: la sexta publicación ya no le notifica; al día siguiente sí', async () => {
    await como('c-basico')
    for (let i = 0; i < 5; i++) await api.trabajos.publicar(datos({ descripcion: `Trabajo de obra número ${i + 1} en el patio` }))
    const sexta = await api.trabajos.publicar(datos({ descripcion: 'Trabajo de obra número 6 en el patio' }))
    expect(sexta).toMatchObject({ notificados: 0, sinTrabajadores: false })
    expect(trabajosAdmin.recomendacionesHoy().find((r) => r.usuarioId === CLIENTE_CON_OFICIO)?.recibidas).toBe(5)
    avanzar(TIEMPO.DIA)
    expect((await api.trabajos.publicar(datos({ descripcion: 'Trabajo de obra del día siguiente' }))).notificados).toBe(2)
  })

  it('quien silenció no recibe notificaciones, pero sí ve la oferta en "Ofertas para mí"', async () => {
    await como(CLIENTE_CON_OFICIO)
    await api.trabajos.silenciarRecomendaciones(true)
    await como('c-basico')
    const r = await api.trabajos.publicar(datos())
    expect(pub(r.id).notificadosA).toEqual(['c-tr-03'])
    await como(CLIENTE_CON_OFICIO)
    const mias = await api.trabajos.ofertasParaMi()
    expect(mias.silenciado).toBe(true)
    expect(mias.publicaciones.map((p) => p.id)).toContain(r.id)
  })

  it('RN-50: aseo solo le llega a la verificada', async () => {
    await como('c-basico')
    const r = await api.trabajos.publicar(datos({ oficioId: 'aseo-casas', descripcion: 'Aseo general de la casa el sábado', cuando: { tipo: 'hoy' } }))
    expect(pub(r.id).notificadosA).toEqual(['c-tr-01'])
  })

  it('CU-79 1a: sin trabajadores avisa, y ampliar a cercanos notifica al de Vélez', async () => {
    await como('c-basico')
    const r = await api.trabajos.publicar(datos({ oficioId: 'tecnico-celulares', descripcion: 'Se me partió la pantalla del celular' }))
    expect(r).toMatchObject({ notificados: 0, sinTrabajadores: true })
    const vista = await api.trabajos.publicacion(r.id)
    expect(vista).toMatchObject({ sinTrabajadores: true, puedeAmpliar: true, notificados: 0 })
    expect(await api.trabajos.ampliarACercanos(r.id)).toEqual({ notificados: 1 })
    expect(pub(r.id).notificadosA).toEqual(['c-tr-09'])
    expect(await api.trabajos.publicacion(r.id)).toMatchObject({ sinTrabajadores: false, puedeAmpliar: false, notificados: 1 })
    expect((await codigoDe(api.trabajos.ampliarACercanos(r.id)))?.codigo).toBe('no_permitido')
  })

  it('el negocio publica un empleo desde el simulador (decisión 4)', async () => {
    const r = trabajosAdmin.publicarComoNegocio('n-03', datos({ tipo: 'empleo', oficioId: 'recolector', descripcion: 'Recolectores para la cosecha de mora', empleo: { cupos: 3, horario: '6 a 2', pago: '$55.000' } }))
    expect(r.notificados).toBe(1)
    expect(pub(r.id).autor).toEqual({ tipo: 'negocio', id: 'n-03' })
    expect(pub(r.id).notificadosA).toEqual(['c-tr-08'])
  })
})

describe('CU-80 y CU-81 Me interesa', () => {
  beforeEach(baseLimpia)

  it('agrega al interesado, abre el chat con el mensaje y notifica a quien publicó', async () => {
    await como('c-basico')
    const { id } = await api.trabajos.publicar(datos())
    await como(CLIENTE_CON_OFICIO)
    const antes = await api.trabajos.publicacion(id)
    expect(antes).toMatchObject({ puedePostularse: true, meInteresa: false, paraMi: true })
    expect(antes.listaInteresados).toBeUndefined()
    const { chatId } = await api.trabajos.meInteresa(id, '  Puedo ir mañana a mirar  ')
    const chat = await api.trabajos.chat(chatId)
    expect(chat.publicacion).toEqual({ id, oficio: 'Albañil / maestro de obra', tipo: 'puntual' })
    expect(chat.mensajes.filter((m) => m.tipo === 'texto').map((m) => m.texto)).toEqual(['Puedo ir mañana a mirar'])
    expect(await api.trabajos.publicacion(id)).toMatchObject({ puedePostularse: false, noPuedePostularse: 'Ya le dijiste que te interesa', miChatId: chatId })
    // Un solo aviso para quien publicó (no además el del mensaje).
    expect(titulos('c-basico').filter((t) => t.includes('Ramiro'))).toEqual(['A Ramiro Galvis le interesa tu publicación'])

    await como('c-basico')
    const vista = await api.trabajos.publicacion(id)
    expect(vista.listaInteresados).toHaveLength(1)
    expect(vista.listaInteresados![0]).toMatchObject({ mensaje: 'Puedo ir mañana a mirar', chatId, trabajador: { usuarioId: CLIENTE_CON_OFICIO } })
    expect(JSON.stringify(vista)).not.toMatch(/celular/)
    expect(vista.puedePostularse).toBeUndefined()
  })

  it('no deja postularse a la propia, dos veces, sin el oficio, cerrada ni llena', async () => {
    await como(CLIENTE_CON_OFICIO)
    const propia = await api.trabajos.publicar(datos())
    expect((await codigoDe(api.trabajos.meInteresa(propia.id, 'Hola')))?.mensaje).toBe('Es tu propia publicación')

    await como('c-basico')
    const { id } = await api.trabajos.publicar(datos())
    await como('c-tr-03')
    await api.trabajos.meInteresa(id, 'Me interesa')
    expect((await codigoDe(api.trabajos.meInteresa(id, 'Otra vez')))?.mensaje).toBe('Ya le dijiste que te interesa')
    await como('c-tr-09')
    expect((await codigoDe(api.trabajos.meInteresa(id, 'Hola')))?.mensaje).toBe('Para postularte necesitas tener este oficio en tu perfil')
    await como(CLIENTE_CON_OFICIO)
    expect((await codigoDe(api.trabajos.meInteresa(id, '')))?.codigo).toBe('datos_invalidos')
    expect((await codigoDe(api.trabajos.meInteresa(id, 'x'.repeat(201))))?.codigo).toBe('datos_invalidos')

    await como('c-basico')
    await api.trabajos.cerrar(id)
    await como(CLIENTE_CON_OFICIO)
    expect((await codigoDe(api.trabajos.meInteresa(id, 'Hola')))?.mensaje).toBe('Esta publicación ya se cerró')

    // Empleo con sus 3 cupos ya contratados.
    mutar((db) => {
      for (const w of ['c-tr-08', 'c-tr-03', 'c-tr-06'])
        db.acuerdosTrabajo.push({ id: `ac-${w}`, contratante: { tipo: 'negocio', id: 'n-03' }, trabajadorId: w, publicacionId: 'pub-seed-3', chatId: 'x', estado: 'confirmado', propuestoEn: 0, confirmadoEn: 1, calificaciones: {} })
    })
    await como('c-tr-08')
    expect((await codigoDe(api.trabajos.meInteresa('pub-seed-3', 'Hola')))?.mensaje).toBe('Este empleo ya llenó sus cupos')
  })
})

describe('CU-83 Renovar, vencer y "Ya conseguí"', () => {
  beforeEach(baseLimpia)

  it('"Ya conseguí" cierra la publicación y avisa a los interesados', async () => {
    await como('c-basico')
    const { id } = await api.trabajos.publicar(datos())
    await como('c-tr-03')
    const { chatId } = await api.trabajos.meInteresa(id, 'Me interesa')
    await como('c-basico')
    await api.trabajos.cerrar(id)
    expect(pub(id)).toMatchObject({ estado: 'cerrada', motivoCierre: 'ya_consegui' })
    expect(titulos('c-tr-03')[0]).toBe('Ya consiguieron a alguien')
    expect((await api.trabajos.chat(chatId)).abierto).toBe(false)
    expect((await api.trabajos.ofertas()).map((p) => p.id)).not.toContain(id)
    await como(CLIENTE_CON_OFICIO)
    expect((await codigoDe(api.trabajos.cerrar('pub-seed-1')))?.codigo).toBe('no_permitido')
  })

  it('a los 6 días pregunta si quiere renovar; renovar suma 7 días; sin renovar vence a los 7', async () => {
    await como('c-basico')
    const { id } = await api.trabajos.publicar(datos())
    const vence = pub(id).venceEn
    expect((await codigoDe(api.trabajos.renovar(id)))?.codigo).toBe('no_permitido')
    avanzar(6 * TIEMPO.DIA + TIEMPO.MIN)
    bots()
    expect(pub(id).avisoRenovarEnviado).toBe(true)
    expect(titulos('c-basico')[0]).toBe('¿Todavía lo necesitas?')
    expect((await api.trabajos.publicacion(id)).puedeRenovar).toBe(true)
    await api.trabajos.renovar(id)
    expect(pub(id)).toMatchObject({ venceEn: vence + 7 * TIEMPO.DIA, renovaciones: 1, avisoRenovarEnviado: false })

    avanzar(8 * TIEMPO.DIA)
    bots()
    expect(pub(id)).toMatchObject({ estado: 'vencida', motivoCierre: 'vencida' })
    expect(titulos('c-basico')[0]).toBe('Tu publicación venció')
    // Una vencida se puede renovar: vuelve con 7 días desde ahora.
    await api.trabajos.renovar(id)
    expect(pub(id)).toMatchObject({ estado: 'activa', renovaciones: 2 })
    expect(Math.abs(pub(id).venceEn - (ahora() + 7 * TIEMPO.DIA))).toBeLessThan(TIEMPO.MIN)
  })

  it('"para hoy" avisa 2 h antes y vence a las 24 h', async () => {
    await como('c-basico')
    const { id } = await api.trabajos.publicar(datos({ cuando: { tipo: 'hoy' } }))
    avanzar(21 * TIEMPO.HORA)
    bots()
    expect(pub(id).avisoRenovarEnviado).toBeFalsy()
    avanzar(2 * TIEMPO.HORA)
    bots()
    expect(pub(id).avisoRenovarEnviado).toBe(true)
    avanzar(2 * TIEMPO.HORA)
    bots()
    expect(pub(id).estado).toBe('vencida')
  })

  it('la sembrada a punto de vencer pide renovar en el primer paso del reloj', () => {
    bots()
    expect(pub('pub-seed-4').avisoRenovarEnviado).toBe(true)
  })
})

describe('Bots y Ofertas (RN-65)', () => {
  beforeEach(baseLimpia)

  it('el trabajador bot notificado se postula; con "Nadie se postula" no', async () => {
    mutar((db) => void (db.config.bots.probPostularse = 1))
    await como('c-basico')
    const { id } = await api.trabajos.publicar(datos())
    bots()
    expect(pub(id).interesados).toEqual([])
    avanzar(5 * TIEMPO.MIN)
    bots()
    expect(pub(id).interesados.map((i) => i.trabajadorId).sort()).toEqual([CLIENTE_CON_OFICIO, 'c-tr-03'])
    expect(titulos('c-basico').some((t) => t.endsWith('le interesa tu publicación'))).toBe(true)

    admin.escenario('nadie_se_postula')
    const otra = await api.trabajos.publicar(datos({ descripcion: 'Otra obra en la casa del frente' }))
    bots()
    avanzar(5 * TIEMPO.MIN)
    bots()
    expect(pub(otra.id).notificadosA).toHaveLength(2)
    expect(pub(otra.id).interesados).toEqual([])
  })

  it('Ofertas muestra las de su municipio (no las propias) y "Para mí" las de sus oficios', async () => {
    await como('c-basico')
    expect((await api.trabajos.ofertas()).map((p) => p.id).sort()).toEqual(['pub-seed-1', 'pub-seed-2', 'pub-seed-3', 'pub-seed-4', 'pub-seed-5'])
    expect(await api.trabajos.ofertas({ paraMi: true })).toEqual([])
    expect((await codigoDe(api.trabajos.ofertasParaMi()))?.codigo).toBe('no_encontrado')
    await api.trabajos.publicar(datos())
    expect(await api.trabajos.misPublicaciones()).toHaveLength(1)

    await como(CLIENTE_CON_OFICIO)
    const paraMi = await api.trabajos.ofertas({ paraMi: true })
    expect(paraMi.map((p) => p.descripcion)).toContain('Busco maestro para construir una habitación en el patio')
    expect(paraMi.every((p) => p.oficio.id === 'albanil' || p.oficio.id === 'pintor')).toBe(true)
    const mias = await api.trabajos.ofertasParaMi()
    expect(mias).toMatchObject({ silenciado: false, recibidasHoy: 1, maximoDia: 5 })
    expect(mias.publicaciones.map((p) => p.id)).toContain('pub-seed-1')

    // Jairo, que va a Barbosa desde Guepsa, ve la sembrada y ya está como interesado.
    await como('c-tr-03')
    const vista = await api.trabajos.publicacion('pub-seed-1')
    expect(vista).toMatchObject({ meInteresa: true, miChatId: 'cht-seed-pub-1', autor: { esNegocio: false } })
  })
})
