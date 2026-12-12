// V8: moderación dentro de una escritura (CU-57, CU-58, CU-59, CU-61, RN-23, RN-25, RN-30).
// No importa nucleo.ts (nucleo.ts sí importa este archivo): aquí solo hay datos y reglas.
import type { BloqueoVista, CasoAtencion, QuejaVista } from '@/api/contratos'
import { CONFIG, NOMBRE_VEHICULO } from '@/domain/config'
import { esFinal } from '@/domain/rules/estados'
import { diaCorto, enEvaluacion, etiquetaCliente, etiquetaPrestador, llegaAlMaximo, quejasDelMes } from '@/domain/rules/moderacion'
import type { Prestador, Servicio } from '@/domain/types'
import { esPrestador } from '@/domain/types'
import { nuevoId, type Caso, type DB, type Queja } from '../db'
import { anotar, copia } from './util'
import { notificar } from './notificar'

export const AVISO_CHAT_REABIERTO = 'Atención al cliente reabrió este chat por un reclamo'
export const AVISO_CHAT_CERRADO = 'Atención al cliente cerró este chat'
export const AVISO_EVALUACION = 'Tu cuenta está en evaluación'

// ---------- Quejas ----------

/** Quejas contra el prestador en el mes de `t`, incluidas las automáticas (RN-30). */
export function quejasContraDelMes(db: DB, prestadorId: string, t: number): Queja[] {
  return quejasDelMes(
    db.quejas.filter((q) => q.contra.tipo === 'prestador' && q.contra.id === prestadorId),
    t,
  )
}

/** Ya presentó una queja por ese servicio o pedido (una por servicio y autor). */
export function yaSeQuejo(db: DB, autorId: string, ref: { servicioId?: string; pedidoId?: string }): boolean {
  return db.quejas.some(
    (q) =>
      q.autorId === autorId &&
      ((ref.servicioId !== undefined && q.servicioId === ref.servicioId) || (ref.pedidoId !== undefined && q.pedidoId === ref.pedidoId)),
  )
}

/**
 * Guarda la queja. Si va contra un prestador le avisa y, si con ella llega a 6 en el mes, le avisa
 * que su cuenta está en evaluación (RN-25) y lo anota para el administrador.
 */
export function registrarQueja(db: DB, datos: Omit<Queja, 'id' | 'estado' | 'en'>, t: number): Queja {
  const q: Queja = { id: nuevoId('q'), estado: 'recibida', en: t, ...datos }
  const contraPrestador = q.contra.tipo === 'prestador'
  const antes = contraPrestador ? quejasContraDelMes(db, q.contra.id, t).length : 0
  db.quejas.push(q)
  if (!contraPrestador) return q
  const despues = antes + 1
  const p = db.usuarios.find((u) => u.id === q.contra.id)
  notificar(
    db,
    q.contra.id,
    {
      tipo: 'moderacion',
      titulo: q.automatica ? 'Queja automática' : 'Recibiste una queja',
      texto: `${q.automatica ? q.descripcion : 'Un cliente presentó una queja sobre tu servicio'}. Llevas ${despues} de ${CONFIG.quejas.maximoMes} este mes`,
      ir: { name: 'p-quejas' },
    },
    t,
  )
  if (llegaAlMaximo(antes, despues)) {
    notificar(
      db,
      q.contra.id,
      {
        tipo: 'cuenta',
        titulo: AVISO_EVALUACION,
        texto: `Llegaste a ${CONFIG.quejas.maximoMes} quejas este mes. El administrador revisará tu cuenta y podría suspenderla ${CONFIG.quejas.suspensionDias} días`,
        ir: { name: 'p-quejas' },
      },
      t,
    )
    anotar(db, 'admin', `${p?.nombre ?? q.contra.id} llegó a ${despues} quejas este mes: su cuenta está en evaluación (RN-25)`)
  }
  return q
}

/** RN-30: el prestador canceló un servicio que había aceptado. */
export function quejaAutomatica(db: DB, p: Prestador, s: Servicio, t: number): Queja {
  const q = registrarQueja(
    db,
    {
      autor: 'sistema',
      contra: { tipo: 'prestador', id: p.id },
      servicioId: s.id,
      categoria: 'otro',
      descripcion: 'Canceló un servicio que había aceptado',
      automatica: true,
    },
    t,
  )
  const delMes = quejasContraDelMes(db, p.id, t).length
  anotar(db, 'admin', `Queja automática a ${p.nombre}: canceló el servicio ${s.id} (${delMes} este mes)`)
  return q
}

/** Prestadores que llegaron al máximo de quejas del mes y no están suspendidos. */
export function prestadoresEnEvaluacion(db: DB, t: number): { prestadorId: string; nombre: string; delMes: number }[] {
  return db.usuarios
    .filter(esPrestador)
    .filter((p) => p.estadoCuenta !== 'suspendida')
    .map((p) => ({ prestadorId: p.id, nombre: p.nombre, delMes: quejasContraDelMes(db, p.id, t).length }))
    .filter((x) => enEvaluacion(x.delMes))
}

function servicioDeQueja(db: DB, q: Queja): Servicio | undefined {
  if (q.servicioId) return db.servicios.find((s) => s.id === q.servicioId)
  if (q.pedidoId) {
    const sid = db.pedidos.find((p) => p.id === q.pedidoId)?.servicioId
    return sid ? db.servicios.find((s) => s.id === sid) : undefined
  }
  return undefined
}

