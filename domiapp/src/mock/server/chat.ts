// CU-28: chat temporal del servicio (RN-21). Se oculta al terminar el servicio, salvo que
// atención al cliente lo reabra por un reclamo (CU-31, V8).
import type { ChatApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { leer } from '../db'
import { ahora } from '../clock'
import { avisarUsuario, copia, escribir, red, usuarioDeSesion } from './util'
import * as N from './nucleo'
import { chatAbierto } from './moderacionNucleo'

export const chatMock: ChatApi = {
  async mensajes(servicioId) {
    await red('lectura')
    const db = leer()
    const u = usuarioDeSesion(db)
    const s = N.servicioDe(db, servicioId)
    const lado = N.ladoDe(s, u.id)
    if (!chatAbierto(db, s)) throw new ApiError('no_permitido', 'El chat de este servicio ya no está disponible')
    const lista = copia(N.mensajesPara(db, s.id, u.id))
    // Solo se escribe (y se avisa) si había algo sin leer: así el chat no se recarga en bucle.
    if (N.sinLeer(db, s, lado, u.id) > 0) {
      escribir((d) => {
        const sx = N.servicioDe(d, servicioId)
        N.marcarLeido(d, sx, lado)
      })
    }
    return lista
  },

  async enviar(servicioId, m) {
    await red()
    let ids: string[] = []
    const r = escribir((db) => {
      const u = usuarioDeSesion(db)
      const s = N.servicioDe(db, servicioId)
      if (!chatAbierto(db, s)) throw new ApiError('no_permitido', 'El chat de este servicio ya no está disponible')
      ids = N.interesados(s)
      return copia(N.enviarMensaje(db, s, u.id, m, ahora()))
    })
    ids.forEach(avisarUsuario)
    return r
  },
}
