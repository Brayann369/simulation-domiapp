import type {
  AuthApi,
  CuentaDemo,
  DatosRegistroCliente,
  DatosRegistroPrestador,
  EstadoSesion,
} from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG, DOCUMENTOS_PRESTADOR, TIEMPO, VEHICULOS_POR_TIPO } from '@/domain/config'
import {
  celularSchema,
  cedulaSchema,
  correoOpcionalSchema,
  errorDe,
  nombreSchema,
  normalizarPlaca,
  placaValida,
} from '@/domain/rules/validacion'
import type { Cliente, Prestador, Sesion, Usuario } from '@/domain/types'
import { esPrestador } from '@/domain/types'
import { deviceId, guardarSesion, leerSesionGuardada } from '@/platform/storage'
import { CUENTAS_DEMO, CUENTAS_SOCIALES } from '../seed'
import { leer, nuevoId, type DB } from '../db'
import { ahora } from '../clock'
import { emitir } from '../bus'
import { marcarPresente, quitarPresencia } from '../presencia'
import { anotar, buscarUsuario, copia, escribir, estadoEfectivo, red } from './util'

const VIGENCIA_VERIFICACION = 15 * TIEMPO.MIN

function limpiarCelular(celular: string): string {
  const r = celularSchema.safeParse(celular)
  if (!r.success) throw new ApiError('celular_invalido', r.error.issues[0]!.message)
  return r.data
}

function verificadoReciente(db: DB, celular: string): boolean {
  const otp = db.otps[celular]
  return Boolean(otp?.verificadoEn && ahora() - otp.verificadoEn < VIGENCIA_VERIFICACION)
}

/** Abre sesión en este "teléfono". Un prestador solo puede tenerla en uno (RN-40). */
function abrirSesion(db: DB, u: Usuario): Sesion {
  const sesion: Sesion = { usuarioId: u.id, rol: u.rol, deviceId: deviceId(), iniciadaEn: ahora() }
  if (esPrestador(u)) {
    const anterior = db.sesiones[u.id]
    if (anterior && anterior !== sesion.deviceId) {
      emitir({
        tipo: 'sesion:cerrada',
        usuarioId: u.id,
        deviceId: anterior,
        motivo: 'Tu cuenta se abrió en otro celular, así que cerramos la sesión aquí.',
      })
      anotar(db, 'sesion', `${u.nombre} entró desde otro celular; se cerró la sesión anterior`)
    }
    db.sesiones[u.id] = sesion.deviceId
  }
  anotar(db, 'sesion', `${u.nombre} inició sesión (${sesion.deviceId})`)
  guardarSesion(sesion)
  marcarPresente(u.id)
  return sesion
}

function validar(errores: (string | null)[]): void {
  const e = errores.find(Boolean)
  if (e) throw new ApiError('datos_invalidos', e)
}

