// Bots del núcleo del servicio (V4/V5). Actúan por el cliente o el prestador que NO es "real"
// (sin un teléfono abierto con su sesión; ver mock/presencia.ts). Solo corren en la pestaña líder
// desde el tick. Todas las demoras salen del reloj simulado: cada acción se programa en
// db.botPlanes y se ejecuta cuando el reloj llega a su instante (nunca setTimeout).
// V6: el bot prestador sabe hacer cada tipo (compras, pago, niño, acarreo) y el bot cliente elige
// otro responsable y acuerda la transferencia de las compras grandes.
// V7: pedidos a negocios (el negocio siempre está y da el código de recogida) y rutas compartidas
// (una entrega por parada; el cliente bot de cada parada le da su código a un prestador real).
import { ApiError } from '@/api/errores'
import { TIEMPO } from '@/domain/config'
import { codigoEsperado, etapaActual } from '@/domain/rules/codigos'
import { enCurso, esFinal } from '@/domain/rules/estados'
import { llego } from '@/domain/rules/ruta'
import { precioSugerido } from '@/domain/rules/tarifa'
import {
  esCompras,
  esNino,
  esPago,
  pasaTope,
  puedeDevolverNino,
  puedeEditarCompras,
  puedeFinalizar,
  puedeFotoEntrega,
  puedeSubirComprobante,
  totalCompras,
} from '@/domain/rules/tipos'
import type { Servicio } from '@/domain/types'
import { esCliente } from '@/domain/types'
import { leer, type DB } from '../db'
import { ahora } from '../clock'
import { aplicarSiCambia } from '../server/servicios'
import { esReal } from '../presencia'
import { anotar } from '../server/util'
import * as N from '../server/nucleo'
import { fotoEntregaNino, fotoFactura, fotoRecibo } from './fotos'

const FRASES_CLIENTE = ['Listo, gracias', 'Perfecto, aquí te espero', 'Dale, ya salgo', 'Está bien', 'Gracias por avisar']
const FRASES_PRESTADOR = ['Voy en camino', 'Listo, ya casi llego', 'Entendido', 'Con gusto', 'Ya estoy cerca']
/** El bot cliente dice "sí" a otra ronda solo hasta la ronda 2; después deja que se cancele. */
const RONDAS_QUE_ACEPTA_EL_BOT = 2
/** Precio por renglón que anota el bot (pesos): normal o en el escenario "Compra de más de $100.000". */
const PRECIO_RENGLON = { normal: [2_000, 15_000], alto: [35_000, 70_000] } as const
const AVISO_TOPE = 'La compra pasa de $100.000. ¿Me haces una transferencia para poder comprar?'

interface Ctx {
  db: DB
  t: number
  avisar: Set<string>
}

/** Programa una acción; devuelve la decisión cuando le llega el turno, o null si todavía no. */
function cuando(c: Ctx, s: Servicio, clave: string, demoraMs: number, decidir?: () => boolean): { si: boolean } | null {
  const k = `${s.id}:${clave}`
  const plan = c.db.botPlanes[k]
  if (!plan) {
    c.db.botPlanes[k] = { en: c.t + demoraMs, si: decidir?.() }
    c.avisar.add(s.clienteId)
    return null
  }
  if (plan.hecho || c.t < plan.en) return null
  plan.hecho = true
  return { si: plan.si ?? true }
}

function hecho(c: Ctx, s: Servicio, clave: string): boolean {
  return Boolean(c.db.botPlanes[`${s.id}:${clave}`]?.hecho)
}

/** Ejecuta una acción del núcleo; si la regla la rechaza (p. ej. la oferta venció) no pasa nada. */
function intentar(c: Ctx, s: Servicio, fn: () => void): void {
  try {
    N.interesados(s).forEach((x) => c.avisar.add(x))
    fn()
    N.interesados(s).forEach((x) => c.avisar.add(x))
  } catch (e) {
    if (!(e instanceof ApiError)) throw e
  }
}

function seg(a: number, b: number): number {
  return Math.round((a + Math.random() * Math.max(0, b - a)) * 1000)
}

