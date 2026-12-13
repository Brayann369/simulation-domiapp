// V10, La Plaza: piezas comunes del servidor simulado (las usan la API, el simulador y, más adelante,
// los bots). Las vistas ya traen resuelto lo que la pantalla necesita (P13, sección 10).
import type { AutorPlazaVista, PublicacionPlazaVista } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { admiteInteraccion } from '@/domain/rules/plaza/comentarios'
import { puedeTransicionar } from '@/domain/rules/plaza/estados'
import { fijadaVigente } from '@/domain/rules/plaza/feed'
import { esModerador, perfilInicial } from '@/domain/rules/plaza/niveles'
import { nombreCategoria } from '@/domain/rules/plaza/validacion'
import type { AccionModeracionPlaza, AutorPlaza, PerfilPlaza, PublicacionPlaza } from '@/domain/types'
import { nuevoId, type DB } from '../../db'

export const mismoAutor = (a: AutorPlaza, b: AutorPlaza) => a.tipo === b.tipo && a.id === b.id
export const autorUsuario = (id: string): AutorPlaza => ({ tipo: 'usuario', id })

export function perfilDe(db: Pick<DB, 'plazaPerfiles'>, autor: AutorPlaza): PerfilPlaza | undefined {
  return db.plazaPerfiles.find((p) => mismoAutor(p.autor, autor))
}

/** Para leer: el perfil guardado o el inicial, sin escribir en la base. */
export function perfilLectura(db: Pick<DB, 'plazaPerfiles'>, autor: AutorPlaza): PerfilPlaza {
  return perfilDe(db, autor) ?? perfilInicial(autor)
}

/** Para escribir (dentro de `escribir`): lo crea al primer uso. */
export function perfilOCrear(db: Pick<DB, 'plazaPerfiles'>, autor: AutorPlaza): PerfilPlaza {
  const actual = perfilDe(db, autor)
  if (actual) return actual
  const nuevo = perfilInicial(autor)
  db.plazaPerfiles.push(nuevo)
  return nuevo
}

export function publicacionObligatoria(db: Pick<DB, 'plazaPublicaciones'>, id: string): PublicacionPlaza {
  const p = db.plazaPublicaciones.find((x) => x.id === id)
  if (!p) throw new ApiError('no_encontrado', 'Esta publicación ya no existe')
  return p
}

export const esAutor = (p: Pick<PublicacionPlaza, 'autor'>, usuarioId: string | undefined) =>
  Boolean(usuarioId) && p.autor.tipo === 'usuario' && p.autor.id === usuarioId

export function nombreMunicipio(db: Pick<DB, 'municipios'>, id: string): string {
  return db.municipios.find((m) => m.id === id)?.nombre ?? id
}

/** RN-84: siempre con nombre. La insignia sale del perfil de La Plaza. */
export function autorVista(db: DB, autor: AutorPlaza): AutorPlazaVista {
  const perfil = perfilLectura(db, autor)
  if (autor.tipo === 'negocio') {
    const n = db.negocios.find((x) => x.id === autor.id)
    return { nombre: n?.nombre ?? 'Negocio', esNegocio: true, verificacion: perfil.verificacion, nombreVerificado: perfil.nombreVerificado }
  }
  const u = db.usuarios.find((x) => x.id === autor.id)
  return { nombre: u?.nombre ?? 'Vecino', foto: u?.foto, esNegocio: false, verificacion: perfil.verificacion, nombreVerificado: perfil.nombreVerificado }
}

/** Quién mira una publicación. */
export interface Mirada {
  usuarioId?: string
  moderador: boolean
}

export function miradaDe(db: DB, usuarioId: string | undefined): Mirada {
  return { usuarioId, moderador: usuarioId ? esModerador(perfilLectura(db, autorUsuario(usuarioId))) : false }
}

export function vista(db: DB, p: PublicacionPlaza, m: Mirada, t: number): PublicacionPlazaVista {
  const propia = esAutor(p, m.usuarioId)
  return {
    id: p.id,
    seccion: p.seccion,
    categoria: { id: p.categoria, nombre: nombreCategoria(p.seccion, p.categoria) },
    municipio: { id: p.municipioId, nombre: nombreMunicipio(db, p.municipioId) },
    autor: autorVista(db, p.autor),
    titulo: p.titulo,
    texto: p.texto,
    precio: p.seccion === 'mercado' ? p.precio : undefined,
    estado: p.estado,
    motivoEstado: propia || m.moderador ? p.motivoEstado : undefined,
    urgente: p.urgente,
    fijada: p.estado === 'publicada' && fijadaVigente(p, t),
    medios: [...p.medios].sort((a, b) => a.orden - b.orden),
    totalComentarios: p.totalComentarios,
    totalMeGusta: p.totalMeGusta,
    creditoReportero: p.creditoReportero,
    creadaEn: p.creadaEn,
    publicadaEn: p.publicadaEn,
    editadaEn: p.editadaEn,
    venceEn: p.venceEn,
    propia,
    meGusta: Boolean(m.usuarioId) && db.plazaMeGusta.some((g) => g.publicacionId === p.id && g.usuarioId === m.usuarioId),
    puede: {
      editar: propia && puedeTransicionar(p, 'editar', 'autor'),
      eliminar: propia && puedeTransicionar(p, 'eliminar', 'autor'),
      comentar: Boolean(m.usuarioId) && admiteInteraccion(p),
      compartir: admiteInteraccion(p),
    },
  }
}

/** CU-90: quién puede abrir una publicación (y sus comentarios). */
export function puedeVer(p: PublicacionPlaza, m: Mirada): boolean {
  return p.estado === 'publicada' || esAutor(p, m.usuarioId) || m.moderador
}

/** La publicación si quien mira puede abrirla; si no, `no_encontrado` (no se revela que existe). */
export function publicacionVisible(db: Pick<DB, 'plazaPublicaciones'>, id: string, m: Mirada): PublicacionPlaza {
  const p = db.plazaPublicaciones.find((x) => x.id === id)
  if (!p || !puedeVer(p, m)) throw new ApiError('no_encontrado', 'Esta publicación no está disponible')
  return p
}

/** Bitácora de moderación de La Plaza. */
export function registrarAccion(
  db: Pick<DB, 'plazaAcciones'>,
  a: Omit<AccionModeracionPlaza, 'id' | 'creadaEn'>,
  t: number,
): void {
  db.plazaAcciones.unshift({ id: nuevoId('pla'), creadaEn: t, ...a })
  if (db.plazaAcciones.length > 500) db.plazaAcciones.length = 500
}
