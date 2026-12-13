// Contratos de la API. Las vistas y stores solo conocen estas interfaces; hoy las implementa
// mock/server y mañana una implementación HTTP con las mismas firmas.
import type {
  ArchivoGuardado,
  AccionModeracionPlaza,
  EstadoComentarioPlaza,
  EstadoPublicacionPlaza,
  MedioPlaza,
  MotivoDenunciaPlaza,
  PerfilPlaza,
  TipoSancionPlaza,
  SeccionPlaza,
  VerificacionPlaza,
  AutorPlaza,
  RolPlaza,
  EstadoReportePlaza,
  MetricasPlaza,
  CargaAcarreo,
  VehiculoCarga,
  PreferenciasCompra,
  EntregaRuta,
  EstadoRuta,
  FormaPagoPedido,
  MensajeNegocio,
  Negocio,
  Pedido,
  Producto,
  Resena,
  RutaCompartida,
  ContactoConfianza,
  Direccion,
  DireccionGuardada,
  Calificacion,
  FormaPago,
  Lugar,
  EstadoRecogidaPlaza,
  MensajeChat,
  Municipio,
  Oficio,
  Paquete,
  PerfilTrabajador,
  MensajeTrabajo,
  EstadoAcuerdo,
  CalificacionTrabajador,
  MotivoReporte,
  ReporteTrabajos,
  CuandoPublicacion,
  EstadoPublicacion,
  MotivoCierrePublicacion,
  TipoPublicacion,
  PorteMoto,
  Recorrido,
  Referencia,
  Servicio,
  SubtipoMandado,
  TipoServicio,
  Prestador,
  Punto,
  Rodamiento,
  Rol,
  Sesion,
  TipoDocumento,
  TipoPrestador,
  TipoVehiculo,
  Usuario,
  Vehiculo,
  Viajero,
} from '@/domain/types'

export type ProveedorSocial = 'google' | 'apple'

export interface DatosRegistroCliente {
  nombre: string
  celular: string
  correo?: string
  aceptaPolitica: boolean
  social?: { proveedor: ProveedorSocial; cuenta: string }
}

export interface DocumentoSubido {
  tipo: TipoDocumento
  foto: string
}

export interface DatosRegistroPrestador {
  tipo: TipoPrestador
  nombre: string
  cedula: string
  celular: string
  correo?: string
  foto: string
  vehiculo: Vehiculo
  documentos: DocumentoSubido[]
}

export type ResultadoSocial =
  | { tipo: 'sesion'; sesion: Sesion }
  | { tipo: 'requiere_registro'; nombre: string; cuenta: string; proveedor: ProveedorSocial }

export interface CuentaDemo {
  usuarioId: string
  etiqueta: string
  nombre: string
  rol: Rol
}

export interface EstadoSesion {
  sesion: Sesion | null
  /** true si la sesión de esta pestaña se cerró porque el prestador entró desde otro celular. */
  cerradaPorOtroCelular: boolean
}

export interface AuthApi {
  /** CU-03: envía el código por SMS. Devuelve cuándo se puede pedir otro. */
  enviarCodigo(celular: string): Promise<{ reenviarEn: number }>
  verificarCodigo(celular: string, codigo: string): Promise<void>
  existeCelular(celular: string): Promise<{ existe: boolean; rol?: Rol }>
  /** CU-01 */
  registrarCliente(datos: DatosRegistroCliente): Promise<Sesion>
  /** CU-06 / CU-07 */
  registrarPrestador(datos: DatosRegistroPrestador): Promise<Sesion>
  /** CU-04 con celular: requiere haber verificado el código. */
  iniciarSesion(celular: string): Promise<Sesion>
  /** CU-04 con Google o Apple. */
  iniciarSesionSocial(proveedor: ProveedorSocial, cuenta: string): Promise<ResultadoSocial>
  cuentasSociales(proveedor: ProveedorSocial): Promise<readonly { id: string; nombre: string }[]>
  cuentasDemo(): Promise<CuentaDemo[]>
  entrarComoDemo(usuarioId: string): Promise<Sesion>
  cerrarSesion(): Promise<void>
  estadoSesion(): EstadoSesion
  usuarioActual(): Promise<Usuario | null>
}

export interface PerfilApi {
  /** CU-05 */
  actualizarDatos(cambios: { nombre?: string; correo?: string; foto?: string }): Promise<Usuario>
  guardarDireccion(dir: Omit<DireccionGuardada, 'id'> & { id?: string }): Promise<Usuario>
  eliminarDireccion(id: string): Promise<Usuario>
  guardarContactoConfianza(contacto: ContactoConfianza | null): Promise<Usuario>
  /** CU-02 */
  solicitarVerificacion(fotos: { cedulaFoto: string; selfie: string }): Promise<Usuario>
  /** CU-05 paso 3 / reenvío tras rechazo: la cuenta vuelve a revisión (CU-10). */
  actualizarDocumentos(cambios: {
    cedula?: string
    vehiculo?: Vehiculo
    documentos: DocumentoSubido[]
  }): Promise<Usuario>
}

export interface PrestadorEnMapa {
  id: string
  rol: TipoPrestador
  vehiculo: TipoVehiculo
  punto: Punto
}

export interface GeoApi {
  municipios(): Promise<Municipio[]>
  buscarDirecciones(texto: string, municipioId?: string): Promise<Direccion[]>
  /** Dirección aproximada de un punto marcado en el mapa. */
  describirPunto(p: Punto): Promise<{ texto: string; municipioId: string; fueraDelPueblo: boolean }>
  prestadoresDisponibles(): Promise<PrestadorEnMapa[]>
}

export type EventoTiempoReal =
  | { tipo: 'cambio' }
  | { tipo: 'sms'; celular: string; codigo: string }
  | { tipo: 'sesion:cerrada'; motivo: string }
  /** V10 (CU-109): noticia urgente con cupo de alerta. La pantalla decide si es de su municipio. */
  | { tipo: 'plaza:alerta'; alerta: AlertaPlaza }

export interface TiempoRealApi {
  escuchar(oyente: (e: EventoTiempoReal) => void): () => void
}

export interface RelojApi {
  ahora(): number
}

// ---------- V3: trabajo del prestador (CU-12..16, CU-52) ----------

export interface ResumenTrabajo {
  prestador: Prestador
  /** En turno (domiciliario) o activo (conductor de carga). */
  activo: boolean
  iniciadoEn?: number
  /** Solo domiciliario: cuándo cumple las 3 h mínimas (RN-05). */
  minimoCumplidoEn?: number
  /** RN-42: si está esperando para volver a la fila, hasta cuándo. Sin valor = en la fila. */
  vuelveALaFilaEn?: number
  retardo: {
    saldoMin: number
    maximoMin: number
    /** Cuándo vence el saldo si no tiene más faltas (7 días tras la última). */
    venceEn?: number
  }
  rechazosHoy: number
  /** Rechazos del día que no suman retardo (RN-06: 2). */
  rechazosGratis: number
  serviciosTurno: number
  tieneServicioEnCurso: boolean
  /** CU-52: si debe rodamiento no puede iniciar turno ni activarse. */
  deudaRodamiento: number
}

export interface TrabajoApi {
  resumen(): Promise<ResumenTrabajo>
  /** CU-12 (domiciliario). Errores: rodamiento_pendiente, ya_en_turno. Al entrar aplica la espera de RN-42. */
  iniciarTurno(): Promise<ResumenTrabajo>
  /**
   * CU-13 / CU-14. Errores: servicio_en_curso, fuera_de_turno, turno_incompleto (si no lleva 3 h y
   * aceptaRetardo no es true). Con aceptaRetardo suma 30 min al saldo.
   */
  terminarTurno(opciones?: { aceptaRetardo?: boolean }): Promise<ResumenTrabajo>
  /** CU-15 (conductor de carga). Activarse revisa el rodamiento (rodamiento_pendiente). */
  activar(activo: boolean): Promise<ResumenTrabajo>
}

// ---------- V3: rodamiento (CU-50, CU-51) ----------

export interface ResumenRodamiento {
  /** Rodamientos que bloquean el trabajo: pendiente, rechazado o en_revision con aPagar > 0. */
  porPagar: Rodamiento[]
  /** Suma de aPagar de los pendientes y rechazados (lo que hay que transferir ahora). */
  totalPorPagar: number
  /** true si ya envió comprobante y espera confirmación. */
  enRevision: boolean
  periodoGratis: { activo: boolean; diasRestantes: number; terminaEn: number }
  /** Saldo a favor acumulado que se descontará del próximo rodamiento. */
  aFavor: number
  /** Lo que lleva hoy (se cobrará mañana): servicios y estimado. */
  hoy: { servicios: number; rutasCompartidas: number; cancelacionesCliente: number; premiosReporte: number; estimado: number }
  cuenta: { banco: string; tipo: string; numero: string; titular: string; nit: string }
  /** Historial completo, más reciente primero. */
  historial: Rodamiento[]
  /** Informativo: lo cobrado a clientes (DomiApp no maneja ese dinero). */
  cobrado: { hoy: number; semana: number; serviciosSemana: number }
}

export interface RodamientoApi {
  resumen(): Promise<ResumenRodamiento>
  /** CU-51: envía un comprobante que cubre todos los pendientes y rechazados. Error: nada_que_pagar. */
  pagar(comprobante: string): Promise<ResumenRodamiento>
}

// ---------- V4 / V5: núcleo del servicio (P03, P04) ----------

export type LugarServicio = Lugar