function ultimoMensaje(c: Ctx, s: Servicio) {
  const v = N.mensajesVisibles(c.db, s.id)
  return { m: v[v.length - 1], n: v.length }
}

function botPrestador(c: Ctx, s: Servicio): void {
  const { db, t } = c
  const cfg = db.config.bots
  const pid = s.prestadorId!

  if (cfg.prestadorCancela && (s.estado === 'acordando_precio' || s.estado === 'en_camino_recoger') && !hecho(c, s, 'cancelo')) {
    const r = cuando(c, s, `cancelar:${pid}`, 8_000)
    if (r) {
      c.db.botPlanes[`${s.id}:cancelo`] = { en: t, hecho: true }
      intentar(c, s, () => N.cancelarComoPrestador(db, s, pid, 'otro', t))
      anotar(db, 'bot', `Bot prestador canceló ${s.id} (escenario "Prestador cancela")`)
      return
    }
  }

  if (s.estado === 'acordando_precio' && s.precioPropuesto === undefined) {
    if (cuando(c, s, `precio:${pid}`, 5_000)) {
      const valor = precioSugerido({ tipo: s.tipo, subtipo: s.subtipo, distanciaM: s.distanciaM ?? 0, fueraDelPueblo: s.fueraDelPueblo })
      intentar(c, s, () => N.proponerPrecio(db, s, pid, valor, t))
    }
    return
  }

  if ((s.estado === 'en_camino_recoger' || s.estado === 'en_camino_entregar') && s.llegadaEn === undefined) {
    if (N.puedeLlegar(s, t) && (!s.recorrido || llego(s.recorrido, t))) intentar(c, s, () => N.marcarLlegada(db, s, pid, t))
    if (s.entregaValidadaEn === undefined) return
  }

  if (pasosV6(c, s, pid)) return

  const etapa = etapaActual(s)
  // V7: en el negocio siempre hay alguien y el negocio da el código de recogida.
  const enNegocio = s.tipo === 'pedido' && etapa === 'recogida'
  const parada = s.entregas?.length ? `:${s.entregaActual ?? 0}` : ''
  if (etapa && s.llegadaEn !== undefined) {
    if (!cfg.clienteAparece && !enNegocio) {
      if (N.puedeCancelarPorNoShow(s, t)) {
        intentar(c, s, () => N.cancelarComoPrestador(db, s, pid, 'nadie_aparecio', t))
        anotar(db, 'bot', `Bot prestador canceló ${s.id}: nadie apareció`)
      }
    } else if (!cfg.darCodigo && !enNegocio) {
      if (cuando(c, s, `falta:${etapa}${parada}`, 20_000)) {
        intentar(c, s, () => N.reportarFaltaCodigo(db, s, pid, t))
        anotar(db, 'bot', `Bot prestador reportó falta de código en ${s.id}`)
      }
    } else if (cuando(c, s, `codigo:${etapa}${parada}`, 8_000)) {
      intentar(c, s, () => N.validarCodigo(db, s, pid, codigoEsperado(s, etapa), t))
    }
    return
  }

  if (puedeFinalizar(s)) {
    if (cuando(c, s, 'finalizar', 5_000)) {
      intentar(c, s, () => {
        N.finalizar(db, s, pid, t)
        N.calificarCliente(db, s, pid, { estrellas: Math.random() < 0.8 ? 5 : 4 }, t)
      })
    }
    return
  }

  responderChat(c, s, 'prestador', FRASES_PRESTADOR)
}

function entre(a: number, b: number): number {
  return Math.round((a + Math.random() * (b - a)) / 100) * 100
}

/**
 * V6: lo propio de cada tipo una vez en el punto (compras, recibo, niño). Devuelve true si el
 * bot tiene algo pendiente de este tipo (y no debe seguir con el flujo general).
 */
