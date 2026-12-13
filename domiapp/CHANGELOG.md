# Cambios

## v0.10.0: La Plaza, paquete P13
- Fase 1, publicaciones y feed (CU-89 a CU-95, CU-105): pestaña **Plaza** en las dos apps, con Noticias, Comunidad y Mercado del municipio de la cuenta (se puede mirar otro), chips de categoría, la noticia fijada arriba hasta que vence, 20 por página con "Cargar más" y detalle con carrusel de fotos. Publicar con categoría, texto de 10 a 3.000 caracteres y hasta 5 fotos de la cámara o la galería (se guardan en 1280 px con una miniatura de 400 px; en el Mercado, título, precio o "A convenir" y al menos una foto). En Noticias solo publican la alcaldía, las entidades y los reporteros verificados. Las cuentas nuevas quedan "En revisión" hasta que un moderador aprueba; a la tercera aprobada pasan a Confiable y publican de inmediato. Si una nueva edita algo ya publicado, vuelve a revisión. "Mis publicaciones" con el estado y el motivo del rechazo, editar y eliminar (nada se borra de verdad). La base simulada pasa a la versión 11 sin borrar datos, con 15 publicaciones de ejemplo y cuentas de prueba nuevas (moderadora, administrador y alcaldía). En el simulador, sección La Plaza: "Actuar como" y la cola de revisión con Aprobar y Rechazar con motivo. Componentes nuevos de diseño: `UiFotos`, `UiImagen` y `UiCarrusel`.
- Fase 2, interacción (CU-98 a CU-100, CU-114): comentarios en el detalle de cada publicación, con respuestas de un solo nivel (responder a una respuesta queda en el mismo hilo), hasta 1.000 caracteres, etiqueta "Autor" para quien publicó y Eliminar el propio (si tenía respuestas, queda "Este comentario fue eliminado"). Lo que comenta un teléfono le aparece al otro sin recargar. Avisos: "comentó tu publicación" al autor y "respondió tu comentario" a quien comentó, nunca a uno mismo; los Me gusta no avisan. Me gusta con un toque (uno por persona) y Compartir, que abre el menú del teléfono o copia el enlace a la página pública `/pl/:id`. Esa página se ve sin sesión, invita a descargar DomiApp y dice "ya no está disponible" si la publicación no está publicada. La semilla de La Plaza trae 24 comentarios de ejemplo y el contador de comentarios ahora es el real. En el simulador, "Un vecino comenta" para probar los avisos con una sola pestaña. Corregido en la documentación: el texto de una publicación llega hasta 3.000 caracteres (no 2.000).

