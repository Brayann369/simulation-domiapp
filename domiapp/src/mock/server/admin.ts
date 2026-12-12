// Acciones del administrador y del negocio. No forman parte de las apps de cliente y prestador:
// solo las usa el panel de simulación y los bots.
import { ApiError } from '@/api/errores'
import { CONFIG, NOMBRE_DOCUMENTO, TIEMPO } from '@/domain/config'
import type { Cliente, Prestador, TipoDocumento } from '@/domain/types'
import { esCliente, esPrestador } from '@/domain/types'
import { BOTS_NORMAL, leer, type ConfigBots, type DB } from '../db'

export type EscenarioNucleo =
  | 'normal'
  | 'nadie_acepta'
  | 'prestador_cancela'
  | 'falta_codigo'
  | 'nadie_aparece'
  | 'precio_sin_acuerdo'
  | 'compra_cara'
  | 'nadie_recibe_nino'
  // V7
  | 'falta_producto'
  | 'pago_no_aparece'
  | 'ruta_sin_minimo'
  // V9
  | 'nadie_se_postula'
  | 'trabajador_no_acepta'

export const ESCENARIOS_NUCLEO: { id: EscenarioNucleo; nombre: string; ayuda: string }[] = [
  { id: 'nadie_acepta', nombre: 'Nadie acepta', ayuda: 'Los bots rechazan: a los 5 min se pregunta otra ronda' },
  { id: 'prestador_cancela', nombre: 'Prestador cancela', ayuda: 'El bot acepta y cancela una vez; se busca otro' },
  { id: 'falta_codigo', nombre: 'Falta el código', ayuda: 'Nadie da el código: el caso se archiva' },
  { id: 'nadie_aparece', nombre: 'Nadie aparece', ayuda: 'Tras 3 min de espera se cancela sin castigo' },
  { id: 'precio_sin_acuerdo', nombre: 'Precio sin acuerdo', ayuda: 'El bot cliente rechaza todo precio (tarifa por acordar)' },
  { id: 'compra_cara', nombre: 'Compra de más de $100.000', ayuda: 'El bot anota precios altos: hay que acordar transferencia (CU-46)' },
  { id: 'nadie_recibe_nino', nombre: 'Nadie recibe al niño', ayuda: 'Tras 3 min el bot devuelve al niño a quien lo envió (CU-34 1a)' },
  { id: 'normal', nombre: 'Normal', ayuda: 'Restablece el comportamiento de los bots' },
]

/** V7: escenarios del negocio simulado (sección Negocios del simulador). */
export const ESCENARIOS_NEGOCIO: { id: EscenarioNucleo; nombre: string; ayuda: string }[] = [
  { id: 'falta_producto', nombre: 'Falta un producto', ayuda: 'Al confirmar, el negocio marca un producto como agotado (CU-37 2a)' },
  { id: 'pago_no_aparece', nombre: 'Pago no aparece', ayuda: 'El primer comprobante de cada pedido "no aparece"; el cliente lo vuelve a subir (CU-39 1a)' },
  { id: 'ruta_sin_minimo', nombre: 'Ruta sin mínimo', ayuda: 'Los clientes bot no completan las rutas: al cierre el negocio propone un precio mayor (CU-70 2a)' },
]
/** V9: escenarios de Trabajos (sección Trabajos del simulador). */
export const ESCENARIOS_TRABAJOS: { id: EscenarioNucleo; nombre: string; ayuda: string }[] = [
  { id: 'nadie_se_postula', nombre: 'Nadie se postula', ayuda: 'Los trabajadores bot reciben la recomendación pero no dicen "Me interesa"' },
  { id: 'trabajador_no_acepta', nombre: 'Trabajador no acepta', ayuda: 'El trabajador bot responde "No" a cada "Contraté a" (CU-82 3a): la publicación sigue abierta' },
]
import { ahora } from '../clock'
import { emitir } from '../bus'
import { anotar, avisarUsuario, buscarUsuario, copia, escribir } from './util'
import { aplicarRechazo } from './trabajo'
import { sumarFalta } from '@/domain/rules/retardos'
import { dinero } from '@/domain/formato'
import type { Pedido, Rodamiento, RutaCompartida } from '@/domain/types'
import * as P from './pedidosNucleo'
import { notificar } from './notificar'
import { fechaHora } from '@/domain/formato'

