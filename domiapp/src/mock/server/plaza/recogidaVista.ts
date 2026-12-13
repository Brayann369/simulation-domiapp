// V10, La Plaza, Fase 5: vista de una solicitud de "Pedir que me lo traigan" (CU-102). Va aparte para
// que la use también el chat de Trabajos sin importar el resto del servidor de La Plaza.
import type { RecogidaPlazaVista } from '@/api/contratos'
import { nombreCorto } from '@/domain/formato'
import { lugarDelVendedor, puedePedirDomicilio } from '@/domain/rules/plaza/mercado'
import type { SolicitudRecogidaPlaza } from '@/domain/types'
import type { DB } from '../../db'

/** RN-88: el comprador recibe "Donde el vendedor" y el punto aproximado; el vendedor, su dirección. */
export function recogidaVista(db: DB, r: SolicitudRecogidaPlaza, usuarioId: string): RecogidaPlazaVista {
  const soyVendedor = r.vendedorId === usuarioId
  const p = db.plazaPublicaciones.find((x) => x.id === r.publicacionId)
  const otroId = soyVendedor ? r.compradorId : r.vendedorId
  const otro = db.usuarios.find((u) => u.id === otroId)
  const foto = p?.medios.slice().sort((a, b) => a.orden - b.orden)[0]
  return {
    id: r.id,
    publicacion: { id: r.publicacionId, titulo: p?.titulo ?? 'Publicación del Mercado', precio: p?.precio, foto: foto?.refMiniatura },
    chatId: r.chatId,
    estado: r.estado,
    motivoRechazo: r.motivoRechazo,
    soyVendedor,
    otro: otro ? nombreCorto(otro.nombre) : 'Vecino',
    origen: r.direccion && lugarDelVendedor(r.direccion, soyVendedor ? 'vendedor' : 'comprador'),
    servicioId: r.servicioId,
    puedePedirDomicilio: !soyVendedor && puedePedirDomicilio(r),
    creadaEn: r.creadaEn,
    respondidaEn: r.respondidaEn,
  }
}