/** Etiqueta de "contra quién" sin datos personales (RN-23), según quién mira. */
function etiquetaContra(db: DB, q: Queja, paraUsuarioId: string): string {
  const s = servicioDeQueja(db, q)
  const cuando = s?.creadoEn ?? q.en
  if (q.contra.tipo === 'negocio') return db.negocios.find((n) => n.id === q.contra.id)?.nombre ?? 'Negocio'
  if (q.contra.tipo === 'cliente') return etiquetaCliente(cuando)
  if (q.contra.id === paraUsuarioId) return s ? `Tu servicio del ${diaCorto(cuando)}` : 'Tu cuenta'
  const p = db.usuarios.find((u) => u.id === q.contra.id)
  return etiquetaPrestador(p && esPrestador(p) ? p.rol : 'domiciliario', cuando)
}

export function vistaQueja(db: DB, q: Queja, paraUsuarioId: string): QuejaVista {
  const v: QuejaVista = {
    id: q.id,
    categoria: q.categoria,
    descripcion: q.descripcion,
    contra: { tipo: q.contra.tipo, etiqueta: etiquetaContra(db, q, paraUsuarioId) },
    autor: q.autor,
    estado: q.estado,
    en: q.en,
  }
  if (q.servicioId) v.servicioId = q.servicioId
  if (q.pedidoId) v.pedidoId = q.pedidoId
  if (q.foto) v.foto = q.foto
  if (q.automatica) v.automatica = true
  if (q.respuesta) v.respuesta = q.respuesta
  return copia(v)
}

// ---------- Casos en atención al cliente (CU-61) ----------

/** Abre un caso y avisa a quienes lo ven. Si ya hay uno abierto igual para ese servicio lo devuelve, salvo con `aparte`. */
export function abrirCaso(
  db: DB,
  s: Servicio,
  d: { titulo: string; motivo: string; usuarioIds: (string | undefined)[]; quejaId?: string; aparte?: boolean },
  t: number,
): Caso {
  const usuarioIds = [...new Set(d.usuarioIds.filter((x): x is string => Boolean(x)))]
  const igual = !d.aparte && db.casos.find((c) => c.servicioId === s.id && c.titulo === d.titulo && c.estado === 'abierto')
  if (igual) {
    igual.usuarioIds = [...new Set([...igual.usuarioIds, ...usuarioIds])]
    return igual
  }
  const caso: Caso = { id: nuevoId('caso'), servicioId: s.id, titulo: d.titulo, motivo: d.motivo, estado: 'abierto', abiertoEn: t, usuarioIds }
  if (d.quejaId) caso.quejaId = d.quejaId
  db.casos.push(caso)
  for (const u of usuarioIds)
    notificar(db, u, { tipo: 'moderacion', titulo: `Caso abierto: ${d.titulo}`, texto: d.motivo, ir: { name: 'casos' } }, t)
  anotar(db, 'admin', `Caso en atención al cliente (${d.titulo}) por el servicio ${s.id}`)
  return caso
}

export function vistaCaso(c: Caso): CasoAtencion {
  const v: CasoAtencion = { id: c.id, servicioId: c.servicioId, titulo: c.titulo, motivo: c.motivo, estado: c.estado, abiertoEn: c.abiertoEn }
  if (c.resolucion) v.resolucion = c.resolucion
  if (c.resueltoEn !== undefined) v.resueltoEn = c.resueltoEn
  return v
}

/** Caso más reciente del servicio que ve este usuario. */
export function casoPara(db: DB, servicioId: string, usuarioId: string | undefined): CasoAtencion | undefined {
  if (!usuarioId) return undefined
  const c = db.casos
    .filter((x) => x.servicioId === servicioId && x.usuarioIds.includes(usuarioId))
    .sort((a, b) => b.abiertoEn - a.abiertoEn)[0]
  return c ? vistaCaso(c) : undefined
}

/** CU-27 / CU-67: un mandado de compras se cancela con compras ya hechas. */
export function teniaCompras(s: Servicio): boolean {
  return s.subtipo === 'compras' && Boolean(s.comprobante || s.listaCompras?.some((i) => i.comprado && !i.noHabia))
}

// ---------- Chat reabierto (CU-31) ----------

export function chatReabierto(db: DB, s: Servicio): boolean {
  return esFinal(s.estado) && Boolean(s.prestadorId) && Boolean(db.chats[s.id]?.reabierto)
}

/** El chat se puede leer y escribir: servicio activo con chat, o terminado y reabierto. */
export function chatAbierto(db: DB, s: Servicio): boolean {
  return (Boolean(s.chatVisible) && !esFinal(s.estado)) || chatReabierto(db, s)
}

// ---------- Bloqueos (CU-57) ----------

export function vistaBloqueo(db: DB, clienteId: string, prestadorId: string): BloqueoVista {
  const b = db.bloqueos.find((x) => x.clienteId === clienteId && x.prestadorId === prestadorId)
  const p = db.usuarios.find((u) => u.id === prestadorId)
  const prestador = p && esPrestador(p) ? p : undefined
  const quien = prestador?.rol === 'conductor_carga' ? 'Conductor' : 'Domiciliario'
  const s = b?.servicioId ? db.servicios.find((x) => x.id === b.servicioId) : undefined
  const vehiculo = prestador ? ` · ${NOMBRE_VEHICULO[prestador.vehiculo.tipo] ?? prestador.vehiculo.tipo}` : ''
  const v: BloqueoVista = {
    prestadorId,
    etiqueta: s ? `${quien} de tu servicio del ${diaCorto(s.creadoEn)}${vehiculo}` : `${quien} bloqueado${vehiculo}`,
    desde: b?.desde ?? 0,
  }
  if (b?.motivo) v.motivo = b.motivo
  return v
}
