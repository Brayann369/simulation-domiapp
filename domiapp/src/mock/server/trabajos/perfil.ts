// V9, Trabajos, entrega 2: perfil de trabajador (CU-72, CU-73, CU-74, RN-48, RN-50, RN-54, RN-64).
import type { TrabajosApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG } from '@/domain/config'
import { medianocheDe } from '@/domain/rules/trabajadores'
import { esCliente, esPrestador } from '@/domain/types'
import { leer } from '../../db'
import { ahora } from '../../clock'
import { anotar, avisarUsuario, copia, escribir, estadoEfectivo, red, usuarioDeSesion } from '../util'
import { aplicarOficios, crearAsistido, crearPerfil, miPerfil, perfilDe, perfilObligatorio, validarMunicipios } from './nucleo'

const T = CONFIG.trabajos
const MAXIMO_DESCRIPCION = 500

type MetodosPerfil = Pick<
  TrabajosApi,
  | 'miPerfil'
  | 'registrarOficios'
  | 'actualizarPerfil'
  | 'disponibleHoy'
  | 'enviarSelfieTrabajos'
  | 'registrarAsistido'
  | 'asistidoPendiente'
  | 'confirmarAsistido'
  | 'rechazarAsistido'
>

function noSuspendido(estado: string) {
  if (estado === 'suspendida') throw new ApiError('no_permitido', 'Tu cuenta está suspendida')
}

export const perfilTrabajosMock: MetodosPerfil = {
  async miPerfil() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const p = perfilDe(db, u.id)
    return p ? copia(miPerfil(db, u, p, ahora())) : null
  },

  async registrarOficios(d) {
    await red()
    const r = escribir((db) => {
      const u = usuarioDeSesion(db)
      noSuspendido(estadoEfectivo(u).estadoCuenta)
      const t = ahora()
      const p = crearPerfil(db, u, d, t)
      anotar(db, 'sistema', `${u.nombre} registró sus oficios (Trabajos)`)
      return copia(miPerfil(db, u, p, t))
    })
    return r
  },

  async actualizarPerfil(c) {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      const p = perfilObligatorio(db, u.id)
      const t = ahora()
      if (c.descripcion !== undefined) {
        const texto = c.descripcion.trim()
        if (texto.length > MAXIMO_DESCRIPCION) throw new ApiError('datos_invalidos', `La descripción puede tener hasta ${MAXIMO_DESCRIPCION} letras`)
        p.descripcion = texto || undefined
      }
      if (c.herramientasPropias !== undefined) p.herramientasPropias = c.herramientasPropias
      if (c.tarifaDesde !== undefined) {
        if (c.tarifaDesde !== null && (!Number.isInteger(c.tarifaDesde) || c.tarifaDesde <= 0 || c.tarifaDesde > 10_000_000))
          throw new ApiError('datos_invalidos', 'Revisa la tarifa de referencia')
        p.tarifaDesde = c.tarifaDesde ?? undefined
      }
      if (c.fotos !== undefined) {
        if (c.fotos.length > T.maximoFotosPerfil) throw new ApiError('datos_invalidos', `Puedes subir hasta ${T.maximoFotosPerfil} fotos`)
        p.fotos = [...c.fotos]
      }
      if (c.municipioBaseId !== undefined || c.municipios !== undefined) {
        const base = c.municipioBaseId ?? p.municipioBaseId
        p.municipios = validarMunicipios(db, base, c.municipios ?? p.municipios)
        p.municipioBaseId = base
      }
      if (c.oficios !== undefined) p.oficios = aplicarOficios(db, u.id, c.oficios, t)
      return copia(miPerfil(db, u, p, t))
    })
  },

  async disponibleHoy(activo) {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      const p = perfilObligatorio(db, u.id)
      if (p.estado !== 'activo') throw new ApiError('no_permitido', 'Primero aprueba tu perfil con el código')
      const t = ahora()
      p.disponibleHasta = activo ? medianocheDe(t) : undefined
      return copia(miPerfil(db, u, p, t))
    })
  },

  async enviarSelfieTrabajos(selfie) {
    if (!selfie.startsWith('data:image/')) throw new ApiError('datos_invalidos', 'Falta la selfie')
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      if (!esPrestador(u)) throw new ApiError('no_permitido', 'Los clientes se verifican desde "Verificar identidad"')
      const p = perfilObligatorio(db, u.id)
      const t = ahora()
      p.selfie = { estado: 'pendiente', selfie, enviadaEn: t }
      anotar(db, 'admin', `Selfie para Trabajos por revisar: ${u.nombre}`)
      return copia(miPerfil(db, u, p, t))
    })
  },

  async registrarAsistido(d) {
    await red()
    return escribir((db) => {
      const u = usuarioDeSesion(db)
      noSuspendido(estadoEfectivo(u).estadoCuenta)
      if (esPrestador(u) && u.estadoCuenta !== 'activa') throw new ApiError('no_permitido', 'Podrás registrar a otras personas cuando aprueben tu cuenta')
      const { celular } = crearAsistido(db, d, { usuarioId: u.id }, ahora())
      return { celular }
    })
  },

  async asistidoPendiente() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const p = perfilDe(db, u.id)
    if (!p || p.estado !== 'pendiente_asistido') return null
    const autor = p.asistido?.porUsuarioId ? db.usuarios.find((x) => x.id === p.asistido!.porUsuarioId) : undefined
    return {
      porNombre: autor?.nombre ?? 'El equipo de DomiApp',
      oficios: p.oficios.map((o) => db.oficios.find((x) => x.id === o.oficioId)?.nombre ?? db.oficiosPropuestos.find((x) => x.id === o.propuestoId)?.texto ?? 'Oficio'),
      municipioBase: db.municipios.find((m) => m.id === p.municipioBaseId)?.nombre ?? p.municipioBaseId,
      requierePolitica: esCliente(u) && !u.aceptoPoliticaEn,
    }
  },

  async confirmarAsistido(codigo, aceptaPolitica) {
    await red()
    let id = ''
    const r = escribir((db) => {
      const u = usuarioDeSesion(db)
      id = u.id
      const p = perfilObligatorio(db, u.id)
      if (p.estado !== 'pendiente_asistido') throw new ApiError('no_permitido', 'Tu perfil ya está activo')
      if (!p.asistido?.codigo || p.asistido.codigo !== codigo.trim())
        throw new ApiError('codigo_invalido', 'El código no coincide. Revisa el SMS e inténtalo de nuevo.')
      const t = ahora()
      if (esCliente(u) && !u.aceptoPoliticaEn) {
        if (!aceptaPolitica) throw new ApiError('politica_no_aceptada', 'Debes aceptar la política de tratamiento de datos')
        u.aceptoPoliticaEn = t
      }
      p.estado = 'activo'
      p.asistido = { ...p.asistido, codigo: undefined }
      anotar(db, 'sistema', `${u.nombre} aprobó el perfil de trabajador que le crearon (RN-64)`)
      return copia(miPerfil(db, u, p, t))
    })
    avisarUsuario(id)
    return r
  },

  async rechazarAsistido() {
    await red()
    escribir((db) => {
      const u = usuarioDeSesion(db)
      const p = perfilObligatorio(db, u.id)
      if (p.estado !== 'pendiente_asistido') throw new ApiError('no_permitido', 'Tu perfil ya está activo')
      db.perfilesTrabajador = db.perfilesTrabajador.filter((x) => x !== p)
      anotar(db, 'sistema', `${u.nombre} no aceptó el perfil de trabajador que le crearon`)
    })
  },
}
