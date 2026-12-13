// V10, La Plaza, Fase 3: servidor simulado de reglas (CU-91), denuncias (CU-103, CU-113), resolver
// denuncias (CU-106), sanciones (CU-111, RN-85), vuelta a Nuevo (RN-70), filtro de palabras y bitácora.
import { beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/api'
import type { NuevaPublicacionPlaza } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { TIEMPO } from '@/domain/config'
import { leer } from '@/mock/db'
import { avanzar } from '@/mock/clock'
import { plazaAdmin, plazaModeracionSim } from '@/mock/server/plaza/admin'
import { PLAZA_ADMIN, PLAZA_MODERADOR, PLAZA_SOSPECHOSA } from '@/mock/seed/plaza'
import { baseLimpia, otroTelefono } from './preparar'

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

const comunidad = (texto = '¿Alguien sabe si mañana hay mercado campesino en el parque?'): NuevaPublicacionPlaza => ({
  seccion: 'comunidad',
  categoria: 'preguntas',
  texto,
  medios: [],
})

const titulos = (usuarioId: string) => (leer().notificaciones?.[usuarioId] ?? []).map((n) => n.titulo)
const pub = (id: string) => leer().plazaPublicaciones.find((p) => p.id === id)!
const feedIds = async () => (await api.plaza.feed({ municipioId: 'barbosa', seccion: 'comunidad' })).items.map((p) => p.id)
const NOTARIA = 'pl-c-notaria' // de Andrés ("Cliente verificado")

describe('CU-91: aceptar las reglas', () => {
  beforeEach(baseLimpia)

  it('una cuenta que nunca publicó debe aceptarlas antes de su primera publicación', async () => {
    await como('c-basico')
    expect((await api.plaza.miPerfil()).aceptoReglasEn).toBeUndefined()
    expect(await codigoDe(api.plaza.publicar(comunidad()))).toBe('reglas_no_aceptadas')
    const perfil = await api.plaza.aceptarReglas()
    expect(perfil.aceptoReglasEn).toBeTypeOf('number')
    expect((await api.plaza.publicar(comunidad())).estado).toBe('pendiente')
  })

  it('aceptar otra vez no cambia la fecha, y comentar no las pide', async () => {
    await como('c-basico')
    await api.plaza.comentar(NOTARIA, 'Abren a las 8.')
    const primera = (await api.plaza.aceptarReglas()).aceptoReglasEn
    avanzar(TIEMPO.HORA)
    expect((await api.plaza.aceptarReglas()).aceptoReglasEn).toBe(primera)
  })
})

describe('CU-103 y CU-113: denunciar', () => {
  beforeEach(baseLimpia)

  it('el seed trae una publicación con 2 denuncias; la tercera persona la oculta y sale del feed', async () => {
    expect(pub(PLAZA_SOSPECHOSA).totalDenuncias).toBe(2)
    await como('c-basico')
    expect(await feedIds()).toContain(PLAZA_SOSPECHOSA)
    expect((await api.plaza.detalle(PLAZA_SOSPECHOSA)).puede.denunciar).toBe(true)
    expect(await api.plaza.denunciar({ tipoObjetivo: 'publicacion', objetivoId: PLAZA_SOSPECHOSA, motivo: 'estafa' })).toEqual({ oculto: true })
    expect(pub(PLAZA_SOSPECHOSA)).toMatchObject({ estado: 'oculta', totalDenuncias: 3 })
    expect(await feedIds()).not.toContain(PLAZA_SOSPECHOSA)
    expect(await codigoDe(api.plaza.detalle(PLAZA_SOSPECHOSA))).toBe('no_encontrado')
    expect(titulos('c-bot-4')).toContain('Ocultamos tu publicación mientras la revisamos')
    expect(leer().plazaAcciones[0]).toMatchObject({ moderadorId: 'sistema', accion: 'ocultar', objetivoId: PLAZA_SOSPECHOSA })
  })

  it('RN-78: una sola vez por persona; nunca lo propio', async () => {
    await como('c-basico')
    await api.plaza.denunciar({ tipoObjetivo: 'publicacion', objetivoId: NOTARIA, motivo: 'spam' })
    expect((await api.plaza.detalle(NOTARIA)).yaDenuncie).toBe(true)
    expect((await api.plaza.detalle(NOTARIA)).puede.denunciar).toBe(false)
    expect(await codigoDe(api.plaza.denunciar({ tipoObjetivo: 'publicacion', objetivoId: NOTARIA, motivo: 'falso' }))).toBe('no_permitido')
    await como('c-verificado')
    expect(await codigoDe(api.plaza.denunciar({ tipoObjetivo: 'publicacion', objetivoId: NOTARIA, motivo: 'spam' }))).toBe('no_permitido')
    expect(await codigoDe(api.plaza.denunciar({ tipoObjetivo: 'publicacion', objetivoId: NOTARIA, motivo: 'feo' as 'spam' }))).toBe('datos_invalidos')
  })

  it('un comentario con 3 denuncias se oculta: su autor lo sigue viendo con el aviso y los demás no', async () => {
    await como('c-basico')
    const c = await api.plaza.comentar(NOTARIA, 'Comentario que van a denunciar')
    const total = pub(NOTARIA).totalComentarios
    for (const id of ['c-verificado', 'c-oficio', 'p-01']) {
      await como(id)
      await api.plaza.denunciar({ tipoObjetivo: 'comentario', objetivoId: c.id, motivo: 'ofensivo' })
    }
    expect(pub(NOTARIA).totalComentarios).toBe(total - 1)
    expect((await api.plaza.comentarios(NOTARIA)).some((h) => h.id === c.id)).toBe(false)
    await como('c-basico')
    const propio = (await api.plaza.comentarios(NOTARIA)).find((h) => h.id === c.id)!
    expect(propio).toMatchObject({ estado: 'oculto', texto: 'Comentario que van a denunciar' })
    expect(propio.motivoEstado).toMatch(/denunciaron/)
    expect(titulos('c-basico')).toContain('Ocultamos tu comentario mientras lo revisamos')
  })
})

describe('CU-106: resolver denuncias', () => {
  beforeEach(baseLimpia)

  async function ocultarSospechosa() {
    await como('c-basico')
    await api.plaza.denunciar({ tipoObjetivo: 'publicacion', objetivoId: PLAZA_SOSPECHOSA, motivo: 'estafa' })
  }

  it('la cola agrupa por elemento y exige ser moderador', async () => {
    await ocultarSospechosa()
    expect(await codigoDe(api.plaza.denunciasAbiertas())).toBe('no_permitido')
    await como(PLAZA_MODERADOR)
    const [g] = await api.plaza.denunciasAbiertas()
    expect(g).toMatchObject({ tipoObjetivo: 'publicacion', objetivoId: PLAZA_SOSPECHOSA, oculto: true, total: 3, autorUsuarioId: 'c-bot-4', motivos: { estafa: 3 } })
  })

  it('restablecer la vuelve a mostrar, descarta las denuncias y reinicia el conteo', async () => {
    await ocultarSospechosa()
    await como(PLAZA_MODERADOR)
    await api.plaza.restablecer('publicacion', PLAZA_SOSPECHOSA)
    expect(pub(PLAZA_SOSPECHOSA)).toMatchObject({ estado: 'publicada', totalDenuncias: 0 })
    expect(leer().plazaDenuncias.filter((d) => d.objetivoId === PLAZA_SOSPECHOSA).every((d) => d.estado === 'descartada')).toBe(true)
    expect(await api.plaza.denunciasAbiertas()).toHaveLength(0)
    expect(titulos('c-bot-4')).toContain('Tu publicación volvió a La Plaza')
    // Quien ya la denunció no repite (RN-78); hacen falta 3 personas nuevas para ocultarla otra vez.
    await como('c-basico')
    expect((await api.plaza.detalle(PLAZA_SOSPECHOSA)).puede.denunciar).toBe(false)
  })

  it('RN-70: retirar la elimina con motivo, acepta las denuncias y devuelve al autor a Nuevo', async () => {
    const antes = leer().plazaPerfiles.find((p) => p.autor.id === 'c-bot-4')!
    expect(antes.nivel).toBe('confiable')
    await ocultarSospechosa()
    await como(PLAZA_MODERADOR)
    expect(await codigoDe(api.plaza.retirar('publicacion', PLAZA_SOSPECHOSA, '  '))).toBe('datos_invalidos')
    await api.plaza.retirar('publicacion', PLAZA_SOSPECHOSA, 'Estafa: pide dinero por adelantado')
    expect(pub(PLAZA_SOSPECHOSA)).toMatchObject({ estado: 'eliminada', motivoEstado: 'Estafa: pide dinero por adelantado' })
    expect(leer().plazaDenuncias.filter((d) => d.objetivoId === PLAZA_SOSPECHOSA).every((d) => d.estado === 'aceptada')).toBe(true)
    expect(leer().plazaPerfiles.find((p) => p.autor.id === 'c-bot-4')).toMatchObject({ nivel: 'nuevo', publicacionesAprobadas: 0 })
    expect(titulos('c-bot-4')).toEqual(expect.arrayContaining(['Retiramos tu publicación de La Plaza', 'Tus publicaciones volverán a revisión']))
    expect(leer().plazaAcciones[0]).toMatchObject({ moderadorId: PLAZA_MODERADOR, accion: 'retirar' })
  })

  it('un moderador también oculta con motivo algo sin denuncias, y retira un comentario', async () => {
    await como(PLAZA_MODERADOR)
    await api.plaza.ocultar('publicacion', NOTARIA, 'Revisando si es cierto')
    expect(pub(NOTARIA).estado).toBe('oculta')
    await api.plaza.restablecer('publicacion', NOTARIA)
    await api.plaza.retirar('comentario', 'plc-notaria-1', 'Información falsa')
    expect(leer().plazaComentarios.find((c) => c.id === 'plc-notaria-1')).toMatchObject({ estado: 'eliminado', motivoEstado: 'Información falsa' })
    expect(await codigoDe(api.plaza.restablecer('comentario', 'plc-notaria-1'))).toBe('transicion_invalida')
  })
})

describe('CU-111 y RN-85: sanciones', () => {
  beforeEach(baseLimpia)

  it('el sancionado lee y da Me gusta, pero no publica, comenta ni denuncia; su cuenta sigue activa', async () => {
    plazaModeracionSim.sancionar('c-basico', 'siete_dias', 'Insultos en comentarios', PLAZA_MODERADOR)
    await como('c-basico')
    await api.plaza.aceptarReglas()
    const perfil = await api.plaza.miPerfil()
    expect(perfil.sancion).toMatchObject({ tipo: 'siete_dias', motivo: 'Insultos en comentarios' })
    expect(await feedIds()).toContain(NOTARIA)
    const d = await api.plaza.detalle(NOTARIA)
    expect(d.puede).toMatchObject({ comentar: false, denunciar: false })
    expect((await api.plaza.alternarMeGusta(NOTARIA)).meGusta).toBe(true)
    expect(await codigoDe(api.plaza.publicar(comunidad()))).toBe('sancionado')
    expect(await codigoDe(api.plaza.comentar(NOTARIA, 'Hola'))).toBe('sancionado')
    expect(await codigoDe(api.plaza.denunciar({ tipoObjetivo: 'publicacion', objetivoId: NOTARIA, motivo: 'spam' }))).toBe('sancionado')
    expect(leer().usuarios.find((u) => u.id === 'c-basico')!.estadoCuenta).toBe('activa')
    expect(titulos('c-basico')[0]).toMatch(/^No puedes publicar ni comentar en La Plaza hasta el/)
  })

  it('al cumplirse el tiempo del reloj vuelve a comentar; también se puede levantar antes', async () => {
    plazaModeracionSim.sancionar('c-basico', 'un_dia', 'Spam', PLAZA_MODERADOR)
    await como('c-basico')
    expect(await codigoDe(api.plaza.comentar(NOTARIA, 'Hola'))).toBe('sancionado')
    avanzar(TIEMPO.DIA + TIEMPO.MIN)
    expect(await codigoDe(api.plaza.comentar(NOTARIA, 'Ya puedo comentar'))).toBeNull()

    plazaModeracionSim.sancionar('c-basico', 'siete_dias', 'Otra vez', PLAZA_MODERADOR)
    const s = (await api.plaza.miPerfil()).sancion!
    plazaModeracionSim.levantar(s.id, PLAZA_MODERADOR)
    expect((await api.plaza.miPerfil()).sancion).toBeUndefined()
    expect(titulos('c-basico')).toContain('Ya puedes volver a publicar en La Plaza')
  })

  it('la permanente solo la pone y la levanta el administrador; a un administrador no se le sanciona', async () => {
    await como(PLAZA_MODERADOR)
    expect(await codigoDe(api.plaza.sancionar('c-basico', 'permanente', 'Estafas'))).toBe('no_permitido')
    expect(await codigoDe(api.plaza.sancionar(PLAZA_ADMIN, 'un_dia', 'x'))).toBe('no_permitido')
    expect(await codigoDe(api.plaza.sancionar('c-basico', 'un_dia', '  '))).toBe('datos_invalidos')
    await como(PLAZA_ADMIN)
    const s = await api.plaza.sancionar('c-basico', 'permanente', 'Estafas repetidas')
    expect(s.hasta).toBeNull()
    await como(PLAZA_MODERADOR)
    expect(await codigoDe(api.plaza.levantarSancion(s.id))).toBe('no_permitido')
    await como('c-verificado')
    expect(await codigoDe(api.plaza.sancionar('c-basico', 'un_dia', 'x'))).toBe('no_permitido')
  })

  it('RN-69: con una sanción vigente no pasa a confiable aunque llegue a 3 aprobadas', async () => {
    await como('c-basico')
    await api.plaza.aceptarReglas()
    const ids: string[] = []
    for (let i = 0; i < 3; i++) ids.push((await api.plaza.publicar(comunidad(`Pregunta número ${i + 1} para los vecinos del pueblo`))).id)
    plazaModeracionSim.sancionar('c-basico', 'siete_dias', 'Spam', PLAZA_MODERADOR)
    for (const id of ids) plazaAdmin.aprobar(id, PLAZA_MODERADOR)
    expect(leer().plazaPerfiles.find((p) => p.autor.id === 'c-basico')).toMatchObject({ publicacionesAprobadas: 3, nivel: 'nuevo' })
  })
})

describe('Filtro de palabras y bitácora', () => {
  beforeEach(baseLimpia)

  it('bloquea publicaciones y comentarios con palabras de la lista, sin tildes ni letras repetidas', async () => {
    await como('c-verificado')
    expect(await codigoDe(api.plaza.publicar(comunidad('El que se robó mi bicicleta es un IMBÉCIIIL de primera')))).toBe('texto_no_permitido')
    expect(await codigoDe(api.plaza.comentar('pl-c-perro', 'Qué gonorreaaa'))).toBe('texto_no_permitido')
    expect(await codigoDe(api.plaza.editar(NOTARIA, { texto: 'Mañana vote por el candidato del barrio, es el mejor' }))).toBe('texto_no_permitido')
    // Palabras normales no saltan.
    expect(await codigoDe(api.plaza.publicar({ seccion: 'mercado', categoria: 'tecnologia', titulo: 'Computador HP', texto: 'Vendo computador portátil en buen estado', precio: 900_000, medios: [{ tipo: 'imagen', ref: 'a', refMiniatura: 'a', ancho: 1, alto: 1 }] }))).toBeNull()
  })

  it('solo el administrador cambia la lista; queda limpia y en la bitácora', async () => {
    await como(PLAZA_MODERADOR)
    expect(await codigoDe(api.plaza.palabrasProhibidas())).toBe('no_permitido')
    await como(PLAZA_ADMIN)
    const lista = await api.plaza.guardarPalabrasProhibidas(['Bobo', 'bobooo', '', 'tonto'])
    expect(lista).toEqual(['bobo', 'tonto'])
    expect(await api.plaza.palabrasProhibidas()).toEqual(['bobo', 'tonto'])
    const bitacora = await api.plaza.bitacora()
    expect(bitacora[0]).toMatchObject({ moderadorId: PLAZA_ADMIN, accion: 'palabras' })
    await como('c-verificado')
    expect(await codigoDe(api.plaza.comentar(NOTARIA, 'No sea bobo'))).toBe('texto_no_permitido')
    expect(await codigoDe(api.plaza.comentar(NOTARIA, 'Gracias, imbécil'))).toBeNull()
  })

  it('el escenario del simulador: los vecinos denuncian hasta que se oculta sola', () => {
    const n = plazaModeracionSim.vecinosDenuncian(NOTARIA)
    expect(n).toBe(3)
    expect(pub(NOTARIA).estado).toBe('oculta')
  })
})
