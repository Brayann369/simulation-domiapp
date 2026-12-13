// Tipos del dominio de DomiApp. Los nombres siguen el glosario del informe de casos de uso.

export type Id = string
/** Milisegundos del reloj simulado (ver mock/clock.ts). */
export type Instante = number

export interface Punto {
  lat: number
  lng: number
}

/** Video o audio guardado en platform/archivos.ts. */
export interface ArchivoGuardado {
  id: string
  segundos: number
}

/** Ayudas para encontrar un lugar o reconocer a quien viaja. La foto es un data URL. */
export interface Referencia {
  texto?: string
  foto?: string
  video?: ArchivoGuardado
  audio?: ArchivoGuardado
}

/** Un punto del servicio (origen o destino). */
export interface Lugar {
  texto: string
  punto: Punto
  /** El cliente escribió la dirección y no está en el mapa: `punto` es solo aproximado (centro del pueblo). */
  sinPunto?: boolean
  referencia?: Referencia
}

/** "Llevarme": para quién es el viaje. */
export interface Viajero {
  quien: 'yo' | 'nino' | 'otra'
  /** Nombre, si viaja otra persona. */
  nombre?: string
  /** Foto o audio para reconocerlo o dar instrucciones. */
  referencia?: Referencia
}

/** "Recoger un paquete" (Diseños 2 y 3). */
export interface Paquete {
  /** A quién le cobra el domiciliario: a quien hizo el pedido o a quien recibe. */
  paga: 'cliente' | 'recibe'
  /** Foto o audio del paquete. */
  referencia?: Referencia
}

export interface Municipio {
  id: Id
  nombre: string
  departamento: string
  centro: Punto
  /** Radio del casco urbano en metros: fuera de él el servicio es "fuera del pueblo" (RN-34). */
  radioCascoM: number
}

export interface Direccion {
  id: Id
  municipioId: Id
  texto: string
  referencia?: string
  punto: Punto
  /** true si es una vereda o queda fuera del casco urbano. */
  rural?: boolean
}

export interface DireccionGuardada {
  id: Id
  etiqueta: string
  texto: string
  referencia?: string
  punto: Punto
  /** `punto` es aproximado (ver Lugar.sinPunto). */
  sinPunto?: boolean
  /** Foto, video y audio de la referencia. */
  adjuntos?: Omit<Referencia, 'texto'>
}

export type Rol = 'cliente' | 'domiciliario' | 'conductor_carga'
export type TipoPrestador = Exclude<Rol, 'cliente'>

export type EstadoCuenta = 'activa' | 'pendiente' | 'rechazada' | 'suspendida'

export interface UsuarioBase {
  id: Id
  rol: Rol
  nombre: string
  celular: string
  celularVerificado: boolean
  correo?: string
  foto?: string
  municipioId: Id
  estadoCuenta: EstadoCuenta
  suspendidaHasta?: Instante
  creadoEn: Instante
  /** Cuentas sociales vinculadas (inicio de sesión simulado con Google o Apple). */
  social?: { google?: string; apple?: string }
  calificacion: number
  totalCalificaciones: number
}

// ---------- Cliente ----------

export type NivelCliente = 'basico' | 'verificado'
export type EstadoRevision = 'ninguna' | 'pendiente' | 'aprobada' | 'rechazada'

export interface VerificacionIdentidad {
  estado: EstadoRevision
  cedulaFoto?: string
  selfie?: string
  enviadaEn?: Instante
  motivoRechazo?: string
}

export interface ContactoConfianza {
  nombre: string
  celular: string
}

export interface Cliente extends UsuarioBase {
  rol: 'cliente'
  nivel: NivelCliente
  verificacion: VerificacionIdentidad
  aceptoPoliticaEn: Instante
  direcciones: DireccionGuardada[]
  contactoConfianza?: ContactoConfianza
  /** Prestadores que el cliente bloqueó (RN-24, V8). */
  bloqueados: Id[]
  favoritos: Id[]
}

// ---------- Prestador ----------

export type TipoVehiculo =
  | 'moto'
  | 'carro'
  | 'motocarro'
  | 'camioneta'
  | 'camion'
  | 'motocarro_carga'
  /** Acarreo, Diseño 2: camión sencillo, más grande que la turbo. */
  | 'camion_grande'

/** Altura de la moto: hay quien no alcanza a subirse a una alta y quien necesita más espacio. */
export type PorteMoto = 'grande' | 'bajita'

export interface Vehiculo {
  tipo: TipoVehiculo
  /** Solo en motos. Sin dato no se sabe cuál es. */
  porte?: PorteMoto
  placa: string
  marca: string
  color: string
}

export type TipoDocumento = 'cedula' | 'licencia' | 'soat' | 'tecnomecanica' | 'tarjeta_propiedad'

export type EstadoDocumento = 'pendiente' | 'aprobado' | 'rechazado'

export interface Documento {
  tipo: TipoDocumento
  foto?: string
  estado: EstadoDocumento
  motivoRechazo?: string
}

export interface Disponibilidad {
  /** En turno (domiciliario) o activo (conductor de carga). */
  activo: boolean
  /** Inicio del turno o de la activación. */
  desde?: Instante
  /** RN-42: hasta cuándo espera para volver a la fila. Sin valor o en el pasado = en la fila. */
  vuelveALaFilaEn?: Instante
  /** Servicios finalizados en este turno. */
  serviciosTurno?: number
}

/** RN-42: saldo de retardo del domiciliario, en minutos (máximo 60). */
export interface SaldoRetardo {
  minutos: number
  /** Vence 7 días después de la última falta. */
  ultimaFaltaEn?: Instante
}