/** CU-17: lo que el cliente pide. */
export interface SolicitudServicio {
  tipo: TipoServicio
  subtipo?: SubtipoMandado
  /**
   * personas: origen = dónde lo recogen, destino = a dónde va.
   * mandado compras: origen = lugar de compra sugerido (o el centro), destino = dónde entregar.
   * mandado pago: origen = dónde recoger el dinero (casa del cliente), destino = donde pagar; se
   *   entrega el recibo de vuelta en el origen (el servidor arma el trayecto de regreso).
   * acarreo: origen = dónde cargar, destino = dónde descargar.
   */
  origen: LugarServicio
  destino: LugarServicio
  formaPago: FormaPago
  descripcion?: string
  notas?: string
  // --- V6 ---
  /** CU-33 */
  paraNino?: boolean
  /** CU-33 / CU-44: quién recibe en el destino. */
  recibe?: { nombre: string }
  /** CU-47: responsable elegido (obligatorio en paraNino y en mandado 'pago'). */
  responsableId?: string
  /** CU-43 */
  /** `lugar`, `foto` y `audio` solo se leen si llega `preferenciasCompra`; entonces `texto` puede ir vacío. */
  listaCompras?: { texto: string; cantidad?: string; lugar?: string; foto?: string; audio?: ArchivoGuardado }[]
  lugares?: string[]
  /** CU-45. Con `abierto` (Diseño 2): `que` puede ir vacío si hay `referencia`, `donde` vacío y `valor` 0 (lo acuerdan en persona). */
  pago?: { que: string; donde: string; valor: number; abierto?: true; referencia?: Referencia }
  /** CU-48. Con `vehiculo` (Diseño 2): sin `cantidad` ni `tamano`, `descripcion` puede ir vacía si hay `referencia`. */
  carga?: CargaAcarreo
  // --- V7 ---
  /** CU-40: pedido de un negocio (origen = negocio, destino = cliente). */
  pedido?: { negocio: string; formaPago: FormaPagoPedido; productos: number; cobrarAlEntregar: number }
  /** CU-40: el domiciliario paga el pedido con su dinero (contraentrega). >100.000 → aviso RN-41. */
  adelanto?: number
  /** CU-40: hora en que sale si es programado. */
  programadoPara?: number
  /** CU-71: ruta compartida con N entregas y comisión de $400 (RN-17). */
  ruta?: { entregas: number; destinoMunicipio: string }
  // --- "Llevarme" con destino opcional (Diseños 2 y 3); se ignoran en los demás tipos ---
  /** Aún no sabe a dónde va: se ignora `destino` y se cobra la tarifa base. */
  destinoPorDefinir?: boolean
  /** Para quién es el viaje. Si llega, el resumen del pedido se publica en el chat al aceptar. */
  viajero?: Viajero
  /** Moto que prefiere; sin elegir, va cualquiera. No cambia el precio. */
  moto?: PorteMoto
  // --- "Recoger un paquete" (Diseños 2 y 3) ---
  /** Si llega, las direcciones pueden no tener punto y el resumen se publica en el chat al aceptar. */
  paquete?: Paquete
  // --- "Mandado de compras" (Diseños 2 y 3) ---
  /** Si llega, los lugares salen de la lista, el destino puede no tener punto y el resumen se publica en el chat al aceptar. */
  preferenciasCompra?: PreferenciasCompra
  // --- V10, La Plaza (CU-102) ---
  /**
   * Mandado para recoger algo del Mercado (solo "Recoger un paquete"): el servidor pone como origen la
   * dirección que confirmó el vendedor, sin importar el `origen` que llegue (RN-88).
   */
  plazaRecogidaId?: string
}

/** CU-18 */
export interface Cotizacion {
  distanciaM: number
  fueraDelPueblo: boolean
  /** null = "por acordar". */
  tarifa: number | null
  /** Por qué queda por acordar (p. ej. "Fuera del pueblo"). */
  motivoPorAcordar?: string
  /** Minutos estimados del trayecto origen → destino. */
  duracionMin: number
  /** Prestadores del tipo correcto disponibles ahora (informativo). */
  prestadoresDisponibles: number
  /** Tarifa base: falta el destino o un punto exacto, así que `distanciaM` y `duracionMin` no aplican. */
  tarifaBase?: boolean
  /** "Llevarme": motos de cada tipo disponibles ahora (informativo). */
  motos?: Record<PorteMoto, number>
  /** Acarreo del Diseño 2: conductores activos con cada vehículo (informativo). */
  vehiculosCarga?: Record<VehiculoCarga, number>
}

/** Lo que el cliente ve del prestador asignado (CU-17 paso 7). Sin celular (RN-22). */
export interface PrestadorPublico {
  id: string
  /** Nombre y primer apellido. */
  nombre: string
  foto?: string
  rol: 'domiciliario' | 'conductor_carga'
  vehiculo: { tipo: string; placa: string; marca: string; color: string; porte?: PorteMoto }
  calificacion: number
  totalServicios: number
  /** Para mostrar la antigüedad ("hace 2 años"). */
  desde: number
  responsable: boolean
}

/** Lo que el prestador ve del cliente. Sin celular (RN-22). */
export interface ClientePublico {
  id: string
  nombre: string
  foto?: string
  verificado: boolean
  calificacion: number
}

/**
 * Un servicio visto por quien tiene la sesión. El servidor ya filtra:
 * - El cliente ve los dos códigos; el prestador nunca los ve (servicio.codigos llega en '').
 * - Al finalizar o cancelar, prestador/cliente quedan sin valor (RN-23) y chatVisible = false (RN-21).
 */
export interface VistaServicio {
  servicio: Servicio
  /** Rol de quien mira. */
  soy: 'cliente' | 'prestador'
  prestador?: PrestadorPublico
  cliente?: ClientePublico
  /** Trayecto actual para animar el marcador con posicionEn() de domain/rules/ruta.ts. */
  recorrido?: Recorrido
  /** Posición fija del prestador cuando no hay recorrido (p. ej. esperando en el origen). */
  posicionPrestador?: Punto
  chatVisible: boolean
  mensajesSinLeer: number
  /** Acciones permitidas ahora mismo para quien mira. */
  puede: {
    cancelar: boolean
    llamar: boolean
    chatear: boolean
    /** Prestador: marcar "Llegué" (al origen o al destino según el estado). */
    marcarLlegada: boolean
    /** Prestador: validar el código de la etapa actual. */
    validarCodigo: boolean
    /** Prestador: registrar precio (tarifa por acordar, CU-19). */
    proponerPrecio: boolean
    /** Cliente: aceptar o rechazar el precio propuesto. */
    responderPrecio: boolean
    /** Prestador: finalizar (entrega validada). */
    finalizar: boolean
    /** Prestador: cancelar sin penalidad porque nadie apareció tras 3 min (RN-31). */
    cancelarPorNoShow: boolean
    /** Calificar al otro (después de finalizar, una sola vez). */
    calificar: boolean
  }
  /** RN-31: tras "Llegué", desde cuándo puede cancelar sin penalidad. */
  esperaNoShowHasta?: number
  /** RN-33: true si ya van 3 desacuerdos y conviene sugerir subir el valor. */
  sugerirSubirValor?: boolean

  // --- V6 ---
  /** Acciones propias de cada servicio (además de `puede`). */
  puedeV6: {
    /** CU-64: botón de emergencia (traslados en curso, para ambos). */
    emergencia: boolean
    /** Cliente: el responsable elegido no aceptó; elegir otro (CU-47 3a). */
    elegirOtroResponsable: boolean
    /** Prestador: marcar renglones de la lista con su precio (CU-43). */
    editarCompras: boolean
    /** Prestador: subir factura (compras) o recibo (pago), que reemplaza el código de recogida (CU-65, RN-35). */
    subirComprobante: boolean
    /** Prestador: marcar que acordaron transferencia para pasar de $100.000 (CU-46). */
    acordarTransferencia: boolean
    /** Prestador: foto de la entrega del niño (CU-34). */
    fotoEntrega: boolean
    /** Prestador: nadie recibió al niño tras 3 min → devolverlo a quien lo envió (CU-34 1a). */
    devolverNino: boolean
    /** Conductor: acarreo del Diseño 2 mientras acuerdan el precio; se retira sin rechazo ni queja. */
    retirarse?: boolean
  }
  /**
   * Etapa del código para el prestador: 'recogida' | 'entrega' | null. En personas no hay código de
   * entrega; en compras la recogida se reemplaza por la factura; en pago, el código de recogida se
   * valida al recoger el dinero y la entrega es la foto del recibo de vuelta.
   */
  etapaCodigo: 'recogida' | 'entrega' | null
  /** CU-43 / RN-15: suma de precios de lo comprado, y el tope del adelanto. */
  compras?: { total: number; tope: number; pasaTope: boolean }

  // --- V7 ---
  /** Servicio de tipo 'pedido': resumen del pedido (sin datos de pago del negocio). */
  pedido?: {
    id: string
    negocio: { id: string; nombre: string; emoji: string }
    items: { nombre: string; cantidad: number }[]
    subtotal: number
    domicilio: number
    formaPago: FormaPagoPedido
    /** Lo que el domiciliario cobra al entregar (contraentrega: pedido + domicilio; pedido_transferencia: domicilio; todo_transferencia: 0). */
    cobrarAlEntregar: number
  }
  /**
   * CU-71: paradas de la ruta compartida. El cliente solo ve la suya (con su código); el prestador
   * ve todas sin códigos.
   */
  entregas?: (Omit<EntregaRuta, 'codigo'> & { codigo?: string; nombreCliente?: string })[]
  /** Índice de la entrega en curso (prestador) o de la del cliente que mira. */
  entregaActual?: number

