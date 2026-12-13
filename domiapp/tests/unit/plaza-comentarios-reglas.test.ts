// V10, La Plaza, Fase 2: reglas puras de comentarios (RN-79: largo y un solo nivel), Me gusta (RN-78)
// y a quién se avisa (CU-114).
import { describe, expect, it } from 'vitest'
import { CONFIG } from '@/domain/config'
import {
  admiteInteraccion,
  alternarMeGusta,
  destinatarios,
  errorComentario,
  hilos,
  recortar,
  resolverPadre,
  totalVisibles,
} from '@/domain/rules/plaza/comentarios'
import type { AutorPlaza, ComentarioPlaza, EstadoPublicacionPlaza } from '@/domain/types'

const yo: AutorPlaza = { tipo: 'usuario', id: 'u1' }
const otro: AutorPlaza = { tipo: 'usuario', id: 'u2' }
const tercero: AutorPlaza = { tipo: 'usuario', id: 'u3' }
const negocio: AutorPlaza = { tipo: 'negocio', id: 'n-05' }

function comentario(o: Partial<ComentarioPlaza> & { id: string }): ComentarioPlaza {
  return { publicacionId: 'p1', autor: otro, texto: 'Hola', estado: 'visible', totalDenuncias: 0, creadoEn: 1_000, ...o }
}

describe('RN-79: largo del comentario', () => {
  const max = CONFIG.plaza.maxCaracteresComentario

  it('pide texto y no cuenta los espacios de los bordes', () => {
    expect(errorComentario('')).toMatch(/Escribe/)
    expect(errorComentario('   \n ')).toMatch(/Escribe/)
    expect(errorComentario(' a ')).toBeNull()
  })

  it(`acepta hasta ${max} caracteres y rechaza uno más`, () => {
    expect(errorComentario('a'.repeat(max))).toBeNull()
    expect(errorComentario('a'.repeat(max + 1))).toMatch(/hasta 1\.000/)
  })
})

describe('RN-79: respuestas de un solo nivel', () => {
  const raiz = comentario({ id: 'c1' })
  const respuesta = comentario({ id: 'c2', padreId: 'c1' })

  it('un comentario sin padre queda en la raíz', () => {
    expect(resolverPadre(undefined, undefined, 'p1')).toEqual({ ok: true })
  })

  it('responder a un comentario raíz cuelga de él', () => {
    expect(resolverPadre(raiz, 'c1', 'p1')).toEqual({ ok: true, padreId: 'c1' })
  })

  it('responder a una respuesta cuelga del mismo hilo, nunca de un segundo nivel', () => {
    expect(resolverPadre(respuesta, 'c2', 'p1')).toEqual({ ok: true, padreId: 'c1' })
  })

  it('no se responde a un comentario de otra publicación, inexistente o que ya no está visible', () => {
    expect(resolverPadre(undefined, 'c9', 'p1').ok).toBe(false)
    expect(resolverPadre(comentario({ id: 'c3', publicacionId: 'p2' }), 'c3', 'p1').ok).toBe(false)
    expect(resolverPadre(comentario({ id: 'c4', estado: 'eliminado' }), 'c4', 'p1').ok).toBe(false)
    expect(resolverPadre(comentario({ id: 'c5', estado: 'oculto' }), 'c5', 'p1').ok).toBe(false)
  })
})

