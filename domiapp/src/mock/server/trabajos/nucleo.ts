// V9, Trabajos: piezas comunes del servidor simulado (las usan la API, el administrador y los bots).
// Las cifras del perfil (estrellas, trabajos confirmados, rapidez) no se guardan: salen de los
// acuerdos y los chats (CU-73).
import type {
  DatosRegistroAsistido,
  DatosRegistroOficios,
  EstadoOficioPerfil,
  InsigniaTrabajador,
  MiPerfilTrabajador,
  OficioElegido,
  OficioEnPerfil,
  VistaTrabajador,
} from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG } from '@/domain/config'
import { promedioEstrellas } from '@/domain/rules/acuerdos'
import { errorOficiosElegidos, reconocerOficio } from '@/domain/rules/oficios'
import { disponibleHoy, esNuevo, visibleEnOficio, type EstadoVisibilidad } from '@/domain/rules/trabajadores'
import { celularSchema, errorDe, nombreSchema } from '@/domain/rules/validacion'
import type { Cliente, OficioDeTrabajador, PerfilTrabajador, Usuario } from '@/domain/types'
import { esCliente, esPrestador } from '@/domain/types'
import { nuevoId, type DB } from '../../db'
import { notificar } from '../notificar'
import { anotar, buscarUsuario, estadoEfectivo } from '../util'

const T = CONFIG.trabajos
/** Reseñas que trae la vista pública (las más recientes). */
const RESENAS_EN_VISTA = 10

export function perfilDe(db: DB, usuarioId: string): PerfilTrabajador | undefined {
  return db.perfilesTrabajador.find((p) => p.usuarioId === usuarioId)
}

export function perfilObligatorio(db: DB, usuarioId: string): PerfilTrabajador {
  const p = perfilDe(db, usuarioId)
  if (!p) throw new ApiError('no_encontrado', 'Todavía no tienes perfil de trabajador')
  return p
}

/** RN-50 (decisión 3): el cliente con CU-02 aprobado; el prestador con la selfie aprobada. */
export function verificadoTrabajos(u: Usuario, p: PerfilTrabajador | undefined): boolean {
  return esCliente(u) ? u.nivel === 'verificado' : p?.selfie?.estado === 'aprobada'
}

export function estadoVerificacion(u: Usuario, p: PerfilTrabajador): MiPerfilTrabajador['verificacion'] {
  if (esCliente(u)) {
    const estado = u.nivel === 'verificado' ? 'aprobada' : u.verificacion.estado
    return { tipo: 'cliente', estado, motivoRechazo: u.verificacion.motivoRechazo }
  }
  return { tipo: 'selfie', estado: p.selfie?.estado ?? 'ninguna', motivoRechazo: p.selfie?.motivoRechazo }
}

function estadoVisibilidad(u: Usuario, p: PerfilTrabajador): Omit<EstadoVisibilidad, 'oficioAprobado'> {
  return {
    perfilActivo: p.estado === 'activo',
    cuentaActiva: estadoEfectivo(u).estadoCuenta === 'activa',
    oculto: Boolean(p.oculto),
    verificado: verificadoTrabajos(u, p),
  }
}

/** El oficio de la lista al que corresponde un oficio del perfil ("Otro" aprobado o unido incluido). */
function oficioIdDe(db: DB, o: OficioDeTrabajador): string | undefined {
  if (o.oficioId) return o.oficioId
  const propuesto = db.oficiosPropuestos.find((x) => x.id === o.propuestoId)
  return propuesto && (propuesto.estado === 'aprobado' || propuesto.estado === 'unido') ? propuesto.oficioId : undefined
}

/** Estado de cada oficio en el perfil propio (sin contar lo que es del perfil entero, como la cuenta). */
export function oficiosEnPerfil(db: DB, u: Usuario, p: PerfilTrabajador): OficioEnPerfil[] {
  const verif = estadoVerificacion(u, p)
  return p.oficios.map((o): OficioEnPerfil => {
    const oficioId = oficioIdDe(db, o)
    const oficio = db.oficios.find((x) => x.id === oficioId)
    if (!oficio) {
      const propuesto = db.oficiosPropuestos.find((x) => x.id === o.propuestoId)
      return {
        propuestoId: o.propuestoId,
        nombre: propuesto?.texto ?? 'Oficio',
        anios: o.anios,
        exigeVerificado: false,
        estado: propuesto?.estado === 'rechazado' ? 'otro_rechazado' : 'otro_pendiente',
      }
    }
    let estado: EstadoOficioPerfil = 'visible'
    if (!oficio.activo) estado = 'inactivo'
    else if (oficio.exigeVerificado && verif.estado !== 'aprobada') estado = verif.estado === 'pendiente' ? 'verificacion_en_revision' : 'falta_verificar'
    return { oficioId: oficio.id, propuestoId: o.propuestoId, nombre: oficio.nombre, anios: o.anios, exigeVerificado: oficio.exigeVerificado, estado }
  })
}

