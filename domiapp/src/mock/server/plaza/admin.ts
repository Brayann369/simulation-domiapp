// V10, La Plaza: acciones del panel PlazaSim (`/sim`). El simulador actúa como el moderador o el
// administrador sembrados, con las mismas funciones que usa la API (P13, sección 2: "Panel web de
// administración → PlazaSim").
import type { PublicacionPlazaVista } from '@/api/contratos'
import { esModerador } from '@/domain/rules/plaza/niveles'
import { leer } from '../../db'
import { ahora } from '../../clock'
import { copia, escribir } from '../util'
import { aprobarPublicacion, pendientesDe, rechazarPublicacion } from './moderacion'
import { vista } from './nucleo'

export interface ModeradorPlaza {
  id: string
  nombre: string
  rol: 'moderador' | 'admin'
}

export const plazaAdmin = {
  /** Cuentas con rol de moderador o administrador en La Plaza (administradores primero). */
  moderadores(): ModeradorPlaza[] {
    const db = leer()
    return db.plazaPerfiles
      .filter((p) => p.autor.tipo === 'usuario' && esModerador(p))
      .map((p) => ({ id: p.autor.id, nombre: db.usuarios.find((u) => u.id === p.autor.id)?.nombre ?? p.autor.id, rol: p.rol as ModeradorPlaza['rol'] }))
      .sort((a, b) => (a.rol === b.rol ? a.nombre.localeCompare(b.nombre) : a.rol === 'admin' ? -1 : 1))
  },

  /** CU-105: cola de pendientes de todos los municipios, la más antigua primero. */
  pendientes(): PublicacionPlazaVista[] {
    const db = leer()
    const t = ahora()
    return copia(pendientesDe(db).map((p) => vista(db, p, { moderador: true }, t)))
  },

  aprobar(publicacionId: string, moderadorId: string) {
    escribir((db) => aprobarPublicacion(db, publicacionId, moderadorId, ahora()))
  },

  rechazar(publicacionId: string, motivo: string, moderadorId: string) {
    escribir((db) => rechazarPublicacion(db, publicacionId, motivo, moderadorId, ahora()))
  },
}
