import type { Api, EventoTiempoReal } from '@/api/contratos'
import type { Sesion } from '@/domain/types'
import { deviceId, leerSesionGuardada } from '@/platform/storage'
import { LATIDO_MS, marcarPresente } from './presencia'
import { authMock } from './server/auth'
import { perfilMock } from './server/perfil'
import { geoMock } from './server/geo'
import { trabajoMock } from './server/trabajo'
import { rodamientoMock } from './server/rodamiento'
import { serviciosMock } from './server/servicios'
import { chatMock } from './server/chat'
import { negociosMock } from './server/negocios'
import { pedidosMock } from './server/pedidos'
import { chatNegocioMock } from './server/chatNegocio'
import { moderacionMock } from './server/moderacion'
import { notificacionesMock } from './server/notificaciones'
import { trabajosMock } from './server/trabajos'
import { plazaMock } from './server/plaza'
import { escuchar } from './bus'
import { ahora } from './clock'

export const apiMock: Api = {
  auth: authMock,
  perfil: perfilMock,
  geo: geoMock,
  trabajo: trabajoMock,
  rodamiento: rodamientoMock,
  servicios: serviciosMock,
  chat: chatMock,
  negocios: negociosMock,
  pedidos: pedidosMock,
  chatNegocio: chatNegocioMock,
  moderacion: moderacionMock,
  notificaciones: notificacionesMock,
  trabajos: trabajosMock,
  plaza: plazaMock,
  reloj: { ahora },
  tiempoReal: {
    escuchar(oyente: (e: EventoTiempoReal) => void) {
      return escuchar((e) => {
        if (e.tipo === 'db' || e.tipo === 'usuario:actualizado') oyente({ tipo: 'cambio' })
        else if (e.tipo === 'sms' && e.deviceId === deviceId())
          oyente({ tipo: 'sms', celular: e.celular, codigo: e.codigo })
        else if (e.tipo === 'sesion:cerrada' && e.deviceId === deviceId())
          oyente({ tipo: 'sesion:cerrada', motivo: e.motivo })
        else if (e.tipo === 'plaza:alerta') oyente({ tipo: 'plaza:alerta', alerta: e.alerta })
      })
    },
  },
}

// Latido de presencia: cada pestaña con sesión dice "aquí hay una persona" cada 5 s (tiempo
// real). Así los bots no actúan por un usuario que tiene un teléfono abierto (mock/presencia.ts).
function latir(): void {
  const s = leerSesionGuardada<Sesion>()
  if (s) marcarPresente(s.usuarioId)
}
if (typeof window !== 'undefined' && import.meta.env.MODE !== 'test') {
  latir()
  setInterval(latir, LATIDO_MS)
}