function pasosV6(c: Ctx, s: Servicio, pid: string): boolean {
  const { db, t } = c
  const cfg = db.config.bots

  // CU-43 / CU-65: en el lugar de compra marca renglones, avisa si pasa el tope y sube la factura.
  if (esCompras(s) && puedeEditarCompras(s)) {
    const lista = s.listaCompras ?? []
    if (lista.some((i) => !i.comprado && !i.noHabia)) {
      if (cuando(c, s, `compras:marcar:${pid}`, 15_000)) {
        const [a, b] = cfg.preciosCompraAltos ? PRECIO_RENGLON.alto : PRECIO_RENGLON.normal
        const items = lista.map((i, k) =>
          // Si la lista es larga, a veces no hay uno (CU-43 2b); nunca en el escenario de compra cara.
          !cfg.preciosCompraAltos && lista.length > 2 && k === lista.length - 1 && Math.random() < 0.3
            ? { id: i.id, noHabia: true }
            : { id: i.id, comprado: true, precio: entre(a, b) },
        )
        intentar(c, s, () => N.actualizarCompras(db, s, pid, items, t))
      }
      return true
    }
    const total = totalCompras(s)
    if (pasaTope(total) && !s.transferenciaAcordada) {
      const msgs = N.mensajesVisibles(db, s.id)
      const iAviso = msgs.findIndex((m) => m.texto === AVISO_TOPE)
      if (iAviso < 0) {
        if (cuando(c, s, `compras:aviso:${pid}`, 4_000)) intentar(c, s, () => N.enviarMensaje(db, s, pid, { texto: AVISO_TOPE }, t))
      } else if (msgs.slice(iAviso + 1).some((m) => m.de === 'cliente') && cuando(c, s, `compras:recibida:${pid}`, 6_000)) {
        // Un cliente real respondió en el chat: el bot da por recibida la transferencia, como lo haría
        // un prestador real con el botón de la app (CU-46).
        intentar(c, s, () => {
          N.acordarTransferencia(db, s, pid, t)
          N.enviarMensaje(db, s, pid, { texto: 'Me llegó la transferencia, gracias. Ya termino de comprar' }, t)
        })
      }
      return true // espera a que el cliente acuerde (CU-46)
    }
    if (cuando(c, s, `compras:factura:${pid}`, 10_000)) {
      const comprados = lista.filter((i) => i.comprado && !i.noHabia)
      intentar(c, s, () => N.subirComprobante(db, s, pid, fotoFactura(comprados, total), total, t))
    }
    return true
  }

  // CU-45: en el lugar de pago sube el recibo y vuelve donde el cliente.
  if (esPago(s) && puedeSubirComprobante(s)) {
    if (cuando(c, s, 'pago:recibo', 10_000)) {
      const valor = s.pago?.valor || 10_000 * (2 + Math.floor(Math.random() * 10)) // pago abierto: el valor lo acuerdan en persona
      intentar(c, s, () => N.subirComprobante(db, s, pid, fotoRecibo(s.pago?.que ?? 'Pago', s.pago?.donde ?? '', valor), valor, t))
    }
    return true
  }

  // CU-34: en el destino toma la foto de la entrega; si nadie lo recibe, espera 3 min y lo devuelve.
  if (esNino(s) && puedeFotoEntrega(s)) {
    if (cfg.recibenNino || s.devolucion) {
      if (cuando(c, s, `nino:foto:${s.devolucion ? 'regreso' : 'destino'}`, 6_000))
        intentar(c, s, () => N.subirFotoEntrega(db, s, pid, fotoEntregaNino(s.devolucion ? 'quien lo envió' : s.recibe?.nombre), t))
      return true
    }
    if (cuando(c, s, 'nino:aviso', 20_000))
      intentar(c, s, () => N.enviarMensaje(db, s, pid, { texto: 'Llegué y nadie recibe al niño. ¿Puedes llamar a alguien? Si no, lo llevo de vuelta' }, t))
    if (puedeDevolverNino(s, t)) {
      intentar(c, s, () => N.devolverNino(db, s, pid, t))
      anotar(db, 'bot', `Bot prestador devuelve al niño en ${s.id} (escenario "Nadie recibe al niño")`)
    }
    return true
  }
  return false
}

