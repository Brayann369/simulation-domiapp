// V10, La Plaza, Fase 4: noticias urgentes con alerta (CU-109, RN-75), fijadas (CU-108, RN-76),
// verificación de cuentas y roles (CU-110). Las mismas funciones las usa el simulador (PlazaSim).
import type { AlertaPlaza, PlazaApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { TIEMPO } from '@/domain/config'
import { errorCambiarRol, errorVerificar } from '@/domain/rules/plaza/cuentas'
import {
  alertasDelDia,
  errorFijar,
  errorUrgente,
  fijadaADesplazar,
  fijadaHastaUrgente,
  hayCupoAlerta,
  puedeFijar,
  puedeMarcarUrgente,
} from '@/domain/rules/plaza/alertas'
import { CONFIG } from '@/domain/config'
import type { AutorPlaza, PublicacionPlaza, RolPlaza, VerificacionPlaza } from '@/domain/types'
import { emitir } from '../../bus'
import type { DB } from '../../db'
import { ahora } from '../../clock'
import { notificar } from '../notificar'
import { anotar, escribir, red, usuarioDeSesion } from '../util'
import { autorUsuario, esAutor, nombreMunicipio, perfilLectura, perfilOCrear, publicacionObligatoria, registrarAccion } from './nucleo'

const recorte = (t: string, n = 90) => (t.length > n ? `${t.slice(0, n - 1)}…` : t)
const irA = (p: PublicacionPlaza) => ({ name: 'plaza-publicacion', params: { id: p.id } })

const NOMBRE_VERIFICACION: Record<VerificacionPlaza, string> = {
  ninguna: 'sin insignia',
  entidad: 'entidad oficial',
  reportero: 'reportero verificado',
  negocio: 'negocio verificado',
}
const NOMBRE_ROL: Record<RolPlaza, string> = { usuario: 'usuario', moderador: 'moderador', admin: 'administrador' }

/** El evento de la alerta, si la publicación la envió en este instante. */
export function alertaSiSalio(db: DB, p: PublicacionPlaza, t: number): AlertaPlaza | null {
  if (!p.urgente || p.alertaEnviadaEn !== t) return null
  return {
    municipioId: p.municipioId,
    municipio: nombreMunicipio(db, p.municipioId),
    publicacionId: p.id,
    titulo: `Alerta en ${nombreMunicipio(db, p.municipioId)}`,
    texto: recorte(p.titulo ?? p.texto, 140),
    autorUsuarioId: p.autor.tipo === 'usuario' ? p.autor.id : undefined,
  }
}

/** Después de escribir: la alerta llega a todas las pestañas (P13, sección 2: "Alerta a todo el municipio"). */
export function emitirAlerta(alerta: AlertaPlaza | null | undefined): void {
  if (alerta) emitir({ tipo: 'plaza:alerta', alerta })
}

/**
 * CU-109 (dentro de `escribir`): la marca urgente y la fija 6 horas (RN-75); si la pestaña ya tiene 3
 * fijadas, quita la que vence primero (RN-76). Con cupo, notifica a todo el municipio; sin cupo, avisa
 * solo al autor. Devuelve si la alerta salió.
 */
export function aplicarUrgente(db: DB, p: PublicacionPlaza, actorId: string, t: number): boolean {
  const desplazada = fijadaADesplazar(db.plazaPublicaciones, p, t)
  if (desplazada) {
    const otra = db.plazaPublicaciones.find((x) => x.id === desplazada)
    if (otra) otra.fijadaHasta = undefined
  }
  const conCupo = hayCupoAlerta(db.plazaPublicaciones, p.municipioId, t)
  p.urgente = true
  p.fijadaHasta = fijadaHastaUrgente(p.fijadaHasta, t)
  const municipio = nombreMunicipio(db, p.municipioId)
  const autorId = p.autor.tipo === 'usuario' ? p.autor.id : undefined
  if (conCupo) {
    p.alertaEnviadaEn = t
    for (const u of db.usuarios) {
      if (u.municipioId !== p.municipioId || u.id === autorId) continue
      notificar(db, u.id, { tipo: 'plaza', titulo: `Alerta en ${municipio}`, texto: recorte(p.titulo ?? p.texto), ir: irA(p) }, t)
    }
  } else if (autorId) {
    notificar(
      db,
      autorId,
      {
        tipo: 'plaza',
        titulo: 'Tu noticia urgente salió sin alerta',
        texto: `Ya se enviaron las ${CONFIG.plaza.maxAlertasDiaMunicipio} alertas de hoy en ${municipio}. Quedó fijada arriba ${CONFIG.plaza.horasFijadaUrgente} horas.`,
        ir: irA(p),
      },
      t,
    )
  }
  registrarAccion(db, { moderadorId: actorId, accion: 'urgente', tipoObjetivo: 'publicacion', objetivoId: p.id, motivo: conCupo ? 'Con alerta' : 'Sin alerta: no había cupo' }, t)
  anotar(db, 'sistema', `La Plaza: noticia urgente en ${municipio}${conCupo ? ' con alerta' : ' sin alerta (tope del día)'}`)
  return conCupo
}

/** CU-109 sobre una noticia que ya está publicada: la entidad, si es suya; el administrador, cualquiera. */
export function marcarUrgenteComo(db: DB, publicacionId: string, usuarioId: string, t: number): boolean {
  const perfil = perfilLectura(db, autorUsuario(usuarioId))
  const p = publicacionObligatoria(db, publicacionId)
  const permitido = perfil.rol === 'admin' || (puedeMarcarUrgente(perfil) && esAutor(p, usuarioId))
  if (!permitido) throw new ApiError('no_permitido', 'Solo las entidades oficiales (en sus noticias) y el equipo de DomiApp marcan una noticia como urgente')
  const error = errorUrgente(p)
  if (error) throw new ApiError(p.estado !== 'publicada' ? 'transicion_invalida' : 'datos_invalidos', error)
  return aplicarUrgente(db, p, usuarioId, t)
}

function adminObligatorio(db: DB, usuarioId: string, que: string) {
  const perfil = perfilLectura(db, autorUsuario(usuarioId))
  if (!db.usuarios.some((u) => u.id === usuarioId) || !puedeFijar(perfil)) throw new ApiError('no_permitido', `Solo un administrador puede ${que}`)
  return perfil
}

/** CU-108, RN-76. */
export function fijarPublicacion(db: DB, publicacionId: string, horas: number, actorId: string, t: number): void {
  adminObligatorio(db, actorId, 'fijar publicaciones')
  const p = publicacionObligatoria(db, publicacionId)
  const error = errorFijar(db.plazaPublicaciones, p, horas, t)
  if (error) throw new ApiError('datos_invalidos', error)
  p.fijadaHasta = t + horas * TIEMPO.HORA
  registrarAccion(db, { moderadorId: actorId, accion: 'fijar', tipoObjetivo: 'publicacion', objetivoId: p.id, motivo: `${horas} h` }, t)
}

export function desfijarPublicacion(db: DB, publicacionId: string, actorId: string, t: number): void {
  adminObligatorio(db, actorId, 'quitar fijadas')
  const p = publicacionObligatoria(db, publicacionId)
  if ((p.fijadaHasta ?? 0) <= t) throw new ApiError('datos_invalidos', 'Esta publicación no está fijada')
  p.fijadaHasta = undefined
  registrarAccion(db, { moderadorId: actorId, accion: 'desfijar', tipoObjetivo: 'publicacion', objetivoId: p.id }, t)
}

function nombreDe(db: DB, autor: AutorPlaza): string | undefined {
  return autor.tipo === 'negocio' ? db.negocios.find((n) => n.id === autor.id)?.nombre : db.usuarios.find((u) => u.id === autor.id)?.nombre
}

/** CU-110: insignia de entidad, reportero o negocio (o quitarla). */
export function verificarCuentaDe(db: DB, autor: AutorPlaza, tipo: VerificacionPlaza, nombre: string | undefined, actorId: string, t: number): void {
  const actor = perfilLectura(db, autorUsuario(actorId))
  const error = errorVerificar(actor.rol, tipo, nombre, autor.tipo === 'negocio')
  if (error) throw new ApiError(actor.rol !== 'admin' ? 'no_permitido' : 'datos_invalidos', error)
  if (!nombreDe(db, autor)) throw new ApiError('no_encontrado', 'Esa cuenta no existe')
  const perfil = perfilOCrear(db, autor)
  perfil.verificacion = tipo
  perfil.nombreVerificado = tipo === 'ninguna' ? undefined : nombre?.trim() || undefined
  registrarAccion(db, { moderadorId: actorId, accion: 'verificar', tipoObjetivo: 'usuario', objetivoId: autor.id, motivo: NOMBRE_VERIFICACION[tipo] }, t)
  if (autor.tipo === 'usuario')
    notificar(
      db,
      autor.id,
      tipo === 'ninguna'
        ? { tipo: 'plaza', titulo: 'Tu cuenta de La Plaza ya no tiene insignia', texto: 'Si crees que es un error, escríbenos.', ir: { name: 'plaza-mias' } }
        : { tipo: 'plaza', titulo: `Tu cuenta de La Plaza es ${NOMBRE_VERIFICACION[tipo]}`, texto: tipo === 'negocio' ? 'Ya puedes publicar promociones.' : 'Ya puedes publicar en Noticias.', ir: { name: 'plaza-mias' } },
      t,
    )
}

/** Sección 3: el administrador asigna moderadores (y administradores). */
export function cambiarRolDe(db: DB, usuarioId: string, rol: RolPlaza, actorId: string, t: number): void {
  const actor = perfilLectura(db, autorUsuario(actorId))
  const error = errorCambiarRol(actor.rol, rol, usuarioId === actorId)
  if (error) throw new ApiError(actor.rol !== 'admin' || usuarioId === actorId ? 'no_permitido' : 'datos_invalidos', error)
  if (!db.usuarios.some((u) => u.id === usuarioId)) throw new ApiError('no_encontrado', 'Esa cuenta no existe')
  const perfil = perfilOCrear(db, autorUsuario(usuarioId))
  perfil.rol = rol
  registrarAccion(db, { moderadorId: actorId, accion: 'cambiar_rol', tipoObjetivo: 'usuario', objetivoId: usuarioId, motivo: NOMBRE_ROL[rol] }, t)
  notificar(db, usuarioId, { tipo: 'plaza', titulo: `Ahora eres ${NOMBRE_ROL[rol]} en La Plaza`, texto: rol === 'usuario' ? 'Ya no tienes permisos de moderación.' : 'Revisa la moderación desde el panel.', ir: { name: 'plaza-mias' } }, t)
}

/** RN-75: alertas que ya salieron hoy en el municipio (para el panel). */
export function alertasHoy(db: DB, municipioId: string, t: number): number {
  return alertasDelDia(db.plazaPublicaciones, municipioId, t)
}

export const plazaNoticiasMock: Pick<PlazaApi, 'marcarUrgente' | 'fijar' | 'desfijar' | 'verificarCuenta' | 'cambiarRol'> = {
  async marcarUrgente(publicacionId) {
    await red()
    const { alertaEnviada, alerta } = escribir((db) => {
      const u = usuarioDeSesion(db)
      const t = ahora()
      const enviada = marcarUrgenteComo(db, publicacionId, u.id, t)
      return { alertaEnviada: enviada, alerta: alertaSiSalio(db, publicacionObligatoria(db, publicacionId), t) }
    })
    emitirAlerta(alerta)
    return { alertaEnviada }
  },
  async fijar(publicacionId, horas) {
    await red()
    escribir((db) => fijarPublicacion(db, publicacionId, horas, usuarioDeSesion(db).id, ahora()))
  },
  async desfijar(publicacionId) {
    await red()
    escribir((db) => desfijarPublicacion(db, publicacionId, usuarioDeSesion(db).id, ahora()))
  },
  async verificarCuenta(autor, tipo, nombre) {
    await red()
    escribir((db) => verificarCuentaDe(db, autor, tipo, nombre, usuarioDeSesion(db).id, ahora()))
  },
  async cambiarRol(usuarioId, rol) {
    await red()
    escribir((db) => cambiarRolDe(db, usuarioId, rol, usuarioDeSesion(db).id, ahora()))
  },
}
