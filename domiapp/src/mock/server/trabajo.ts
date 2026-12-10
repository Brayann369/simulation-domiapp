// CU-12..CU-16, CU-52: turno del domiciliario y activación del conductor de carga.
// Las reglas (RN-05, RN-06, RN-42) viven en domain/rules; aquí solo se aplican sobre la base.
import type { ResumenTrabajo, TrabajoApi } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG, TIEMPO } from '@/domain/config'
import { dinero } from '@/domain/formato'
import {
  estadoTurno,
  rechazosDelDia,
  registrarRechazo,
  retardoAlTerminar,
  sumarFalta,
  vencerSaldo,
  volverALaFila,
  type ExcepcionRechazo,
} from '@/domain/rules/retardos'
import { claveDia, rodamientosQueBloquean } from '@/domain/rules/rodamiento'
import type { EstadoServicio, Prestador } from '@/domain/types'
import { leer, type DB } from '../db'
import { ahora } from '../clock'
import { anotar, avisarUsuario, buscarPrestador, comoPrestador, copia, escribir, estadoEfectivo, red, usuarioDeSesion } from './util'

const EN_CURSO: EstadoServicio[] = ['acordando_precio', 'en_camino_recoger', 'en_camino_entregar']

export function tieneServicioEnCurso(db: DB, prestadorId: string): boolean {
  return db.servicios.some((s) => s.prestadorId === prestadorId && EN_CURSO.includes(s.estado))
}

/** CU-52: lo que debe de rodamiento (pendiente, rechazado o en revisión con valor). */
export function deudaRodamiento(db: DB, prestadorId: string): number {
  return rodamientosQueBloquean(db.rodamientos.filter((r) => r.prestadorId === prestadorId)).reduce((t, r) => t + r.aPagar, 0)
}

/** Lanza rodamiento_pendiente si el prestador debe rodamiento. */
function exigirRodamientoAlDia(db: DB, p: Prestador, accion: string): void {
  const bloquean = rodamientosQueBloquean(db.rodamientos.filter((r) => r.prestadorId === p.id))
  if (!bloquean.length) return
  const total = bloquean.reduce((t, r) => t + r.aPagar, 0)
  const porPagar = bloquean.filter((r) => r.estado !== 'en_revision').reduce((t, r) => t + r.aPagar, 0)
  if (porPagar === 0)
    throw new ApiError('rodamiento_pendiente', `Tu pago de rodamiento de ${dinero(total)} está en revisión. Podrás ${accion} cuando DomiApp lo confirme.`)
  throw new ApiError('rodamiento_pendiente', `Debes ${dinero(porPagar)} de rodamiento. Págalo para ${accion}.`)
}

export function calcularResumen(db: DB, prestador: Prestador, t = ahora()): ResumenTrabajo {
  const p = estadoEfectivo(prestador, t) as Prestador
  const disp = p.disponibilidad
  const esDomi = p.rol === 'domiciliario'
  const saldo = esDomi ? vencerSaldo(p.retardo, t) : { minutos: 0 }
  const activo = Boolean(disp.activo)
  return {
    prestador: copia(p),
    activo,
    iniciadoEn: activo ? disp.desde : undefined,
    minimoCumplidoEn: esDomi && activo && disp.desde !== undefined ? estadoTurno(disp.desde, t).cumpleEn : undefined,
    vuelveALaFilaEn: activo && esDomi && disp.vuelveALaFilaEn !== undefined && disp.vuelveALaFilaEn > t ? disp.vuelveALaFilaEn : undefined,
    retardo: {
      saldoMin: saldo.minutos,
      maximoMin: CONFIG.retardo.saldoMaximoMin,
      venceEn:
        saldo.minutos > 0 && saldo.ultimaFaltaEn !== undefined
          ? saldo.ultimaFaltaEn + CONFIG.retardo.venceTrasDias * TIEMPO.DIA
          : undefined,
    },
    rechazosHoy: esDomi ? rechazosDelDia(p.rechazos, claveDia(t)) : 0,
    rechazosGratis: CONFIG.rechazos.gratisPorDia,
    serviciosTurno: activo ? (disp.serviciosTurno ?? 0) : 0,
    tieneServicioEnCurso: tieneServicioEnCurso(db, p.id),
    deudaRodamiento: deudaRodamiento(db, p.id),
  }
}

/** Aplica el cambio al prestador de la sesión, avisa a las pestañas y devuelve el resumen. */
async function cambiar(fn: (p: Prestador, db: DB, t: number) => void): Promise<ResumenTrabajo> {
  await red()
  const r = escribir((db) => {
    const p = comoPrestador(usuarioDeSesion(db))
    const t = ahora()
    fn(p, db, t)
    return calcularResumen(db, p, t)
  })
  avisarUsuario(r.prestador.id)
  return r
}

function exigirCuentaActiva(p: Prestador, t: number): void {
  if (estadoEfectivo(p, t).estadoCuenta !== 'activa')
    throw new ApiError('no_permitido', 'Tu cuenta no está activa, así que todavía no puedes trabajar')
}

// ---------- Funciones internas (servidor, simulador y versiones siguientes) ----------

/**
 * CU-16 / RN-06: registra un rechazo (o una oferta vencida) del prestador. Opera dentro de
 * mutar(); quien llama debe avisar con avisarUsuario(prestadorId). El conductor de carga no
 * cuenta rechazos (RN-08).
 */
