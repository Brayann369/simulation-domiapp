// V10, La Plaza, Fase 3: reglas puras del filtro de palabras (tildes y letras repetidas), denuncias
// (RN-77, RN-78), sanciones (RN-85), vuelta a Nuevo (RN-70) y estados del comentario (sección 8).
import { describe, expect, it } from 'vitest'
import { ApiError } from '@/api/errores'
import { CONFIG, TIEMPO } from '@/domain/config'
import { puedeTransicionarComentario, transicionarComentario, TRANSICIONES_COMENTARIO } from '@/domain/rules/plaza/comentarios'
import { abiertasDe, agruparAbiertas, cerrarDenuncias, debeOcultarse, errorDenuncia, MOTIVOS_DENUNCIA_PLAZA, yaDenuncio } from '@/domain/rules/plaza/denuncias'
import { limpiarLista, normalizarFiltro, palabraProhibida } from '@/domain/rules/plaza/filtro'
import { crearSancion, duracion, errorLevantar, errorSancion, estaVigente, perfilTrasRetiro, sancionActiva } from '@/domain/rules/plaza/sanciones'
import type { ComentarioPlaza, DenunciaPlaza, EstadoComentarioPlaza, SancionPlaza } from '@/domain/types'

const T0 = new Date(2026, 11, 13, 10).getTime()

describe('Filtro de palabras', () => {
  const lista = ['imbecil', 'hijo de puta', 'vote por']

  it('compara sin tildes, mayúsculas ni letras repetidas', () => {
    expect(normalizarFiltro('IMBÉCIIIL!!')).toBe('imbecil')
    expect(palabraProhibida('Usted es un Imbéciiil', lista)).toBe('imbecil')
    expect(palabraProhibida('iiimbeeecil', lista)).toBe('imbecil')
  })

  it('solo salta con la palabra completa, no dentro de otra', () => {
    expect(palabraProhibida('Vendo computador portátil', ['puta'])).toBeNull()
    expect(palabraProhibida('Se busca a la imbecilidad', lista)).toBeNull()
  })

  it('las frases se buscan con sus palabras seguidas', () => {
    expect(palabraProhibida('Mañana VOTE   POR el candidato', lista)).toBe('vote por')
    expect(palabraProhibida('Por favor vote, es importante', lista)).toBeNull()
  })

  it('un texto limpio pasa y una lista vacía no bloquea nada', () => {
    expect(palabraProhibida('Se perdió una perra criolla en El Prado', lista)).toBeNull()
    expect(palabraProhibida('imbécil', [])).toBeNull()
  })

  it('al guardar, la lista queda sin vacíos ni repetidas y ordenada', () => {
    expect(limpiarLista(['  Imbécil ', 'imbecil', '', 'Vote   por', 'gonorrea', 'IMBECIIL'])).toEqual(['gonorrea', 'imbécil', 'vote por'])
  })
})

function denuncia(o: Partial<DenunciaPlaza> & { id: string; denuncianteId: string }): DenunciaPlaza {
  return { tipoObjetivo: 'publicacion', objetivoId: 'p1', publicacionId: 'p1', motivo: 'spam', estado: 'abierta', creadaEn: T0, ...o }
}

