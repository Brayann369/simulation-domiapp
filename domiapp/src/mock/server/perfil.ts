import type { PerfilApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { celularSchema, cedulaSchema, correoOpcionalSchema, errorDe, nombreSchema, normalizarPlaca, placaValida } from '@/domain/rules/validacion'
import type { Cliente, Usuario } from '@/domain/types'
import { esCliente } from '@/domain/types'
import { nuevoId, type DB } from '../db'
import { ahora } from '../clock'
import { anotar, avisarUsuario, comoPrestador, copia, escribir, red, usuarioDeSesion } from './util'

function comoCliente(u: Usuario): Cliente {
  if (!esCliente(u)) throw new ApiError('no_permitido', 'Solo disponible para clientes')
  return u
}

/** Aplica el cambio al usuario de la sesión, avisa y devuelve una copia. */
async function cambiar(fn: (u: Usuario, db: DB) => void): Promise<Usuario> {
  await red()
  const u = escribir((db) => {
    const u = usuarioDeSesion(db)
    fn(u, db)
    return copia(u)
  })
  avisarUsuario(u.id)
  return u
}

export const perfilMock: PerfilApi = {
  actualizarDatos(cambios) {
    if (cambios.nombre !== undefined) {
      const e = errorDe(nombreSchema, cambios.nombre)
      if (e) throw new ApiError('datos_invalidos', e)
    }
    if (cambios.correo !== undefined) {
      const e = errorDe(correoOpcionalSchema, cambios.correo)
      if (e) throw new ApiError('datos_invalidos', e)
    }
    return cambiar((u) => {
      if (cambios.nombre !== undefined) u.nombre = cambios.nombre.trim()
      if (cambios.correo !== undefined) u.correo = cambios.correo.trim() || undefined
      if (cambios.foto !== undefined) u.foto = cambios.foto
    })
  },

  guardarDireccion(dir) {
    if (!dir.etiqueta.trim() || !dir.texto.trim())
      throw new ApiError('datos_invalidos', 'Escribe un nombre y la dirección')
    return cambiar((u) => {
      const c = comoCliente(u)
      if (dir.id) {
        const i = c.direcciones.findIndex((d) => d.id === dir.id)
        if (i < 0) throw new ApiError('no_encontrado', 'No encontramos esa dirección')
        // Quien edita sin conocer los adjuntos (formulario del perfil) no los borra; al mover el punto deja de ser aproximado.
        const antes = c.direcciones[i]!
        const movida = antes.punto.lat !== dir.punto.lat || antes.punto.lng !== dir.punto.lng
        c.direcciones[i] = { ...dir, id: dir.id, adjuntos: dir.adjuntos ?? antes.adjuntos, sinPunto: dir.sinPunto ?? (movida ? undefined : antes.sinPunto) }
      } else {
        c.direcciones.push({ ...dir, id: nuevoId('dg') })
      }
    })
  },

  eliminarDireccion(id) {
    return cambiar((u) => {
      const c = comoCliente(u)
      c.direcciones = c.direcciones.filter((d) => d.id !== id)
    })
  },

  guardarContactoConfianza(contacto) {
    if (contacto) {
      const e = errorDe(nombreSchema, contacto.nombre) ?? errorDe(celularSchema, contacto.celular)
      if (e) throw new ApiError('datos_invalidos', e)
    }
    return cambiar((u) => {
      const c = comoCliente(u)
      if (contacto && contacto.celular.replace(/\D/g, '') === c.celular)
        throw new ApiError('datos_invalidos', 'El contacto de confianza debe tener otro celular')
      c.contactoConfianza = contacto
        ? { nombre: contacto.nombre.trim(), celular: contacto.celular.replace(/\D/g, '') }
        : undefined
    })
  },

  solicitarVerificacion({ cedulaFoto, selfie }) {
    if (!cedulaFoto || !selfie)
      throw new ApiError('datos_invalidos', 'Sube la foto de tu cédula y tu selfie')
    return cambiar((u, db) => {
      const c = comoCliente(u)
      if (c.nivel === 'verificado') throw new ApiError('no_permitido', 'Tu cuenta ya está verificada')
      c.verificacion = { estado: 'pendiente', cedulaFoto, selfie, enviadaEn: ahora() }
      anotar(db, 'admin', `Verificación de identidad pendiente: ${c.nombre}`)
    })
  },

  actualizarDocumentos({ cedula, vehiculo, documentos }) {
    if (cedula !== undefined) {
      const e = errorDe(cedulaSchema, cedula)
      if (e) throw new ApiError('datos_invalidos', e)
    }
    if (vehiculo && !placaValida(vehiculo.tipo, vehiculo.placa))
      throw new ApiError('datos_invalidos', 'La placa no tiene un formato válido')
    if (documentos.length === 0 && !cedula && !vehiculo)
      throw new ApiError('datos_invalidos', 'No hay cambios para enviar')
    return cambiar((u, db) => {
      const p = comoPrestador(u)
      if (cedula !== undefined) p.cedula = cedula.replace(/\D/g, '')
      // El formulario aún no pide el tipo de moto: se conserva solo si es la misma.
      if (vehiculo) {
        const misma = vehiculo.tipo === p.vehiculo.tipo && vehiculo.marca === p.vehiculo.marca
        p.vehiculo = { ...vehiculo, placa: normalizarPlaca(vehiculo.placa), porte: misma ? p.vehiculo.porte : undefined }
      }
      for (const d of documentos) {
        const i = p.documentos.findIndex((x) => x.tipo === d.tipo)
        const nuevo = { tipo: d.tipo, foto: d.foto, estado: 'pendiente' as const }
        if (i >= 0) p.documentos[i] = nuevo
        else p.documentos.push(nuevo)
      }
      const quedanRechazados = p.documentos.some((d) => d.estado === 'rechazado')
      if (quedanRechazados)
        throw new ApiError('datos_invalidos', 'Vuelve a subir todos los documentos rechazados')
      p.estadoCuenta = 'pendiente'
      p.motivoRechazo = undefined
      p.registroEnviadoEn = ahora()
      p.disponibilidad = { activo: false }
      anotar(db, 'admin', `${p.nombre} envió cambios a revisión`)
    })
  },
}
