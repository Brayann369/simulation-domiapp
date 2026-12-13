// V10, La Plaza, Fase 2: servidor simulado de comentarios (CU-98), Me gusta (CU-99), compartir (CU-100),
// página pública y avisos (CU-114). Cada "teléfono" entra con su cuenta demo.
import { beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/api'
import { ApiError } from '@/api/errores'
import { CONFIG } from '@/domain/config'
import { leer } from '@/mock/db'
import { plazaAdmin } from '@/mock/server/plaza/admin'
import { PLAZA_PENDIENTE_SEED, SEMILLA_PLAZA } from '@/mock/seed/plaza'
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

const titulos = (usuarioId: string) => (leer().notificaciones?.[usuarioId] ?? []).map((n) => n.titulo)
const pub = (id: string) => leer().plazaPublicaciones.find((p) => p.id === id)!

// pl-c-notaria es de Andrés ("Cliente verificado"); Laura es "Cliente básico".
const NOTARIA = 'pl-c-notaria'

describe('La Plaza, Fase 2: datos sembrados', () => {
  beforeEach(baseLimpia)

  it('trae comentarios con respuestas y el contador coincide con los visibles', async () => {
    const db = leer()
    expect(db.semillaPlaza).toBe(SEMILLA_PLAZA)
    expect(db.plazaComentarios.length).toBeGreaterThanOrEqual(20)
    for (const p of db.plazaPublicaciones)
      expect(p.totalComentarios, p.id).toBe(db.plazaComentarios.filter((c) => c.publicacionId === p.id && c.estado === 'visible').length)
    // Un solo nivel: toda respuesta cuelga de un comentario sin padre.
    for (const c of db.plazaComentarios.filter((x) => x.padreId))
      expect(db.plazaComentarios.find((x) => x.id === c.padreId)!.padreId).toBeUndefined()
  })

  it('el perro perdido trae el hilo de Andrés con la respuesta de la autora, marcada como "Autor"', async () => {
    await como('c-verificado')
    const hilos = await api.plaza.comentarios('pl-c-perro')
    const primero = hilos[0]!
    expect(primero.autor?.nombre).toBe('Andrés Pardo Suárez')
    expect(primero.propio).toBe(true)
    expect(primero.respuestas).toHaveLength(1)
    expect(primero.respuestas[0]!.delAutor).toBe(true)
    // Y Andrés ya le había dado Me gusta.
    expect((await api.plaza.detalle('pl-c-perro')).meGusta).toBe(true)
  })

  it(`una base con la semilla 1 recibe los comentarios sin perder lo suyo`, () => {
    const actual = leer()
    const vieja = JSON.parse(JSON.stringify(actual)) as Record<string, unknown>
    vieja.semillaPlaza = 1
    delete vieja.plazaComentarios
    delete vieja.plazaMeGusta
    const pubs = vieja.plazaPublicaciones as { id: string; totalComentarios: number; texto: string }[]
    pubs.find((p) => p.id === 'pl-c-perro')!.totalComentarios = 4 // el número sembrado de la Fase 1
    pubs.find((p) => p.id === NOTARIA)!.texto = 'Texto que la persona editó'
    localStorage.setItem('domiapp:db', JSON.stringify(vieja))
    window.dispatchEvent(new StorageEvent('storage', { key: 'domiapp:db' }))
    const migrada = leer()
    expect(migrada.semillaPlaza).toBe(SEMILLA_PLAZA)
    expect(migrada.plazaComentarios).toHaveLength(actual.plazaComentarios.length)
    expect(migrada.plazaMeGusta).toHaveLength(actual.plazaMeGusta.length)
    expect(migrada.plazaPublicaciones.find((p) => p.id === 'pl-c-perro')!.totalComentarios).toBe(3)
    expect(migrada.plazaPublicaciones.find((p) => p.id === NOTARIA)!.texto).toBe('Texto que la persona editó')
  })
})

describe('CU-98: comentar y responder', () => {
  beforeEach(baseLimpia)

  it('un comentario suma al contador, sale en el hilo y avisa al autor de la publicación', async () => {
    const antes = pub(NOTARIA).totalComentarios
    await como('c-basico')
    const c = await api.plaza.comentar(NOTARIA, '  Abren de 8 a 12, yo fui el sábado pasado.  ')
    expect(c.texto).toBe('Abren de 8 a 12, yo fui el sábado pasado.')
    expect(c.propio).toBe(true)
    expect(pub(NOTARIA).totalComentarios).toBe(antes + 1)
    expect((await api.plaza.detalle(NOTARIA)).totalComentarios).toBe(antes + 1)
    expect(titulos('c-verificado')).toContain('Laura Gómez Rincón comentó tu publicación')
    expect(titulos('c-basico')).toHaveLength(0)
  })

  it('responder avisa a quien comentó; responder a una respuesta queda en el mismo hilo', async () => {
    await como('c-basico')
    const raiz = await api.plaza.comentar(NOTARIA, '¿Atienden también en la tarde?')
    await como('c-verificado')
    const r1 = await api.plaza.comentar(NOTARIA, 'Creo que no, solo en la mañana.', raiz.id)
    expect(r1.padreId).toBe(raiz.id)
    expect(r1.delAutor).toBe(true)
    expect(titulos('c-basico')).toContain('Andrés Pardo Suárez respondió tu comentario')

    await como('c-basico')
    const r2 = await api.plaza.comentar(NOTARIA, 'Gracias, voy temprano.', r1.id)
    expect(r2.padreId).toBe(raiz.id)
    // Andrés escribió la respuesta y es el autor de la publicación: un solo aviso.
    const deLaura = titulos('c-verificado').filter((t) => t.startsWith('Laura'))
    expect(deLaura).toEqual(['Laura Gómez Rincón respondió tu comentario', 'Laura Gómez Rincón comentó tu publicación'])

    const hilo = (await api.plaza.comentarios(NOTARIA)).find((h) => h.id === raiz.id)!
    expect(hilo.respuestas.map((r) => r.id)).toEqual([r1.id, r2.id])
    expect(hilo.respuestas.every((r) => r.respuestas.length === 0)).toBe(true)
  })

  it(`RN-79: rechaza el comentario vacío o de más de ${CONFIG.plaza.maxCaracteresComentario} caracteres`, async () => {
    await como('c-basico')
    expect(await codigoDe(api.plaza.comentar(NOTARIA, '   '))).toBe('datos_invalidos')
    expect(await codigoDe(api.plaza.comentar(NOTARIA, 'a'.repeat(CONFIG.plaza.maxCaracteresComentario + 1)))).toBe('datos_invalidos')
    expect(await codigoDe(api.plaza.comentar(NOTARIA, 'a'.repeat(CONFIG.plaza.maxCaracteresComentario)))).toBeNull()
  })

  it('no se comenta lo que no está publicado ni se responde a un comentario de otra publicación', async () => {
    await como('c-basico')
    expect(await codigoDe(api.plaza.comentar(PLAZA_PENDIENTE_SEED, 'Hola'))).toBe('no_encontrado')
    expect(await codigoDe(api.plaza.comentarios(PLAZA_PENDIENTE_SEED))).toBe('no_encontrado')
    expect(await codigoDe(api.plaza.comentar(NOTARIA, 'Hola', 'plc-perro-1'))).toBe('no_encontrado')
    // Su autora sí la ve, pero tampoco puede comentarla mientras está en revisión.
    await como('c-pendiente')
    expect((await api.plaza.detalle(PLAZA_PENDIENTE_SEED)).puede.comentar).toBe(false)
    expect(await codigoDe(api.plaza.comentar(PLAZA_PENDIENTE_SEED, 'Hola'))).toBe('no_permitido')
  })

  it('RN-87: solo el autor elimina su comentario; se conserva y deja su lugar si tiene respuestas', async () => {
    await como('c-basico')
    const raiz = await api.plaza.comentar(NOTARIA, 'Comentario que voy a borrar')
    await como('c-verificado')
    await api.plaza.comentar(NOTARIA, 'Respuesta que se queda', raiz.id)
    expect(await codigoDe(api.plaza.eliminarComentario(raiz.id))).toBe('no_permitido')
    const total = pub(NOTARIA).totalComentarios

    await como('c-basico')
    await api.plaza.eliminarComentario(raiz.id)
    expect(pub(NOTARIA).totalComentarios).toBe(total - 1)
    const guardado = leer().plazaComentarios.find((c) => c.id === raiz.id)!
    expect(guardado).toMatchObject({ estado: 'eliminado', texto: 'Comentario que voy a borrar' })
    const hilo = (await api.plaza.comentarios(NOTARIA)).find((h) => h.id === raiz.id)!
    expect(hilo).toMatchObject({ estado: 'eliminado', texto: '' })
    expect(hilo.autor).toBeUndefined()
    expect(hilo.respuestas).toHaveLength(1)
    expect(await codigoDe(api.plaza.eliminarComentario(raiz.id))).toBe('no_encontrado')
    expect(await codigoDe(api.plaza.comentar(NOTARIA, 'Responder al borrado', raiz.id))).toBe('no_encontrado')
  })

  it('el simulador: un vecino comenta y al autor le llega el aviso', async () => {
    const nombre = plazaAdmin.vecinoComenta(NOTARIA)
    expect(titulos('c-verificado')).toContain(`${nombre} comentó tu publicación`)
  })
})

describe('CU-99: Me gusta', () => {
  beforeEach(baseLimpia)

  it('RN-78: uno por persona, se quita con otro toque y no avisa a nadie', async () => {
    const antes = pub(NOTARIA).totalMeGusta
    const avisos = titulos('c-verificado').length
    await como('c-basico')
    expect(await api.plaza.alternarMeGusta(NOTARIA)).toEqual({ meGusta: true, total: antes + 1 })
    expect((await api.plaza.detalle(NOTARIA)).meGusta).toBe(true)
    expect((await api.plaza.feed({ municipioId: 'barbosa', seccion: 'comunidad' })).items.find((p) => p.id === NOTARIA)!.meGusta).toBe(true)
    expect(await api.plaza.alternarMeGusta(NOTARIA)).toEqual({ meGusta: false, total: antes })
    expect(leer().plazaMeGusta.filter((m) => m.publicacionId === NOTARIA && m.usuarioId === 'c-basico')).toHaveLength(0)
    expect(titulos('c-verificado')).toHaveLength(avisos)
  })

  it('lo de otra persona no cuenta como suyo, y no se da Me gusta a lo que no está publicado', async () => {
    await como('c-basico')
    expect((await api.plaza.detalle('pl-c-perro')).meGusta).toBe(false)
    expect(await codigoDe(api.plaza.alternarMeGusta(PLAZA_PENDIENTE_SEED))).toBe('no_encontrado')
  })
})

describe('CU-100: compartir y página pública', () => {
  beforeEach(baseLimpia)

  it('el enlace lleva a /pl/:id y se cuenta', async () => {
    await como('c-basico')
    const url = await api.plaza.enlaceCompartir(NOTARIA)
    expect(url.endsWith(`/pl/${NOTARIA}`)).toBe(true)
    expect(pub(NOTARIA).totalCompartidos).toBe(1)
  })

  it('la página pública se ve sin sesión y no trae nada de quien mira', async () => {
    otroTelefono()
    const v = await api.plaza.vistaPublica(NOTARIA)
    expect(v).toMatchObject({ id: NOTARIA, autor: { nombre: 'Andrés Pardo Suárez' }, municipio: { nombre: 'Barbosa' } })
    expect(v).not.toHaveProperty('propia')
    expect(v).not.toHaveProperty('motivoEstado')
  })

  it('no muestra lo que no está publicado: pendiente, eliminado o inexistente', async () => {
    otroTelefono()
    expect(await api.plaza.vistaPublica(PLAZA_PENDIENTE_SEED)).toBeNull()
    expect(await api.plaza.vistaPublica('no-existe')).toBeNull()
    await como('c-verificado')
    await api.plaza.eliminar(NOTARIA)
    otroTelefono()
    expect(await api.plaza.vistaPublica(NOTARIA)).toBeNull()
  })

  it('el autor no comparte lo que está en revisión', async () => {
    await como('c-pendiente')
    const d = await api.plaza.detalle(PLAZA_PENDIENTE_SEED)
    expect(d.puede.compartir).toBe(false)
    expect(await codigoDe(api.plaza.enlaceCompartir(PLAZA_PENDIENTE_SEED))).toBe('no_permitido')
  })
})