describe('Denuncias (RN-77, RN-78)', () => {
  it('exige un motivo de la lista y un detalle corto', () => {
    expect(MOTIVOS_DENUNCIA_PLAZA).toHaveLength(7)
    expect(errorDenuncia({ motivo: 'estafa' })).toBeNull()
    expect(errorDenuncia({ motivo: 'feo' })).toMatch(/motivo/)
    expect(errorDenuncia({ motivo: 'otro', detalle: 'a'.repeat(CONFIG.plaza.maxCaracteresDetalleDenuncia + 1) })).toMatch(/hasta/)
  })

  it('una por persona y elemento, aunque la anterior ya se haya resuelto', () => {
    const l = [denuncia({ id: 'd1', denuncianteId: 'u1', estado: 'descartada' })]
    expect(yaDenuncio(l, 'publicacion', 'p1', 'u1')).toBe(true)
    expect(yaDenuncio(l, 'publicacion', 'p1', 'u2')).toBe(false)
    expect(yaDenuncio(l, 'comentario', 'p1', 'u1')).toBe(false)
  })

  it(`se oculta con ${CONFIG.plaza.denunciasParaOcultar} personas distintas, no con denuncias repetidas`, () => {
    const dos = [denuncia({ id: 'd1', denuncianteId: 'u1' }), denuncia({ id: 'd2', denuncianteId: 'u2' })]
    expect(debeOcultarse(dos)).toBe(false)
    expect(debeOcultarse([...dos, denuncia({ id: 'd3', denuncianteId: 'u2' })])).toBe(false)
    expect(debeOcultarse([...dos, denuncia({ id: 'd4', denuncianteId: 'u3' })])).toBe(true)
  })

  it('cuenta solo las abiertas del elemento y las agrupa: más denuncias primero', () => {
    const l = [
      denuncia({ id: 'a', denuncianteId: 'u1', motivo: 'estafa', detalle: 'Piden plata' }),
      denuncia({ id: 'b', denuncianteId: 'u2', motivo: 'estafa' }),
      denuncia({ id: 'c', denuncianteId: 'u3', tipoObjetivo: 'comentario', objetivoId: 'c9', creadaEn: T0 - 1000 }),
      denuncia({ id: 'd', denuncianteId: 'u4', estado: 'descartada' }),
    ]
    expect(abiertasDe(l, 'publicacion', 'p1')).toHaveLength(2)
    const g = agruparAbiertas(l)
    expect(g.map((x) => x.objetivoId)).toEqual(['p1', 'c9'])
    expect(g[0]).toMatchObject({ total: 2, motivos: { estafa: 2 }, detalles: ['Piden plata'] })
  })

  it('al resolver cierra solo las abiertas de ese elemento', () => {
    const l = [denuncia({ id: 'a', denuncianteId: 'u1' }), denuncia({ id: 'b', denuncianteId: 'u2', objetivoId: 'p2', publicacionId: 'p2' })]
    const r = cerrarDenuncias(l, 'publicacion', 'p1', 'aceptada', 'mod', T0)
    expect(r[0]).toMatchObject({ estado: 'aceptada', revisadaPor: 'mod', revisadaEn: T0 })
    expect(r[1]!.estado).toBe('abierta')
    expect(l[0]!.estado).toBe('abierta')
  })
})

