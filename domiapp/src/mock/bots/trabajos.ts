// V9, Trabajos: bots de las personas que no tienen un teléfono abierto (esReal). Solo corren en la
// pestaña líder desde el tick y programan cada acción en db.botPlanesTrabajos con el reloj simulado.
// - Entrega 3 (CU-77): quien no maneja nadie responde en el chat con una frase corta, a los
//   20–90 s, a cada mensaje que escribe una persona real. A un mensaje de otro bot no le responde,
//   para que dos bots no conversen solos.
// - También revisa las alertas "Avísame" (CU-85) y cierra las vencidas.
// - Entrega 4 (CU-80, CU-83): vence las publicaciones y avisa para renovar. El trabajador bot al
//   que se le notificó una publicación dice "Me interesa" con probabilidad config.bots.probPostularse,
//   a los demoraPostularseSeg (escenario "Nadie se postula": 0).
import { TIEMPO } from '@/domain/config'
import { BOTS_NORMAL, leer, type DB } from '../db'
import { ahora } from '../clock'
import { esReal } from '../presencia'
import { aplicarSiCambia } from '../server/servicios'
import { revisarAlertas } from '../server/trabajos/busqueda'
import { agregarMensaje, estaAbierto, mensajesDe, partesDe } from '../server/trabajos/chat'
import { avanzarPublicaciones, postular } from '../server/trabajos/publicaciones'

const FRASES_TRABAJADOR = [
  '¡Buenas! Sí, con mucho gusto. ¿Para cuándo lo necesita?',
  'Claro que sí. ¿En qué sector es? Puedo pasar a mirar sin compromiso.',
  'Listo, cuénteme bien qué hay que hacer y le digo cuánto sale.',
  'Con gusto. Esta semana tengo tiempo.',
  'Perfecto, quedo atento.',
]
const FRASES_INTERES = [
  'Buenas, me interesa. Tengo experiencia y puedo ir a mirar sin compromiso.',
  'Hola, estoy disponible. ¿Me cuenta un poco más?',
  'Me interesa, tengo mis propias herramientas. Quedo atento.',
]
const FRASES_CONTRATANTE = ['Buenas, ¿usted está disponible esta semana?', 'Listo, ¿cuánto me cobraría?', 'Perfecto, quedamos así.', 'Gracias, le aviso.']

/** Solo se responde lo de la última hora simulada (lo viejo ya no espera respuesta). */
const VENTANA = TIEMPO.HORA

function seg(a: number, b: number): number {
  return Math.round((a + Math.random() * (b - a)) * 1000)
}

/** CU-80: los trabajadores bot notificados deciden si se postulan (una vez por publicación). */
function postulaciones(db: DB, t: number, avisar: Set<string>): void {
  const bots = db.config.bots
  const prob = bots.probPostularse ?? BOTS_NORMAL.probPostularse!
  const [min, max] = bots.demoraPostularseSeg ?? BOTS_NORMAL.demoraPostularseSeg!
  for (const p of db.publicaciones) {
    if (p.estado !== 'activa' || p.oculta) continue
    for (const id of p.notificadosA) {
      if (p.interesados.some((i) => i.trabajadorId === id)) continue
      const clave = `post:${p.id}:${id}`
      const plan = db.botPlanesTrabajos[clave]
      if (!plan) {
        db.botPlanesTrabajos[clave] = { en: t + seg(min, max), si: Math.random() < prob }
        avisar.add('_')
        continue
      }
      if (plan.hecho || t < plan.en) continue
      plan.hecho = true
      avisar.add('_')
      const u = db.usuarios.find((x) => x.id === id)
      if (!plan.si || !u || esReal(id)) continue
      try {
        postular(db, u, p, FRASES_INTERES[p.interesados.length % FRASES_INTERES.length]!, t)
        if (p.autor.tipo === 'usuario') avisar.add(p.autor.id)
      } catch {
        // Ya no puede (se cerró, se llenó o perdió el oficio): no hace nada.
      }
    }
  }
}

export function pasoTrabajos(db: DB, t: number): Set<string> {
  const avisar = revisarAlertas(db, t)
  for (const u of avanzarPublicaciones(db, t)) avisar.add(u)
  postulaciones(db, t, avisar)
  for (const c of db.chatsTrabajo) {
    if (c.contratante.tipo !== 'usuario' || t - c.ultimoMensajeEn > VENTANA || !estaAbierto(db, c, t)) continue
    const mensajes = mensajesDe(db, c.id).filter((m) => m.de !== 'sistema')
    const ultimo = mensajes.at(-1)
    if (!ultimo || ultimo.de === 'sistema') continue
    const quien = partesDe(c).find((p) => p !== ultimo.de)!
    if (esReal(quien) || !esReal(ultimo.de)) continue
    const clave = `chat:${ultimo.id}`
    const plan = db.botPlanesTrabajos[clave]
    if (!plan) {
      db.botPlanesTrabajos[clave] = { en: t + seg(20, 90) }
      avisar.add('_')
      continue
    }
    if (plan.hecho || t < plan.en) continue
    plan.hecho = true
    const frases = quien === c.trabajadorId ? FRASES_TRABAJADOR : FRASES_CONTRATANTE
    const propios = mensajes.filter((m) => m.de === quien).length
    agregarMensaje(db, c, quien, { tipo: 'texto', texto: frases[propios % frases.length]! }, t)
    avisar.add(ultimo.de)
  }
  for (const [k, plan] of Object.entries(db.botPlanesTrabajos)) {
    // Los de postulación viven mientras la publicación esté activa, para no volver a sortearlos.
    const publicacionId = k.startsWith('post:') ? k.split(':')[1] : undefined
    const vigente = publicacionId ? db.publicaciones.some((p) => p.id === publicacionId && p.estado === 'activa') : plan.en >= t - 2 * TIEMPO.HORA
    if (!vigente) {
      delete db.botPlanesTrabajos[k]
      avisar.add('_')
    }
  }
  return avisar
}

/** Lo llama el Temporizador en cada tick (solo la pestaña líder). */
export function correrBotTrabajos(t = ahora()): Set<string> {
  const db = leer()
  const hay =
    db.alertasTrabajo.some((a) => !a.cerradaEn) ||
    db.chatsTrabajo.some((c) => t - c.ultimoMensajeEn < VENTANA) ||
    db.publicaciones.some((p) => p.estado === 'activa') ||
    Object.keys(db.botPlanesTrabajos).length > 0
  if (!hay) return new Set()
  return aplicarSiCambia(pasoTrabajos, t)
}
