# Eventos en tiempo real: del bus simulado al WebSocket

## Hoy (simulación)

Cada pestaña es un teléfono. `src/mock/bus.ts` reparte eventos con `BroadcastChannel('domiapp')` entre pestañas del mismo navegador, y `src/mock/index.ts` los traduce a los `EventoTiempoReal` del contrato (`src/api/contratos.ts`), que son lo único que ven las vistas:

| Evento del bus (`EventoBus`) | Quién lo emite | Carga | Se entrega a la app como |
| --- | --- | --- | --- |
| `db` | `mock/db.ts` después de cada escritura (`escribir`/`mutar`) y al reiniciar | — | `{ tipo: 'cambio' }` a todas las pestañas |
| `usuario:actualizado` | `avisarUsuario()` en `mock/server/util.ts` (aprobaciones, suspensión, notificaciones, preferencias…) | `usuarioId` | `{ tipo: 'cambio' }` |
| `sms` | `auth.enviarCodigo` | `deviceId`, `celular`, `codigo` | `{ tipo: 'sms', celular, codigo }` solo al teléfono que lo pidió (banner de SMS simulado) |
| `sesion:cerrada` | `auth` al abrir sesión de un prestador en otro celular y `/sim` (RN-40) | `usuarioId`, `deviceId`, `motivo` | `{ tipo: 'sesion:cerrada', motivo }` solo al teléfono anterior |
| `bitacora` | servidor simulado | — | no llega a la app (solo `/sim`) |

Con `cambio` la app vuelve a pedir lo que muestra (`useDatos`, `sesion.refrescar()`, preferencias de aviso en `App.vue`). Es grueso a propósito: simple y siempre correcto, pero en producción sería demasiado tráfico.

## Mañana (WebSocket)

- Conexión: `wss://api.domiapp.co/v1/tiempo-real?token=<jwt>` (o el token en el primer mensaje). Encabezado/parámetro `deviceId` para RN-40.
- Mensajes JSON `{ tipo, ...carga, en }` (`en` = hora del servidor en ms). El servidor solo manda a cada usuario lo suyo (por `usuarioId` y, en los dirigidos al teléfono, por `deviceId`).
- Al conectar: `{ tipo: 'hola', ahora }` para sincronizar el reloj (`reloj.ahora`).
- Latido cada 25 s (`ping`/`pong`); al reconectar, la app hace un `GET` de lo que tenga en pantalla porque pudo perder eventos (no hay reenvío garantizado).
- Con la app cerrada o en segundo plano los avisos importantes llegan por **push** (FCM/APNs) con la misma `Notificacion` (ver `migracion-movil.md`).

### Eventos servidor → app

El evento `cambio` se divide en eventos por recurso. La implementación HTTP de `TiempoRealApi` puede seguir emitiendo `{ tipo: 'cambio' }` hacia las vistas actuales (compatibilidad) y, poco a poco, exponer los finos.

