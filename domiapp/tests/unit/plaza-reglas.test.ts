// V10, La Plaza, Fase 1: reglas puras de niveles (RN-68, RN-69), estados (sección 8 de P13, RN-71,
// RN-87), orden del feed (sección 4) y validación (RN-67, RN-79, RN-80).
import { describe, expect, it } from 'vitest'
import { ApiError } from '@/api/errores'
import { CONFIG, TIEMPO } from '@/domain/config'
import { puedeTransicionar, transicionar, TRANSICIONES, type AccionPlaza, type ActorPlaza } from '@/domain/rules/plaza/estados'
import { codificarCursor, entraAlFeed, leerCursor, ordenarFeed, paginaFeed } from '@/domain/rules/plaza/feed'
import {
  categoriasPermitidas,
  estadoInicial,
  nivelTrasAprobar,
  perfilInicial,
  publicaSinRevision,
  puedePublicarEn,
  sancionVigente,
  seccionesPermitidas,
} from '@/domain/rules/plaza/niveles'
import { errorPublicacion, type DatosAValidar } from '@/domain/rules/plaza/validacion'
import type { EstadoPublicacionPlaza, PerfilPlaza, PublicacionPlaza, SeccionPlaza } from '@/domain/types'

const T0 = new Date(2026, 11, 12, 10).getTime()
const P = CONFIG.plaza

function perfil(o: Partial<PerfilPlaza> = {}): PerfilPlaza {
  return { ...perfilInicial({ tipo: 'usuario', id: 'u1' }), ...o }
}

function pub(o: Partial<PublicacionPlaza> = {}): PublicacionPlaza {
  return {
    id: 'pl-1',
    autor: { tipo: 'usuario', id: 'u1' },
    municipioId: 'barbosa',
    seccion: 'comunidad',
    categoria: 'preguntas',
    texto: 'Texto de prueba suficiente',
    estado: 'publicada',
    urgente: false,
    medios: [],
    totalComentarios: 0,
    totalMeGusta: 0,
    totalDenuncias: 0,
    creadaEn: T0,
    publicadaEn: T0,
    ...o,
  }
}

function codigoDe(fn: () => unknown): string | null {
  try {
    fn()
  } catch (e) {
    return e instanceof ApiError ? e.codigo : 'otro'
  }
  return null
}

describe('RN-68 y RN-69: niveles y permisos', () => {
  it('una cuenta nueva publica en revisión; confiable, verificada o moderadora, directo', () => {
    expect(estadoInicial(perfil())).toBe('pendiente')
    expect(estadoInicial(perfil({ nivel: 'confiable' }))).toBe('publicada')
    for (const verificacion of ['entidad', 'reportero', 'negocio'] as const) expect(estadoInicial(perfil({ verificacion }))).toBe('publicada')
    expect(estadoInicial(perfil({ rol: 'moderador' }))).toBe('publicada')
    expect(publicaSinRevision(perfil({ rol: 'admin' }))).toBe(true)
  })

  it('en Noticias solo publican administradores, entidades y reporteros', () => {
    expect(puedePublicarEn('noticia', perfil())).toBe(false)
    expect(puedePublicarEn('noticia', perfil({ nivel: 'confiable' }))).toBe(false)
    expect(puedePublicarEn('noticia', perfil({ verificacion: 'negocio' }))).toBe(false)
    expect(puedePublicarEn('noticia', perfil({ rol: 'moderador' }))).toBe(false)
    expect(puedePublicarEn('noticia', perfil({ verificacion: 'entidad' }))).toBe(true)
    expect(puedePublicarEn('noticia', perfil({ verificacion: 'reportero' }))).toBe(true)
    expect(puedePublicarEn('noticia', perfil({ rol: 'admin' }))).toBe(true)
    expect(seccionesPermitidas(perfil())).toEqual(['comunidad', 'mercado'])
    expect(seccionesPermitidas(perfil({ verificacion: 'entidad' }))).toEqual(['noticia', 'comunidad', 'mercado'])
  })

  it('Promociones solo para negocios verificados (RN-74)', () => {
    expect(categoriasPermitidas('comunidad', perfil()).map((c) => c.id)).not.toContain('promociones')
    expect(categoriasPermitidas('comunidad', perfil({ verificacion: 'negocio' })).map((c) => c.id)).toContain('promociones')
  })

  it('pasa a confiable con 3 aprobadas y sin sanción vigente, y no vuelve a bajar solo', () => {
    expect(nivelTrasAprobar('nuevo', 2, [], T0)).toBe('nuevo')
    expect(nivelTrasAprobar('nuevo', P.aprobadasParaConfiable, [], T0)).toBe('confiable')
    const vigente = { desde: T0 - TIEMPO.HORA, hasta: T0 + TIEMPO.DIA }
    expect(nivelTrasAprobar('nuevo', 5, [vigente], T0)).toBe('nuevo')
    expect(nivelTrasAprobar('nuevo', 5, [{ desde: T0 - 9 * TIEMPO.DIA, hasta: T0 - TIEMPO.DIA }], T0)).toBe('confiable')
    expect(nivelTrasAprobar('confiable', 0, [vigente], T0)).toBe('confiable')
  })

  it('sanción vigente: con fin, permanente o vencida', () => {
    expect(sancionVigente([{ desde: T0, hasta: null }], T0 + 1000 * TIEMPO.DIA)).toBe(true)
    expect(sancionVigente([{ desde: T0, hasta: T0 + TIEMPO.DIA }], T0 + TIEMPO.DIA)).toBe(false)
    expect(sancionVigente([{ desde: T0 + TIEMPO.HORA, hasta: null }], T0)).toBe(false)
  })
})