describe('Hilos y total visible', () => {
  const lista = [
    comentario({ id: 'b', creadoEn: 3_000 }),
    comentario({ id: 'a', creadoEn: 1_000 }),
    comentario({ id: 'a2', padreId: 'a', creadoEn: 4_000 }),
    comentario({ id: 'a1', padreId: 'a', creadoEn: 2_000 }),
    comentario({ id: 'a3', padreId: 'a', creadoEn: 5_000, estado: 'eliminado' }),
    comentario({ id: 'x', creadoEn: 1_500, estado: 'eliminado' }),
    comentario({ id: 'y', creadoEn: 1_600, estado: 'eliminado' }),
    comentario({ id: 'y1', padreId: 'y', creadoEn: 1_700 }),
    comentario({ id: 'otra', publicacionId: 'p2' }),
  ]

  it('ordena hilos y respuestas del más antiguo al más nuevo y deja fuera lo no visible', () => {
    const h = hilos(lista, 'p1')
    expect(h.map((x) => x.comentario.id)).toEqual(['a', 'y', 'b'])
    expect(h[0]!.respuestas.map((r) => r.id)).toEqual(['a1', 'a2'])
  })

  it('un comentario eliminado solo conserva su lugar si tiene respuestas visibles', () => {
    const h = hilos(lista, 'p1')
    expect(h.some((x) => x.comentario.id === 'x')).toBe(false)
    expect(h.find((x) => x.comentario.id === 'y')!.respuestas.map((r) => r.id)).toEqual(['y1'])
  })

  it('el total cuenta comentarios y respuestas visibles de esa publicación', () => {
    expect(totalVisibles(lista, 'p1')).toBe(5)
    expect(totalVisibles(lista, 'p2')).toBe(1)
  })
})

describe('RN-78: un Me gusta por persona', () => {
  it('se pone con un toque y se quita con otro', () => {
    const r1 = alternarMeGusta([], 'p1', 'u1', 10)
    expect(r1).toMatchObject({ meGusta: true, delta: 1 })
    expect(r1.lista).toHaveLength(1)
    const r2 = alternarMeGusta(r1.lista, 'p1', 'u1', 20)
    expect(r2).toMatchObject({ meGusta: false, delta: -1 })
    expect(r2.lista).toHaveLength(0)
  })

  it('no toca los de otras personas ni otras publicaciones', () => {
    const base = [
      { publicacionId: 'p1', usuarioId: 'u2', creadoEn: 1 },
      { publicacionId: 'p2', usuarioId: 'u1', creadoEn: 1 },
    ]
    const r = alternarMeGusta(base, 'p1', 'u1', 5)
    expect(r.lista).toHaveLength(3)
    expect(alternarMeGusta(r.lista, 'p1', 'u1', 6).lista).toEqual(base)
  })
})

describe('CU-114: a quién se avisa de un comentario', () => {
  it('un comentario avisa al autor de la publicación', () => {
    expect(destinatarios(yo, undefined, otro)).toEqual([{ usuarioId: 'u1', motivo: 'comentario' }])
  })

  it('quien comenta lo suyo no se avisa a sí mismo', () => {
    expect(destinatarios(yo, undefined, yo)).toEqual([])
  })

  it('una respuesta avisa al autor del comentario y al de la publicación, una vez a cada uno', () => {
    expect(destinatarios(yo, otro, tercero)).toEqual([
      { usuarioId: 'u2', motivo: 'respuesta' },
      { usuarioId: 'u1', motivo: 'comentario' },
    ])
    // Si el comentario respondido es del autor de la publicación, le llega solo "respuesta".
    expect(destinatarios(yo, yo, otro)).toEqual([{ usuarioId: 'u1', motivo: 'respuesta' }])
    // El autor que responde en su publicación avisa solo a quien comentó.
    expect(destinatarios(yo, otro, yo)).toEqual([{ usuarioId: 'u2', motivo: 'respuesta' }])
  })

  it('los negocios no reciben avisos (no son cuentas)', () => {
    expect(destinatarios(negocio, undefined, otro)).toEqual([])
    expect(destinatarios(yo, negocio, otro)).toEqual([{ usuarioId: 'u1', motivo: 'comentario' }])
  })
})

describe('Interacción solo en lo publicado', () => {
  it.each<[EstadoPublicacionPlaza, boolean]>([
    ['publicada', true],
    ['pendiente', false],
    ['rechazada', false],
    ['oculta', false],
    ['vendida', false],
    ['vencida', false],
    ['eliminada', false],
  ])('%s → %s', (estado, admite) => {
    expect(admiteInteraccion({ estado })).toBe(admite)
  })

  it('recorta el texto de los avisos', () => {
    expect(recortar('hola   mundo')).toBe('hola mundo')
    expect(recortar('a'.repeat(80), 10)).toBe(`${'a'.repeat(9)}…`)
  })
})
