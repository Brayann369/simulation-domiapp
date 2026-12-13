// Base de datos simulada: vive en memoria y se guarda en localStorage, compartida por todas las
// pestañas. Toda escritura pasa por mutar(), que relee lo último guardado, aplica el cambio,
// guarda y avisa a las demás pestañas.
import type { CasoAtencion, CategoriaQueja, Notificacion, PreferenciasNotificacion } from '@/api/contratos'
import type {
  AccionModeracionPlaza,
  ComentarioPlaza,
  DenunciaPlaza,
  SancionPlaza,
  ReportePlaza,
  SolicitudRecogidaPlaza,
  ActividadDiaPlaza,
  MeGustaPlaza,
  AcuerdoTrabajo,
  AlertaTrabajo,
  ChatTrabajo,
  ConteoDia,
  Direccion,
  EntradaBitacora,
  MensajeChat,
  MensajeNegocio,
  MensajeTrabajo,
  Municipio,
  Negocio,
  Oficio,
  OficioPropuesto,
  Pedido,
  PerfilPlaza,
  PerfilTrabajador,
  Producto,
  Publicacion,
  PublicacionPlaza,
  ReporteTrabajos,
  Resena,
  Rodamiento,
  RutaCompartida,
  Servicio,
  Usuario,
} from '@/domain/types'
import { esPrestador } from '@/domain/types'
import { conductoresNuevos, crearSeed, ponerPortes, sembrarModeracion } from './seed'
import { ponerRetratos } from './seed/retratos'
import { SEMILLA_TRABAJOS, sembrarTrabajos } from './seed/trabajos'
import { SEMILLA_PLAZA, sembrarPlaza } from './seed/plaza'
import { vaciarArchivos } from '@/platform/archivos'
import { emitir, escuchar } from './bus'

export const DB_VERSION = 11
const CLAVE = 'domiapp:db'
/** Fuera de la base a propósito: el latido no debe disparar el aviso de "cambio" a las pestañas. */
export const CLAVE_PRESENCIA = 'domiapp:presencia'

export interface RegistroOtp {
  codigo: string
  enviadoEn: number
  expira: number
  verificadoEn?: number
}

/** Cómo se comportan los bots (simulador, escenarios del núcleo). */
export interface ConfigBots {
  /** Probabilidad (0 a 1) de que un bot prestador acepte la oferta. */
  probAceptar: number
  /** Segundos (reloj simulado) que tarda un bot en responder la oferta. */
  demoraAceptarSeg: [number, number]
  /** Quien está en el origen o el destino da el código (false = escenario "Falta el código"). */
  darCodigo: boolean
  /** El bot cliente acepta precios hasta este valor (0 = "Precio sin acuerdo"). */
  aceptarPrecioHasta: number
  /** false = escenario "Nadie aparece" en el punto de recogida o entrega. */
  clienteAparece: boolean
  /** El bot prestador cancela una vez cada servicio que acepta (escenario "Prestador cancela"). */
  prestadorCancela: boolean
  /** V6: el bot prestador anota precios altos en las compras (escenario "Compra de más de $100.000"). */
  preciosCompraAltos: boolean
  /** V6: alguien recibe al niño en el destino (false = escenario "Nadie recibe al niño"). */
  recibenNino: boolean
  // --- V7: negocio simulado y clientes bot de pedidos ---
  /** Segundos (reloj simulado) que tarda el negocio en confirmar un pedido o un pago (CU-37, CU-39). */
  demoraNegocioSeg: [number, number]
  /** Escenario "Falta un producto": al confirmar, el negocio marca un ítem como faltante (CU-37 2a). */
  faltaProducto: boolean
  /** Escenario "Pago no aparece": el primer comprobante de cada pedido no aparece (CU-39 1a). */
  pagoNoAparece: boolean
  /** Escenario "Ruta sin mínimo": los clientes bot no completan las rutas (CU-70 2a). */
  rutaSinMinimo: boolean
  /** Probabilidad (0 a 1) de que el negocio pida el domiciliario programado (~20 min) en vez de inmediato. */
  probProgramado: number
  // --- V9: Trabajos (opcionales: una base de antes no los tiene y se usa BOTS_NORMAL) ---
  /** Probabilidad (0 a 1) de que un trabajador bot notificado se postule (0 = escenario "Nadie se postula"). */
  probPostularse?: number
  /** Segundos (reloj simulado) que tarda un trabajador bot en decir "Me interesa". */
  demoraPostularseSeg?: [number, number]
  /** Probabilidad (0 a 1) de que un trabajador bot acepte un "Contraté a" (0 = escenario "Trabajador no acepta"). */
  probAceptarContratacion?: number
  // --- V10: La Plaza ---
  /** Vecinos, alcaldía, negocio y domiciliario bot publican, comentan y reportan solos (undefined = sí). */
  plazaActivos?: boolean
}

