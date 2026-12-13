// Datos sembrados. Todo es ficticio: nombres, celulares, placas y direcciones.
// Las coordenadas de los municipios son aproximadas.
import type {
  Cliente,
  Direccion,
  Documento,
  MensajeNegocio,
  Municipio,
  Negocio,
  Pedido,
  PorteMoto,
  Prestador,
  Producto,
  Punto,
  Resena,
  Rodamiento,
  RutaCompartida,
  Servicio,
  TipoVehiculo,
} from '@/domain/types'
import { armarPedidoEnRuta, armarRuta, proximaSalida, type PlantillaRuta } from '@/domain/rules/rutas'
import { subtotalPedido } from '@/domain/rules/pedidos'
import { dinero } from '@/domain/formato'
import { CONFIG, DOCUMENTOS_PRESTADOR, TIEMPO } from '@/domain/config'
import { calcularRodamiento, claveDia, enPeriodoGratis, inicioDelDia } from '@/domain/rules/rodamiento'
import { generarCodigos } from '@/domain/rules/codigos'
import { distanciaRutaM } from '@/domain/rules/ruta'
import { retrato } from './retratos'
import type { ConfigBots, DB } from '../db'
import { CLIENTE_CON_OFICIO, coleccionesTrabajosVacias, DOMICILIARIO_CON_OFICIO, sembrarTrabajos } from './trabajos'
import { coleccionesPlazaVacias, PLAZA_ADMIN, PLAZA_ALCALDIA, PLAZA_MODERADOR, sembrarPlaza } from './plaza'

/** Comportamiento normal de los bots (el simulador lo cambia con los escenarios). */
export const BOTS_NORMAL: ConfigBots = {
  probAceptar: 0.85,
  demoraAceptarSeg: [3, 20],
  darCodigo: true,
  aceptarPrecioHasta: 20_000,
  clienteAparece: true,
  prestadorCancela: false,
  preciosCompraAltos: false,
  recibenNino: true,
  demoraNegocioSeg: [5, 30],
  faltaProducto: false,
  pagoNoAparece: false,
  rutaSinMinimo: false,
  probProgramado: 0.4,
  probPostularse: 0.6,
  demoraPostularseSeg: [30, 240],
  probAceptarContratacion: 1,
}

