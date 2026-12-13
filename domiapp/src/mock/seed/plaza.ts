// V10, La Plaza (P13): datos sembrados. Cada fase sube SEMILLA_PLAZA y agrega lo suyo aquí;
// sembrarPlaza() solo agrega lo que falte (por id), así no se borran los datos de quien ya usa la demo.
// Los nombres de personas son ficticios.
import { TIEMPO } from '@/domain/config'
import { claveDia } from '@/domain/rules/rodamiento'
import { venceMercado } from '@/domain/rules/plaza/estados'
import type { AutorPlaza, Cliente, ComentarioPlaza, MedioPlaza, PerfilPlaza, PublicacionPlaza, SeccionPlaza, Usuario } from '@/domain/types'
import { esPrestador } from '@/domain/types'
import type { DB } from '../db'

/**
 * 1: cuentas verificadas, moderador, administrador y publicaciones iniciales (Fase 1).
 * 2: comentarios con respuestas y Me gusta de Andrés (Fase 2).
 * 3: palabras prohibidas y una publicación sospechosa con 2 denuncias (Fase 3).
 * 4: un reporte de domiciliario sin revisar (Fase 4).
 * 5: colección de solicitudes de recogida del Mercado (Fase 5).
 * 6: visitas y compartidos de los 6 días anteriores en Barbosa, para la tabla de métricas (Fase 6).
 */
export const SEMILLA_PLAZA = 6

/** Fase 4: reporte sembrado, para que la cola de reportes no arranque vacía. */
export const PLAZA_REPORTE_SEED = 'plr-hueco'
/** Domiciliario bot que manda reportes (no es la cuenta demo, así p-01 empieza el día con 0). */
export const PLAZA_DOMICILIARIO_REPORTERO = 'p-04'

/** Fase 3: publicación con 2 denuncias abiertas; la tercera la oculta (RN-77). */
export const PLAZA_SOSPECHOSA = 'pl-c-ganancias'

/**
 * Lista inicial del filtro (Fase 3): insultos comunes y frases de propaganda (RN-81). El administrador
 * la cambia desde PlazaSim. No lleva palabras de uso normal ("perra" sale en los perros perdidos, "hp" es
 * una marca de computadores): esas se atienden con denuncias.
 */
export const PALABRAS_PROHIBIDAS_INICIALES = [
  'gonorrea',
  'hijueputa',
  'hijo de puta',
  'imbecil',
  'malparida',
  'malparido',
  'marica',
  'puta',
  'triplehijueputa',
  'vote por',
  'voten por',
]

/** Cuentas demo de La Plaza. */
export const PLAZA_MODERADOR = 'pl-moderador'
export const PLAZA_ADMIN = 'pl-admin'
export const PLAZA_ALCALDIA = 'pl-alcaldia'
export const PLAZA_TRANSITO = 'pl-transito'
export const PLAZA_REPORTERO = 'pl-reportero'
/** Negocio verificado (Panadería San Isidro). */
export const PLAZA_NEGOCIO = 'n-05'
/** Publicación pendiente sembrada, para que la cola del moderador no arranque vacía. */
export const PLAZA_PENDIENTE_SEED = 'pl-c-repuestos'

export type ColeccionesPlaza = Pick<DB, 'plazaPerfiles' | 'plazaPublicaciones' | 'plazaAcciones' | 'plazaComentarios' | 'plazaMeGusta' | 'plazaDenuncias' | 'plazaSanciones' | 'plazaPalabras' | 'plazaReportes' | 'plazaRecogidas' | 'plazaActividad' | 'plazaBots' | 'semillaPlaza'>

export function coleccionesPlazaVacias(): ColeccionesPlaza {
  return { plazaPerfiles: [], plazaPublicaciones: [], plazaAcciones: [], plazaComentarios: [], plazaMeGusta: [], plazaDenuncias: [], plazaSanciones: [], plazaPalabras: [], plazaReportes: [], plazaRecogidas: [], plazaActividad: [], plazaBots: {}, semillaPlaza: 0 }
}

interface CuentaPlaza {
  id: string
  nombre: string
  celular: string
}

