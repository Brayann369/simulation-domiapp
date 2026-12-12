// V9, entrega 5: acuerdo ("Contraté a") y calificación (CU-82, CU-84; RN-52, RN-60, RN-61; decisiones 20 a 22 y 25).
import { beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/api'
import type { DatosPublicacion } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { leer, mutar } from '@/mock/db'
import { ahora, avanzar } from '@/mock/clock'
import { TIEMPO } from '@/domain/config'
import { pasoTrabajos } from '@/mock/bots/trabajos'
import { quitarPresencia } from '@/mock/presencia'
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
const acuerdo = (id: string) => leer().acuerdosTrabajo.find((a) => a.id === id)!
const titulos = (usuarioId: string) => (leer().notificaciones?.[usuarioId] ?? []).map((n) => n.titulo)

async function codigoDe(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    return e instanceof ApiError ? { codigo: e.codigo, mensaje: e.message } : { codigo: 'otro', mensaje: String(e) }
  }
  return null
}

/** c-basico publica una puntual de albañil; el cliente con oficio dice "Me interesa". */
async function publicacionConInteresado() {
  await como('c-basico')
  const { id } = await api.trabajos.publicar(datos())
  await como(CLIENTE_CON_OFICIO)
  const { chatId } = await api.trabajos.meInteresa(id, 'Tengo 12 años en obra, paso mañana')
  return { pubId: id, chatId }
}

/** Contrata, acepta y marca terminado: deja el acuerdo listo para calificar. */
async function trabajoTerminado() {
  const { pubId, chatId } = await publicacionConInteresado()
  await como('c-basico')
  const a = await api.trabajos.contratar(chatId)
  await como(CLIENTE_CON_OFICIO)
  await api.trabajos.responderContratacion(a.id, true)
  await api.trabajos.marcarTerminado(a.id)
  return { pubId, chatId, acuerdoId: a.id }
}

