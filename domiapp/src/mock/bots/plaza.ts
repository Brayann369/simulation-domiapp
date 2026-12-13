// V10, La Plaza, Fase 5: tareas automáticas del Mercado y escenarios del simulador. Las tareas solo corren
// en la pestaña líder, desde el tick.
// - CU-112, RN-73: vence las publicaciones que cumplieron 30 días y avisa 3 días antes.
// - CU-102: el vendedor que no tiene un teléfono abierto (esReal) confirma la recogida a los
//   CONFIG.plaza.segundosBotConfirmaRecogida segundos, con su primera dirección o una del pueblo; y el
//   comprador bot pide el mandado ese mismo tiempo después de la confirmación.
// - Escenarios "Venta con domicilio" y "Vencimiento" (P13, sección 17).
// - Fase 6: además corre los bots periódicos de plazaActividad.ts.
import type { SolicitudServicio } from '@/api/contratos'
import { CONFIG, TIEMPO } from '@/domain/config'
import { esFinal } from '@/domain/rules/estados'
import { debeAvisarVencimiento, haVencido, puedePedirDomicilio } from '@/domain/rules/plaza/mercado'
import type { SolicitudRecogidaPlaza } from '@/domain/types'
import { esCliente } from '@/domain/types'
import { leer, type DB } from '../db'
import { ahora, avanzar } from '../clock'
import { esReal } from '../presencia'
import { aplicarSiCambia } from '../server/servicios'
import * as N from '../server/nucleo'
import { anotar, escribir } from '../server/util'
import { agregarMensaje } from '../server/trabajos/chat'
import { pasoBotsPlaza, tocaBotPlaza } from './plazaActividad'
import { avanzarMercado, conOrigenDeRecogida, conversacionCon, direccionDeBot, enlazarMandado, pedirRecogidaComo, responderRecogidaComo } from '../server/plaza/mercado'

const ESPERA_BOT = CONFIG.plaza.segundosBotConfirmaRecogida * 1000
/** Solicitudes en las que el comprador bot no pudo pedir el mandado (no se reintenta en cada tick). */
const fallidas = new Set<string>()

const botConfirma = (r: SolicitudRecogidaPlaza, t: number) => r.estado === 'esperando_vendedor' && !esReal(r.vendedorId) && t - r.creadaEn >= ESPERA_BOT
const botPide = (r: SolicitudRecogidaPlaza, t: number) =>
  puedePedirDomicilio(r) && !esReal(r.compradorId) && !fallidas.has(r.id) && t - (r.respondidaEn ?? r.creadaEn) >= ESPERA_BOT

/** El comprador bot pide "Recoger un paquete" con la solicitud: el servidor pone el origen real. */
function pedirMandadoComoBot(db: DB, r: SolicitudRecogidaPlaza, t: number): void {
  const p = db.plazaPublicaciones.find((x) => x.id === r.publicacionId)
  if (!p || !r.direccion) return
  let destino = direccionDeBot(db, r.compradorId, p.municipioId)
  if (destino.texto === r.direccion.texto) {
    const m = db.municipios.find((x) => x.id === p.municipioId) ?? db.municipios[0]!
    destino = { texto: `Parque principal de ${m.nombre}`, punto: { ...m.centro } }
  }
  const sol: SolicitudServicio = { tipo: 'mandado', subtipo: 'paquete', origen: r.direccion, destino, formaPago: 'efectivo', descripcion: (p.titulo ?? 'Compra de La Plaza').slice(0, 120), plazaRecogidaId: r.id }
  const plaza = conOrigenDeRecogida(db, r.compradorId, sol)
  const s = N.solicitar(db, r.compradorId, plaza.sol, t)
  enlazarMandado(db, plaza.recogida!, s, t)
}

export function pasoPlaza(db: DB, t: number): Set<string> {
  const avisar = avanzarMercado(db, t)
  for (const r of db.plazaRecogidas) {
    if (botConfirma(r, t)) {
      const p = db.plazaPublicaciones.find((x) => x.id === r.publicacionId)
      if (!p) continue
      responderRecogidaComo(db, r.vendedorId, r.id, true, t, direccionDeBot(db, r.vendedorId, p.municipioId))
      avisar.add(r.compradorId)
    } else if (botPide(r, t)) {
      try {
        pedirMandadoComoBot(db, r, t)
        avisar.add(r.vendedorId)
      } catch (e) {
        fallidas.add(r.id)
        anotar(db, 'bot', `La Plaza: el comprador bot no pudo pedir el domicilio (${e instanceof Error ? e.message : 'error'})`)
        avisar.add('_')
      }
    }
  }
  return avisar
}