const CUENTAS: CuentaPlaza[] = [
  { id: PLAZA_ALCALDIA, nombre: 'Prensa Alcaldía de Barbosa', celular: '3021000001' },
  { id: PLAZA_TRANSITO, nombre: 'Tránsito Barbosa', celular: '3021000002' },
  { id: PLAZA_REPORTERO, nombre: 'Lucero Bautista Rangel', celular: '3021000003' },
  { id: PLAZA_MODERADOR, nombre: 'Diana Carolina Moreno', celular: '3021000004' },
  { id: PLAZA_ADMIN, nombre: 'Equipo DomiApp', celular: '3021000005' },
]

const usuario = (id: string): AutorPlaza => ({ tipo: 'usuario', id })

/** Perfiles sembrados. Los vecinos que publican en el seed son confiables (ya tienen aprobadas). */
const PERFILES: Omit<PerfilPlaza, 'publicacionesAprobadas'>[] = [
  { autor: usuario(PLAZA_ALCALDIA), nivel: 'confiable', verificacion: 'entidad', nombreVerificado: 'Alcaldía de Barbosa', rol: 'usuario' },
  { autor: usuario(PLAZA_TRANSITO), nivel: 'confiable', verificacion: 'entidad', nombreVerificado: 'Tránsito Barbosa', rol: 'usuario' },
  { autor: usuario(PLAZA_REPORTERO), nivel: 'confiable', verificacion: 'reportero', rol: 'usuario' },
  { autor: usuario(PLAZA_MODERADOR), nivel: 'confiable', verificacion: 'ninguna', rol: 'moderador' },
  { autor: usuario(PLAZA_ADMIN), nivel: 'confiable', verificacion: 'ninguna', rol: 'admin' },
  { autor: { tipo: 'negocio', id: PLAZA_NEGOCIO }, nivel: 'confiable', verificacion: 'negocio', nombreVerificado: 'Panadería San Isidro', rol: 'usuario' },
  // "Cliente verificado": confiable, publica sin revisión.
  { autor: usuario('c-verificado'), nivel: 'confiable', verificacion: 'ninguna', rol: 'usuario' },
  ...['c-bot-1', 'c-bot-2', 'c-bot-3', 'c-bot-4', 'c-bot-5', 'c-tr-02', 'c-tr-06'].map(
    (id): Omit<PerfilPlaza, 'publicacionesAprobadas'> => ({ autor: usuario(id), nivel: 'confiable', verificacion: 'ninguna', rol: 'usuario' }),
  ),
]

interface DatosPublicacion {
  id: string
  autor: AutorPlaza
  seccion: SeccionPlaza
  categoria: string
  titulo?: string
  texto: string
  precio?: number | null
  /** Horas antes de "ahora" en que se publicó. */
  haceHoras: number
  /** Nombres de los dibujos de `public/plaza/`. */
  fotos?: string[]
  fijadaHoras?: number
  municipioId?: string
  estado?: 'pendiente'
  /** Me gusta sembrados (el contador; los registros solo existen para las cuentas demo). */
  meGusta?: number
}