describe('CU-82 Contraté a', () => {
  beforeEach(baseLimpia)

  it('queda propuesto; al aceptar se confirma, cierra la puntual y suma en el perfil (RN-60)', async () => {
    const { pubId, chatId } = await publicacionConInteresado()
    const antes = (await api.trabajos.miPerfil())!.publico.trabajosConfirmados

    await como('c-basico')
    const chat = await api.trabajos.chat(chatId)
    expect(chat.puedeContratar).toBe(true)
    const a = await api.trabajos.contratar(chatId)
    expect(a).toMatchObject({ estado: 'propuesto', soyTrabajador: false, trabajador: expect.any(String), publicacion: { id: pubId, tipo: 'puntual' } })
    expect(titulos(CLIENTE_CON_OFICIO)[0]).toMatch(/te contrató\?$/)
    expect((await api.trabajos.chat(chatId)).noPuedeContratar).toBe('Ya le preguntaste: espera su respuesta')
    expect(pub(pubId).estado).toBe('activa')

    await como(CLIENTE_CON_OFICIO)
    const vistaTrabajador = await api.trabajos.chat(chatId)
    expect(vistaTrabajador.acuerdos).toEqual([expect.objectContaining({ id: a.id, estado: 'propuesto', soyTrabajador: true })])
    expect(vistaTrabajador.puedeContratar).toBeUndefined()
    // Solo el trabajador acepta; quien contrató no puede.
    await como('c-basico')
    expect((await codigoDe(api.trabajos.responderContratacion(a.id, true)))?.codigo).toBe('no_permitido')
    await como(CLIENTE_CON_OFICIO)
    const confirmado = await api.trabajos.responderContratacion(a.id, true)
    expect(confirmado.estado).toBe('confirmado')
    expect(pub(pubId)).toMatchObject({ estado: 'cerrada', motivoCierre: 'contratado' })
    expect((await api.trabajos.miPerfil())!.publico.trabajosConfirmados).toBe(antes + 1)
    expect(titulos('c-basico')[0]).toMatch(/aceptó el trabajo$/)
    // El chat sigue abierto aunque la publicación se cerró: falta terminar y calificar (RN-52).
    expect((await api.trabajos.chat(chatId)).abierto).toBe(true)
  })

  it('si no acepta, la publicación sigue abierta y se puede contratar a otra persona (CU-82 3a)', async () => {
    const { pubId, chatId } = await publicacionConInteresado()
    // El albañil bot c-tr-03 también se postula.
    mutar((db) => void (db.config.bots.probPostularse = 1))
    quitarPresencia('c-tr-03')
    bots()
    avanzar(5 * TIEMPO.MIN)
    bots()
    const otroChat = pub(pubId).interesados.find((i) => i.trabajadorId === 'c-tr-03')!.chatId

    await como('c-basico')
    const a = await api.trabajos.contratar(chatId)
    // Decisión 21: una sola propuesta pendiente a la vez en un trabajo puntual.
    const e = await codigoDe(api.trabajos.contratar(otroChat))
    expect(e?.codigo).toBe('no_permitido')
    expect(e?.mensaje).toMatch(/espera su respuesta antes de contratar a otra persona/)

    await como(CLIENTE_CON_OFICIO)
    expect((await api.trabajos.responderContratacion(a.id, false)).estado).toBe('rechazado')
    expect(pub(pubId).estado).toBe('activa')
    expect(titulos('c-basico')[0]).toMatch(/no aceptó$/)
    await como('c-basico')
    expect((await api.trabajos.contratar(otroChat)).estado).toBe('propuesto')
  })

  it('el escenario "Trabajador no acepta" hace que el bot diga que no', async () => {
    admin.escenario('trabajador_no_acepta')
    mutar((db) => void (db.config.bots.probPostularse = 1))
    await como('c-basico')
    const { id } = await api.trabajos.publicar(datos())
    quitarPresencia(CLIENTE_CON_OFICIO)
    bots()
    avanzar(5 * TIEMPO.MIN)
    bots()
    const chatId = pub(id).interesados.find((i) => i.trabajadorId === 'c-tr-03')!.chatId
    const a = await api.trabajos.contratar(chatId)
    bots()
    avanzar(3 * TIEMPO.MIN)
    bots()
    expect(acuerdo(a.id).estado).toBe('rechazado')
    expect(pub(id).estado).toBe('activa')
  })

  it('un empleo se cierra al llenar los cupos (decisión 4: el negocio contrata desde el simulador)', async () => {
    const empleo = trabajosAdmin.publicarComoNegocio('n-03', datos({ tipo: 'empleo', oficioId: 'recolector', descripcion: 'Recolectores para la cosecha de mora', sector: 'Vereda La Palma', empleo: { cupos: 1, horario: 'Mañanas', pago: '$50.000 el día' } }))
    await como('c-tr-08') // jornalero y recolector de Barbosa
    const { chatId } = await api.trabajos.meInteresa(empleo.id, 'Me interesa, tengo experiencia en cosecha')
    expect(trabajosAdmin.interesadosDeNegocios().find((i) => i.chatId === chatId)?.noPuede).toBeUndefined()
    trabajosAdmin.contratarComoNegocio(chatId)
    expect(trabajosAdmin.interesadosDeNegocios().find((i) => i.chatId === chatId)?.noPuede).toBe('Ya le preguntaste: espera su respuesta')
    const [a] = (await api.trabajos.chat(chatId)).acuerdos
    expect(a).toMatchObject({ estado: 'propuesto', otro: { esNegocio: true } })
    await api.trabajos.responderContratacion(a!.id, true)
    expect(pub(empleo.id)).toMatchObject({ estado: 'cerrada', motivoCierre: 'cupos_llenos' })
  })

  it('el negocio bot llena los cupos de su empleo con los interesados', async () => {
    mutar((db) => void (db.config.bots.probPostularse = 1))
    const empleo = trabajosAdmin.publicarComoNegocio('n-03', datos({ tipo: 'empleo', oficioId: 'recolector', descripcion: 'Recolectores para la cosecha de mora', sector: 'Vereda La Palma', empleo: { cupos: 1, horario: 'Mañanas', pago: '$50.000 el día' } }))
    await como('c-basico')
    for (let i = 0; i < 4; i++) {
      bots()
      avanzar(5 * TIEMPO.MIN)
    }
    bots()
    expect(pub(empleo.id)).toMatchObject({ estado: 'cerrada', motivoCierre: 'cupos_llenos' })
    expect(leer().acuerdosTrabajo.filter((a) => a.publicacionId === empleo.id && a.confirmadoEn)).toHaveLength(1)
  })

  it('un chat de perfil crea el acuerdo sin publicación; con 3 acuerdos confirmados deja de ser nuevo', async () => {
    // c-tr-05 (estilista) tiene 1 trabajo confirmado: es "nuevo".
    for (const cliente of ['c-basico', 'c-verificado']) {
      await como(cliente)
      const { chatId } = await api.trabajos.abrirChat('c-tr-05')
      await api.trabajos.enviar(chatId, { texto: '¿Me puede cortar el pelo el sábado?' })
      const a = await api.trabajos.contratar(chatId)
      expect(a.publicacion).toBeUndefined()
      expect(a.oficio).toContain('Estilista')
      await como('c-tr-05')
      await api.trabajos.responderContratacion(a.id, true)
    }
    await como('c-basico')
    const p = await api.trabajos.perfilTrabajador('c-tr-05')
    expect(p.trabajosConfirmados).toBe(3)
    expect(p.insignias).not.toContain('nuevo')
  })

  it('no contrata quien no es el contratante del chat', async () => {
    const { chatId } = await publicacionConInteresado()
    expect((await codigoDe(api.trabajos.contratar(chatId)))?.codigo).toBe('no_permitido')
  })
})

