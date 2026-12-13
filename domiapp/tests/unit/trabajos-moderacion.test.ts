// V9, entrega 6: moderación (CU-86, CU-87, CU-88; RN-50, RN-63; decisión 26).
import { beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/api'
import type { DatosPublicacion } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { leer } from '@/mock/db'
import { trabajosAdmin } from '@/mock/server/trabajos/admin'
import { CLIENTE_CON_OFICIO } from '@/mock/seed/trabajos'
import { baseLimpia, otroTelefono } from './preparar'

async function como(id: string) {
  otroTelefono()
  await api.auth.entrarComoDemo(id)
}

async function codigoDe(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    return e instanceof ApiError ? { codigo: e.codigo, mensaje: e.message } : { codigo: 'otro', mensaje: String(e) }
  }
  return null
}

function datos(o: Partial<DatosPublicacion> = {}): DatosPublicacion {
  return { tipo: 'puntual', oficioId: 'albanil', descripcion: 'Busco maestro para construir una habitación en el patio', sector: 'El Prado', cuando: { tipo: 'semana' }, fotos: [], presupuesto: 'a_convenir', ...o }
}

const pub = (id: string) => leer().publicaciones.find((p) => p.id === id)!
const titulos = (usuarioId: string) => (leer().notificaciones?.[usuarioId] ?? []).map((n) => n.titulo)
const SOSPECHOSA = { tipo: 'publicacion', id: 'pub-seed-5' } as const

describe('CU-86 Reportar', () => {
  beforeEach(baseLimpia)

  it('el tercer reporte de un usuario distinto oculta la publicación; uno repetido no suma (RN-63)', async () => {
    await como('c-basico')
    expect((await api.trabajos.ofertas()).some((p) => p.id === 'pub-seed-5')).toBe(true)
    await api.trabajos.reportar(SOSPECHOSA, 'oferta_falsa')
    expect((await codigoDe(api.trabajos.reportar(SOSPECHOSA, 'cobro')))?.mensaje).toBe('Ya lo reportaste: lo estamos revisando')
    expect(pub('pub-seed-5').oculta).toBe(true)
    expect(titulos('c-bot-6')[0]).toBe('Tu publicación está en revisión')

    // Ya no sale en Ofertas ni se abre para otros.
    await como(CLIENTE_CON_OFICIO)
    expect((await api.trabajos.ofertas()).some((p) => p.id === 'pub-seed-5')).toBe(false)
    expect((await codigoDe(api.trabajos.publicacion('pub-seed-5')))?.codigo).toBe('no_encontrado')
  })

  it('dos reportes del mismo usuario cuentan una vez', async () => {
    await como('c-basico')
    const { id } = await api.trabajos.publicar(datos())
    await como('c-verificado')
    await api.trabajos.reportar({ tipo: 'publicacion', id }, 'otro', 'No parece real')
    expect((await codigoDe(api.trabajos.reportar({ tipo: 'publicacion', id }, 'otro', 'Otra vez')))?.codigo).toBe('no_permitido')
    expect(leer().reportesTrabajo.filter((r) => r.objetivo.id === id)).toHaveLength(1)
    expect(pub(id).oculta).toBeFalsy()
  })

  it('valida el motivo, el texto y que no sea lo propio', async () => {
    await como('c-basico')
    const { id } = await api.trabajos.publicar(datos())
    expect((await codigoDe(api.trabajos.reportar({ tipo: 'publicacion', id }, 'cobro')))?.codigo).toBe('no_permitido')
    await como('c-verificado')
    expect((await codigoDe(api.trabajos.reportar({ tipo: 'publicacion', id }, 'otro')))?.codigo).toBe('datos_invalidos')
    await como(CLIENTE_CON_OFICIO)
    expect((await codigoDe(api.trabajos.reportar({ tipo: 'perfil', id: CLIENTE_CON_OFICIO }, 'ofensas')))?.codigo).toBe('no_permitido')
  })

  it('un perfil con 3 reportes se oculta: no sale en búsquedas, no se abre su perfil ni chats nuevos', async () => {
    // c-tr-09 (técnico de celulares de Vélez) ya tiene 1 reporte en el seed.
    for (const id of ['c-basico', 'c-verificado']) {
      await como(id)
      await api.trabajos.reportar({ tipo: 'perfil', id: 'c-tr-09' }, 'ofensas')
    }
    expect(leer().perfilesTrabajador.find((p) => p.usuarioId === 'c-tr-09')?.oculto).toBe(true)
    expect((await api.trabajos.buscar({ oficioId: 'tecnico-celulares', ampliado: true })).propios.concat((await api.trabajos.buscar({ oficioId: 'tecnico-celulares', ampliado: true })).cercanos).some((t) => t.usuarioId === 'c-tr-09')).toBe(false)
    expect((await codigoDe(api.trabajos.perfilTrabajador('c-tr-09')))?.codigo).toBe('no_encontrado')
    expect((await codigoDe(api.trabajos.abrirChat('c-tr-09')))?.codigo).toBe('no_encontrado')
    await como('c-tr-09')
    expect((await api.trabajos.miPerfil())!.motivoNoVisible).toMatch(/en revisión/)
  })

  it('lo oculto no recibe recomendaciones: el trabajador oculto no recibe la publicación', async () => {
    for (const id of ['c-basico', 'c-verificado', 'c-pendiente']) {
      await como(id)
      await api.trabajos.reportar({ tipo: 'perfil', id: CLIENTE_CON_OFICIO }, 'ofensas')
    }
    await como('c-verificado')
    const r = await api.trabajos.publicar(datos())
    expect(pub(r.id).notificadosA).toEqual(['c-tr-03'])
  })

  it('un reporte desde el chat lo cierra para los dos (CU-77 3a)', async () => {
    await como('c-basico')
    const { chatId } = await api.trabajos.abrirChat(CLIENTE_CON_OFICIO)
    await api.trabajos.enviar(chatId, { texto: 'Hola, ¿cuánto cobra?' })
    await como(CLIENTE_CON_OFICIO)
    await api.trabajos.reportar({ tipo: 'chat', id: chatId }, 'ofensas', 'Me insultó')
    const vista = await api.trabajos.chat(chatId)
    expect(vista.abierto).toBe(false)
    expect(vista.motivoCerrado).toBe('Este chat se cerró por un reporte.')
    await como('c-basico')
    expect((await api.trabajos.chat(chatId)).abierto).toBe(false)
    expect((await codigoDe(api.trabajos.enviar(chatId, { texto: '¿Hola?' })))?.codigo).toBe('no_permitido')
    // Quien responde es la otra parte de quien reportó.
    expect(trabajosAdmin.reportesPendientes().find((g) => g.objetivo.id === chatId)?.responsable).toBe('Laura Gómez Rincón')
  })
})

