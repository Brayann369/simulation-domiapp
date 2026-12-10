// V7: CU-35, CU-55, CU-56, CU-69, CU-71. Negocios que ve el cliente con las reglas de visibilidad
// de RN-38 / RN-43: los de su municipio, y los de otros municipios solo si tienen una ruta
// compartida abierta hacia el suyo. `abierto` sale del horario y del reloj simulado.
import type { DetalleNegocio, NegociosApi, ResumenNegocio } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import type { Cliente, Negocio } from '@/domain/types'
import { esCliente } from '@/domain/types'
import { leer, type DB } from '../db'
import { ahora } from '../clock'
import { avisarUsuario, copia, escribir, red, usuarioDeSesion } from './util'
import * as P from './pedidosNucleo'

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function clienteSesion(db: DB): Cliente {
  const u = usuarioDeSesion(db)
  if (!esCliente(u)) throw new ApiError('no_permitido', 'Solo disponible para clientes')
  return u
}

/** RN-38: ¿el cliente puede ver (y pedirle) a este negocio? */
function visible(db: DB, n: Negocio, c: Cliente, t: number): boolean {
  return n.municipioId === c.municipioId || P.rutasAbiertasHacia(db, c.municipioId, t).some((r) => r.negocioId === n.id)
}

function coincideTexto(db: DB, n: Negocio, q: string): boolean {
  if (!q) return true
  const productos = db.productos.filter((p) => p.negocioId === n.id).map((p) => p.nombre)
  return sinTildes([n.nombre, n.descripcion, ...n.categorias, ...productos].join(' ')).includes(q)
}

export const negociosMock: NegociosApi = {
  async categorias() {
    await red('lectura')
    return [...new Set(leer().negocios.flatMap((n) => n.categorias))].sort((a, b) => a.localeCompare(b, 'es'))
  },

  async listar(f) {
    await red('lectura')
    const db = leer()
    const c = clienteSesion(db)
    const t = ahora()
    const propio = f.alcance === 'mi_municipio' || (f.alcance === 'otro_municipio' && f.municipioId === c.municipioId)
    const q = sinTildes(f.texto?.trim() ?? '')
    const cats = f.categorias ?? []
    let lista = db.negocios.filter((n) => {
      if (propio) return n.municipioId === c.municipioId
      if (n.municipioId === c.municipioId) return false
      if (f.alcance === 'otro_municipio' && f.municipioId && n.municipioId !== f.municipioId) return false
      return visible(db, n, c, t)
    })
    lista = lista.filter((n) => (!cats.length || n.categorias.some((x) => cats.includes(x))) && coincideTexto(db, n, q))
    const resumenes = lista.map((n) => P.resumenNegocio(db, n, c, t))
    return resumenes.sort((a, b) =>
      f.alcance === 'cercanos'
        ? (a.distanciaKm ?? 0) - (b.distanciaKm ?? 0)
        : Number(b.abierto) - Number(a.abierto) || b.negocio.calificacion - a.negocio.calificacion,
    )
  },

  async obtener(id) {
    await red('lectura')
    const db = leer()
    const c = clienteSesion(db)
    const t = ahora()
    const n = P.negocioDe(db, id)
    const resumen = P.resumenNegocio(db, n, c, t)
    const propio = n.municipioId === c.municipioId
    const rutas = P.rutasAbiertasHacia(db, c.municipioId, t).filter((r) => r.negocioId === n.id)
    // También las rutas cerradas donde el cliente tiene su pedido (para seguir la negociación).
    for (const r of db.rutas) {
      if (r.negocioId === n.id && !rutas.includes(r) && P.pedidosVivos(db, r).some((p) => p.clienteId === c.id && !P.pedidoTerminado(p))) rutas.push(r)
    }
    const conCupo = rutas.some((r) => r.estado === 'abierta' && P.rutaVista(db, r).cuposLibres > 0)
    let motivoNoPedir: string | undefined
    if (propio && !resumen.abierto) motivoNoPedir = `Está cerrado. Abre a las ${P.horaTexto(n.abre)}`
    if (!propio && !conCupo)
      motivoNoPedir = `${n.nombre} es de ${P.nombreMunicipio(db, n.municipioId)} y no tiene rutas abiertas con cupo hacia ${P.nombreMunicipio(db, c.municipioId)}`
    const detalle: DetalleNegocio = {
      ...resumen,
      productos: copia(db.productos.filter((p) => p.negocioId === n.id)),
      resenas: copia(db.resenas.filter((r) => r.negocioId === n.id).sort((a, b) => b.en - a.en)),
      rutas: rutas.sort((a, b) => a.saleEn - b.saleEn).map((r) => P.rutaVista(db, r, c.id)),
      puedePedir: !motivoNoPedir,
      motivoNoPedir,
    }
    return detalle
  },

  async marcarFavorito(id, favorito) {
    await red()
    const uid = escribir((db) => {
      const c = clienteSesion(db)
      P.negocioDe(db, id)
      c.favoritos = favorito ? [...new Set([...c.favoritos, id])] : c.favoritos.filter((x) => x !== id)
      return c.id
    })
    avisarUsuario(uid)
  },

  async favoritos() {
    await red('lectura')
    const db = leer()
    const c = clienteSesion(db)
    const t = ahora()
    return c.favoritos
      .map((id) => db.negocios.find((n) => n.id === id))
      .filter((n): n is Negocio => Boolean(n))
      .map((n): ResumenNegocio => P.resumenNegocio(db, n, c, t))
  },

  async resenar(pedidoId, estrellas, texto) {
    await red()
    const uid = escribir((db) => {
      const c = clienteSesion(db)
      P.resenar(db, c.id, pedidoId, estrellas, texto, ahora())
      return c.id
    })
    avisarUsuario(uid)
  },

  async rutas() {
    await red('lectura')
    const db = leer()
    const c = clienteSesion(db)
    return P.rutasAbiertasHacia(db, c.municipioId, ahora()).map((r) => P.rutaVista(db, r, c.id))
  },
}
