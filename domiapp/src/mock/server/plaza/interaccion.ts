// V10, La Plaza, Fase 2: comentarios con respuestas de un nivel (CU-98), Me gusta (CU-99), compartir
// (CU-100) y la página pública `/pl/:id`. Avisos de comentarios y respuestas (CU-114); los Me gusta no
// avisan. `comentarComo` también lo usan el simulador y, en la Fase 6, los bots.
import { registrarCompartido } from '@/domain/rules/plaza/metricas'
import type { ComentarioPlazaVista, PlazaApi, PublicacionPlazaPublica } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import {
  admiteInteraccion,
  alternarMeGusta,
  destinatarios,
  errorComentario,
  hilos,
  recortar,
  resolverPadre,
  totalVisibles,
  transicionarComentario,
} from '@/domain/rules/plaza/comentarios'
import { yaDenuncio } from '@/domain/rules/plaza/denuncias'
import { nombreCategoria } from '@/domain/rules/plaza/validacion'
import type { AutorPlaza, ComentarioPlaza, PublicacionPlaza } from '@/domain/types'
import { leer, nuevoId, type DB } from '../../db'
import { ahora } from '../../clock'
import { notificar } from '../notificar'
import { copia, escribir, red, usuarioDeSesion } from '../util'
import {
  autorUsuario,
  autorVista,
  exigirSinSancion,
  exigirTextoPermitido,
  mismoAutor,
  miradaDe,
  nombreMunicipio,
  publicacionVisible,
  type Mirada,
} from './nucleo'

/** Dominio de la página pública. En el simulador, la misma SPA. */
function origen(): string {
  return typeof location !== 'undefined' ? location.origin : 'https://domiapp.co'
}

export const rutaPublica = (publicacionId: string) => `/pl/${publicacionId}`

function comentarioVista(db: DB, c: ComentarioPlaza, pub: PublicacionPlaza, m: Mirada, respuestas: ComentarioPlaza[] = []): ComentarioPlazaVista {
  const propio = esPropio(c, m)
  const visible = c.estado === 'visible'
  // Lo oculto solo lo ve su autor (con el motivo); para los demás no sale o queda como "eliminado".
  const seVe = visible || (c.estado === 'oculto' && propio)
  const yaDenuncie = Boolean(m.usuarioId) && yaDenuncio(db.plazaDenuncias, 'comentario', c.id, m.usuarioId!)
  const participa = Boolean(m.usuarioId) && !m.sancionado && admiteInteraccion(pub)
  return {
    id: c.id,
    padreId: c.padreId,
    estado: seVe ? c.estado : 'eliminado',
    motivoEstado: seVe && !visible ? c.motivoEstado : undefined,
    autor: seVe ? autorVista(db, c.autor) : undefined,
    texto: seVe ? c.texto : '',
    creadoEn: c.creadoEn,
    propio,
    delAutor: seVe && mismoAutor(c.autor, pub.autor),
    yaDenuncie,
    puede: {
      responder: visible && participa,
      eliminar: seVe && propio,
      denunciar: visible && participa && !propio && !yaDenuncie,
    },
    respuestas: respuestas.map((r) => comentarioVista(db, r, pub, m)),
  }
}

const esPropio = (c: ComentarioPlaza, m: Mirada) => Boolean(m.usuarioId) && c.autor.tipo === 'usuario' && c.autor.id === m.usuarioId

/** CU-98 (dentro de `escribir`). Valida, guarda, sube el contador y avisa (CU-114). */
/** CU-99: pone o quita el Me gusta de `usuarioId` (también lo usan los vecinos bot). */
export function meGustaComo(db: DB, usuarioId: string, pub: PublicacionPlaza, t: number): { meGusta: boolean; total: number } {
  const r = alternarMeGusta(db.plazaMeGusta, pub.id, usuarioId, t)
  db.plazaMeGusta = r.lista
  pub.totalMeGusta = Math.max(0, pub.totalMeGusta + r.delta)
  return { meGusta: r.meGusta, total: pub.totalMeGusta }
}