function botCliente(c: Ctx, s: Servicio): void {
  const { db, t } = c
  const cfg = db.config.bots
  // En una ruta compartida actúa el cliente de la parada en curso.
  const cid = N.clienteEnTurno(s)

  if (s.estado === 'buscando') {
    // CU-47 3a: el responsable elegido no aceptó; el bot elige otro (o cancela si no hay).
    if (s.esperandoEleccion) {
      const n = s.busqueda?.descartados.length ?? 0
      if (cuando(c, s, `elegir:${n}:${s.eventos.length}`, 5_000)) {
        const cliente = db.usuarios.find((u) => u.id === cid)
        const otros =
          cliente && esCliente(cliente)
            ? N.responsablesLibres(db, s.origen.punto, cliente, t).filter((p) => !s.busqueda?.descartados.includes(p.id))
            : []
        if (otros[0]) intentar(c, s, () => N.elegirResponsable(db, s, cid, otros[0]!.id, t))
        else {
          intentar(c, s, () => N.cancelarComoCliente(db, s, cid, t))
          anotar(db, 'bot', `Bot cliente canceló ${s.id}: no hay otro responsable disponible`)
        }
      }
      return
    }
    const b = s.busqueda
    if (b?.preguntaHasta !== undefined && b.ronda < RONDAS_QUE_ACEPTA_EL_BOT && cuando(c, s, `ronda:${b.ronda}`, 5_000))
      intentar(c, s, () => N.otraRonda(db, s, cid, true, t))
    return
  }

  if (s.estado === 'finalizado') {
    if (!s.calificaciones?.alPrestador && s.finalizadoEn !== undefined && t - s.finalizadoEn < 30 * TIEMPO.MIN && !esReal(s.clienteId) && cuando(c, s, 'calificar', 10_000)) {
      const e = Math.random() < 0.8 ? 5 : 4
      intentar(c, s, () =>
        N.calificarPrestador(db, s, s.clienteId, { estrellas: e, aspectos: { atencion: e, recorrido: 5, presentacion: e }, comentario: e === 5 ? 'Excelente servicio' : undefined }, t),
      )
    }
    return
  }

  if (!enCurso(s.estado)) return

  if (s.estado === 'acordando_precio' && s.precioPropuesto !== undefined) {
    const valor = s.precioPropuesto
    if (cuando(c, s, `responder:${s.desacuerdos ?? 0}:${s.prestadorId}:${valor}`, 5_000))
      intentar(c, s, () => N.responderPrecio(db, s, cid, valor <= cfg.aceptarPrecioHasta, t))
    return
  }

  // "Llevarme" con tarifa base: el prestador propuso otro precio antes de salir.
  if (s.estado === 'en_camino_recoger' && s.precioPropuesto !== undefined) {
    const valor = s.precioPropuesto
    const vez = s.eventos.filter((e) => e.tipo === 'precio_propuesto').length
    if (cuando(c, s, `responder-base:${vez}`, 5_000))
      intentar(c, s, () => N.responderPrecio(db, s, cid, valor <= cfg.aceptarPrecioHasta, t))
    return
  }

  // CU-46: la compra pasa de $100.000. Con prestador bot, el cliente acuerda cuando le avisan;
  // con prestador real, le dice que transfiere y el prestador lo marca en la app.
  if (esCompras(s) && s.estado === 'en_camino_recoger' && !s.comprobante && pasaTope(totalCompras(s)) && !s.transferenciaAcordada) {
    const prestadorReal = Boolean(s.prestadorId && esReal(s.prestadorId))
    if (prestadorReal) {
      if (cuando(c, s, `compras:transfiero:${s.prestadorId}`, 6_000))
        intentar(c, s, () => N.enviarMensaje(db, s, cid, { texto: 'Listo, ya te hago la transferencia. Márcalo en la app cuando te llegue' }, t))
    } else if (N.mensajesVisibles(db, s.id).some((m) => m.texto === AVISO_TOPE) && cuando(c, s, `compras:acordar:${s.prestadorId}`, 6_000)) {
      intentar(c, s, () => {
        N.enviarMensaje(db, s, cid, { texto: 'Listo, ya te transferí' }, t)
        N.acordarTransferencia(db, s, cid, t)
      })
    }
    return
  }

  // Con un prestador real que ya llegó, el bot cliente le manda el código por el chat.
  const etapa = etapaActual(s)
  // V7: la recogida de un pedido la da el negocio (mensaje de sistema al marcar "Llegué").
  const daElNegocio = s.tipo === 'pedido' && etapa === 'recogida'
  if (etapa && !daElNegocio && s.llegadaEn !== undefined && s.prestadorId && esReal(s.prestadorId) && cfg.darCodigo && cfg.clienteAparece) {
    const parada = s.entregas?.length ? `:${s.entregaActual ?? 0}` : ''
    if (cuando(c, s, `dar:${etapa}${parada}`, 5_000))
      intentar(c, s, () => N.enviarMensaje(db, s, cid, { texto: `El código de ${etapa} es ${codigoEsperado(s, etapa)}` }, t))
    return
  }

  responderChat(c, s, 'cliente', FRASES_CLIENTE)
}

