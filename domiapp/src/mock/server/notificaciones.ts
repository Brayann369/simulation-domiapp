// V8: centro de notificaciones de quien tiene la sesión. Las notificaciones las crea el servidor en
// cada evento importante con notificar() (notificar.ts); aquí solo se leen, se marcan y se guardan
// las preferencias de sonido y vibración.
import type { NotificacionesApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { leer } from '../db'
import { avisarUsuario, copia, escribir, red, usuarioDeSesion } from './util'
import { PREFERENCIAS_POR_DEFECTO } from './notificar'

export const notificacionesMock: NotificacionesApi = {
  async listar() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    return copia([...(db.notificaciones?.[u.id] ?? [])].sort((a, b) => b.en - a.en))
  },

  async sinLeer() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    return (db.notificaciones?.[u.id] ?? []).filter((n) => !n.leida).length
  },

  async marcarLeidas(ids) {
    const db = leer()
    const u = usuarioDeSesion(db)
    const lista = db.notificaciones?.[u.id] ?? []
    // Sin nada por marcar no se escribe (así no hay avisos de cambio en bucle).
    if (!lista.some((n) => !n.leida && (!ids || ids.includes(n.id)))) return
    await red()
    escribir((d) => {
      for (const n of d.notificaciones[u.id] ?? []) if (!ids || ids.includes(n.id)) n.leida = true
    })
    avisarUsuario(u.id)
  },

  async preferencias() {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    return { ...PREFERENCIAS_POR_DEFECTO, ...db.preferenciasNotif?.[u.id] }
  },

  async guardarPreferencias(p) {
    if (typeof p?.sonido !== 'boolean' || typeof p?.vibracion !== 'boolean') throw new ApiError('datos_invalidos', 'Preferencias inválidas')
    await red()
    const id = escribir((db) => {
      const u = usuarioDeSesion(db)
      db.preferenciasNotif[u.id] = { sonido: p.sonido, vibracion: p.vibracion }
      return u.id
    })
    avisarUsuario(id)
  },
}