const PUBLICACIONES: DatosPublicacion[] = [
  // --- Noticias ---
  {
    id: 'pl-n-farmacia',
    autor: usuario(PLAZA_ALCALDIA),
    seccion: 'noticia',
    categoria: 'servicios_publicos',
    texto: 'Farmacia de turno hoy: Droguería Salud Total, Calle 10 # 8-15, abierta hasta las 10 p. m. Para urgencias, el hospital atiende las 24 horas.',
    haceHoras: 6,
    fotos: ['farmacia'],
    fijadaHoras: 18,
    meGusta: 31,
  },
  {
    id: 'pl-n-agua',
    autor: usuario(PLAZA_ALCALDIA),
    seccion: 'noticia',
    categoria: 'servicios_publicos',
    texto: 'Corte de agua programado el jueves de 8 a. m. a 2 p. m. en los barrios San Luis y La Esperanza, por mantenimiento del tanque principal. Recomendamos almacenar agua desde el miércoles.',
    haceHoras: 3,
    fotos: ['agua'],
    meGusta: 18,
  },
  {
    id: 'pl-n-via',
    autor: usuario(PLAZA_TRANSITO),
    seccion: 'noticia',
    categoria: 'vias',
    texto: 'Paso a un carril en la vía a Vélez, kilómetro 4, por pavimentación. Habrá pare y siga de 7 a. m. a 5 p. m. hasta el viernes. Planee su viaje con tiempo.',
    haceHoras: 26,
    fotos: ['via'],
    meGusta: 9,
  },
  {
    id: 'pl-n-feria',
    autor: usuario(PLAZA_REPORTERO),
    seccion: 'noticia',
    categoria: 'general',
    texto: 'Este fin de semana vuelve la feria de la guayaba al parque principal: muestra de bocadillo, música en vivo y concurso de dulces caseros. La entrada es libre.',
    haceHoras: 48,
    fotos: ['feria'],
    meGusta: 44,
  },
  // --- Comunidad ---
  {
    id: 'pl-c-perro',
    autor: usuario('c-bot-1'),
    seccion: 'comunidad',
    categoria: 'perdidos',
    texto: 'Se perdió Canelo, perro criollo color café con collar rojo, cerca del barrio El Prado. Es muy manso y responde a su nombre. Si lo ven, por favor escríbanme.',
    haceHoras: 5,
    fotos: ['perro'],
    meGusta: 12,
  },
  {
    id: 'pl-c-bingo',
    autor: usuario('c-bot-2'),
    seccion: 'comunidad',
    categoria: 'eventos',
    texto: 'Bingo bailable este domingo en el salón comunal de Villa del Río, a beneficio de la escuela. Desde las 2 p. m., con premios y venta de comida.',
    haceHoras: 20,
    meGusta: 7,
  },
  {
    id: 'pl-c-notaria',
    autor: usuario('c-verificado'),
    seccion: 'comunidad',
    categoria: 'preguntas',
    texto: '¿Alguien sabe a qué hora abre la notaría los sábados? Necesito autenticar unos papeles.',
    haceHoras: 2,
  },
  {
    id: 'pl-c-ayuda',
    autor: usuario('c-bot-5'),
    seccion: 'comunidad',
    categoria: 'ayudas',
    texto: 'Recogemos ropa y cobijas para las familias de la vereda El Hatillo afectadas por el aguacero de anoche. Punto de recibo: la parroquia, de 8 a. m. a 6 p. m.',
    haceHoras: 30,
    fotos: ['ropa'],
    meGusta: 25,
  },
  {
    id: PLAZA_SOSPECHOSA,
    autor: usuario('c-bot-4'),
    seccion: 'comunidad',
    categoria: 'ayudas',
    texto: 'Gane $500.000 diarios desde su casa sin experiencia. Solo debe consignar $50.000 de inscripción y le enviamos el kit. Escriba ya, cupos limitados.',
    haceHoras: 7,
  },
  {
    id: 'pl-c-promo',
    autor: { tipo: 'negocio', id: PLAZA_NEGOCIO },
    seccion: 'comunidad',
    categoria: 'promociones',
    texto: 'Hoy 2x1 en almojábanas de 3 a 5 p. m. ¡Recién salidas del horno!',
    haceHoras: 4,
    meGusta: 15,
  },
  {
    id: 'pl-c-velez',
    autor: usuario('c-tr-06'),
    seccion: 'comunidad',
    categoria: 'eventos',
    texto: 'Este sábado hay mercado campesino en el parque de Vélez desde las 6 a. m. Lleven sus bolsas reutilizables.',
    haceHoras: 10,
    municipioId: 'velez',
    meGusta: 6,
  },
  // --- Mercado ---
  {
    id: 'pl-m-mochilas',
    autor: usuario('c-bot-3'),
    seccion: 'mercado',
    categoria: 'artesanias',
    titulo: 'Mochilas tejidas a mano',
    texto: 'Mochilas en hilo, tejidas a mano, de varios colores y tamaños. Se hacen por encargo en una semana.',
    precio: 85_000,
    haceHoras: 72,
    fotos: ['mochilas'],
    meGusta: 20,
  },
  {
    id: 'pl-m-platano',
    autor: usuario('c-tr-02'),
    seccion: 'mercado',
    categoria: 'campo',
    titulo: 'Racimo de plátano hartón',
    texto: 'Racimo de plátano hartón recién cortado, de la vereda La Palma. Hay 6 racimos disponibles.',
    precio: 18_000,
    haceHoras: 22,
    fotos: ['platano'],
    meGusta: 4,
  },
  {
    id: 'pl-m-bici',
    autor: usuario('c-verificado'),
    seccion: 'mercado',
    categoria: 'vehiculos',
    titulo: 'Bicicleta todoterreno rin 26',
    texto: 'Bicicleta todoterreno rin 26, 21 cambios, frenos revisados. Poco uso, se entrega con casco.',
    precio: 450_000,
    haceHoras: 140,
    fotos: ['bicicleta'],
    meGusta: 8,
  },
  {
    id: 'pl-m-gallinas',
    autor: usuario('c-bot-1'),
    seccion: 'mercado',
    categoria: 'animales',
    titulo: 'Gallinas ponedoras',
    texto: 'Gallinas ponedoras de un año, sanas y vacunadas. Se venden de a tres o más.',
    precio: null,
    haceHoras: 10,
    fotos: ['gallinas'],
    meGusta: 3,
  },
  // --- Pendiente de revisión (cuenta nueva) ---
  {
    id: PLAZA_PENDIENTE_SEED,
    autor: usuario('c-pendiente'),
    seccion: 'comunidad',
    categoria: 'preguntas',
    texto: '¿Dónde venden empaques y repuestos para olla a presión en el pueblo?',
    haceHoras: 1,
    estado: 'pendiente',
  },
]