describe('CU-88 Revisar reportes', () => {
  beforeEach(baseLimpia)

  it('descartar vuelve a mostrar y el conteo vuelve a cero', async () => {
    await como('c-basico')
    await api.trabajos.reportar(SOSPECHOSA, 'oferta_falsa')
    expect(pub('pub-seed-5').oculta).toBe(true)
    const grupo = trabajosAdmin.reportesPendientes().find((g) => g.objetivo.id === 'pub-seed-5')!
    expect(grupo).toMatchObject({ oculto: true, responsable: 'Iván Castañeda Ríos' })
    expect(grupo.reportes).toHaveLength(3)
    trabajosAdmin.descartarReportes(SOSPECHOSA)
    expect(pub('pub-seed-5').oculta).toBeFalsy()
    expect(trabajosAdmin.reportesPendientes().some((g) => g.objetivo.id === 'pub-seed-5')).toBe(false)
    // Con el conteo en cero, un nuevo reporte no la oculta.
    await como('c-verificado')
    await api.trabajos.reportar(SOSPECHOSA, 'oferta_falsa')
    expect(pub('pub-seed-5').oculta).toBeFalsy()
  })

  it('descartar el reporte de un chat lo vuelve a abrir', async () => {
    await como('c-basico')
    const { chatId } = await api.trabajos.abrirChat(CLIENTE_CON_OFICIO)
    await api.trabajos.reportar({ tipo: 'chat', id: chatId }, 'otro', 'Me equivoqué')
    trabajosAdmin.descartarReportes({ tipo: 'chat', id: chatId })
    expect((await api.trabajos.chat(chatId)).abierto).toBe(true)
  })

  it('retirar cierra la publicación y avisa a quien la publicó', async () => {
    trabajosAdmin.retirarReportado(SOSPECHOSA)
    expect(pub('pub-seed-5')).toMatchObject({ estado: 'retirada', motivoCierre: 'retirada', oculta: true })
    expect(titulos('c-bot-6')[0]).toBe('Retiramos tu publicación')
    expect(leer().reportesTrabajo.filter((r) => r.objetivo.id === 'pub-seed-5').every((r) => r.estado === 'atendido')).toBe(true)
  })

  it('suspender retira y suspende la cuenta del responsable', async () => {
    trabajosAdmin.suspenderReportado({ tipo: 'perfil', id: 'c-tr-09' })
    const u = leer().usuarios.find((x) => x.id === 'c-tr-09')!
    expect(u.estadoCuenta).toBe('suspendida')
    expect(leer().perfilesTrabajador.find((p) => p.usuarioId === 'c-tr-09')?.oculto).toBe(true)
  })
})