  // --- V8 ---
  /** CU-31: el administrador reabrió el chat por un reclamo (se ve aunque el servicio haya terminado). */
  chatReabierto?: boolean
  /** CU-61: caso en atención al cliente asociado a este servicio (archivado, reclamo, mandado cancelado). */
  caso?: CasoAtencion
  /** Acciones de moderación para quien mira (V8). */
  puedeV8?: {
    /** CU-57: cliente, servicio finalizado o cancelado con prestador asignado, y aún no lo bloqueó. */
    bloquear: boolean
    /** CU-58: cliente contra el prestador, o prestador contra el cliente (CU-26 2a), una vez por servicio. */
    quejarse: boolean
  }
}

/** CU-47: responsable en turno para que el cliente elija. */
export interface ResponsableDisponible extends PrestadorPublico {
  distanciaM: number
}

/** Perfil que ve el cliente antes de elegir responsable (Diseño 2 de pago). Sin placa ni datos de los clientes. */
export interface PerfilResponsable {
  id: string
  nombre: string
  foto?: string
  calificacion: number
  totalCalificaciones: number
  totalServicios: number
  desde: number
  vehiculo: { tipo: string; marca: string; color: string; porte?: PorteMoto }
  /** Promedio de cada aspecto, de 1 a 5. */
  aspectos: { atencion: number; recorrido: number; presentacion: number }
  /** Los más recientes primero, sin el nombre de quien comentó. */
  comentarios: { estrellas: number; texto: string; en: number }[]
}

/** CU-21: oferta que le llega al prestador. */
export interface OfertaServicio {
  servicioId: string
  /** "Llevarme": moto que prefiere el cliente. */
  moto?: PorteMoto
  tipo: TipoServicio
  subtipo?: SubtipoMandado
  origen: LugarServicio
  destino: LugarServicio
  descripcion?: string
  /** Distancia del prestador al origen. */
  distanciaRecogerM: number
  distanciaM: number
  tarifa: number | null
  fueraDelPueblo: boolean
  clienteVerificado: boolean
  formaPago: FormaPago
  /** Fin de los 30 s (RN-28). */
  venceEn: number
  /** Si rechazar sumaría retardo (tercer rechazo o más, y no es fuera del pueblo). */
  rechazoSumaRetardo: boolean
  // --- V6 ---
  paraNino?: boolean
  /** CU-47: el cliente lo eligió a él. */
  elegido?: boolean
  /** Compras: número de renglones; pago: valor a pagar; acarreo: la carga. */
  listaCompras?: number
  /** Sin la referencia del pago: la ve quien acepta. */
  pago?: { que: string; donde: string; valor: number; abierto?: true }
  /** Sin la referencia ni el audio de las notas: los ve quien acepta. */
  carga?: Omit<CargaAcarreo, 'referencia' | 'audioNotas'>
  // --- V7 ---
  /** CU-40: pedido de un negocio (origen = negocio, destino = cliente). */
  pedido?: { negocio: string; formaPago: FormaPagoPedido; productos: number; cobrarAlEntregar: number }
  /** CU-40: el domiciliario paga el pedido con su dinero (contraentrega). >100.000 → aviso RN-41. */
  adelanto?: number
  /** CU-40: hora en que sale si es programado. */
  programadoPara?: number
  /** CU-71: ruta compartida con N entregas y comisión de $400 (RN-17). */
  ruta?: { entregas: number; destinoMunicipio: string }
  // --- "Llevarme" con destino opcional. Las fotos, videos y audios no van en la oferta. ---
  destinoPorDefinir?: boolean
  tarifaBase?: boolean
  /** "Recoger un paquete" (Diseños 2 y 3): a quién le cobra. */
  paga?: Paquete['paga']
  /** "Mandado de compras" (Diseños 2 y 3): dónde comprar y si el cliente cree que pasa del tope. */
  compras?: { lugares: string[]; pasaTope: boolean }
}

export interface ResultadoCancelacion {
  /** RN-32: mensaje para el cliente si ya había prestador asignado. */
  mensaje?: string
}

export interface ServiciosApi {
  /** CU-18 */
  cotizar(s: SolicitudServicio): Promise<Cotizacion>
  /** CU-17: crea el servicio en 'buscando' con sus dos códigos. Errores: no_permitido, servicio_en_curso. */
  solicitar(s: SolicitudServicio): Promise<VistaServicio>
  /** Servicio sin terminar de quien tiene la sesión (cliente o prestador), o null. */
  activo(): Promise<VistaServicio | null>
  obtener(id: string): Promise<VistaServicio>
  /** Actividad del cliente o servicios del prestador, más recientes primero. */
  historial(): Promise<VistaServicio[]>

  // --- Cliente ---
  /** CU-66: responde si quiere otra ronda de búsqueda. */
  otraRonda(id: string, seguir: boolean): Promise<VistaServicio>
  /** CU-27 */
  cancelar(id: string): Promise<ResultadoCancelacion>
  /** CU-19: acepta o rechaza el precio propuesto. Rechazar busca otro prestador sin castigo (RN-33). */
  responderPrecio(id: string, acepta: boolean): Promise<VistaServicio>
  /** CU-53 */
  calificarPrestador(id: string, c: Omit<Calificacion, 'en'>): Promise<void>

  // --- Prestador ---
  /** CU-21: oferta vigente para este prestador, o null. */
  ofertaActual(): Promise<OfertaServicio | null>
  /** CU-21. Error: no_encontrado si la oferta ya venció. */
  aceptar(id: string): Promise<VistaServicio>
  /** CU-22 */
  rechazar(id: string): Promise<void>
  /** CU-19 */
  proponerPrecio(id: string, valor: number): Promise<VistaServicio>
  /** Llegó al origen o al destino: avisa al cliente con sonido (CU-23) y arranca la espera de RN-31. */
  marcarLlegada(id: string): Promise<VistaServicio>
  /** CU-24. Error: codigo_invalido. Valida recogida o entrega según el estado. */
  validarCodigo(id: string, codigo: string): Promise<VistaServicio>
  /** CU-25: el servicio pasa a 'archivado'. */
  reportarFaltaCodigo(id: string): Promise<VistaServicio>
  /** CU-26: registra la comisión y devuelve al prestador a la fila (RN-42). */
  finalizar(id: string): Promise<VistaServicio>
  /**
   * CU-67. 'nadie_aparecio' (tras la espera de RN-31) cancela sin castigo; 'otro' suma rechazo y
   * queja automática y el servicio vuelve a buscar prestador.
   */
  cancelarComoPrestador(id: string, motivo: 'nadie_aparecio' | 'otro'): Promise<void>
  /** CU-54 */
  calificarCliente(id: string, c: Omit<Calificacion, 'en' | 'aspectos'>): Promise<void>

  // --- Ambos ---
  /** CU-29: llamada simulada a través de DomiApp, sin mostrar números. */
  llamar(id: string): Promise<{ conectada: boolean }>

  // --- V6 ---
  /**
   * CU-47: responsables en turno (cuenta activa, responsable, en turno, sin servicio, sin deuda),
   * mejor calificados primero (máximo 5). Lista vacía = no deja continuar (1a).
   */
  responsablesDisponibles(origen: Punto): Promise<ResponsableDisponible[]>
  /** Perfil de un responsable en turno, para decidir a quién elegir. Error no_encontrado si ya no está. */
  perfilResponsable(prestadorId: string): Promise<PerfilResponsable>
  /** CU-47 3a: el cliente elige otro responsable para su servicio. */
  elegirResponsable(id: string, prestadorId: string): Promise<VistaServicio>
  /** CU-64 / RN-37: alerta al administrador y al contacto de confianza con la ubicación. */
  emergencia(id: string): Promise<{ contactoAvisado: boolean }>
  /** CU-43: el prestador actualiza renglones (comprado, precio, noHabia). */
  actualizarCompras(id: string, items: { id: string; comprado?: boolean; precio?: number; noHabia?: boolean }[]): Promise<VistaServicio>
  /** CU-65: factura o recibo. Error no_permitido si las compras pasan el tope sin transferencia acordada. */
  subirComprobante(id: string, foto: string, total: number): Promise<VistaServicio>
  /** CU-46 */
  acordarTransferencia(id: string): Promise<VistaServicio>
  /** CU-34 */
  subirFotoEntrega(id: string, foto: string): Promise<VistaServicio>
  /** CU-34 1a: tras la espera de 3 min sin nadie que reciba, vuelve al origen con el niño. */
  devolverNino(id: string): Promise<VistaServicio>
  /** Acarreo del Diseño 2: después de hablar con el cliente, el conductor no lo toma. Sin castigo; se busca otro. */
  retirarse(id: string): Promise<void>

  // --- V7 ---
  /** Prestador: servicios programados que ya aceptó y aún no salen (CU-40, CU-71), por hora. */
  programados(): Promise<VistaServicio[]>
}

// ---------- V7: negocios, pedidos y rutas compartidas (P06) ----------

/** CU-71: alcance del listado de negocios. */
export type AlcanceNegocios = 'mi_municipio' | 'otro_municipio' | 'cercanos'

export interface FiltroNegocios {
  alcance: AlcanceNegocios
  /** Con 'otro_municipio': cuál. */
  municipioId?: string
  /** CU-35: varias categorías a la vez (vacío = todas). */
  categorias?: string[]
  texto?: string
}

/** Ruta compartida vista por el cliente (CU-69). */
export interface RutaVista {
  ruta: RutaCompartida
  negocio: { id: string; nombre: string; emoji: string }
  origen: string
  destino: string
  cuposLibres: number
  /** Pedidos que faltan para el mínimo (0 si ya lo completó). */
  faltanParaMinimo: number
  /** Pedido del cliente en esta ruta, si tiene. */
  miPedidoId?: string
}

export interface ResumenNegocio {
  negocio: Negocio
  municipio: string
  abierto: boolean
  favorito: boolean
  /** Insignia "Ruta desde Vélez hoy 6 p. m." (negocios de otro municipio con ruta abierta). */
  rutaAbierta?: { id: string; saleEn: number; estado: EstadoRuta }
  /** Distancia desde el municipio del cliente (para 'cercanos'). */
  distanciaKm?: number
}