/** Fase 6: tareas periódicas de los bots de La Plaza. */
export type TareaBotPlaza = 'comentario' | 'meGusta' | 'comunicado' | 'promocion' | 'reporte'

export { BOTS_NORMAL } from './seed'

/** Estado del chat de un servicio: desde qué mensaje lo ve el prestador actual y qué leyó cada uno. */
export interface EstadoChat {
  /** Índice (dentro de los mensajes del servicio) desde el que se muestra el chat al prestador actual. */
  desde: number
  /** Cuántos mensajes del servicio había cuando cada uno abrió el chat. */
  leidos: { cliente: number; prestador: number }
  /** V8 / CU-31: el administrador reabrió el chat de un servicio terminado por un reclamo. */
  reabierto?: boolean
}

/** Acción de un bot: cuándo le toca (reloj simulado) y qué decidió. hecho = ya lo hizo una vez. */
export interface PlanBot {
  en: number
  si?: boolean
  hecho?: boolean
}

/** Queja de la V5–V7 (solo automáticas, RN-30). Se migra a `Queja` al cargar una base vieja. */
export interface QuejaV5 {
  prestadorId: string
  servicioId: string
  en: number
  motivo: string
}

/**
 * V8: queja (CU-58, CU-26 2a) o queja automática (RN-30). `contra.id` es el usuario o negocio
 * contra el que va; `autorId` falta en las automáticas.
 */
export interface Queja {
  id: string
  autor: 'cliente' | 'prestador' | 'sistema'
  autorId?: string
  contra: { tipo: 'prestador' | 'cliente' | 'negocio'; id: string }
  servicioId?: string
  pedidoId?: string
  categoria: CategoriaQueja
  descripcion: string
  foto?: string
  automatica?: boolean
  estado: 'recibida' | 'en_revision' | 'resuelta'
  respuesta?: string
  respondidaEn?: number
  en: number
}

/** CU-61: caso en atención al cliente y quiénes lo ven. */
export interface Caso extends CasoAtencion {
  usuarioIds: string[]
  quejaId?: string
}

/** CU-57: bloqueo de un prestador por un cliente (espejo de `Cliente.bloqueados` con sus datos). */
export interface Bloqueo {
  clienteId: string
  prestadorId: string
  servicioId?: string
  motivo?: string
  desde: number
}

