// V7: CU-30, chat persistente cliente ↔ negocio (no se oculta como el del servicio, RN-21). Los
// pedidos llegan como tarjetas (tipo 'pedido'); el bot del negocio responde (mock/bots/negocios.ts).
import type { ChatNegocioApi, ResumenChatNegocio } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import type { Cliente } from '@/domain/types'
import { esCliente } from '@/domain/types'
import { leer, type DB } from '../db'
import { ahora } from '../clock'
import { avisarUsuario, copia, escribir, red, usuarioDeSesion } from './util'
import * as P from './pedidosNucleo'

function clienteSesion(db: DB): Cliente {
  const u = usuarioDeSesion(db)
  if (!esCliente(u)) throw new ApiError('no_permitido', 'Solo disponible para clientes')
  return u
}

export const chatNegocioMock: ChatNegocioApi = {
  async chats() {
    await red('lectura')
    const db = leer()
    const c = clienteSesion(db)
    const porChat = new Map<string, ResumenChatNegocio>()
    for (const m of db.mensajesNegocio) {
      const [negocioId, clienteId] = m.chatId.split(':')
      if (clienteId !== c.id || !negocioId) continue
      const n = db.negocios.find((x) => x.id === negocioId)
      if (!n) continue
      const r = porChat.get(m.chatId) ?? { negocio: { id: n.id, nombre: n.nombre, emoji: n.emoji, color: n.color }, sinLeer: 0 }
      if (!r.ultimo || m.en >= r.ultimo.en) r.ultimo = m
      porChat.set(m.chatId, r)
    }
    for (const [chatId, r] of porChat) r.sinLeer = P.sinLeerCliente(db, chatId)
    return copia([...porChat.values()].sort((a, b) => (b.ultimo?.en ?? 0) - (a.ultimo?.en ?? 0)))
  },

  async mensajes(negocioId) {
    await red('lectura')
    const db = leer()
    const c = clienteSesion(db)
    const n = P.negocioDe(db, negocioId)
    const chatId = P.chatIdDe(n.id, c.id)
    const lista = P.mensajesDeChat(db, chatId)
    // Crea el chat con un saludo del negocio, o marca como leído si había algo nuevo.
    if (!lista.length || P.sinLeerCliente(db, chatId) > 0) {
      return escribir((d) => {
        if (!P.mensajesDeChat(d, chatId).length)
          P.delNegocio(d, { negocioId: n.id, clienteId: c.id }, `¡Hola! Bienvenido a ${n.nombre}. ¿Qué le provoca hoy?`, ahora())
        P.marcarLeidoCliente(d, chatId)
        return copia(P.mensajesDeChat(d, chatId))
      })
    }
    return copia(lista)
  },

  async enviar(negocioId, m) {
    await red()
    const r = escribir((db) => {
      const c = clienteSesion(db)
      return copia(P.enviarAlNegocio(db, c.id, negocioId, m, ahora()))
    })
    avisarUsuario(r.chatId.split(':')[1]!)
    return r
  },
}