export interface DetalleNegocio extends ResumenNegocio {
  /** Catálogo; agrupar por `seccion` en la vista. */
  productos: Producto[]
  resenas: Resena[]
  rutas: RutaVista[]
  /** RN-38: solo se le puede pedir si es de su municipio o tiene ruta abierta hacia él. */
  puedePedir: boolean
  motivoNoPedir?: string
}

export interface NegociosApi {
  /** Todas las categorías de los negocios aprobados. */
  categorias(): Promise<string[]>
  /**
   * CU-35 / CU-71. 'mi_municipio': los del municipio del cliente. 'otro_municipio' y 'cercanos':
   * solo los que tienen ruta abierta hacia el municipio del cliente (RN-38, RN-43).
   */
  listar(f: FiltroNegocios): Promise<ResumenNegocio[]>
  obtener(id: string): Promise<DetalleNegocio>
  /** CU-56 */
  marcarFavorito(id: string, favorito: boolean): Promise<void>
  favoritos(): Promise<ResumenNegocio[]>
  /** CU-55: una reseña por pedido entregado. */
  resenar(pedidoId: string, estrellas: number, texto?: string): Promise<void>
  /** CU-69: rutas abiertas hacia el municipio del cliente. */
  rutas(): Promise<RutaVista[]>
}

export interface VistaPedido {
  pedido: Pedido
  negocio: { id: string; nombre: string; emoji: string; color: string; direccion: string }
  /** CU-38: datos para transferir (solo si la forma de pago lo pide). */
  cuentaNegocio?: { banco: string; numero: string; titular: string }
  /** Valor a transferir al negocio según la forma de pago (0 si es contraentrega). */
  aTransferir: number
  /** Lo que se le paga al domiciliario al recibir. */
  aPagarAlDomiciliario: number
  ruta?: RutaVista
  puede: {
    /** Tras la confirmación del negocio: elegir dirección y forma de pago. */
    definirEntrega: boolean
    subirComprobante: boolean
    cancelar: boolean
    /** CU-70 2a: aceptar o rechazar el precio mayor de la ruta sin mínimo. */
    responderPropuestaRuta: boolean
    /** CU-55 */
    resenar: boolean
  }
}

export interface PedidosApi {
  /**
   * CU-36: envía el carrito (o texto libre) al negocio por el chat; queda 'enviado'. Con rutaId, el
   * pedido toma un cupo de la ruta (CU-69). Errores: no_permitido (cerrado, sin ruta, sin cupos).
   */
  enviar(p: {
    negocioId: string
    items: { productoId: string; cantidad: number; nota?: string }[]
    textoLibre?: string
    notas?: string
    rutaId?: string
  }): Promise<VistaPedido>
  obtener(id: string): Promise<VistaPedido>
  /** Pedidos del cliente, más recientes primero. */
  mios(): Promise<VistaPedido[]>
  /** CU-37 paso 3 / RN-16: dirección y forma de pago tras la confirmación. */
  definirEntrega(id: string, destino: { texto: string; punto: Punto }, formaPago: FormaPagoPedido): Promise<VistaPedido>
  /** CU-38 */
  subirComprobante(id: string, foto: string): Promise<VistaPedido>
  /** Solo antes de que haya domiciliario. */
  cancelar(id: string): Promise<VistaPedido>
  /** CU-70 2a */
  responderPropuestaRuta(id: string, acepta: boolean): Promise<VistaPedido>
}

export interface ResumenChatNegocio {
  negocio: { id: string; nombre: string; emoji: string; color: string }
  ultimo?: MensajeNegocio
  sinLeer: number
}

export interface ChatNegocioApi {
  /** Chats del cliente con negocios, el más reciente primero (pestaña Actividad). */
  chats(): Promise<ResumenChatNegocio[]>
  /** CU-30: crea el chat si no existe y marca como leído. */
  mensajes(negocioId: string): Promise<MensajeNegocio[]>
  enviar(negocioId: string, m: { texto?: string; foto?: string; punto?: Punto }): Promise<MensajeNegocio>
}

// ---------- V8: moderación, casos y notificaciones ----------

export type CategoriaQueja = 'cobro' | 'trato' | 'demora' | 'producto' | 'seguridad' | 'no_pago' | 'otro'

/** CU-58 / CU-59. */
export interface QuejaVista {
  id: string
  servicioId?: string
  pedidoId?: string
  categoria: CategoriaQueja
  descripcion: string
  foto?: string
  /** Contra quién. El nombre del prestador no se muestra al cliente tras el servicio (RN-23): "Tu domiciliario del 5 dic". */
  contra: { tipo: 'prestador' | 'cliente' | 'negocio'; etiqueta: string }
  autor: 'cliente' | 'prestador' | 'sistema'
  /** Queja automática por aceptar y no hacer el servicio (RN-30). */
  automatica?: boolean
  estado: 'recibida' | 'en_revision' | 'resuelta'
  respuesta?: string
  en: number
}

/** CU-61: caso en atención al cliente (servicio archivado, reclamo, mandado cancelado con compras). */
export interface CasoAtencion {
  id: string
  servicioId: string
  titulo: string
  motivo: string
  estado: 'abierto' | 'resuelto'
  resolucion?: string
  abiertoEn: number
  resueltoEn?: number
}

export interface BloqueoVista {
  prestadorId: string
  /** Sin datos del prestador (RN-23): "Domiciliario de tu servicio del 5 dic · Moto". */
  etiqueta: string
  motivo?: string
  desde: number
}

export type TipoNotificacion = 'servicio' | 'pedido' | 'cuenta' | 'rodamiento' | 'moderacion' | 'negocio' | 'trabajos' | 'plaza'

export interface Notificacion {
  id: string
  tipo: TipoNotificacion
  titulo: string
  texto: string
  en: number
  leida: boolean
  /** A dónde lleva al tocarla (nombre de ruta del router). */
  ir?: { name: string; params?: Record<string, string> }
}

export interface PreferenciasNotificacion {
  sonido: boolean
  vibracion: boolean
}

export interface ModeracionApi {
  /** CU-57: bloquea al prestador de ese servicio; el motor de asignación no se lo vuelve a ofrecer (RN-24). */
  bloquearPrestador(servicioId: string, motivo?: string): Promise<void>
  desbloquear(prestadorId: string): Promise<void>
  bloqueados(): Promise<BloqueoVista[]>
  /** CU-58 (cliente) y queja del prestador contra el cliente (CU-26 2a). Error no_permitido si ya se quejó de ese servicio. */
  presentarQueja(q: { servicioId?: string; pedidoId?: string; categoria: CategoriaQueja; descripcion: string; foto?: string }): Promise<QuejaVista>
  /** Las que presentó quien tiene la sesión. */
  misQuejas(): Promise<QuejaVista[]>
  /** CU-59 (prestador): quejas recibidas este mes; con `delMes >= maximo` la app muestra el aviso de evaluación (RN-25). */
  quejasRecibidas(): Promise<{ delMes: number; maximo: number; lista: QuejaVista[] }>
  /** CU-61 */
  casos(): Promise<CasoAtencion[]>
}

export interface NotificacionesApi {
  /** Más recientes primero (máximo 50). */
  listar(): Promise<Notificacion[]>
  sinLeer(): Promise<number>
  /** Sin ids: marca todas. */
  marcarLeidas(ids?: string[]): Promise<void>
  preferencias(): Promise<PreferenciasNotificacion>
  guardarPreferencias(p: PreferenciasNotificacion): Promise<void>
}

export interface ChatApi {
  /** CU-28. Error: no_permitido si el chat ya está oculto (RN-21). Marca como leídos. */
  mensajes(servicioId: string): Promise<MensajeChat[]>
  enviar(servicioId: string, m: { texto?: string; foto?: string; punto?: Punto }): Promise<MensajeChat>
}

// ---------- V9: Trabajos (P12, CU-72 a CU-88) ----------
// Ojo con el nombre: `trabajo` (V3) es el turno del prestador; `trabajos` es el directorio de
// oficios y la bolsa de empleo del pueblo. No usa el núcleo del servicio (RN-62).

export interface CategoriaOficios {
  categoria: string
  oficios: Oficio[]
}

/** Un oficio que se elige al registrar o editar: de la lista, un "Otro" ya escrito o uno nuevo. */
export interface OficioElegido {
  oficioId?: string
  /** "Otro" que ya estaba en el perfil (se conserva al editar). */
  propuestoId?: string
  /** "Otro" nuevo, escrito por el trabajador (CU-72 3a). */
  propuesto?: string
  anios: number
}

/** CU-72 */
export interface DatosRegistroOficios {
  /** RN-48 (decisión 1): marcó "Soy mayor de 18 años". */
  mayorDeEdad: boolean
  oficios: OficioElegido[]
  municipioBaseId: string
  /** Otros municipios a los que va. */
  municipios: string[]
}

/** CU-73: lo que el trabajador puede cambiar. Estrellas, reseñas, acuerdos e insignias no (los calcula el sistema). */
export interface CambiosPerfilTrabajador {
  descripcion?: string
  oficios?: OficioElegido[]
  municipioBaseId?: string
  municipios?: string[]
  herramientasPropias?: boolean
  /** null = quitar la tarifa de referencia. */
  tarifaDesde?: number | null
  fotos?: string[]
}

/** RN-64: datos de la persona a la que se le crea el perfil. */
export interface DatosRegistroAsistido extends DatosRegistroOficios {
  nombre: string
  celular: string
}

