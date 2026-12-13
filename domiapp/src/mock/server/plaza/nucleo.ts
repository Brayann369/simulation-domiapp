// V10, La Plaza: piezas comunes del servidor simulado (las usan la API, el simulador y, más adelante,
// los bots). Las vistas ya traen resuelto lo que la pantalla necesita (P13, sección 10).
import type { AutorPlazaVista, PublicacionPlazaVista } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { admiteInteraccion } from '@/domain/rules/plaza/comentarios'
import { yaDenuncio } from '@/domain/rules/plaza/denuncias'
import { mensajeFiltro, palabraProhibida } from '@/domain/rules/plaza/filtro'
import { sancionActiva } from '@/domain/rules/plaza/sanciones'
import { fechaHora } from '@/domain/formato'
import { puedeTransicionar } from '@/domain/rules/plaza/estados'
import { fijadaVigente } from '@/domain/rules/plaza/feed'
import { esModerador, perfilInicial } from '@/domain/rules/plaza/niveles'
import { nombreCategoria } from '@/domain/rules/plaza/validacion'
import type { AccionModeracionPlaza, AutorPlaza, PerfilPlaza, PublicacionPlaza } from '@/domain/types'
import { nuevoId, type DB } from '../../db'
import { recogidaVista } from './recogidaVista'
import { ahora } from '../../clock'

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
  /** RN-85: lee, pero no comenta ni denuncia. */
  sancionado: boolean
}

export function miradaDe(db: DB, usuarioId: string | undefined): Mirada {
  if (!usuarioId) return { moderador: false, sancionado: false }
  return {
    usuarioId,
    moderador: esModerador(perfilLectura(db, autorUsuario(usuarioId))),
    sancionado: Boolean(sancionActiva(db.plazaSanciones, usuarioId, ahora())),
  }
}

/** RN-85: lanza `sancionado` si el usuario tiene una sanción vigente de La Plaza. Los negocios no se sancionan aquí. */
export function exigirSinSancion(db: Pick<DB, 'plazaSanciones'>, autor: AutorPlaza, verbo: 'publicar' | 'comentar' | 'denunciar' | 'enviar reportes', t: number): void {
  if (autor.tipo !== 'usuario') return
  const s = sancionActiva(db.plazaSanciones, autor.id, t)
  if (!s) return
  const hasta = s.hasta === null ? 'de forma permanente' : `hasta el ${fechaHora(s.hasta)}`
  throw new ApiError('sancionado', `No puedes ${verbo} en La Plaza ${hasta}. Motivo: ${s.motivo}`)
}

/** Filtro de palabras (Fase 3): lanza `texto_no_permitido` con la palabra encontrada. */
export function exigirTextoPermitido(db: Pick<DB, 'plazaPalabras'>, ...textos: (string | undefined)[]): void {
  const encontrada = palabraProhibida(textos.filter(Boolean).join(' \n '), db.plazaPalabras)
  if (encontrada) throw new ApiError('texto_no_permitido', mensajeFiltro(encontrada))
}

export function vista(db: DB, p: PublicacionPlaza, m: Mirada, t: number): PublicacionPlazaVista {
  const propia = esAutor(p, m.usuarioId)
  const yaDenunciada = Boolean(m.usuarioId) && yaDenuncio(db.plazaDenuncias, 'publicacion', p.id, m.usuarioId!)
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
    alertaEnviada: p.urgente ? Boolean(p.alertaEnviadaEn) : undefined,
    fijada: p.estado === 'publicada' && fijadaVigente(p, t),
    fijadaHasta: p.estado === 'publicada' && fijadaVigente(p, t) ? p.fijadaHasta : undefined,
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
      comentar: Boolean(m.usuarioId) && !m.sancionado && admiteInteraccion(p),
      compartir: admiteInteraccion(p),
      denunciar: Boolean(m.usuarioId) && !propia && !m.sancionado && admiteInteraccion(p) && !yaDenunciada,
      vender: propia && puedeTransicionar(p, 'vender', 'autor'),
      renovar: propia && puedeTransicionar(p, 'renovar', 'autor'),
      contactar: Boolean(m.usuarioId) && !propia && p.seccion === 'mercado' && p.estado === 'publicada' && p.autor.tipo === 'usuario',
    },
    yaDenuncie: yaDenunciada,
    negocioId: p.autor.tipo === 'negocio' ? p.autor.id : undefined,
    miRecogida: miRecogida(db, p, m.usuarioId),
  }
}

/** Fase 5 (CU-102): la última solicitud de quien mira como comprador de esa publicación. */
function miRecogida(db: DB, p: PublicacionPlaza, usuarioId: string | undefined) {
  if (!usuarioId || p.seccion !== 'mercado') return undefined
  const r = db.plazaRecogidas
    .filter((x) => x.publicacionId === p.id && x.compradorId === usuarioId)
    .sort((a, b) => b.creadaEn - a.creadaEn)[0]
  return r && recogidaVista(db, r, usuarioId)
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