describe('CU-87 Oficios y sinónimos', () => {
  beforeEach(baseLimpia)

  it('un sinónimo nuevo se usa en la búsqueda; no puede estar en dos oficios', async () => {
    await como('c-basico')
    expect((await api.trabajos.buscar({ texto: 'rebocar' })).oficio).toBeNull()
    trabajosAdmin.agregarSinonimo('albanil', 'rebocar')
    expect((await api.trabajos.buscar({ texto: 'rebocar' })).oficio?.id).toBe('albanil')
    expect(() => trabajosAdmin.agregarSinonimo('pintor', 'Rebocar')).toThrow(/ya es de Albañil/)
    trabajosAdmin.quitarSinonimo('albanil', 'rebocar')
    expect((await api.trabajos.buscar({ texto: 'rebocar' })).oficio).toBeNull()
  })

  it('"pintar" lleva a Pintor (sinónimo agregado en la entrega 6)', async () => {
    await como('c-basico')
    expect((await api.trabajos.buscar({ texto: 'pintar' })).oficio?.id).toBe('pintor')
  })

  it('crear un oficio y desactivarlo lo saca del catálogo', async () => {
    const o = trabajosAdmin.crearOficio({ nombre: 'Afinador de pianos', categoria: 'Otros servicios', sinonimos: ['afinar piano'] })
    expect(o.id).toBe('afinador-de-pianos')
    expect(() => trabajosAdmin.crearOficio({ nombre: 'Maestro', categoria: 'Construcción y hogar' })).toThrow(/ya lleva a Albañil/)
    await como('c-basico')
    expect((await api.trabajos.oficios()).flatMap((c) => c.oficios).some((x) => x.id === o.id)).toBe(true)
    trabajosAdmin.editarOficio(o.id, { activo: false })
    expect((await api.trabajos.oficios()).flatMap((c) => c.oficios).some((x) => x.id === o.id)).toBe(false)
    expect((await api.trabajos.buscar({ texto: 'afinar piano' })).oficio).toBeNull()
  })

  it('"exige verificado" oculta a los no verificados y les avisa (RN-50)', async () => {
    // c-tr-08 (guadañador, cliente sin verificar) aparece hoy.
    await como('c-basico')
    const antes = await api.trabajos.buscar({ oficioId: 'guadanador' })
    expect(antes.propios.some((t) => t.usuarioId === 'c-tr-08')).toBe(true)
    trabajosAdmin.editarOficio('guadanador', { exigeVerificado: true })
    const despues = await api.trabajos.buscar({ oficioId: 'guadanador' })
    expect(despues.propios.concat(despues.cercanos).some((t) => t.usuarioId === 'c-tr-08')).toBe(false)
    expect(titulos('c-tr-08')[0]).toMatch(/debes verificarte$/)
  })
})

describe('CU-87 Oficios escritos en "Otro"', () => {
  beforeEach(baseLimpia)

  it('unir "Tejedora" a Modista: el trabajador aparece como modista y recibe el aviso', async () => {
    const [t] = trabajosAdmin.propuestosPendientes()
    expect(t).toMatchObject({ texto: 'Tejedora', usuario: 'Ana Belén Sanabria' })
    trabajosAdmin.unirPropuesto(t!.id, 'modista')
    expect(titulos('c-tr-07')[0]).toBe('Tu oficio quedó como Modista')
    await como('c-basico')
    expect((await api.trabajos.buscar({ texto: 'tejedora' })).oficio?.id).toBe('modista')
    const perfil = await api.trabajos.perfilTrabajador('c-tr-07')
    expect(perfil.oficios.map((o) => o.nombre)).toContain('Modista')
    expect(() => trabajosAdmin.unirPropuesto(t!.id, 'modista')).toThrow(/ya se revisó/)
  })

  it('aprobar crea el oficio y rechazar avisa con el motivo', async () => {
    await como('c-basico')
    await api.trabajos.registrarOficios({ mayorDeEdad: true, oficios: [{ propuesto: 'Afilador de cuchillos', anios: 5 }], municipioBaseId: 'barbosa', municipios: [] })
    const afilador = trabajosAdmin.propuestosPendientes().find((p) => p.texto === 'Afilador de cuchillos')!
    trabajosAdmin.aprobarPropuesto(afilador.id, 'Otros servicios')
    expect(titulos('c-basico')[0]).toBe('Aprobamos tu oficio: Afilador de cuchillos')
    expect((await api.trabajos.miPerfil())!.oficios[0]).toMatchObject({ nombre: 'Afilador de cuchillos', estado: 'visible' })

    const tejedora = trabajosAdmin.propuestosPendientes().find((p) => p.texto === 'Tejedora')!
    expect(() => trabajosAdmin.rechazarPropuesto(tejedora.id, '')).toThrow()
    trabajosAdmin.rechazarPropuesto(tejedora.id, 'Usa Modista')
    expect(titulos('c-tr-07')[0]).toBe('No aprobamos "Tejedora"')
  })
})
