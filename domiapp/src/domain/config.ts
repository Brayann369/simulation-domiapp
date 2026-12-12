// Constantes de las reglas de negocio (sección 9 del informe).
// Cada valor indica la RN de donde sale. Las reglas que son solo de proceso
// (no tienen un número que la app use) quedan anotadas en REGLAS_SIN_CONSTANTE.

const MIN = 60_000
const HORA = 60 * MIN
const DIA = 24 * HORA

export const TIEMPO = { MIN, HORA, DIA } as const

export const CONFIG = {
  /** RN-01 */
  municipios: { inicial: 'barbosa', expansion: ['guepsa', 'velez', 'moniquira'] },

  /** RN-03: dos meses sin comisión desde el lanzamiento. */
  periodoGratisDias: 60,
  /** RN-03 / RN-46 */
  comision: { porServicio: 200, porRutaCompartida: 400 },
  /** RN-32: lo que DomiApp le reconoce al prestador por un viaje perdido. */
  compensacionCancelacion: 500,

  /** RN-05 y RN-06 */
  turno: { minimoMs: 3 * HORA, retardoTurnoIncompletoMin: 30 },
  rechazos: { gratisPorDia: 2, retardoPorRechazoMin: 10 },
  /** RN-42 */
  retardo: {
    saldoMaximoMin: 60,
    esperaNormalMin: 5,
    esperaAltaMin: 10,
    umbralEsperaAltaMin: 30,
    venceTrasDias: 7,
  },

  /** RN-09 (los valores por km y por parada son supuestos del prototipo). */
  tarifas: {
    minimoPueblo: 3500,
    mandadoMin: 4000,
    mandadoMax: 10000,
    acarreoDesde: 12000,
    /**
     * Supuestos del prototipo (el informe no los fija): la tarifa mínima cubre los primeros
     * 1,5 km de recorrido; cada km adicional suma $700 y el total se redondea a $500 hacia arriba.
     */
    kmIncluidos: 1.5,
    porKm: 700,
    redondeo: 500,
    /** Supuesto: precio que propone el bot prestador fuera del pueblo (tarifa del pueblo × 1,5). */
    factorFueraDelPuebloBot: 1.5,
    /**
     * V6, supuestos del prototipo para el mandado de compras (RN-09 "según lugares y espera"):
     * cada lugar de compra después del primero suma $1.000 y cada 5 renglones de la lista suman
     * $500 (más tiempo de espera en la tienda). El total queda entre mandadoMin y mandadoMax.
     */
    porLugarExtra: 1000,
    renglonesPorRecargo: 5,
    porRenglones: 500,
    /** V6, supuesto: el pago o consignación se cobra por el recorrido de ida y vuelta (RN-36). */
    factorIdaYVueltaPago: 2,
  },

  /**
   * Trayectos simulados (supuestos del prototipo): velocidad media en el pueblo por vehículo y
   * factor que convierte la distancia en línea recta en distancia por calles.
   */
  ruta: {
    factorCalles: 1.3,
    velocidadKmH: { moto: 25, carro: 22, motocarro: 18, camioneta: 20, camion: 15, motocarro_carga: 15, camion_grande: 13 },
    duracionMinimaMs: MIN,
    /** El prestador puede marcar "Llegué" si le falta menos de esto (el GPS simulado no es exacto). */
    llegadaAnticipadaMs: MIN,
  },

  /** Tipos de servicio que ya se pueden pedir (V4: paquete; V6: personas, compras, pago y acarreo; V7: pedidos). */
  serviciosHabilitados: [
    { tipo: 'mandado', subtipo: 'paquete' },
    { tipo: 'personas' },
    { tipo: 'mandado', subtipo: 'compras' },
    { tipo: 'mandado', subtipo: 'pago' },
    { tipo: 'acarreo' },
    { tipo: 'pedido' },
  ] as readonly { tipo: string; subtipo?: string }[],

  /** RN-12 */
  responsableCalificacionMinima: 4.5,
  /** CU-47: cuántos responsables se le muestran al cliente para elegir. */
  responsablesEnLista: 5,
  /** Comentarios que se ven en el perfil del responsable (Diseño 2 de pago). */
  comentariosEnPerfil: 4,
  /** CU-43: renglones máximos de la lista de compras (supuesto del prototipo). */
  maximoRenglonesCompra: 40,
  /** Diseños 2 y 3: las fotos de la demo viven en localStorage. */
  maximoFotosCompra: 15,
  /** RN-15 / RN-41 */
  adelantoMaximo: 100_000,

  /** RN-28, RN-29, RN-31 */
  tiempos: {
    aceptarOfertaMs: 30_000,
    busquedaMs: 5 * MIN,
    busquedaAcarreoMs: 10 * MIN,
    respuestaOtraRondaMs: 3 * MIN,
    esperaNoShowMs: 3 * MIN,
    /** CU-34 1a: espera en el destino antes de poder devolver al niño. */
    esperaEntregaNinoMs: 3 * MIN,
  },
  /** RN-33 */
  desacuerdosAntesDeSugerirSubir: 3,

  /** RN-25 */
  quejas: { maximoMes: 6, suspensionDias: 7 },

  /** RN-44 (ejemplo del informe: trayecto $18.000, mínimo 4, recargo $1.500). */
  rutaCompartida: {
    recargoPorPedido: 1500,
    /** RN-44: tarifa del trayecto entre municipios (supuesto del prototipo, en ambos sentidos). */
    tarifasEntreMunicipios: [
      { a: 'velez', b: 'barbosa', tarifa: 18_000 },
      { a: 'moniquira', b: 'barbosa', tarifa: 16_000 },
      { a: 'guepsa', b: 'barbosa', tarifa: 10_000 },
      { a: 'velez', b: 'guepsa', tarifa: 14_000 },
    ] as readonly { a: string; b: string; tarifa: number }[],
    /** Supuestos del prototipo para las rutas sembradas. */
    minimoPorDefecto: 4,
    cuposPorDefecto: 8,
    /** CU-70: cuánto antes de la salida se cierra para pedir. */
    cierreAntesDeSalirMs: 60 * MIN,
  },
  /** CU-40: cuánto antes de `programadoPara` se empieza a buscar domiciliario. */
  buscarAntesDeProgramadoMs: 10 * MIN,
  /**
   * V7, supuestos del prototipo para el negocio simulado: el domiciliario programado sale en ~20 min
   * y, mientras una ruta no completa el mínimo, llega un pedido de un cliente bot cada 10 min antes
   * del cierre (salvo en el escenario "Ruta sin mínimo").
   */
  pedidos: { salidaProgramadaMs: 20 * MIN, rellenoRutaCadaMs: 10 * MIN },

  /** CU-03 / RN-40 */
  otp: { longitud: 6, vigenciaMs: 5 * MIN, reenviarTrasSeg: 30 },

  /** CU-51: cuenta (ficticia) de DomiApp donde el prestador transfiere el rodamiento. */
  cuentaDomiApp: {
    banco: 'Banco Simulado',
    tipo: 'Ahorros',
    numero: '000-123456-78',
    titular: 'DomiApp S.A.S. (simulada)',
    nit: '900.000.000-0',
  },

  /** "Llevarme": límites de las referencias (supuestos del prototipo). */
  referencia: { maximoTexto: 300, videoSeg: 20, audioSeg: 60, videoMaximoBytes: 60 * 1024 * 1024 },

  /** RN-13: largo de los códigos de recogida y entrega. */
  codigoServicioLongitud: 4,
} as const