/** RN-50: ids de los oficios con los que aparece en búsquedas y recomendaciones. */
export function oficiosVisibles(db: DB, u: Usuario, p: PerfilTrabajador): string[] {
  const e = estadoVisibilidad(u, p)
  return p.oficios.flatMap((o) => {
    const id = oficioIdDe(db, o)
    const oficio = db.oficios.find((x) => x.id === id)
    return oficio && visibleEnOficio({ ...e, oficioAprobado: true }, oficio) ? [oficio.id] : []
  })
}

/** Cifras que calcula el sistema: estrellas, reseñas, trabajos confirmados (RN-60) y rapidez para responder (RN-55). */
export function estadisticas(db: DB, usuarioId: string) {
  const acuerdos = db.acuerdosTrabajo.filter((a) => a.trabajadorId === usuarioId)
  const calificaciones = acuerdos.flatMap((a) => (a.calificaciones.alTrabajador ? [a.calificaciones.alTrabajador] : []))
  return {
    estrellas: promedioEstrellas(calificaciones.map((c) => c.estrellas)),
    totalResenas: calificaciones.length,
    trabajosConfirmados: acuerdos.filter((a) => a.confirmadoEn !== undefined).length,
    respuestaMin: respuestaMediana(db, usuarioId),
  }
}

/** Mediana de minutos entre el primer mensaje del otro y la primera respuesta del trabajador, por chat. */
function respuestaMediana(db: DB, usuarioId: string): number | undefined {
  const tiempos: number[] = []
  // V10: las conversaciones del Mercado de La Plaza no cuentan.
  for (const chat of db.chatsTrabajo.filter((c) => c.trabajadorId === usuarioId && !c.plazaPublicacionId)) {
    const mensajes = db.mensajesTrabajo.filter((m) => m.chatId === chat.id && m.de !== 'sistema').sort((a, b) => a.en - b.en)
    const primero = mensajes.find((m) => m.de !== usuarioId)
    const respuesta = primero && mensajes.find((m) => m.de === usuarioId && m.en >= primero.en)
    if (primero && respuesta) tiempos.push((respuesta.en - primero.en) / 60_000)
  }
  if (!tiempos.length) return undefined
  tiempos.sort((a, b) => a - b)
  const mitad = Math.floor(tiempos.length / 2)
  return Math.round(tiempos.length % 2 ? tiempos[mitad]! : (tiempos[mitad - 1]! + tiempos[mitad]!) / 2)
}

/** "Rosalba P.": primer nombre e inicial del primer apellido (reseñas públicas). */
export function nombreAutor(nombre: string): string {
  const partes = nombre.trim().split(/\s+/)
  const apellido = partes.length > 2 ? partes[partes.length - 2] : partes[1]
  return apellido ? `${partes[0]} ${apellido[0]}.` : partes[0]!
}

/** Nombre público del trabajador: nombre y primer apellido. */
function nombrePublico(nombre: string): string {
  const partes = nombre.trim().split(/\s+/)
  return partes.length > 2 ? `${partes[0]} ${partes[partes.length - 2]}` : partes.join(' ')
}

const nombreMunicipio = (db: DB, id: string) => db.municipios.find((m) => m.id === id)?.nombre ?? id

/** CU-76: el perfil como lo ven los demás. Sin celular (RN-51). */
export function vistaTrabajador(db: DB, u: Usuario, p: PerfilTrabajador, t: number): VistaTrabajador {
  const stats = estadisticas(db, u.id)
  const visibles = oficiosVisibles(db, u, p)
  const insignias: InsigniaTrabajador[] = []
  if (verificadoTrabajos(u, p)) insignias.push('verificado')
  if (esNuevo(stats.trabajosConfirmados)) insignias.push('nuevo')
  if (disponibleHoy(p.disponibleHasta, t)) insignias.push('disponible_hoy')
  const resenas = db.acuerdosTrabajo
    .filter((a) => a.trabajadorId === u.id && a.calificaciones.alTrabajador)
    .sort((a, b) => b.calificaciones.alTrabajador!.en - a.calificaciones.alTrabajador!.en)
    .slice(0, RESENAS_EN_VISTA)
    .map((a) => {
      const c = a.calificaciones.alTrabajador!
      const autor = a.contratante.tipo === 'negocio' ? (db.negocios.find((n) => n.id === a.contratante.id)?.nombre ?? 'Un negocio') : nombreAutor(db.usuarios.find((x) => x.id === a.contratante.id)?.nombre ?? 'Usuario')
      return { autor, estrellas: c.estrellas, etiquetas: c.etiquetas, texto: c.resena, respuesta: c.respuesta?.texto, en: c.en }
    })
  return {
    usuarioId: u.id,
    nombre: nombrePublico(u.nombre),
    foto: u.foto,
    oficios: p.oficios.flatMap((o) => {
      const id = oficioIdDe(db, o)
      const oficio = id && visibles.includes(id) ? db.oficios.find((x) => x.id === id) : undefined
      return oficio ? [{ oficioId: oficio.id, nombre: oficio.nombre, anios: o.anios }] : []
    }),
    municipioBase: { id: p.municipioBaseId, nombre: nombreMunicipio(db, p.municipioBaseId) },
    municipios: p.municipios.map((id) => ({ id, nombre: nombreMunicipio(db, id) })),
    descripcion: p.descripcion,
    herramientasPropias: p.herramientasPropias,
    tarifaDesde: p.tarifaDesde,
    fotos: p.fotos,
    ...stats,
    insignias,
    resenas,
  }
}

