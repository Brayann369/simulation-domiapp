// V10, La Plaza, Fase 1: servidor simulado de publicaciones y feed (CU-89 a CU-95, CU-105; RN-67 a
// RN-71, RN-87). Cada "teléfono" entra con su cuenta demo.
import { beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/api'
import type { NuevaPublicacionPlaza } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG, TIEMPO } from '@/domain/config'
import { DB_VERSION, leer } from '@/mock/db'
import { avanzar } from '@/mock/clock'
import { plazaAdmin } from '@/mock/server/plaza/admin'
import { PLAZA_ADMIN, PLAZA_ALCALDIA, PLAZA_MODERADOR, PLAZA_PENDIENTE_SEED } from '@/mock/seed/plaza'
import { baseLimpia, otroTelefono } from './preparar'

async function como(id: string) {
  otroTelefono()
  await api.auth.entrarComoDemo(id)
  // CU-91 (Fase 3): aquí se prueba publicar; aceptar las reglas se prueba en plaza-moderacion.test.ts.
  await api.plaza.aceptarReglas()
}

async function codigoDe(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    return e instanceof ApiError ? e.codigo : String(e)
  }
  return null
}

const comunidad = (o: Partial<NuevaPublicacionPlaza> = {}): NuevaPublicacionPlaza => ({
  seccion: 'comunidad',
  categoria: 'preguntas',
  texto: '¿Alguien tiene el número del acueducto? Necesito reportar un daño.',
  medios: [],
  ...o,
})

const foto = { tipo: 'imagen' as const, ref: 'arch-prueba', refMiniatura: 'arch-prueba-min', ancho: 1280, alto: 960 }

const feedIds = async (seccion: 'noticia' | 'comunidad' | 'mercado' = 'comunidad', municipioId = 'barbosa', categoria?: string) =>
  (await api.plaza.feed({ municipioId, seccion, categoria })).items.map((p) => p.id)

const titulos = (usuarioId: string) => (leer().notificaciones?.[usuarioId] ?? []).map((n) => n.titulo)

describe('La Plaza: datos sembrados', () => {
  beforeEach(baseLimpia)

  it('trae cuentas verificadas, moderación y publicaciones en las tres pestañas', async () => {
    const db = leer()
    expect(db.version).toBe(DB_VERSION)
    expect(db.semillaPlaza).toBeGreaterThan(0)
    expect(db.plazaPublicaciones.length).toBeGreaterThanOrEqual(13)
    for (const s of ['noticia', 'comunidad', 'mercado']) expect(db.plazaPublicaciones.some((p) => p.seccion === s)).toBe(true)
    expect(plazaAdmin.moderadores().map((m) => m.id)).toEqual([PLAZA_ADMIN, PLAZA_MODERADOR])
    expect(plazaAdmin.pendientes().map((p) => p.id)).toEqual([PLAZA_PENDIENTE_SEED])
    const cuentas = (await api.auth.cuentasDemo()).map((c) => c.usuarioId)
    expect(cuentas).toEqual(expect.arrayContaining([PLAZA_MODERADOR, PLAZA_ADMIN, PLAZA_ALCALDIA]))
  })

  it('el feed de Noticias abre con la farmacia de turno fijada y el autor verificado', async () => {
    await como('c-basico')
    const { items } = await api.plaza.feed({ municipioId: 'barbosa', seccion: 'noticia' })
    expect(items[0]!.id).toBe('pl-n-farmacia')
    expect(items[0]!.fijada).toBe(true)
    expect(items[0]!.autor).toMatchObject({ verificacion: 'entidad', nombreVerificado: 'Alcaldía de Barbosa' })
    // Las demás, de la más nueva a la más antigua.
    const resto = items.slice(1).map((p) => p.publicadaEn!)
    expect([...resto].sort((a, b) => b - a)).toEqual(resto)
  })

  it('al vencer la fijada, baja a su lugar por fecha', async () => {
    await como('c-basico')
    avanzar(TIEMPO.DIA)
    const ids = await feedIds('noticia')
    expect(ids[0]).toBe('pl-n-agua')
    expect(ids).toContain('pl-n-farmacia')
  })

  it('cada municipio tiene su muro y se filtra por categoría', async () => {
    await como('c-basico')
    expect(await feedIds('comunidad', 'velez')).toEqual(['pl-c-velez'])
    expect(await feedIds('comunidad')).not.toContain('pl-c-velez')
    expect(await feedIds('comunidad', 'barbosa', 'perdidos')).toEqual(['pl-c-perro'])
    expect(await codigoDe(api.plaza.feed({ municipioId: 'atlantida', seccion: 'comunidad' }))).toBe('datos_invalidos')
  })
})