| Evento | Carga | A quién | Reemplaza / para qué |
| --- | --- | --- | --- |
| `hola` | `ahora` | quien se conecta | sincronizar el reloj |
| `sms` | `celular`, `codigo` | solo en entornos de prueba; en producción el SMS es real | `sms` |
| `sesion:cerrada` | `motivo` | `deviceId` anterior del prestador | `sesion:cerrada` (RN-40) |
| `usuario:actualizado` | `usuario: Usuario` | el usuario | aprobación, rechazo, verificación, suspensión y su fin (CU-10, CU-11, CU-60) |
| `oferta:nueva` | `oferta: OfertaServicio` | el prestador | pantalla completa con 30 s (CU-21, RN-28) |
| `oferta:retirada` | `servicioId`, `motivo: 'vencida' \| 'tomada' \| 'cancelada'` | el prestador | cerrar la oferta |
| `servicio:actualizado` | `vista: VistaServicio` (ya filtrada para quien recibe) | cliente(s) y prestador del servicio | estados, llegada (CU-23), códigos validados, precio propuesto (CU-19), cancelaciones, chat reabierto (CU-31) |
| `ubicacion:prestador` | `servicioId`, `punto`, `rumbo?`, `en` | el cliente del servicio | mover el marcador; reemplaza la animación con `recorrido` |
| `busqueda:otra-ronda` | `servicioId`, `preguntaHasta` | el cliente | CU-66 |
| `chat:mensaje` | `servicioId`, `mensaje: MensajeChat` | la otra parte | CU-28 |
| `chat-negocio:mensaje` | `negocioId`, `mensaje: MensajeNegocio` | el cliente | CU-30 |
| `pedido:actualizado` | `vista: VistaPedido` | el cliente | confirmación del negocio, pago, domiciliario (CU-37..CU-40) |
| `ruta:actualizada` | `ruta: RutaVista` | clientes con pedido en la ruta | cupos, mínimo, salida (CU-69, CU-70) |
| `trabajo:actualizado` | `resumen: ResumenTrabajo` | el prestador | retardos, vuelta a la fila (RN-42) |
| `rodamiento:actualizado` | `resumen: ResumenRodamiento` | el prestador | rodamiento generado, pago confirmado o rechazado (CU-50, CU-51) |
| `notificacion:nueva` | `notificacion: Notificacion`, `sinLeer` | el usuario | centro de notificaciones y campana; sonido/vibración según preferencias |
| `queja:actualizada` | `queja: QuejaVista` | autor y, si es prestador, el afectado | CU-58, CU-59, RN-25 |
| `caso:actualizado` | `caso: CasoAtencion` | el usuario del caso | CU-61 |
| `mapa:prestadores` | `PrestadorEnMapa[]` | clientes en Inicio (suscripción por municipio) | marcadores del mapa, cada 15 s |
| `chat-trabajos:mensaje` | `chatId`, `mensaje: MensajeTrabajo` | la otra parte | CU-77; también el cierre del chat por reporte o por fin de la calificación |
| `publicacion:actualizada` | `resumen: ResumenPublicacion` | quien publicó y sus interesados | nuevo interesado, cierre, vencimiento, renovación, "en revisión" (CU-79 a CU-81, CU-86) |
| `acuerdo:actualizado` | `acuerdo: VistaAcuerdo` | contratante y trabajador | contratación propuesta, aceptada o rechazada, terminado, calificaciones (CU-82, CU-84) |
| `plaza-publicacion:nueva` | `publicacion: PublicacionPlazaVista` | quien tiene abierto el feed de ese municipio y sección (canal `plaza:{municipioId}:{seccion}`) | La Plaza (V10, CU-89): la publicación aprobada o publicada de inmediato aparece sin recargar |
| `plaza-publicacion:actualizada` | `publicacion: PublicacionPlazaVista` | el autor y quien la tiene abierta | aprobada, rechazada con motivo, editada, eliminada (CU-95, CU-105); si deja de estar publicada sale del feed |
| `plaza-comentario:nuevo` | `publicacionId`, `comentario: ComentarioPlazaVista` | quien tiene abierta la publicación (canal `plaza-publicacion:{id}`) | CU-98: el comentario o la respuesta aparece sin recargar. El aviso al autor va por `notificacion:nueva` |
| `plaza-comentario:eliminado` | `publicacionId`, `comentarioId` | quien tiene abierta la publicación | quitarlo o dejar "Este comentario fue eliminado" |
| `plaza-megusta:actualizado` | `publicacionId`, `total` | quien tiene abierto el feed o la publicación | CU-99: el contador sin recargar (el Me gusta no notifica) |
| `plaza-perfil:actualizado` | `perfil: MiPerfilPlaza` | el autor | pasa a Confiable al llegar a 3 aprobadas (RN-69); desde la fase 3 también al aceptar las reglas, al recibir o levantarse una sanción (`sancion`) y al volver a Nueva por un retiro (RN-70). Con sanción, la pantalla abierta cambia el formulario por el aviso sin recargar |
| `plaza-contenido:oculto` | `tipo: 'publicacion' \| 'comentario'`, `id`, `publicacionId` | quien tiene abierto el feed o la publicación | CU-113: al llegar a 3 denuncias, o cuando un moderador lo oculta o lo retira, sale de la vista sin recargar (el autor lo sigue viendo con el aviso) |
| `plaza-contenido:restablecido` | `tipo`, `id`, `publicacionId` | quien tiene abierto el feed o la publicación | CU-106: vuelve a mostrarse |
| `plaza-denuncia:nueva` | `tipo`, `id`, `total` | los moderadores del municipio (canal `plaza-moderacion:{municipioId}`) | CU-106: la cola de denuncias se actualiza sin recargar |
| `plaza:alerta` | `alerta: AlertaPlaza` (`municipioId`, `municipio`, `publicacionId`, `titulo`, `texto`, `autorUsuarioId?`) | todas las sesiones del municipio (canal `municipio:{municipioId}`, al que se suscribe la app al iniciar sesión), menos el autor | CU-109, RN-75: noticia urgente con cupo. La app abre la hoja "Alerta en …" con sonido y vibración, esté en la pantalla que esté. En el celular va además como push de alta prioridad. En el simulador es el evento `plaza:alerta` del bus y `AlertaPlaza.vue` (montada en `App.vue`) mira si es de su municipio |
| `plaza-reporte:nuevo` | `reporte: ReportePlazaVista` | los moderadores del municipio (canal `plaza-moderacion:{municipioId}`) | CU-104: la cola de reportes se actualiza sin recargar |
| `plaza-reporte:actualizado` | `reporte: ReportePlazaVista` | el domiciliario que lo envió | CU-107: publicado (con el premio) o descartado; su lista cambia sin recargar. El aviso va por `notificacion:nueva` |
| `plaza-recogida:actualizada` | `recogida: RecogidaPlazaVista` | el comprador y el vendedor (cada uno con su vista: el comprador nunca recibe la dirección, RN-88) | CU-102: pedida, confirmada, rechazada o con mandado; el panel de la conversación y el detalle cambian sin recargar. Los avisos van por `notificacion:nueva` y el texto del sistema por `chat-trabajos:mensaje` |
| `plaza-publicacion:vencimiento` | `publicacionId`, `estado: 'publicada' \| 'vencida'`, `venceEn` | el autor | CU-112, RN-73: aviso 3 días antes y vencimiento a los 30; Mis publicaciones muestra Renovar sin recargar |
| `perfil-trabajador:actualizado` | `perfil: MiPerfilTrabajador` | el trabajador | verificación aprobada, "Disponible hoy" apagado, oficio unido o rechazado, oculto por reportes (CU-72 a CU-74, CU-87) |

