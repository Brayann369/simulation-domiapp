// V9, Trabajos: datos sembrados. Cada entrega de la v9 sube SEMILLA_TRABAJOS y agrega lo suyo aquí;
// sembrarTrabajos() solo agrega lo que falte (por id), así no se borran los datos de prueba de
// quien ya usa la demo (decisión 28 del plan).
import { TIEMPO } from '@/domain/config'
import { medianocheDe } from '@/domain/rules/trabajadores'
import type { AcuerdoTrabajo, ChatTrabajo, Cliente, MensajeTrabajo, PerfilTrabajador, Publicacion, ReporteTrabajos, Usuario } from '@/domain/types'
import type { DB } from '../db'
import { oficiosIniciales } from './oficios'

/**
 * Versión de los datos sembrados de Trabajos.
 * 1: lista de oficios · 2: trabajadores con sus acuerdos y reseñas (entrega 2) ·
 * 3: publicaciones (entrega 4) · 4: reportes, "Tejedora" pendiente y sinónimos nuevos (entrega 6).
 */
export const SEMILLA_TRABAJOS = 4

/** Cuentas demo de Trabajos (entrega 2). */
export const CLIENTE_CON_OFICIO = 'c-oficio'
export const DOMICILIARIO_CON_OFICIO = 'p-06'

export type ColeccionesTrabajos = Pick<
  DB,
  | 'oficios'
  | 'oficiosPropuestos'
  | 'perfilesTrabajador'
  | 'publicaciones'
  | 'chatsTrabajo'
  | 'mensajesTrabajo'
  | 'acuerdosTrabajo'
  | 'alertasTrabajo'
  | 'reportesTrabajo'
  | 'recomendacionesDia'
  | 'botPlanesTrabajos'
  | 'semillaTrabajos'
>

export function coleccionesTrabajosVacias(): ColeccionesTrabajos {
  return {
    oficios: [],
    oficiosPropuestos: [],
    perfilesTrabajador: [],
    publicaciones: [],
    chatsTrabajo: [],
    mensajesTrabajo: [],
    acuerdosTrabajo: [],
    alertasTrabajo: [],
    reportesTrabajo: [],
    recomendacionesDia: {},
    botPlanesTrabajos: {},
    semillaTrabajos: 0,
  }
}

/** Crea las colecciones que falten y agrega los datos sembrados que no estén. */
export function sembrarTrabajos(db: Partial<ColeccionesTrabajos> & Pick<DB, 'usuarios'>, ahora: number): void {
  const vacias = coleccionesTrabajosVacias()
  for (const k of Object.keys(vacias) as (keyof ColeccionesTrabajos)[]) {
    if (db[k] === undefined) (db as Record<string, unknown>)[k] = vacias[k]
  }
  const oficios = db.oficios!
  const previa = db.semillaTrabajos ?? 0
  for (const o of oficiosIniciales()) {
    const actual = oficios.find((x) => x.id === o.id)
    if (!actual) oficios.push(o)
    // Antes de la entrega 6 nadie podía editar la lista: se agregan los sinónimos nuevos ("pintar").
    else if (previa < 4) for (const x of o.sinonimos) if (!actual.sinonimos.includes(x)) actual.sinonimos.push(x)
  }
  sembrarTrabajadores(db as ColeccionesTrabajos & Pick<DB, 'usuarios'>, ahora)
  sembrarPublicaciones(db as ColeccionesTrabajos & Pick<DB, 'usuarios'>, ahora)
  sembrarModeracion(db as ColeccionesTrabajos & Pick<DB, 'usuarios'>, ahora)
  db.semillaTrabajos = SEMILLA_TRABAJOS
}

// ---------- entrega 2: trabajadores ----------

interface DatosTrabajador {
  usuarioId: string
  /** Si el usuario no existe, se crea como cliente. */
  cuenta?: { nombre: string; celular: string; verificado?: boolean }
  oficios: [oficioId: string, anios: number][]
  base: string
  municipios: string[]
  descripcion: string
  herramientas?: boolean
  tarifaDesde?: number
  disponibleHoy?: boolean
  /** Trabajos confirmados y calificados que se siembran. */
  acuerdos: number
  /** Estrellas de cada reseña (se repiten en orden). */
  estrellas: number[]
  /** Minutos que tarda en responder el primer mensaje. */
  respuestaMin: number
  antiguedadDias: number
}