describe('CU-92 y RN-69: publicar siendo nuevo o confiable', () => {
  beforeEach(baseLimpia)

  it('una cuenta nueva queda pendiente y no sale en el feed; al aprobarla, sale', async () => {
    await como('c-basico')
    const perfil = await api.plaza.miPerfil()
    expect(perfil).toMatchObject({ nivel: 'nuevo', sinRevision: false, secciones: ['comunidad', 'mercado'] })
    const p = await api.plaza.publicar(comunidad())
    expect(p.estado).toBe('pendiente')
    expect(p.puede).toMatchObject({ editar: true, eliminar: true })

    await como('c-verificado')
    expect(await feedIds()).not.toContain(p.id)
    // Lo que no está publicado no lo abre otro usuario.
    expect(await codigoDe(api.plaza.detalle(p.id))).toBe('no_encontrado')

    plazaAdmin.aprobar(p.id, PLAZA_MODERADOR)
    expect((await feedIds())[0]).toBe(p.id)
    expect(titulos('c-basico')).toContain('Tu publicación ya está en La Plaza')
    expect(leer().plazaAcciones[0]).toMatchObject({ moderadorId: PLAZA_MODERADOR, accion: 'aprobar', objetivoId: p.id })
  })

  it('una cuenta confiable publica directo', async () => {
    await como('c-verificado')
    expect((await api.plaza.miPerfil()).sinRevision).toBe(true)
    const p = await api.plaza.publicar(comunidad())
    expect(p.estado).toBe('publicada')
    await como('c-basico')
    expect((await feedIds())[0]).toBe(p.id)
  })

  it('con 3 aprobadas pasa a confiable y desde ahí publica sin revisión', async () => {
    await como('c-basico')
    for (let i = 0; i < CONFIG.plaza.aprobadasParaConfiable; i++) {
      const p = await api.plaza.publicar(comunidad({ texto: `Pregunta número ${i + 1} para los vecinos` }))
      expect(p.estado).toBe('pendiente')
      plazaAdmin.aprobar(p.id, PLAZA_ADMIN)
    }
    expect((await api.plaza.miPerfil()).nivel).toBe('confiable')
    expect(titulos('c-basico')).toContain('Ahora publicas sin esperar revisión')
    expect((await api.plaza.publicar(comunidad())).estado).toBe('publicada')
  })

  it('rechazar pide motivo, avisa al autor y el autor ve el motivo', async () => {
    await como('c-basico')
    const p = await api.plaza.publicar(comunidad())
    expect(() => plazaAdmin.rechazar(p.id, ' ', PLAZA_MODERADOR)).toThrow(ApiError)
    plazaAdmin.rechazar(p.id, 'Ya hay una publicación igual', PLAZA_MODERADOR)
    const mias = await api.plaza.misPublicaciones()
    expect(mias[0]).toMatchObject({ id: p.id, estado: 'rechazada', motivoEstado: 'Ya hay una publicación igual' })
    expect(titulos('c-basico')).toContain('No publicamos tu publicación')
    // Rechazada no se vuelve a aprobar.
    expect(() => plazaAdmin.aprobar(p.id, PLAZA_MODERADOR)).toThrow(/No se puede aprobar/)
  })

  it('aprobar y rechazar desde la app exigen ser moderador', async () => {
    await como('c-basico')
    expect(await codigoDe(api.plaza.pendientes())).toBe('no_permitido')
    expect(await codigoDe(api.plaza.aprobar(PLAZA_PENDIENTE_SEED))).toBe('no_permitido')
    expect(() => plazaAdmin.aprobar(PLAZA_PENDIENTE_SEED, 'c-basico')).toThrow(/moderadores/)
    await como(PLAZA_MODERADOR)
    expect((await api.plaza.pendientes()).map((p) => p.id)).toEqual([PLAZA_PENDIENTE_SEED])
    // El moderador sí ve el detalle de una pendiente.
    expect((await api.plaza.detalle(PLAZA_PENDIENTE_SEED)).estado).toBe('pendiente')
    await api.plaza.aprobar(PLAZA_PENDIENTE_SEED)
    expect(await api.plaza.pendientes()).toEqual([])
  })
})

