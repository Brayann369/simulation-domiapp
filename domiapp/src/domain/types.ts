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