export function aplicarRechazo(db: DB, prestadorId: string, excepcion?: ExcepcionRechazo): { rechazosHoy: number; minutos: number } {
  const p = buscarPrestador(db, prestadorId)
  if (p.rol !== 'domiciliario') return { rechazosHoy: 0, minutos: 0 }
  const t = ahora()
  const dia = claveDia(t)
  const { registro, minutos } = registrarRechazo(p.rechazos, dia, excepcion)
  p.rechazos = registro
  if (minutos > 0) p.retardo = sumarFalta(p.retardo, minutos, t)
  const cantidad = rechazosDelDia(registro, dia)
  anotar(
    db,
    'sistema',
    excepcion
      ? `${p.nombre} rechazó un servicio sin castigo (${excepcion.replace(/_/g, ' ')})`
      : `${p.nombre} lleva ${cantidad} ${cantidad === 1 ? 'rechazo' : 'rechazos'} hoy${minutos > 0 ? `; +${minutos} min de retardo (saldo ${p.retardo.minutos} min)` : ''}`,
  )
  return { rechazosHoy: cantidad, minutos }
}

/**
 * RN-42: al finalizar un servicio el prestador vuelve a la fila. Suma el servicio al turno y,
 * si es domiciliario con saldo de retardo, aplica la espera. Opera dentro de mutar(); quien
 * llama debe avisar con avisarUsuario(prestadorId).
 */
export function volverALaFilaTrasServicio(db: DB, prestadorId: string): { esperaMin: number } {
  const p = buscarPrestador(db, prestadorId)
  if (!p.disponibilidad.activo) return { esperaMin: 0 }
  p.disponibilidad.serviciosTurno = (p.disponibilidad.serviciosTurno ?? 0) + 1
  if (p.rol !== 'domiciliario') return { esperaMin: 0 }
  const t = ahora()
  const r = volverALaFila(p.retardo, t)
  p.retardo = r.saldo
  p.disponibilidad.vuelveALaFilaEn = r.esperaMin > 0 ? r.vuelveEn : undefined
  if (r.esperaMin > 0) anotar(db, 'sistema', `${p.nombre} vuelve a la fila en ${r.esperaMin} min (retardo)`)
  return { esperaMin: r.esperaMin }
}

// ---------- API del prestador ----------

export const trabajoMock: TrabajoApi = {
  async resumen() {
    await red('lectura')
    const db = leer()
    const p = comoPrestador(usuarioDeSesion(db))
    return calcularResumen(db, p)
  },

  /** CU-12 */
  async iniciarTurno() {
    return cambiar((p, db, t) => {
      if (p.rol !== 'domiciliario') throw new ApiError('no_permitido', 'Solo los domiciliarios inician turno')
      exigirCuentaActiva(p, t)
      if (p.disponibilidad.activo) throw new ApiError('ya_en_turno', 'Ya estás en turno')
      exigirRodamientoAlDia(db, p, 'iniciar turno')
      const r = volverALaFila(p.retardo, t)
      p.retardo = r.saldo
      p.disponibilidad = {
        activo: true,
        desde: t,
        vuelveALaFilaEn: r.esperaMin > 0 ? r.vuelveEn : undefined,
        serviciosTurno: 0,
      }
      anotar(
        db,
        'sistema',
        r.esperaMin > 0
          ? `${p.nombre} inició turno; vuelve a la fila en ${r.esperaMin} min`
          : `${p.nombre} inició turno; entra a la fila de una vez`,
      )
    })
  },

  /** CU-13 / CU-14 */
  async terminarTurno(opciones) {
    return cambiar((p, db, t) => {
      if (p.rol !== 'domiciliario') throw new ApiError('no_permitido', 'Solo los domiciliarios terminan turno')
      if (!p.disponibilidad.activo) throw new ApiError('fuera_de_turno', 'No estás en turno')
      if (tieneServicioEnCurso(db, p.id))
        throw new ApiError('servicio_en_curso', 'Termina el servicio en curso antes de terminar el turno')
      const minutos = retardoAlTerminar(p.disponibilidad.desde ?? t, t)
      if (minutos > 0 && !opciones?.aceptaRetardo)
        throw new ApiError('turno_incompleto', `Si terminas ahora se te suman ${minutos} minutos de retardo`)
      if (minutos > 0) p.retardo = sumarFalta(p.retardo, minutos, t)
      const servicios = p.disponibilidad.serviciosTurno ?? 0
      p.disponibilidad = { activo: false }
      anotar(
        db,
        'sistema',
        `${p.nombre} terminó turno (${servicios} ${servicios === 1 ? 'servicio' : 'servicios'})${minutos > 0 ? `; +${minutos} min de retardo por turno incompleto` : ''}`,
      )
    })
  },

  /** CU-15 */
  async activar(activo) {
    return cambiar((p, db, t) => {
      if (p.rol !== 'conductor_carga') throw new ApiError('no_permitido', 'Solo los conductores de carga se activan; tú inicias turno')
      if (activo === p.disponibilidad.activo) return
      if (activo) {
        exigirCuentaActiva(p, t)
        exigirRodamientoAlDia(db, p, 'activarte')
        p.disponibilidad = { activo: true, desde: t, serviciosTurno: 0 }
        anotar(db, 'sistema', `${p.nombre} se activó para acarreos`)
      } else {
        if (tieneServicioEnCurso(db, p.id))
          throw new ApiError('servicio_en_curso', 'Termina el acarreo en curso antes de desactivarte')
        p.disponibilidad = { activo: false }
        anotar(db, 'sistema', `${p.nombre} se desactivó`)
      }
    })
  },
}