export function comentarComo(db: DB, autor: AutorPlaza, publicacionId: string, texto: string, padreId: string | undefined, t: number): ComentarioPlaza {
  const pub = db.plazaPublicaciones.find((p) => p.id === publicacionId)
  if (!pub) throw new ApiError('no_encontrado', 'Esta publicación no está disponible')
  if (!admiteInteraccion(pub)) throw new ApiError('no_permitido', 'Solo se puede comentar en publicaciones que están en La Plaza')
  exigirSinSancion(db, autor, 'comentar', t)
  const error = errorComentario(texto)
  if (error) throw new ApiError('datos_invalidos', error)
  exigirTextoPermitido(db, texto)
  const padre = padreId ? db.plazaComentarios.find((c) => c.id === padreId) : undefined
  const resuelto = resolverPadre(padre, padreId, publicacionId)
  if (!resuelto.ok) throw new ApiError('no_encontrado', resuelto.error)

  const c: ComentarioPlaza = {
    id: nuevoId('plc'),
    publicacionId,
    autor,
    padreId: resuelto.padreId,
    texto: texto.trim(),
    estado: 'visible',
    totalDenuncias: 0,
    creadoEn: t,
  }
  db.plazaComentarios.push(c)
  pub.totalComentarios = totalVisibles(db.plazaComentarios, publicacionId)

  // Se avisa a quien escribió el comentario que se responde (el que se tocó, aunque cuelgue del raíz).
  const quien = autorVista(db, autor)
  const nombre = quien.nombreVerificado ?? quien.nombre
  const ir = { name: 'plaza-publicacion', params: { id: publicacionId } }
  for (const d of destinatarios(pub.autor, padre?.autor, autor)) {
    notificar(
      db,
      d.usuarioId,
      {
        tipo: 'plaza',
        titulo: d.motivo === 'respuesta' ? `${nombre} respondió tu comentario` : `${nombre} comentó tu publicación`,
        texto: recortar(c.texto),
        ir,
      },
      t,
    )
  }
  return c
}

export const plazaInteraccionMock: Pick<PlazaApi, 'comentarios' | 'comentar' | 'eliminarComentario' | 'alternarMeGusta' | 'enlaceCompartir' | 'vistaPublica'> = {
  async comentarios(publicacionId) {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const mirada = miradaDe(db, u.id)
    const pub = publicacionVisible(db, publicacionId, mirada)
    const seVe = (c: ComentarioPlaza) => c.estado === 'visible' || (c.estado === 'oculto' && esPropio(c, mirada))
    return copia(hilos(db.plazaComentarios, pub.id, seVe).map((h) => comentarioVista(db, h.comentario, pub, mirada, h.respuestas)))
  },

  async comentar(publicacionId, texto, padreId) {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      const mirada = miradaDe(db, u.id)
      const pub = publicacionVisible(db, publicacionId, mirada)
      const c = comentarComo(db, autorUsuario(u.id), pub.id, texto, padreId, ahora())
      return copia(comentarioVista(db, c, pub, mirada))
    })
  },

  async eliminarComentario(comentarioId) {
    await red()
    escribir((db) => {
      const u = usuarioDeSesion(db)
      const c = db.plazaComentarios.find((x) => x.id === comentarioId)
      if (!c || c.estado === 'eliminado') throw new ApiError('no_encontrado', 'Ese comentario ya no existe')
      if (c.autor.tipo !== 'usuario' || c.autor.id !== u.id) throw new ApiError('no_permitido', 'Solo quien lo escribió puede eliminarlo')
      // El autor lo elimina en cualquier momento, también si está oculto (RN-87: el texto se conserva).
      Object.assign(c, transicionarComentario(c, 'eliminar', 'autor', ahora()))
      const pub = db.plazaPublicaciones.find((p) => p.id === c.publicacionId)
      if (pub) pub.totalComentarios = totalVisibles(db.plazaComentarios, pub.id)
    })
  },

  async alternarMeGusta(publicacionId) {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      const pub = publicacionVisible(db, publicacionId, miradaDe(db, u.id))
      if (!admiteInteraccion(pub)) throw new ApiError('no_permitido', 'Solo se puede dar Me gusta a publicaciones que están en La Plaza')
      return meGustaComo(db, u.id, pub, ahora())
    })
  },

  async enlaceCompartir(publicacionId) {
    await red('lectura')
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      const pub = publicacionVisible(db, publicacionId, miradaDe(db, u.id))
      if (!admiteInteraccion(pub)) throw new ApiError('no_permitido', 'Solo se comparten publicaciones que están en La Plaza')
      pub.totalCompartidos = (pub.totalCompartidos ?? 0) + 1
      registrarCompartido(db.plazaActividad, pub.municipioId, ahora())
      return `${origen()}${rutaPublica(pub.id)}`
    })
  },

  async vistaPublica(publicacionId) {
    await red('lectura')
    const db = leer()
    const p = db.plazaPublicaciones.find((x) => x.id === publicacionId)
    if (!p || p.estado !== 'publicada') return null
    const v: PublicacionPlazaPublica = {
      id: p.id,
      seccion: p.seccion,
      categoria: { id: p.categoria, nombre: nombreCategoria(p.seccion, p.categoria) },
      municipio: { id: p.municipioId, nombre: nombreMunicipio(db, p.municipioId) },
      autor: autorVista(db, p.autor),
      titulo: p.titulo,
      texto: p.texto,
      precio: p.seccion === 'mercado' ? p.precio : undefined,
      urgente: p.urgente,
      medios: [...p.medios].sort((a, b) => a.orden - b.orden),
      totalComentarios: p.totalComentarios,
      totalMeGusta: p.totalMeGusta,
      publicadaEn: p.publicadaEn ?? p.creadaEn,
    }
    return copia(v)
  },
}
