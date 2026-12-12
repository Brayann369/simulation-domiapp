// CU-20, RN-11, RN-24, RN-42: a quién se le ofrece el servicio. Funciones puras.
import type { Id, PorteMoto, Prestador, Punto, Servicio, TipoPrestador } from '@/domain/types'
import { distanciaM } from './geo'
import { esResponsable } from './tipos'
import { ajusteVehiculo } from './acarreo'

export interface OpcionesAsignacion {
  ahora: number
  /** Prestadores con un servicio en curso o con otra oferta vigente. */
  ocupados: ReadonlySet<Id>
  /** Bloqueados por el cliente (RN-24). */
  bloqueados: readonly Id[]
  /** Rechazaron, dejaron vencer o no acordaron precio en esta ronda. */
  descartados: readonly Id[]
  /** Deben rodamiento (CU-52). */
  conRodamientoPendiente?: ReadonlySet<Id>
}

/** Acarreos solo para conductores de carga; lo demás solo para domiciliarios (RN-08). */
export function rolPara(s: Pick<Servicio, 'tipo'>): TipoPrestador {
  return s.tipo === 'acarreo' ? 'conductor_carga' : 'domiciliario'
}

export function cuentaActiva(p: Prestador, ahora: number): boolean {
  if (p.estadoCuenta === 'activa') return true
  return p.estadoCuenta === 'suspendida' && p.suspendidaHasta !== undefined && p.suspendidaHasta <= ahora
}

/** RN-42: está esperando para volver a la fila. */
export function esperandoFila(p: Prestador, ahora: number): boolean {
  return p.disponibilidad.vuelveALaFilaEn !== undefined && p.disponibilidad.vuelveALaFilaEn > ahora
}

/** 0 = la moto que prefiere el cliente, 1 = otra moto, 2 = otro vehículo. Sin preferencia, todos iguales. */
function ajusteMoto(p: Prestador, moto?: PorteMoto): number {
  if (!moto) return 0
  if (p.vehiculo.tipo !== 'moto') return 2
  return p.vehiculo.porte === moto ? 0 : 1
}

/**
 * Candidatos en el orden en que se les ofrece el servicio: el más cercano al origen primero
 * (RN-11) y, al final, los que esperan para volver a la fila (RN-42: se les ofrece solo si no
 * hay nadie más). Si el cliente prefiere un tipo de moto, esas van antes que las más cercanas; en el acarreo
 * del Diseño 2, el vehículo pedido va primero, luego los más grandes y al final los más pequeños.
 */
export function ordenarCandidatos(servicio: Pick<Servicio, 'tipo' | 'origen' | 'moto'> & { carga?: Pick<NonNullable<Servicio['carga']>, 'vehiculo'> }, prestadores: readonly Prestador[], o: OpcionesAsignacion): Prestador[] {
  const rol = rolPara(servicio)
  const origen = servicio.origen.punto
  return prestadores
    .filter(
      (p) =>
        p.rol === rol &&
        cuentaActiva(p, o.ahora) &&
        p.disponibilidad.activo &&
        !o.ocupados.has(p.id) &&
        !o.conRodamientoPendiente?.has(p.id) &&
        !o.bloqueados.includes(p.id) &&
        !o.descartados.includes(p.id),
    )
    .map((p) => ({ p, d: distanciaM(p.ubicacion, origen), espera: esperandoFila(p, o.ahora), moto: ajusteMoto(p, servicio.moto) + (servicio.carga?.vehiculo ? ajusteVehiculo(p.vehiculo.tipo, servicio.carga.vehiculo) : 0) }))
    .sort((a, b) => Number(a.espera) - Number(b.espera) || a.moto - b.moto || a.d - b.d || a.p.id.localeCompare(b.p.id))
    .map((x) => x.p)
}

/**
 * CU-47 / RN-12: responsables libres (cuenta activa, en turno o esperando la fila, sin servicio ni
 * oferta, sin deuda y no bloqueados), mejor calificados primero y luego los más cercanos al origen.
 */
export function ordenarResponsables(origen: Punto, prestadores: readonly Prestador[], o: OpcionesAsignacion): Prestador[] {
  return prestadores
    .filter(
      (p) =>
        esResponsable(p) &&
        cuentaActiva(p, o.ahora) &&
        p.disponibilidad.activo &&
        !o.ocupados.has(p.id) &&
        !o.conRodamientoPendiente?.has(p.id) &&
        !o.bloqueados.includes(p.id) &&
        !o.descartados.includes(p.id),
    )
    .map((p) => ({ p, d: distanciaM(p.ubicacion, origen) }))
    .sort((a, b) => b.p.calificacion - a.p.calificacion || a.d - b.d || a.p.id.localeCompare(b.p.id))
    .map((x) => x.p)
}