/** Pago de rodamiento esperando que el administrador lo revise (CU-51). */
export interface PagoEnRevision {
  prestadorId: string
  nombre: string
  rol: Prestador['rol']
  rodamientos: Rodamiento[]
  total: number
  comprobante?: string
  enviadoEn: number
}

function prestador(db: DB, id: string): Prestador {
  const u = buscarUsuario(db, id)
  if (!esPrestador(u)) throw new ApiError('no_permitido', 'No es un prestador')
  return u
}

function cliente(db: DB, id: string): Cliente {
  const u = buscarUsuario(db, id)
  if (!esCliente(u)) throw new ApiError('no_permitido', 'No es un cliente')
  return u
}

export const admin = {
  pendientes() {
    const db = leer()
    return {
      prestadores: copia(db.usuarios.filter(esPrestador).filter((p) => p.estadoCuenta === 'pendiente')),
      verificaciones: copia(db.usuarios.filter(esCliente).filter((c) => c.verificacion.estado === 'pendiente')),
    }
  },

  cuantosPendientes(): number {
    const p = admin.pendientes()
    return p.prestadores.length + p.verificaciones.length
  },

  /** CU-10 */
  aprobarPrestador(id: string, por: 'admin' | 'bot' = 'admin') {
    escribir((db) => {
      const p = prestador(db, id)
      p.documentos = p.documentos.map((d) => ({ ...d, estado: 'aprobado', motivoRechazo: undefined }))
      p.estadoCuenta = 'activa'
      p.motivoRechazo = undefined
      notificar(db, p.id, { tipo: 'cuenta', titulo: 'Registro aprobado', texto: '¡Bienvenido a DomiApp! Ya puedes empezar a trabajar', ir: { name: 'p-inicio' } }, ahora())
      anotar(db, por === 'bot' ? 'bot' : 'admin', `Registro aprobado: ${p.nombre}`)
    })
    avisarUsuario(id)
  },

  /** CU-10 flujo 3a */
  rechazarPrestador(id: string, documentos: TipoDocumento[], motivo: string) {
    if (documentos.length === 0) throw new ApiError('datos_invalidos', 'Elige qué documentos se rechazan')
    escribir((db) => {
      const p = prestador(db, id)
      p.documentos = p.documentos.map((d) =>
        documentos.includes(d.tipo)
          ? { ...d, estado: 'rechazado', motivoRechazo: motivo }
          : { ...d, estado: 'aprobado', motivoRechazo: undefined },
      )
      p.estadoCuenta = 'rechazada'
      p.motivoRechazo = motivo
      notificar(db, p.id, { tipo: 'cuenta', titulo: 'Revisa tus documentos', texto: motivo, ir: { name: 'p-pendiente' } }, ahora())
      anotar(db, 'admin', `Registro rechazado: ${p.nombre} (${documentos.map((d) => NOMBRE_DOCUMENTO[d]).join(', ')})`)
    })
    avisarUsuario(id)
  },

  /** CU-02 paso 2 */
  aprobarVerificacion(id: string, por: 'admin' | 'bot' = 'admin') {
    escribir((db) => {
      const c = cliente(db, id)
      c.verificacion = { ...c.verificacion, estado: 'aprobada', motivoRechazo: undefined }
      c.nivel = 'verificado'
      notificar(db, c.id, { tipo: 'cuenta', titulo: 'Verificación aprobada', texto: 'Ya eres Cliente verificado', ir: { name: 'c-perfil' } }, ahora())
      anotar(db, por === 'bot' ? 'bot' : 'admin', `Identidad verificada: ${c.nombre}`)
    })
    avisarUsuario(id)
  },

  /** CU-02 flujo 2a */
  rechazarVerificacion(id: string, motivo: string) {
    escribir((db) => {
      const c = cliente(db, id)
      c.verificacion = { ...c.verificacion, estado: 'rechazada', motivoRechazo: motivo }
      notificar(db, c.id, { tipo: 'cuenta', titulo: 'Verificación rechazada', texto: motivo, ir: { name: 'c-verificar' } }, ahora())
      anotar(db, 'admin', `Verificación rechazada: ${c.nombre} (${motivo})`)
    })
    avisarUsuario(id)
  },

  /** CU-11: solo con calificación de 4,5 o más (RN-12). */
  marcarResponsable(id: string, valor: boolean) {
    escribir((db) => {
      const p = prestador(db, id)
      if (p.rol !== 'domiciliario') throw new ApiError('no_permitido', 'Solo los domiciliarios pueden ser responsables')
      if (valor && p.calificacion < CONFIG.responsableCalificacionMinima)
        throw new ApiError('no_permitido', `Necesita ${CONFIG.responsableCalificacionMinima} estrellas o más`)
      p.responsable = valor
      anotar(db, 'admin', `${p.nombre} ${valor ? 'ahora es' : 'ya no es'} domiciliario responsable`)
    })
    avisarUsuario(id)
  },

  /** CU-59 (efecto en la app) */
  suspender(id: string, dias: number = CONFIG.quejas.suspensionDias) {
    escribir((db) => {
      const u = buscarUsuario(db, id)
      u.estadoCuenta = 'suspendida'
      u.suspendidaHasta = ahora() + dias * TIEMPO.DIA
      if (esPrestador(u)) u.disponibilidad = { activo: false }
      notificar(db, u.id, { tipo: 'cuenta', titulo: 'Cuenta suspendida', texto: `Tu cuenta está suspendida hasta el ${fechaHora(u.suspendidaHasta)}` }, ahora())
      anotar(db, 'admin', `Cuenta suspendida ${dias} días: ${u.nombre}`)
    })
    avisarUsuario(id)
  },

  /** CU-60 */
  levantarSuspension(id: string, por: 'admin' | 'sistema' = 'admin') {
    escribir((db) => {
      const u = buscarUsuario(db, id)
      u.estadoCuenta = 'activa'
      u.suspendidaHasta = undefined
      notificar(db, u.id, { tipo: 'cuenta', titulo: 'Tu cuenta está activa de nuevo', texto: 'Terminó la suspensión' }, ahora())
      anotar(db, por, `Suspensión levantada: ${u.nombre}`)
    })
    avisarUsuario(id)
  },

  /** RN-40: simula que el prestador entra desde otro celular. */
  entrarDesdeOtroCelular(usuarioId: string) {
    escribir((db) => {
      const u = prestador(db, usuarioId)
      const anterior = db.sesiones[u.id]
      db.sesiones[u.id] = `tel-otro-${Math.random().toString(36).slice(2, 6)}`
      anotar(db, 'sesion', `${u.nombre} entró desde otro celular`)
      if (anterior)
        emitir({
          tipo: 'sesion:cerrada',
          usuarioId: u.id,
          deviceId: anterior,
          motivo: 'Tu cuenta se abrió en otro celular, así que cerramos la sesión aquí.',
        })
    })
  },

  // ---------- V3: rodamiento y retardos (CU-50, CU-51, RN-03, RN-42) ----------

  /** Comprobantes de rodamiento por revisar, agrupados por prestador (el más antiguo primero). */
  pagosEnRevision(): PagoEnRevision[] {
    const db = leer()
    const porPrestador = new Map<string, PagoEnRevision>()
    for (const r of db.rodamientos) {
      if (r.estado !== 'en_revision') continue
      let pago = porPrestador.get(r.prestadorId)
      if (!pago) {
        const p = db.usuarios.find((u) => u.id === r.prestadorId)
        pago = {
          prestadorId: r.prestadorId,
          nombre: p?.nombre ?? r.prestadorId,
          rol: p && esPrestador(p) ? p.rol : 'domiciliario',
          rodamientos: [],
          total: 0,
          comprobante: r.comprobante,
          enviadoEn: r.enviadoEn ?? r.generadoEn,
        }
        porPrestador.set(r.prestadorId, pago)
      }
      pago.rodamientos.push(copia(r))
      pago.total += r.aPagar
      pago.enviadoEn = Math.max(pago.enviadoEn, r.enviadoEn ?? 0)
      pago.comprobante = r.comprobante ?? pago.comprobante
    }
    return [...porPrestador.values()].sort((a, b) => a.enviadoEn - b.enviadoEn)
  },

  /** CU-51: el administrador confirma el pago; el prestador queda al día. */
  confirmarPagoRodamiento(prestadorId: string, por: 'admin' | 'bot' = 'admin') {
    escribir((db) => {
      const p = prestador(db, prestadorId)
      const enRevision = db.rodamientos.filter((r) => r.prestadorId === p.id && r.estado === 'en_revision')
      if (!enRevision.length) throw new ApiError('nada_que_pagar', `${p.nombre} no tiene pagos en revisión`)
      const t = ahora()
      for (const r of enRevision) {
        r.estado = 'pagado'
        r.confirmadoEn = t
        r.motivoRechazo = undefined
      }
      const total = enRevision.reduce((x, r) => x + r.aPagar, 0)
      notificar(db, p.id, { tipo: 'rodamiento', titulo: 'Rodamiento confirmado', texto: `Recibimos tu pago de ${dinero(total)}. Estás al día`, ir: { name: 'p-ganancias' } }, t)
      anotar(db, por === 'bot' ? 'bot' : 'admin', `Pago de rodamiento confirmado: ${p.nombre} (${dinero(total)})`)
    })
    avisarUsuario(prestadorId)
  },

  /** CU-51 flujo alterno: comprobante rechazado; el prestador debe volver a pagar. */
  rechazarPagoRodamiento(prestadorId: string, motivo: string) {
    if (!motivo.trim()) throw new ApiError('datos_invalidos', 'Escribe el motivo del rechazo')
    escribir((db) => {
      const p = prestador(db, prestadorId)
      const enRevision = db.rodamientos.filter((r) => r.prestadorId === p.id && r.estado === 'en_revision')
      if (!enRevision.length) throw new ApiError('nada_que_pagar', `${p.nombre} no tiene pagos en revisión`)
      for (const r of enRevision) {
        r.estado = 'rechazado'
        r.motivoRechazo = motivo.trim()
      }
      notificar(db, p.id, { tipo: 'rodamiento', titulo: 'Comprobante rechazado', texto: motivo.trim(), ir: { name: 'p-ganancias' } }, ahora())
      anotar(db, 'admin', `Pago de rodamiento rechazado: ${p.nombre} (${motivo.trim()})`)
    })
    avisarUsuario(prestadorId)
  },

  /** RN-03: activa el periodo gratis (lanzamiento hace 20 días) o lo termina (hace 65 días). */
  fijarPeriodoGratis(activo: boolean) {
    const ids = escribir((db) => {
      db.config.fechaLanzamiento = ahora() - (activo ? 20 : 65) * TIEMPO.DIA
      anotar(db, 'admin', activo ? 'Periodo gratis activado (lanzamiento hace 20 días)' : 'Periodo gratis terminado (lanzamiento hace 65 días)')
      return db.usuarios.filter(esPrestador).map((p) => p.id)
    })
    ids.forEach(avisarUsuario)
  },

  /** CU-16: simula que el domiciliario rechazó (o dejó vencer) una oferta. */
  sumarRechazo(prestadorId: string) {
    const r = escribir((db) => {
      const p = prestador(db, prestadorId)
      if (p.rol !== 'domiciliario') throw new ApiError('no_permitido', 'Los conductores de carga no cuentan rechazos')
      return aplicarRechazo(db, prestadorId)
    })
    avisarUsuario(prestadorId)
    return r
  },

  /** RN-42: suma minutos al saldo de retardo del domiciliario (tope 60). */
  sumarRetardo(prestadorId: string, minutos: number) {
    escribir((db) => {
      const p = prestador(db, prestadorId)
      if (p.rol !== 'domiciliario') throw new ApiError('no_permitido', 'Los conductores de carga no tienen retardos')
      p.retardo = sumarFalta(p.retardo, minutos, ahora())
      anotar(db, 'admin', `+${minutos} min de retardo a ${p.nombre} (saldo ${p.retardo.minutos} min)`)
    })
    avisarUsuario(prestadorId)
  },

  /** Comportamiento de los bots del núcleo del servicio (simulador). */
  configurarBots(cambios: Partial<ConfigBots>) {
    escribir((db) => {
      db.config.bots = { ...db.config.bots, ...cambios }
    })
  },

  /** Escenarios de un toque del simulador (V4/V5). "normal" restablece todo. */
  escenario(nombre: EscenarioNucleo) {
    const cambios: Record<EscenarioNucleo, Partial<ConfigBots>> = {
      normal: {},
      nadie_acepta: { probAceptar: 0 },
      prestador_cancela: { probAceptar: 1, prestadorCancela: true },
      falta_codigo: { probAceptar: 1, darCodigo: false },
      nadie_aparece: { probAceptar: 1, clienteAparece: false },
      precio_sin_acuerdo: { probAceptar: 1, aceptarPrecioHasta: 0 },
      compra_cara: { probAceptar: 1, preciosCompraAltos: true },
      nadie_recibe_nino: { probAceptar: 1, recibenNino: false },
      falta_producto: { faltaProducto: true },
      pago_no_aparece: { pagoNoAparece: true },
      ruta_sin_minimo: { rutaSinMinimo: true },
      nadie_se_postula: { probPostularse: 0 },
      trabajador_no_acepta: { probAceptarContratacion: 0 },
    }
    escribir((db) => {
      db.config.bots = { ...BOTS_NORMAL, demoraAceptarSeg: [...BOTS_NORMAL.demoraAceptarSeg], ...cambios[nombre] }
      anotar(db, 'admin', `Escenario del simulador: ${[...ESCENARIOS_NUCLEO, ...ESCENARIOS_NEGOCIO, ...ESCENARIOS_TRABAJOS].find((e) => e.id === nombre)?.nombre ?? nombre}`)
    })
  },

  // ---------- V7: acciones del negocio (CU-37, CU-39, CU-40, CU-70) ----------
  // Las hace "el negocio" desde el simulador; en la bitácora quedan como 'negocio'.

  /** Pedidos sin terminar (más recientes primero) y rutas que no han terminado. */
  negocios(): { pedidos: Pedido[]; rutas: RutaCompartida[] } {
    const db = leer()
    return copia({
      pedidos: db.pedidos.filter((p) => !P.pedidoTerminado(p)).sort((a, b) => b.creadoEn - a.creadoEn),
      rutas: db.rutas.filter((r) => r.estado !== 'finalizada' && r.estado !== 'cancelada').sort((a, b) => a.saleEn - b.saleEn),
    })
  },

  /** CU-37 (y 2a con faltante: marca el último producto como agotado). */
  confirmarPedido(id: string, faltante = false) {
    accionNegocio(id, (db, t) => P.confirmarPedido(db, id, t, { faltante, exigirFaltante: faltante }))
  },

  /** CU-39 */
  confirmarPagoPedido(id: string) {
    accionNegocio(id, (db, t) => P.confirmarPago(db, id, t))
  },

  /** CU-39 1a */
  pagoNoAparece(id: string) {
    accionNegocio(id, (db, t) => P.marcarPagoNoAparece(db, id, t))
  },

  /** CU-40 / RN-19: domiciliario inmediato o programado (~20 min). */
  pedirDomiciliario(id: string, programado: boolean) {
    accionNegocio(id, (db, t) => {
      P.pedirDomiciliario(db, id, programado, t)
    })
  },

  /** CU-70: cierra la ruta ya (con o sin mínimo según el escenario). */
  cerrarRuta(id: string) {
    const ids = escribir((db) => {
      const r = P.rutaDe(db, id)
      const t = ahora()
      r.cierraEn = Math.min(r.cierraEn, t)
      P.cerrarRuta(db, r, t)
      anotar(db, 'negocio', `${P.negocioDe(db, r.negocioId).nombre} cerró la ruta desde el simulador`)
      return P.pedidosVivos(db, r).map((p) => p.clienteId)
    })
    ids.forEach(avisarUsuario)
  },

  /** Adelanta la salida de una ruta lista: en el siguiente tick busca domiciliario (CU-71). */
  salirRutaYa(id: string) {
    escribir((db) => {
      const r = P.rutaDe(db, id)
      if (r.estado !== 'lista') throw new ApiError('no_permitido', 'Solo sale una ruta lista (cerrada con el mínimo)')
      r.saleEn = ahora() + CONFIG.buscarAntesDeProgramadoMs
      anotar(db, 'negocio', `${P.negocioDe(db, r.negocioId).nombre} adelantó la salida de la ruta`)
    })
  },

  configurar(cambios: Partial<DB['config']>) {
    escribir((db) => {
      db.config = { ...db.config, ...cambios }
    })
  },
}

/** Acción del negocio sobre un pedido: escribe y avisa al cliente. */
function accionNegocio(id: string, fn: (db: DB, t: number) => void): void {
  const clienteId = escribir((db) => {
    const p = P.pedidoDe(db, id)
    fn(db, ahora())
    return p.clienteId
  })
  avisarUsuario(clienteId)
}