/** RN-06: rechazos del día (clave de día YYYY-MM-DD del reloj simulado). */
export interface RechazosDia {
  dia: string
  cantidad: number
}

export interface Prestador extends UsuarioBase {
  rol: TipoPrestador
  cedula: string
  vehiculo: Vehiculo
  documentos: Documento[]
  /** Domiciliario responsable, aprobado por el administrador (RN-12). */
  responsable: boolean
  totalServicios: number
  ubicacion: Punto
  disponibilidad: Disponibilidad
  registroEnviadoEn?: Instante
  motivoRechazo?: string
  /** Solo aplica al domiciliario; el conductor de carga siempre lo tiene en 0 (RN-08). */
  retardo: SaldoRetardo
  rechazos: RechazosDia
}

export type Usuario = Cliente | Prestador

export const esCliente = (u: Usuario): u is Cliente => u.rol === 'cliente'
export const esPrestador = (u: Usuario): u is Prestador => u.rol !== 'cliente'

// ---------- Negocios ----------

export interface Producto {
  id: Id
  negocioId: Id
  nombre: string
  precio: number
  seccion: string
  emoji: string
}

export interface Negocio {
  id: Id
  nombre: string
  descripcion: string
  municipioId: Id
  direccion: string
  punto: Punto
  categorias: string[]
  emoji: string
  color: string
  calificacion: number
  totalResenas: number
  abre: string
  cierra: string
  // --- V7 ---
  /** Fotos del local (emoji o data URL simulada). */
  fotos?: string[]
  /** RN-16 / CU-38: cuenta ficticia del negocio para transferencias. */
  cuenta?: { banco: string; numero: string; titular: string }
}

// ---------- V7: pedidos a negocios (P06) ----------

/**
 * RN-16: cómo paga el cliente un pedido a un negocio.
 * - todo_transferencia: pedido + domicilio transferidos al negocio.
 * - pedido_transferencia: el pedido se transfiere al negocio y el domicilio se le paga al domiciliario.
 * - contraentrega: todo se le paga al domiciliario al recibir (el domiciliario adelanta el pedido).
 */
export type FormaPagoPedido = 'todo_transferencia' | 'pedido_transferencia' | 'contraentrega'

export interface ItemPedido {
  id: Id
  productoId?: Id
  nombre: string
  precio: number
  cantidad: number
  nota?: string
  /** CU-37 2a: el negocio avisó que no hay. No suma al subtotal. */
  faltante?: boolean
}

/**
 * enviado: el cliente lo mandó por el chat; el negocio lo revisa ·
 * confirmado: el negocio confirmó productos y total; falta que el cliente dé dirección y forma de pago ·
 * esperando_pago: eligió transferencia y falta el comprobante ·
 * pago_en_revision: subió el comprobante (CU-38); el negocio lo revisa (CU-39) ·
 * preparando: pago confirmado (o contraentrega); el negocio prepara y pide domiciliario ·
 * con_domiciliario: hay un servicio de tipo 'pedido' (o la ruta compartida) en curso ·
 * entregado · cancelado.
 */
export type EstadoPedido =
  | 'enviado'
  | 'confirmado'
  | 'esperando_pago'
  | 'pago_en_revision'
  | 'preparando'
  | 'con_domiciliario'
  | 'entregado'
  | 'cancelado'

export interface Pedido {
  id: Id
  negocioId: Id
  clienteId: Id
  items: ItemPedido[]
  /** El cliente escribió lo que quiere en vez de usar el catálogo (CU-36). */
  textoLibre?: string
  notas?: string
  /** Suma de los ítems no faltantes (la fija o ajusta el negocio al confirmar). */
  subtotal: number
  /** Valor del domicilio: tarifa RN-09 desde el negocio, o el precio fijo de la ruta (RN-44). */
  domicilio: number
  total: number
  destino?: { texto: string; punto: Punto }
  formaPago?: FormaPagoPedido
  comprobante?: string
  /** CU-39 1a: el negocio no ve la transferencia. */
  pagoNoAparece?: boolean
  estado: EstadoPedido
  /** CU-40: cuándo sale el domiciliario si el negocio lo pidió programado ("sale en ~20 min"). */
  saleEn?: Instante
  servicioId?: Id
  /** CU-69: el pedido va en una ruta compartida. */
  rutaId?: Id
  /** CU-70 2a: la ruta no completó el mínimo y el negocio propone un precio mayor. */
  propuestaRuta?: { domicilio: number; estado: 'propuesta' | 'aceptada' | 'rechazada' }
  canceladoPor?: 'cliente' | 'negocio' | 'sistema'
  resenado?: boolean
  creadoEn: Instante
  actualizadoEn: Instante
}

/** CU-30: chat persistente cliente ↔ negocio (no se oculta como el del servicio). */
export interface MensajeNegocio {
  id: Id
  /** `${negocioId}:${clienteId}` */
  chatId: string
  de: 'cliente' | 'negocio' | 'sistema'
  tipo: 'texto' | 'foto' | 'ubicacion' | 'pedido' | 'sistema'
  texto?: string
  foto?: string
  punto?: Punto
  /** Tarjeta de pedido: el cliente la abre para ver el detalle y actuar. */
  pedidoId?: Id
  en: Instante
}

/** CU-55 */
export interface Resena {
  id: Id
  negocioId: Id
  clienteId: Id
  /** Nombre que se muestra (solo el primer nombre y la inicial). */
  autor: string
  estrellas: number
  texto?: string
  pedidoId?: Id
  en: Instante
}