/** Lo llama el Temporizador en cada tick (solo la pestaña líder). */
export function correrBotPlaza(t = ahora()): Set<string> {
  const avisar = correrMercado(t)
  // Fase 6: vecinos, alcaldía, negocio y domiciliario bot (plazaActividad.ts).
  if (tocaBotPlaza(leer(), t)) aplicarSiCambia((db, x) => pasoBotsPlaza(db, x), t).forEach((x) => avisar.add(x))
  return avisar
}

function correrMercado(t: number): Set<string> {
  const db = leer()
  // Revisa sin copiar la base: casi siempre no hay nada que hacer.
  const hay =
    (db.plazaRecogidas ?? []).some((r) => botConfirma(r, t) || botPide(r, t)) ||
    (db.plazaPublicaciones ?? []).some((p) => haVencido(p, t) || debeAvisarVencimiento(p, t))
  if (!hay) return new Set()
  return aplicarSiCambia(pasoPlaza, t)
}

// ---------- Simulador (PlazaSim) ----------

export interface PublicacionMercadoSim {
  id: string
  titulo: string
  vendedor: string
  estado: string
  venceEn?: number
  avisada: boolean
}

export interface RecogidaSim {
  id: string
  titulo: string
  comprador: string
  vendedor: string
  estado: string
  servicioId?: string
}

const nombre = (db: DB, id: string) => db.usuarios.find((u) => u.id === id)?.nombre ?? id

export const plazaMercadoSim = {
  mercado(): PublicacionMercadoSim[] {
    const db = leer()
    return db.plazaPublicaciones
      .filter((p) => p.seccion === 'mercado' && p.estado !== 'eliminada')
      .sort((a, b) => (a.venceEn ?? Infinity) - (b.venceEn ?? Infinity))
      .map((p) => ({
        id: p.id,
        titulo: p.titulo ?? p.id,
        vendedor: p.autor.tipo === 'usuario' ? nombre(db, p.autor.id) : (db.negocios.find((n) => n.id === p.autor.id)?.nombre ?? 'Negocio'),
        estado: p.estado,
        venceEn: p.venceEn,
        avisada: p.avisoVencimientoEn !== undefined,
      }))
  },

  recogidas(): RecogidaSim[] {
    const db = leer()
    return [...db.plazaRecogidas]
      .sort((a, b) => b.creadaEn - a.creadaEn)
      .slice(0, 10)
      .map((r) => ({
        id: r.id,
        titulo: db.plazaPublicaciones.find((p) => p.id === r.publicacionId)?.titulo ?? r.publicacionId,
        comprador: nombre(db, r.compradorId),
        vendedor: nombre(db, r.vendedorId),
        estado: r.estado,
        servicioId: r.servicioId,
      }))
  },

  /**
   * Escenario "Venta con domicilio": un vecino bot (sin teléfono abierto ni servicio en curso) le escribe
   * al vendedor y pide que se lo traigan. Cuando el vendedor confirma, el bot pide el mandado solo.
   */
  ventaConDomicilio(publicacionId: string): string {
    return escribir((db) => {
      const t = ahora()
      const p = db.plazaPublicaciones.find((x) => x.id === publicacionId)
      if (!p) throw new Error('Elige una publicación del Mercado')
      const ocupados = new Set(db.servicios.filter((s) => !esFinal(s.estado)).map((s) => s.clienteId))
      const comprador = db.usuarios.find((u) => esCliente(u) && u.id.startsWith('c-bot') && u.id !== p.autor.id && !esReal(u.id) && !ocupados.has(u.id))
      if (!comprador) throw new Error('No hay un vecino bot libre para comprar')
      const c = conversacionCon(db, comprador.id, p, t)
      agregarMensaje(db, c, comprador.id, { tipo: 'texto', texto: `Buenas, ¿todavía tiene ${p.titulo ?? 'eso'}? Me interesa.` }, t)
      pedirRecogidaComo(db, comprador, p.id, t)
      return `${comprador.nombre} escribió y pidió que se lo traigan. El vendedor debe confirmar la recogida.`
    })
  },

  /** Escenario "Vencimiento": adelanta el reloj y corre de una vez las tareas del Mercado. */
  adelantarDias(dias: number): void {
    avanzar(dias * TIEMPO.DIA)
    aplicarSiCambia(pasoPlaza, ahora())
  },
}