export interface DB {
  version: number
  reloj: { baseReal: number; baseSim: number; velocidad: number }
  config: {
    fechaLanzamiento: number
    autoAprobar: boolean
    autoAprobarSeg: number
    latencia: boolean
    bots: ConfigBots
  }
  municipios: Municipio[]
  direcciones: Direccion[]
  usuarios: Usuario[]
  negocios: Negocio[]
  productos: Producto[]
  servicios: Servicio[]
  /** CU-50: rodamientos diarios de los prestadores. */
  rodamientos: Rodamiento[]
  /** Clave (YYYY-MM-DD) del último día cerrado por el Temporizador. */
  ultimoCierre: string
  otps: Record<string, RegistroOtp>
  /** Prestador → deviceId del único celular con sesión abierta (RN-40). */
  sesiones: Record<string, string>
  bitacora: EntradaBitacora[]
  /** CU-28: mensajes de los chats de servicio. */
  mensajes: MensajeChat[]
  chats: Record<string, EstadoChat>
  /** V8: quejas de clientes y prestadores y automáticas (RN-30). */
  quejas: Queja[]
  /** Acciones de bots programadas (clave que empieza con el id del servicio). */
  botPlanes: Record<string, PlanBot>
  // --- V7 ---
  /** CU-36..CU-40 */
  pedidos: Pedido[]
  /** CU-30: chat persistente cliente ↔ negocio. */
  mensajesNegocio: MensajeNegocio[]
  /** chatId → cuántos mensajes del chat ya leyó el cliente. */
  chatsNegocio: Record<string, number>
  /** CU-55 */
  resenas: Resena[]
  /** CU-69 / CU-70 */
  rutas: RutaCompartida[]
  /** Acciones programadas del negocio simulado y de los clientes bot de pedidos (clave con el id del pedido o del chat). */
  botPlanesNegocio: Record<string, PlanBot>
  // --- V8 ---
  /** CU-61 */
  casos: Caso[]
  /** CU-57 */
  bloqueos: Bloqueo[]
  /** Usuario → sus notificaciones, la más reciente primero (máximo 50). */
  notificaciones: Record<string, Notificacion[]>
  /** Usuario → preferencias de sonido y vibración (sin valor = ambas activas). */
  preferenciasNotif: Record<string, PreferenciasNotificacion>
  // --- V9: Trabajos (P12) ---
  /** RN-49 / CU-87 */
  oficios: Oficio[]
  /** CU-72 3a: oficios escritos en "Otro". */
  oficiosPropuestos: OficioPropuesto[]
  perfilesTrabajador: PerfilTrabajador[]
  publicaciones: Publicacion[]
  chatsTrabajo: ChatTrabajo[]
  mensajesTrabajo: MensajeTrabajo[]
  acuerdosTrabajo: AcuerdoTrabajo[]
  alertasTrabajo: AlertaTrabajo[]
  reportesTrabajo: ReporteTrabajos[]
  /** RN-57: trabajador → recomendaciones que recibió hoy. */
  recomendacionesDia: Record<string, ConteoDia>
  /** Acciones programadas de los bots de Trabajos. */
  botPlanesTrabajos: Record<string, PlanBot>
  /** Versión de los datos sembrados de Trabajos (mock/seed/trabajos.ts). */
  semillaTrabajos: number
  // --- V10: La Plaza (P13) ---
  /** Nivel, verificación y rol de cada usuario o negocio en La Plaza. */
  plazaPerfiles: PerfilPlaza[]
  /** Nada se borra (RN-87): eliminar cambia el estado. */
  plazaPublicaciones: PublicacionPlaza[]
  /** Bitácora de moderación (aprobar, rechazar…). */
  plazaAcciones: AccionModeracionPlaza[]
  /** Fase 2: comentarios (nunca se borran) y Me gusta. */
  plazaComentarios: ComentarioPlaza[]
  plazaMeGusta: MeGustaPlaza[]
  /** Fase 3: denuncias (RN-77, RN-78), sanciones (RN-85) y la lista de palabras prohibidas. */
  plazaDenuncias: DenunciaPlaza[]
  plazaSanciones: SancionPlaza[]
  plazaPalabras: string[]
  /** Fase 4: reportes de los domiciliarios (CU-104, CU-107). */
  plazaReportes: ReportePlaza[]
  /** Fase 5 (CU-102): "Pedir que me lo traigan". */
  plazaRecogidas: SolicitudRecogidaPlaza[]
  /** Fase 6: visitantes y compartidos por municipio y día (métricas de PlazaSim). */
  plazaActividad: ActividadDiaPlaza[]
  /** Fase 6: cuándo le toca otra vez a cada bot de La Plaza (reloj simulado). */
  plazaBots: Partial<Record<TareaBotPlaza, number>>
  /** Versión de los datos sembrados de La Plaza (mock/seed/plaza.ts). */
  semillaPlaza: number
}