## v0.9.0: Trabajos, paquete P12
- Entrega 1, la base sin pantallas: lista de 37 oficios con sus sinónimos, reglas de Trabajos (búsqueda sin tildes con sinónimos, orden de resultados con "Disponible hoy" primero y puestos para nuevos, límite de recomendaciones, vencimientos, texto prohibido, plazos para calificar y reportes) y valores en `CONFIG.trabajos`. La base simulada pasa a la versión 10 sin borrar los datos de prueba. En el simulador, sección Trabajos con un probador de sinónimos.
- Entrega 2, perfil de trabajador (CU-72, CU-73, CU-74): "Además tengo un oficio" desde el Perfil y al crear la cuenta (cliente, domiciliario o conductor de carga). Casilla de mayor de 18, hasta 3 oficios con años de experiencia (se buscan con las palabras de la gente o se eligen por categoría; lo que no está queda en revisión) y municipios. "Mi perfil de trabajador" dice si apareces y por qué no, pide la verificación en aseo y cuidado (el cliente con su verificación de identidad, el domiciliario con una selfie que aprueba el administrador), tiene "Disponible hoy" hasta la medianoche, edición (descripción, tarifa, herramientas, 6 fotos) y "Así te ven", sin el teléfono. Registro asistido: alguien crea el perfil de otra persona, que lo aprueba con el código del SMS. Seed con 13 trabajadores en los 4 municipios y dos cuentas de prueba nuevas. En el simulador: selfies por revisar, códigos de los registros asistidos y registro asistido como administrador.
- Entrega 3, buscar y contactar (CU-75, CU-76, CU-77, CU-85): pestaña "Trabajos" en la app de clientes, con "Buscar trabajador" y "Ofertas" (esta llegó en la entrega 4). La búsqueda entiende las palabras de la gente, muestra primero a los del municipio y después a los "Cercanos", con los disponibles hoy arriba; filtros de cercanos, disponibles hoy y verificados; "¿Quisiste decir…?" cuando no reconoce el oficio, Negocios para quien busca un vendedor y, si no hay nadie, buscar en municipios vecinos o "Avísame" (dura 30 días y avisa cuando alguien registra el oficio). Perfil del trabajador con reseñas y respuestas, sin el teléfono. Chat de Trabajos con texto, fotos, notas de voz y "Compartir mi número", que pasa al historial a los 15 días sin mensajes; mensajes sin leer en la pestaña y en "Mi perfil de trabajador" (por donde entra el domiciliario). Quien no tiene una pestaña abierta responde solo. En el simulador: "Un vecino le escribe" y las alertas activas.
- Entrega 4, publicar y postularse (CU-78 a CU-81, CU-83): en Ofertas, "Publicar lo que necesito" en 5 pasos (trabajo o empleo con cupos, texto con el oficio que sugiere lo que escribiste, barrio o vereda y para cuándo, fotos y presupuesto o cupos, horario y pago, y resumen). Si el texto le cobra al trabajador o habla de algo ilegal no se publica y dice por qué. Al publicar se avisa a los trabajadores del oficio que van al municipio: máximo 5 avisos al día por trabajador, que también los puede silenciar, y 15 por publicación. Si no hay nadie, se puede enviar a los municipios cercanos. El trabajador dice "Me interesa" con un mensaje corto y se abre un chat; quien publicó ve a los interesados con su perfil. "Mis publicaciones", "Ya conseguí" (avisa a los interesados) y renovar (se pregunta un día antes de vencer, 2 h antes en las de "para hoy"). Filtro "Para mí" en Ofertas para quien tiene oficio y pestaña "Trabajos" en la app de prestadores para quien tiene perfil de trabajador. Los trabajadores bot se postulan solos. Seed con 4 publicaciones (una de la Frutería con 3 cupos y otra a punto de vencer). En el simulador: publicaciones activas, recomendaciones de hoy, el escenario "Nadie se postula" y "Un negocio publica un empleo".
- Entrega 5, acuerdo y calificación (CU-82, CU-84): en el chat, quien contrata toca "Contraté a" y el trabajador responde "Sí, acordamos" o "Todavía no"; al aceptar, el trabajo cuenta en su perfil (deja de ser "nuevo" al tercero), la puntual se cierra y el empleo cuando llena los cupos. En un trabajo puntual hay una sola propuesta pendiente a la vez. Después de contratar, el cliente puede pedir un acarreo o ir a la ferretería. Cualquiera marca "Trabajo terminado" (si nadie lo hace, a los 30 días se pregunta "¿Ya terminó?" y a los 7 días más se marca solo) y los dos se califican durante 15 días: al trabajador con estrellas, etiquetas y reseña, que puede responder una vez; a quien contrata, si pagó lo acordado y si respetó el trato, que solo ven los trabajadores en la publicación, en Ofertas y en el chat. Pantalla "Mis trabajos" en las dos apps. Los bots contratan, aceptan, terminan y califican; el negocio llena sus cupos. En el simulador: "Contratar a" en nombre del negocio, los acuerdos en curso y el escenario "Trabajador no acepta". Primera prueba de punta a punta de Trabajos con dos teléfonos.
- Entrega 6, moderación (CU-86, CU-87, CU-88): "Reportar" en el perfil del trabajador, en la publicación y en el chat, con motivo y texto opcional. Desde el chat, el reporte lo cierra para los dos; un perfil o una publicación se ocultan con 3 reportes de personas distintas y a quien responde le llega "en revisión" (en la publicación lo ve con un aviso). Lo oculto no sale en búsquedas, Ofertas ni recomendaciones, y no se abren chats nuevos con él. En el simulador: Reportes (descartar, que vuelve a mostrar y reinicia el conteo; retirar; suspender la cuenta), oficios escritos en "Otro" (unir a un oficio como sinónimo, aprobar como oficio nuevo o rechazar, con aviso al trabajador) y la lista de oficios (crear, activar o desactivar, sinónimos y "exige verificado", que avisa a quien deja de verse). El seed trae una publicación con 2 reportes, un perfil con 1 y "Tejedora" pendiente. Cierre de la v9: demo en `docs/demos/v9.md`, contratos y eventos de Trabajos documentados y versión 0.9.0.