/**
 * CU-69 / RN-43 a RN-47: ruta compartida de un negocio hacia otro municipio.
 * abierta: recibe pedidos hasta `cierraEn` · lista: completó el mínimo y se cerró (CU-70) ·
 * sin_minimo: se cerró sin el mínimo; el negocio propone precio mayor o cancela ·
 * en_curso: salió (hay servicio) · finalizada · cancelada.
 */
export type EstadoRuta = 'abierta' | 'lista' | 'sin_minimo' | 'en_curso' | 'finalizada' | 'cancelada'

export interface RutaCompartida {
  id: Id
  negocioId: Id
  origenMunicipioId: Id
  destinoMunicipioId: Id
  saleEn: Instante
  /** Hora límite para pedir. */
  cierraEn: Instante
  cupos: number
  /** RN-45 */
  minimo: number
  /** RN-44: tarifa entre municipios / mínimo + recargo por pedido. */
  precioPorPedido: number
  pedidos: Id[]
  estado: EstadoRuta
  servicioId?: Id
}

/** CU-71: una entrega de un servicio con varias paradas (ruta compartida). */
export interface EntregaRuta {
  pedidoId: Id
  clienteId: Id
  destino: { texto: string; punto: Punto }
  codigo: string
  llegadaEn?: Instante
  entregadaEn?: Instante
  /** V7 (servidor): lo que el domiciliario cobra en esta parada (RN-16). */
  cobrarAlEntregar?: number
}

// ---------- Servicios ----------

export type TipoServicio = 'personas' | 'pedido' | 'mandado' | 'acarreo'
/** Variante de mandado (P07). En V4 solo existe 'paquete' (CU-44). */
export type SubtipoMandado = 'paquete' | 'compras' | 'pago'
/** CU-49 / RN-39: cómo le paga el cliente al prestador (DomiApp no recibe ese dinero). */
/** 'directo': el cliente no eligió; le paga al prestador en efectivo o por transferencia. */
export type FormaPago = 'efectivo' | 'transferencia' | 'directo'

export type EstadoServicio =
  | 'programado'
  | 'buscando'
  | 'acordando_precio'
  | 'en_camino_recoger'
  | 'en_camino_entregar'
  | 'finalizado'
  | 'cancelado'
  | 'archivado'

export type ActorServicio = 'cliente' | 'prestador' | 'negocio' | 'sistema' | 'administrador'

/**
 * Cada transición guarda un evento con hora y actor (de ahí salen reclamos, rodamiento y retardos).
 * Tipos usados: creado, oferta, oferta_rechazada, oferta_vencida, asignado, precio_propuesto,
 * precio_aceptado, precio_rechazado, llegada_origen, recogida_validada, llegada_destino,
 * entrega_validada, finalizado, cancelado_por_cliente, cancelado_por_prestador, cancelado_sin_respuesta,
 * nadie_aparecio, falta_codigo, otra_ronda.
 */
export interface EventoServicio {
  tipo: string
  en: Instante
  actor: ActorServicio
  detalle?: string
  prestadorId?: Id
}

/** Trayecto simulado del prestador: se interpola con el reloj (domain/rules/ruta.ts). */
export interface Recorrido {
  desde: Punto
  hasta: Punto
  inicioEn: Instante
  duracionMs: number
}

/** RN-28 / RN-29: estado de la búsqueda de prestador. */
export interface BusquedaServicio {
  ronda: number
  iniciadaEn: Instante
  /** Fin de la ronda: 5 min (10 en acarreos). */
  venceEn: Instante
  /** Oferta vigente a un prestador (30 s). */
  oferta?: { prestadorId: Id; desde: Instante; venceEn: Instante }
  /** Prestadores que ya rechazaron, dejaron vencer o no acordaron precio en esta ronda. */
  descartados: Id[]
  /** CU-66: terminada la ronda, hasta cuándo puede responder el cliente si quiere otra (3 min). */
  preguntaHasta?: Instante
}

/** CU-53 / CU-54 */
export interface Calificacion {
  estrellas: number
  /** Solo al prestador (CU-53): atención, recorrido y presentación. */
  aspectos?: { atencion: number; recorrido: number; presentacion: number }
  comentario?: string
  en: Instante
}

// ---------- V6: datos propios de cada servicio (P05, P07, P08) ----------

/** CU-43: renglón de la lista de compras. El domiciliario lo marca y anota el precio real. */
export interface ItemCompra {
  id: Id
  texto: string
  cantidad?: string
  comprado?: boolean
  /** Precio real pagado (CU-65). */
  precio?: number
  /** "No había" (CU-43 2b). */
  noHabia?: boolean
  // --- Diseños 2 y 3 ---
  /** Dónde comprarlo, si el cliente lo sabe. */
  lugar?: string
  foto?: string
  audio?: ArchivoGuardado
}

/** "Mandado de compras" (Diseños 2 y 3): lo que el cliente pide para toda la lista. */
export interface PreferenciasCompra {
  /** Qué hacer cuando no hay un producto. */
  siNoHay: 'preguntar' | 'parecido' | 'no_llevar'
  /** El cliente cree que la compra pasa del tope que adelanta el domiciliario. */
  pasaTope?: boolean
  audioNotas?: ArchivoGuardado
}

/** CU-45: pago de servicios o consignación. */
export interface PagoEncargado {
  /** Qué paga o consigna (p. ej. "Recibo de la luz", "Consignación a Bancolombia"). */
  que: string
  /** Dónde (p. ej. "Efecty del parque"). */
  donde: string
  valor: number
  /** Diseño 2: `donde` y `valor` pueden ir vacíos ('' y 0) y el pago puede traer foto, audio o datos. */
  abierto?: true
  /** Foto o audio del recibo, o datos de la cuenta. Solo los ve quien acepta. */
  referencia?: Referencia
}