/**
 * Estado de cada oficio en el perfil propio:
 * visible · falta_verificar (RN-50, CU-72 3b) · verificacion_en_revision · otro_pendiente (CU-72 3a) ·
 * otro_rechazado · inactivo (el administrador lo desactivó).
 */
export type EstadoOficioPerfil = 'visible' | 'falta_verificar' | 'verificacion_en_revision' | 'otro_pendiente' | 'otro_rechazado' | 'inactivo'

export interface OficioEnPerfil {
  oficioId?: string
  propuestoId?: string
  nombre: string
  anios: number
  exigeVerificado: boolean
  estado: EstadoOficioPerfil
}

export type InsigniaTrabajador = 'verificado' | 'nuevo' | 'disponible_hoy'

/** CU-84: reseña pública, con la respuesta del trabajador si la hay. */
export interface ResenaTrabajo {
  /** "Rosalba P." */
  autor: string
  estrellas: number
  etiquetas: string[]
  texto?: string
  respuesta?: string
  en: number
}

/** CU-76: perfil del trabajador como lo ven los demás. Nunca trae el celular (RN-51). */
export interface VistaTrabajador {
  usuarioId: string
  nombre: string
  foto?: string
  /** Solo los oficios visibles. */
  oficios: { oficioId: string; nombre: string; anios: number }[]
  municipioBase: { id: string; nombre: string }
  /** Los otros municipios a los que va. */
  municipios: { id: string; nombre: string }[]
  descripcion?: string
  herramientasPropias?: boolean
  tarifaDesde?: number
  fotos: string[]
  estrellas: number
  totalResenas: number
  /** RN-60 */
  trabajosConfirmados: number
  insignias: InsigniaTrabajador[]
  /** Las más recientes primero. */
  resenas: ResenaTrabajo[]
  /** Mediana de minutos hasta su primer mensaje (RN-55). */
  respuestaMin?: number
}

/** CU-73: el perfil propio, con lo que falta para aparecer en búsquedas. */
export interface MiPerfilTrabajador {
  perfil: PerfilTrabajador
  oficios: OficioEnPerfil[]
  /** RN-50: el cliente se verifica con CU-02; el prestador con una selfie (decisión 3). */
  verificacion: { tipo: 'cliente' | 'selfie'; estado: 'ninguna' | 'pendiente' | 'aprobada' | 'rechazada'; motivoRechazo?: string }
  /** Al menos un oficio aparece en búsquedas. */
  visible: boolean
  /** Por qué no aparece, si no aparece. */
  motivoNoVisible?: string
  disponibleHoy: boolean
  /** "Así te ven" (CU-73 paso 4). */
  publico: VistaTrabajador
}

/** RN-64: perfil que otra persona creó para quien tiene la sesión y espera su aprobación. */
export interface AsistidoPendiente {
  porNombre: string
  oficios: string[]
  municipioBase: string
  /** La cuenta se creó con el registro asistido: falta aceptar la política de datos. */
  requierePolitica: boolean
}

// --- Entrega 3: buscar y contactar (CU-75, CU-76, CU-77, CU-85) ---

export interface FiltrosTrabajadores {
  /** RN-53: incluir la sección "Cercanos" (por defecto sí). */
  cercanos?: boolean
  /** RN-54 */
  disponiblesHoy?: boolean
  /** RN-50 */
  verificados?: boolean
  /** CU-75 2b (decisión 10): también los que viven en un municipio vecino aunque no marcaron el del usuario. */
  ampliado?: boolean
}

/** CU-75: lo que escribió el usuario, o el oficio que tocó en la lista. */
export interface BusquedaTrabajadores extends FiltrosTrabajadores {
  texto?: string
  oficioId?: string
}

export interface ResultadoBusquedaTrabajadores {
  /** El oficio reconocido por sus sinónimos (RN-49); null si no corresponde a ninguno. */
  oficio: { id: string; nombre: string } | null
  /** CU-75 2a: los oficios más parecidos a lo que escribió. */
  parecidos: { id: string; nombre: string }[]
  /** RN-66 (decisión 14): busca un vendedor o un negocio. */
  esNegocio: boolean
  municipio: { id: string; nombre: string }
  /** RN-53: los de su municipio, ya ordenados (RN-54, RN-55). */
  propios: VistaTrabajador[]
  /** Los de otros municipios que van al suyo. */
  cercanos: VistaTrabajador[]
  /** Cuántos quedaron fuera por los filtros. */
  ocultosPorFiltros: number
  /** CU-75 2b: cuántos viven en un municipio vecino sin haber marcado el suyo (salen con `ampliado`). */
  enVecinos: number
  /** CU-85: la alerta activa del usuario para este oficio, si la tiene. */
  alerta?: AlertaTrabajoVista
}

/** CU-76: el perfil público, con lo que depende de quién lo mira. */
export interface PerfilTrabajadorVista extends VistaTrabajador {
  esYo: boolean
  /** Chat abierto que ya tiene con este trabajador. */
  chatId?: string
}

export interface ResumenChatTrabajo {
  id: string
  otro: { id: string; nombre: string; foto?: string }
  /** Quien tiene la sesión es el trabajador del chat. */
  soyTrabajador: boolean
  /** Oficios visibles del trabajador, para el encabezado. */
  oficios: string[]
  ultimo?: { texto: string; en: number; mio: boolean }
  noLeidos: number
  /** RN-52: cerrado = queda en el historial, de solo lectura. */
  abierto: boolean
  /** Entrega 4: el chat empezó con "Me interesa" en una publicación (CU-80). */
  publicacion?: { id: string; oficio: string; tipo: TipoPublicacion }
  /**
   * V10, La Plaza (CU-101): conversación sobre una publicación del Mercado. En ella no hay oficios ni
   * "Contraté a"; `soyTrabajador` es true para el vendedor.
   */
  plaza?: { publicacionId: string; titulo: string; foto?: string; soyVendedor: boolean }
}

export interface VistaChatTrabajo extends ResumenChatTrabajo {
  mensajes: MensajeTrabajo[]
  /** Por qué ya no se puede escribir. */
  motivoCerrado?: string
  /** RN-51 (decisión 24): ya compartió su número en este chat. */
  compartiNumero: boolean
  // --- Entrega 5 (CU-82, CU-84) ---
  /** Los acuerdos del chat ("Contraté a"), del más viejo al más nuevo. */
  acuerdos: VistaAcuerdo[]
  /** Solo el contratante: puede tocar "Contraté a" ahora. */
  puedeContratar?: boolean
  /** Solo el contratante: por qué no puede contratar (sin valor = puede, o no aplica). */
  noPuedeContratar?: string
  /** Decisión 25: solo cuando quien mira es el trabajador. */
  calificacionContratante?: ResumenContratante
  /** V10, La Plaza (CU-102): la última solicitud de "Pedir que me lo traigan" de esta conversación. */
  recogida?: RecogidaPlazaVista
}

/** CU-77 paso 3: texto, foto o nota de voz. */
export interface NuevoMensajeTrabajo {
  texto?: string
  foto?: string
  audio?: ArchivoGuardado
}

/** CU-85 */
export interface AlertaTrabajoVista {
  id: string
  oficioId: string
  oficio: string
  municipio: string
  venceEn: number
}

// --- Entrega 4: publicar y postularse (CU-78 a CU-81, CU-83) ---

/** CU-78 pasos 2 a 4. */
export interface DatosPublicacion {
  tipo: TipoPublicacion
  /** Confirmado por el usuario (el sistema lo sugiere del texto). */
  oficioId: string
  descripcion: string
  /** Barrio o vereda, nunca la dirección exacta (RN-56). */
  sector: string
  cuando: CuandoPublicacion
  fotos: string[]
  presupuesto?: number | 'a_convenir'
  /** Solo en empleos. */
  empleo?: { cupos: number; horario: string; pago: string }
}

/** Una publicación en una lista (Ofertas, Mis publicaciones, Ofertas para mí). */
export interface ResumenPublicacion {
  id: string
  tipo: TipoPublicacion
  oficio: { id: string; nombre: string }
  descripcion: string
  municipio: { id: string; nombre: string }
  sector: string
  cuando: CuandoPublicacion
  presupuesto?: number | 'a_convenir'
  empleo?: { cupos: number; horario: string; pago: string }
  /** Primera foto, para la tarjeta. */
  foto?: string
  autor: { nombre: string; esNegocio: boolean; foto?: string }
  estado: EstadoPublicacion
  creadaEn: number
  venceEn: number
  interesados: number
  /** Es de quien tiene la sesión. */
  propia: boolean
  /** Quien tiene la sesión ya dijo "Me interesa". */
  meInteresa: boolean
  /** Decisión 12: es de uno de sus oficios y de un municipio al que va. */
  paraMi: boolean
  /** Decisión 25: cómo califican los trabajadores a quien publicó. Solo si quien mira es trabajador. */
  calificacionAutor?: ResumenContratante
  /** Entrega 6 (RN-63): solo quien publicó. Está oculta por reportes hasta que el administrador la revise. */
  enRevision?: boolean
}

/** CU-81: un interesado, como lo ve quien publicó (RN-58). */
export interface InteresadoVista {
  trabajador: VistaTrabajador
  mensaje: string
  en: number
  chatId: string
  /** Entrega 5: estado del último "Contraté a" con este interesado, si lo hay. */
  acuerdo?: EstadoAcuerdo
}