describe('Sanciones (RN-85) y vuelta a Nuevo (RN-70)', () => {
  it('duran 1 o 7 días; la permanente no tiene fin', () => {
    expect(duracion('un_dia')).toBe(TIEMPO.DIA)
    expect(duracion('siete_dias')).toBe(7 * TIEMPO.DIA)
    expect(duracion('permanente')).toBeNull()
    expect(crearSancion({ id: 's', usuarioId: 'u', tipo: 'siete_dias', motivo: ' Insultos ', aplicadaPor: 'm' }, T0)).toMatchObject({
      desde: T0,
      hasta: T0 + 7 * TIEMPO.DIA,
      motivo: 'Insultos',
    })
  })

  it('el moderador sanciona hasta 7 días; la permanente es del administrador; siempre con motivo', () => {
    expect(errorSancion('moderador', 'siete_dias', 'Insultos')).toBeNull()
    expect(errorSancion('moderador', 'permanente', 'Insultos')).toMatch(/administrador/)
    expect(errorSancion('admin', 'permanente', 'Estafas repetidas')).toBeNull()
    expect(errorSancion('usuario', 'un_dia', 'x')).toMatch(/moderadores/)
    expect(errorSancion('admin', 'un_dia', '  ')).toMatch(/motivo/)
  })

  const s = (o: Partial<SancionPlaza> & { id: string }): SancionPlaza => ({
    usuarioId: 'u1',
    tipo: 'un_dia',
    motivo: 'x',
    desde: T0,
    hasta: T0 + TIEMPO.DIA,
    aplicadaPor: 'm',
    ...o,
  })

  it('vigente desde que empieza hasta que termina o la levantan', () => {
    expect(estaVigente(s({ id: 'a' }), T0)).toBe(true)
    expect(estaVigente(s({ id: 'a' }), T0 + TIEMPO.DIA)).toBe(false)
    expect(estaVigente(s({ id: 'a', levantadaEn: T0 + 1 }), T0 + 2)).toBe(false)
    expect(estaVigente(s({ id: 'a', hasta: null, tipo: 'permanente' }), T0 + 365 * TIEMPO.DIA)).toBe(true)
  })

  it('manda la permanente o la que termina más tarde; las de otros no cuentan', () => {
    const l = [s({ id: 'corta' }), s({ id: 'larga', tipo: 'siete_dias', hasta: T0 + 7 * TIEMPO.DIA }), s({ id: 'otro', usuarioId: 'u2', hasta: null })]
    expect(sancionActiva(l, 'u1', T0 + 1)!.id).toBe('larga')
    expect(sancionActiva([...l, s({ id: 'perm', hasta: null, tipo: 'permanente' })], 'u1', T0 + 1)!.id).toBe('perm')
    expect(sancionActiva(l, 'u1', T0 + 8 * TIEMPO.DIA)).toBeUndefined()
  })

  it('solo el administrador levanta una permanente', () => {
    const perm = s({ id: 'p', tipo: 'permanente', hasta: null })
    expect(errorLevantar('moderador', perm, T0 + 1)).toMatch(/administrador/)
    expect(errorLevantar('admin', perm, T0 + 1)).toBeNull()
    expect(errorLevantar('moderador', s({ id: 'v' }), T0 + 2 * TIEMPO.DIA)).toMatch(/vigente/)
  })

  it('RN-70: al retirarle una publicación vuelve a Nuevo y empieza de cero', () => {
    expect(perfilTrasRetiro()).toEqual({ nivel: 'nuevo', publicacionesAprobadas: 0 })
  })
})

describe('Estados del comentario (sección 8)', () => {
  const c = (estado: EstadoComentarioPlaza): ComentarioPlaza => ({ id: 'c1', publicacionId: 'p1', autor: { tipo: 'usuario', id: 'u1' }, texto: 'Hola', estado, totalDenuncias: 3, creadoEn: T0 })

  it('cada fila de la tabla funciona', () => {
    for (const f of TRANSICIONES_COMENTARIO)
      for (const desde of f.desde) for (const quien of f.quien) expect(transicionarComentario(c(desde), f.accion, quien, T0, 'motivo').estado).toBe(f.hacia)
  })

  it('restablecer limpia el motivo y el conteo; retirar y eliminar marcan cuándo', () => {
    const oculto = transicionarComentario(c('visible'), 'ocultar', 'sistema', T0, '3 denuncias')
    expect(oculto).toMatchObject({ estado: 'oculto', motivoEstado: '3 denuncias' })
    const restablecido = transicionarComentario(oculto, 'restablecer', 'moderador', T0)
    expect(restablecido).toMatchObject({ estado: 'visible', totalDenuncias: 0 })
    expect(restablecido.motivoEstado).toBeUndefined()
    expect(transicionarComentario(c('oculto'), 'eliminar', 'autor', T0 + 5).eliminadoEn).toBe(T0 + 5)
  })

  it('lo demás es transición inválida', () => {
    expect(puedeTransicionarComentario(c('eliminado'), 'restablecer', 'moderador')).toBe(false)
    expect(puedeTransicionarComentario(c('visible'), 'restablecer', 'moderador')).toBe(false)
    expect(puedeTransicionarComentario(c('visible'), 'ocultar', 'autor')).toBe(false)
    expect(() => transicionarComentario(c('eliminado'), 'eliminar', 'autor', T0)).toThrow(ApiError)
  })
})