describe('CU-93 y CU-94: Mercado y Noticias', () => {
  beforeEach(baseLimpia)

  it('Mercado: exige título, precio o a convenir y foto; vence a los 30 días', async () => {
    await como('c-verificado')
    const base: NuevaPublicacionPlaza = { seccion: 'mercado', categoria: 'campo', titulo: 'Naranjas', texto: 'Bulto de naranja tangelo de la finca.', precio: 40_000, medios: [foto] }
    expect(await codigoDe(api.plaza.publicar({ ...base, titulo: '' }))).toBe('datos_invalidos')
    expect(await codigoDe(api.plaza.publicar({ ...base, precio: undefined }))).toBe('datos_invalidos')
    expect(await codigoDe(api.plaza.publicar({ ...base, medios: [] }))).toBe('datos_invalidos')
    const p = await api.plaza.publicar({ ...base, precio: null })
    expect(p).toMatchObject({ estado: 'publicada', precio: null, titulo: 'Naranjas' })
    expect(p.medios).toEqual([{ ...foto, id: expect.any(String), orden: 1 }])
    expect(p.venceEn! - p.publicadaEn!).toBe(CONFIG.plaza.diasVigenciaMercado * TIEMPO.DIA)
  })

  it('fuera del Mercado se ignoran título y precio, y no se aceptan más de 5 fotos', async () => {
    await como('c-verificado')
    const p = await api.plaza.publicar(comunidad({ titulo: 'No va', precio: 5000 }))
    expect(p.titulo).toBeUndefined()
    expect(p.precio).toBeUndefined()
    expect(await codigoDe(api.plaza.publicar(comunidad({ medios: Array(6).fill(foto) })))).toBe('datos_invalidos')
  })

  it('RN-68: un vecino no publica en Noticias; la Alcaldía sí', async () => {
    await como('c-verificado')
    expect(await codigoDe(api.plaza.publicar({ seccion: 'noticia', categoria: 'general', texto: 'Esto parece una noticia del pueblo', medios: [] }))).toBe('no_permitido')
    await como(PLAZA_ALCALDIA)
    const p = await api.plaza.publicar({ seccion: 'noticia', categoria: 'comunicados', texto: 'Mañana no hay atención al público en la alcaldía.', medios: [] })
    expect(p.estado).toBe('publicada')
    expect(p.municipio.id).toBe('barbosa')
  })

  it('solo el administrador publica en otro municipio', async () => {
    await como('c-verificado')
    expect((await api.plaza.publicar(comunidad({ municipioId: 'velez' }))).municipio.id).toBe('barbosa')
    await como(PLAZA_ADMIN)
    expect((await api.plaza.publicar(comunidad({ municipioId: 'velez' }))).municipio.id).toBe('velez')
  })
})

describe('CU-95: editar y eliminar', () => {
  beforeEach(baseLimpia)

  it('RN-71: si un nuevo edita una publicada, vuelve a revisión', async () => {
    await como('c-basico')
    const p = await api.plaza.publicar(comunidad())
    plazaAdmin.aprobar(p.id, PLAZA_MODERADOR)
    const editada = await api.plaza.editar(p.id, { texto: 'Ya lo encontré, ¿alguien sabe el horario?' })
    expect(editada).toMatchObject({ estado: 'pendiente', texto: 'Ya lo encontré, ¿alguien sabe el horario?' })
    expect(editada.editadaEn).toBeDefined()
    await como('c-verificado')
    expect(await feedIds()).not.toContain(p.id)
  })

  it('un confiable edita y sigue publicada; nadie más puede editarla', async () => {
    await como('c-verificado')
    const p = await api.plaza.publicar(comunidad())
    expect((await api.plaza.editar(p.id, { categoria: 'ayudas' })).estado).toBe('publicada')
    await como('c-basico')
    expect(await codigoDe(api.plaza.editar(p.id, { texto: 'Me la quiero apropiar, gracias' }))).toBe('no_permitido')
    expect(await codigoDe(api.plaza.eliminar(p.id))).toBe('no_permitido')
    const vista = (await api.plaza.feed({ municipioId: 'barbosa', seccion: 'comunidad' })).items.find((x) => x.id === p.id)!
    expect(vista.puede).toMatchObject({ editar: false, eliminar: false })
  })

  it('RN-87: eliminar cambia el estado, conserva el contenido y la saca del feed', async () => {
    await como('c-verificado')
    const p = await api.plaza.publicar(comunidad())
    await api.plaza.eliminar(p.id)
    const guardada = leer().plazaPublicaciones.find((x) => x.id === p.id)!
    expect(guardada.estado).toBe('eliminada')
    expect(guardada.texto).toBe(comunidad().texto)
    expect(await feedIds()).not.toContain(p.id)
    expect((await api.plaza.misPublicaciones())[0]).toMatchObject({ id: p.id, estado: 'eliminada', puede: { editar: false, eliminar: false } })
    expect(await codigoDe(api.plaza.eliminar(p.id))).toBe('transicion_invalida')
  })

  it('mis publicaciones: todas las propias en cualquier estado, la más reciente primero', async () => {
    await como('c-basico')
    const a = await api.plaza.publicar(comunidad({ texto: 'Primera publicación de prueba' }))
    avanzar(TIEMPO.MIN)
    const b = await api.plaza.publicar(comunidad({ texto: 'Segunda publicación de prueba' }))
    plazaAdmin.rechazar(a.id, 'Repetida', PLAZA_MODERADOR)
    expect((await api.plaza.misPublicaciones()).map((p) => [p.id, p.estado])).toEqual([
      [b.id, 'pendiente'],
      [a.id, 'rechazada'],
    ])
  })
})