/** Responde con una frase corta al último mensaje del otro. */
function responderChat(c: Ctx, s: Servicio, yo: 'cliente' | 'prestador', frases: string[]): void {
  if (!s.chatVisible) return
  const { m, n } = ultimoMensaje(c, s)
  if (!m || m.de === yo || m.de === 'sistema' || m.tipo === 'precio') return
  if (cuando(c, s, `chat-${yo}:${n}`, 6_000)) {
    const usuario = yo === 'cliente' ? s.clienteId : s.prestadorId!
    intentar(c, s, () => N.enviarMensaje(c.db, s, usuario, { texto: frases[n % frases.length]! }, c.t))
  }
}

/** Un paso de todos los bots. Devuelve los usuarios a avisar (vacío = no cambió nada). */
export function pasoBots(db: DB, t: number): Set<string> {
  const c: Ctx = { db, t, avisar: new Set() }
  const cfg = db.config.bots

  for (const s of db.servicios) {
    if (esFinal(s.estado) && s.estado !== 'finalizado') continue
    if (s.estado === 'finalizado' && (s.finalizadoEn === undefined || t - s.finalizadoEn > 30 * TIEMPO.MIN)) continue

    // Ofertas a prestadores bot (CU-21 / CU-22).
    const o = s.estado === 'buscando' ? s.busqueda?.oferta : undefined
    if (o && t < o.venceEn && !esReal(o.prestadorId)) {
      const [a, b] = cfg.demoraAceptarSeg
      const r = cuando(c, s, `oferta:${o.prestadorId}:${o.desde}`, seg(a, b), () => Math.random() < cfg.probAceptar)
      if (r) intentar(c, s, () => (r.si ? N.aceptar(db, s, o.prestadorId, t) : N.rechazar(db, s, o.prestadorId, t)))
    }

    if (s.prestadorId && enCurso(s.estado) && !esReal(s.prestadorId)) botPrestador(c, s)
    if (!esReal(N.clienteEnTurno(s)) || s.estado === 'finalizado') botCliente(c, s)
  }

  // Limpieza: planes de servicios terminados o muy viejos.
  for (const [k, plan] of Object.entries(db.botPlanes)) {
    const sid = k.slice(0, k.indexOf(':'))
    const s = db.servicios.find((x) => x.id === sid)
    const viejo = plan.en < t - TIEMPO.HORA
    if (!s || viejo || (esFinal(s.estado) && (s.estado !== 'finalizado' || s.calificaciones?.alPrestador))) {
      delete db.botPlanes[k]
      c.avisar.add('_')
    }
  }
  return c.avisar
}

/** Lo llama el Temporizador en cada tick (solo la pestaña líder). */
export function correrBots(t = ahora()): Set<string> {
  const db = leer()
  const hay = db.servicios.some((s) => !esFinal(s.estado) || (s.estado === 'finalizado' && s.finalizadoEn !== undefined && t - s.finalizadoEn < 30 * TIEMPO.MIN))
  if (!hay && !Object.keys(db.botPlanes).length) return new Set()
  return aplicarSiCambia(pasoBots, t)
}