/** La publicación según quién la mira. */
export interface VistaPublicacion extends ResumenPublicacion {
  fotos: string[]
  motivoCierre?: MotivoCierrePublicacion
  renovaciones: number
  // --- Solo quien publicó ---
  /** CU-81 */
  listaInteresados?: InteresadoVista[]
  /** CU-79: a cuántos trabajadores se les notificó. */
  notificados?: number
  /** CU-79 1a: no hay trabajadores del oficio que vayan al municipio. */
  sinTrabajadores?: boolean
  /** CU-79 1a: todavía se puede ampliar a municipios cercanos. */
  puedeAmpliar?: boolean
  /** CU-83 1a: ya se puede renovar (desde el aviso, un día antes de vencer). */
  puedeRenovar?: boolean
  // --- Solo el trabajador ---
  /** CU-80 2a y decisión 6: por qué no puede decir "Me interesa" (sin valor = puede). Ausente si no tiene perfil. */
  noPuedePostularse?: string
  puedePostularse?: boolean
  /** El chat que abrió al decir "Me interesa". */
  miChatId?: string
  // --- Entrega 5 ---
  /** Solo quien publicó un empleo: cuántos cupos ya se llenaron. */
  contratados?: number
}

// --- Entrega 5: acuerdo y calificación (CU-82, CU-84) ---

/** Decisión 25: calificación como contratante, en porcentajes. Solo la ven los trabajadores. */
export interface ResumenContratante {
  total: number
  pagoPct: number
  tratoPct: number
}

/** CU-84 pasos 2 y 3: lo que el usuario le pone al trabajador. */
export interface DatosCalificarTrabajador {
  estrellas: number
  etiquetas: string[]
  resena?: string
}

/** CU-84 paso 4 y RN-61: lo que el trabajador le pone a quien lo contrató. */
export interface DatosCalificarContratante {
  pagoLoAcordado: boolean
  respetoElTrato: boolean
}

/** CU-82: un "Contraté a", como lo ve cada una de las dos partes. */
export interface VistaAcuerdo {
  id: string
  estado: EstadoAcuerdo
  chatId: string
  soyTrabajador: boolean
  /** La otra parte. */
  otro: { id: string; nombre: string; foto?: string; esNegocio: boolean }
  /** Nombre del trabajador, para los textos del contratante. */
  trabajador: string
  publicacion?: { id: string; oficio: string; tipo: TipoPublicacion }
  /** Oficio del trabajo (de la publicación o, si empezó en un perfil, sus oficios). */
  oficio: string
  propuestoEn: number
  confirmadoEn?: number
  terminadoEn?: number
  /** Decisión 22: el sistema ya preguntó "¿Ya terminó?"; si nadie responde, se termina en esta fecha. */
  terminaSoloEn?: number
  /** RN-61: hasta cuándo se puede calificar. */
  calificarHasta?: number
  /** Puede calificar ahora (terminado, en plazo y todavía no lo hizo). */
  puedoCalificar: boolean
  /** Ya calificó a la otra parte. */
  yaCalifique: boolean
  /** La otra parte ya lo calificó (sin decir cómo, salvo `resenaRecibida`). */
  meCalificaron: boolean
  /** Solo el trabajador: la reseña que recibió, con su respuesta si ya respondió (CU-84 4a). */
  resenaRecibida?: CalificacionTrabajador
  /** Solo el trabajador: todavía puede responder la reseña. */
  puedoResponder: boolean
}

/** CU-79 y RN-57: lo que ve el trabajador en "Ofertas para mí". */
export interface OfertasParaMi {
  publicaciones: ResumenPublicacion[]
  silenciado: boolean
  recibidasHoy: number
  maximoDia: number
}

export interface TrabajosApi {
  /** CU-72 paso 2 y CU-75: oficios activos agrupados por categoría, con sus sinónimos (RN-49). */
  oficios(): Promise<CategoriaOficios[]>

  // --- Entrega 2: perfil de trabajador (CU-72, CU-73, CU-74) ---
  /** null si quien tiene la sesión no tiene perfil de trabajador. */
  miPerfil(): Promise<MiPerfilTrabajador | null>
  /** CU-72. Errores: datos_invalidos (sin la casilla de mayor de 18, más de 3 oficios…), no_permitido (ya tiene perfil). */
  registrarOficios(d: DatosRegistroOficios): Promise<MiPerfilTrabajador>
  /** CU-73 */
  actualizarPerfil(c: CambiosPerfilTrabajador): Promise<MiPerfilTrabajador>
  /** CU-74: hasta la medianoche, o hasta apagarlo (RN-54). */
  disponibleHoy(activo: boolean): Promise<MiPerfilTrabajador>
  /** RN-50 (decisión 3): selfie del prestador para los oficios que exigen el nivel verificado. */
  enviarSelfieTrabajos(selfie: string): Promise<MiPerfilTrabajador>
  /** RN-64: crea el perfil de otra persona; le llega un código por SMS. Devuelve el celular al que se envió. */
  registrarAsistido(d: DatosRegistroAsistido): Promise<{ celular: string }>
  /** RN-64: el perfil que otra persona creó para quien tiene la sesión, si espera aprobación. */
  asistidoPendiente(): Promise<AsistidoPendiente | null>
  /** RN-64: lo aprueba con el código. Errores: codigo_invalido, politica_no_aceptada. */
  confirmarAsistido(codigo: string, aceptaPolitica: boolean): Promise<MiPerfilTrabajador>
  /** RN-64: no lo quiere; el perfil se borra. */
  rechazarAsistido(): Promise<void>

  // --- Entrega 3: buscar y contactar (CU-75, CU-76, CU-77, CU-85) ---
  /** CU-75: trabajadores visibles del oficio para el municipio de quien busca (nunca él mismo). */
  buscar(b: BusquedaTrabajadores): Promise<ResultadoBusquedaTrabajadores>
  /** CU-76. Error: no_encontrado (no existe, no tiene oficios visibles o está oculto). */
  perfilTrabajador(usuarioId: string): Promise<PerfilTrabajadorVista>
  /** CU-77: abre (o reutiliza) el chat con el trabajador. Errores: no_permitido (a sí mismo, desde la app de prestadores), no_encontrado. */
  abrirChat(trabajadorId: string): Promise<{ chatId: string }>
  /** CU-77: los chats de Trabajos de quien tiene la sesión, como contratante o como trabajador. */
  chats(): Promise<ResumenChatTrabajo[]>
  /** CU-77: el chat con sus mensajes; los marca como leídos. Errores: no_encontrado, no_permitido (no es suyo). */
  chat(chatId: string): Promise<VistaChatTrabajo>
  /** CU-77. Errores: no_permitido (chat cerrado, RN-52), datos_invalidos (vacío, muy largo). */
  enviar(chatId: string, m: NuevoMensajeTrabajo): Promise<MensajeTrabajo>
  /** RN-51 (decisión 24): manda una tarjeta con su número. */
  compartirNumero(chatId: string): Promise<MensajeTrabajo>
  /** CU-85: avisa cuando alguien registre el oficio en su municipio o uno cercano. Error: no_permitido (ya hay trabajadores). */
  crearAlerta(oficioId: string): Promise<AlertaTrabajoVista>
  alertas(): Promise<AlertaTrabajoVista[]>
  cancelarAlerta(id: string): Promise<void>

  // --- Entrega 4: publicar y postularse (CU-78 a CU-81, CU-83) ---
  /**
   * CU-78 y CU-79: publica y recomienda a los trabajadores. Errores: texto_no_permitido (CU-78 5a,
   * con el motivo), datos_invalidos, no_permitido (desde la app de prestadores, decisión 5).
   */
  publicar(d: DatosPublicacion): Promise<{ id: string; notificados: number; sinTrabajadores: boolean }>
  /** RN-65: publicaciones activas del municipio del usuario y de las que son para él. `paraMi` = solo las suyas (decisión 12). */
  ofertas(filtro?: { paraMi?: boolean }): Promise<ResumenPublicacion[]>
  /** Error: no_encontrado (no existe u oculta). */
  publicacion(id: string): Promise<VistaPublicacion>
  misPublicaciones(): Promise<ResumenPublicacion[]>
  /** RN-65: lo que ve el trabajador en la app de prestadores. */
  ofertasParaMi(): Promise<OfertasParaMi>
  /** CU-80: se agrega a los interesados y abre el chat con el mensaje. Errores: no_permitido (con el motivo), datos_invalidos. */
  meInteresa(publicacionId: string, mensaje: string): Promise<{ chatId: string }>
  /** CU-83 "Ya conseguí": cierra y avisa a los interesados. */
  cerrar(publicacionId: string): Promise<void>
  /** CU-83 1a: suma otra vigencia (7 días o 24 h). */
  renovar(publicacionId: string): Promise<void>
  /** CU-79 1a: la recomienda también a los de municipios vecinos. */
  ampliarACercanos(publicacionId: string): Promise<{ notificados: number }>
  /** RN-57 */
  silenciarRecomendaciones(silenciar: boolean): Promise<void>

  // --- Entrega 5: acuerdo y calificación (CU-82, CU-84) ---
  /**
   * CU-82 "Contraté a": queda propuesto hasta que el trabajador acepte. Errores: no_permitido (no es
   * el contratante, chat cerrado, ya hay una propuesta pendiente, cupos llenos, ya lo contrató).
   */
  contratar(chatId: string): Promise<VistaAcuerdo>
  /** CU-82 pasos 3 y 3a: el trabajador acepta (cuenta en su perfil, RN-60) o no. */
  responderContratacion(acuerdoId: string, acepta: boolean): Promise<VistaAcuerdo>
  /** CU-84 paso 1: cualquiera de los dos. También responde el "¿Ya terminó?" (decisión 22). */
  marcarTerminado(acuerdoId: string): Promise<VistaAcuerdo>
  /** CU-84 pasos 2 y 3 (RN-61). Errores: no_permitido (no terminado, plazo vencido, ya calificó), datos_invalidos. */
  calificarTrabajador(acuerdoId: string, d: DatosCalificarTrabajador): Promise<VistaAcuerdo>
  /** CU-84 paso 4 (RN-61, decisión 25). */
  calificarUsuario(acuerdoId: string, d: DatosCalificarContratante): Promise<VistaAcuerdo>
  /** CU-84 4a: el trabajador responde la reseña una sola vez. */
  responderResena(acuerdoId: string, texto: string): Promise<VistaAcuerdo>
  /** Los acuerdos de quien tiene la sesión, como contratante o como trabajador: primero los pendientes. */
  misTrabajos(): Promise<VistaAcuerdo[]>

