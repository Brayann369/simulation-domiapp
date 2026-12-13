// V10, La Plaza: acciones del panel PlazaSim (`/sim`). El simulador actúa como el moderador o el
// administrador sembrados, con las mismas funciones que usa la API (P13, sección 2: "Panel web de
// administración → PlazaSim").
import type { PublicacionPlazaVista } from '@/api/contratos'
import { esModerador } from '@/domain/rules/plaza/niveles'
import { leer } from '../../db'
import { ahora } from '../../clock'
import { copia, escribir } from '../util'
import { aprobarPublicacion, pendientesDe, rechazarPublicacion } from './moderacion'
import { autorUsuario, vista } from './nucleo'
import { comentarComo } from './interaccion'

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

  /** Fase 2: publicadas, la más reciente primero (para "Un vecino comenta"). */
  publicadas(): { id: string; texto: string; autorId?: string }[] {
    return leer()
      .plazaPublicaciones.filter((p) => p.estado === 'publicada')
      .sort((a, b) => (b.publicadaEn ?? 0) - (a.publicadaEn ?? 0))
      .map((p) => ({ id: p.id, texto: p.titulo ?? p.texto, autorId: p.autor.tipo === 'usuario' ? p.autor.id : undefined }))
  },

  /** Fase 2 (CU-98, CU-114): un vecino bot comenta; si es la de una cuenta demo, le llega el aviso. */
  vecinoComenta(publicacionId: string): string {
    return escribir((db) => {
      const pub = db.plazaPublicaciones.find((p) => p.id === publicacionId)
      const autorId = pub?.autor.tipo === 'usuario' ? pub.autor.id : undefined
      const vecinos = VECINOS.filter((id) => id !== autorId && db.usuarios.some((u) => u.id === id))
      const vecino = vecinos[Math.floor(Math.random() * vecinos.length)]!
      const texto = COMENTARIOS_VECINO[Math.floor(Math.random() * COMENTARIOS_VECINO.length)]!
      comentarComo(db, autorUsuario(vecino), publicacionId, texto, undefined, ahora())
      return db.usuarios.find((u) => u.id === vecino)?.nombre ?? vecino
    })
  },
}

const VECINOS = ['c-bot-1', 'c-bot-2', 'c-bot-3', 'c-bot-4', 'c-bot-5', 'c-bot-6', 'c-bot-7', 'c-bot-8']
const COMENTARIOS_VECINO = ['Gracias por avisar.', '¿Dónde queda exactamente?', 'Compartido con mi familia.', 'Qué buena noticia para el pueblo.', '¿Todavía está disponible?']