describe('Sección 8: transiciones de una publicación', () => {
  // Una fila por cada transición válida de la tabla de P13.
  const validas: [EstadoPublicacionPlaza, AccionPlaza, ActorPlaza, EstadoPublicacionPlaza, SeccionPlaza?][] = [
    ['pendiente', 'aprobar', 'moderador', 'publicada'],
    ['pendiente', 'rechazar', 'moderador', 'rechazada'],
    ['publicada', 'ocultar', 'sistema', 'oculta'],
    ['publicada', 'ocultar', 'moderador', 'oculta'],
    ['oculta', 'restablecer', 'moderador', 'publicada'],
    ['oculta', 'retirar', 'moderador', 'eliminada'],
    ['publicada', 'retirar', 'moderador', 'eliminada'],
    ['publicada', 'vender', 'autor', 'vendida', 'mercado'],
    ['publicada', 'vencer', 'sistema', 'vencida', 'mercado'],
    ['vencida', 'renovar', 'autor', 'publicada', 'mercado'],
    ['publicada', 'editar', 'autor', 'pendiente'],
    ['pendiente', 'editar', 'autor', 'pendiente'],
    ...(['pendiente', 'publicada', 'rechazada', 'oculta', 'vendida', 'vencida'] as const).map(
      (e): [EstadoPublicacionPlaza, AccionPlaza, ActorPlaza, EstadoPublicacionPlaza, SeccionPlaza] => [e, 'eliminar', 'autor', 'eliminada', 'mercado'],
    ),
  ]

  it.each(validas)('%s → %s (%s) → %s', (desde, accion, actor, hacia, seccion = 'comunidad') => {
    const antes = pub({ estado: desde, seccion, categoria: seccion === 'mercado' ? 'otros' : 'preguntas' })
    const despues = transicionar(antes, accion, actor, T0 + TIEMPO.HORA, { motivo: 'Motivo de prueba' })
    expect(despues.estado).toBe(hacia)
    expect(antes.estado).toBe(desde) // pura: no cambia la original
  })

  it('cualquier otra combinación es transición inválida', () => {
    const estados: EstadoPublicacionPlaza[] = ['pendiente', 'publicada', 'rechazada', 'oculta', 'vendida', 'vencida', 'eliminada']
    const acciones: AccionPlaza[] = ['aprobar', 'rechazar', 'ocultar', 'restablecer', 'retirar', 'vender', 'vencer', 'renovar', 'editar', 'eliminar']
    const actores: ActorPlaza[] = ['autor', 'moderador', 'sistema']
    let invalidas = 0
    for (const seccion of ['comunidad', 'mercado'] as const)
      for (const estado of estados)
        for (const accion of acciones)
          for (const actor of actores) {
            const valida = validas.some(([d, a, q, , s]) => d === estado && a === accion && q === actor && (!s || s === seccion || accion === 'eliminar'))
            if (valida) continue
            invalidas++
            const p = pub({ estado, seccion })
            expect(puedeTransicionar(p, accion, actor), `${seccion} ${estado} ${accion} ${actor}`).toBe(false)
            expect(codigoDe(() => transicionar(p, accion, actor, T0, { motivo: 'x' })), `${seccion} ${estado} ${accion} ${actor}`).toBe('transicion_invalida')
          }
    expect(invalidas).toBeGreaterThan(300)
  })

  it('vender, vencer y renovar son solo del Mercado', () => {
    expect(codigoDe(() => transicionar(pub({ seccion: 'comunidad' }), 'vender', 'autor', T0))).toBe('transicion_invalida')
    expect(codigoDe(() => transicionar(pub({ seccion: 'noticia', categoria: 'general' }), 'vencer', 'sistema', T0))).toBe('transicion_invalida')
  })

  it('un moderador no rechaza, oculta ni retira sin motivo', () => {
    expect(codigoDe(() => transicionar(pub({ estado: 'pendiente' }), 'rechazar', 'moderador', T0))).toBe('datos_invalidos')
    expect(codigoDe(() => transicionar(pub(), 'retirar', 'moderador', T0, { motivo: '  ' }))).toBe('datos_invalidos')
    expect(transicionar(pub({ estado: 'pendiente' }), 'rechazar', 'moderador', T0, { motivo: ' Spam ' }).motivoEstado).toBe('Spam')
  })

  it('RN-71: un nuevo que edita una publicada vuelve a revisión; un confiable la deja publicada', () => {
    expect(transicionar(pub(), 'editar', 'autor', T0).estado).toBe('pendiente')
    const editada = transicionar(pub(), 'editar', 'autor', T0 + 5, { sinRevision: true })
    expect(editada.estado).toBe('publicada')
    expect(editada.editadaEn).toBe(T0 + 5)
    // Una pendiente sigue pendiente aunque quien edita sea confiable.
    expect(transicionar(pub({ estado: 'pendiente' }), 'editar', 'autor', T0, { sinRevision: true }).estado).toBe('pendiente')
  })

  it('al aprobar se fija la fecha de publicación y, en el Mercado, el vencimiento a 30 días (RN-73)', () => {
    const t = T0 + TIEMPO.DIA
    const aprobada = transicionar(pub({ estado: 'pendiente', seccion: 'mercado', categoria: 'otros', publicadaEn: undefined }), 'aprobar', 'moderador', t)
    expect(aprobada.publicadaEn).toBe(t)
    expect(aprobada.venceEn).toBe(t + P.diasVigenciaMercado * TIEMPO.DIA)
    const renovada = transicionar(pub({ estado: 'vencida', seccion: 'mercado', categoria: 'otros' }), 'renovar', 'autor', t)
    expect(renovada.venceEn).toBe(t + P.diasVigenciaMercado * TIEMPO.DIA)
    expect(renovada.publicadaEn).toBe(T0)
  })

  it('RN-87: eliminar conserva todo el contenido', () => {
    const p = pub({ texto: 'No se borra nunca', medios: [{ id: 'm', tipo: 'imagen', ref: '/x.svg', refMiniatura: '/x.svg', ancho: 1, alto: 1, orden: 1 }] })
    const e = transicionar(p, 'eliminar', 'autor', T0)
    expect(e.estado).toBe('eliminada')
    expect(e.texto).toBe(p.texto)
    expect(e.medios).toHaveLength(1)
  })

  it('la tabla no repite la misma acción para el mismo estado y actor', () => {
    const claves = TRANSICIONES.flatMap((f) => f.desde.flatMap((d) => f.quien.map((q) => `${d}|${f.accion}|${q}`)))
    expect(new Set(claves).size).toBe(claves.length)
  })
})