## Sin versión: diseños para comparar
- Botón para cambiar el diseño de la pantalla actual (solo en desarrollo). El Diseño 1 es siempre la vista original.
- "Llevarme", Diseños 2 y 3: destino opcional con tarifa base de $3.500, direcciones escritas a mano, referencias con texto, foto, video (20 s) y audio (60 s), direcciones guardadas con su referencia, y quién viaja (yo, un niño u otra persona).
- "Llevarme", Diseño 2 corregido: sin la opción de niño; nombre, nota, foto y audio opcionales para otra persona; y elegir moto (cualquiera por defecto, grande o bajita) en vez de la forma de pago (le paga directo al domiciliario). La moto pedida se busca primero; si no hay, va otra y se le avisa al cliente.
- "Recoger un paquete", Diseños 2 y 3: advertencia y referencia (nota, foto o audio) si la dirección no está en el mapa, direcciones guardadas como atajo, todo opcional sobre el paquete con respuestas rápidas, quién paga (quien pide o quien recibe) en vez de la forma de pago, y resumen en el chat. Sin punto en el mapa se cobra la base de $4.000. El Diseño 3 lo pide todo en una pantalla y resume en una guía de envío.
- "Mandado de compras", Diseños 2 y 3: consejos al inicio y al final en vez de "Dónde comprar" y de la forma de pago; cada producto con cantidad, lugar, foto y audio (vale con el nombre, con solo un audio, o con una foto y la cantidad); qué hacer si no hay algo; notas con texto o audio; y aviso de que la compra puede pasar de $100.000, que el domiciliario ve antes de aceptar. La lista llega al chat en un solo mensaje. Cada lugar distinto después del primero suma $1.000 y se avisa al armar la lista. El Diseño 3 estrena estilo: libreta de mercado.
- Un niño puede viajar sin destino definido: se lo dice al domiciliario. Siguen el responsable, la foto de la entrega y la emergencia.
- Al aceptar, el resumen del cliente entra como primeros mensajes del chat; si cambia el domiciliario, el nuevo también lo recibe.
- Con tarifa base, el domiciliario puede proponer otro precio hasta validar el código de recogida (en compras, hasta marcar la primera). Si el cliente no acepta, sigue la base y puede cancelar sin castigo.
- "Pago o consignación", Diseño 2: dónde pagar opcional (con direcciones escritas a mano, nota, foto, audio y direcciones guardadas), respuestas rápidas de qué se paga, foto o audio del recibo, valor opcional (lo acuerdan en persona) con aviso si pasa de $500.000, y perfil de cada responsable antes de elegirlo (estrellas, aspectos, moto y comentarios). Sin dónde pagar va la tarifa base y el domiciliario paga donde le quede más cerca. El resumen y el recibo llegan al chat al aceptar.
- "Acarreo", Diseño 2: dirección de carga obligatoria (escrita a mano con referencia, y se puede guardar) y descarga opcional; "¿Qué es?" con texto, foto, video o audio (al menos uno) y respuestas rápidas, sin "Cuánto"; elegir vehículo (motocarguero, camioneta de estacas, turbo o camión, con su capacidad; "No sé, que me aconsejen" por defecto) en vez del tamaño; notas en texto o audio; y consejos en vez de la forma de pago. El vehículo pedido se busca primero; si no hay, va uno más grande y se avisa. El resumen llega al chat y, mientras acuerdan el precio, el conductor puede decir "No lo puedo hacer" sin rechazo ni queja. Nuevo conductor de prueba con camión grande.
- Los domiciliarios de prueba tienen un retrato dibujado en toda la app.
- Botón para probar el color de la app (solo en desarrollo): nueve colores o cualquiera. Cambia íconos, marcos, barras, botones, logo y mapa. Los Diseños 3 conservan sus colores.
- Corregido: si el domiciliario cancela con compras hechas, el siguiente recibe la lista desde cero (sin marcas, precios ni transferencia acordada). El caso en atención al cliente queda con quien canceló y dice que el mandado sigue; antes de cancelar se le advierte.
- Corregido: en el inicio y en el seguimiento, lo que flota sobre el mapa (saludo, "domiciliarios en turno", Volver) ya no queda encima de las hojas que suben desde abajo.
- Corregido: en el lugar de compra y en el de pago ya no sale la espera de 3 minutos ni "Nadie ha aparecido", y al cliente le dice que llegó al lugar de compra o de pago.