/** CU-73: el perfil propio con el estado de cada oficio y lo que falta para aparecer. */
export function miPerfil(db: DB, u: Usuario, p: PerfilTrabajador, t: number): MiPerfilTrabajador {
  const oficios = oficiosEnPerfil(db, u, p)
  const e = estadoVisibilidad(u, p)
  const visible = oficiosVisibles(db, u, p).length > 0
  let motivoNoVisible: string | undefined
  if (!visible) {
    if (!e.perfilActivo) motivoNoVisible = 'Tu perfil se activa cuando lo apruebes con el código que te llegó por SMS.'
    else if (!e.cuentaActiva) motivoNoVisible = esPrestador(u) && u.estadoCuenta === 'pendiente' ? 'Aparecerás cuando aprueben tu cuenta de prestador.' : 'Tu cuenta no está activa.'
    else if (e.oculto) motivoNoVisible = 'Tu perfil está en revisión por reportes de otros usuarios.'
    else if (oficios.some((o) => o.estado === 'falta_verificar')) motivoNoVisible = 'Para aparecer en estos oficios necesitas verificar tu identidad.'
    else if (oficios.some((o) => o.estado === 'verificacion_en_revision')) motivoNoVisible = 'Estamos revisando tu verificación. Aparecerás cuando la aprueben.'
    else if (oficios.some((o) => o.estado === 'otro_pendiente')) motivoNoVisible = 'Estamos revisando el oficio que escribiste.'
    else motivoNoVisible = 'Agrega un oficio de la lista para aparecer en búsquedas.'
  }
  const { asistido, ...resto } = p
  // El código del registro asistido nunca viaja a la app.
  const perfil = asistido ? { ...resto, asistido: { ...asistido, codigo: undefined } } : resto
  return {
    perfil,
    oficios,
    verificacion: estadoVerificacion(u, p),
    visible,
    motivoNoVisible,
    disponibleHoy: disponibleHoy(p.disponibleHasta, t),
    publico: vistaTrabajador(db, u, p, t),
  }
}

function invalido(mensaje: string): never {
  throw new ApiError('datos_invalidos', mensaje)
}

/** Municipios válidos: el base existe y los otros no lo repiten. */
export function validarMunicipios(db: DB, base: string, otros: readonly string[]): string[] {
  if (!db.municipios.some((m) => m.id === base)) invalido('Elige tu municipio')
  const lista = [...new Set(otros)].filter((m) => m !== base)
  if (lista.some((m) => !db.municipios.some((x) => x.id === m))) invalido('Hay un municipio que no conocemos')
  return lista
}

/**
 * RN-48: valida los oficios elegidos y los convierte en los del perfil. Un "Otro" que la lista ya
 * reconoce ("maestro") se guarda como ese oficio; los demás quedan pendientes para el administrador.
 */