/** Acarreo, Diseño 2: el vehículo que pide el cliente, del más pequeño al más grande. */
export type VehiculoCarga = 'motocarro_carga' | 'camioneta' | 'camion' | 'camion_grande'

/** CU-48 */
export interface CargaAcarreo {
  /** Qué es. En el Diseño 2 puede ir vacío si hay foto, video o audio en `referencia`. */
  descripcion: string
  /** Diseño 1. */
  cantidad?: string
  /** Diseño 1. */
  tamano?: 'pequeno' | 'mediano' | 'grande'
  /** Diseño 1; en el Diseño 2, la foto de `referencia` si la hay (para la oferta). */
  foto?: string
  // --- Diseño 2: si llega `vehiculo`, el resumen se publica en el chat y el conductor puede retirarse sin castigo ---
  /** 'no_se': que el conductor le aconseje; la oferta va a cualquiera. */
  vehiculo?: VehiculoCarga | 'no_se'
  /** Qué es, explicado con texto, foto, video o audio. */
  referencia?: Referencia
  /** Notas adicionales en audio (las de texto van en `notas` del servicio). */
  audioNotas?: ArchivoGuardado
}

/** CU-64 / RN-37 */
export interface AlertaEmergencia {
  por: 'cliente' | 'prestador'
  en: Instante
  punto: Punto
  /** Si se avisó al contacto de confianza del cliente. */
  contactoAvisado: boolean
}

/** CU-65: factura de compras o recibo de pago, que reemplaza el código de recogida (RN-35). */
export interface Comprobante {
  foto: string
  total: number
  en: Instante
}

export interface Servicio {
  id: Id
  tipo: TipoServicio
  subtipo?: SubtipoMandado
  clienteId: Id
  prestadorId?: Id
  negocioId?: Id
  origen: Lugar
  destino: Lugar
  /**
   * V10, La Plaza (CU-102): mandado para recoger algo del Mercado. El origen es la dirección del
   * vendedor y el comprador no la ve (RN-88).
   */
  plaza?: { recogidaId: Id; publicacionId: Id }
  /** Qué se lleva o qué se necesita (p. ej. "Sobre con documentos"). */
  descripcion?: string
  /** Notas del cliente para el prestador. */
  notas?: string
  distanciaM?: number
  fueraDelPueblo: boolean
  /** null = "por acordar" (RN-10, RN-34). */
  tarifa: number | null
  formaPago: FormaPago
  /** RN-13 */
  codigos: { recogida: string; entrega: string }
  estado: EstadoServicio
  eventos: EventoServicio[]
  creadoEn: Instante
  finalizadoEn?: Instante
  esRutaCompartida?: boolean

  busqueda?: BusquedaServicio
  /** CU-19: precio que propuso el prestador y espera respuesta del cliente. */
  precioPropuesto?: number
  /** RN-33: prestadores seguidos sin acuerdo de precio. */
  desacuerdos?: number
  /** Trayecto actual del prestador (hacia el origen o hacia el destino). */
  recorrido?: Recorrido
  /** RN-31: cuándo marcó "Llegué" en el punto actual (origen o destino). */
  llegadaEn?: Instante
  recogidaValidadaEn?: Instante
  entregaValidadaEn?: Instante
  calificaciones?: { alPrestador?: Calificacion; alCliente?: Calificacion }
  canceladoPor?: ActorServicio
  /** RN-21: el chat se oculta al finalizar o cancelar. */
  chatVisible?: boolean

  // --- V6 ---
  /** CU-33: traslado de un niño (servicio delicado: solo responsables, RN-12). */
  paraNino?: boolean
  /** Quién recibe en el destino (niño o paquete). Sin celular visible al prestador (RN-22). */
  recibe?: { nombre: string }
  /** CU-47: responsable que eligió el cliente; la oferta solo se le hace a él. */
  responsableElegidoId?: Id
  /** CU-47 3a: el elegido rechazó o no respondió; el cliente debe elegir otro. */
  esperandoEleccion?: boolean
  /** CU-43 */
  listaCompras?: ItemCompra[]
  /** CU-43: lugares donde comprar, si el cliente los sabe. */
  lugares?: string[]
  /** CU-45 */
  pago?: PagoEncargado
  /** CU-48 */
  carga?: CargaAcarreo
  /** CU-65: factura (compras) o recibo (pago). */
  comprobante?: Comprobante
  /** CU-46 / RN-15: cliente y domiciliario acordaron transferencia para pasar de $100.000. */
  transferenciaAcordada?: boolean
  /** CU-64 */
  emergencias?: AlertaEmergencia[]
  /** CU-34: foto de la entrega del niño. */
  fotoEntrega?: string
  /** CU-34 1a: el niño se devuelve a quien lo envió (el destino pasa a ser el origen). */
  devolucion?: boolean

  // --- V7 ---
  /** CU-40: servicio de tipo 'pedido' creado por el negocio para este pedido. */
  pedidoId?: Id
  /** CU-40: el domiciliario adelanta este valor al negocio (pedido contraentrega). */
  adelanto?: number
  /** CU-40: estado 'programado' hasta esta hora; entonces empieza a buscar. */
  programadoPara?: Instante
  /** CU-71: paradas de una ruta compartida, en orden. `codigos.entrega` no se usa en rutas. */
  entregas?: EntregaRuta[]
  /** Índice de la entrega en curso (rutas compartidas). */
  entregaActual?: number
  rutaId?: Id