/** Reglas sin una constante numérica: se cumplen en el flujo o en la UI. */
export const REGLAS_SIN_CONSTANTE: Record<string, string> = {
  'RN-02': 'Los cuatro servicios desde la primera versión',
  'RN-04': 'Prestadores independientes que pagan comisión',
  'RN-07': 'Documentos del prestador revisados a mano',
  'RN-08': 'Conductores de carga: registro aparte, solo acarreos, sin turno mínimo',
  'RN-10': 'Precio por acordar: el prestador lo registra y el cliente lo acepta',
  'RN-11': 'Se ofrece al prestador en turno más cercano',
  'RN-14': 'Sin código no se presta el servicio y se archiva',
  'RN-16': 'Pagos de pedidos por fuera de la app',
  'RN-17': 'Rodamiento diario con comprobante',
  'RN-18': 'Negocios aprobados antes de publicarse',
  'RN-19': 'Domiciliario inmediato o programado',
  'RN-20': 'El negocio puede tener domiciliarios propios',
  'RN-21': 'El chat del servicio se oculta al terminar',
  'RN-22': 'Llamadas sin ver el número del otro',
  'RN-23': 'Al terminar no se ven datos del otro',
  'RN-24': 'Un domiciliario bloqueado no se vuelve a asignar',
  'RN-26': 'Registro en dos niveles: básico y verificado',
  'RN-27': 'Entrega del niño confirmada con foto',
  'RN-30': 'Aceptar y no hacer: rechazo + queja automática',
  'RN-34': 'Veredas y municipios vecinos con tarifa por acordar',
  'RN-35': 'Foto de la factura reemplaza el código de recogida',
  'RN-36': 'En consignaciones se recoge primero el dinero',
  'RN-37': 'Botón de emergencia: administrador, contacto de confianza y 123',
  'RN-38': 'El negocio ve solo nombre, primer apellido, historial y chat',
  'RN-39': 'Pago al prestador en efectivo o transferencia',
  'RN-40': 'Entrar con celular, Google o Apple; sesión única del prestador',
  'RN-43': 'Rutas compartidas de negocios de comida',
  'RN-45': 'La ruta sale solo si completa el mínimo',
  'RN-47': 'Categorías de comida administradas',
}

export const NOMBRE_VEHICULO: Record<string, string> = {
  moto: 'Moto',
  carro: 'Carro',
  motocarro: 'Motocarro',
  camioneta: 'Camioneta',
  camion: 'Camión pequeño',
  motocarro_carga: 'Motocarro de carga',
  camion_grande: 'Camión grande',
}

export const VEHICULOS_POR_TIPO = {
  domiciliario: ['moto', 'carro', 'motocarro'],
  conductor_carga: ['camioneta', 'camion', 'motocarro_carga', 'camion_grande'],
} as const

export const NOMBRE_DOCUMENTO: Record<string, string> = {
  cedula: 'Cédula',
  licencia: 'Licencia de conducción',
  soat: 'SOAT',
  tecnomecanica: 'Revisión tecnomecánica',
  tarjeta_propiedad: 'Tarjeta de propiedad',
}

export const DOCUMENTOS_PRESTADOR = [
  'cedula',
  'licencia',
  'soat',
  'tecnomecanica',
  'tarjeta_propiedad',
] as const