  // --- Entrega 6: moderación (CU-86) ---
  /**
   * CU-86: reporta una publicación, un perfil o un chat. Con 3 reportes de usuarios distintos la
   * publicación o el perfil se ocultan (RN-63); un reporte desde el chat lo cierra para los dos.
   * Errores: no_permitido (lo propio, ya lo reportó, no es parte del chat), no_encontrado, datos_invalidos.
   */
  reportar(objetivo: ObjetivoReporte, motivo: MotivoReporte, texto?: string): Promise<void>
}

/** CU-86: qué se reporta. En un perfil, `id` es el usuario del trabajador. */
export type ObjetivoReporte = ReporteTrabajos['objetivo']

// ---------- V10: La Plaza (P13: CU-89 a CU-114) ----------
// Fase 1: feed, detalle, publicar, editar, eliminar, mis publicaciones, mi perfil, y aprobar y
// rechazar. Fase 2: comentarios, Me gusta, compartir y la página pública. Fase 3: reglas, denuncias,
// ocultar, restablecer, retirar, sanciones, bitácora y palabras prohibidas. Fase 4: urgentes con alerta,
// fijadas, verificación de cuentas, roles y reportes de domiciliarios. Las reglas están en
// `domain/rules/plaza/`; los números, en `CONFIG.plaza`.

/** Autor ya resuelto para la pantalla (RN-84: nunca anónimo). */
export interface AutorPlazaVista {
  nombre: string
  foto?: string
  esNegocio: boolean
  verificacion: VerificacionPlaza
  /** "Alcaldía de Barbosa"… (se muestra en vez del nombre si viene). */
  nombreVerificado?: string
}

/** Publicación lista para pintar: autor, categoría y municipio resueltos y qué puede hacer quien mira. */
export interface PublicacionPlazaVista {
  id: string
  seccion: SeccionPlaza
  categoria: { id: string; nombre: string }
  municipio: { id: string; nombre: string }
  autor: AutorPlazaVista
  titulo?: string
  texto: string
  /** Solo Mercado; null = a convenir. */
  precio?: number | null
  estado: EstadoPublicacionPlaza
  /** Motivo de rechazo o retiro: solo lo ven el autor y los moderadores. */
  motivoEstado?: string
  urgente: boolean
  /** CU-109: en una urgente, si la alerta salió a todo el municipio (RN-75: sin cupo, sale sin alerta). */
  alertaEnviada?: boolean
  /** Fijada vigente (sale arriba del feed). */
  fijada: boolean
  /** Hasta cuándo está fijada, si lo está. */
  fijadaHasta?: number
  medios: MedioPlaza[]
  totalComentarios: number
  totalMeGusta: number
  creditoReportero?: string
  creadaEn: number
  publicadaEn?: number
  editadaEn?: number
  venceEn?: number
  /** La publicó quien mira. */
  propia: boolean
  /** Quien mira ya le dio Me gusta (RN-78). */
  meGusta: boolean
  /** Quien mira ya la denunció (RN-78). */
  yaDenuncie: boolean
  puede: {
    editar: boolean
    eliminar: boolean
    comentar: boolean
    compartir: boolean
    denunciar: boolean
    /** Fase 5 (CU-96): el autor, en una publicada del Mercado. */
    vender?: boolean
    /** Fase 5 (CU-97): el autor, en una vencida. */
    renovar?: boolean
    /** Fase 5 (CU-101, CU-102): otra persona, en una publicada del Mercado de un usuario. */
    contactar?: boolean
  }
  /** Fase 5 (RN-74): promoción o producto de un negocio: el botón Pedir abre su tienda. */
  negocioId?: string
  /** Fase 5 (CU-102): la solicitud en curso o la última de quien mira, si la pidió. */
  miRecogida?: RecogidaPlazaVista
}

/** CU-90. Los comentarios se piden aparte (`comentarios`). */
export type PublicacionPlazaDetalle = PublicacionPlazaVista

/** CU-98. Un comentario raíz trae sus respuestas (un solo nivel, RN-79). */
export interface ComentarioPlazaVista {
  id: string
  padreId?: string
  /**
   * `eliminado`: solo queda el lugar porque tiene respuestas; no trae autor ni texto.
   * `oculto`: solo lo ve su autor, mientras un moderador lo revisa (Fase 3).
   */
  estado: 'visible' | 'oculto' | 'eliminado'
  /** Solo para su autor: por qué lo ocultaron. */
  motivoEstado?: string
  autor?: AutorPlazaVista
  texto: string
  creadoEn: number
  /** Lo escribió quien mira. */
  propio: boolean
  /** La escribió el autor de la publicación (etiqueta "Autor"). */
  delAutor: boolean
  yaDenuncie: boolean
  puede: { responder: boolean; eliminar: boolean; denunciar: boolean }
  respuestas: ComentarioPlazaVista[]
}

/** CU-103 */
export interface NuevaDenunciaPlaza {
  tipoObjetivo: 'publicacion' | 'comentario'
  objetivoId: string
  motivo: MotivoDenunciaPlaza
  detalle?: string
}

export type TipoObjetivoModeracion = 'publicacion' | 'comentario'

export interface FiltroModeracionPlaza {
  municipioId?: string
}

/** CU-106: denuncias abiertas de un elemento, con su contexto para decidir. */
export interface DenunciasAgrupadasPlaza {
  tipoObjetivo: TipoObjetivoModeracion
  objetivoId: string
  /** La publicación denunciada, o la del comentario. */
  publicacion: PublicacionPlazaVista
  comentario?: { id: string; texto: string; autor: AutorPlazaVista; estado: EstadoComentarioPlaza }
  /** El usuario que escribió el contenido (para sancionar); vacío si es un negocio. */
  autorUsuarioId?: string
  /** Ya está oculto (por denuncias o por un moderador). */
  oculto: boolean
  total: number
  motivos: Partial<Record<MotivoDenunciaPlaza, number>>
  detalles: string[]
  primera: number
  ultima: number
}

/** RN-85: la sanción vigente, como la ve el sancionado. */
export interface SancionPlazaVista {
  id: string
  tipo: TipoSancionPlaza
  motivo: string
  desde: number
  /** null = permanente */
  hasta: number | null
}

/** Página pública `/pl/:id` (CU-100): sin sesión y sin nada de quien mira. */
export interface PublicacionPlazaPublica {
  id: string
  seccion: SeccionPlaza
  categoria: { id: string; nombre: string }
  municipio: { id: string; nombre: string }
  autor: AutorPlazaVista
  titulo?: string
  texto: string
  precio?: number | null
  urgente: boolean
  medios: MedioPlaza[]
  totalComentarios: number
  totalMeGusta: number
  publicadaEn: number
}

export type NuevoMedioPlaza = Omit<MedioPlaza, 'id' | 'orden'>

/** CU-92, CU-93, CU-94. Las fotos ya están guardadas (`platform/archivos.ts`): viajan sus referencias. */
export interface NuevaPublicacionPlaza {
  seccion: SeccionPlaza
  categoria: string
  /** Obligatorio en Mercado. */
  titulo?: string
  texto: string
  /** Mercado: pesos o null (a convenir). */
  precio?: number | null
  medios: NuevoMedioPlaza[]
  /** Por defecto, el municipio de la cuenta. Solo el administrador publica en otro. */
  municipioId?: string
  /** CU-109: solo en Noticias, para entidades oficiales y el administrador. Envía la alerta si hay cupo (RN-75). */
  urgente?: boolean
}

/** CU-95: lo que cambia. Lo que no venga se queda igual. */
export type CambiosPublicacionPlaza = Partial<Omit<NuevaPublicacionPlaza, 'seccion' | 'municipioId' | 'urgente'>>

export interface FiltroFeedPlaza {
  municipioId: string
  seccion: SeccionPlaza
  categoria?: string
  /** El `siguiente` de la página anterior. */
  cursor?: string
}

export interface PaginaFeedPlaza {
  items: PublicacionPlazaVista[]
  siguiente?: string
}

export interface MiPerfilPlaza extends PerfilPlaza {
  /** Secciones en las que puede publicar (RN-68). */
  secciones: SeccionPlaza[]
  /** RN-69: sus publicaciones salen sin revisión. */
  sinRevision: boolean
  /** RN-69: cuántas aprobadas necesita para ser confiable. */
  aprobadasParaConfiable: number
  /** RN-85: si tiene una sanción vigente, no publica, comenta ni denuncia. */
  sancion?: SancionPlazaVista
  /** Fase 4 (CU-109): entidad oficial o administrador. */
  puedeMarcarUrgente: boolean
  /** Fase 4 (CU-104): solo los domiciliarios envían reportes. */
  puedeReportar: boolean
}

/** CU-104: lo que envía el domiciliario. La ubicación y la hora las pone el servidor. */
export interface NuevoReportePlaza {
  texto: string
  fotos: NuevoMedioPlaza[]
  mostrarNombre: boolean
}

/** Un reporte, para el domiciliario que lo envió y para los moderadores. */
export interface ReportePlazaVista {
  id: string
  texto: string
  fotos: MedioPlaza[]
  punto: Punto
  municipio: { id: string; nombre: string }
  mostrarNombre: boolean
  estado: EstadoReportePlaza
  /** Si se publicó, la noticia. */
  publicacionId?: string
  motivoDescarte?: string
  /** RN-86: pesos que se descuentan del rodamiento del día en que se publicó. */
  premio?: number
  creadoEn: number
  revisadoEn?: number
  /** Solo para los moderadores. */
  domiciliario?: { id: string; nombre: string }
}