export class AlmacenamientoLlenoError extends Error {}

let cache: DB | null = null

function crearNueva(): DB {
  const ahora = Date.now()
  return {
    version: DB_VERSION,
    reloj: { baseReal: ahora, baseSim: ahora, velocidad: 1 },
    ...crearSeed(ahora),
  }
}

function cargar(): DB {
  const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(CLAVE)
  if (raw) {
    try {
      const db = JSON.parse(raw) as DB
      // Una pestaña con código viejo (recarga en caliente) puede haber guardado la versión sin las
      // colecciones nuevas: en ese caso se vuelve a sembrar.
      if (db.version === DB_VERSION && Array.isArray(db.rutas) && Array.isArray(db.pedidos) && Array.isArray(db.casos) && Array.isArray(db.oficios) && Array.isArray(db.plazaPublicaciones)) {
        // V9 y V10: cada entrega de Trabajos y cada fase de La Plaza agregan sus datos sin borrar los demás.
        if ((db.semillaTrabajos ?? 0) < SEMILLA_TRABAJOS || (db.semillaPlaza ?? 0) < SEMILLA_PLAZA) {
          if ((db.semillaTrabajos ?? 0) < SEMILLA_TRABAJOS) sembrarTrabajos(db, tiempoSimulado(db))
          if ((db.semillaPlaza ?? 0) < SEMILLA_PLAZA) sembrarPlaza(db, tiempoSimulado(db))
          guardar(db)
        }
        return db
      }
      // V8: una base de la V7 se migra sin perder datos (quejas automáticas incluidas).
      if (db.version === 5 && Array.isArray(db.rutas) && Array.isArray(db.pedidos)) {
        const migrada = migrarDesdeV5(db)
        guardar(migrada)
        return migrada
      }
      // Tipo de moto en los domiciliarios de prueba, sin borrar lo demás.
      if (db.version === 6 && Array.isArray(db.rutas) && Array.isArray(db.pedidos) && Array.isArray(db.casos)) {
        const migrada = migrarDesdeV6(db)
        guardar(migrada)
        return migrada
      }
      // Retratos de los domiciliarios de prueba, sin borrar lo demás.
      if (db.version === 7 && Array.isArray(db.rutas) && Array.isArray(db.pedidos) && Array.isArray(db.casos)) {
        const migrada = migrarDesdeV7(db)
        guardar(migrada)
        return migrada
      }
      // Conductor de prueba con camión grande (Acarreo, Diseño 2), sin borrar lo demás.
      if (db.version === 8 && Array.isArray(db.rutas) && Array.isArray(db.pedidos) && Array.isArray(db.casos)) {
        const migrada = migrarDesdeV8(db)
        guardar(migrada)
        return migrada
      }
      // V9: colecciones de Trabajos y lista de oficios, sin borrar lo demás.
      if (db.version === 9 && Array.isArray(db.rutas) && Array.isArray(db.pedidos) && Array.isArray(db.casos)) {
        const migrada = migrarDesdeV9(db)
        guardar(migrada)
        return migrada
      }
      // V10: colecciones de La Plaza, sin borrar lo demás.
      if (db.version === 10 && Array.isArray(db.rutas) && Array.isArray(db.pedidos) && Array.isArray(db.oficios)) {
        const migrada = migrarDesdeV10(db)
        guardar(migrada)
        return migrada
      }
    } catch {
      // datos dañados: se vuelve a sembrar
    }
  }
  const nueva = crearNueva()
  guardar(nueva)
  return nueva
}