### Eventos app → servidor

| Evento | Carga | Quién | Notas |
| --- | --- | --- | --- |
| `ubicacion` | `punto`, `precision`, `rumbo?`, `en` | prestador en turno o activo | cada 5–10 s en servicio, cada 30 s esperando; en segundo plano lo manda el servicio de ubicación nativo |
| `presencia` | — | cualquier usuario con sesión | hoy `mock/presencia.ts` (latido de 5 s que impide que los bots actúen por un usuario real); en producción basta con la conexión abierta |
| `suscribir` / `desuscribir` | `canal` (`servicio:{id}`, `mapa:{municipioId}`, `plaza:{municipioId}:{seccion}`, `plaza-publicacion:{id}`, `plaza-moderacion:{municipioId}`, `municipio:{municipioId}`) | la pantalla que lo necesita | para no mandar ubicaciones a quien no está mirando |
| `pong` | — | todos | latido |

Todo lo que cambia datos (aceptar, validar código, enviar mensaje…) sigue yendo por REST (`contratos-api.md`): el WebSocket solo avisa.

## Qué desaparece con el backend

`mock/lider.ts` (pestaña líder con `navigator.locks`), el Temporizador y los bots (`mock/bots/*`) pasan a ser trabajos del servidor: vencimiento de ofertas (30 s), rondas de búsqueda (5 min), espera de RN-31 (3 min), rodamiento diario, vencimiento de retardos y fin de suspensiones. De Trabajos (`avanzarPublicaciones`, `avanzarAcuerdos` y los bots de `mock/bots/trabajos.ts`): vencer publicaciones y avisar para renovar, apagar "Disponible hoy" a medianoche, preguntar "¿Ya terminó?" a los 30 días y marcar terminado a los 7 más, cerrar la calificación a los 15 días, pasar al historial los chats sin mensajes y vencer las alertas de "Avísame".