interface DatosComentario {
  id: string
  publicacionId: string
  autor: AutorPlaza
  padreId?: string
  texto: string
  /** Minutos antes de "ahora". */
  haceMin: number
}

const NEGOCIO: AutorPlaza = { tipo: 'negocio', id: PLAZA_NEGOCIO }

/** Fase 2: conversaciones de ejemplo (una respuesta por hilo como máximo, un solo nivel). */
const COMENTARIOS: DatosComentario[] = [
  { id: 'plc-farmacia-1', publicacionId: 'pl-n-farmacia', autor: usuario('c-bot-4'), texto: '¿Hasta qué hora atienden hoy?', haceMin: 300 },
  { id: 'plc-farmacia-2', publicacionId: 'pl-n-farmacia', autor: usuario(PLAZA_ALCALDIA), padreId: 'plc-farmacia-1', texto: 'Toda la noche, hasta las 8 de la mañana.', haceMin: 290 },
  { id: 'plc-agua-1', publicacionId: 'pl-n-agua', autor: usuario('c-bot-6'), texto: '¿Eso incluye el barrio El Prado?', haceMin: 150 },
  { id: 'plc-agua-2', publicacionId: 'pl-n-agua', autor: usuario(PLAZA_ALCALDIA), padreId: 'plc-agua-1', texto: 'Sí, El Prado y La Esperanza.', haceMin: 140 },
  { id: 'plc-agua-3', publicacionId: 'pl-n-agua', autor: usuario('c-bot-7'), texto: 'Gracias por avisar con tiempo.', haceMin: 100 },
  { id: 'plc-via-1', publicacionId: 'pl-n-via', autor: usuario('p-01'), texto: 'Ojo, compañeros: el desvío por la vía antigua está lleno de huecos.', haceMin: 1200 },
  { id: 'plc-via-2', publicacionId: 'pl-n-via', autor: usuario('c-bot-8'), texto: '¿Cuánto dura el cierre?', haceMin: 900 },
  { id: 'plc-via-3', publicacionId: 'pl-n-via', autor: usuario(PLAZA_TRANSITO), padreId: 'plc-via-2', texto: 'Hasta el viernes, de 7 a. m. a 5 p. m.', haceMin: 880 },
  { id: 'plc-feria-1', publicacionId: 'pl-n-feria', autor: usuario('c-bot-2'), texto: 'Allá estaremos con la familia.', haceMin: 2000 },
  { id: 'plc-perro-1', publicacionId: 'pl-c-perro', autor: usuario('c-verificado'), texto: 'Lo vi esta mañana cerca de la iglesia, iba hacia el parque.', haceMin: 200 },
  { id: 'plc-perro-2', publicacionId: 'pl-c-perro', autor: usuario('c-bot-1'), padreId: 'plc-perro-1', texto: '¡Mil gracias! Ya voy para allá.', haceMin: 190 },
  { id: 'plc-perro-3', publicacionId: 'pl-c-perro', autor: usuario('c-bot-7'), texto: 'Compartido. Ojalá aparezca pronto.', haceMin: 120 },
  { id: 'plc-bingo-1', publicacionId: 'pl-c-bingo', autor: usuario('c-bot-5'), texto: '¿Cuánto vale el cartón?', haceMin: 800 },
  { id: 'plc-bingo-2', publicacionId: 'pl-c-bingo', autor: usuario('c-bot-2'), padreId: 'plc-bingo-1', texto: '$5.000 el cartón, y hay rifa.', haceMin: 780 },
  { id: 'plc-notaria-1', publicacionId: 'pl-c-notaria', autor: usuario('c-bot-6'), texto: 'Los sábados abre de 8 a 12.', haceMin: 60 },
  { id: 'plc-ayuda-1', publicacionId: 'pl-c-ayuda', autor: usuario('c-bot-3'), texto: 'Yo puedo llevar ropa de niño el sábado.', haceMin: 1500 },
  { id: 'plc-ayuda-2', publicacionId: 'pl-c-ayuda', autor: usuario('c-bot-8'), texto: '¿Dónde se recibe el mercado?', haceMin: 1000 },
  { id: 'plc-ayuda-3', publicacionId: 'pl-c-ayuda', autor: usuario('c-bot-5'), padreId: 'plc-ayuda-2', texto: 'En el salón comunal, de 2 a 6 de la tarde.', haceMin: 980 },
  { id: 'plc-promo-1', publicacionId: 'pl-c-promo', autor: usuario('c-bot-4'), texto: '¿Tienen almojábanas?', haceMin: 100 },
  { id: 'plc-promo-2', publicacionId: 'pl-c-promo', autor: NEGOCIO, padreId: 'plc-promo-1', texto: 'Sí señor, salen calientes a las 4.', haceMin: 90 },
  { id: 'plc-mochilas-1', publicacionId: 'pl-m-mochilas', autor: usuario('c-verificado'), texto: '¿Las hacen por encargo, con otros colores?', haceMin: 3000 },
  { id: 'plc-mochilas-2', publicacionId: 'pl-m-mochilas', autor: usuario('c-bot-3'), padreId: 'plc-mochilas-1', texto: 'Claro, escríbame y le muestro los hilos.', haceMin: 2900 },
  { id: 'plc-platano-1', publicacionId: 'pl-m-platano', autor: usuario('c-bot-1'), texto: '¿Lo traen hasta el pueblo?', haceMin: 1000 },
  { id: 'plc-bici-1', publicacionId: 'pl-m-bici', autor: usuario('c-bot-8'), texto: '¿Todavía la tiene?', haceMin: 5000 },
]