export function aplicarOficios(db: DB, usuarioId: string, elegidos: readonly OficioElegido[], t: number): OficioDeTrabajador[] {
  const convertidos = elegidos.map((e) => {
    if (e.propuesto && !e.oficioId && !e.propuestoId) {
      const reconocido = reconocerOficio(e.propuesto, db.oficios)
      if (reconocido) return { ...e, oficioId: reconocido.id, propuesto: undefined }
    }
    return e
  })
  const error = errorOficiosElegidos(convertidos.map((e) => ({ oficioId: e.oficioId, propuesto: e.propuestoId ? `#${e.propuestoId}` : e.propuesto })))
  if (error) invalido(error)
  for (const e of convertidos) {
    if (!Number.isInteger(e.anios) || e.anios < 0 || e.anios > 60) invalido('Revisa los años de experiencia')
    if (e.oficioId && !db.oficios.some((o) => o.id === e.oficioId && o.activo)) invalido('Ese oficio ya no está en la lista')
    if (e.propuestoId && !db.oficiosPropuestos.some((o) => o.id === e.propuestoId && o.usuarioId === usuarioId)) invalido('Ese oficio no es tuyo')
  }
  return convertidos.map((e): OficioDeTrabajador => {
    if (e.oficioId) return { oficioId: e.oficioId, anios: e.anios }
    if (e.propuestoId) return { propuestoId: e.propuestoId, anios: e.anios }
    const texto = e.propuesto!.trim().slice(0, 60)
    const id = nuevoId('op')
    db.oficiosPropuestos.push({ id, texto, usuarioId, en: t, estado: 'pendiente' })
    anotar(db, 'admin', `Oficio nuevo para revisar: "${texto}"`)
    return { propuestoId: id, anios: e.anios }
  })
}

/** CU-72: crea el perfil (activo, o pendiente si lo creó otra persona). */
export function crearPerfil(db: DB, u: Usuario, d: DatosRegistroOficios, t: number, asistido?: PerfilTrabajador['asistido']): PerfilTrabajador {
  if (!d.mayorDeEdad) invalido(`Para registrar un oficio debes ser mayor de ${T.edadMinima} años`)
  if (perfilDe(db, u.id)) throw new ApiError('no_permitido', asistido ? 'Esa persona ya tiene perfil de trabajador' : 'Ya tienes perfil de trabajador')
  const municipios = validarMunicipios(db, d.municipioBaseId, d.municipios)
  const perfil: PerfilTrabajador = {
    usuarioId: u.id,
    estado: asistido ? 'pendiente_asistido' : 'activo',
    oficios: aplicarOficios(db, u.id, d.oficios, t),
    municipioBaseId: d.municipioBaseId,
    municipios,
    fotos: [],
    mayorDeEdadEn: t,
    creadoEn: t,
    asistido,
  }
  db.perfilesTrabajador.push(perfil)
  return perfil
}

/**
 * RN-64 y S2: perfil creado por un familiar, un domiciliario o el administrador. Si el celular no
 * tiene cuenta se crea una de cliente básico, que acepta la política al aprobar. El código llega
 * por SMS (en la simulación, a la bitácora).
 */
export function crearAsistido(db: DB, d: DatosRegistroAsistido, por: { usuarioId?: string; administrador?: boolean }, t: number): { celular: string; codigo: string } {
  const errorNombre = errorDe(nombreSchema, d.nombre)
  if (errorNombre) invalido(errorNombre)
  const cel = celularSchema.safeParse(d.celular)
  if (!cel.success) throw new ApiError('celular_invalido', cel.error.issues[0]!.message)
  const celular = cel.data
  const autor = por.usuarioId ? buscarUsuario(db, por.usuarioId) : undefined
  if (autor?.celular === celular) invalido('Para tu propio perfil usa "Además tengo un oficio"')
  let u = db.usuarios.find((x) => x.celular === celular)
  if (u && perfilDe(db, u.id)) throw new ApiError('no_permitido', 'Esa persona ya tiene perfil de trabajador')
  if (!u) {
    const nuevo: Cliente = {
      id: nuevoId('c'),
      rol: 'cliente',
      nombre: d.nombre.trim(),
      celular,
      celularVerificado: true,
      municipioId: d.municipioBaseId,
      estadoCuenta: 'activa',
      creadoEn: t,
      calificacion: 0,
      totalCalificaciones: 0,
      nivel: 'basico',
      verificacion: { estado: 'ninguna' },
      // 0 = todavía no aceptó la política (la acepta al aprobar el perfil).
      aceptoPoliticaEn: 0,
      direcciones: [],
      bloqueados: [],
      favoritos: [],
    }
    db.usuarios.push(nuevo)
    u = nuevo
  }
  const codigo = String(Math.floor(Math.random() * 1_000_000)).padStart(CONFIG.otp.longitud, '0')
  crearPerfil(db, u, d, t, { porUsuarioId: por.usuarioId, porAdministrador: por.administrador, en: t, codigo })
  const quien = autor?.nombre ?? 'El equipo de DomiApp'
  anotar(db, 'sms', `SMS a ${celular}: ${quien} creó tu perfil de trabajador en DomiApp. Para activarlo, entra a la app con este número y pon el código ${codigo}`)
  notificar(db, u.id, { tipo: 'trabajos', titulo: 'Te crearon un perfil de trabajador', texto: `${quien} lo creó. Apruébalo con el código que te llegó por SMS.`, ir: { name: 'trabajos-mi-perfil' } }, t)
  return { celular, codigo }
}
