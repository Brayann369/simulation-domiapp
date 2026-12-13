// V10, La Plaza (Fase 4): verificar cuentas y cambiar roles (CU-110). Solo el administrador.
// Funciones puras.
import type { RolPlaza, VerificacionPlaza } from '@/domain/types'

export const VERIFICACIONES: readonly VerificacionPlaza[] = ['ninguna', 'entidad', 'reportero', 'negocio']
export const ROLES_PLAZA: readonly RolPlaza[] = ['usuario', 'moderador', 'admin']

/**
 * CU-110: error al verificar, o null. La entidad lleva el nombre con el que publica ("Alcaldía de
 * Barbosa"); la insignia de negocio es para negocios (en el simulador, el negocio publica desde PlazaSim).
 */
export function errorVerificar(rolActor: RolPlaza, tipo: VerificacionPlaza, nombre: string | undefined, esNegocio: boolean): string | null {
  if (rolActor !== 'admin') return 'Solo un administrador verifica cuentas'
  if (!VERIFICACIONES.includes(tipo)) return 'Elige el tipo de verificación'
  if (tipo === 'entidad' && !nombre?.trim()) return 'Escribe el nombre de la entidad, como aparecerá en sus noticias'
  if (tipo === 'negocio' && !esNegocio) return 'La insignia de negocio es para negocios'
  if (esNegocio && (tipo === 'entidad' || tipo === 'reportero')) return 'Un negocio solo lleva la insignia de negocio'
  return null
}

/** Sección 3: el administrador asigna moderadores. No se cambia su propio rol, para no quedar sin administrador. */
export function errorCambiarRol(rolActor: RolPlaza, rol: RolPlaza, esElMismo: boolean): string | null {
  if (rolActor !== 'admin') return 'Solo un administrador cambia roles'
  if (!ROLES_PLAZA.includes(rol)) return 'Ese rol no existe'
  if (esElMismo) return 'No puedes cambiar tu propio rol'
  return null
}
