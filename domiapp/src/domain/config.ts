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

  /**
   * V9, Trabajos (P12). Los valores marcados "Provisional" son propuestas sin confirmar: los de
   * P12 o los que resolvieron un hueco del informe (el número de la decisión es el del plan de la v9).
   */
  trabajos: {
    /** RN-48 */
    maximoOficios: 3,
    edadMinima: 18,
    /** RN-57 */
    recomendacionesPorDia: 5,
    /** RN-59 */
    vigenciaDias: 7,
    vigenciaHoyHoras: 24,
    /** CU-83 1a: se pregunta si quiere renovar un día antes de vencer. */
    avisoRenovarAntesMs: DIA,
    /** Provisional (decisión 16): las de "para hoy" duran 24 h; el aviso llega 2 h antes. */
    avisoRenovarHoyAntesMs: 2 * HORA,
    /** Provisional, RN-55: con menos trabajos confirmados el trabajador cuenta como "nuevo". */
    trabajosParaDejarDeSerNuevo: 3,
    /** Provisional, RN-61 */
    diasParaCalificar: 15,
    /** Provisional, RN-63: reportes de usuarios distintos para ocultar. */
    reportesParaOcultar: 3,

    /** Provisional (decisión 8), RN-54 y RN-55: orden de los resultados dentro de cada bloque. */
    orden: {
      pesos: { cercania: 0.4, estrellas: 0.4, respuesta: 0.2 },
      cercaniaPropio: 1,
      cercaniaCercano: 0.5,
      /** Promedio previo para quien tiene pocas reseñas: cuenta como `peso` reseñas de `promedio` estrellas. */
      estrellasPrevias: { promedio: 4, peso: 3 },
      /** Mediana de minutos hasta el primer mensaje: hasta `rapidaMin` vale 1, desde `lentaMin` vale 0. */
      respuestaRapidaMin: 10,
      respuestaLentaMin: 240,
      /** Sin datos de respuesta. */
      respuestaNeutra: 0.5,
      /** Puestos (desde 1) reservados para trabajadores nuevos en cada bloque. */
      puestosNuevos: [3, 6],
    },
    /** Decisión 9: municipios vecinos (CU-75 2b, CU-79 1a, CU-85). */
    municipiosCercanos: {
      barbosa: ['guepsa', 'velez', 'moniquira'],
      guepsa: ['barbosa', 'velez'],
      velez: ['barbosa', 'guepsa'],
      moniquira: ['barbosa'],
    } as Readonly<Record<string, readonly string[]>>,
    /** Provisional (decisión 11), CU-79: tope de trabajadores notificados por publicación. */
    maximoNotificadosPorPublicacion: 15,
    /** Provisional (decisión 13), CU-85 */
    alertaVigenciaDias: 30,
    /** Provisional (decisión 18), CU-78 5a y RN-63: se comparan sin tildes ni mayúsculas, palabra por palabra (se escriben con tilde porque así se muestran en el aviso). */
    palabrasCobro: [
      'inscripción',
      'afiliación',
      'cuota de ingreso',
      'membresía',
      'pague para',
      'pagar para trabajar',
      'consigne',
      'kit de inicio',
      'valor del formulario',
      'derecho a trabajar',
    ],
    palabrasIlegales: ['raspachín', 'raspachines', 'raspar coca', 'hoja de coca', 'cultivo de coca', 'marihuana', 'contrabando', 'sicario', 'armas'],
    /** Decisión 14, RN-66: quien busca esto quiere un negocio, no un oficio. */
    palabrasDeNegocio: ['empanada', 'empanadas', 'vendedor', 'vendedora', 'ambulante', 'tienda', 'venta', 'vendo', 'almuerzo', 'almuerzos'],
    /** Provisional (decisión 19) */
    maximoFotosPerfil: 6,
    maximoFotosPublicacion: 3,
    maximoMensajeInteres: 200,
    /** Provisional (decisión 22): "¿Ya terminó?" a los 30 días de confirmado; sin respuesta en 7 más, se termina solo. */
    preguntarTerminoTrasDias: 30,
    terminarSoloTrasDias: 7,
    /** Provisional (decisión 23): un chat de perfil sin publicación ni acuerdo pasa al historial tras 15 días sin mensajes. */
    chatPerfilInactivoDias: 15,
    /** CU-84 paso 2 */
    etiquetasTrabajador: ['Puntual', 'Limpio', 'Cumplió el precio'],
    /**
     * Provisional (decisión 17), RN-56: barrios y veredas que se eligen como sector de una publicación
     * (más "Otro", que se escribe). Son los mismos del seed; con backend saldrían de cada municipio.
     */
    sectores: {
      barrios: ['El Centro', 'San Luis', 'La Esperanza', 'Los Alpes', 'El Prado', 'Villa del Río', 'La Pradera', 'Santa Ana'],
      veredas: ['Vereda La Palma', 'Vereda El Cerro', 'Vereda San José', 'Vereda Buenavista', 'Vereda El Hatillo'],
    },
  },

  /** V10, La Plaza (P13, sección 11). */
  plaza: {
    /** RN-69 */
    aprobadasParaConfiable: 3,
    /** RN-72 */
    maxActivasMercado: 5,
    maxActivasMercadoNegocio: 10,
    /** RN-73 */
    diasVigenciaMercado: 30,
    diasAvisoVencimiento: 3,
    /** RN-74 */
    maxPromocionesDiaNegocio: 1,
    /**
     * RN-88, supuesto del prototipo: el comprador y los domiciliarios que reciben la oferta ven el punto
     * del vendedor redondeado a 3 decimales (unos 100 m), nunca la dirección.
     */
    decimalesPuntoAproximado: 3,
    /** Supuesto del prototipo: el vendedor bot (sin teléfono abierto) confirma la recogida a los N segundos. */
    segundosBotConfirmaRecogida: 20,
    /**
     * Fase 6, supuestos del prototipo: cada cuánto actúan los bots de La Plaza (reloj simulado). Entre el
     * mínimo y el máximo se elige al azar; la primera vez esperan un intervalo completo.
     */
    bots: {
      minutosComentario: [25, 60] as [number, number],
      minutosMeGusta: [10, 25] as [number, number],
      horasComunicado: [6, 10] as [number, number],
      horasReporte: [3, 6] as [number, number],
      /** El negocio publica la promoción del día desde esta hora. */
      horaPromocion: 7,
      /** El domiciliario bot no manda otro si ya hay estos reportes sin revisar. */
      maxReportesSinRevisar: 2,
      /** Solo comentan y dan Me gusta en lo publicado hace menos de estos días. */
      diasRecientes: 7,
    },
    /** Fase 6: días de la tabla de métricas de PlazaSim. */
    diasMetricas: 7,
    /** RN-75 */
    maxAlertasDiaMunicipio: 2,
    horasFijadaUrgente: 6,
    /** RN-76 */
    maxFijadasPorPestana: 3,
    /** RN-77 */
    denunciasParaOcultar: 3,
    /** Supuesto del prototipo: detalle opcional de una denuncia (CU-103). */
    maxCaracteresDetalleDenuncia: 300,
    /** RN-85: sanciones del moderador (la permanente solo la pone el administrador). */
    diasSancionCorta: 1,
    diasSancionLarga: 7,
    /** RN-79 */
    maxCaracteresPublicacion: 3000,
    /** Supuesto del prototipo: texto mínimo de una publicación. */
    minCaracteresPublicacion: 10,
    maxCaracteresComentario: 1000,
    /** Supuesto del prototipo: título del Mercado. */
    maxCaracteresTitulo: 80,
    minCaracteresTitulo: 3,
    /** Supuesto del prototipo: precio máximo que se acepta en el Mercado (evita errores de digitación). */
    maxPrecioMercado: 500_000_000,
    /** RN-80 */
    maxFotos: 5,
    maxFotosReporte: 3,
    maxSegundosVideo: 60,
    /** RN-86 */
    maxReportesDiaDomiciliario: 5,
    tamanoPagina: 20,
    /** Fotos guardadas en IndexedDB (sección 2 de P13). */
    ladoMayorFotoPx: 1280,
    ladoMiniaturaPx: 400,
    calidadFoto: 0.75,
    /** Supuesto del prototipo: la línea de un reporte de domiciliario (CU-104). */
    minCaracteresReporte: 5,
    maxCaracteresReporte: 140,
    /**
     * PROVISIONAL (P13, sección 19): pesos que se descuentan del rodamiento del domiciliario por cada
     * reporte que se publica (RN-86). Decisión del usuario: el premio va al rodamiento, no al retardo.
     * Mismo valor que la compensación por viaje perdido mientras se define el definitivo.
     */
    premioReportePesos: 500,
    /** Supuesto del prototipo: horas que dura una fijada desde PlazaSim si no se elige otra cosa (CU-108). */
    horasFijadaPorDefecto: 24,
    /** RN-67: categorías válidas de cada sección. `soloNegocios`: solo la usan negocios verificados (RN-74). */
    categorias: {
      noticia: [
        { id: 'emergencias', nombre: 'Emergencias y accidentes' },
        { id: 'vias', nombre: 'Vías y tránsito' },
        { id: 'servicios_publicos', nombre: 'Servicios públicos' },
        { id: 'comunicados', nombre: 'Comunicados oficiales' },
        { id: 'seguridad', nombre: 'Seguridad' },
        { id: 'general', nombre: 'General' },
      ],
      comunidad: [
        { id: 'perdidos', nombre: 'Perdidos y encontrados' },
        { id: 'eventos', nombre: 'Eventos' },
        { id: 'fallecimientos', nombre: 'Avisos de fallecimiento' },
        { id: 'preguntas', nombre: 'Preguntas' },
        { id: 'ayudas', nombre: 'Ayudas' },
        { id: 'promociones', nombre: 'Promociones', soloNegocios: true },
      ],
      mercado: [
        { id: 'ropa', nombre: 'Ropa y accesorios' },
        { id: 'hogar', nombre: 'Hogar' },
        { id: 'artesanias', nombre: 'Artesanías' },
        { id: 'campo', nombre: 'Productos del campo' },
        { id: 'animales', nombre: 'Animales de granja y mascotas' },
        { id: 'tecnologia', nombre: 'Tecnología' },
        { id: 'vehiculos', nombre: 'Vehículos' },
        { id: 'inmuebles', nombre: 'Arriendos e inmuebles' },
        { id: 'otros', nombre: 'Otros' },
      ],
    } as Readonly<Record<'noticia' | 'comunidad' | 'mercado', readonly { id: string; nombre: string; soloNegocios?: boolean }[]>>,
  },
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
  // V9, Trabajos (las demás RN-48 a RN-66 tienen su constante en CONFIG.trabajos o en la lista de oficios)
  'RN-49': 'Lista de oficios con categoría y sinónimos; búsqueda sin tildes ni mayúsculas',
  'RN-50': 'Aseo y cuidado de niños o adultos mayores exigen el nivel verificado (marcado en cada oficio)',
  'RN-51': 'El teléfono del trabajador no aparece; el contacto empieza por el chat de Trabajos',
  'RN-52': 'El chat de Trabajos sigue abierto mientras haya publicación activa o un trabajo sin calificar',
  'RN-53': 'Primero los trabajadores del municipio; después, en "Cercanos", los que van a él',
  'RN-54': '"Disponible hoy" dura hasta la medianoche y sale primero',
  'RN-56': 'La publicación nunca muestra la dirección exacta',
  'RN-58': '"Me interesa" con un mensaje corto abre el chat',
  'RN-60': 'Solo los trabajos confirmados por los dos cuentan y permiten calificar',
  'RN-62': 'DomiApp no interviene en el precio, el pago ni la calidad; Trabajos es gratis',
  'RN-64': 'Registro asistido que se activa con el código del trabajador',
  'RN-65': 'Trabajos en las dos apps: pestaña en la de clientes, ofertas en la de prestadores',
  'RN-66': 'Los vendedores se registran como negocio sin local, no como oficio',
  // V10, La Plaza (las demás RN-67 a RN-88 tienen su constante en CONFIG.plaza)
  'RN-67': 'Toda publicación tiene municipio, sección y una categoría válida para esa sección',
  'RN-68': 'Solo administradores, entidades oficiales y reporteros verificados publican en Noticias',
  'RN-70': 'Si un moderador retira una publicación, el autor vuelve a nivel Nuevo',
  'RN-71': 'Si un usuario Nuevo edita una publicación publicada, vuelve a revisión',
  'RN-78': 'Un solo Me gusta y una sola denuncia por usuario y elemento',
  'RN-81': 'Sin propaganda política; solo comunicados oficiales de entidades verificadas',
  'RN-82': 'En el Mercado están prohibidos armas, medicamentos, pólvora, animales silvestres y licor',
  'RN-83': 'DomiApp no procesa pagos del Mercado; solo pone en contacto a comprador y vendedor',
  'RN-84': 'No hay publicaciones anónimas; los bloqueos aplican al número de teléfono',
  'RN-85': 'Sanciones de 1 o 7 días o permanentes; el sancionado lee pero no publica, comenta ni denuncia',
  'RN-87': 'Nada se borra físicamente: eliminar cambia el estado',
  'RN-88': 'La dirección del vendedor solo se comparte con el domiciliario de un mandado confirmado',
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
