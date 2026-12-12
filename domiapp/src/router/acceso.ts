// Reglas de acceso por sesión, rol y estado de cuenta. Es una función pura para poder
// reevaluarla cuando el usuario cambia (por ejemplo, cuando el administrador lo aprueba).
import type { RouteLocationNormalized, RouteLocationRaw } from 'vue-router'
import type { Usuario } from '@/domain/types'
import { esCliente, esPrestador } from '@/domain/types'

declare module 'vue-router' {
  interface RouteMeta {
    publica?: boolean
    soloSinSesion?: boolean
    rol?: 'cliente' | 'prestador'
    dev?: boolean
    /** V9: un prestador en revisión también puede abrirla (registrar oficios al crear la cuenta). */
    permitePendiente?: boolean
  }
}

export function inicioDe(u: Usuario): RouteLocationRaw {
  if (u.estadoCuenta === 'suspendida') return { name: 'suspendida' }
  if (esPrestador(u)) return u.estadoCuenta === 'activa' ? { name: 'p-inicio' } : { name: 'p-pendiente' }
  return { name: 'c-inicio' }
}

export function resolverAcceso(to: RouteLocationNormalized, u: Usuario | null): true | RouteLocationRaw {
  if (to.meta.dev) return true
  if (to.meta.publica) return u && to.meta.soloSinSesion ? inicioDe(u) : true
  if (!u) return { name: 'bienvenida' }

  if (u.estadoCuenta === 'suspendida') return to.name === 'suspendida' ? true : { name: 'suspendida' }
  if (to.name === 'suspendida') return inicioDe(u)

  if (esPrestador(u) && u.estadoCuenta !== 'activa')
    return to.name === 'p-pendiente' || to.meta.permitePendiente ? true : { name: 'p-pendiente' }
  if (to.name === 'p-pendiente') return inicioDe(u)

  if (to.meta.rol === 'cliente' && !esCliente(u)) return inicioDe(u)
  if (to.meta.rol === 'prestador' && !esPrestador(u)) return inicioDe(u)
  return true
}
