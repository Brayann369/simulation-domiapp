// V10, La Plaza, Fase 6: métricas de un municipio (P13, sección 10). Las calcula la regla pura
// `calcularMetricas`; aquí solo se juntan los datos de la base.
import type { PlazaApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { calcularMetricas, type MandadoPlaza } from '@/domain/rules/plaza/metricas'
import type { MetricasPlaza } from '@/domain/types'
import { leer, type DB } from '../../db'
import { ahora } from '../../clock'
import { copia, red, usuarioDeSesion } from '../util'
import { moderadorObligatorio } from './moderacion'

/** Mandados pedidos desde "Pedir que me lo traigan", con el municipio de la publicación. */
function mandadosDelMercado(db: DB): MandadoPlaza[] {
  const lista: MandadoPlaza[] = []
  for (const r of db.plazaRecogidas) {
    if (!r.servicioId) continue
    const s = db.servicios.find((x) => x.id === r.servicioId)
    const p = db.plazaPublicaciones.find((x) => x.id === r.publicacionId)
    if (s && p) lista.push({ municipioId: p.municipioId, en: s.creadoEn })
  }
  return lista
}

export function metricasDe(db: DB, municipioId: string, t: number): MetricasPlaza {
  if (!db.municipios.some((m) => m.id === municipioId)) throw new ApiError('datos_invalidos', 'Elige un municipio válido')
  return calcularMetricas({ publicaciones: db.plazaPublicaciones, actividad: db.plazaActividad, mandados: mandadosDelMercado(db) }, municipioId, t)
}

export const plazaMetricasMock: Pick<PlazaApi, 'metricas'> = {
  async metricas(municipioId) {
    await red('lectura')
    const db = leer()
    moderadorObligatorio(db, usuarioDeSesion(db).id)
    return copia(metricasDe(db, municipioId, ahora()))
  },
}

/** Para PlazaSim, que actúa como el moderador sembrado. */
export const plazaMetricasSim = {
  metricas(municipioId: string): MetricasPlaza {
    return copia(metricasDe(leer(), municipioId, ahora()))
  },
}
