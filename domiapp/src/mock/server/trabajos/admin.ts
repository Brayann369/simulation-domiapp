// V9, Trabajos: lo que hace el administrador desde el simulador (no tiene app propia).
// Entrega 2: selfies de los prestadores (RN-50, decisión 3) y registros asistidos (RN-64).
// Entrega 4: el negocio publica un empleo (decisión 4) y las recomendaciones de hoy (RN-57).
// Entrega 5: el negocio contrata a un interesado (decisión 4) y los acuerdos en curso (CU-82, CU-84).
// Entrega 6: lista de oficios y sinónimos (CU-87), oficios escritos en "Otro" y reportes (CU-88).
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
import { describirObjetivo, marcarOculto, reportesDe, responsableDe } from './moderacion'
import { oficiosVisibles } from './nucleo'
import { admin } from '../admin'
import { normalizar, oficiosParecidos, terminosDe } from '@/domain/rules/oficios'
import { NOMBRE_MOTIVO_REPORTE } from '@/domain/rules/reportes'
import type { ObjetivoReporte } from '@/api/contratos'
import type { Oficio } from '@/domain/types'
import type { DB } from '../../db'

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

/** Reportes pendientes de una misma cosa, para revisarlos juntos (CU-88). */
export interface ReporteAgrupado {
  objetivo: ObjetivoReporte
  descripcion: string
  /** Quien responde por lo reportado (sin valor si es un negocio). */
  responsable?: string
  oculto: boolean
  reportes: { autor: string; motivo: string; texto?: string; en: number }[]
}

/** CU-87: el término ya lleva a otro oficio (un sinónimo no puede estar en dos). */
function oficioConTermino(db: DB, termino: string, exceptoId?: string): Oficio | undefined {
  const n = normalizar(termino)
  return db.oficios.find((o) => o.id !== exceptoId && terminosDe(o).includes(n))
}

function oficioObligatorio(db: DB, id: string): Oficio {
  const o = db.oficios.find((x) => x.id === id)
  if (!o) throw new ApiError('no_encontrado', 'No encontramos ese oficio')
  return o
}

function propuestoPendiente(db: DB, id: string) {
  const p = db.oficiosPropuestos.find((x) => x.id === id)
  if (!p) throw new ApiError('no_encontrado', 'No encontramos ese oficio')
  if (p.estado !== 'pendiente') throw new ApiError('no_permitido', 'Ese oficio ya se revisó')
  return p
}

/** Trabajadores que hoy aparecen con ese oficio (para avisar a los que dejan de aparecer). */
function visiblesCon(db: DB, oficioId: string): Set<string> {
  return new Set(
    db.perfilesTrabajador.flatMap((p) => {
      const u = db.usuarios.find((x) => x.id === p.usuarioId)
      return u && oficiosVisibles(db, u, p).includes(oficioId) ? [u.id] : []
    }),
  )
}