/** Fase 3: dos vecinos ya la denunciaron. */
const DENUNCIAS = [
  { id: 'pld-seed-1', denuncianteId: 'c-bot-6', motivo: 'estafa' as const, detalle: 'Piden plata por adelantado.', haceMin: 300 },
  { id: 'pld-seed-2', denuncianteId: 'c-bot-7', motivo: 'estafa' as const, haceMin: 120 },
]

/** Me gusta de las cuentas demo (los contadores sembrados ya los incluyen). */
const ME_GUSTA_DEMO = [
  { publicacionId: 'pl-c-perro', usuarioId: 'c-verificado' },
  { publicacionId: 'pl-n-agua', usuarioId: 'c-verificado' },
]

function medio(nombre: string, i: number, id: string): MedioPlaza {
  const ref = `/plaza/${nombre}.svg`
  return { id: `${id}-m${i + 1}`, tipo: 'imagen', ref, refMiniatura: ref, ancho: 640, alto: 480, orden: i + 1 }
}

function crearCuenta(c: CuentaPlaza, ahora: number): Cliente {
  const creado = ahora - 60 * TIEMPO.DIA
  return {
    id: c.id,
    rol: 'cliente',
    nombre: c.nombre,
    celular: c.celular,
    celularVerificado: true,
    municipioId: 'barbosa',
    estadoCuenta: 'activa',
    creadoEn: creado,
    calificacion: 5,
    totalCalificaciones: 0,
    nivel: 'verificado',
    verificacion: { estado: 'aprobada', enviadaEn: creado },
    aceptoPoliticaEn: creado,
    direcciones: [],
    bloqueados: [],
    favoritos: [],
  }
}