describe('Sección 4: feed', () => {
  const f = { municipioId: 'barbosa', seccion: 'comunidad' as const }

  it('solo publicadas del municipio, la sección y la categoría', () => {
    expect(entraAlFeed(pub(), f)).toBe(true)
    expect(entraAlFeed(pub({ estado: 'pendiente' }), f)).toBe(false)
    expect(entraAlFeed(pub({ municipioId: 'velez' }), f)).toBe(false)
    expect(entraAlFeed(pub({ seccion: 'mercado' }), f)).toBe(false)
    expect(entraAlFeed(pub(), { ...f, categoria: 'eventos' })).toBe(false)
    expect(entraAlFeed(pub(), { ...f, categoria: 'preguntas' })).toBe(true)
  })

  it('fijadas vigentes arriba, después de la más nueva a la más antigua y en empate por id', () => {
    const lista = [
      pub({ id: 'a', publicadaEn: T0 - 3 }),
      pub({ id: 'b', publicadaEn: T0 - 1 }),
      pub({ id: 'c', publicadaEn: T0 - 1 }),
      pub({ id: 'fijada-vieja', publicadaEn: T0 - 100, fijadaHasta: T0 + TIEMPO.HORA }),
      pub({ id: 'fijada-vencida', publicadaEn: T0 - 2, fijadaHasta: T0 - 1 }),
    ]
    expect(ordenarFeed(lista, T0).map((p) => p.id)).toEqual(['fijada-vieja', 'c', 'b', 'fijada-vencida', 'a'])
  })

  it('pagina de a 20 con cursor; las fijadas solo en la primera página y cuentan en las 20', () => {
    const lista = Array.from({ length: 45 }, (_, i) => pub({ id: `p${String(i).padStart(2, '0')}`, publicadaEn: T0 - i * TIEMPO.MIN }))
    lista.push(pub({ id: 'fija', publicadaEn: T0 - 999 * TIEMPO.MIN, fijadaHasta: T0 + TIEMPO.HORA }))
    const p1 = paginaFeed(lista, f, T0)
    expect(p1.items).toHaveLength(P.tamanoPagina)
    expect(p1.items[0]!.id).toBe('fija')
    expect(p1.items[1]!.id).toBe('p00')
    const p2 = paginaFeed(lista, f, T0, p1.siguiente)
    expect(p2.items).toHaveLength(20)
    expect(p2.items[0]!.id).toBe('p19')
    expect(p2.items.some((p) => p.id === 'fija')).toBe(false)
    const p3 = paginaFeed(lista, f, T0, p2.siguiente)
    expect(p3.items.map((p) => p.id)).toEqual(['p39', 'p40', 'p41', 'p42', 'p43', 'p44'])
    expect(p3.siguiente).toBeUndefined()
    const todas = [...p1.items, ...p2.items, ...p3.items].map((p) => p.id)
    expect(new Set(todas).size).toBe(46)
  })

  it('el cursor ida y vuelta, y uno dañado empieza de nuevo', () => {
    const c = { publicadaEn: T0, id: 'pl-abc-1' }
    expect(leerCursor(codificarCursor(c))).toEqual(c)
    expect(leerCursor('basura')).toBeNull()
    expect(leerCursor('x~y')).toBeNull()
    expect(paginaFeed([pub()], f, T0, 'basura').items).toHaveLength(1)
  })
})