  // --- "Llevarme" con destino opcional (Diseños 2 y 3) ---
  /** El cliente aún no dijo a dónde va; `destino.punto` repite el origen. */
  destinoPorDefinir?: boolean
  viajero?: Viajero
  /** Moto que prefiere el cliente. Si no hay, va otra. */
  moto?: PorteMoto
  /** "Recoger un paquete" pedido con los Diseños 2 y 3. */
  paquete?: Paquete
  /** "Mandado de compras" pedido con los Diseños 2 y 3. */
  preferenciasCompra?: PreferenciasCompra
  /** Se cobra la tarifa base porque falta el destino o un punto exacto; puede acordarse otro precio al recoger. */
  tarifaBase?: boolean
  /** Ya acordaron un precio distinto de la base: no se vuelve a proponer. */
  precioAcordado?: boolean
  /** El cliente no aceptó cambiar la base: el prestador puede cancelar sin castigo. */
  sinAcuerdoBase?: boolean
}

// ---------- Chat del servicio (CU-28, RN-21) ----------

/** 'lista': la lista de compras; el contenido se lee de `Servicio.listaCompras` para no repetir las fotos. */
export type TipoMensaje = 'texto' | 'foto' | 'video' | 'audio' | 'ubicacion' | 'precio' | 'lista' | 'sistema'

export interface MensajeChat {
  id: Id
  servicioId: Id
  de: 'cliente' | 'prestador' | 'sistema'
  tipo: TipoMensaje
  texto?: string
  foto?: string
  video?: ArchivoGuardado
  audio?: ArchivoGuardado
  punto?: Punto
  /** Tarjeta de precio (CU-19). */
  precio?: { valor: number; estado: 'propuesto' | 'aceptado' | 'rechazado' }
  en: Instante
  /**
   * V7 (servidor): mensaje de sistema solo para este usuario (p. ej. "El negocio te da el código"
   * para el domiciliario, o "Llegó tu entrega" para un cliente de la ruta). Sin valor = para todos.
   */
  paraUsuarioId?: Id
}

// ---------- Rodamiento (RN-03, RN-17, CU-50, CU-51) ----------

/**
 * pendiente: generado y sin pagar · en_revision: comprobante enviado ·
 * pagado: confirmado por el administrador · rechazado: comprobante rechazado (vuelve a pagar) ·
 * sin_cobro: no había nada que pagar (periodo gratis o total en cero).
 */
export type EstadoRodamiento = 'pendiente' | 'en_revision' | 'pagado' | 'rechazado' | 'sin_cobro'

export interface Rodamiento {
  id: Id
  prestadorId: Id
  /** Día trabajado (YYYY-MM-DD); se cobra al día siguiente. */
  dia: string
  servicios: number
  rutasCompartidas: number
  cancelacionesCliente: number
  periodoGratis: boolean
  comision: number
  compensacion: number
  /** Saldo a favor de días anteriores que se descontó. */
  aFavorAplicado: number
  /** V10 (RN-86): reportes de La Plaza publicados ese día y lo que se descontó por ellos. */
  premiosReporte?: number
  premio?: number
  /** Lo que debe pagar (nunca negativo). */
  aPagar: number
  /** Lo que queda a favor del prestador para el día siguiente. */
  aFavor: number
  estado: EstadoRodamiento
  generadoEn: Instante
  comprobante?: string
  enviadoEn?: Instante
  confirmadoEn?: Instante
  motivoRechazo?: string
}

// ---------- Sesión y simulación ----------

export interface Sesion {
  usuarioId: Id
  rol: Rol
  deviceId: string
  iniciadaEn: Instante
}

export interface EntradaBitacora {
  id: Id
  en: Instante
  tipo: 'sistema' | 'admin' | 'negocio' | 'bot' | 'sms' | 'sesion'
  texto: string
}

// ---------- V9: Trabajos (P12: CU-72 a CU-88, RN-48 a RN-66) ----------
// Directorio de oficios y bolsa de empleo. No usa el núcleo del servicio: no hay asignación,
// códigos, rodamiento ni comisión (RN-62).

/** RN-49: oficio de la lista que mantiene el administrador (CU-87). */
export interface Oficio {
  id: Id
  nombre: string
  categoria: string
  /** Palabras que llevan a este oficio ("maestro", "pañete" → Albañil). */
  sinonimos: string[]
  /** RN-50: solo aparece en búsquedas y recomendaciones con el nivel verificado. */
  exigeVerificado: boolean
  /** Un oficio desactivado no se puede elegir ni buscar. */
  activo: boolean
}

/** RN-48 / CU-72 3a: oficio escrito en "Otro", hasta que el administrador lo revise (CU-87). */
export interface OficioPropuesto {
  id: Id
  texto: string
  usuarioId: Id
  en: Instante
  estado: 'pendiente' | 'aprobado' | 'unido' | 'rechazado'
  /** Oficio creado (aprobado) o al que se unió como sinónimo (unido). */
  oficioId?: Id
}

/** Un oficio del trabajador: de la lista (`oficioId`) o escrito en "Otro" (`propuestoId`). */
export interface OficioDeTrabajador {
  oficioId?: Id
  propuestoId?: Id
  /** CU-72 paso 3 */
  anios: number
}

/**
 * activo: aparece en búsquedas (si cumple RN-50) ·
 * pendiente_asistido: lo creó otra persona y espera el código del trabajador (RN-64).
 */
export type EstadoPerfilTrabajador = 'activo' | 'pendiente_asistido'

/**
 * Perfil de trabajador: un rol de la cuenta (cliente o prestador), no una cuenta aparte. Se guarda
 * aparte del usuario. Las estrellas, los trabajos confirmados y las insignias no se guardan aquí:
 * los calcula el sistema a partir de los acuerdos (CU-73).
 */
