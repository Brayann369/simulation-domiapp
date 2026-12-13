// V10, La Plaza (P13): datos sembrados. Cada fase sube SEMILLA_PLAZA y agrega lo suyo aquí;
// sembrarPlaza() solo agrega lo que falte (por id), así no se borran los datos de quien ya usa la demo.
// Los nombres de personas son ficticios.
import { TIEMPO } from '@/domain/config'
import { venceMercado } from '@/domain/rules/plaza/estados'
import type { AutorPlaza, Cliente, MedioPlaza, PerfilPlaza, PublicacionPlaza, SeccionPlaza, Usuario } from '@/domain/types'
import type { DB } from '../db'

/** 1: cuentas verificadas, moderador, administrador y publicaciones iniciales (Fase 1). */
export const SEMILLA_PLAZA = 1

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

export type ColeccionesPlaza = Pick<DB, 'plazaPerfiles' | 'plazaPublicaciones' | 'plazaAcciones' | 'semillaPlaza'>

export function coleccionesPlazaVacias(): ColeccionesPlaza {
  return { plazaPerfiles: [], plazaPublicaciones: [], plazaAcciones: [], semillaPlaza: 0 }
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
  ...['c-bot-1', 'c-bot-2', 'c-bot-3', 'c-bot-5', 'c-tr-02', 'c-tr-06'].map(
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
  meGusta?: number
  comentarios?: number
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
    comentarios: 2,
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
    comentarios: 6,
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
    comentarios: 3,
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
    comentarios: 11,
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
    comentarios: 4,
  },
  {
    id: 'pl-c-bingo',
    autor: usuario('c-bot-2'),
    seccion: 'comunidad',
    categoria: 'eventos',
    texto: 'Bingo bailable este domingo en el salón comunal de Villa del Río, a beneficio de la escuela. Desde las 2 p. m., con premios y venta de comida.',
    haceHoras: 20,
    meGusta: 7,
    comentarios: 1,
  },
  {
    id: 'pl-c-notaria',
    autor: usuario('c-verificado'),
    seccion: 'comunidad',
    categoria: 'preguntas',
    texto: '¿Alguien sabe a qué hora abre la notaría los sábados? Necesito autenticar unos papeles.',
    haceHoras: 2,
    comentarios: 2,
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
    comentarios: 5,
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
    comentarios: 3,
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
    comentarios: 2,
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
      totalComentarios: d.comentarios ?? 0,
      totalMeGusta: d.meGusta ?? 0,
      totalDenuncias: 0,
      creadaEn: en,
      publicadaEn: publicada ? en : undefined,
    }
    pubs.push(p)
  }
  db.semillaPlaza = SEMILLA_PLAZA
}