describe('RN-67, RN-79 y RN-80: validación', () => {
  const nuevo = perfil()
  const datos = (o: Partial<DatosAValidar> = {}): DatosAValidar => ({ seccion: 'comunidad', categoria: 'preguntas', texto: '¿Alguien sabe a qué hora abre la notaría?', medios: [], ...o })
  const mercado = (o: Partial<DatosAValidar> = {}) =>
    datos({ seccion: 'mercado', categoria: 'campo', titulo: 'Plátano', precio: 18000, medios: [{ tipo: 'imagen' }], ...o })

  it('válida en Comunidad y en Mercado', () => {
    expect(errorPublicacion(datos(), nuevo)).toBeNull()
    expect(errorPublicacion(mercado(), nuevo)).toBeNull()
    expect(errorPublicacion(mercado({ precio: null }), nuevo)).toBeNull()
  })

  it('categoría de la sección, y Noticias sin permiso', () => {
    expect(errorPublicacion(datos({ categoria: 'campo' }), nuevo)).toMatch(/categoría/)
    expect(errorPublicacion(datos({ categoria: 'promociones' }), nuevo)).toMatch(/negocios/)
    expect(errorPublicacion(datos({ seccion: 'noticia', categoria: 'general' }), nuevo)).toMatch(/Noticias/)
    expect(errorPublicacion(datos({ seccion: 'noticia', categoria: 'general' }), perfil({ verificacion: 'entidad' }))).toBeNull()
  })

  it('largo del texto (RN-79)', () => {
    expect(errorPublicacion(datos({ texto: 'corto' }), nuevo)).toMatch(/mínimo/)
    expect(errorPublicacion(datos({ texto: 'a'.repeat(P.maxCaracteresPublicacion) }), nuevo)).toBeNull()
    expect(errorPublicacion(datos({ texto: 'a'.repeat(P.maxCaracteresPublicacion + 1) }), nuevo)).toMatch(/largo/)
  })

  it('Mercado: título, precio o a convenir y al menos una foto', () => {
    expect(errorPublicacion(mercado({ titulo: '' }), nuevo)).toMatch(/título/)
    expect(errorPublicacion(mercado({ precio: undefined }), nuevo)).toMatch(/convenir/)
    expect(errorPublicacion(mercado({ precio: -5 }), nuevo)).toMatch(/precio/)
    expect(errorPublicacion(mercado({ precio: 10.5 }), nuevo)).toMatch(/precio/)
    expect(errorPublicacion(mercado({ medios: [] }), nuevo)).toMatch(/foto/)
  })

  it('hasta 5 fotos; video solo verificados y hasta 60 s (RN-80)', () => {
    const fotos = (n: number) => Array.from({ length: n }, () => ({ tipo: 'imagen' as const }))
    expect(errorPublicacion(datos({ medios: fotos(P.maxFotos) }), nuevo)).toBeNull()
    expect(errorPublicacion(datos({ medios: fotos(P.maxFotos + 1) }), nuevo)).toMatch(/hasta 5/)
    expect(errorPublicacion(datos({ medios: [{ tipo: 'video', duracionSeg: 20 }] }), nuevo)).toMatch(/verificadas/)
    const entidad = perfil({ verificacion: 'entidad' })
    expect(errorPublicacion(datos({ medios: [{ tipo: 'video', duracionSeg: 20 }] }), entidad)).toBeNull()
    expect(errorPublicacion(datos({ medios: [{ tipo: 'video', duracionSeg: 61 }] }), entidad)).toMatch(/60 segundos/)
  })
})