export interface PerfilTrabajador {
  usuarioId: Id
  estado: EstadoPerfilTrabajador
  /** RN-48: máximo 3. */
  oficios: OficioDeTrabajador[]
  /** RN-53 */
  municipioBaseId: Id
  /** Otros municipios a los que va (además del municipio base). */
  municipios: Id[]
  descripcion?: string
  herramientasPropias?: boolean
  /** "Desde $X el día" (CU-73). */
  tarifaDesde?: number
  /** Fotos de trabajos que ya hizo (data URL). */
  fotos: string[]
  /** RN-54: "Disponible hoy" hasta este instante (la medianoche). */
  disponibleHasta?: Instante
  /** RN-57: no recibe notificaciones de recomendaciones. */
  silenciado?: boolean
  /** RN-48: cuándo marcó "Soy mayor de 18 años". */
  mayorDeEdadEn: Instante
  creadoEn: Instante
  /**
   * RN-64: quién lo creó si fue un registro asistido. `codigo` es el que llegó por SMS al celular del
   * trabajador; se borra cuando lo aprueba.
   */
  asistido?: { porUsuarioId?: Id; porAdministrador?: boolean; en: Instante; codigo?: string }
  /** RN-50: selfie del prestador para los oficios que exigen verificación (el cliente usa CU-02). */
  selfie?: VerificacionIdentidad
  /** RN-63: oculto por reportes hasta que el administrador lo revise. */
  oculto?: boolean
}

export type TipoPublicacion = 'puntual' | 'empleo'

/** RN-56: para cuándo. La fecha (YYYY-MM-DD) se elige dentro de los próximos 7 días. */
export type CuandoPublicacion = { tipo: 'hoy' } | { tipo: 'semana' } | { tipo: 'fecha'; dia: string }

/** Quien publica o contrata: un usuario o un negocio (el negocio actúa desde el simulador). */
export interface ParteTrabajos {
  tipo: 'usuario' | 'negocio'
  id: Id
}

export type EstadoPublicacion = 'activa' | 'cerrada' | 'vencida' | 'retirada'

/** RN-59 y CU-88: por qué se cerró. */
export type MotivoCierrePublicacion = 'ya_consegui' | 'cupos_llenos' | 'contratado' | 'vencida' | 'retirada'

/** RN-58 / CU-80 */
export interface Interesado {
  trabajadorId: Id
  mensaje: string
  en: Instante
  chatId: Id
}

/** RN-56: necesidad (trabajo puntual) u oferta de empleo con cupos. Nunca lleva la dirección exacta. */
export interface Publicacion {
  id: Id
  autor: ParteTrabajos
  tipo: TipoPublicacion
  oficioId: Id
  descripcion: string
  municipioId: Id
  /** Barrio o vereda. */
  sector: string
  cuando: CuandoPublicacion
  fotos: string[]
  /** Pesos, o "a convenir". Sin valor = no lo dijo. */
  presupuesto?: number | 'a_convenir'
  /** Solo en empleos. */
  empleo?: { cupos: number; horario: string; pago: string }
  estado: EstadoPublicacion
  motivoCierre?: MotivoCierrePublicacion
  creadaEn: Instante
  venceEn: Instante
  renovaciones: number
  /** CU-83 1a: ya se le preguntó si quiere renovarla. */
  avisoRenovarEnviado?: boolean
  interesados: Interesado[]
  /** CU-79: trabajadores a los que se les notificó. */
  notificadosA: Id[]
  /** CU-79 1a: se amplió a municipios cercanos. */
  ampliada?: boolean
  /** RN-63: oculta por reportes hasta que el administrador la revise. */
  oculta?: boolean
}

/** RN-52: chat de Trabajos entre quien contrata y el trabajador, ligado a un perfil o a una publicación. */
export interface ChatTrabajo {
  id: Id
  contratante: ParteTrabajos
  trabajadorId: Id
  publicacionId?: Id
  /**
   * V10, La Plaza (CU-101): conversación sobre una publicación del Mercado. `contratante` es el
   * comprador y `trabajadorId` el vendedor; no hay oficios ni "Contraté a".
   */
  plazaPublicacionId?: Id
  creadoEn: Instante
  ultimoMensajeEn: Instante
  /** CU-77 3a: cerrado por un reporte. Los demás cierres se calculan (domain/rules/acuerdos.ts). */
  cerradoPorReporte?: { por: Id; en: Instante }
  /** Usuario → cuántos mensajes del chat ya leyó. */
  leidos: Record<Id, number>
}

export type TipoMensajeTrabajo = 'texto' | 'foto' | 'audio' | 'numero' | 'acuerdo' | 'sistema'

export interface MensajeTrabajo {
  id: Id
  chatId: Id
  /** Id del usuario o negocio que escribe, o 'sistema'. */
  de: Id | 'sistema'
  tipo: TipoMensajeTrabajo
  texto?: string
  foto?: string
  audio?: ArchivoGuardado
  /** RN-51: tarjeta con el número que alguien decidió compartir. */
  numero?: string
  /** Tarjeta de "Contraté a" (CU-82). */
  acuerdoId?: Id
  en: Instante
}

/**
 * CU-82: propuesto ("Contraté a", espera al trabajador) · rechazado · confirmado (cuenta en el
 * perfil, RN-60) · terminado (pueden calificarse, CU-84) · cerrado (se acabó el plazo o ya se calificaron).
 */
export type EstadoAcuerdo = 'propuesto' | 'rechazado' | 'confirmado' | 'terminado' | 'cerrado'

/** RN-61: del usuario al trabajador. Pública. */
export interface CalificacionTrabajador {
  estrellas: number
  etiquetas: string[]
  resena?: string
  /** CU-84 4a: el trabajador responde una sola vez. */
  respuesta?: { texto: string; en: Instante }
  en: Instante
}