/** Marca como atendidos (o descartados) los reportes pendientes de lo reportado. */
function cerrarReportes(db: DB, objetivo: ObjetivoReporte, estado: 'descartado' | 'atendido') {
  const pendientes = reportesDe(db, objetivo).filter((r) => r.estado === 'pendiente')
  if (!pendientes.length) throw new ApiError('no_permitido', 'No hay reportes pendientes de esto')
  for (const r of pendientes) r.estado = estado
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

  // ---------- Entrega 6: CU-87 oficios y sinónimos ----------

  /** CU-87: crea un oficio. El nombre y los sinónimos no pueden llevar ya a otro oficio. */
  crearOficio(d: { nombre: string; categoria: string; sinonimos?: string[]; exigeVerificado?: boolean }) {
    return escribir((db) => {
      const nombre = d.nombre.trim()
      const categoria = d.categoria.trim()
      if (nombre.length < 3 || nombre.length > 60) throw new ApiError('datos_invalidos', 'Escribe el nombre del oficio')
      if (!categoria) throw new ApiError('datos_invalidos', 'Elige la categoría')
      const choca = oficioConTermino(db, nombre)
      if (choca) throw new ApiError('no_permitido', `"${nombre}" ya lleva a ${choca.nombre}`)
      const sinonimos = [...new Set((d.sinonimos ?? []).map((x) => x.trim()).filter(Boolean))]
      for (const x of sinonimos) {
        const otro = oficioConTermino(db, x)
        if (otro) throw new ApiError('no_permitido', `"${x}" ya es de ${otro.nombre}`)
      }
      let id = normalizar(nombre).replace(/ /g, '-')
      while (db.oficios.some((o) => o.id === id)) id += '-2'
      const oficio: Oficio = { id, nombre, categoria, sinonimos, exigeVerificado: Boolean(d.exigeVerificado), activo: true }
      db.oficios.push(oficio)
      anotar(db, 'admin', `Oficio nuevo: ${nombre} (${categoria})`)
      return copia(oficio)
    })
  },

  /**
   * CU-87: cambia nombre, categoría, "exige verificado" o lo desactiva. Al exigir el nivel
   * verificado, los que dejan de aparecer reciben un aviso (RN-50).
   */
  editarOficio(id: string, c: { nombre?: string; categoria?: string; exigeVerificado?: boolean; activo?: boolean }) {
    let avisar: string[] = []
    escribir((db) => {
      const o = oficioObligatorio(db, id)
      const antes = visiblesCon(db, id)
      if (c.nombre !== undefined) {
        const nombre = c.nombre.trim()
        if (nombre.length < 3 || nombre.length > 60) throw new ApiError('datos_invalidos', 'Escribe el nombre del oficio')
        const choca = oficioConTermino(db, nombre, id)
        if (choca) throw new ApiError('no_permitido', `"${nombre}" ya lleva a ${choca.nombre}`)
        o.nombre = nombre
      }
      if (c.categoria !== undefined && c.categoria.trim()) o.categoria = c.categoria.trim()
      if (c.exigeVerificado !== undefined) o.exigeVerificado = c.exigeVerificado
      if (c.activo !== undefined) o.activo = c.activo
      const despues = visiblesCon(db, id)
      avisar = [...antes].filter((u) => !despues.has(u))
      const t = ahora()
      for (const u of avisar) {
        notificar(
          db,
          u,
          {
            tipo: 'trabajos',
            titulo: o.activo ? `Para aparecer como ${o.nombre.toLowerCase()} debes verificarte` : `Quitamos ${o.nombre.toLowerCase()} de la lista`,
            texto: o.activo ? 'Ahora este oficio exige el nivel verificado. Verifica tu identidad para volver a aparecer.' : 'Ya no aparece en búsquedas. Puedes elegir otro oficio en tu perfil.',
            ir: { name: 'trabajos-mi-perfil' },
          },
          t,
        )
      }
      anotar(db, 'admin', `Oficio ${o.nombre} editado${c.exigeVerificado !== undefined ? ` (exige verificado: ${o.exigeVerificado ? 'sí' : 'no'})` : ''}${c.activo === false ? ' (desactivado)' : ''}`)
    })
    avisar.forEach(avisarUsuario)
  },

  /** CU-87: agrega una palabra que lleva al oficio (no puede llevar ya a otro). */
  agregarSinonimo(id: string, texto: string) {
    escribir((db) => {
      const o = oficioObligatorio(db, id)
      const limpio = texto.trim()
      if (limpio.length < 2 || limpio.length > 40) throw new ApiError('datos_invalidos', 'Escribe la palabra')
      const choca = oficioConTermino(db, limpio)
      if (choca) throw new ApiError('no_permitido', choca.id === id ? `"${limpio}" ya lleva a ${o.nombre}` : `"${limpio}" ya es de ${choca.nombre}`)
      o.sinonimos.push(limpio)
      anotar(db, 'admin', `Sinónimo "${limpio}" agregado a ${o.nombre}`)
    })
  },

  quitarSinonimo(id: string, texto: string) {
    escribir((db) => {
      const o = oficioObligatorio(db, id)
      const n = normalizar(texto)
      const antes = o.sinonimos.length
      o.sinonimos = o.sinonimos.filter((x) => normalizar(x) !== n)
      if (o.sinonimos.length === antes) throw new ApiError('no_encontrado', 'Ese sinónimo no está')
      anotar(db, 'admin', `Sinónimo "${texto}" quitado de ${o.nombre}`)
    })
  },

  // ---------- Entrega 6: oficios escritos en "Otro" (CU-72 3a, CU-87) ----------

  propuestosPendientes() {
    const db = leer()
    return copia(
      db.oficiosPropuestos
        .filter((p) => p.estado === 'pendiente')
        .map((p) => ({
          id: p.id,
          texto: p.texto,
          usuario: db.usuarios.find((u) => u.id === p.usuarioId)?.nombre ?? p.usuarioId,
          en: p.en,
          parecidos: oficiosParecidos(p.texto, db.oficios).map((o) => ({ id: o.id, nombre: o.nombre })),
        })),
    )
  },

  /** Lo vuelve un oficio nuevo de la lista y el trabajador empieza a aparecer con él. */
  aprobarPropuesto(id: string, categoria: string) {
    let usuarioId = ''
    escribir((db) => {
      const p = propuestoPendiente(db, id)
      const nombre = p.texto.trim().replace(/^./, (c) => c.toUpperCase())
      const choca = oficioConTermino(db, nombre)
      if (choca) throw new ApiError('no_permitido', `"${nombre}" ya lleva a ${choca.nombre}: únelo a ese oficio`)
      if (!categoria.trim()) throw new ApiError('datos_invalidos', 'Elige la categoría')
      let oficioId = normalizar(nombre).replace(/ /g, '-')
      while (db.oficios.some((o) => o.id === oficioId)) oficioId += '-2'
      db.oficios.push({ id: oficioId, nombre, categoria: categoria.trim(), sinonimos: [], exigeVerificado: false, activo: true })
      p.estado = 'aprobado'
      p.oficioId = oficioId
      usuarioId = p.usuarioId
      notificar(db, p.usuarioId, { tipo: 'trabajos', titulo: `Aprobamos tu oficio: ${nombre}`, texto: 'Ya apareces con él en las búsquedas.', ir: { name: 'trabajos-mi-perfil' } }, ahora())
      anotar(db, 'admin', `Oficio "${nombre}" aprobado y agregado a la lista`)
    })
    avisarUsuario(usuarioId)
  },

  /** Lo une a un oficio que ya existe: el texto queda como sinónimo de ese oficio. */
  unirPropuesto(id: string, oficioId: string) {
    let usuarioId = ''
    escribir((db) => {
      const p = propuestoPendiente(db, id)
      const o = oficioObligatorio(db, oficioId)
      if (!o.activo) throw new ApiError('no_permitido', 'Ese oficio está desactivado')
      const choca = oficioConTermino(db, p.texto)
      if (choca && choca.id !== o.id) throw new ApiError('no_permitido', `"${p.texto}" ya lleva a ${choca.nombre}`)
      if (!choca) o.sinonimos.push(p.texto.trim())
      p.estado = 'unido'
      p.oficioId = o.id
      usuarioId = p.usuarioId
      notificar(db, p.usuarioId, { tipo: 'trabajos', titulo: `Tu oficio quedó como ${o.nombre}`, texto: `"${p.texto}" ahora es parte de ${o.nombre}. Ya apareces en las búsquedas.`, ir: { name: 'trabajos-mi-perfil' } }, ahora())
      anotar(db, 'admin', `Oficio "${p.texto}" unido a ${o.nombre}`)
    })
    avisarUsuario(usuarioId)
  },

  rechazarPropuesto(id: string, motivo: string) {
    if (!motivo.trim()) throw new ApiError('datos_invalidos', 'Escribe el motivo')
    let usuarioId = ''
    escribir((db) => {
      const p = propuestoPendiente(db, id)
      p.estado = 'rechazado'
      usuarioId = p.usuarioId
      notificar(db, p.usuarioId, { tipo: 'trabajos', titulo: `No aprobamos "${p.texto}"`, texto: motivo.trim(), ir: { name: 'trabajos-mi-perfil' } }, ahora())
      anotar(db, 'admin', `Oficio "${p.texto}" rechazado (${motivo.trim()})`)
    })
    avisarUsuario(usuarioId)
  },

  // ---------- Entrega 6: CU-88 reportes ----------

  reportesPendientes(): ReporteAgrupado[] {
    const db = leer()
    const grupos = new Map<string, ReporteAgrupado>()
    for (const r of db.reportesTrabajo) {
      if (r.estado !== 'pendiente') continue
      const clave = `${r.objetivo.tipo}:${r.objetivo.id}`
      let g = grupos.get(clave)
      if (!g) {
        const responsable = responsableDe(db, r.objetivo)
        const oculto =
          r.objetivo.tipo === 'publicacion'
            ? Boolean(db.publicaciones.find((p) => p.id === r.objetivo.id)?.oculta)
            : r.objetivo.tipo === 'perfil'
              ? Boolean(db.perfilesTrabajador.find((p) => p.usuarioId === r.objetivo.id)?.oculto)
              : Boolean(db.chatsTrabajo.find((c) => c.id === r.objetivo.id)?.cerradoPorReporte)
        g = { objetivo: r.objetivo, descripcion: describirObjetivo(db, r.objetivo), responsable: db.usuarios.find((u) => u.id === responsable)?.nombre, oculto, reportes: [] }
        grupos.set(clave, g)
      }
      g.reportes.push({ autor: db.usuarios.find((u) => u.id === r.autorId)?.nombre ?? r.autorId, motivo: NOMBRE_MOTIVO_REPORTE[r.motivo], texto: r.texto, en: r.en })
    }
    return copia([...grupos.values()])
  },

  /** CU-88: no había motivo. Vuelve a mostrarse (el chat se abre de nuevo) y el conteo vuelve a cero. */
  descartarReportes(objetivo: ObjetivoReporte) {
    let avisar: string | undefined
    escribir((db) => {
      cerrarReportes(db, objetivo, 'descartado')
      marcarOculto(db, objetivo, false)
      avisar = responsableDe(db, objetivo)
      anotar(db, 'admin', `Reportes descartados: ${describirObjetivo(db, objetivo)}`)
    })
    if (avisar) avisarUsuario(avisar)
    avisarUsuario('_')
  },

  /** CU-88: la publicación se retira; el perfil queda oculto; el chat sigue cerrado. */
  retirarReportado(objetivo: ObjetivoReporte) {
    let avisar: string | undefined
    escribir((db) => {
      cerrarReportes(db, objetivo, 'atendido')
      const t = ahora()
      avisar = responsableDe(db, objetivo)
      if (objetivo.tipo === 'publicacion') {
        const p = db.publicaciones.find((x) => x.id === objetivo.id)
        if (p) {
          p.estado = 'retirada'
          p.motivoCierre = 'retirada'
          p.oculta = true
          notificar(db, avisar, { tipo: 'trabajos', titulo: 'Retiramos tu publicación', texto: 'Revisamos los reportes y no cumple las normas de DomiApp.', ir: { name: 'trabajos-publicacion', params: { id: p.id } } }, t)
        }
      } else if (objetivo.tipo === 'perfil') {
        marcarOculto(db, objetivo, true)
        notificar(db, avisar, { tipo: 'trabajos', titulo: 'Tu perfil de trabajador quedó oculto', texto: 'Revisamos los reportes y no cumple las normas de DomiApp.', ir: { name: 'trabajos-mi-perfil' } }, t)
      }
      anotar(db, 'admin', `Retirado por reportes: ${describirObjetivo(db, objetivo)}`)
    })
    if (avisar) avisarUsuario(avisar)
    avisarUsuario('_')
  },

  /** CU-88: retira lo reportado y suspende la cuenta de quien responde por ello (CU-59). */
  suspenderReportado(objetivo: ObjetivoReporte) {
    const responsable = responsableDe(leer(), objetivo)
    if (!responsable) throw new ApiError('no_permitido', 'Lo publicó un negocio: retíralo en vez de suspender')
    trabajosAdmin.retirarReportado(objetivo)
    admin.suspender(responsable)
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