const TRABAJADORES: DatosTrabajador[] = [
  {
    usuarioId: CLIENTE_CON_OFICIO,
    cuenta: { nombre: 'Ramiro Galvis Ortiz', celular: '3011000000' },
    oficios: [['albanil', 12], ['pintor', 5]],
    base: 'barbosa',
    municipios: ['guepsa'],
    descripcion: 'Maestro de obra con 12 años de experiencia. Hago pañetes, enchapes, placas y arreglos de casa. También pinto.',
    herramientas: true,
    tarifaDesde: 90_000,
    acuerdos: 6,
    estrellas: [5, 5, 4, 5, 4, 5],
    respuestaMin: 20,
    antiguedadDias: 200,
  },
  {
    usuarioId: DOMICILIARIO_CON_OFICIO,
    oficios: [['cargue-descargue', 4]],
    base: 'barbosa',
    municipios: ['guepsa', 'moniquira'],
    descripcion: 'Cargo y descargo camiones y trasteos. Tengo motocarro por si hay que mover algo cerca.',
    tarifaDesde: 60_000,
    acuerdos: 4,
    estrellas: [5, 4, 5, 5],
    respuestaMin: 8,
    antiguedadDias: 120,
  },
  {
    usuarioId: 'c-tr-01',
    cuenta: { nombre: 'Rosalía Mantilla Cruz', celular: '3011000001', verificado: true },
    oficios: [['aseo-casas', 15], ['lavado-planchado', 15]],
    base: 'barbosa',
    municipios: [],
    descripcion: 'Aseo general de casas y apartamentos, por días. Lavo y plancho. Soy cumplida y llevo referencias.',
    tarifaDesde: 60_000,
    disponibleHoy: true,
    acuerdos: 9,
    estrellas: [5, 5, 5, 4, 5],
    respuestaMin: 15,
    antiguedadDias: 250,
  },
  {
    // RN-50: aseo sin el nivel verificado, no aparece en búsquedas.
    usuarioId: 'c-tr-02',
    cuenta: { nombre: 'Marleny Ávila Torres', celular: '3011000002' },
    oficios: [['aseo-casas', 3]],
    base: 'barbosa',
    municipios: [],
    descripcion: 'Hago aseo por días en Barbosa.',
    acuerdos: 0,
    estrellas: [],
    respuestaMin: 60,
    antiguedadDias: 10,
  },
  {
    usuarioId: 'c-tr-03',
    cuenta: { nombre: 'Jairo Pineda Rueda', celular: '3011000003' },
    oficios: [['albanil', 20], ['ayudante-construccion', 20]],
    base: 'guepsa',
    municipios: ['barbosa', 'velez'],
    descripcion: 'Construcción en general: casas, muros, placas y remodelaciones. Trabajo con mi ayudante.',
    herramientas: true,
    tarifaDesde: 100_000,
    acuerdos: 8,
    estrellas: [5, 4, 5, 5, 4],
    respuestaMin: 90,
    antiguedadDias: 300,
  },
  {
    usuarioId: 'c-tr-04',
    cuenta: { nombre: 'Edilberto Cárdenas Gil', celular: '3011000004' },
    oficios: [['plomero', 10], ['electricista', 8]],
    base: 'barbosa',
    municipios: ['moniquira'],
    descripcion: 'Arreglo tuberías, sanitarios, duchas y fugas. Instalaciones eléctricas y tomas.',
    herramientas: true,
    acuerdos: 5,
    estrellas: [4, 5, 4, 4, 5],
    respuestaMin: 35,
    antiguedadDias: 150,
  },
  {
    usuarioId: 'c-tr-05',
    cuenta: { nombre: 'Yuli Paola Rueda Mora', celular: '3011000005' },
    oficios: [['estilista', 3], ['manicurista', 4]],
    base: 'barbosa',
    municipios: [],
    descripcion: 'Cortes, tintes, cepillados y uñas. Voy a domicilio.',
    tarifaDesde: 20_000,
    acuerdos: 1,
    estrellas: [5],
    respuestaMin: 5,
    antiguedadDias: 20,
  },
  {
    usuarioId: 'c-tr-06',
    cuenta: { nombre: 'Fernando Quintero Vega', celular: '3011000006' },
    oficios: [['pintor', 9]],
    base: 'velez',
    municipios: ['barbosa', 'guepsa'],
    descripcion: 'Pinto casas por dentro y por fuera, estuco y acabados.',
    herramientas: true,
    tarifaDesde: 80_000,
    acuerdos: 3,
    estrellas: [4, 5, 4],
    respuestaMin: 45,
    antiguedadDias: 90,
  },
  {
    usuarioId: 'c-tr-07',
    cuenta: { nombre: 'Ana Belén Sanabria', celular: '3011000007', verificado: true },
    oficios: [['cuidado-adultos', 6]],
    base: 'moniquira',
    municipios: ['barbosa'],
    descripcion: 'Acompaño y cuido adultos mayores, de día o de noche. Tengo curso de primeros auxilios.',
    acuerdos: 2,
    estrellas: [5, 5],
    respuestaMin: 30,
    antiguedadDias: 40,
  },
  {
    usuarioId: 'c-tr-08',
    cuenta: { nombre: 'Libardo Rojas Peña', celular: '3011000008' },
    oficios: [['jornalero', 25], ['guadanador', 10], ['recolector', 25]],
    base: 'barbosa',
    municipios: ['guepsa'],
    descripcion: 'Trabajo de finca: guadaña, cosecha de guayaba y café, y labores de campo.',
    herramientas: true,
    tarifaDesde: 50_000,
    acuerdos: 10,
    estrellas: [5, 4, 4, 5],
    respuestaMin: 120,
    antiguedadDias: 280,
  },
  {
    usuarioId: 'c-tr-09',
    cuenta: { nombre: 'Gustavo Lizarazo Díaz', celular: '3011000009' },
    oficios: [['tecnico-celulares', 7]],
    base: 'velez',
    municipios: [],
    descripcion: 'Cambio pantallas, baterías y pines de carga. Formateo y paso información.',
    acuerdos: 4,
    estrellas: [4, 5, 4, 5],
    respuestaMin: 25,
    antiguedadDias: 100,
  },
  {
    usuarioId: 'c-tr-10',
    cuenta: { nombre: 'Nelly Patiño Ruiz', celular: '3011000010' },
    oficios: [['cocinera-eventos', 12]],
    base: 'guepsa',
    municipios: ['barbosa'],
    descripcion: 'Cocino para bautizos, primeras comuniones, matrimonios y novenas. Lechona y tamal por encargo.',
    acuerdos: 0,
    estrellas: [],
    respuestaMin: 50,
    antiguedadDias: 15,
  },
  {
    // Decisión 2: los conductores de carga también tienen oficios.
    usuarioId: 'k-03',
    oficios: [['cargue-descargue', 6]],
    base: 'barbosa',
    municipios: ['guepsa'],
    descripcion: 'Cargue y descargue de mercancía y trasteos pequeños.',
    acuerdos: 2,
    estrellas: [5, 4],
    respuestaMin: 10,
    antiguedadDias: 60,
  },
]

