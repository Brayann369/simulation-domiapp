// V10, La Plaza, Fase 1: revisar publicaciones pendientes (CU-105). Aprobar y rechazar con motivo;
// el autor recibe una notificación (CU-114) y, con 3 aprobadas, pasa a confiable (RN-69).
// Las mismas funciones las usa el simulador (`plazaAdmin`).
import type { PlazaApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { transicionar } from '@/domain/rules/plaza/estados'
import { esModerador, nivelTrasAprobar } from '@/domain/rules/plaza/niveles'
import { vigentesDe } from '@/domain/rules/plaza/sanciones'
import type { PerfilPlaza, PublicacionPlaza, Usuario } from '@/domain/types'
import { leer, type DB } from '../../db'
import { ahora } from '../../clock'
import { notificar } from '../notificar'
import { anotar, copia, escribir, red, usuarioDeSesion } from '../util'
import { autorUsuario, miradaDe, perfilLectura, perfilOCrear, publicacionObligatoria, registrarAccion, vista } from './nucleo'

const resumen = (p: PublicacionPlaza) => {
  const t = p.titulo ?? p.texto
  return t.length > 60 ? `${t.slice(0, 57)}…` : t
}

/** El moderador o administrador que actúa (en la app, el de la sesión; en el simulador, el elegido). */
export function moderadorObligatorio(db: DB, usuarioId: string): { u: Usuario; perfil: PerfilPlaza } {
  const u = db.usuarios.find((x) => x.id === usuarioId)
  const perfil = perfilLectura(db, autorUsuario(usuarioId))
  if (!u || !esModerador(perfil)) throw new ApiError('no_permitido', 'Solo los moderadores de La Plaza pueden hacer esto')
  return { u, perfil }
}

export function pendientesDe(db: DB, municipioId?: string): PublicacionPlaza[] {
  return db.plazaPublicaciones
    .filter((p) => p.estado === 'pendiente' && (!municipioId || p.municipioId === municipioId))
    .sort((a, b) => a.creadaEn - b.creadaEn || (a.id < b.id ? -1 : 1))
}

export function aprobarPublicacion(db: DB, publicacionId: string, moderadorId: string, t: number): void {
  const { u } = moderadorObligatorio(db, moderadorId)
  const p = publicacionObligatoria(db, publicacionId)
  Object.assign(p, transicionar(p, 'aprobar', 'moderador', t))
  const perfil = perfilOCrear(db, p.autor)
  perfil.publicacionesAprobadas += 1
  const antes = perfil.nivel
  // RN-69: sin sanción vigente.
  const sanciones = p.autor.tipo === 'usuario' ? vigentesDe(db.plazaSanciones, p.autor.id, t) : []
  perfil.nivel = nivelTrasAprobar(perfil.nivel, perfil.publicacionesAprobadas, sanciones, t)
  registrarAccion(db, { moderadorId, accion: 'aprobar', tipoObjetivo: 'publicacion', objetivoId: p.id }, t)
  if (p.autor.tipo === 'usuario') {
    notificar(db, p.autor.id, { tipo: 'plaza', titulo: 'Tu publicación ya está en La Plaza', texto: resumen(p), ir: { name: 'plaza-publicacion', params: { id: p.id } } }, t)
    if (antes === 'nuevo' && perfil.nivel === 'confiable')
      notificar(db, p.autor.id, { tipo: 'plaza', titulo: 'Ahora publicas sin esperar revisión', texto: 'Tus publicaciones en Comunidad y Mercado salen de inmediato.', ir: { name: 'plaza-mias' } }, t)
  }
  anotar(db, 'admin', `La Plaza: ${u.nombre} aprobó "${resumen(p)}"`)
}

export function rechazarPublicacion(db: DB, publicacionId: string, motivo: string, moderadorId: string, t: number): void {
  const { u } = moderadorObligatorio(db, moderadorId)
  const p = publicacionObligatoria(db, publicacionId)
  Object.assign(p, transicionar(p, 'rechazar', 'moderador', t, { motivo }))
  registrarAccion(db, { moderadorId, accion: 'rechazar', tipoObjetivo: 'publicacion', objetivoId: p.id, motivo: p.motivoEstado }, t)
  if (p.autor.tipo === 'usuario')
    notificar(db, p.autor.id, { tipo: 'plaza', titulo: 'No publicamos tu publicación', texto: `Motivo: ${p.motivoEstado}`, ir: { name: 'plaza-mias' } }, t)
  anotar(db, 'admin', `La Plaza: ${u.nombre} rechazó "${resumen(p)}" (${p.motivoEstado})`)
}

export const plazaModeracionMock: Pick<PlazaApi, 'pendientes' | 'aprobar' | 'rechazar'> = {
  async pendientes(f) {
    await red('lectura')
    const db = leer()
    const s = usuarioDeSesion(db)
    moderadorObligatorio(db, s.id)
    const t = ahora()
    const mirada = miradaDe(db, s.id)
    return copia(pendientesDe(db, f?.municipioId).map((p) => vista(db, p, mirada, t)))
  },

  async aprobar(publicacionId) {
    await red()
    escribir((db) => aprobarPublicacion(db, publicacionId, usuarioDeSesion(db).id, ahora()))
  },

  async rechazar(publicacionId, motivo) {
    await red()
    escribir((db) => rechazarPublicacion(db, publicacionId, motivo, usuarioDeSesion(db).id, ahora()))
  },
}