/** RN-61: del trabajador al usuario. Solo la ven los trabajadores. */
export interface CalificacionContratante {
  pagoLoAcordado: boolean
  respetoElTrato: boolean
  en: Instante
}

export interface AcuerdoTrabajo {
  id: Id
  contratante: ParteTrabajos
  trabajadorId: Id
  publicacionId?: Id
  chatId: Id
  estado: EstadoAcuerdo
  propuestoEn: Instante
  confirmadoEn?: Instante
  terminadoEn?: Instante
  /** Decisión 22: cuándo se preguntó "¿Ya terminó?". */
  preguntaTerminoEn?: Instante
  cerradoEn?: Instante
  calificaciones: { alTrabajador?: CalificacionTrabajador; alContratante?: CalificacionContratante }
}

/** CU-85 */
export interface AlertaTrabajo {
  id: Id
  usuarioId: Id
  oficioId: Id
  municipioId: Id
  creadaEn: Instante
  venceEn: Instante
  cerradaEn?: Instante
  motivoCierre?: 'aviso' | 'vencida'
}

/** CU-86 paso 2 */
export type MotivoReporte = 'cobro' | 'oferta_falsa' | 'ilegal' | 'ofensas' | 'otro'

export interface ReporteTrabajos {
  id: Id
  autorId: Id
  objetivo: { tipo: 'publicacion' | 'perfil' | 'chat'; id: Id }
  motivo: MotivoReporte
  texto?: string
  en: Instante
  /** pendiente: cuenta para ocultar (RN-63) · descartado y atendido: ya lo revisó el administrador. */
  estado: 'pendiente' | 'descartado' | 'atendido'
}

/** Conteo de algo en un día del reloj simulado (clave YYYY-MM-DD). */
export interface ConteoDia {
  dia: string
  cantidad: number
}

// ---------- V10: La Plaza (P13: CU-89 a CU-114, RN-67 a RN-88) ----------
// Muro de cada municipio: Noticias, Comunidad y Mercado. Los nombres llevan "Plaza" para no
// confundirse con las publicaciones de Trabajos. La denuncia de contenido es `DenunciaPlaza` y el
// reporte que envía un domiciliario es `ReporteDomiciliario`.

export type SeccionPlaza = 'noticia' | 'comunidad' | 'mercado'

/** Sección 8 de P13. */
export type EstadoPublicacionPlaza = 'pendiente' | 'publicada' | 'rechazada' | 'oculta' | 'vendida' | 'vencida' | 'eliminada'

/** RN-69: nuevo (sus publicaciones esperan aprobación) o confiable. */
export type NivelPlaza = 'nuevo' | 'confiable'
export type VerificacionPlaza = 'ninguna' | 'entidad' | 'reportero' | 'negocio'
export type RolPlaza = 'usuario' | 'moderador' | 'admin'
export type MotivoDenunciaPlaza = 'falso' | 'ofensivo' | 'victimas_o_menores' | 'estafa' | 'prohibido' | 'spam' | 'otro'

/** Quien publica en La Plaza: un usuario o un negocio (el negocio actúa desde el simulador). */
export interface AutorPlaza {
  tipo: 'usuario' | 'negocio'
  id: Id
}

/**
 * Nivel, verificación y rol en La Plaza. Va aparte para no tocar `Usuario`. Se crea al primer uso
 * (nuevo, sin verificación, rol usuario).
 */
export interface PerfilPlaza {
  autor: AutorPlaza
  nivel: NivelPlaza
  verificacion: VerificacionPlaza
  /** "Alcaldía de Barbosa", "Tránsito Barbosa"… */
  nombreVerificado?: string
  rol: RolPlaza
  publicacionesAprobadas: number
  /** CU-91: sin valor, debe aceptar las reglas antes de publicar. */
  aceptoReglasEn?: Instante
}

export interface MedioPlaza {
  id: Id
  tipo: 'imagen' | 'video'
  /** Id del archivo en IndexedDB (`platform/archivos.ts`) o URL fija (fotos del seed, empiezan por "/"). */
  ref: string
  refMiniatura: string
  ancho: number
  alto: number
  duracionSeg?: number
  /** 1 a 5 */
  orden: number
}

export interface PublicacionPlaza {
  id: Id
  autor: AutorPlaza
  municipioId: Id
  seccion: SeccionPlaza
  categoria: string
  /** Obligatorio en Mercado. */
  titulo?: string
  texto: string
  /** Solo Mercado; null = a convenir. */
  precio?: number | null
  estado: EstadoPublicacionPlaza
  /** Motivo de rechazo, retiro u ocultamiento. */
  motivoEstado?: string
  urgente: boolean
  fijadaHasta?: Instante
  /** CU-109, RN-75: cuándo salió la alerta a todo el municipio (una urgente sin cupo no la tiene). */
  alertaEnviadaEn?: Instante
  /** Solo Mercado (RN-73). */
  venceEn?: Instante
  /** RN-73: cuándo se avisó que vence en 3 días (se borra al renovar). */
  avisoVencimientoEn?: Instante
  reporteOrigenId?: Id
  /** Crédito si viene de un reporte de domiciliario. */
  creditoReportero?: string
  medios: MedioPlaza[]
  totalComentarios: number
  totalMeGusta: number
  totalDenuncias: number
  /** Veces que se pidió el enlace para compartir (CU-100), para las métricas. */
  totalCompartidos?: number
  creadaEn: Instante
  publicadaEn?: Instante
  editadaEn?: Instante
}

export type EstadoComentarioPlaza = 'visible' | 'oculto' | 'eliminado'