## v0.8.0: Fase 5, V8 (moderación, historial y preparación para celular)
- Actividad con filtros por tipo y estado; detalle con la línea de tiempo del servicio, sin datos del prestador (RN-23).
- Bloquear a un domiciliario y desbloquearlo; el motor de asignación nunca más se lo ofrece (CU-57, RN-24).
- Quejas con categoría, descripción y foto, con su estado y respuesta; el domiciliario también puede quejarse de un cliente (CU-58, CU-26 2a).
- Domiciliario: quejas del mes (x de 6) con las automáticas, aviso de evaluación al llegar a 6, e historial por día con lo cobrado (CU-59, RN-25, RN-30).
- Casos en atención al cliente visibles para el usuario, y chat reabierto por reclamo (CU-61, CU-31).
- Centro de notificaciones con campana y preferencias de sonido y vibración (la emergencia vibra siempre).
- Simulador: sección Moderación (responder quejas, resolver casos, reabrir y cerrar chats, suspender al llegar a 6).
- Accesibilidad AA: el naranja de botones pasa a un tono más oscuro (#c94a0e) y los grises de texto también; foco visible, movimiento reducido, regiones vivas en los avisos.
- Aviso sin conexión, componentes de error con "Reintentar", PWA instalable y código separado por partes (el mapa se carga aparte).
- Pruebas: 149 unitarias, reglas de negocio con 100 % de líneas, y 3 de punta a punta con Playwright (una con dos teléfonos).
- Documentos para la migración: contratos de API, eventos en tiempo real y paso a celular; README con cuentas de prueba.
- Corregido: en algunas pantallas de la V7 no salía el botón Volver.

## v0.7.0: Fase 4, V7 (pedidos a negocios y rutas compartidas)
- Negocios: mi municipio, otro municipio o pueblos cercanos; categorías, búsqueda, abierto o cerrado según el reloj e insignia de ruta. Los de otros municipios solo aparecen con una ruta abierta hacia el del cliente (CU-35, CU-71, RN-38, RN-43).
- Perfil del negocio con catálogo por secciones, reseñas y favorito; carrito con notas o pedido escrito a mano (CU-36, CU-56).
- Chat persistente con el negocio y tarjetas de pedido; el negocio confirma productos y total o avisa si falta algo (CU-30, CU-37).
- Forma de pago de RN-16: transferir todo, transferir el pedido o todo contraentrega; datos de la cuenta, comprobante y "pago no aparece" (CU-38, CU-39).
- El negocio pide domiciliario ya o programado. El domiciliario ve el negocio, lo que adelanta (con el aviso de más de $100.000) y lo que cobra; el código de recogida se lo da el negocio (CU-40, RN-41).
- Rutas compartidas: precio fijo por pedido, salida, hora límite y cupos; cierre con y sin mínimo; servicio con varias entregas, un código por parada y comisión de $400 (CU-69, CU-70, RN-44, RN-45, RN-17).
- Reseña del negocio después del pedido, favoritos, y chats y pedidos en Actividad (CU-55).
- Simulador: sección Negocios (confirmar, falta un producto, confirmar pago, pago no aparece, pedir domiciliario ya o programado, cerrar ruta, salir ya) y escenarios nuevos.
- Corregido: el formulario de entrega y pago seguía abierto después de confirmarlo; ahora se ve un resumen con "Cambiar".
- Corregido: el seguimiento repetía el nombre del negocio en el punto de recogida, y textos como "Faltan 1 pedido" o "6:00 p. m..".

## v0.6.0: Fase 4, V6 (llevar personas, mandados y acarreos)
- Llevarme: solo clientes verificados y solo código de recogida (CU-32, RN-26).
- Traslado de un niño: el cliente elige un domiciliario responsable (★ 4,5 o más, en turno). Si no acepta, elige otro; sin responsables no deja seguir. Foto de la entrega obligatoria y devolución a quien lo envió si nadie lo recibe a los 3 min (CU-33, CU-34, CU-47, RN-12).
- Botón de emergencia en los traslados (mantener 2 s): alerta al administrador con la ubicación, avisa al contacto de confianza y ofrece llamar al 123 (CU-64, RN-37).
- Mandado de compras: lista con renglones, lugares opcionales, tarifa de $4.000 a $10.000, "no había", tope de adelanto de $100.000 con transferencia acordada y foto de la factura en lugar del código de recogida (CU-43, CU-46, CU-65, RN-15, RN-35).
- Pago de servicios o consignación con responsable: recoge el dinero, paga, sube el recibo y vuelve donde el cliente (CU-45).
- Acarreo: solo conductores de carga, 10 min de búsqueda, carga con tamaño y foto, precio por acordar desde $12.000 y códigos al cargar y al descargar (CU-48).
- Simulador: escenarios "Compra de más de $100.000" y "Nadie recibe al niño", alertas de emergencia y detalle por tipo de servicio.
- Corregido: la lista de compras se salía de la pantalla a 360 px (los fieldset no se encogían).
- Corregido: con un cliente real, el bot domiciliario se quedaba esperando la transferencia de una compra grande.
- Corregido: el domiciliario seguía viendo "Esperando a que salgan" después de validar el código de entrega.

## v0.5.0: Fase 3, V4 + V5 (núcleo del servicio)
- Cliente: pedir la recogida de un paquete. Origen y destino por búsqueda, ubicación, direcciones guardadas o mapa. Tarifa o "por acordar", forma de pago y dos códigos (CU-17, CU-18, CU-44, CU-49, RN-09, RN-13, RN-34).
- Búsqueda de prestador: el domiciliario en turno más cercano recibe la oferta por 30 s; si no responde, cuenta como rechazo y pasa al siguiente. Ronda de 5 min y pregunta de otra ronda de 3 min (CU-20, CU-22, CU-66, RN-28, RN-29, RN-42).
- Prestador: oferta a pantalla completa con sonido; servicio en curso con mapa, llegada, espera de 3 min, teclado del código, falta de código, precio por acordar, cobrar y finalizar, y cancelar (CU-21, CU-24, CU-25, CU-26, CU-19, CU-67, RN-30, RN-31).
- Seguimiento con el marcador moviéndose según el reloj simulado, aviso con sonido al llegar, chat temporal con fotos y ubicación, y llamada simulada sin números (CU-23, CU-28, CU-29, RN-21, RN-22).
- Cancelar del cliente con el mensaje de RN-32 y compensación de $500; calificaciones de los dos lados; al terminar no se ven datos del otro (CU-27, CU-53, CU-54, RN-23).
- Bots que actúan por el cliente o el prestador cuando nadie usa esa cuenta, y escenarios en el simulador: nadie acepta, prestador cancela, falta el código, nadie aparece, precio sin acuerdo.
- Corregido: el teclado del código no validaba al escribir el cuarto dígito.

## v0.3.0: Fase 2, V3 (turnos, retardos y rodamiento)
- Domiciliario: iniciar y terminar turno, cronómetro y avance hacia las 3 h mínimas. Al terminar antes, aviso y 30 min de retardo (CU-12, CU-13, CU-14).
- Saldo de retardo de máximo 60 min. Espera de 5 o 10 min al volver a la fila, que se descuenta del saldo y vence a los 7 días. Desde el tercer rechazo del día, 10 min por rechazo (RN-42, RN-06, CU-16).
- Conductor de carga: activarse y desactivarse sin turno mínimo ni retardos (CU-15).
- Rodamiento: cierre diario a la medianoche del reloj simulado con $200 por servicio, $400 por ruta compartida, −$500 por viaje perdido y saldo a favor; periodo gratis de 60 días (CU-50, RN-03, RN-46, RN-32).
- Pagar rodamiento con los datos de la cuenta y foto del comprobante. Sin pagarlo no se puede iniciar turno ni activarse (CU-51, CU-52).
- Ganancias: estado del rodamiento, lo que lleva hoy, historial con desglose por día y lo cobrado a clientes.
- Simulador: periodo gratis, confirmar o rechazar pagos, sumar rechazos y retardo. Datos sembrados con un domiciliario con deuda y otro con saldo de retardo.
- Corregido: con una cuenta suspendida, abrir `/sim` desde la barra de direcciones llevaba a la pantalla de suspensión.

## v0.2.0: Fase 1, V2 (cuentas, registro y verificación)
- Registro del cliente con código SMS simulado, política de datos y nivel básico (CU-01, CU-03).
- Iniciar sesión con celular, Google o Apple simulados; cuentas de prueba en desarrollo (CU-04).
- Verificación de identidad con cédula y selfie, aprobada o rechazada con motivo desde el simulador (CU-02, CU-10).
- Perfil: datos, direcciones guardadas con búsqueda y mapa, contacto de confianza (CU-05).
- Registro del domiciliario y del conductor de carga en 7 pasos, con validación de placa y documentos (CU-06, CU-07, CU-08).
- Pantalla de pendiente con el estado de cada documento y reenvío de los rechazados.
- Sesión única del prestador por teléfono (RN-40) y pantalla de cuenta suspendida (RN-25).
- Simulador: aprobar y rechazar, marcar responsables (CU-11), suspender, auto-aprobar.
- Corregido: guardar una dirección elegida en el mapa fallaba porque el punto era un objeto reactivo de Vue.

## v0.1.0: Fase 1, V1 (base, diseño móvil y simulador)
- Proyecto Vue 3 + TypeScript + Tailwind v4 + Pinia + Vue Router, solo formato móvil (máximo 430 px, áreas seguras).
- Componentes base y catálogo en `/design`.
- Tipos del dominio y constantes de las 47 reglas de negocio en `domain/config.ts`.
- Datos sembrados: 4 municipios, unas 45 direcciones, 4 clientes, 12 domiciliarios, 3 conductores de carga y 10 negocios.
- Servidor simulado en `localStorage` compartido entre pestañas, con latencia, reloj acelerable y una sola pestaña líder.
- Contratos en `api/` que la versión real implementará con las mismas firmas.
- Panel de simulación `/sim`: reloj, entrar como, bitácora, reinicio.
