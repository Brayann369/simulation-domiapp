// V9, Trabajos: lo que hace el administrador desde el simulador (no tiene app propia).
// Entrega 2: selfies de los prestadores (RN-50, decisión 3) y registros asistidos (RN-64).
// Entrega 4: el negocio publica un empleo (decisión 4) y las recomendaciones de hoy (RN-57).
// Entrega 5: el negocio contrata a un interesado (decisión 4) y los acuerdos en curso (CU-82, CU-84).
import type { DatosPublicacion, DatosRegistroAsistido } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { esPrestador } from '@/domain/types'
import { leer } from '../../db'
import { ahora } from '../../clock'
import { notificar } from '../notificar'
import { anotar, avisarUsuario, copia, escribir } from '../util'
import { crearAsistido, perfilObligatorio } from './nucleo'
import { crearPublicacion } from './publicaciones'
import { recibidasHoy } from '@/domain/rules/publicaciones'
import { CONFIG } from '@/domain/config'
import { agregarMensaje, chatAbiertoCon, crearChat } from './chat'
import { contratarEnChat, razonNoContratar } from './acuerdos'

export interface SelfiePendiente {
  usuarioId: string
  nombre: string
  selfie: string
  /** Foto de la cédula que el prestador ya subió en su registro (CU-08). */
  cedulaFoto?: string
  enviadaEn: number
}

export interface AsistidoEnEspera {
  usuarioId: string
  nombre: string
  celular: string
  codigo: string
  porNombre: string
  en: number
}