/** Generador pseudoaleatorio determinístico (mulberry32) para que el seed sea siempre igual. */
function aleatorio(semilla: number) {
  let a = semilla
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const MUNICIPIOS: Municipio[] = [
  { id: 'barbosa', nombre: 'Barbosa', departamento: 'Santander', centro: { lat: 5.9322, lng: -73.6156 }, radioCascoM: 1300 },
  { id: 'guepsa', nombre: 'Guepsa', departamento: 'Santander', centro: { lat: 6.0253, lng: -73.5733 }, radioCascoM: 700 },
  { id: 'velez', nombre: 'Vélez', departamento: 'Santander', centro: { lat: 6.0128, lng: -73.673 }, radioCascoM: 1100 },
  { id: 'moniquira', nombre: 'Moniquirá', departamento: 'Boyacá', centro: { lat: 5.8765, lng: -73.5737 }, radioCascoM: 1200 },
]

export const CATEGORIAS_COMIDA = [
  'Empanadas',
  'Asaderos',
  'Fruterías',
  'Hamburguesas',
  'Panaderías',
  'Comida típica',
  'Heladerías',
]

const LUGARES_BARBOSA = [
  'Parque principal',
  'Iglesia principal',
  'Plaza de mercado',
  'Terminal de transporte',
  'Hospital',
  'Estadio municipal',
  'Colegio departamental',
  'Alcaldía',
  'Puente sobre el río',
  'Polideportivo',
  'Cementerio',
  'Estación de servicio de la entrada',
]

// V9 (decisión 17): la misma lista es la de los sectores de las publicaciones de Trabajos.
const BARRIOS = CONFIG.trabajos.sectores.barrios
const VEREDAS = CONFIG.trabajos.sectores.veredas

function desplazar(c: Punto, metrosNorte: number, metrosEste: number): Punto {
  return {
    lat: c.lat + metrosNorte / 111_320,
    lng: c.lng + metrosEste / (111_320 * Math.cos((c.lat * Math.PI) / 180)),
  }
}

function crearDirecciones(r: () => number): Direccion[] {
  const barbosa = MUNICIPIOS[0]!
  const dirs: Direccion[] = []
  const puntoUrbano = () => desplazar(barbosa.centro, (r() - 0.5) * 1800, (r() - 0.5) * 1800)
  LUGARES_BARBOSA.forEach((nombre, i) => {
    const calle = 5 + Math.floor(r() * 12)
    const carrera = 3 + Math.floor(r() * 10)
    dirs.push({
      id: `dir-l${i}`,
      municipioId: 'barbosa',
      texto: `${nombre} · Calle ${calle} # ${carrera}-${10 + Math.floor(r() * 80)}`,
      punto: i === 0 ? barbosa.centro : puntoUrbano(),
    })
  })
  for (let i = 0; i < 24; i++) {
    const calle = 2 + Math.floor(r() * 16)
    const carrera = 1 + Math.floor(r() * 14)
    const esCalle = r() > 0.5
    dirs.push({
      id: `dir-u${i}`,
      municipioId: 'barbosa',
      texto: `${esCalle ? 'Calle' : 'Carrera'} ${esCalle ? calle : carrera} # ${esCalle ? carrera : calle}-${10 + Math.floor(r() * 80)}`,
      referencia: `Barrio ${BARRIOS[i % BARRIOS.length]}`,
      punto: puntoUrbano(),
    })
  }
  VEREDAS.forEach((nombre, i) => {
    const ang = (i / VEREDAS.length) * Math.PI * 2
    dirs.push({
      id: `dir-v${i}`,
      municipioId: 'barbosa',
      texto: `${nombre} · finca ${['El Recuerdo', 'La Fortuna', 'Las Brisas', 'El Paraíso', 'La Primavera'][i]}`,
      punto: desplazar(barbosa.centro, Math.cos(ang) * (2500 + r() * 2000), Math.sin(ang) * (2500 + r() * 2000)),
      rural: true,
    })
  })
  for (const m of MUNICIPIOS.slice(1)) {
    dirs.push({ id: `dir-m-${m.id}`, municipioId: m.id, texto: `Parque principal de ${m.nombre}`, punto: m.centro })
  }
  return dirs
}

function documentos(estado: Documento['estado']): Documento[] {
  return DOCUMENTOS_PRESTADOR.map((tipo) => ({ tipo, estado }))
}

interface DatosPrestador {
  id: string
  nombre: string
  celular: string
  vehiculo: TipoVehiculo
  porte?: PorteMoto
  placa: string
  marca: string
  color: string
  calificacion: number
  servicios: number
  mesesAntiguedad: number
  responsable?: boolean
  activo?: boolean
  pendiente?: boolean
}

const DOMICILIARIOS: DatosPrestador[] = [
  { id: 'p-01', nombre: 'Carlos Ruiz Mendoza', celular: '3101000001', vehiculo: 'moto', porte: 'bajita', placa: 'BRB12C', marca: 'Honda CB 125', color: 'Rojo', calificacion: 4.9, servicios: 1240, mesesAntiguedad: 18, responsable: true, activo: true },
  { id: 'p-02', nombre: 'Diana Pinzón Rojas', celular: '3101000002', vehiculo: 'moto', porte: 'grande', placa: 'SNT45D', marca: 'Yamaha XTZ 150', color: 'Azul', calificacion: 4.8, servicios: 860, mesesAntiguedad: 14, responsable: true, activo: true },
  { id: 'p-03', nombre: 'Fabio Vargas Silva', celular: '3101000003', vehiculo: 'carro', placa: 'GHT321', marca: 'Chevrolet Spark', color: 'Gris', calificacion: 4.7, servicios: 530, mesesAntiguedad: 11, responsable: true, activo: true },
  { id: 'p-04', nombre: 'Yesid Moreno Patiño', celular: '3101000004', vehiculo: 'moto', porte: 'bajita', placa: 'KLM78E', marca: 'Bajaj Boxer', color: 'Negro', calificacion: 4.6, servicios: 410, mesesAntiguedad: 9, activo: true },
  { id: 'p-05', nombre: 'Luisa Fernanda Cely', celular: '3101000005', vehiculo: 'moto', porte: 'bajita', placa: 'PQR23F', marca: 'Suzuki GN 125', color: 'Blanco', calificacion: 4.4, servicios: 290, mesesAntiguedad: 7 },
  { id: 'p-06', nombre: 'Óscar Téllez Ríos', celular: '3101000006', vehiculo: 'motocarro', placa: 'MTC56G', marca: 'Bajaj RE', color: 'Verde', calificacion: 4.5, servicios: 340, mesesAntiguedad: 12, activo: true },
  { id: 'p-07', nombre: 'Jhon Fredy Lozano', celular: '3101000007', vehiculo: 'moto', porte: 'grande', placa: 'TVS89H', marca: 'TVS Apache', color: 'Rojo', calificacion: 4.2, servicios: 150, mesesAntiguedad: 4 },
  { id: 'p-08', nombre: 'Sandra Milena Ardila', celular: '3101000008', vehiculo: 'moto', porte: 'bajita', placa: 'AKT34J', marca: 'AKT NKD', color: 'Negro', calificacion: 4.6, servicios: 220, mesesAntiguedad: 5 },
  { id: 'p-09', nombre: 'Wilson Becerra Gil', celular: '3101000009', vehiculo: 'carro', placa: 'BCD456', marca: 'Renault Logan', color: 'Plateado', calificacion: 4.3, servicios: 95, mesesAntiguedad: 3 },
  { id: 'p-10', nombre: 'Natalia Quiroga Peña', celular: '3101000010', vehiculo: 'moto', porte: 'bajita', placa: 'HJK67L', marca: 'Honda Wave', color: 'Azul', calificacion: 4.1, servicios: 60, mesesAntiguedad: 2 },
  { id: 'p-11', nombre: 'Edwin Garzón Cruz', celular: '3101000011', vehiculo: 'moto', porte: 'grande', placa: 'LMN90P', marca: 'Yamaha FZ', color: 'Gris', calificacion: 4.0, servicios: 35, mesesAntiguedad: 1 },
  { id: 'p-12', nombre: 'Camilo Herrera Niño', celular: '3101000012', vehiculo: 'moto', porte: 'grande', placa: 'QRS12T', marca: 'Honda XR 150', color: 'Rojo', calificacion: 0, servicios: 0, mesesAntiguedad: 0, pendiente: true },
]

/** Pone el tipo de moto a los domiciliarios de prueba de una base anterior (si no cambiaron de vehículo). */
export function ponerPortes(prestadores: Prestador[]): void {
  for (const p of prestadores) {
    const d = DOMICILIARIOS.find((x) => x.id === p.id && x.placa === p.vehiculo.placa)
    if (d?.porte) p.vehiculo.porte = d.porte
  }
}

const CONDUCTORES: DatosPrestador[] = [
  { id: 'k-01', nombre: 'Héctor Murillo Ávila', celular: '3102000001', vehiculo: 'camioneta', placa: 'UVW789', marca: 'Chevrolet LUV D-Max', color: 'Blanco', calificacion: 4.7, servicios: 180, mesesAntiguedad: 10, activo: true },
  { id: 'k-02', nombre: 'Rubén Cárdenas Toro', celular: '3102000002', vehiculo: 'camion', placa: 'XYZ234', marca: 'JAC 1040', color: 'Azul', calificacion: 4.5, servicios: 95, mesesAntiguedad: 8 },
  { id: 'k-03', nombre: 'Gloria Amaya Fonseca', celular: '3102000003', vehiculo: 'motocarro_carga', placa: 'CRG45K', marca: 'Bajaj Maxima Cargo', color: 'Amarillo', calificacion: 4.6, servicios: 120, mesesAntiguedad: 6, activo: true },
]

/** Acarreo, Diseño 2: conductores que se sumaron después (con su propio generador, para no mover los datos sembrados antes). */
const CONDUCTORES_NUEVOS: DatosPrestador[] = [
  { id: 'k-04', nombre: 'Wilson Peña Rodríguez', celular: '3102000004', vehiculo: 'camion_grande', placa: 'TRK512', marca: 'Chevrolet FRR', color: 'Rojo', calificacion: 4.8, servicios: 210, mesesAntiguedad: 12, activo: true },
]

/** Conductores nuevos que aún no están en la lista de usuarios. */
export function conductoresNuevos(usuarios: readonly { id: string }[], ahora: number): Prestador[] {
  const faltan = CONDUCTORES_NUEVOS.filter((d) => !usuarios.some((u) => u.id === d.id))
  return crearPrestadores(aleatorio(20261212), ahora, [], faltan)
}

function crearPrestadores(r: () => number, ahora: number, domiciliarios = DOMICILIARIOS, conductores = CONDUCTORES): Prestador[] {
  const barbosa = MUNICIPIOS[0]!
  const crear = (d: DatosPrestador, rol: Prestador['rol']): Prestador => ({
    id: d.id,
    rol,
    nombre: d.nombre,
    celular: d.celular,
    celularVerificado: true,
    municipioId: 'barbosa',
    estadoCuenta: d.pendiente ? 'pendiente' : 'activa',
    creadoEn: ahora - d.mesesAntiguedad * 30 * TIEMPO.DIA - 3 * TIEMPO.DIA,
    calificacion: d.calificacion,
    totalCalificaciones: Math.round(d.servicios * 0.7),
    cedula: String(1_000_000_000 + Math.floor(r() * 99_999_999)),
    vehiculo: { tipo: d.vehiculo, porte: d.porte, placa: d.placa, marca: d.marca, color: d.color },
    documentos: documentos(d.pendiente ? 'pendiente' : 'aprobado'),
    responsable: Boolean(d.responsable),
    totalServicios: d.servicios,
    ubicacion: desplazar(barbosa.centro, (r() - 0.5) * 2000, (r() - 0.5) * 2000),
    disponibilidad: d.activo
      ? { activo: true, desde: ahora - 20 * TIEMPO.MIN - Math.floor(r() * 2 * TIEMPO.HORA), serviciosTurno: 0 }
      : { activo: false },
    registroEnviadoEn: d.pendiente ? ahora - 2 * TIEMPO.HORA : undefined,
    foto: retrato(d.id),
    retardo: { minutos: 0 },
    rechazos: { dia: '', cantidad: 0 },
  })
  return [...domiciliarios.map((d) => crear(d, 'domiciliario')), ...conductores.map((d) => crear(d, 'conductor_carga'))]
}

function crearClientes(ahora: number): Cliente[] {
  const base = {
    celularVerificado: true,
    municipioId: 'barbosa',
    estadoCuenta: 'activa' as const,
    bloqueados: [],
    favoritos: [],
    direcciones: [],
    calificacion: 4.8,
    totalCalificaciones: 12,
  }
  const barbosa = MUNICIPIOS[0]!
  return [
    {
      ...base,
      id: 'c-basico',
      rol: 'cliente',
      nombre: 'Laura Gómez Rincón',
      celular: '3001112233',
      nivel: 'basico',
      verificacion: { estado: 'ninguna' },
      aceptoPoliticaEn: ahora - 20 * TIEMPO.DIA,
      creadoEn: ahora - 20 * TIEMPO.DIA,
    },
    {
      ...base,
      id: 'c-verificado',
      rol: 'cliente',
      nombre: 'Andrés Pardo Suárez',
      celular: '3002223344',
      correo: 'andres.pardo@ejemplo.co',
      social: { google: 'andres.pardo@gmail.com' },
      nivel: 'verificado',
      verificacion: { estado: 'aprobada', enviadaEn: ahora - 15 * TIEMPO.DIA },
      aceptoPoliticaEn: ahora - 18 * TIEMPO.DIA,
      creadoEn: ahora - 18 * TIEMPO.DIA,
      contactoConfianza: { nombre: 'Marta Suárez', celular: '3005556677' },
      direcciones: [
        { id: 'dg-1', etiqueta: 'Casa', texto: 'Calle 9 # 7-34', referencia: 'Barrio San Luis, casa esquinera', punto: desplazar(barbosa.centro, 250, -180) },
        { id: 'dg-2', etiqueta: 'Trabajo', texto: 'Carrera 6 # 11-20', referencia: 'Frente a la plaza de mercado', punto: desplazar(barbosa.centro, -320, 260) },
      ],
    },
    {
      ...base,
      id: 'c-pendiente',
      rol: 'cliente',
      nombre: 'Marcela Díaz Ortiz',
      celular: '3003334455',
      nivel: 'basico',
      verificacion: { estado: 'pendiente', enviadaEn: ahora - 40 * TIEMPO.MIN },
      aceptoPoliticaEn: ahora - 2 * TIEMPO.DIA,
      creadoEn: ahora - 2 * TIEMPO.DIA,
    },
    {
      ...base,
      id: 'c-suspendido',
      rol: 'cliente',
      nombre: 'Jorge Castro León',
      celular: '3004445566',
      nivel: 'verificado',
      verificacion: { estado: 'aprobada' },
      estadoCuenta: 'suspendida',
      suspendidaHasta: ahora + 4 * TIEMPO.DIA,
      aceptoPoliticaEn: ahora - 60 * TIEMPO.DIA,
      creadoEn: ahora - 60 * TIEMPO.DIA,
      calificacion: 3.1,
    },
    // V7: clientes que solo maneja el servidor (piden en las rutas compartidas). No salen en "Entrar como…".
    ...BOTS_CLIENTE.map(
      (b, i): Cliente => ({
        ...base,
        id: b.id,
        rol: 'cliente',
        nombre: b.nombre,
        celular: `30090000${String(i + 1).padStart(2, '0')}`,
        nivel: 'basico',
        verificacion: { estado: 'ninguna' },
        aceptoPoliticaEn: ahora - 30 * TIEMPO.DIA,
        creadoEn: ahora - 30 * TIEMPO.DIA,
      }),
    ),
  ]
}

/** V7: clientes bot de Barbosa para las rutas compartidas. */
export const BOTS_CLIENTE = [
  { id: 'c-bot-1', nombre: 'Rosalba Pérez Niño' },
  { id: 'c-bot-2', nombre: 'Hernán Ochoa Rueda' },
  { id: 'c-bot-3', nombre: 'Yaneth Salazar Gil' },
  { id: 'c-bot-4', nombre: 'Mauricio Duarte León' },
  { id: 'c-bot-5', nombre: 'Gladys Forero Mora' },
  { id: 'c-bot-6', nombre: 'Iván Castañeda Ríos' },
  { id: 'c-bot-7', nombre: 'Sonia Becerra Patiño' },
  { id: 'c-bot-8', nombre: 'Álvaro Rincón Vega' },
] as const

interface DatosNegocio {
  id: string
  nombre: string
  municipioId: string
  categorias: string[]
  emoji: string
  color: string
  descripcion: string
  productos: [string, number, string, string][]
  /** Horario "HH:mm" (V7: negocioAbierto con el reloj simulado). */
  abre?: string
  cierra?: string
}

const NEGOCIOS: DatosNegocio[] = [
  { id: 'n-01', nombre: 'Empanadas Doña Rosa', municipioId: 'barbosa', categorias: ['Empanadas'], emoji: '🥟', color: '#f59e0b', descripcion: 'Empanadas de pipián y carne, hechas al momento.', productos: [['Empanada de pipián', 1500, 'Empanadas', '🥟'], ['Empanada de carne', 1800, 'Empanadas', '🥟'], ['Papa rellena', 2500, 'Fritos', '🥔'], ['Ají casero', 1000, 'Adiciones', '🌶️'], ['Gaseosa 400 ml', 2500, 'Bebidas', '🥤'], ['Avena', 2500, 'Bebidas', '🥛']] },
  { id: 'n-02', nombre: 'Asadero El Fogón', municipioId: 'barbosa', categorias: ['Asaderos'], emoji: '🍗', color: '#dc2626', descripcion: 'Pollo asado al carbón con papa salada y arepa.', productos: [['Pollo entero', 32000, 'Pollos', '🍗'], ['Medio pollo', 17000, 'Pollos', '🍗'], ['Cuarto de pollo', 9500, 'Pollos', '🍗'], ['Papa salada', 3000, 'Acompañantes', '🥔'], ['Arepa', 1500, 'Acompañantes', '🫓'], ['Gaseosa 1,5 L', 6000, 'Bebidas', '🥤']] },
  { id: 'n-03', nombre: 'Frutería La Tropical', municipioId: 'barbosa', categorias: ['Fruterías', 'Heladerías'], emoji: '🍓', color: '#db2777', descripcion: 'Ensaladas de frutas, jugos naturales y helados.', productos: [['Ensalada de frutas', 9000, 'Ensaladas', '🍓'], ['Jugo en agua', 4000, 'Jugos', '🧃'], ['Jugo en leche', 5000, 'Jugos', '🥤'], ['Salpicón', 6000, 'Ensaladas', '🍉'], ['Cono de helado', 4500, 'Helados', '🍦'], ['Obleas', 5000, 'Postres', '🧇']] },
  { id: 'n-04', nombre: 'Burger del Parque', municipioId: 'barbosa', categorias: ['Hamburguesas'], emoji: '🍔', color: '#ea580c', descripcion: 'Hamburguesas artesanales y perros calientes.', abre: '16:00', cierra: '23:30', productos: [['Hamburguesa sencilla', 12000, 'Hamburguesas', '🍔'], ['Hamburguesa doble', 18000, 'Hamburguesas', '🍔'], ['Perro caliente', 9000, 'Perros', '🌭'], ['Papas a la francesa', 5000, 'Acompañantes', '🍟'], ['Salchipapa', 11000, 'Acompañantes', '🍟'], ['Limonada', 4000, 'Bebidas', '🍋']] },
  { id: 'n-05', nombre: 'Panadería San Isidro', municipioId: 'barbosa', categorias: ['Panaderías'], emoji: '🥐', color: '#a16207', descripcion: 'Pan fresco desde las 5 a. m., almojábanas y roscones.', abre: '05:00', cierra: '20:00', productos: [['Almojábana', 1500, 'Panes', '🥯'], ['Roscón de bocadillo', 2000, 'Panes', '🥐'], ['Pan de queso', 1200, 'Panes', '🍞'], ['Mantecada', 2500, 'Tortas', '🍰'], ['Tinto', 1000, 'Bebidas', '☕'], ['Chocolate', 2500, 'Bebidas', '🍫']] },
  { id: 'n-06', nombre: 'Droguería Salud Total', municipioId: 'barbosa', categorias: ['Droguería'], emoji: '💊', color: '#059669', descripcion: 'Medicamentos de venta libre y cuidado personal.', productos: [['Acetaminofén x10', 3500, 'Medicamentos', '💊'], ['Suero oral', 4500, 'Medicamentos', '🧴'], ['Alcohol 350 ml', 6000, 'Primeros auxilios', '🧴'], ['Curitas x20', 4000, 'Primeros auxilios', '🩹'], ['Pañales x30', 38000, 'Bebés', '👶'], ['Crema dental', 7500, 'Cuidado personal', '🪥']] },
  { id: 'n-07', nombre: 'Ferretería El Tornillo', municipioId: 'barbosa', categorias: ['Ferretería'], emoji: '🔧', color: '#475569', descripcion: 'Herramientas, eléctricos y materiales.', productos: [['Bombillo LED', 8000, 'Eléctricos', '💡'], ['Cinta aislante', 3500, 'Eléctricos', '🔌'], ['Martillo', 25000, 'Herramientas', '🔨'], ['Destornillador', 9000, 'Herramientas', '🪛'], ['Pintura galón', 65000, 'Pinturas', '🎨'], ['Candado', 18000, 'Seguridad', '🔒']] },
  { id: 'n-08', nombre: 'Piqueteadero Vélez', municipioId: 'velez', categorias: ['Comida típica', 'Asaderos'], emoji: '🥩', color: '#b45309', descripcion: 'Piquete santandereano, carne oreada y yuca.', abre: '10:00', cierra: '22:00', productos: [['Piquete personal', 18000, 'Piquetes', '🥩'], ['Piquete para dos', 32000, 'Piquetes', '🥩'], ['Carne oreada', 16000, 'Carnes', '🥩'], ['Yuca frita', 4000, 'Acompañantes', '🍠'], ['Guarapo', 3000, 'Bebidas', '🥤'], ['Bocadillo veleño', 5000, 'Dulces', '🍬']] },
  { id: 'n-09', nombre: 'Bocadillos La Veleña', municipioId: 'velez', categorias: ['Comida típica'], emoji: '🍬', color: '#be123c', descripcion: 'Bocadillo veleño en hoja de bijao.', productos: [['Bocadillo x12', 9000, 'Bocadillos', '🍬'], ['Bocadillo x24', 17000, 'Bocadillos', '🍬'], ['Bocadillo con arequipe', 12000, 'Bocadillos', '🍯'], ['Caja regalo', 25000, 'Regalos', '🎁'], ['Cocadas', 6000, 'Dulces', '🥥'], ['Panelitas', 5000, 'Dulces', '🍮']] },
  { id: 'n-10', nombre: 'Arepas Moniquirá', municipioId: 'moniquira', categorias: ['Comida típica', 'Panaderías'], emoji: '🫓', color: '#ca8a04', descripcion: 'Arepas boyacenses rellenas y cuajada.', abre: '06:00', cierra: '22:00', productos: [['Arepa boyacense', 3500, 'Arepas', '🫓'], ['Arepa rellena', 6000, 'Arepas', '🫓'], ['Cuajada con melao', 7000, 'Lácteos', '🧀'], ['Envuelto de mazorca', 3000, 'Envueltos', '🌽'], ['Chicha', 3000, 'Bebidas', '🥤'], ['Kumis', 3500, 'Lácteos', '🥛']] },
]

function crearNegocios(r: () => number): { negocios: Negocio[]; productos: Producto[] } {
  const negocios: Negocio[] = []
  const productos: Producto[] = []
  for (const d of NEGOCIOS) {
    const m = MUNICIPIOS.find((x) => x.id === d.municipioId)!
    negocios.push({
      id: d.id,
      nombre: d.nombre,
      descripcion: d.descripcion,
      municipioId: d.municipioId,
      direccion: `Calle ${5 + Math.floor(r() * 10)} # ${3 + Math.floor(r() * 9)}-${10 + Math.floor(r() * 80)}`,
      punto: desplazar(m.centro, (r() - 0.5) * 900, (r() - 0.5) * 900),
      categorias: d.categorias,
      emoji: d.emoji,
      color: d.color,
      calificacion: Math.round((4 + r()) * 10) / 10,
      totalResenas: 10 + Math.floor(r() * 120),
      abre: d.abre ?? '07:00',
      cierra: d.cierra ?? '21:00',
      fotos: [d.emoji, ...d.productos.slice(0, 3).map((x) => x[3])],
      cuenta: {
        banco: ['Bancolombia', 'Davivienda', 'Nequi', 'Banco de Bogotá'][negocios.length % 4]!,
        numero: `${300 + negocios.length * 7}-${100_000 + Math.floor(r() * 899_999)}-${10 + negocios.length}`,
        titular: d.nombre,
      },
    })
    d.productos.forEach(([nombre, precio, seccion, emoji], i) =>
      productos.push({ id: `${d.id}-p${i}`, negocioId: d.id, nombre, precio, seccion, emoji }),
    )
  }
  return { negocios, productos }
}

/** Domiciliario sembrado con un rodamiento pendiente de hace 2 días (queda bloqueado, CU-52). */
export const PRESTADOR_CON_DEUDA = 'p-07'

/**
 * Servicios finalizados ayer y hoy: sirven para calcular el rodamiento desde el primer día (V3)
 * y para que "Día siguiente" en el simulador genere rodamientos pendientes.
 */
function crearHistorial(r: () => number, ahora: number, prestadores: Prestador[], direcciones: Direccion[]): Servicio[] {
  const urbanas = direcciones.filter((d) => d.municipioId === 'barbosa' && !d.rural)
  const servicios: Servicio[] = []
  const inicioAyer = new Date(ahora - TIEMPO.DIA)
  inicioAyer.setHours(8, 0, 0, 0)
  const inicioHoy = inicioDelDia(ahora)
  // Hoy: entre las 00:00 y un poco antes de "ahora", sea la hora que sea.
  const tramoHoy = Math.max(0, ahora - inicioHoy)
  let n = 0
  const activos = prestadores.filter((x) => x.estadoCuenta === 'activa' && x.id !== PRESTADOR_CON_DEUDA)
  const crear = (p: Prestador, i: number, creado: number, finalizado: number, prefijo: string): Servicio => {
    const o = urbanas[Math.floor(r() * urbanas.length)]!
    const d = urbanas[Math.floor(r() * urbanas.length)]!
    const tipo = p.rol === 'conductor_carga' ? 'acarreo' : (['personas', 'pedido', 'mandado'] as const)[i % 3]!
    const id = `${prefijo}${++n}`
    const asignado = creado + Math.min(TIEMPO.MIN, Math.floor((finalizado - creado) / 4))
    const recogida = creado + Math.floor((finalizado - creado) / 2)
    const servicio: Servicio = {
      id,
      tipo,
      subtipo: tipo === 'mandado' ? 'paquete' : undefined,
      clienteId: ['c-basico', 'c-verificado'][n % 2]!,
      prestadorId: p.id,
      origen: { texto: o.texto, punto: o.punto },
      destino: { texto: d.texto, punto: d.punto },
      distanciaM: distanciaRutaM(o.punto, d.punto),
      fueraDelPueblo: false,
      tarifa: tipo === 'acarreo' ? 15000 : tipo === 'mandado' ? 5000 : 3500,
      formaPago: r() > 0.5 ? 'efectivo' : 'transferencia',
      codigos: generarCodigos(r),
      estado: 'finalizado',
      eventos: [
        { tipo: 'creado', en: creado, actor: 'cliente' },
        { tipo: 'asignado', en: asignado, actor: 'prestador', prestadorId: p.id },
        { tipo: 'recogida_validada', en: recogida, actor: 'prestador', prestadorId: p.id },
        { tipo: 'entrega_validada', en: finalizado, actor: 'prestador', prestadorId: p.id },
        { tipo: 'finalizado', en: finalizado, actor: 'prestador', prestadorId: p.id },
      ],
      creadoEn: creado,
      finalizadoEn: finalizado,
      recogidaValidadaEn: recogida,
      entregaValidadaEn: finalizado,
      chatVisible: false,
      desacuerdos: 0,
    }
    // Algunos con calificaciones de ambos lados (CU-53 / CU-54).
    if (n % 3 === 0) {
      const e = r() > 0.25 ? 5 : 4
      servicio.calificaciones = {
        alPrestador: { estrellas: e, aspectos: { atencion: e, recorrido: 5, presentacion: e }, comentario: e === 5 ? 'Muy amable y puntual' : undefined, en: finalizado + 2 * TIEMPO.MIN },
        alCliente: { estrellas: 5, en: finalizado + TIEMPO.MIN },
      }
    }
    return servicio
  }
  for (const p of activos) {
    const cuantos = 1 + Math.floor(r() * 5)
    for (let i = 0; i < cuantos; i++) {
      const creado = inicioAyer.getTime() + Math.floor(r() * 12 * TIEMPO.HORA)
      servicios.push(crear(p, i, creado, creado + 25 * TIEMPO.MIN, 's-h'))
    }
  }
  // Hoy: varios prestadores (incluidos p-05 y un conductor de carga).
  const deHoy = activos.filter((p) => ['p-01', 'p-02', 'p-03', 'p-05', 'p-06', 'k-01', 'k-03'].includes(p.id))
  for (const p of deHoy) {
    const cuantos = 1 + Math.floor(r() * 3)
    for (let i = 0; i < cuantos; i++) {
      const creado = inicioHoy + Math.floor(r() * tramoHoy * 0.6)
      const finalizado = creado + Math.min(25 * TIEMPO.MIN, Math.floor((ahora - creado) / 2))
      servicios.push(crear(p, i, creado, finalizado, 's-d'))
    }
  }
  // Una ruta compartida de hoy (RN-43/RN-46: $400 de comisión).
  const p01 = activos.find((p) => p.id === 'p-01')
  if (p01) {
    const creado = inicioHoy + Math.floor(tramoHoy * 0.3)
    const ruta = crear(p01, 1, creado, creado + Math.min(30 * TIEMPO.MIN, Math.floor((ahora - creado) / 2)), 's-d')
    ruta.negocioId = 'n-01'
    ruta.esRutaCompartida = true
    servicios.push(ruta)
  }
  // Un viaje perdido de hoy por cancelación del cliente (RN-32: $500 de compensación).
  const p02 = activos.find((p) => p.id === 'p-02')
  if (p02) {
    const creado = inicioHoy + Math.floor(tramoHoy * 0.4)
    const cancelada = crear(p02, 0, creado, creado, 's-d')
    const cancelo = creado + Math.min(5 * TIEMPO.MIN, Math.floor((ahora - creado) / 2))
    cancelada.estado = 'cancelado'
    cancelada.finalizadoEn = undefined
    cancelada.eventos = [
      { tipo: 'creado', en: creado, actor: 'cliente' },
      { tipo: 'asignado', en: creado, actor: 'prestador', prestadorId: p02.id },
      { tipo: 'cancelado_por_cliente', en: cancelo, actor: 'cliente', prestadorId: p02.id },
    ]
    cancelada.canceladoPor = 'cliente'
    cancelada.recogidaValidadaEn = undefined
    cancelada.entregaValidadaEn = undefined
    cancelada.calificaciones = undefined
    servicios.push(cancelada)
  }
  return servicios
}

/**
 * Historial de rodamientos de los últimos días, consistente con calcularRodamiento. Ayer se
 * calcula con los servicios sembrados; los días anteriores con cantidades inventadas. Todos
 * pagados, salvo el de hace 2 días de PRESTADOR_CON_DEUDA.
 */
function crearRodamientos(r: () => number, ahora: number, fechaLanzamiento: number, prestadores: Prestador[], servicios: Servicio[]): Rodamiento[] {
  const rodamientos: Rodamiento[] = []
  const ayer = claveDia(ahora - TIEMPO.DIA)
  for (const p of prestadores.filter((x) => x.estadoCuenta === 'activa')) {
    let aFavor = 0
    for (let k = 5; k >= 1; k--) {
      const t = ahora - k * TIEMPO.DIA
      const dia = claveDia(t)
      const debe = p.id === PRESTADOR_CON_DEUDA && k === 2
      let cuenta: { servicios: number; rutasCompartidas: number }
      if (debe) {
        cuenta = { servicios: 4, rutasCompartidas: 0 }
      } else if (dia === ayer) {
        const delDia = servicios.filter((s) => s.prestadorId === p.id && s.estado === 'finalizado' && s.finalizadoEn && claveDia(s.finalizadoEn) === dia)
        cuenta = {
          servicios: delDia.filter((s) => !s.esRutaCompartida).length,
          rutasCompartidas: delDia.filter((s) => s.esRutaCompartida).length,
        }
      } else {
        cuenta = { servicios: Math.floor(r() * 6), rutasCompartidas: 0 }
      }
      if (cuenta.servicios + cuenta.rutasCompartidas === 0) continue
      const periodoGratis = enPeriodoGratis(fechaLanzamiento, t)
      const c = calcularRodamiento({ ...cuenta, cancelacionesCliente: 0, periodoGratis, aFavorAnterior: aFavor })
      aFavor = c.aFavor
      const generadoEn = inicioDelDia(t) + TIEMPO.DIA + 5 * TIEMPO.MIN
      const estado = c.aPagar === 0 ? 'sin_cobro' : debe ? 'pendiente' : 'pagado'
      rodamientos.push({
        id: `rod-${p.id}-${dia}`,
        prestadorId: p.id,
        dia,
        ...cuenta,
        cancelacionesCliente: 0,
        periodoGratis,
        ...c,
        estado,
        generadoEn,
        ...(estado === 'pagado'
          ? { comprobante: 'seed', enviadoEn: generadoEn + 2 * TIEMPO.HORA, confirmadoEn: generadoEn + 3 * TIEMPO.HORA }
          : {}),
      })
    }
  }
  return rodamientos
}

/** Ajustes de V3: retardos, rechazos y servicios del turno coherentes con lo sembrado. */
function ajustarTrabajo(ahora: number, prestadores: Prestador[], servicios: Servicio[]): void {
  for (const p of prestadores) {
    const disp = p.disponibilidad
    if (disp.activo && disp.desde !== undefined) {
      const desde = disp.desde
      disp.serviciosTurno = servicios.filter(
        (s) => s.prestadorId === p.id && s.estado === 'finalizado' && (s.finalizadoEn ?? 0) >= desde,
      ).length
    }
  }
  // Cuenta demo "Domiciliario": 35 min de saldo (espera de 10 min) y un rechazo hoy.
  const p05 = prestadores.find((p) => p.id === 'p-05')
  if (p05) {
    p05.retardo = { minutos: 35, ultimaFaltaEn: ahora - TIEMPO.DIA }
    p05.rechazos = { dia: claveDia(ahora), cantidad: 1 }
  }
}

// ---------- V7: reseñas, rutas compartidas y pedidos ----------

/** CU-69: rutas que ofrecen los negocios todos los días (supuesto del prototipo). */
export const PLANTILLAS_RUTA: PlantillaRuta[] = [
  { negocioId: 'n-08', origenMunicipioId: 'velez', destinoMunicipioId: 'barbosa', sale: '18:00' },
  { negocioId: 'n-10', origenMunicipioId: 'moniquira', destinoMunicipioId: 'barbosa', sale: '19:00' },
]

/** Id estable de la ruta de un negocio para un día: evita rutas repetidas. */
export function idRuta(negocioId: string, saleEn: number): string {
  return `rt-${negocioId}-${claveDia(saleEn)}`
}

const AUTORES = ['María P.', 'Jorge R.', 'Luz Dary C.', 'Fredy M.', 'Claudia T.', 'Óscar V.', 'Paola G.', 'Ramiro S.', 'Ana Lucía B.', 'Nelson Q.']
const TEXTOS_RESENA: [number, string][] = [
  [5, 'Todo llegó caliente y rápido. ¡Muy recomendado!'],
  [5, 'Excelente atención, siempre pido aquí.'],
  [4, 'Muy rico, aunque se demoraron un poquito.'],
  [5, 'Buenas porciones y buen precio.'],
  [4, 'Bien empacado. Volveré a pedir.'],
  [3, 'Estaba bien, pero faltó una salsa.'],
  [5, 'Lo mejor del pueblo, sin duda.'],
]

function crearResenas(r: () => number, ahora: number, negocios: Negocio[]): Resena[] {
  const resenas: Resena[] = []
  for (const n of negocios) {
    const cuantas = 2 + Math.floor(r() * 3)
    for (let i = 0; i < cuantas; i++) {
      const [estrellas, texto] = TEXTOS_RESENA[Math.floor(r() * TEXTOS_RESENA.length)]!
      resenas.push({
        id: `rs-${n.id}-${i}`,
        negocioId: n.id,
        clienteId: 'c-historico',
        autor: AUTORES[Math.floor(r() * AUTORES.length)]!,
        estrellas,
        texto: r() > 0.15 ? texto : undefined,
        en: ahora - (1 + i * 3 + Math.floor(r() * 3)) * TIEMPO.DIA - Math.floor(r() * 10) * TIEMPO.HORA,
      })
    }
  }
  return resenas
}

/** Rutas abiertas (hoy o, si ya cerraron, mañana) con 1–2 pedidos de clientes bot ya tomados. */
function crearRutas(r: () => number, ahora: number, productos: Producto[], direcciones: Direccion[]): { rutas: RutaCompartida[]; pedidos: Pedido[] } {
  const rutas: RutaCompartida[] = []
  const pedidos: Pedido[] = []
  let bot = 0
  for (const pl of PLANTILLAS_RUTA) {
    const saleEn = proximaSalida(ahora, pl.sale)
    const ruta = armarRuta(idRuta(pl.negocioId, saleEn), pl, saleEn)
    const destinos = direcciones.filter((d) => d.municipioId === pl.destinoMunicipioId && !d.rural)
    const delNegocio = productos.filter((p) => p.negocioId === pl.negocioId)
    const cuantos = 1 + Math.floor(r() * 2)
    for (let i = 0; i < cuantos; i++) {
      const d = destinos[Math.floor(r() * destinos.length)]!
      const p = armarPedidoEnRuta({
        id: `pd-seed-${pl.negocioId}-${i}`,
        ruta,
        clienteId: BOTS_CLIENTE[bot++ % BOTS_CLIENTE.length]!.id,
        productos: delNegocio,
        destino: { texto: d.texto, punto: d.punto },
        rand: r,
        t: ahora - (30 + i * 20) * TIEMPO.MIN,
      })
      pedidos.push(p)
      ruta.pedidos.push(p.id)
    }
    rutas.push(ruta)
  }
  return { rutas, pedidos }
}

/** Un pedido entregado ayer al cliente verificado (para probar la reseña, CU-55) con su chat. */
function crearPedidoEntregado(ahora: number, productos: Producto[]): { pedido: Pedido; mensajes: MensajeNegocio[] } {
  const prods = productos.filter((p) => p.negocioId === 'n-01')
  const items = [
    { id: 'it1', productoId: prods[0]!.id, nombre: prods[0]!.nombre, precio: prods[0]!.precio, cantidad: 4 },
    { id: 'it2', productoId: prods[4]!.id, nombre: prods[4]!.nombre, precio: prods[4]!.precio, cantidad: 2 },
  ]
  const subtotal = subtotalPedido(items)
  const domicilio = 3500
  const t0 = ahora - TIEMPO.DIA - 2 * TIEMPO.HORA
  const chatId = 'n-01:c-verificado'
  const pedido: Pedido = {
    id: 'pd-seed-entregado',
    negocioId: 'n-01',
    clienteId: 'c-verificado',
    items,
    subtotal,
    domicilio,
    total: subtotal + domicilio,
    destino: { texto: 'Calle 9 # 7-34', punto: desplazar(MUNICIPIOS[0]!.centro, 250, -180) },
    formaPago: 'contraentrega',
    estado: 'entregado',
    creadoEn: t0,
    actualizadoEn: t0 + 40 * TIEMPO.MIN,
  }
  const m = (i: number, de: MensajeNegocio['de'], texto: string, extra: Partial<MensajeNegocio> = {}): MensajeNegocio => ({
    id: `mn-seed-${i}`,
    chatId,
    de,
    tipo: de === 'sistema' ? 'sistema' : 'texto',
    texto,
    en: t0 + i * 3 * TIEMPO.MIN,
    ...extra,
  })
  return {
    pedido,
    mensajes: [
      m(0, 'cliente', `4 × ${items[0]!.nombre}, 2 × ${items[1]!.nombre}`, { tipo: 'pedido', pedidoId: pedido.id }),
      m(1, 'negocio', `Confirmado: ${dinero(subtotal)} del pedido + ${dinero(domicilio)} de domicilio = ${dinero(subtotal + domicilio)}. Ahora indícanos la dirección y cómo vas a pagar`),
      m(2, 'sistema', `Pagarás ${dinero(subtotal + domicilio)} al domiciliario al recibir. El negocio ya está preparando tu pedido`),
      m(3, 'sistema', 'Tu pedido fue entregado. ¡Gracias por pedir! Cuéntanos cómo te fue con una reseña'),
    ],
  }
}

export function crearSeed(ahora: number): Omit<DB, 'version' | 'reloj'> {
  const r = aleatorio(20261206)
  const direcciones = crearDirecciones(r)
  const prestadores = crearPrestadores(r, ahora)
  const { negocios, productos } = crearNegocios(r)
  const servicios = crearHistorial(r, ahora, prestadores, direcciones)
  ajustarTrabajo(ahora, prestadores, servicios)
  prestadores.push(...conductoresNuevos(prestadores, ahora))
  // V7 (con su propio generador para no mover los datos sembrados antes).
  const r7 = aleatorio(20261207)
  const resenas = crearResenas(r7, ahora, negocios)
  const { rutas, pedidos } = crearRutas(r7, ahora, productos, direcciones)
  const entregado = crearPedidoEntregado(ahora, productos)
  // Periodo gratis (RN-03) ya terminado; el simulador puede reactivarlo.
  const fechaLanzamiento = ahora - 65 * TIEMPO.DIA
  const base: Omit<DB, 'version' | 'reloj'> = {
    config: {
      fechaLanzamiento,
      autoAprobar: false,
      autoAprobarSeg: 20,
      latencia: true,
      bots: { ...BOTS_NORMAL, demoraAceptarSeg: [...BOTS_NORMAL.demoraAceptarSeg] },
    },
    municipios: MUNICIPIOS,
    direcciones,
    usuarios: [...crearClientes(ahora), ...prestadores],
    negocios,
    productos,
    servicios,
    rodamientos: crearRodamientos(r, ahora, fechaLanzamiento, prestadores, servicios),
    ultimoCierre: claveDia(ahora - TIEMPO.DIA),
    otps: {},
    sesiones: {},
    bitacora: [],
    // Ningún servicio activo al arrancar: los chats empiezan vacíos.
    mensajes: [],
    chats: {},
    quejas: [],
    botPlanes: {},
    pedidos: [...pedidos, entregado.pedido],
    mensajesNegocio: entregado.mensajes,
    chatsNegocio: { 'n-01:c-verificado': entregado.mensajes.length },
    resenas,
    rutas,
    botPlanesNegocio: {},
    casos: [],
    bloqueos: [],
    notificaciones: {},
    preferenciasNotif: {},
    ...coleccionesTrabajosVacias(),
    ...coleccionesPlazaVacias(),
  }
  sembrarModeracion(base, ahora)
  sembrarTrabajos(base, ahora)
  sembrarPlaza(base, ahora)
  return base
}

/** V8: domiciliario sembrado con 5 quejas este mes (la sexta muestra el aviso de evaluación). */
export const PRESTADOR_CON_QUEJAS = 'p-05'
export const SERVICIO_ARCHIVADO_SEED = 's-archivado-1'

type BaseModeracion = Pick<DB, 'usuarios' | 'servicios' | 'quejas' | 'casos' | 'notificaciones'>

/**
 * V8 (CU-58, CU-59, CU-61): un par de quejas y un caso archivado del Cliente verificado, y 5 quejas
 * este mes para PRESTADOR_CON_QUEJAS (una automática de RN-30). Determinista; no repite si ya está.
 */
export function sembrarModeracion(db: BaseModeracion, ahora: number): void {
  if (db.quejas.some((q) => q.id.startsWith('q-seed-'))) return
  const propios = db.servicios
    .filter((s) => s.clienteId === 'c-verificado' && s.estado === 'finalizado' && s.prestadorId && s.prestadorId !== PRESTADOR_CON_QUEJAS)
    .sort((a, b) => b.creadoEn - a.creadoEn)
  const [a, b] = propios
  if (a?.prestadorId) {
    db.quejas.push({
      id: 'q-seed-c1',
      autor: 'cliente',
      autorId: 'c-verificado',
      contra: { tipo: 'prestador', id: a.prestadorId },
      servicioId: a.id,
      categoria: 'demora',
      descripcion: 'El domiciliario se demoró casi 20 minutos más de lo que decía la app.',
      estado: 'resuelta',
      respuesta: 'Hablamos con el domiciliario y le recordamos los tiempos. Gracias por avisarnos.',
      respondidaEn: (a.finalizadoEn ?? a.creadoEn) + 3 * TIEMPO.HORA,
      en: (a.finalizadoEn ?? a.creadoEn) + 10 * TIEMPO.MIN,
    })
    ;(db.notificaciones['c-verificado'] ??= []).push({
      id: 'n-seed-c1',
      tipo: 'moderacion',
      titulo: 'Respondimos tu queja',
      texto: 'Hablamos con el domiciliario y le recordamos los tiempos. Gracias por avisarnos.',
      en: (a.finalizadoEn ?? a.creadoEn) + 3 * TIEMPO.HORA,
      leida: false,
      ir: { name: 'quejas' },
    })
  }
  if (b?.prestadorId) {
    db.quejas.push({
      id: 'q-seed-c2',
      autor: 'cliente',
      autorId: 'c-verificado',
      contra: { tipo: 'prestador', id: b.prestadorId },
      servicioId: b.id,
      categoria: 'trato',
      descripcion: 'Me habló de mala manera cuando le pedí que esperara un momento.',
      estado: 'en_revision',
      en: (b.finalizadoEn ?? b.creadoEn) + 15 * TIEMPO.MIN,
    })
  }

  // Caso archivado de ayer: el domiciliario no recibió el código de entrega (CU-25, CU-61).
  if (!db.servicios.some((s) => s.id === SERVICIO_ARCHIVADO_SEED)) {
    const creado = inicioDelDia(ahora) - 6 * TIEMPO.HORA
    const archivado = creado + 30 * TIEMPO.MIN
    const origen = { texto: 'Parque principal de Barbosa', punto: { lat: 5.9322, lng: -73.6156 } }
    const destino = { texto: 'Calle 9 # 7-34', punto: { lat: 5.9345, lng: -73.6172 } }
    db.servicios.push({
      id: SERVICIO_ARCHIVADO_SEED,
      tipo: 'mandado',
      subtipo: 'paquete',
      clienteId: 'c-verificado',
      prestadorId: 'p-04',
      origen,
      destino,
      descripcion: 'Caja con unos documentos',
      distanciaM: distanciaRutaM(origen.punto, destino.punto),
      fueraDelPueblo: false,
      tarifa: 5000,
      formaPago: 'efectivo',
      codigos: { recogida: '4821', entrega: '7390' },
      estado: 'archivado',
      eventos: [
        { tipo: 'creado', en: creado, actor: 'cliente' },
        { tipo: 'asignado', en: creado + TIEMPO.MIN, actor: 'prestador', prestadorId: 'p-04' },
        { tipo: 'recogida_validada', en: creado + 12 * TIEMPO.MIN, actor: 'prestador', prestadorId: 'p-04' },
        { tipo: 'llegada_destino', en: creado + 22 * TIEMPO.MIN, actor: 'prestador', prestadorId: 'p-04' },
        { tipo: 'falta_codigo', en: archivado, actor: 'prestador', detalle: 'Sin código de entrega', prestadorId: 'p-04' },
      ],
      creadoEn: creado,
      recogidaValidadaEn: creado + 12 * TIEMPO.MIN,
      chatVisible: false,
      desacuerdos: 0,
    })
    db.casos.push({
      id: 'caso-seed-1',
      servicioId: SERVICIO_ARCHIVADO_SEED,
      titulo: 'Servicio archivado',
      motivo: 'El domiciliario no recibió el código de entrega. Atención al cliente se comunicará contigo.',
      estado: 'abierto',
      abiertoEn: archivado,
      usuarioIds: ['c-verificado', 'p-04'],
    })
  }

  // 5 quejas este mes para el domiciliario (RN-25: a la sexta queda en evaluación).
  const inicioMes = new Date(ahora)
  inicioMes.setDate(1)
  inicioMes.setHours(0, 0, 0, 0)
  const tramo = Math.max(5, ahora - inicioMes.getTime())
  const textos: [CategoriaSeed, string][] = [
    ['demora', 'Llegó 25 minutos tarde a recoger.'],
    ['trato', 'Contestó de mala gana por el chat.'],
    ['cobro', 'Quiso cobrar $2.000 más de lo que decía la app.'],
    ['producto', 'El paquete llegó con la caja mojada.'],
  ]
  textos.forEach(([categoria, descripcion], i) => {
    db.quejas.push({
      id: `q-seed-p${i + 1}`,
      autor: 'cliente',
      autorId: `c-bot-${i + 1}`,
      contra: { tipo: 'prestador', id: PRESTADOR_CON_QUEJAS },
      categoria,
      descripcion,
      estado: i === 0 ? 'resuelta' : i === 1 ? 'en_revision' : 'recibida',
      respuesta: i === 0 ? 'Le pedimos al domiciliario avisar por el chat cuando se demore.' : undefined,
      en: inicioMes.getTime() + Math.floor((tramo * (i + 1)) / 6),
    })
  })
  db.quejas.push({
    id: 'q-seed-p5',
    autor: 'sistema',
    contra: { tipo: 'prestador', id: PRESTADOR_CON_QUEJAS },
    categoria: 'otro',
    descripcion: 'Canceló un servicio que había aceptado',
    automatica: true,
    estado: 'recibida',
    en: inicioMes.getTime() + Math.floor((tramo * 5) / 6),
  })
}

type CategoriaSeed = DB['quejas'][number]['categoria']

/** Cuentas que el login simulado ofrece para entrar en un toque. */
export const CUENTAS_DEMO: { usuarioId: string; etiqueta: string }[] = [
  { usuarioId: 'c-basico', etiqueta: 'Cliente básico' },
  { usuarioId: 'c-verificado', etiqueta: 'Cliente verificado' },
  { usuarioId: 'c-pendiente', etiqueta: 'Cliente con verificación pendiente' },
  { usuarioId: 'c-suspendido', etiqueta: 'Cliente suspendido' },
  { usuarioId: 'p-01', etiqueta: 'Domiciliario responsable' },
  { usuarioId: 'p-05', etiqueta: 'Domiciliario con 5 quejas este mes' },
  { usuarioId: PRESTADOR_CON_DEUDA, etiqueta: 'Domiciliario con deuda de rodamiento' },
  { usuarioId: 'p-12', etiqueta: 'Domiciliario pendiente de aprobación' },
  { usuarioId: 'k-01', etiqueta: 'Conductor de carga' },
  // V9: Trabajos
  { usuarioId: CLIENTE_CON_OFICIO, etiqueta: 'Cliente con oficio (albañil)' },
  { usuarioId: DOMICILIARIO_CON_OFICIO, etiqueta: 'Domiciliario con oficio (cargue y descargue)' },
  // V10: La Plaza
  { usuarioId: PLAZA_MODERADOR, etiqueta: 'Moderadora de La Plaza' },
  { usuarioId: PLAZA_ADMIN, etiqueta: 'Administrador de La Plaza' },
  { usuarioId: PLAZA_ALCALDIA, etiqueta: 'Alcaldía (entidad verificada)' },
]

/** Cuentas sociales simuladas (Google / Apple). */
export const CUENTAS_SOCIALES = {
  google: [
    { id: 'andres.pardo@gmail.com', nombre: 'Andrés Pardo Suárez' },
    { id: 'nuevo.usuario@gmail.com', nombre: 'Valentina Ríos Acosta' },
  ],
  apple: [{ id: 'privado.12ab@privaterelay.appleid.com', nombre: 'Santiago Mejía Lara' }],
} as const