/** V7 → V8: quejas a la estructura nueva, colecciones nuevas y datos de ejemplo de moderación. */
export function migrarDesdeV5(vieja: DB): DB {
  const db = vieja
  const anteriores = (vieja.quejas ?? []) as (Queja | QuejaV5)[]
  db.quejas = anteriores.map((q, i): Queja =>
    'contra' in q
      ? q
      : {
          id: `q-migrada-${i + 1}`,
          autor: 'sistema',
          contra: { tipo: 'prestador', id: q.prestadorId },
          servicioId: q.servicioId,
          categoria: 'otro',
          descripcion: q.motivo,
          automatica: true,
          estado: 'recibida',
          en: q.en,
        },
  )
  db.casos = db.casos ?? []
  db.notificaciones = db.notificaciones ?? {}
  db.preferenciasNotif = db.preferenciasNotif ?? {}
  db.bloqueos = db.bloqueos ?? []
  const t = db.reloj.baseSim + (Date.now() - db.reloj.baseReal) * db.reloj.velocidad
  sembrarModeracion(db, t)
  return migrarDesdeV6(db)
}

/** Tipo de moto de los domiciliarios de prueba. */
export function migrarDesdeV6(db: DB): DB {
  ponerPortes(db.usuarios.filter(esPrestador))
  return migrarDesdeV7(db)
}

/** Retratos dibujados de los domiciliarios de prueba que no tienen foto. */
export function migrarDesdeV7(db: DB): DB {
  ponerRetratos(db.usuarios.filter(esPrestador))
  return migrarDesdeV8(db)
}

/** Conductor de prueba con camión grande (Acarreo, Diseño 2). */
export function migrarDesdeV8(db: DB): DB {
  db.usuarios.push(...conductoresNuevos(db.usuarios, tiempoSimulado(db)))
  return migrarDesdeV9(db)
}

/** V9: colecciones de Trabajos (P12) y sus datos sembrados. */
export function migrarDesdeV9(db: DB): DB {
  sembrarTrabajos(db, tiempoSimulado(db))
  return migrarDesdeV10(db)
}

/** V10: colecciones de La Plaza (P13) y sus datos sembrados. */
export function migrarDesdeV10(db: DB): DB {
  sembrarPlaza(db, tiempoSimulado(db))
  db.version = DB_VERSION
  return db
}

/** Hora del reloj simulado de una base que todavía no es la de la memoria (migraciones). */
function tiempoSimulado(db: Pick<DB, 'reloj'>): number {
  return db.reloj.baseSim + (Date.now() - db.reloj.baseReal) * db.reloj.velocidad
}

function guardar(db: DB): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(CLAVE, JSON.stringify(db))
  } catch {
    throw new AlmacenamientoLlenoError('Sin espacio para guardar datos simulados')
  }
}

/** Lectura rápida desde la copia en memoria. No modificar el resultado. */
export function leer(): DB {
  if (!cache) cache = cargar()
  return cache
}

/** Única forma de escribir. Devuelve lo que devuelva fn. */
export function mutar<T>(fn: (db: DB) => T): T {
  const db = cargar()
  const r = fn(db)
  guardar(db)
  cache = db
  emitir({ tipo: 'db' })
  return r
}

export function reiniciar(): void {
  const nueva = crearNueva()
  guardar(nueva)
  cache = nueva
  void vaciarArchivos()
  emitir({ tipo: 'db' })
}

/** Solo para pruebas: vacía la memoria y lo guardado. */
export function _limpiarParaPruebas(): void {
  cache = null
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(CLAVE)
    localStorage.removeItem(CLAVE_PRESENCIA)
  }
}

// Si otra pestaña escribió, la copia en memoria queda vieja.
escuchar((e) => {
  if (e.tipo === 'db') cache = null
})
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === CLAVE) cache = null
  })
}

export function nuevoId(prefijo: string): string {
  return `${prefijo}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}
