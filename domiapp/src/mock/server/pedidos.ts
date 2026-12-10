// V7: CU-36, CU-37, CU-38, CU-39, CU-70. API de pedidos del cliente. La lógica vive en
// pedidosNucleo.ts; aquí se resuelve la sesión, se escribe en la base y se avisa.
import type { PedidosApi, VistaPedido } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import type { Cliente, Pedido } from '@/domain/types'
import { esCliente } from '@/domain/types'
import { leer, type DB } from '../db'
import { ahora } from '../clock'
import { avisarUsuario, escribir, red, usuarioDeSesion } from './util'
import * as P from './pedidosNucleo'

function clienteSesion(db: DB): Cliente {
  const u = usuarioDeSesion(db)
  if (!esCliente(u)) throw new ApiError('no_permitido', 'Solo disponible para clientes')
  return u
}

function delCliente(db: DB, c: Cliente, id: string): Pedido {
  const p = P.pedidoDe(db, id)
  if (p.clienteId !== c.id) throw new ApiError('no_encontrado', 'No encontramos ese pedido')
  return p
}

/** Acción sobre un pedido del cliente de la sesión; devuelve la vista y avisa. */
async function operar(id: string, fn: (db: DB, c: Cliente, t: number) => void): Promise<VistaPedido> {
  await red()
  const r = escribir((db) => {
    const c = clienteSesion(db)
    const t = ahora()
    fn(db, c, t)
    return P.vistaPedido(db, delCliente(db, c, id), t)
  })
  avisarUsuario(r.pedido.clienteId)
  return r
}

export const pedidosMock: PedidosApi = {
  async enviar(datos) {
    await red()
    const r = escribir((db) => {
      const c = clienteSesion(db)
      const t = ahora()
      const p = P.enviarPedido(db, c.id, datos, t)
      return P.vistaPedido(db, p, t)
    })
    avisarUsuario(r.pedido.clienteId)
    return r
  },

  async obtener(id) {
    await red('lectura')
    const db = leer()
    const c = clienteSesion(db)
    return P.vistaPedido(db, delCliente(db, c, id), ahora())
  },

  async mios() {
    await red('lectura')
    const db = leer()
    const c = clienteSesion(db)
    const t = ahora()
    return db.pedidos
      .filter((p) => p.clienteId === c.id)
      .sort((a, b) => b.creadoEn - a.creadoEn)
      .map((p) => P.vistaPedido(db, p, t))
  },

  definirEntrega: (id, destino, formaPago) => operar(id, (db, c, t) => P.definirEntrega(db, c.id, id, destino, formaPago, t)),

  subirComprobante: (id, foto) => operar(id, (db, c, t) => P.subirComprobante(db, c.id, id, foto, t)),

  cancelar: (id) => operar(id, (db, c, t) => P.cancelarPedido(db, c.id, id, t)),

  responderPropuestaRuta: (id, acepta) => operar(id, (db, c, t) => P.responderPropuestaRuta(db, c.id, id, acepta, t)),
}