/** Clientes bot de Barbosa (mock/seed/index.ts) que contrataron a los trabajadores sembrados. */
const CONTRATANTES = ['c-bot-1', 'c-bot-2', 'c-bot-3', 'c-bot-4', 'c-bot-5', 'c-bot-6', 'c-bot-7', 'c-bot-8']

const RESENAS = [
  'Muy buen trabajo, cumplió con lo acordado.',
  'Puntual y ordenado. Lo recomiendo.',
  'Dejó todo limpio. Volvería a llamarlo.',
  'Buen trabajo, aunque se demoró un día más de lo que dijo.',
  'Cobró lo justo y respondió rápido.',
  undefined,
  'Excelente persona, muy responsable.',
  undefined,
]
const RESPUESTAS = ['¡Gracias! Con gusto cuando necesite.', 'Gracias por la confianza, a la orden.']
const ETIQUETAS = [['Puntual'], ['Puntual', 'Limpio'], ['Cumplió el precio'], ['Limpio', 'Cumplió el precio'], []]

/** Generador determinístico, para que el seed salga siempre igual. */
function aleatorio(semilla: number) {
  let a = semilla
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function crearCliente(d: DatosTrabajador, ahora: number): Cliente {
  const c = d.cuenta!
  const creado = ahora - (d.antiguedadDias + 5) * TIEMPO.DIA
  return {
    id: d.usuarioId,
    rol: 'cliente',
    nombre: c.nombre,
    celular: c.celular,
    celularVerificado: true,
    municipioId: d.base,
    estadoCuenta: 'activa',
    creadoEn: creado,
    calificacion: 4.7,
    totalCalificaciones: 4,
    nivel: c.verificado ? 'verificado' : 'basico',
    verificacion: c.verificado ? { estado: 'aprobada', enviadaEn: creado + TIEMPO.DIA } : { estado: 'ninguna' },
    aceptoPoliticaEn: creado,
    direcciones: [],
    bloqueados: [],
    favoritos: [],
  }
}

function sembrarTrabajadores(db: ColeccionesTrabajos & Pick<DB, 'usuarios'>, ahora: number): void {
  const r = aleatorio(20261213)
  const usuarios: Usuario[] = db.usuarios
  for (const d of TRABAJADORES) {
    if (!usuarios.some((u) => u.id === d.usuarioId)) {
      // Una cuenta nueva solo si nadie usa ya ese celular en esta base.
      if (!d.cuenta || usuarios.some((u) => u.celular === d.cuenta!.celular)) continue
      usuarios.push(crearCliente(d, ahora))
    }
    if (db.perfilesTrabajador.some((p) => p.usuarioId === d.usuarioId)) continue
    const creado = ahora - d.antiguedadDias * TIEMPO.DIA
    const perfil: PerfilTrabajador = {
      usuarioId: d.usuarioId,
      estado: 'activo',
      oficios: d.oficios.map(([oficioId, anios]) => ({ oficioId, anios })),
      municipioBaseId: d.base,
      municipios: d.municipios,
      descripcion: d.descripcion,
      herramientasPropias: d.herramientas,
      tarifaDesde: d.tarifaDesde,
      fotos: [],
      disponibleHasta: d.disponibleHoy ? medianocheDe(ahora) : undefined,
      mayorDeEdadEn: creado,
      creadoEn: creado,
    }
    db.perfilesTrabajador.push(perfil)

    // Trabajos confirmados, terminados y calificados por los dos (RN-60, RN-61).
    for (let i = 0; i < d.acuerdos; i++) {
      const id = `ac-seed-${d.usuarioId}-${i + 1}`
      if (db.acuerdosTrabajo.some((a) => a.id === id)) continue
      const contratante = CONTRATANTES[Math.floor(r() * CONTRATANTES.length)]!
      // Repartidos entre la fecha del perfil y hace 3 días.
      const inicio = creado + ((i + 1) / (d.acuerdos + 1)) * (ahora - 3 * TIEMPO.DIA - creado)
      const respondio = inicio + Math.round(d.respuestaMin * (0.7 + r() * 0.6)) * TIEMPO.MIN
      const confirmado = respondio + TIEMPO.HORA
      const terminado = confirmado + (1 + Math.floor(r() * 4)) * TIEMPO.DIA
      const chatId = `cht-seed-${d.usuarioId}-${i + 1}`
      const chat: ChatTrabajo = {
        id: chatId,
        contratante: { tipo: 'usuario', id: contratante },
        trabajadorId: d.usuarioId,
        creadoEn: inicio,
        ultimoMensajeEn: respondio,
        leidos: { [contratante]: 2, [d.usuarioId]: 2 },
      }
      const mensajes: MensajeTrabajo[] = [
        { id: `${chatId}-1`, chatId, de: contratante, tipo: 'texto', texto: 'Buenas, ¿tiene disponibilidad esta semana? Le cuento lo que necesito.', en: inicio },
        { id: `${chatId}-2`, chatId, de: d.usuarioId, tipo: 'texto', texto: 'Buenas, sí señor(a). Cuénteme y cuadramos.', en: respondio },
      ]
      const estrellas = d.estrellas[i % d.estrellas.length]!
      const resena = RESENAS[i % RESENAS.length]
      const acuerdo: AcuerdoTrabajo = {
        id,
        contratante: { tipo: 'usuario', id: contratante },
        trabajadorId: d.usuarioId,
        chatId,
        estado: 'cerrado',
        propuestoEn: confirmado - 10 * TIEMPO.MIN,
        confirmadoEn: confirmado,
        terminadoEn: terminado,
        cerradoEn: terminado + TIEMPO.DIA,
        calificaciones: {
          alTrabajador: {
            estrellas,
            etiquetas: ETIQUETAS[i % ETIQUETAS.length]!,
            resena,
            respuesta: resena && i % 3 === 0 ? { texto: RESPUESTAS[i % RESPUESTAS.length]!, en: terminado + 2 * TIEMPO.DIA } : undefined,
            en: terminado + TIEMPO.HORA,
          },
          alContratante: { pagoLoAcordado: r() > 0.1, respetoElTrato: true, en: terminado + 2 * TIEMPO.HORA },
        },
      }
      db.chatsTrabajo.push(chat)
      db.mensajesTrabajo.push(...mensajes)
      db.acuerdosTrabajo.push(acuerdo)
    }
  }
}

// ---------- entrega 4: publicaciones ----------

/**
 * Una puntual de albañil con un interesado, una "para hoy" de aseo, el empleo de la Frutería con 3
 * cupos y una de plomero a punto de vencer (para probar el aviso de renovar). Sin notificadosA: los
 * bots solo se postulan a lo que se publica en la demo.
 */
function sembrarPublicaciones(db: ColeccionesTrabajos & Pick<DB, 'usuarios'>, ahora: number): void {
  // Una función y no un objeto: cada publicación necesita sus propias listas.
  const base = () => ({ fotos: [], estado: 'activa' as const, renovaciones: 0, interesados: [], notificadosA: [], municipioId: 'barbosa' })
  const publicaciones: Publicacion[] = [
    {
      ...base(),
      id: 'pub-seed-1',
      autor: { tipo: 'usuario', id: 'c-bot-2' },
      tipo: 'puntual',
      oficioId: 'albanil',
      descripcion: 'Necesito maestro para levantar un muro de ladrillo de 6 metros en el patio y pañetarlo.',
      sector: 'El Prado',
      cuando: { tipo: 'semana' },
      presupuesto: 'a_convenir',
      creadaEn: ahora - 26 * TIEMPO.HORA,
      venceEn: ahora - 26 * TIEMPO.HORA + 7 * TIEMPO.DIA,
    },
    {
      ...base(),
      id: 'pub-seed-2',
      autor: { tipo: 'usuario', id: 'c-bot-3' },
      tipo: 'puntual',
      oficioId: 'aseo-casas',
      descripcion: 'Busco señora para aseo general de una casa de dos pisos, hoy en la tarde.',
      sector: 'San Luis',
      cuando: { tipo: 'hoy' },
      presupuesto: 60_000,
      creadaEn: ahora - 3 * TIEMPO.HORA,
      venceEn: ahora - 3 * TIEMPO.HORA + 24 * TIEMPO.HORA,
    },
    {
      ...base(),
      id: 'pub-seed-3',
      autor: { tipo: 'negocio', id: 'n-03' },
      tipo: 'empleo',
      oficioId: 'recolector',
      descripcion: 'La Frutería La Tropical busca 3 recolectores para la cosecha de guayaba en nuestra finca.',
      sector: 'Vereda La Palma',
      cuando: { tipo: 'semana' },
      empleo: { cupos: 3, horario: 'Lunes a sábado, 6 a. m. a 2 p. m.', pago: '$55.000 el día, pago semanal' },
      creadaEn: ahora - 2 * TIEMPO.DIA,
      venceEn: ahora - 2 * TIEMPO.DIA + 7 * TIEMPO.DIA,
    },
    {
      ...base(),
      id: 'pub-seed-4',
      autor: { tipo: 'usuario', id: 'c-bot-4' },
      tipo: 'puntual',
      oficioId: 'plomero',
      descripcion: 'Se rompió un tubo debajo del lavaplatos y está goteando. Necesito que lo cambien.',
      sector: 'La Esperanza',
      cuando: { tipo: 'semana' },
      presupuesto: 40_000,
      creadaEn: ahora - 7 * TIEMPO.DIA + 4 * TIEMPO.HORA,
      venceEn: ahora + 4 * TIEMPO.HORA,
    },
  ]
  for (const p of publicaciones) {
    if (db.publicaciones.some((x) => x.id === p.id) || !db.usuarios.some((u) => p.autor.tipo === 'negocio' || u.id === p.autor.id)) continue
    db.publicaciones.push(p)
  }

  // Jairo (albañil de Guepsa que también va a Barbosa) ya dijo "Me interesa" en la del muro.
  const p1 = db.publicaciones.find((p) => p.id === 'pub-seed-1')
  const chatId = 'cht-seed-pub-1'
  if (p1 && db.usuarios.some((u) => u.id === 'c-tr-03') && !db.chatsTrabajo.some((c) => c.id === chatId)) {
    const en = p1.creadaEn + 40 * TIEMPO.MIN
    const texto = 'Buenas, tengo 20 años en obra. Puedo pasar mañana a mirar el patio y le doy el precio.'
    db.chatsTrabajo.push({ id: chatId, contratante: p1.autor, trabajadorId: 'c-tr-03', publicacionId: p1.id, creadoEn: en, ultimoMensajeEn: en, leidos: { 'c-tr-03': 2, 'c-bot-2': 2 } })
    db.mensajesTrabajo.push(
      { id: `${chatId}-0`, chatId, de: 'sistema', tipo: 'sistema', texto: 'Acuerden aquí el precio, la fecha y los detalles. DomiApp no cobra comisión ni interviene en el pago.', en },
      { id: `${chatId}-1`, chatId, de: 'c-tr-03', tipo: 'texto', texto, en },
    )
    p1.interesados.push({ trabajadorId: 'c-tr-03', mensaje: texto, en, chatId })
  }
}

// ---------- entrega 6: moderación ----------

/**
 * Una oferta sospechosa con 2 reportes (el tercero de un usuario distinto la oculta, RN-63), el
 * perfil de Gustavo con 1 reporte y "Tejedora", escrito en "Otro" por Ana Belén, esperando revisión.
 */
function sembrarModeracion(db: ColeccionesTrabajos & Pick<DB, 'usuarios'>, ahora: number): void {
  const existe = (id: string) => db.usuarios.some((u) => u.id === id)
  if (!db.publicaciones.some((p) => p.id === 'pub-seed-5') && existe('c-bot-6')) {
    const creada = ahora - 20 * TIEMPO.HORA
    db.publicaciones.push({
      id: 'pub-seed-5',
      autor: { tipo: 'usuario', id: 'c-bot-6' },
      tipo: 'empleo',
      oficioId: 'recolector',
      municipioId: 'barbosa',
      descripcion: 'Se necesitan recolectores de café para finca en el Huila. Transporte y alojamiento gratis, $150.000 diarios. Escriba ya, cupos limitados.',
      sector: 'El Centro',
      cuando: { tipo: 'semana' },
      empleo: { cupos: 10, horario: 'Todo el día', pago: '$150.000 diarios' },
      fotos: [],
      estado: 'activa',
      creadaEn: creada,
      venceEn: creada + 7 * TIEMPO.DIA,
      renovaciones: 0,
      interesados: [],
      notificadosA: [],
    })
  }
  const reportes: ReporteTrabajos[] = [
    { id: 'rep-seed-1', autorId: 'c-bot-1', objetivo: { tipo: 'publicacion', id: 'pub-seed-5' }, motivo: 'oferta_falsa', en: ahora - 10 * TIEMPO.HORA, estado: 'pendiente' },
    { id: 'rep-seed-2', autorId: 'c-bot-3', objetivo: { tipo: 'publicacion', id: 'pub-seed-5' }, motivo: 'cobro', texto: 'Me pidieron consignar $80.000 para el transporte.', en: ahora - 4 * TIEMPO.HORA, estado: 'pendiente' },
    { id: 'rep-seed-3', autorId: 'c-bot-2', objetivo: { tipo: 'perfil', id: 'c-tr-09' }, motivo: 'ofensas', texto: 'Me respondió con groserías cuando le pregunté el precio.', en: ahora - 2 * TIEMPO.DIA, estado: 'pendiente' },
  ]
  for (const r of reportes) {
    const objetivoExiste = r.objetivo.tipo === 'publicacion' ? db.publicaciones.some((p) => p.id === r.objetivo.id) : db.perfilesTrabajador.some((p) => p.usuarioId === r.objetivo.id)
    if (!db.reportesTrabajo.some((x) => x.id === r.id) && objetivoExiste && existe(r.autorId)) db.reportesTrabajo.push(r)
  }

  const ana = db.perfilesTrabajador.find((p) => p.usuarioId === 'c-tr-07')
  const propuestoId = 'op-seed-tejedora'
  if (ana && !db.oficiosPropuestos.some((o) => o.id === propuestoId) && ana.oficios.length < 3) {
    db.oficiosPropuestos.push({ id: propuestoId, texto: 'Tejedora', usuarioId: 'c-tr-07', en: ahora - 30 * TIEMPO.HORA, estado: 'pendiente' })
    ana.oficios.push({ propuestoId, anios: 20 })
  }
}
