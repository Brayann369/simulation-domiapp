// Tareas automáticas del servidor simulado. Solo corren en la pestaña líder.
import { esCliente, esPrestador } from '@/domain/types'
import { leer } from '../db'
import { ahora } from '../clock'
import { admin } from '../server/admin'
import { trabajosAdmin } from '../server/trabajos/admin'
import { cerrarDiasPendientes } from '../server/rodamiento'
import { avanzarBusquedas } from '../server/servicios'
import { correrBots } from './servicios'
import { avanzarRutas, correrBotNegocios } from './negocios'
import { correrBotTrabajos } from './trabajos'
import { correrBotPlaza } from './plaza'

export function tick(): void {
  const db = leer()
  const t = ahora()

  // CU-60: levantar suspensiones vencidas.
  for (const u of db.usuarios) {
    if (u.estadoCuenta === 'suspendida' && u.suspendidaHasta && u.suspendidaHasta <= t) {
      admin.levantarSuspension(u.id, 'sistema')
    }
  }

  // Bot de administrador: auto-aprobación opcional (CU-02, CU-10).
  if (db.config.autoAprobar) {
    const limite = t - db.config.autoAprobarSeg * 1000
    for (const u of leer().usuarios) {
      if (esPrestador(u) && u.estadoCuenta === 'pendiente' && (u.registroEnviadoEn ?? t) <= limite)
        admin.aprobarPrestador(u.id, 'bot')
      if (esCliente(u) && u.verificacion.estado === 'pendiente' && (u.verificacion.enviadaEn ?? t) <= limite)
        admin.aprobarVerificacion(u.id, 'bot')
    }
    // V9 (RN-50): selfies de los prestadores para los oficios que exigen verificación.
    for (const s of trabajosAdmin.selfiesPendientes()) {
      if (s.enviadaEn <= limite) trabajosAdmin.aprobarSelfie(s.usuarioId, 'bot')
    }
    // CU-51: confirma los comprobantes de rodamiento que llevan más de autoAprobarSeg.
    for (const pago of admin.pagosEnRevision()) {
      if (pago.enviadoEn <= limite) admin.confirmarPagoRodamiento(pago.prestadorId, 'bot')
    }
  }

  // V7 / CU-70: cierre y salida de rutas compartidas (y las del día siguiente).
  avanzarRutas(t)

  // CU-20 / CU-22 / CU-66: motor de asignación (y programados de V7) y bots del núcleo del servicio.
  avanzarBusquedas(t)
  correrBots(t)

  // V7: negocio simulado y clientes bot de pedidos.
  correrBotNegocios(t)

  // V9: chats de Trabajos de quien no tiene un teléfono abierto y alertas "Avísame" (CU-77, CU-85).
  correrBotTrabajos(t)

  // V10: vencimiento del Mercado de La Plaza y vendedores bot que confirman la recogida (CU-102, CU-112).
  correrBotPlaza(t)

  // CU-50: cierre diario a la "medianoche" del reloj simulado (también tras "Día siguiente").
  cerrarDiasPendientes()
}

let intervalo: ReturnType<typeof setInterval> | null = null

export function arrancarServidor(): void {
  if (intervalo) return
  intervalo = setInterval(tick, 1000)
}