/** CU-104: los reportes del domiciliario y cuántos le quedan hoy (RN-86). */
export interface MisReportesPlaza {
  reportes: ReportePlazaVista[]
  enviadosHoy: number
  restantesHoy: number
}

/** CU-107: la noticia que redacta el moderador a partir del reporte (las fotos son las del reporte, salvo que mande otras). */
export interface NoticiaDesdeReporte {
  categoria: string
  texto: string
  medios?: NuevoMedioPlaza[]
  /** CU-109: solo si quien convierte es administrador. */
  urgente?: boolean
}

/**
 * Fase 5 (CU-102): "Pedir que me lo traigan". RN-88: el comprador nunca recibe la dirección del
 * vendedor; `origen` le llega con un texto fijo y el punto aproximado.
 */
export interface RecogidaPlazaVista {
  id: string
  publicacion: { id: string; titulo: string; precio?: number | null; foto?: string }
  chatId: string
  estado: EstadoRecogidaPlaza
  motivoRechazo?: string
  soyVendedor: boolean
  /** Nombre corto del otro (vendedor o comprador). */
  otro: string
  /** El vendedor ve la dirección completa; el comprador, "Donde el vendedor" y el punto aproximado. */
  origen?: Lugar
  servicioId?: string
  /** Solo el comprador: la recogida está confirmada y todavía no pidió el mandado. */
  puedePedirDomicilio: boolean
  creadaEn: number
  respondidaEn?: number
}

/** Evento `plaza:alerta`: lo reciben las pestañas con sesión en el municipio (CU-109). */
export interface AlertaPlaza {
  municipioId: string
  municipio: string
  publicacionId: string
  titulo: string
  texto: string
  /** Para no mostrársela a quien la publicó. */
  autorUsuarioId?: string
}

export interface PlazaApi {
  // --- Lectura ---
  /** CU-89: publicadas del municipio y la sección; fijadas vigentes arriba; 20 por página. */
  feed(f: FiltroFeedPlaza): Promise<PaginaFeedPlaza>
  /** CU-90: una publicada, o cualquiera propia (o para un moderador). */
  detalle(publicacionId: string): Promise<PublicacionPlazaDetalle>
  miPerfil(): Promise<MiPerfilPlaza>
  /** Todas las propias en cualquier estado, la más reciente primero. */
  misPublicaciones(): Promise<PublicacionPlazaVista[]>

  // --- Publicar ---
  /** CU-92 a CU-94: queda pendiente si la cuenta es nueva (RN-69). */
  publicar(datos: NuevaPublicacionPlaza): Promise<PublicacionPlazaVista>
  /** CU-95: un nuevo que edita una publicada la devuelve a revisión (RN-71). */
  editar(publicacionId: string, cambios: CambiosPublicacionPlaza): Promise<PublicacionPlazaVista>
  /** CU-95: pasa a eliminada; el contenido se conserva (RN-87). */
  eliminar(publicacionId: string): Promise<void>
  /** Fase 5, CU-96: solo el autor y solo una publicada del Mercado. */
  marcarVendida(publicacionId: string): Promise<PublicacionPlazaVista>
  /** Fase 5, CU-97, RN-73: una vencida vuelve por 30 días (cuenta para el límite de RN-72). */
  renovar(publicacionId: string): Promise<PublicacionPlazaVista>
  /** CU-91: una vez, antes de la primera publicación. */
  aceptarReglas(): Promise<MiPerfilPlaza>

  // --- Interacción (Fase 2) ---
  /** CU-90: hilos de la publicación, del más antiguo al más nuevo. */
  comentarios(publicacionId: string): Promise<ComentarioPlazaVista[]>
  /** CU-98: responder a una respuesta cuelga del mismo hilo. Avisa al autor de la publicación y al del comentario. */
  comentar(publicacionId: string, texto: string, padreId?: string): Promise<ComentarioPlazaVista>
  /** CU-98: solo el autor; pasa a eliminado (RN-87). */
  eliminarComentario(comentarioId: string): Promise<void>
  /** CU-99, RN-78: no avisa a nadie. */
  alternarMeGusta(publicacionId: string): Promise<{ meGusta: boolean; total: number }>
  /** CU-100: enlace a la página pública. */
  enlaceCompartir(publicacionId: string): Promise<string>
  /** Página pública `/pl/:id`, sin sesión: null si no existe o no está publicada. */
  vistaPublica(publicacionId: string): Promise<PublicacionPlazaPublica | null>
  /** CU-103, RN-77, RN-78: con 3 de personas distintas se oculta solo (CU-113). */
  denunciar(d: NuevaDenunciaPlaza): Promise<{ oculto: boolean }>

  // --- Mercado conectado (Fase 5) ---
  /** CU-101: abre (o reutiliza) la conversación con el vendedor sobre esa publicación. RN-83. */
  contactarVendedor(publicacionId: string): Promise<{ chatId: string }>
  /** CU-102: le pide al vendedor que confirme la recogida (si ya hay una en curso, devuelve esa). */
  pedirQueMeLoTraigan(publicacionId: string): Promise<RecogidaPlazaVista>
  /** CU-102, el vendedor: confirma con la dirección donde se recoge, o dice que no. */
  responderRecogida(solicitudId: string, acepta: boolean, direccion?: Lugar, motivo?: string): Promise<RecogidaPlazaVista>
  recogida(solicitudId: string): Promise<RecogidaPlazaVista>
  /** Conversaciones del Mercado (las de Trabajos no salen aquí), las abiertas y recientes primero. */
  chats(): Promise<ResumenChatTrabajo[]>

  // --- Moderación (moderador y administrador) ---
  /** CU-105 */
  pendientes(f?: FiltroModeracionPlaza): Promise<PublicacionPlazaVista[]>
  aprobar(publicacionId: string): Promise<void>
  rechazar(publicacionId: string, motivo: string): Promise<void>
  /** CU-106: abiertas, agrupadas por elemento, las de más denuncias primero. */
  denunciasAbiertas(f?: FiltroModeracionPlaza): Promise<DenunciasAgrupadasPlaza[]>
  ocultar(tipo: TipoObjetivoModeracion, id: string, motivo: string): Promise<void>
  /** Vuelve a mostrarlo (si estaba oculto) y descarta sus denuncias abiertas. */
  restablecer(tipo: TipoObjetivoModeracion, id: string): Promise<void>
  /** Lo retira con motivo y acepta las denuncias. Una publicación retirada devuelve a su autor a Nuevo (RN-70). */
  retirar(tipo: TipoObjetivoModeracion, id: string, motivo: string): Promise<void>
  /** CU-111, RN-85: 1 o 7 días (moderador) o permanente (administrador). */
  sancionar(usuarioId: string, tipo: TipoSancionPlaza, motivo: string, publicacionId?: string): Promise<SancionPlazaVista>
  levantarSancion(sancionId: string): Promise<void>
  /** La más reciente primero. */
  bitacora(f?: FiltroModeracionPlaza): Promise<AccionModeracionPlaza[]>

  /** CU-107: publica el reporte como noticia con crédito al domiciliario y le aplica el premio (RN-86). */
  convertirReporte(reporteId: string, noticia: NoticiaDesdeReporte): Promise<PublicacionPlazaVista>
  /** CU-107: el domiciliario recibe un aviso, sin penalidad. */
  descartarReporte(reporteId: string, motivo?: string): Promise<void>
  /** CU-104: nuevos, el más antiguo primero. */
  reportesNuevos(f?: FiltroModeracionPlaza): Promise<ReportePlazaVista[]>

  // --- Reportes del domiciliario (Fase 4) ---
  /** CU-104, RN-86: de 1 a 3 fotos y una línea; máximo 5 al día. */
  enviarReporte(r: NuevoReportePlaza): Promise<ReportePlazaVista>
  misReportes(): Promise<MisReportesPlaza>

  // --- Entidad oficial o administrador (Fase 4) ---
  /** CU-109: la entidad, sobre sus noticias; el administrador, sobre cualquiera. */
  marcarUrgente(publicacionId: string): Promise<{ alertaEnviada: boolean }>

  // --- Solo administrador ---
  /** CU-108, RN-76: máximo 3 fijadas vigentes por pestaña y municipio. */
  fijar(publicacionId: string, horas: number): Promise<void>
  desfijar(publicacionId: string): Promise<void>
  /** CU-110: asigna o quita la insignia de entidad, reportero o negocio. */
  verificarCuenta(autor: AutorPlaza, tipo: VerificacionPlaza, nombre?: string): Promise<void>
  cambiarRol(usuarioId: string, rol: RolPlaza): Promise<void>
  palabrasProhibidas(): Promise<string[]>
  guardarPalabrasProhibidas(lista: string[]): Promise<string[]>

  // --- Métricas (Fase 6; moderador y administrador) ---
  /** P13, sección 10: publicaciones por día, personas que entraron, compartidos y mandados desde el Mercado. */
  metricas(municipioId: string): Promise<MetricasPlaza>
}

export interface Api {
  auth: AuthApi
  perfil: PerfilApi
  geo: GeoApi
  trabajo: TrabajoApi
  rodamiento: RodamientoApi
  servicios: ServiciosApi
  chat: ChatApi
  negocios: NegociosApi
  pedidos: PedidosApi
  chatNegocio: ChatNegocioApi
  moderacion: ModeracionApi
  notificaciones: NotificacionesApi
  trabajos: TrabajosApi
  plaza: PlazaApi
  tiempoReal: TiempoRealApi
  reloj: RelojApi
}