const mismaClave = (a: AutorPlaza, b: AutorPlaza) => a.tipo === b.tipo && a.id === b.id

export function sembrarPlaza(db: Partial<ColeccionesPlaza> & Pick<DB, 'usuarios'>, ahora: number): void {
  const semillaPrevia = db.semillaPlaza ?? 0
  const vacias = coleccionesPlazaVacias()
  for (const k of Object.keys(vacias) as (keyof ColeccionesPlaza)[]) {
    if (db[k] === undefined) (db as Record<string, unknown>)[k] = vacias[k]
  }
  const usuarios: Usuario[] = db.usuarios
  for (const c of CUENTAS) {
    // Una cuenta nueva solo si nadie usa ya ese id ni ese celular en esta base.
    if (!usuarios.some((u) => u.id === c.id || u.celular === c.celular)) usuarios.push(crearCuenta(c, ahora))
  }
  const existe = (a: AutorPlaza) => a.tipo === 'negocio' || usuarios.some((u) => u.id === a.id)

  const perfiles = db.plazaPerfiles!
  for (const p of PERFILES) {
    if (!existe(p.autor) || perfiles.some((x) => mismaClave(x.autor, p.autor))) continue
    const aprobadas = PUBLICACIONES.filter((d) => mismaClave(d.autor, p.autor) && !d.estado).length
    // Los confiables ya cumplieron RN-69.
    perfiles.push({ ...p, publicacionesAprobadas: Math.max(aprobadas, p.nivel === 'confiable' ? 3 : 0), aceptoReglasEn: ahora - 30 * TIEMPO.DIA })
  }

  const pubs = db.plazaPublicaciones!
  for (const d of PUBLICACIONES) {
    if (pubs.some((p) => p.id === d.id) || !existe(d.autor)) continue
    const en = ahora - d.haceHoras * TIEMPO.HORA
    const publicada = d.estado !== 'pendiente'
    const autorMunicipio = d.autor.tipo === 'usuario' ? usuarios.find((u) => u.id === d.autor.id)?.municipioId : undefined
    const p: PublicacionPlaza = {
      id: d.id,
      autor: d.autor,
      municipioId: d.municipioId ?? autorMunicipio ?? 'barbosa',
      seccion: d.seccion,
      categoria: d.categoria,
      titulo: d.titulo,
      texto: d.texto,
      precio: d.seccion === 'mercado' ? d.precio : undefined,
      estado: publicada ? 'publicada' : 'pendiente',
      urgente: false,
      fijadaHasta: d.fijadaHoras ? ahora + d.fijadaHoras * TIEMPO.HORA : undefined,
      venceEn: publicada && d.seccion === 'mercado' ? venceMercado(en) : undefined,
      medios: (d.fotos ?? []).map((f, i) => medio(f, i, d.id)),
      totalComentarios: 0,
      totalMeGusta: d.meGusta ?? 0,
      totalDenuncias: 0,
      creadaEn: en,
      publicadaEn: publicada ? en : undefined,
    }
    pubs.push(p)
  }

  // Fase 2: comentarios y Me gusta.
  const comentarios = db.plazaComentarios!
  for (const c of COMENTARIOS) {
    const pub = pubs.find((p) => p.id === c.publicacionId)
    if (!pub || pub.estado !== 'publicada' || comentarios.some((x) => x.id === c.id) || !existe(c.autor)) continue
    if (c.padreId && !comentarios.some((x) => x.id === c.padreId)) continue
    const nuevo: ComentarioPlaza = {
      id: c.id,
      publicacionId: c.publicacionId,
      autor: c.autor,
      padreId: c.padreId,
      texto: c.texto,
      estado: 'visible',
      totalDenuncias: 0,
      creadoEn: Math.max(ahora - c.haceMin * TIEMPO.MIN, (pub.publicadaEn ?? pub.creadaEn) + TIEMPO.MIN),
    }
    comentarios.push(nuevo)
  }
  const meGusta = db.plazaMeGusta!
  for (const m of ME_GUSTA_DEMO) {
    if (!usuarios.some((u) => u.id === m.usuarioId) || !pubs.some((p) => p.id === m.publicacionId)) continue
    if (!meGusta.some((x) => x.publicacionId === m.publicacionId && x.usuarioId === m.usuarioId)) meGusta.push({ ...m, creadoEn: ahora - 30 * TIEMPO.MIN })
  }
  // Fase 3: palabras prohibidas y denuncias de la publicación sospechosa.
  // Solo la primera vez: si el administrador vació la lista, no se vuelve a llenar.
  if (semillaPrevia < 3 && !db.plazaPalabras!.length) db.plazaPalabras = [...PALABRAS_PROHIBIDAS_INICIALES]
  const sospechosa = pubs.find((p) => p.id === PLAZA_SOSPECHOSA)
  if (sospechosa?.estado === 'publicada') {
    for (const d of DENUNCIAS) {
      if (db.plazaDenuncias!.some((x) => x.id === d.id) || !usuarios.some((u) => u.id === d.denuncianteId)) continue
      db.plazaDenuncias!.push({
        id: d.id,
        tipoObjetivo: 'publicacion',
        objetivoId: PLAZA_SOSPECHOSA,
        publicacionId: PLAZA_SOSPECHOSA,
        denuncianteId: d.denuncianteId,
        motivo: d.motivo,
        detalle: d.detalle,
        estado: 'abierta',
        creadaEn: Math.max(ahora - d.haceMin * TIEMPO.MIN, (sospechosa.publicadaEn ?? ahora) + TIEMPO.MIN),
      })
    }
    sospechosa.totalDenuncias = db.plazaDenuncias!.filter((x) => x.objetivoId === PLAZA_SOSPECHOSA && x.estado === 'abierta').length
  }

  // Fase 4: un reporte sin revisar de un domiciliario bot de Barbosa.
  const reportero = usuarios.find((u) => u.id === PLAZA_DOMICILIARIO_REPORTERO)
  if (reportero && esPrestador(reportero) && !db.plazaReportes!.some((r) => r.id === PLAZA_REPORTE_SEED)) {
    db.plazaReportes!.push({
      id: PLAZA_REPORTE_SEED,
      domiciliarioId: reportero.id,
      municipioId: reportero.municipioId,
      texto: 'Hueco grande en la carrera 9 con calle 12, las motos lo esquivan por el andén',
      fotos: [{ id: `${PLAZA_REPORTE_SEED}-m1`, tipo: 'imagen', ref: '/plaza/hueco.svg', refMiniatura: '/plaza/hueco.svg', ancho: 640, alto: 480, orden: 1 }],
      punto: { ...reportero.ubicacion },
      mostrarNombre: false,
      estado: 'nuevo',
      premioAplicado: false,
      creadoEn: ahora - 40 * TIEMPO.MIN,
    })
  }

  // Fase 6: actividad de los días anteriores (hoy se llena sola al entrar). Solo la primera vez.
  if (semillaPrevia < 6 && !db.plazaActividad!.length) {
    const vecinos = usuarios.filter((u) => u.municipioId === 'barbosa' && u.rol === 'cliente').map((u) => u.id)
    for (let k = 1; k <= 6 && vecinos.length; k++) {
      const n = Math.min(vecinos.length, 4 + ((k * 5) % 7))
      const visitantes = Array.from({ length: n }, (_, i) => vecinos[(i + k) % vecinos.length]!)
      db.plazaActividad!.push({ municipioId: 'barbosa', dia: claveDia(ahora - k * TIEMPO.DIA), visitantes: [...new Set(visitantes)], compartidos: (k * 3) % 5 })
    }
  }

  // El contador de comentarios es siempre el de los visibles (antes de la Fase 2 era un número sembrado).
  for (const p of pubs) p.totalComentarios = comentarios.filter((c) => c.publicacionId === p.id && c.estado === 'visible').length

  db.semillaPlaza = SEMILLA_PLAZA
}
