// V10, La Plaza (Fase 6): métricas de un municipio para PlazaSim (P13, sección 10: publicaciones por día,
// usuarios que entraron, compartidos y mandados desde el Mercado). Funciones puras: reciben el instante del
// reloj simulado y nunca lo leen por su cuenta.
import { CONFIG, TIEMPO } from '@/domain/config'
import { claveDia, inicioDelDia } from '@/domain/rules/rodamiento'
import type { ActividadDiaPlaza, DiaMetricasPlaza, MetricasPlaza, PublicacionPlaza } from '@/domain/types'
import { alertasDelDia } from './alertas'

type ParaMetricas = Pick<PublicacionPlaza, 'municipioId' | 'estado' | 'publicadaEn' | 'alertaEnviadaEn'>

/** Un mandado pedido desde el Mercado: municipio de la publicación y cuándo se pidió. */
export interface MandadoPlaza {
  municipioId: string
  en: number
}

export interface EntradaMetricas {
  publicaciones: readonly ParaMetricas[]
  actividad: readonly ActividadDiaPlaza[]
  mandados: readonly MandadoPlaza[]
}

/** Claves de los últimos `n` días (hoy incluido), del más antiguo a hoy. */
export function ultimosDias(t: number, n: number): string[] {
  const hoy = inicioDelDia(t)
  // Mediodía de cada día: un cambio de hora no hace saltar ni repetir un día.
  return Array.from({ length: Math.max(0, n) }, (_, i) => claveDia(hoy - (n - 1 - i) * TIEMPO.DIA + 12 * TIEMPO.HORA))
}

/** Agrega a `visitantes` el usuario si aún no había entrado hoy al municipio. Devuelve true si cambió algo. */
export function registrarVisita(actividad: ActividadDiaPlaza[], municipioId: string, usuarioId: string, t: number): boolean {
  const d = diaDe(actividad, municipioId, t)
  if (d.visitantes.includes(usuarioId)) return false
  d.visitantes.push(usuarioId)
  return true
}

/** Cuenta un enlace compartido en el día y el municipio de la publicación. */
export function registrarCompartido(actividad: ActividadDiaPlaza[], municipioId: string, t: number): void {
  diaDe(actividad, municipioId, t).compartidos++
}

function diaDe(actividad: ActividadDiaPlaza[], municipioId: string, t: number): ActividadDiaPlaza {
  const dia = claveDia(t)
  let d = actividad.find((a) => a.municipioId === municipioId && a.dia === dia)
  if (!d) {
    d = { municipioId, dia, visitantes: [], compartidos: 0 }
    actividad.push(d)
  }
  return d
}

/** Métricas de los últimos `dias` días del municipio. */
export function calcularMetricas(e: EntradaMetricas, municipioId: string, t: number, dias: number = CONFIG.plaza.diasMetricas): MetricasPlaza {
  const claves = ultimosDias(t, dias)
  const enPeriodo = new Set(claves)
  const filas = new Map<string, DiaMetricasPlaza>(claves.map((dia) => [dia, { dia, publicaciones: 0, visitantes: 0, compartidos: 0, mandados: 0 }]))
  const personas = new Set<string>()

  for (const p of e.publicaciones) {
    if (p.municipioId !== municipioId || p.publicadaEn === undefined) continue
    const fila = filas.get(claveDia(p.publicadaEn))
    if (fila) fila.publicaciones++
  }
  for (const a of e.actividad) {
    if (a.municipioId !== municipioId || !enPeriodo.has(a.dia)) continue
    const fila = filas.get(a.dia)!
    fila.visitantes += a.visitantes.length
    fila.compartidos += a.compartidos
    for (const id of a.visitantes) personas.add(id)
  }
  for (const m of e.mandados) {
    if (m.municipioId !== municipioId) continue
    const fila = filas.get(claveDia(m.en))
    if (fila) fila.mandados++
  }

  const lista = [...filas.values()]
  const suma = (k: 'publicaciones' | 'compartidos' | 'mandados') => lista.reduce((n, f) => n + f[k], 0)
  return {
    municipioId,
    dias: lista,
    totales: {
      publicaciones: suma('publicaciones'),
      visitantes: personas.size,
      compartidos: suma('compartidos'),
      mandados: suma('mandados'),
      pendientes: e.publicaciones.filter((p) => p.municipioId === municipioId && p.estado === 'pendiente').length,
      alertasHoy: alertasDelDia(e.publicaciones, municipioId, t),
    },
  }
}