/** CU-98. Respuestas de un solo nivel (RN-79): `padreId` siempre apunta a un comentario sin padre. */
export interface ComentarioPlaza {
  id: Id
  publicacionId: Id
  autor: AutorPlaza
  padreId?: Id
  texto: string
  estado: EstadoComentarioPlaza
  /** Fase 3: por qué lo ocultaron o retiraron (lo ve su autor). */
  motivoEstado?: string
  totalDenuncias: number
  creadoEn: Instante
  eliminadoEn?: Instante
}

/** CU-99. Uno por usuario y publicación (RN-78). */
export interface MeGustaPlaza {
  publicacionId: Id
  usuarioId: Id
  creadoEn: Instante
}

export type EstadoDenunciaPlaza = 'abierta' | 'aceptada' | 'descartada'

/** CU-103. Una por usuario y elemento (RN-78). `aceptada` si el contenido se retiró. */
export interface DenunciaPlaza {
  id: Id
  tipoObjetivo: 'publicacion' | 'comentario'
  objetivoId: Id
  /** La publicación (la misma, o la del comentario). */
  publicacionId: Id
  denuncianteId: Id
  motivo: MotivoDenunciaPlaza
  detalle?: string
  estado: EstadoDenunciaPlaza
  revisadaPor?: Id
  revisadaEn?: Instante
  creadaEn: Instante
}

export type TipoSancionPlaza = 'un_dia' | 'siete_dias' | 'permanente'

/** CU-111, RN-85. Solo La Plaza: la cuenta de DomiApp sigue activa. */
export interface SancionPlaza {
  id: Id
  usuarioId: Id
  tipo: TipoSancionPlaza
  motivo: string
  desde: Instante
  /** null = permanente */
  hasta: Instante | null
  aplicadaPor: Id
  publicacionId?: Id
  levantadaEn?: Instante
  levantadaPor?: Id
}

export type EstadoReportePlaza = 'nuevo' | 'publicado' | 'descartado'

/**
 * CU-104: lo que un domiciliario manda desde la calle. Lo revisa un moderador en PlazaSim y, si lo
 * publica como noticia (CU-107), el domiciliario recibe el premio en el rodamiento (RN-86).
 */
export interface ReportePlaza {
  id: Id
  domiciliarioId: Id
  municipioId: Id
  /** Una línea. */
  texto: string
  /** 1 a 3 fotos. */
  fotos: MedioPlaza[]
  /** Se toma sola de la ubicación del domiciliario al enviarlo. */
  punto: Punto
  /** Por defecto apagado: el crédito dice "un domiciliario DomiApp". */
  mostrarNombre: boolean
  estado: EstadoReportePlaza
  publicacionId?: Id
  motivoDescarte?: string
  /** RN-86: solo si se publicó. Se descuenta del rodamiento del día en que se publicó (`revisadoEn`). */
  premioAplicado: boolean
  revisadoPor?: Id
  revisadoEn?: Instante
  creadoEn: Instante
}

export type EstadoRecogidaPlaza = 'esperando_vendedor' | 'confirmada' | 'rechazada'

/** Fase 6: quién entró a La Plaza y cuántos enlaces se compartieron, por municipio y día del reloj simulado. */
export interface ActividadDiaPlaza {
  municipioId: Id
  /** claveDia (AAAA-MM-DD). */
  dia: string
  /** Usuarios distintos que abrieron el feed de ese municipio ese día. */
  visitantes: Id[]
  compartidos: number
}

/** Fase 6: una fila de la tabla de métricas de PlazaSim. */
export interface DiaMetricasPlaza {
  dia: string
  publicaciones: number
  visitantes: number
  compartidos: number
  mandados: number
}

/** Fase 6 (P13, sección 10): métricas de un municipio en los últimos días. */
export interface MetricasPlaza {
  municipioId: Id
  /** Del más antiguo a hoy. */
  dias: DiaMetricasPlaza[]
  totales: {
    publicaciones: number
    /** Personas distintas en todo el periodo (no la suma de los días). */
    visitantes: number
    compartidos: number
    mandados: number
    /** Ahora mismo, no del periodo. */
    pendientes: number
    alertasHoy: number
  }
}

/**
 * CU-102: "Pedir que me lo traigan". El comprador la pide, el vendedor confirma dónde se recoge y el
 * comprador pide el mandado con el flujo de siempre (el servidor pone esta dirección como origen).
 */
export interface SolicitudRecogidaPlaza {
  id: Id
  publicacionId: Id
  compradorId: Id
  vendedorId: Id
  /** Conversación de La Plaza entre los dos (CU-101). */
  chatId: Id
  estado: EstadoRecogidaPlaza
  /** RN-88: dónde se recoge. Solo la ven el vendedor y el domiciliario del mandado. */
  direccion?: Lugar
  motivoRechazo?: string
  /** El mandado que pidió el comprador. */
  servicioId?: Id
  creadaEn: Instante
  respondidaEn?: Instante
}

/** Lo que queda en la bitácora de moderación de La Plaza. `moderadorId` es 'sistema' en lo automático. */
export interface AccionModeracionPlaza {
  id: Id
  moderadorId: Id
  accion:
    | 'aprobar'
    | 'rechazar'
    | 'ocultar'
    | 'restablecer'
    | 'retirar'
    | 'verificar'
    | 'cambiar_rol'
    | 'sancionar'
    | 'levantar_sancion'
    | 'palabras'
    | 'fijar'
    | 'desfijar'
    | 'urgente'
    | 'convertir_reporte'
    | 'descartar_reporte'
  tipoObjetivo: 'publicacion' | 'comentario' | 'usuario' | 'reporte' | 'palabras'
  objetivoId: Id
  motivo?: string
  creadaEn: Instante
}