describe('CU-84 Calificar', () => {
  beforeEach(baseLimpia)

  it('sin "terminado" no se califica (decisión 20)', async () => {
    const { chatId } = await publicacionConInteresado()
    await como('c-basico')
    const a = await api.trabajos.contratar(chatId)
    expect((await codigoDe(api.trabajos.calificarTrabajador(a.id, { estrellas: 5, etiquetas: [] })))?.mensaje).toMatch(/terminado/)
    await como(CLIENTE_CON_OFICIO)
    await api.trabajos.responderContratacion(a.id, true)
    await como('c-basico')
    expect((await codigoDe(api.trabajos.calificarTrabajador(a.id, { estrellas: 5, etiquetas: [] })))?.codigo).toBe('no_permitido')
  })

  it('los dos se califican; la reseña sale en el perfil y se responde una sola vez', async () => {
    const { acuerdoId } = await trabajoTerminado()
    expect(titulos('c-basico')[0]).toBe('Trabajo terminado')

    await como('c-basico')
    expect((await codigoDe(api.trabajos.calificarTrabajador(acuerdoId, { estrellas: 6, etiquetas: [] })))?.codigo).toBe('datos_invalidos')
    expect((await codigoDe(api.trabajos.calificarTrabajador(acuerdoId, { estrellas: 5, etiquetas: ['Rápido'] })))?.codigo).toBe('datos_invalidos')
    const v = await api.trabajos.calificarTrabajador(acuerdoId, { estrellas: 5, etiquetas: ['Puntual', 'Limpio'], resena: 'Dejó el muro perfecto' })
    expect(v).toMatchObject({ yaCalifique: true, puedoCalificar: false, estado: 'terminado' })
    expect((await codigoDe(api.trabajos.calificarTrabajador(acuerdoId, { estrellas: 4, etiquetas: [] })))?.mensaje).toBe('Ya calificaste este trabajo')
    const perfil = await api.trabajos.perfilTrabajador(CLIENTE_CON_OFICIO)
    expect(perfil.resenas[0]).toMatchObject({ estrellas: 5, texto: 'Dejó el muro perfecto', etiquetas: ['Puntual', 'Limpio'] })

    await como(CLIENTE_CON_OFICIO)
    const mia = (await api.trabajos.misTrabajos()).find((x) => x.id === acuerdoId)!
    expect(mia).toMatchObject({ meCalificaron: true, puedoCalificar: true, puedoResponder: true, resenaRecibida: { estrellas: 5 } })
    await api.trabajos.calificarUsuario(acuerdoId, { pagoLoAcordado: true, respetoElTrato: false })
    expect(acuerdo(acuerdoId).estado).toBe('cerrado')
    await api.trabajos.responderResena(acuerdoId, 'Gracias, con gusto vuelvo')
    expect((await codigoDe(api.trabajos.responderResena(acuerdoId, 'Otra vez')))?.mensaje).toBe('Ya respondiste esta reseña')
    expect(titulos('c-basico')[0]).toMatch(/respondió tu reseña$/)
    await como('c-basico')
    expect((await api.trabajos.perfilTrabajador(CLIENTE_CON_OFICIO)).resenas[0]!.respuesta).toBe('Gracias, con gusto vuelvo')
  })

  it('la calificación del contratante solo la ven los trabajadores (decisión 25)', async () => {
    const { acuerdoId } = await trabajoTerminado()
    await api.trabajos.calificarUsuario(acuerdoId, { pagoLoAcordado: true, respetoElTrato: false })

    // Quien contrató no la ve en su propia publicación nueva, ni en el chat, ni en el acuerdo.
    await como('c-basico')
    const nueva = await api.trabajos.publicar(datos({ descripcion: 'Necesito pintar la fachada de la casa', oficioId: 'pintor' }))
    expect((await api.trabajos.publicacion(nueva.id)).calificacionAutor).toBeUndefined()
    const mia = (await api.trabajos.misTrabajos()).find((x) => x.id === acuerdoId)!
    expect(mia).toMatchObject({ meCalificaron: true })
    expect(JSON.stringify(mia)).not.toContain('respetoElTrato')
    expect((await api.trabajos.chat(mia.chatId)).calificacionContratante).toBeUndefined()

    // Un trabajador (pintor de Vélez que va a Barbosa) sí la ve en la publicación y en Ofertas.
    await como('c-tr-06')
    expect((await api.trabajos.publicacion(nueva.id)).calificacionAutor).toEqual({ total: 1, pagoPct: 100, tratoPct: 0 })
    expect((await api.trabajos.ofertasParaMi()).publicaciones.find((p) => p.id === nueva.id)?.calificacionAutor).toEqual({ total: 1, pagoPct: 100, tratoPct: 0 })
    // Un cliente sin oficio no.
    await como('c-verificado')
    expect((await api.trabajos.publicacion(nueva.id)).calificacionAutor).toBeUndefined()
  })

  it('a los 15 días se cierra la calificación y el chat queda de solo lectura (RN-52, RN-61)', async () => {
    const { acuerdoId, chatId } = await trabajoTerminado()
    avanzar(14 * TIEMPO.DIA)
    bots()
    expect(acuerdo(acuerdoId).estado).toBe('terminado')
    expect((await api.trabajos.chat(chatId)).abierto).toBe(true)
    avanzar(2 * TIEMPO.DIA)
    bots()
    expect(acuerdo(acuerdoId).estado).toBe('cerrado')
    const chat = await api.trabajos.chat(chatId)
    expect(chat.abierto).toBe(false)
    expect((await codigoDe(api.trabajos.enviar(chatId, { texto: 'Hola' })))?.codigo).toBe('no_permitido')
    expect((await codigoDe(api.trabajos.calificarUsuario(acuerdoId, { pagoLoAcordado: true, respetoElTrato: true })))?.mensaje).toMatch(/Pasaron los 15 días/)
    // Responder la reseña no tiene plazo.
    await como('c-basico')
    expect((await codigoDe(api.trabajos.calificarTrabajador(acuerdoId, { estrellas: 5, etiquetas: [] })))?.codigo).toBe('no_permitido')
  })

  it('a los 30 días pregunta "¿Ya terminó?" y 7 días después lo termina solo (decisión 22)', async () => {
    const { chatId } = await publicacionConInteresado()
    await como('c-basico')
    const a = await api.trabajos.contratar(chatId)
    await como(CLIENTE_CON_OFICIO)
    await api.trabajos.responderContratacion(a.id, true)
    avanzar(30 * TIEMPO.DIA + TIEMPO.MIN)
    bots()
    expect(acuerdo(a.id).preguntaTerminoEn).toBeDefined()
    expect(titulos('c-basico')[0]).toBe('¿Ya terminó el trabajo?')
    expect((await api.trabajos.misTrabajos()).find((x) => x.id === a.id)?.terminaSoloEn).toBeGreaterThan(ahora())
    avanzar(7 * TIEMPO.DIA)
    bots()
    expect(acuerdo(a.id)).toMatchObject({ estado: 'terminado' })
    expect(titulos(CLIENTE_CON_OFICIO)[0]).toBe('Marcamos el trabajo como terminado')
  })

  it('el trabajador bot acepta, termina y califica; el contratante bot lo califica', async () => {
    mutar((db) => void (db.config.bots.probPostularse = 1))
    await como('c-basico')
    const { id } = await api.trabajos.publicar(datos())
    quitarPresencia(CLIENTE_CON_OFICIO)
    bots()
    avanzar(5 * TIEMPO.MIN)
    bots()
    const chatId = pub(id).interesados.find((i) => i.trabajadorId === 'c-tr-03')!.chatId
    const a = await api.trabajos.contratar(chatId)
    bots()
    avanzar(3 * TIEMPO.MIN)
    bots()
    expect(acuerdo(a.id).estado).toBe('confirmado')
    bots()
    avanzar(3 * TIEMPO.HORA)
    bots()
    expect(acuerdo(a.id).estado).toBe('terminado')
    bots()
    avanzar(11 * TIEMPO.MIN)
    bots()
    expect(acuerdo(a.id).calificaciones.alContratante).toEqual(expect.objectContaining({ pagoLoAcordado: true }))
    expect(acuerdo(a.id).calificaciones.alTrabajador).toBeUndefined()

    // El usuario bot que publicó contrata a un interesado real (el cliente con oficio).
    await como(CLIENTE_CON_OFICIO)
    await api.trabajos.meInteresa('pub-seed-1', 'Me interesa, puedo ir mañana')
    quitarPresencia('c-basico')
    bots()
    avanzar(6 * TIEMPO.MIN)
    bots()
    const propuesto = leer().acuerdosTrabajo.find((x) => x.publicacionId === 'pub-seed-1')
    expect(propuesto).toMatchObject({ trabajadorId: CLIENTE_CON_OFICIO, estado: 'propuesto', contratante: { id: 'c-bot-2' } })
    // Al bot que ya estaba interesado (c-tr-03) no lo contrata: solo a personas reales.
    expect(leer().acuerdosTrabajo.filter((x) => x.publicacionId === 'pub-seed-1')).toHaveLength(1)
    await api.trabajos.responderContratacion(propuesto!.id, true)
    await api.trabajos.marcarTerminado(propuesto!.id)
    bots()
    avanzar(11 * TIEMPO.MIN)
    bots()
    expect(acuerdo(propuesto!.id).calificaciones.alTrabajador?.estrellas).toBeGreaterThanOrEqual(4)
  })
})