export const authMock: AuthApi = {
  async enviarCodigo(celular) {
    const c = limpiarCelular(celular)
    await red()
    return escribir((db) => {
      const previo = db.otps[c]
      const t = ahora()
      if (previo && t - previo.enviadoEn < CONFIG.otp.reenviarTrasSeg * 1000) {
        throw new ApiError('espera_reenvio', 'Espera unos segundos antes de pedir otro código')
      }
      const codigo = String(Math.floor(Math.random() * 1_000_000)).padStart(CONFIG.otp.longitud, '0')
      db.otps[c] = { codigo, enviadoEn: t, expira: t + CONFIG.otp.vigenciaMs }
      anotar(db, 'sms', `SMS a ${c}: código ${codigo}`)
      emitir({ tipo: 'sms', deviceId: deviceId(), celular: c, codigo })
      return { reenviarEn: t + CONFIG.otp.reenviarTrasSeg * 1000 }
    })
  },

  async verificarCodigo(celular, codigo) {
    const c = limpiarCelular(celular)
    await red()
    escribir((db) => {
      const otp = db.otps[c]
      if (!otp || otp.codigo !== codigo.trim())
        throw new ApiError('codigo_invalido', 'El código no coincide. Revísalo e inténtalo de nuevo.')
      if (otp.expira < ahora()) throw new ApiError('codigo_vencido', 'El código venció. Pide uno nuevo.')
      otp.verificadoEn = ahora()
    })
  },

  async existeCelular(celular) {
    const c = limpiarCelular(celular)
    await red('lectura')
    const u = leer().usuarios.find((x) => x.celular === c)
    return { existe: Boolean(u), rol: u?.rol }
  },

  async registrarCliente(datos: DatosRegistroCliente) {
    const c = limpiarCelular(datos.celular)
    validar([errorDe(nombreSchema, datos.nombre), errorDe(correoOpcionalSchema, datos.correo ?? '')])
    if (!datos.aceptaPolitica)
      throw new ApiError('politica_no_aceptada', 'Debes aceptar la política de tratamiento de datos')
    await red()
    return escribir((db) => {
      if (!verificadoReciente(db, c))
        throw new ApiError('celular_no_verificado', 'Primero verifica tu celular con el código')
      if (db.usuarios.some((u) => u.celular === c))
        throw new ApiError('celular_registrado', 'Ese celular ya tiene una cuenta. Inicia sesión.')
      const t = ahora()
      const cliente: Cliente = {
        id: nuevoId('c'),
        rol: 'cliente',
        nombre: datos.nombre.trim(),
        celular: c,
        celularVerificado: true,
        correo: datos.correo?.trim() || undefined,
        municipioId: 'barbosa',
        estadoCuenta: 'activa',
        creadoEn: t,
        calificacion: 0,
        totalCalificaciones: 0,
        social: datos.social ? { [datos.social.proveedor]: datos.social.cuenta } : undefined,
        nivel: 'basico',
        verificacion: { estado: 'ninguna' },
        aceptoPoliticaEn: t,
        direcciones: [],
        bloqueados: [],
        favoritos: [],
      }
      db.usuarios.push(cliente)
      anotar(db, 'sistema', `Nuevo cliente: ${cliente.nombre}`)
      return abrirSesion(db, cliente)
    })
  },

  async registrarPrestador(datos: DatosRegistroPrestador) {
    const c = limpiarCelular(datos.celular)
    validar([
      errorDe(nombreSchema, datos.nombre),
      errorDe(cedulaSchema, datos.cedula),
      errorDe(correoOpcionalSchema, datos.correo ?? ''),
      (VEHICULOS_POR_TIPO[datos.tipo] as readonly string[]).includes(datos.vehiculo.tipo)
        ? null
        : 'Ese vehículo no corresponde al tipo de prestador',
      placaValida(datos.vehiculo.tipo, datos.vehiculo.placa) ? null : 'La placa no tiene un formato válido',
      datos.foto ? null : 'Falta tu foto de perfil',
      ...DOCUMENTOS_PRESTADOR.map((t) =>
        datos.documentos.some((d) => d.tipo === t && d.foto) ? null : 'Faltan documentos por subir',
      ),
    ])
    await red()
    return escribir((db) => {
      if (!verificadoReciente(db, c))
        throw new ApiError('celular_no_verificado', 'Primero verifica tu celular con el código')
      if (db.usuarios.some((u) => u.celular === c))
        throw new ApiError('celular_registrado', 'Ese celular ya tiene una cuenta. Inicia sesión.')
      const t = ahora()
      const barbosa = db.municipios[0]!
      const p: Prestador = {
        id: nuevoId(datos.tipo === 'domiciliario' ? 'p' : 'k'),
        rol: datos.tipo,
        nombre: datos.nombre.trim(),
        celular: c,
        celularVerificado: true,
        correo: datos.correo?.trim() || undefined,
        foto: datos.foto,
        municipioId: 'barbosa',
        estadoCuenta: 'pendiente',
        creadoEn: t,
        calificacion: 0,
        totalCalificaciones: 0,
        cedula: datos.cedula.replace(/\D/g, ''),
        vehiculo: { ...datos.vehiculo, placa: normalizarPlaca(datos.vehiculo.placa) },
        documentos: datos.documentos.map((d) => ({ tipo: d.tipo, foto: d.foto, estado: 'pendiente' })),
        responsable: false,
        totalServicios: 0,
        ubicacion: barbosa.centro,
        disponibilidad: { activo: false },
        registroEnviadoEn: t,
        retardo: { minutos: 0 },
        rechazos: { dia: '', cantidad: 0 },
      }
      db.usuarios.push(p)
      anotar(db, 'admin', `Registro pendiente de revisión: ${p.nombre} (${p.rol === 'domiciliario' ? 'domiciliario' : 'conductor de carga'})`)
      return abrirSesion(db, p)
    })
  },

  async iniciarSesion(celular) {
    const c = limpiarCelular(celular)
    await red()
    return escribir((db) => {
      if (!verificadoReciente(db, c))
        throw new ApiError('celular_no_verificado', 'Primero verifica tu celular con el código')
      const u = db.usuarios.find((x) => x.celular === c)
      if (!u) throw new ApiError('no_registrado', 'No hay una cuenta con ese celular. Regístrate.')
      return abrirSesion(db, u)
    })
  },

  async iniciarSesionSocial(proveedor, cuenta) {
    await red()
    return escribir((db) => {
      const u = db.usuarios.find((x) => x.social?.[proveedor] === cuenta)
      if (u && u.celularVerificado) return { tipo: 'sesion' as const, sesion: abrirSesion(db, u) }
      const datos = CUENTAS_SOCIALES[proveedor].find((x) => x.id === cuenta)
      return { tipo: 'requiere_registro' as const, nombre: datos?.nombre ?? '', cuenta, proveedor }
    })
  },

  async cuentasSociales(proveedor) {
    await red('lectura')
    return CUENTAS_SOCIALES[proveedor]
  },

  async cuentasDemo() {
    await red('lectura')
    const db = leer()
    return CUENTAS_DEMO.map((c): CuentaDemo => {
      const u = buscarUsuario(db, c.usuarioId)
      return { ...c, nombre: u.nombre, rol: u.rol }
    })
  },

  async entrarComoDemo(usuarioId) {
    await red()
    return escribir((db) => abrirSesion(db, buscarUsuario(db, usuarioId)))
  },

  async cerrarSesion() {
    const s = leerSesionGuardada<Sesion>()
    guardarSesion(null)
    if (!s) return
    quitarPresencia(s.usuarioId)
    await red()
    escribir((db) => {
      if (db.sesiones[s.usuarioId] === s.deviceId) delete db.sesiones[s.usuarioId]
      anotar(db, 'sesion', `Cierre de sesión (${s.deviceId})`)
    })
  },

  estadoSesion(): EstadoSesion {
    const s = leerSesionGuardada<Sesion>()
    if (!s) return { sesion: null, cerradaPorOtroCelular: false }
    const db = leer()
    const u = db.usuarios.find((x) => x.id === s.usuarioId)
    if (!u || s.deviceId !== deviceId()) {
      guardarSesion(null)
      return { sesion: null, cerradaPorOtroCelular: false }
    }
    if (esPrestador(u) && db.sesiones[u.id] !== s.deviceId) {
      guardarSesion(null)
      return { sesion: null, cerradaPorOtroCelular: true }
    }
    return { sesion: s, cerradaPorOtroCelular: false }
  },

  async usuarioActual() {
    const { sesion } = authMock.estadoSesion()
    if (!sesion) return null
    const u = leer().usuarios.find((x) => x.id === sesion.usuarioId)
    return u ? copia(estadoEfectivo(u)) : null
  },
}