export const trabajosAdmin = {
  selfiesPendientes(): SelfiePendiente[] {
    const db = leer()
    return copia(
      db.perfilesTrabajador.flatMap((p) => {
        const u = db.usuarios.find((x) => x.id === p.usuarioId)
        if (!u || !esPrestador(u) || p.selfie?.estado !== 'pendiente' || !p.selfie.selfie) return []
        return [{ usuarioId: u.id, nombre: u.nombre, selfie: p.selfie.selfie, cedulaFoto: u.documentos.find((d) => d.tipo === 'cedula')?.foto, enviadaEn: p.selfie.enviadaEn ?? 0 }]
      }),
    )
  },

  aprobarSelfie(usuarioId: string, por: 'admin' | 'bot' = 'admin') {
    escribir((db) => {
      const p = perfilObligatorio(db, usuarioId)
      if (p.selfie?.estado !== 'pendiente') throw new ApiError('no_permitido', 'No hay una selfie por revisar')
      p.selfie = { ...p.selfie, estado: 'aprobada', motivoRechazo: undefined }
      notificar(db, usuarioId, { tipo: 'trabajos', titulo: 'Verificación aprobada', texto: 'Ya apareces en los oficios que exigen verificación', ir: { name: 'trabajos-mi-perfil' } }, ahora())
      anotar(db, por === 'bot' ? 'bot' : 'admin', `Selfie de Trabajos aprobada: ${db.usuarios.find((u) => u.id === usuarioId)?.nombre ?? usuarioId}`)
    })
    avisarUsuario(usuarioId)
  },

  rechazarSelfie(usuarioId: string, motivo: string) {
    if (!motivo.trim()) throw new ApiError('datos_invalidos', 'Escribe el motivo')
    escribir((db) => {
      const p = perfilObligatorio(db, usuarioId)
      if (p.selfie?.estado !== 'pendiente') throw new ApiError('no_permitido', 'No hay una selfie por revisar')
      p.selfie = { ...p.selfie, estado: 'rechazada', motivoRechazo: motivo.trim() }
      notificar(db, usuarioId, { tipo: 'trabajos', titulo: 'Verificación rechazada', texto: motivo.trim(), ir: { name: 'trabajos-mi-perfil' } }, ahora())
      anotar(db, 'admin', `Selfie de Trabajos rechazada (${motivo.trim()})`)
    })
    avisarUsuario(usuarioId)
  },

  /** RN-64: perfiles creados por otra persona que esperan el código (en la demo, el código se ve aquí). */
  asistidosEnEspera(): AsistidoEnEspera[] {
    const db = leer()
    return copia(
      db.perfilesTrabajador.flatMap((p) => {
        const u = db.usuarios.find((x) => x.id === p.usuarioId)
        if (!u || p.estado !== 'pendiente_asistido' || !p.asistido?.codigo) return []
        const autor = p.asistido.porUsuarioId ? db.usuarios.find((x) => x.id === p.asistido!.porUsuarioId)?.nombre : undefined
        return [{ usuarioId: u.id, nombre: u.nombre, celular: u.celular, codigo: p.asistido.codigo, porNombre: autor ?? 'Administrador', en: p.asistido.en }]
      }),
    )
  },

  /**
   * Entrega 3 (CU-77): un vecino bot le escribe al trabajador, para probar el chat del lado del
   * trabajador con una sola pestaña. Si el trabajador responde, el vecino contesta solo.
   */
  escribirComoVecino(trabajadorId: string, vecinoId = 'c-bot-1') {
    escribir((db) => {
      const t = ahora()
      perfilObligatorio(db, trabajadorId)
      if (trabajadorId === vecinoId) throw new ApiError('no_permitido', 'Elige otro trabajador')
      const c = chatAbiertoCon(db, vecinoId, trabajadorId, t) ?? crearChat(db, { tipo: 'usuario', id: vecinoId }, trabajadorId, t)
      agregarMensaje(db, c, vecinoId, { tipo: 'texto', texto: 'Buenas, vi su perfil en DomiApp. ¿Tiene tiempo esta semana para un trabajo?' }, t)
      anotar(db, 'bot', `Un vecino le escribió por Trabajos a ${db.usuarios.find((u) => u.id === trabajadorId)?.nombre ?? trabajadorId}`)
    })
    avisarUsuario(trabajadorId)
  },

  /** CU-85: alertas "Avísame" activas. */
  alertasActivas() {
    const db = leer()
    const t = ahora()
    return copia(
      db.alertasTrabajo
        .filter((a) => !a.cerradaEn && a.venceEn > t)
        .map((a) => ({
          id: a.id,
          usuario: db.usuarios.find((u) => u.id === a.usuarioId)?.nombre ?? a.usuarioId,
          oficio: db.oficios.find((o) => o.id === a.oficioId)?.nombre ?? a.oficioId,
          municipio: db.municipios.find((m) => m.id === a.municipioId)?.nombre ?? a.municipioId,
          venceEn: a.venceEn,
        })),
    )
  },

  /** RN-64: el administrador crea el perfil de otra persona. */
  registrarAsistido(d: DatosRegistroAsistido) {
    return escribir((db) => crearAsistido(db, d, { administrador: true }, ahora()))
  },

  /** Decisión 4: el negocio (que no tiene app) publica un empleo o un trabajo desde el simulador. */
  publicarComoNegocio(negocioId: string, d: DatosPublicacion) {
    let notificados: string[] = []
    const r = escribir((db) => {
      const n = db.negocios.find((x) => x.id === negocioId)
      if (!n) throw new ApiError('no_encontrado', 'No encontramos ese negocio')
      const hecho = crearPublicacion(db, { tipo: 'negocio', id: n.id }, n.municipioId, d, ahora())
      notificados = hecho.notificados
      return { id: hecho.p.id, notificados: hecho.notificados.length, sinTrabajadores: hecho.sinTrabajadores }
    })
    notificados.forEach(avisarUsuario)
    return r
  },

  /** RN-57: cuántas recomendaciones recibió hoy cada trabajador (máximo 5) y si las silenció. */
  recomendacionesHoy() {
    const db = leer()
    const t = ahora()
    return copia(
      db.perfilesTrabajador
        .map((p) => ({
          usuarioId: p.usuarioId,
          nombre: db.usuarios.find((u) => u.id === p.usuarioId)?.nombre ?? p.usuarioId,
          recibidas: recibidasHoy(db.recomendacionesDia[p.usuarioId], t),
          maximo: CONFIG.trabajos.recomendacionesPorDia,
          silenciado: Boolean(p.silenciado),
        }))
        .sort((a, b) => b.recibidas - a.recibidas || a.nombre.localeCompare(b.nombre)),
    )
  },

  /** Decisión 4: interesados en los empleos de los negocios, con lo que impide contratarlos. */
  interesadosDeNegocios() {
    const db = leer()
    const t = ahora()
    return copia(
      db.publicaciones
        .filter((p) => p.autor.tipo === 'negocio' && p.estado === 'activa')
        .flatMap((p) =>
          p.interesados.flatMap((i) => {
            const c = db.chatsTrabajo.find((x) => x.id === i.chatId)
            if (!c) return []
            const ultimo = db.acuerdosTrabajo.filter((a) => a.chatId === c.id).sort((a, b) => b.propuestoEn - a.propuestoEn)[0]
            return [
              {
                chatId: c.id,
                negocio: db.negocios.find((n) => n.id === p.autor.id)?.nombre ?? p.autor.id,
                oficio: db.oficios.find((o) => o.id === p.oficioId)?.nombre ?? p.oficioId,
                trabajador: db.usuarios.find((u) => u.id === i.trabajadorId)?.nombre ?? i.trabajadorId,
                acuerdo: ultimo?.estado,
                noPuede: razonNoContratar(db, c, t),
              },
            ]
          }),
        ),
    )
  },

  /** Decisión 4: "Contratar a" en nombre del negocio, que no tiene app. */
  contratarComoNegocio(chatId: string) {
    let trabajadorId = ''
    escribir((db) => {
      const c = db.chatsTrabajo.find((x) => x.id === chatId)
      if (!c || c.contratante.tipo !== 'negocio') throw new ApiError('no_encontrado', 'Ese chat no es de un negocio')
      trabajadorId = contratarEnChat(db, c, ahora()).trabajadorId
    })
    avisarUsuario(trabajadorId)
  },

  /** CU-82 y CU-84: acuerdos que todavía esperan algo (aceptar, terminar o calificar). */
  acuerdosEnCurso() {
    const db = leer()
    const nombre = (tipo: 'usuario' | 'negocio', id: string) =>
      tipo === 'negocio' ? (db.negocios.find((n) => n.id === id)?.nombre ?? id) : (db.usuarios.find((u) => u.id === id)?.nombre ?? id)
    return copia(
      db.acuerdosTrabajo
        .filter((a) => a.estado === 'propuesto' || a.estado === 'confirmado' || a.estado === 'terminado')
        .map((a) => ({
          id: a.id,
          estado: a.estado,
          contratante: nombre(a.contratante.tipo, a.contratante.id),
          trabajador: nombre('usuario', a.trabajadorId),
          calificaciones: Number(Boolean(a.calificaciones.alTrabajador)) + Number(Boolean(a.calificaciones.alContratante)),
          desde: a.terminadoEn ?? a.confirmadoEn ?? a.propuestoEn,
        })),
    )
  },

  /** Publicaciones activas, para el simulador. */
  publicacionesActivas() {
    const db = leer()
    return copia(
      db.publicaciones
        .filter((p) => p.estado === 'activa')
        .map((p) => ({
          id: p.id,
          oficio: db.oficios.find((o) => o.id === p.oficioId)?.nombre ?? p.oficioId,
          autor: p.autor.tipo === 'negocio' ? (db.negocios.find((n) => n.id === p.autor.id)?.nombre ?? p.autor.id) : (db.usuarios.find((u) => u.id === p.autor.id)?.nombre ?? p.autor.id),
          notificados: p.notificadosA.length,
          interesados: p.interesados.length,
          venceEn: p.venceEn,
        })),
    )
  },
}
