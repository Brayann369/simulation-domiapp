# Contratos de la API: endpoints REST propuestos

Este documento traduce cada interfaz de `src/api/contratos.ts` a endpoints HTTP para el backend real. Las vistas y los stores solo conocen esas interfaces; hoy las implementa `src/mock/server/*` y mañana una implementación HTTP (`src/api/http/*`) con **las mismas firmas**. `src/api/index.ts` elegirá la implementación según `VITE_API_MODE` (`mock` | `http`).

Los tipos de dominio (`Usuario`, `Servicio`, `Pedido`, `Rodamiento`…) están en `src/domain/types.ts` y viajan tal cual en JSON.

## Convenciones

| Tema | Regla |
| --- | --- |
| Base | `https://api.domiapp.co/v1` |
| Formato | JSON UTF-8. Fechas como **milisegundos epoch** (`number`), igual que hoy (`en`, `creadoEn`, `venceEn`…). Dinero en **pesos enteros** (COP, sin decimales). |
| Autenticación | `Authorization: Bearer <token>` (JWT de acceso de 15 min + token de renovación). El token reemplaza a `Sesion` en `sessionStorage`; en el celular se guarda en almacenamiento seguro (ver `migracion-movil.md`). |
| Dispositivo | Encabezado `X-Device-Id` en todas las llamadas: con él se aplica RN-40 (un prestador, un celular) y se enrutan los SMS de prueba. |
| Rol | El servidor decide qué ve cada quien a partir del token; **los filtros de privacidad son del servidor** (RN-22 sin celulares, RN-23 sin datos del prestador al terminar, el prestador nunca ve los códigos). |
| Idempotencia | Las acciones `POST` que cambian estado aceptan `Idempotency-Key` (reintentos por mala señal no duplican aceptar, finalizar, pagar…). |
| Paginación | Las listas que hoy devuelven todo (`historial`, `listar` notificaciones, `misQuejas`) aceptan `?limite=&antesDe=` (cursor por fecha). |
| Tiempo real | Los cambios llegan por WebSocket (`eventos-tiempo-real.md`); tras un evento la app vuelve a pedir el recurso con estos endpoints. |

### Errores

Cuerpo de error único, que el cliente convierte en `ApiError(codigo, mensaje)` (`src/api/errores.ts`):

```json
{ "codigo": "codigo_invalido", "mensaje": "Código incorrecto. Revisa e inténtalo de nuevo." }
```

| `codigo` (`CodigoError`) | HTTP |
| --- | --- |
| `datos_invalidos`, `celular_invalido`, `politica_no_aceptada` | 400 |
| `texto_no_permitido` (V9, CU-78 5a: el mensaje dice por qué) | 422 |
| `transicion_invalida` (V10: la publicación de La Plaza no admite esa acción en su estado) | 409 |
| `sin_sesion` | 401 |
| `no_permitido`, `sin_verificar`, `celular_no_verificado` | 403 |
| `reglas_no_aceptadas`, `sancionado` (V10: La Plaza pide aceptar las reglas antes de la primera publicación; la cuenta tiene una sanción vigente en La Plaza) | 403 |
| `no_encontrado`, `no_registrado` | 404 |
| `celular_registrado`, `servicio_en_curso`, `ya_en_turno`, `fuera_de_turno`, `turno_incompleto`, `rodamiento_pendiente`, `nada_que_pagar` | 409 |
| `codigo_invalido`, `codigo_vencido` | 422 |
| `espera_reenvio` | 429 (con `Retry-After`) |
| `limite_reportes` (V10: el domiciliario ya envió los 5 reportes de La Plaza del día, RN-86) | 429 |
| `limite_activas` (V10: ya tiene 5 publicaciones activas en el Mercado, o 10 si es negocio verificado, RN-72) | 429 |
| `limite_promociones` (V10: el negocio ya publicó la promoción del día, RN-74) | 429 |
| `red` | lo genera el cliente cuando no hay respuesta (sin HTTP) |
| `almacenamiento_lleno` | solo existe en el mock (localStorage lleno) |

En la tabla de cada módulo, la columna **Errores** lista los códigos propios de esa acción; `sin_sesion` y `red` aplican a todo lo que requiere sesión.

---

## `auth` · `AuthApi` (P01: CU-01..CU-08)

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `enviarCodigo` | `POST /auth/codigo` | `{ celular }` | `{ reenviarEn }` | `celular_invalido`, `espera_reenvio` |
| `verificarCodigo` | `POST /auth/codigo/verificar` | `{ celular, codigo }` | `204` | `codigo_invalido`, `codigo_vencido` |
| `existeCelular` | `GET /auth/celulares/{celular}` | — | `{ existe, rol? }` | `celular_invalido` |
| `registrarCliente` | `POST /auth/clientes` | `DatosRegistroCliente` | `Sesion` + tokens | `celular_no_verificado`, `celular_registrado`, `politica_no_aceptada`, `datos_invalidos` |
| `registrarPrestador` | `POST /auth/prestadores` | `DatosRegistroPrestador` (fotos: ver *Archivos*) | `Sesion` + tokens | igual que cliente |
| `iniciarSesion` | `POST /auth/sesiones` | `{ celular }` (requiere el código verificado) | `Sesion` + tokens | `celular_no_verificado`, `no_registrado` |
| `iniciarSesionSocial` | `POST /auth/sesiones/social` | `{ proveedor: 'google' \| 'apple', idToken }` | `ResultadoSocial` | `datos_invalidos` |
| `cuentasSociales` | — | solo mock (cuentas de prueba del selector simulado) | — | — |
| `cuentasDemo` / `entrarComoDemo` | — | solo mock y entorno de pruebas | — | — |
| `cerrarSesion` | `DELETE /auth/sesiones/actual` | — | `204` | — |
| `estadoSesion` | — | local: lee el token guardado y el último `sesion:cerrada` recibido | — | — |
| `usuarioActual` | `GET /yo` | — | `Usuario \| null` | — |

Notas: con `proveedor: 'apple'` el backend valida el `identityToken` de Apple (RN-40, ver `migracion-movil.md`). Iniciar sesión como prestador en otro celular cierra la anterior y emite `sesion:cerrada` al dispositivo viejo.

## `perfil` · `PerfilApi` (CU-02, CU-05)

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `actualizarDatos` | `PATCH /yo` | `{ nombre?, correo?, foto? }` | `Usuario` | `datos_invalidos` |
| `guardarDireccion` | `PUT /yo/direcciones/{id}` (crear: `POST /yo/direcciones`) | `DireccionGuardada` sin `id` | `Usuario` | `datos_invalidos` |
| `eliminarDireccion` | `DELETE /yo/direcciones/{id}` | — | `Usuario` | `no_encontrado` |
| `guardarContactoConfianza` | `PUT /yo/contacto-confianza` (quitar: `DELETE`) | `ContactoConfianza` | `Usuario` | `datos_invalidos` |
| `solicitarVerificacion` | `POST /yo/verificacion` | `{ cedulaFoto, selfie }` | `Usuario` | `no_permitido` (ya verificado o en revisión) |
| `actualizarDocumentos` | `PUT /yo/documentos` | `{ cedula?, vehiculo?, documentos[] }` | `Usuario` (vuelve a revisión, CU-10) | `datos_invalidos` |

## `geo` · `GeoApi`

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `municipios` | `GET /municipios` | — | `Municipio[]` | — |
| `buscarDirecciones` | `GET /direcciones?texto=&municipioId=` | — | `Direccion[]` | — |
| `describirPunto` | `GET /geo/punto?lat=&lng=` | — | `{ texto, municipioId, fueraDelPueblo }` | — |
| `prestadoresDisponibles` | `GET /prestadores/disponibles?municipioId=` | — | `PrestadorEnMapa[]` (posición redondeada, sin identidad) | — |

## `trabajo` · `TrabajoApi` (P02: CU-12..CU-15, CU-52)

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `resumen` | `GET /prestador/trabajo` | — | `ResumenTrabajo` | `no_permitido` (no es prestador) |
| `iniciarTurno` | `POST /prestador/turno` | — | `ResumenTrabajo` | `rodamiento_pendiente`, `ya_en_turno` |
| `terminarTurno` | `DELETE /prestador/turno` | `{ aceptaRetardo? }` | `ResumenTrabajo` | `servicio_en_curso`, `fuera_de_turno`, `turno_incompleto` |
| `activar` | `PUT /prestador/activo` | `{ activo }` | `ResumenTrabajo` | `rodamiento_pendiente` |

Mientras está en turno o activo, el prestador envía su ubicación por el WebSocket (`ubicacion:prestador`), no por REST.

## `rodamiento` · `RodamientoApi` (P09: CU-50, CU-51)

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `resumen` | `GET /prestador/rodamiento` | — | `ResumenRodamiento` | — |
| `pagar` | `POST /prestador/rodamiento/pagos` | `{ comprobante }` (archivo) | `ResumenRodamiento` | `nada_que_pagar` |

V10 (RN-86): cada `Rodamiento` trae `premiosReporte` (reportes de La Plaza que se publicaron ese día) y `premio` (`premiosReporte × CONFIG.plaza.premioReportePesos`, hoy $500 provisional). El premio se resta de la comisión como la compensación por cancelaciones, también en el periodo gratis, y lo que sobra queda a favor. `ResumenRodamiento.hoy` suma `premiosReporte`.

## `servicios` · `ServiciosApi` (P03, P04, P05, P07, P08)

Recurso: `/servicios/{id}`. Toda respuesta `VistaServicio` ya viene filtrada para quien mira (`soy`, `puede`, `puedeV6`, `puedeV8`).

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `cotizar` | `POST /servicios/cotizacion` | `SolicitudServicio` | `Cotizacion` | `datos_invalidos` |
| `solicitar` | `POST /servicios` | `SolicitudServicio` | `VistaServicio` (estado `buscando`, con los dos códigos para el cliente) | `no_permitido`, `servicio_en_curso`, `sin_verificar` |
| `activo` | `GET /servicios/activo` | — | `VistaServicio \| null` (204 si no hay) | — |
| `obtener` | `GET /servicios/{id}` | — | `VistaServicio` | `no_encontrado` |
| `historial` | `GET /servicios?limite=&antesDe=` | — | `VistaServicio[]` | — |
| `programados` | `GET /servicios/programados` | — | `VistaServicio[]` | — |
| **Cliente** | | | | |
| `otraRonda` | `POST /servicios/{id}/otra-ronda` | `{ seguir }` | `VistaServicio` | `no_permitido` |
| `cancelar` | `POST /servicios/{id}/cancelacion` | — | `ResultadoCancelacion` | `no_permitido` |
| `responderPrecio` | `POST /servicios/{id}/precio/respuesta` | `{ acepta }` | `VistaServicio` | `no_permitido` |
| `calificarPrestador` | `POST /servicios/{id}/calificacion` | `Omit<Calificacion,'en'>` | `204` | `no_permitido` (ya calificó) |
| `responsablesDisponibles` | `GET /responsables?lat=&lng=` | — | `ResponsableDisponible[]` (máx. 5) | — |
| `elegirResponsable` | `PUT /servicios/{id}/responsable` | `{ prestadorId }` | `VistaServicio` | `no_permitido` |
| **Prestador** | | | | |
| `ofertaActual` | `GET /prestador/oferta` | — | `OfertaServicio \| null` | — |
| `aceptar` | `POST /servicios/{id}/aceptacion` | — | `VistaServicio` | `no_encontrado` (la oferta venció) |
| `rechazar` | `POST /servicios/{id}/rechazo` | — | `204` | `no_encontrado` |
| `proponerPrecio` | `POST /servicios/{id}/precio` | `{ valor }` | `VistaServicio` | `datos_invalidos`, `no_permitido` |
| `marcarLlegada` | `POST /servicios/{id}/llegada` | — | `VistaServicio` | `no_permitido` |
| `validarCodigo` | `POST /servicios/{id}/codigo` | `{ codigo }` | `VistaServicio` | `codigo_invalido` |
| `reportarFaltaCodigo` | `POST /servicios/{id}/falta-codigo` | — | `VistaServicio` (pasa a `archivado`) | `no_permitido` |
| `finalizar` | `POST /servicios/{id}/finalizacion` | — | `VistaServicio` | `no_permitido` |
| `cancelarComoPrestador` | `POST /servicios/{id}/cancelacion-prestador` | `{ motivo: 'nadie_aparecio' \| 'otro' }` | `204` | `no_permitido` |
| `calificarCliente` | `POST /servicios/{id}/calificacion-cliente` | `Omit<Calificacion,'en'\|'aspectos'>` | `204` | `no_permitido` |
| `actualizarCompras` | `PATCH /servicios/{id}/compras` | `{ items: [{ id, comprado?, precio?, noHabia? }] }` | `VistaServicio` | `no_permitido` |
| `subirComprobante` | `POST /servicios/{id}/comprobante` | `{ foto, total }` | `VistaServicio` | `no_permitido` (pasa el tope sin transferencia) |
| `acordarTransferencia` | `POST /servicios/{id}/transferencia-acordada` | — | `VistaServicio` | `no_permitido` |
| `subirFotoEntrega` | `POST /servicios/{id}/foto-entrega` | `{ foto }` | `VistaServicio` | `no_permitido` |
| `devolverNino` | `POST /servicios/{id}/devolucion` | — | `VistaServicio` | `no_permitido` |
| **Ambos** | | | | |
| `llamar` | `POST /servicios/{id}/llamadas` | — | `{ conectada }` + datos de la llamada enmascarada (ver `migracion-movil.md`) | `no_permitido` |
| `emergencia` | `POST /servicios/{id}/emergencias` | `{ punto }` (ubicación actual) | `{ contactoAvisado }` | `no_permitido` |

### "Llevarme" con destino opcional (Diseños 2 y 3)

Campos opcionales de `SolicitudServicio` y `Servicio`; solo aplican a `tipo: 'personas'`.

| Campo | Regla |
| --- | --- |
| `origen` / `destino`: `sinPunto`, `referencia { texto?, foto?, video?, audio? }` | `sinPunto`: dirección escrita a mano, el servidor pone el centro del pueblo como punto aproximado. Sin ninguna referencia responde `datos_invalidos`. |
| `destinoPorDefinir` | Se ignora `destino`. También se permite con `paraNino`. |
| `viajero { quien: 'yo' \| 'nino' \| 'otra', nombre?, referencia? }` | `nombre` es opcional con `otra` (el Diseño 3 lo exige en la pantalla). Si viene, `aceptar` publica el resumen como primeros mensajes del chat. |
| `moto: 'grande' \| 'bajita'` | Opcional, no cambia el precio. Se ofrece primero a esas motos, luego a otras y al final a otros vehículos. Usa `Vehiculo.porte`, que hoy solo tienen los domiciliarios de prueba: falta pedirlo en el registro. `Cotizacion.motos` dice cuántas hay de cada tipo. |
| `formaPago: 'directo'` | El cliente no eligió: paga en efectivo o por transferencia. Solo en `personas` y en el paquete y las compras de los Diseños 2 y 3. |
| `tarifaBase` (respuesta) | Falta el destino o algún punto y nada conocido queda fuera del pueblo: se cobra el mínimo del pueblo. `proponerPrecio` y `responderPrecio` valen también en `en_camino_recoger`. |
| `precioAcordado`, `sinAcuerdoBase` (respuesta) | El cliente aceptó o no otro precio. Con `sinAcuerdoBase`, cancelar no cuenta como rechazo ni genera queja. |

La oferta (`OfertaServicio`) nunca incluye referencias: solo las ve quien acepta, y se ocultan al terminar el servicio. `DireccionGuardada` gana `sinPunto` y `adjuntos { foto?, video?, audio? }`.

### "Recoger un paquete" (Diseños 2 y 3)

| Campo | Regla |
| --- | --- |
| `paquete { paga: 'cliente' \| 'recibe', referencia? }` | Solo con `tipo: 'mandado'` y `subtipo: 'paquete'`. `paga` dice a quién le cobra el domiciliario. Si viene, `origen` y `destino` aceptan `sinPunto` y `referencia` con las reglas de arriba, vale `formaPago: 'directo'` y `aceptar` publica el resumen en el chat. Sin él, el paquete funciona como en el Diseño 1. |
| `descripcion` | Opcional: la oferta avisa si falta. |
| `destino` | Obligatorio: se ignora `destinoPorDefinir`. |
| `tarifaBase` (respuesta) | Falta un punto: se cobra el mínimo de los mandados ($4.000), con las mismas reglas para acordar otro precio. |
| `paga` (oferta) | A quién le cobra. Las referencias no van en la oferta. |

### "Mandado de compras" (Diseños 2 y 3)

| Campo | Regla |
| --- | --- |
| `preferenciasCompra { siNoHay: 'preguntar' \| 'parecido' \| 'no_llevar', pasaTope?, audioNotas? }` | Solo con `tipo: 'mandado'` y `subtipo: 'compras'`. Si viene, `destino` acepta `sinPunto` y `referencia`, vale `formaPago: 'directo'` y `aceptar` publica el resumen y la lista en el chat. Sin él, las compras funcionan como en el Diseño 1. |
| `listaCompras[] { texto, cantidad?, lugar?, foto?, audio? }` | Una fila vale con `texto`, con solo `audio`, o con `foto` y `cantidad`; las vacías se ignoran. Sin `texto`, el servidor la nombra "Producto 2 (audio)". Hasta 40 filas y 15 fotos. |
| `lugares` | Se ignora lo que envíe el cliente: salen de las filas, sin repetir (no distingue mayúsculas ni tildes). |
| `tarifaBase` (respuesta) | Dirección sin punto: $4.000 más los recargos por lugares y productos. Se puede acordar otro precio hasta que el domiciliario marque la primera compra. |
| `puedeV6.acordarTransferencia` | Con `pasaTope`, también antes de que la suma pase de $100.000. |
| `compras { lugares, pasaTope }` (oferta) | Sin fotos, audios ni notas. |
| Mensaje `tipo: 'lista'` (chat) | No repite los datos: se pinta con `Servicio.listaCompras`. |

Al terminar el servicio se ocultan las fotos y los audios de la lista, salvo si el chat se reabre por un reclamo.

### Si el domiciliario cancela con compras hechas (todos los diseños)

`cancelacion-prestador` quita `comprado`, `precio` y `noHabia` de la lista y `transferenciaAcordada`: el siguiente domiciliario compra todo desde el inicio. Abre el caso "Compras a medias", que ven el cliente y quien canceló, no el siguiente. Si cancela el cliente, el mandado termina y el caso es "Mandado cancelado con compras".

En el lugar de compra (`en_camino_recoger`) y en el de pago (`en_camino_entregar` sin comprobante) no hay a quién esperar: `cancelarPorNoShow` es `false` y `esperaNoShowHasta` se ignora.

### "Pago o consignación" (Diseño 2)

| Campo | Regla |
| --- | --- |
| `pago.abierto: true` | Marca el pago del Diseño 2. Vale `formaPago: 'directo'` y `destinoPorDefinir` (el domiciliario paga donde le quede más cerca, con tarifa base). Sin él, el pago funciona como en el Diseño 1. |
| `pago.que` | Puede ir vacío si hay `pago.referencia` con foto, audio o texto. |
| `pago.donde`, `pago.valor` | Opcionales: `''` y `0`. Con dirección de pago, `donde` toma su texto. El valor real queda en el `total` del recibo. |
| `pago.referencia` | Foto o audio del recibo, o datos de la cuenta. No va en la oferta: se publica en el chat al aceptar y se oculta al terminar. |

### "Acarreo" (Diseño 2)

| Campo | Regla |
| --- | --- |
| `carga.vehiculo` | Marca el acarreo del Diseño 2: `'motocarro_carga'`, `'camioneta'`, `'camion'` (turbo), `'camion_grande'` o `'no_se'`. Vale `formaPago: 'directo'` y `destinoPorDefinir` (el destino queda "Donde diga el cliente"). Sin él, el acarreo funciona como en el Diseño 1. |
| `carga.descripcion` | Puede ir vacía si hay `carga.referencia` con foto, video o audio; si no hay nada, `datos_invalidos`. El texto de la referencia pasa a `descripcion`. |
| `carga.cantidad`, `carga.tamano` | Solo en el Diseño 1. |
| `carga.referencia`, `carga.audioNotas` | Foto, video y audio de la carga, y audio de las notas (el texto va en `notas`). No van en la oferta (salvo la foto en `carga.foto`): se publican en el chat al aceptar. |

La tarifa siempre es por acordar (sin tarifa base). `cotizar` devuelve `vehiculosCarga`: conductores activos con cada vehículo. La oferta va primero a quien tiene el vehículo pedido, luego a los más grandes y al final a los más pequeños; si va otro, el cliente recibe el aviso. Los conductores pueden registrarse con `camion_grande`.

`retirarse(id)` → `POST /servicios/{id}/retirarse`: solo el conductor de un acarreo del Diseño 2 en `acordando_precio` (`puedeV6.retirarse`). Sin rechazo ni queja; el servicio vuelve a `buscando` sin él (evento `prestador_se_retira`).

`perfilResponsable(prestadorId)` → `GET /responsables/{id}` → `PerfilResponsable`: nombre, foto, calificación y cuántas tiene, servicios, antigüedad, vehículo sin placa, promedio de atención, recorrido y presentación, y los comentarios más recientes sin datos de quien los escribió. Solo clientes; `no_encontrado` si no es responsable o ya no está activo. En la demo se completan con comentarios de muestra.

## `chat` · `ChatApi` (CU-28, RN-21)

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `mensajes` | `GET /servicios/{id}/mensajes` (marca leídos) | — | `MensajeChat[]` | `no_permitido` (chat oculto) |
| `enviar` | `POST /servicios/{id}/mensajes` | `{ texto?, foto?, punto? }` | `MensajeChat` | `no_permitido`, `datos_invalidos` |

## `negocios` · `NegociosApi` (P06: CU-35, CU-55, CU-56, CU-69, CU-71)

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `categorias` | `GET /negocios/categorias` | — | `string[]` | — |
| `listar` | `GET /negocios?alcance=&municipioId=&categorias=a,b&texto=` | — | `ResumenNegocio[]` | — |
| `obtener` | `GET /negocios/{id}` | — | `DetalleNegocio` | `no_encontrado` |
| `marcarFavorito` | `PUT /yo/favoritos/{negocioId}` (quitar: `DELETE`) | — | `204` | `no_encontrado` |
| `favoritos` | `GET /yo/favoritos` | — | `ResumenNegocio[]` | — |
| `resenar` | `POST /pedidos/{pedidoId}/resena` | `{ estrellas, texto? }` | `204` | `no_permitido` (ya reseñó o no entregado) |
| `rutas` | `GET /rutas` | — | `RutaVista[]` | — |

## `pedidos` · `PedidosApi` (CU-36..CU-40, CU-70)

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `enviar` | `POST /pedidos` | `{ negocioId, items[], textoLibre?, notas?, rutaId? }` | `VistaPedido` | `no_permitido` (cerrado, sin ruta, sin cupos), `datos_invalidos` |
| `obtener` | `GET /pedidos/{id}` | — | `VistaPedido` | `no_encontrado` |
| `mios` | `GET /pedidos` | — | `VistaPedido[]` | — |
| `definirEntrega` | `PUT /pedidos/{id}/entrega` | `{ destino, formaPago }` | `VistaPedido` | `no_permitido` |
| `subirComprobante` | `POST /pedidos/{id}/comprobante` | `{ foto }` | `VistaPedido` | `no_permitido` |
| `cancelar` | `POST /pedidos/{id}/cancelacion` | — | `VistaPedido` | `no_permitido` (ya hay domiciliario) |
| `responderPropuestaRuta` | `POST /pedidos/{id}/propuesta-ruta` | `{ acepta }` | `VistaPedido` | `no_permitido` |

## `chatNegocio` · `ChatNegocioApi` (CU-30)

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `chats` | `GET /chats-negocio` | — | `ResumenChatNegocio[]` | — |
| `mensajes` | `GET /chats-negocio/{negocioId}/mensajes` (crea el chat y marca leídos) | — | `MensajeNegocio[]` | `no_encontrado` |
| `enviar` | `POST /chats-negocio/{negocioId}/mensajes` | `{ texto?, foto?, punto? }` | `MensajeNegocio` | `datos_invalidos` |

## `moderacion` · `ModeracionApi` (V8: CU-57..CU-61)

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `bloquearPrestador` | `POST /servicios/{servicioId}/bloqueo` | `{ motivo? }` | `204` | `no_permitido` (ya bloqueado o sin prestador) |
| `desbloquear` | `DELETE /yo/bloqueados/{prestadorId}` | — | `204` | `no_encontrado` |
| `bloqueados` | `GET /yo/bloqueados` | — | `BloqueoVista[]` (sin datos del prestador, RN-23) | — |
| `presentarQueja` | `POST /quejas` | `{ servicioId? \| pedidoId?, categoria, descripcion, foto? }` | `QuejaVista` | `no_permitido` (ya se quejó de ese servicio), `datos_invalidos` |
| `misQuejas` | `GET /quejas` | — | `QuejaVista[]` | — |
| `quejasRecibidas` | `GET /prestador/quejas?mes=AAAA-MM` | — | `{ delMes, maximo, lista }` | `no_permitido` |
| `casos` | `GET /casos` | — | `CasoAtencion[]` | — |

## `notificaciones` · `NotificacionesApi` (V8)

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `listar` | `GET /notificaciones?limite=50` | — | `Notificacion[]` | — |
| `sinLeer` | `GET /notificaciones/sin-leer` | — | `{ total }` → `number` | — |
| `marcarLeidas` | `POST /notificaciones/leidas` | `{ ids? }` (sin ids: todas) | `204` | — |
| `preferencias` | `GET /yo/preferencias-notificacion` | — | `PreferenciasNotificacion` | — |
| `guardarPreferencias` | `PUT /yo/preferencias-notificacion` | `PreferenciasNotificacion` | `204` | `datos_invalidos` |
| *(nuevo)* registrar push | `PUT /yo/dispositivos/{deviceId}` | `{ plataforma: 'android' \| 'ios', tokenPush }` | `204` | — |

## `trabajos` · `TrabajosApi` (V9: P12, CU-72..CU-88)

Directorio de oficios y bolsa de empleo. No confundir con `trabajo` (turnos del prestador, V3). Trabajos no usa el núcleo del servicio: no hay asignación, códigos, rodamiento ni comisión (RN-62). Las reglas están en `domain/rules/oficios.ts`, `trabajadores.ts`, `publicaciones.ts`, `acuerdos.ts` y `reportes.ts`; los valores, en `CONFIG.trabajos`.

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `oficios` | `GET /trabajos/oficios` | — | `CategoriaOficios[]` (oficios activos con sus sinónimos, RN-49) | — |
| `miPerfil` | `GET /trabajos/perfil` | — | `MiPerfilTrabajador \| null` (estado de cada oficio, verificación, si aparece y por qué no, "así te ven") | — |
| `registrarOficios` | `POST /trabajos/perfil` | `DatosRegistroOficios` | `MiPerfilTrabajador` | `datos_invalidos` (sin la casilla de mayor de 18, más de 3 oficios, municipio inválido), `no_permitido` (ya tiene perfil) |
| `actualizarPerfil` | `PATCH /trabajos/perfil` | `CambiosPerfilTrabajador` | `MiPerfilTrabajador` | `datos_invalidos` (descripción de más de 500, más de 6 fotos…) |
| `disponibleHoy` | `PUT /trabajos/perfil/disponible-hoy` | `{ activo }` | `MiPerfilTrabajador` (vence a la medianoche, RN-54) | `no_permitido` (perfil sin activar) |
| `enviarSelfieTrabajos` | `POST /trabajos/perfil/selfie` | `{ selfie }` (id de archivo) | `MiPerfilTrabajador` | `no_permitido` (solo prestadores; el cliente usa CU-02) |
| `registrarAsistido` | `POST /trabajos/asistido` | `DatosRegistroAsistido` | `{ celular }`; el servidor envía el SMS con el código (RN-64) | `datos_invalidos` (celular propio…), `no_permitido` (ya tiene perfil, cuenta en revisión o suspendida) |
| `asistidoPendiente` | `GET /trabajos/asistido` | — | `AsistidoPendiente \| null` | — |
| `confirmarAsistido` | `POST /trabajos/asistido/confirmar` | `{ codigo, aceptaPolitica }` | `MiPerfilTrabajador` | `codigo_invalido`, `politica_no_aceptada` |
| `rechazarAsistido` | `DELETE /trabajos/asistido` | — | — (borra el perfil pendiente) | — |

Las selfies (aprobar o rechazar con motivo) y el registro asistido hecho por el administrador van en el panel de administración. El perfil público nunca trae el celular (RN-51).

Entrega 3, buscar y contactar:

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `buscar` | `GET /trabajos/trabajadores?texto=&oficio=&cercanos=&hoy=&verificados=&ampliado=` | — | `ResultadoBusquedaTrabajadores`: oficio reconocido, parecidos (CU-75 2a), `esNegocio` (RN-66), `propios` y `cercanos` ya ordenados (RN-53 a RN-55), `ocultosPorFiltros`, `enVecinos` (2b) y la alerta activa | — |
| `perfilTrabajador` | `GET /trabajos/trabajadores/:id` | — | `PerfilTrabajadorVista` (sin celular, RN-51; `chatId` si ya hay un chat abierto) | `no_encontrado` |
| `abrirChat` | `POST /trabajos/chats` | `{ trabajadorId }` | `{ chatId }` (reutiliza el chat de perfil abierto) | `no_permitido` (a sí mismo, desde la app de prestadores, suspendido), `no_encontrado` |
| `chats` | `GET /trabajos/chats` | — | `ResumenChatTrabajo[]` (abiertos primero) | — |
| `chat` | `GET /trabajos/chats/:id` | — | `VistaChatTrabajo`; marca los mensajes como leídos | `no_encontrado`, `no_permitido` |
| `enviar` | `POST /trabajos/chats/:id/mensajes` | `NuevoMensajeTrabajo` (texto hasta 1000, foto o nota de voz hasta 60 s) | `MensajeTrabajo` | `no_permitido` (chat cerrado, RN-52), `datos_invalidos` |
| `compartirNumero` | `POST /trabajos/chats/:id/numero` | — | `MensajeTrabajo` de tipo `numero` | `no_permitido` |
| `crearAlerta` | `POST /trabajos/alertas` | `{ oficioId }` (municipio de la cuenta) | `AlertaTrabajoVista` (si ya existe, la misma) | `no_permitido` (ya hay trabajadores), `no_encontrado` |
| `alertas` | `GET /trabajos/alertas` | — | `AlertaTrabajoVista[]` activas | — |
| `cancelarAlerta` | `DELETE /trabajos/alertas/:id` | — | — | `no_encontrado` |

El servidor revisa las alertas cada vez que un trabajador queda visible (se registra, agrega el municipio, lo verifican o aprueba su registro asistido) y avisa con una notificación `trabajos` que lleva al perfil. Un mensaje nuevo notifica al otro solo si tenía todo leído. Las notas de voz viajan como `{ id, segundos }`, como en `referencia`.

Entrega 4, publicar y postularse:

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `publicar` | `POST /trabajos/publicaciones` | `DatosPublicacion` (tipo, oficio, descripción de 10 a 500, sector, cuándo, hasta 3 fotos, presupuesto o empleo con cupos, horario y pago); el municipio es el de la cuenta | `{ id, notificados, sinTrabajadores }` | `texto_no_permitido` (cobro al trabajador o trabajo ilegal), `datos_invalidos` (fecha a más de 7 días…), `no_permitido` (desde la app de prestadores, decisión 5; suspendido) |
| `ofertas` | `GET /trabajos/publicaciones?paraMi=` | — | `ResumenPublicacion[]` activas del municipio del usuario y las que son para él (RN-65); `paraMi=1` solo las de sus oficios y municipios (decisión 12). Nunca las propias ni las ocultas | — |
| `publicacion` | `GET /trabajos/publicaciones/:id` | — | `VistaPublicacion`: quien publicó recibe `listaInteresados`, `notificados`, `sinTrabajadores`, `puedeAmpliar` y `puedeRenovar`; el trabajador, `puedePostularse`, `noPuedePostularse` (el motivo) y `miChatId` | `no_encontrado` (no existe u oculta) |
| `misPublicaciones` | `GET /trabajos/publicaciones/mias` | — | `ResumenPublicacion[]` (activas primero) | — |
| `ofertasParaMi` | `GET /trabajos/ofertas-para-mi` | — | `OfertasParaMi` (`publicaciones`, `silenciado`, `recibidasHoy`, `maximoDia`) | `no_encontrado` (sin perfil) |
| `meInteresa` | `POST /trabajos/publicaciones/:id/interesados` | `{ mensaje }` (1 a 200) | `{ chatId }` (chat nuevo ligado a la publicación, con el mensaje) | `no_permitido` (cerrada, cupos llenos, propia, ya postulado, sin el oficio visible; el mensaje dice cuál), `datos_invalidos` |
| `cerrar` | `POST /trabajos/publicaciones/:id/cerrar` | — | — ("Ya conseguí": avisa a los interesados no contratados) | `no_permitido` (no es suya o ya cerrada) |
| `renovar` | `POST /trabajos/publicaciones/:id/renovar` | — | — (activa: suma 7 días o 24 h al vencimiento; vencida: vuelve con una vigencia completa desde ahora) | `no_permitido` (antes del aviso de renovar, cerrada) |
| `ampliarACercanos` | `POST /trabajos/publicaciones/:id/ampliar` | — | `{ notificados }` (CU-79 1a, una sola vez) | `no_permitido` |
| `silenciarRecomendaciones` | `PUT /trabajos/perfil/silenciado` | `{ silenciar }` | — | `no_encontrado` (sin perfil) |

Al publicar (y al ampliar), el servidor notifica a los trabajadores visibles del oficio que van al municipio (o a uno vecino si se amplió): primero los disponibles hoy, después los nuevos y después por puntaje, sin los que silenciaron ni los que ya recibieron 5 hoy, y máximo 15 por publicación (RN-57, decisión 11). Un proceso periódico vence las publicaciones (avisa a quien publicó y a los interesados) y pregunta si quieren renovar un día antes (2 h antes las de "para hoy"). `ResumenChatTrabajo.publicacion` dice de qué publicación es un chat. El negocio publica desde su panel (`/negocio/*`).

Entrega 5, acuerdo y calificación:

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `contratar` | `POST /trabajos/chats/:id/acuerdos` | — (quien contrata, desde el chat) | `VistaAcuerdo` en estado `propuesto`; sale como tarjeta en el chat y le llega un aviso al trabajador | `no_permitido` (no es el contratante, chat cerrado, ya hay una propuesta pendiente en la puntual, cupos ya propuestos, ya lo contrató; el mensaje dice cuál) |
| `responderContratacion` | `POST /trabajos/acuerdos/:id/respuesta` | `{ acepta }` (solo el trabajador) | `VistaAcuerdo`. Al aceptar queda `confirmado` y cuenta en su perfil (RN-60): la puntual se cierra con `contratado` y el empleo con `cupos_llenos` si se llenó; se avisa a los demás interesados. Si no acepta, la publicación sigue abierta | `no_permitido` (no es el trabajador, ya respondió) |
| `marcarTerminado` | `POST /trabajos/acuerdos/:id/terminado` | — (cualquiera de los dos) | `VistaAcuerdo` en `terminado`; empiezan los 15 días para calificar | `no_permitido` (todavía propuesto, ya terminado) |
| `calificarTrabajador` | `POST /trabajos/acuerdos/:id/calificacion-trabajador` | `{ estrellas (1 a 5), etiquetas (de config), resena? (hasta 300) }` | `VistaAcuerdo` (la reseña es pública en su perfil) | `no_permitido` (sin terminar, plazo vencido, ya calificó, no es quien contrató), `datos_invalidos` |
| `calificarUsuario` | `POST /trabajos/acuerdos/:id/calificacion-contratante` | `{ pagoLoAcordado, respetoElTrato }` | `VistaAcuerdo`. Solo la ven los trabajadores, en porcentajes (decisión 25) | `no_permitido`, `datos_invalidos` |
| `responderResena` | `POST /trabajos/acuerdos/:id/respuesta-resena` | `{ texto }` (1 a 300, solo el trabajador, una vez y sin plazo) | `VistaAcuerdo` | `no_permitido` (sin reseña, ya respondió), `datos_invalidos` |
| `misTrabajos` | `GET /trabajos/acuerdos` | — | `VistaAcuerdo[]` como contratante o trabajador, primero los que esperan algo | — |

Cuando los dos se califican el acuerdo pasa a `cerrado`. Un proceso periódico pregunta "¿Ya terminó?" a los 30 días de confirmado, lo marca terminado 7 días después si nadie responde (decisión 22) y cierra la calificación a los 15 días de terminado; el chat pasa entonces al historial (RN-52). `VistaChatTrabajo` trae `acuerdos`, `puedeContratar` y `noPuedeContratar` para quien contrata y `calificacionContratante` para el trabajador; `ResumenPublicacion.calificacionAutor` solo viene cuando quien mira tiene perfil de trabajador; `InteresadoVista.acuerdo` y `VistaPublicacion.contratados` son para quien publicó. El negocio contrata desde su panel.

Entrega 6, moderación:

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `reportar` | `POST /trabajos/reportes` | `{ objetivo: { tipo: 'publicacion' \| 'perfil' \| 'chat', id }, motivo, texto? }` (`texto` obligatorio con `otro`, hasta 300) | — Desde un chat, lo cierra para los dos con un mensaje del sistema. Un perfil o una publicación se ocultan con 3 reportes pendientes de personas distintas (RN-63) y a quien responde le llega un aviso | `no_permitido` (lo propio, un chat ajeno, ya lo reportó y sigue pendiente), `no_encontrado`, `datos_invalidos` (motivo desconocido, falta el texto) |

Lo oculto no sale en `buscar`, `ofertas`, `ofertasParaMi` ni en las recomendaciones, `perfilTrabajador` responde `no_encontrado` y no se abren chats nuevos con él; los chats que ya existen siguen. `ResumenPublicacion.enRevision` solo viene para quien publicó. Revisar los reportes (descartar, retirar o suspender) y administrar los oficios, sus sinónimos y los escritos en "Otro" son acciones del panel del administrador (`/admin/trabajos/*`), no de este contrato.

## `plaza` · `PlazaApi` (V10: P13, CU-89 en adelante)

El muro de cada municipio, con tres secciones: `noticia`, `comunidad` y `mercado`. No confundir con `trabajos`: las publicaciones se llaman `PublicacionPlaza`. Las reglas están en `domain/rules/plaza/` (`niveles.ts`, `estados.ts`, `feed.ts` y `validacion.ts`); los valores y las categorías, en `CONFIG.plaza`. El autor es `{ tipo: 'usuario' | 'negocio', id }` y cada autor tiene un `PerfilPlaza` (nivel `nuevo` o `confiable`, verificación y rol), que se crea al primer uso.

Fase 1, publicaciones y feed:

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `feed` | `GET /plaza/publicaciones?municipio=&seccion=&categoria=&cursor=` | — | `PaginaFeedPlaza`: solo `publicada`; las fijadas vigentes arriba y solo en la primera página; luego por `publicadaEn` de la más nueva a la más antigua (empate por `id`); 20 por página; `siguiente` es un cursor opaco | — |
| `detalle` | `GET /plaza/publicaciones/:id` | — | `PublicacionPlazaDetalle`. `motivoEstado` solo viene para el autor y los moderadores | `no_encontrado` (no existe, o no está publicada y quien mira no es el autor ni moderador) |
| `miPerfil` | `GET /plaza/perfil` | — | `MiPerfilPlaza`: nivel, verificación, rol, `secciones` donde puede publicar (RN-68), `sinRevision` (RN-69) y cuántas aprobadas faltan | — |
| `misPublicaciones` | `GET /plaza/mis-publicaciones` | — | `PublicacionPlazaVista[]` en cualquier estado, la más reciente primero | — |
| `publicar` | `POST /plaza/publicaciones` | `NuevaPublicacionPlaza` (sección, categoría, texto de 10 a 3.000, hasta 5 medios como ids de archivo; en el Mercado, título de 3 a 80, precio o `null` = a convenir y al menos una foto). El municipio es el de la cuenta; solo el administrador puede enviar `municipioId` | `PublicacionPlazaVista` en `pendiente` (cuenta nueva) o `publicada` (confiable, verificada o moderador) | `datos_invalidos` (categoría de otra sección, "Promociones" sin ser negocio verificado, largos, fotos), `no_permitido` (Noticias sin ser administrador, entidad o reportero), `texto_no_permitido` (desde la fase 3) |
| `editar` | `PATCH /plaza/publicaciones/:id` | `CambiosPublicacionPlaza` (texto, título, precio, categoría, medios) | `PublicacionPlazaVista`. Una cuenta nueva que edita una `publicada` la devuelve a `pendiente` (RN-71) | `no_permitido` (no es el autor), `transicion_invalida` (solo se edita en `pendiente` o `publicada`), `datos_invalidos` |
| `eliminar` | `DELETE /plaza/publicaciones/:id` | — | — Pasa a `eliminada`; el contenido se conserva para auditoría (RN-87) | `no_permitido`, `transicion_invalida` (ya eliminada) |
| `pendientes` | `GET /plaza/moderacion/pendientes?municipio=` | — | `PublicacionPlazaVista[]`, la más antigua primero (CU-105) | `no_permitido` (sin rol de moderador o administrador) |
| `aprobar` | `POST /plaza/moderacion/:id/aprobar` | — | — Pasa a `publicada`, suma una aprobada al autor (a la tercera pasa a `confiable`) y le avisa | `no_permitido`, `transicion_invalida` |
| `rechazar` | `POST /plaza/moderacion/:id/rechazar` | `{ motivo }` (obligatorio) | — Pasa a `rechazada` y el autor recibe el motivo | `no_permitido`, `transicion_invalida`, `datos_invalidos` (sin motivo) |

Cada aprobación o rechazo queda en el registro de acciones de moderación con quién lo hizo.

Fase 2, interacción. `PublicacionPlazaVista` suma `meGusta` (si quien mira ya dio Me gusta) y `puede.comentar` / `puede.compartir` (solo en `publicada`):

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `comentarios` | `GET /plaza/publicaciones/:id/comentarios` | — | `ComentarioPlazaVista[]`: hilos del más antiguo al más nuevo, cada uno con sus `respuestas` (un solo nivel). Un comentario eliminado con respuestas visibles sale como `estado: 'eliminado'`, sin autor ni texto | `no_encontrado` (igual que `detalle`) |
| `comentar` | `POST /plaza/publicaciones/:id/comentarios` | `{ texto (1 a 1.000), padreId? }` | `ComentarioPlazaVista`. Si `padreId` es una respuesta, cuelga del mismo hilo (RN-79). Avisa "respondió tu comentario" a quien escribió el comentario respondido y "comentó tu publicación" al autor; nunca a quien escribe, una vez por persona | `datos_invalidos` (vacío o largo), `no_permitido` (la publicación no está `publicada`), `no_encontrado` (publicación invisible, o el comentario respondido no existe, es de otra publicación o ya no está visible) |
| `eliminarComentario` | `DELETE /plaza/comentarios/:id` | — | — Pasa a `eliminado`; el texto se conserva (RN-87) y baja el contador | `no_permitido` (no es el autor), `no_encontrado` |
| `alternarMeGusta` | `POST /plaza/publicaciones/:id/me-gusta` | — | `{ meGusta, total }`. Uno por persona (RN-78); no avisa a nadie | `no_permitido` (no está `publicada`), `no_encontrado` |
| `enlaceCompartir` | `POST /plaza/publicaciones/:id/compartir` | — | `string`: `https://domiapp.co/pl/:id` (en el simulador, el mismo origen). Cuenta la vez para las métricas | `no_permitido` (no está `publicada`), `no_encontrado` |
| `vistaPublica` | `GET /publico/plaza/:id` (sin token) | — | `PublicacionPlazaPublica \| null`: solo si está `publicada`; sin nada de quien mira (ni `propia`, ni `motivoEstado`, ni comentarios) | — |

La página pública también debe servir etiquetas Open Graph (título, primera foto y municipio) para que WhatsApp muestre la vista previa del enlace. Las fotos de una publicación pública necesitan una URL que se pueda ver sin sesión. Las fotos se suben antes con `POST /archivos` (un `tipo` nuevo para La Plaza) y la publicación solo lleva los ids, con la miniatura de 400 px aparte (ver "Archivos").

Fase 3, moderación. Reglas en `domain/rules/plaza/` (`filtro.ts`, `denuncias.ts`, `sanciones.ts` y las transiciones del comentario en `comentarios.ts`); valores en `CONFIG.plaza` (`denunciasParaOcultar`, `maxCaracteresDetalleDenuncia`, `diasSancionCorta`, `diasSancionLarga`). `PerfilPlaza` suma `aceptoReglasEn?` (sin valor: debe aceptar las reglas) y `MiPerfilPlaza` suma `sancion?` (la vigente, con `hasta` en ms o `null` si es permanente). `PublicacionPlazaVista.puede` y `ComentarioPlazaVista.puede` suman `denunciar` (falso para lo propio, si ya se denunció o con sanción) y las dos vistas traen `yaDenuncie`. Un comentario `oculto` solo le llega a su autor, con `motivoEstado`.

`publicar` exige, en este orden: reglas aceptadas (`reglas_no_aceptadas`, solo para autores `usuario`), sin sanción (`sancionado`) y texto sin palabras prohibidas (`texto_no_permitido`, el mensaje dice cuál). `editar` y `comentar` revisan la sanción y el filtro. Comentar no exige aceptar las reglas.

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `aceptarReglas` | `POST /plaza/perfil/reglas` | — | `MiPerfilPlaza` con `aceptoReglasEn` (CU-91). Repetirla no cambia nada | — |
| `denunciar` | `POST /plaza/denuncias` | `NuevaDenunciaPlaza` (`tipoObjetivo: 'publicacion' \| 'comentario'`, `objetivoId`, `motivo` de la lista, `detalle?` hasta 300) | `{ oculto }`: `true` si con esta llegó a 3 denuncias abiertas de personas distintas y se ocultó (CU-113, RN-77); el autor recibe un aviso | `datos_invalidos` (motivo o detalle), `no_permitido` (lo propio, ya lo denunció: RN-78), `sancionado`, `no_encontrado` (no está publicada o visible) |
| `denunciasAbiertas` | `GET /plaza/moderacion/denuncias?municipio=` | — | `DenunciasAgrupadasPlaza[]`: una entrada por contenido, con el conteo por motivo, los detalles, el autor y si ya está oculto; la más denunciada primero | `no_permitido` (sin rol de moderador) |
| `ocultar` | `POST /plaza/moderacion/:tipo/:id/ocultar` | `{ motivo }` | — Lo saca de la vista hasta que se revise; el autor lo sigue viendo con el motivo | `no_permitido`, `transicion_invalida`, `datos_invalidos` |
| `restablecer` | `POST /plaza/moderacion/:tipo/:id/restablecer` | — | — Lo vuelve a mostrar y cierra sus denuncias como descartadas. Sobre una publicación que sigue publicada solo descarta las denuncias | `no_permitido`, `transicion_invalida` |
| `retirar` | `POST /plaza/moderacion/:tipo/:id/retirar` | `{ motivo }` | — Publicación a `retirada` o comentario a `eliminado`; cierra las denuncias como atendidas y avisa al autor con el motivo. En una publicación, el autor vuelve a nivel `nuevo` con 0 aprobadas (RN-70) | `no_permitido`, `transicion_invalida`, `datos_invalidos` |
| `sancionar` | `POST /plaza/moderacion/sanciones` | `{ usuarioId, tipo: 'un_dia' \| 'siete_dias' \| 'permanente', motivo, publicacionId? }` | `SancionPlazaVista`. El sancionado recibe un aviso; su cuenta de DomiApp sigue activa (RN-85) | `no_permitido` (permanente sin ser administrador, sancionarse a sí mismo, sancionar a un administrador), `datos_invalidos` (sin motivo), `no_encontrado` |
| `levantarSancion` | `POST /plaza/moderacion/sanciones/:id/levantar` | — | — Queda con `levantadaEn` y `levantadaPor`; una permanente solo la levanta el administrador | `no_permitido`, `no_encontrado` |
| `bitacora` | `GET /plaza/moderacion/bitacora?municipio=` | — | `AccionModeracionPlaza[]`, la más reciente primero: aprobar, rechazar, ocultar, restablecer, retirar, sancionar, levantar sanción y cambios de palabras | `no_permitido` |
| `palabrasProhibidas` | `GET /plaza/moderacion/palabras` | — | `string[]` | `no_permitido` (solo administrador) |
| `guardarPalabrasProhibidas` | `PUT /plaza/moderacion/palabras` | `string[]` | `string[]` normalizada (sin tildes, en minúsculas, sin repetidas) | `no_permitido` (solo administrador) |

El filtro compara palabras o frases completas después de normalizar el texto: sin tildes, en minúsculas y con las letras repetidas reducidas ("imbéciiil" cuenta como "imbecil"). El servidor real debe aplicar la misma normalización.

Fase 4, noticias, cuentas verificadas y reportes. Reglas en `domain/rules/plaza/` (`alertas.ts`, `reportes.ts` y `cuentas.ts`); valores en `CONFIG.plaza` (`maxAlertasDiaMunicipio`, `horasFijadaUrgente`, `maxFijadasPorPestana`, `maxReportesDiaDomiciliario`, `maxFotosReporte`, `minCaracteresReporte`, `maxCaracteresReporte`, `premioReportePesos`, `horasFijadaPorDefecto`). `NuevaPublicacionPlaza` suma `urgente?` (solo en Noticias, para la entidad oficial y el administrador; si no, `no_permitido`). `PublicacionPlazaVista` suma `alertaEnviada?` (en una urgente) y `fijadaHasta?`. `MiPerfilPlaza` suma `puedeMarcarUrgente` y `puedeReportar`.

Una urgente queda fijada 6 horas. Si hay cupo (2 alertas por municipio al día, contadas con el día del reloj), se notifica a todas las cuentas del municipio menos al autor y se emite `plaza:alerta`. Sin cupo, se publica fijada sin alerta y se le avisa al autor (RN-75). Si la pestaña ya tiene 3 fijadas, la urgente quita la que vence primero entre las no urgentes (RN-76).

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `marcarUrgente` | `POST /plaza/publicaciones/:id/urgente` | — | `{ alertaEnviada }` (CU-109). La entidad, sobre sus noticias; el administrador, sobre cualquiera | `no_permitido`, `datos_invalidos` (no es noticia o ya es urgente), `transicion_invalida` (no está publicada) |
| `fijar` | `POST /plaza/moderacion/:id/fijar` | `{ horas }` | — (CU-108). Volver a fijar una fijada cambia la hora | `no_permitido` (solo administrador), `datos_invalidos` (3 fijadas vigentes en la pestaña, horas inválidas, no publicada) |
| `desfijar` | `DELETE /plaza/moderacion/:id/fijar` | — | — | `no_permitido`, `datos_invalidos` (no está fijada) |
| `verificarCuenta` | `PUT /plaza/cuentas/:tipo/:id/verificacion` | `{ tipo: 'ninguna' \| 'entidad' \| 'reportero' \| 'negocio', nombre? }` | — (CU-110). La entidad necesita `nombre` (sale en vez del nombre de la cuenta); `negocio` solo para negocios y un negocio solo lleva esa. Avisa al usuario | `no_permitido` (solo administrador), `datos_invalidos`, `no_encontrado` |
| `cambiarRol` | `PUT /plaza/cuentas/usuario/:id/rol` | `{ rol: 'usuario' \| 'moderador' \| 'admin' }` | — Avisa al usuario | `no_permitido` (solo administrador; no cambia su propio rol), `no_encontrado` |
| `enviarReporte` | `POST /plaza/reportes` | `NuevoReportePlaza` (`texto` de una línea, de 5 a 140; `fotos` de 1 a 3 como ids de archivo; `mostrarNombre`) | `ReportePlazaVista` en `nuevo`. La ubicación es la del domiciliario al enviarlo (CU-104) | `no_permitido` (no es domiciliario), `sancionado`, `limite_reportes` (5 al día, RN-86), `datos_invalidos`, `texto_no_permitido` |
| `misReportes` | `GET /plaza/reportes/mios` | — | `MisReportesPlaza`: los suyos (el más reciente primero), `enviadosHoy` y `restantesHoy` | — |
| `reportesNuevos` | `GET /plaza/moderacion/reportes?municipio=` | — | `ReportePlazaVista[]` en `nuevo`, el más antiguo primero, con `domiciliario` | `no_permitido` (sin rol de moderador) |
| `convertirReporte` | `POST /plaza/moderacion/reportes/:id/publicar` | `NoticiaDesdeReporte` (`categoria`, `texto`, `medios?` (por defecto las fotos del reporte), `urgente?` solo para el administrador) | `PublicacionPlazaVista` publicada en Noticias con `creditoReportero` ("Reportado por un domiciliario DomiApp", o con su nombre si lo eligió). La firma el administrador que la convierte o, si es un moderador, la cuenta del equipo de DomiApp. El reporte pasa a `publicado`, se marca el premio (RN-86) y se avisa al domiciliario (CU-107) | `no_permitido`, `transicion_invalida` (ya revisado), `datos_invalidos`, `no_encontrado` |
| `descartarReporte` | `POST /plaza/moderacion/reportes/:id/descartar` | `{ motivo? }` | — Pasa a `descartado`, sin premio ni penalidad; se avisa al domiciliario | `no_permitido`, `transicion_invalida`, `no_encontrado` |

Fase 5, Mercado conectado. Reglas en `domain/rules/plaza/mercado.ts`; valores en `CONFIG.plaza` (`maxActivasMercado`, `maxActivasMercadoNegocio`, `diasVigenciaMercado`, `diasAvisoVencimiento`, `maxPromocionesDiaNegocio`, `decimalesPuntoAproximado` y, solo en el simulador, `segundosBotConfirmaRecogida`). `publicar` valida además el límite de activas del Mercado (`limite_activas`) y la promoción del día (`limite_promociones`). `PublicacionPlazaVista` suma `puede.vender`, `puede.renovar` y `puede.contactar`, `negocioId?` (promoción o producto de un negocio: el botón Pedir abre `c-negocio`) y `miRecogida?` (la solicitud de quien mira como comprador).

La conversación con el vendedor es el chat de Trabajos (`trabajos.chat`, `trabajos.enviar`, `trabajos.compartirNumero`) con `plazaPublicacionId`: comprador = `contratante`, vendedor = `trabajadorId`. `ResumenChatTrabajo` suma `plaza?` (`publicacionId`, `titulo`, `foto?`, `soyVendedor`) y `VistaChatTrabajo` suma `recogida?`. `trabajos.chats` ya no devuelve estas conversaciones; salen en `plaza.chats`. No tienen oficios ni acuerdos, y se cierran a los 15 días sin mensajes, como un chat de perfil.

RN-88: la dirección del vendedor nunca llega al comprador. En `RecogidaPlazaVista.origen` y en el servicio que ve el comprador, el origen es `{ texto: 'Donde el vendedor (La Plaza)', punto }` con el punto redondeado a 3 decimales; igual en la oferta a los domiciliarios (`OfertaServicio.origen`). El domiciliario que acepta ve la dirección completa. El resumen del chat del servicio dice "Donde el vendedor" en la recogida. El servidor real debe aplicar las mismas reglas.

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `marcarVendida` | `POST /plaza/publicaciones/:id/vendida` | — | `PublicacionPlazaVista` en `vendida` (CU-96). Las solicitudes que esperaban al vendedor pasan a `rechazada` con "Ya se vendió" | `no_permitido` (no es el autor), `transicion_invalida` (no es del Mercado o no está publicada) |
| `renovar` | `POST /plaza/publicaciones/:id/renovar` | — | `PublicacionPlazaVista` publicada con `venceEn` en 30 días (CU-97, RN-73) | `no_permitido`, `transicion_invalida` (no está vencida), `limite_activas` |
| `contactarVendedor` | `POST /plaza/publicaciones/:id/conversacion` | — | `{ chatId }` (CU-101). Reutiliza la conversación abierta del comprador sobre esa publicación; si no hay, la crea con el aviso de RN-83 | `transicion_invalida` (propia, no publicada o no es del Mercado), `no_permitido` (es de un negocio: se pide en su tienda), `no_encontrado` |
| `pedirQueMeLoTraigan` | `POST /plaza/publicaciones/:id/recogidas` | — | `RecogidaPlazaVista` en `esperando_vendedor` (CU-102). Si ya hay una en curso, devuelve esa. Crea la conversación si no existe, escribe el aviso en ella y notifica al vendedor | `no_permitido` (app de prestadores, o es de un negocio), `transicion_invalida`, `no_encontrado` |
| `responderRecogida` | `POST /plaza/recogidas/:id/respuesta` | `{ acepta, direccion?: Lugar, motivo? }` | `RecogidaPlazaVista`: `confirmada` con la dirección (que solo ve el vendedor) o `rechazada` con el motivo. Avisa al comprador | `no_permitido` (no es el vendedor), `transicion_invalida` (ya respondida), `datos_invalidos` (sin dirección al aceptar), `no_encontrado` |
| `recogida` | `GET /plaza/recogidas/:id` | — | `RecogidaPlazaVista` para el comprador o el vendedor; `puedePedirDomicilio` cuando está confirmada y sin mandado | `no_encontrado` (no existe o no es parte) |
| `chats` | `GET /plaza/conversaciones` | — | `ResumenChatTrabajo[]` con `plaza`, las abiertas y más recientes primero | — |

El mandado se pide con `servicios.cotizar` y `servicios.solicitar` de siempre ("Recoger un paquete"), con `SolicitudServicio.plazaRecogidaId`. El servidor ignora el `origen` que llegue y pone la dirección que confirmó el vendedor; el servicio queda con `plaza: { recogidaId, publicacionId }`, la solicitud con `servicioId`, y el vendedor recibe el código de recogida por la conversación. Errores: `no_encontrado` (la solicitud no es del cliente), `datos_invalidos` (no es "Recoger un paquete"), `no_permitido` (sin confirmar, o ya tiene mandado).

El vencimiento corre en el servidor: a los 27 días de publicada avisa "Tu publicación vence en 3 días" una vez y a los 30 la pasa a `vencida` con otro aviso (CU-112). En el simulador lo hace el Temporizador.

Fase 6, métricas. Regla en `domain/rules/plaza/metricas.ts`; el periodo es `CONFIG.plaza.diasMetricas` (7 días, hoy incluido).

| Método | Ruta | Cuerpo | Respuesta | Errores |
| --- | --- | --- | --- | --- |
| `metricas` | `GET /plaza/metricas?municipio=` | — | `MetricasPlaza`: `dias[]` (del más antiguo a hoy, cada uno con `dia` AAAA-MM-DD, `publicaciones`, `visitantes`, `compartidos` y `mandados`) y `totales` (los mismos en el periodo, con `visitantes` como personas distintas, más `pendientes` y `alertasHoy` de ahora) | `no_permitido` (no es moderador ni administrador), `datos_invalidos` (municipio que no existe) |

Cómo se cuenta, para que el servidor real dé lo mismo: una publicación cuenta el día de `publicadaEn`. Un visitante es una cuenta que abrió la primera página del feed de ese municipio ese día (una vez por día, la pida para la sección que sea). Un compartido es cada llamada a `enlaceCompartir`, en el municipio de la publicación. Un mandado es un servicio pedido con `plazaRecogidaId`, el día en que se creó, en el municipio de la publicación. Los días van con la zona horaria del municipio.

En el simulador, `feed` y `enlaceCompartir` guardan esa actividad en la base (`plazaActividad`). Los bots de La Plaza (vecinos, alcaldía, negocio y domiciliario) son solo del simulador: usan las mismas funciones del servidor que la API.

## `tiempoReal` y `reloj`

- `tiempoReal.escuchar` se implementa con el WebSocket `wss://api.domiapp.co/v1/tiempo-real` (detalle en `eventos-tiempo-real.md`).
- `reloj.ahora` deja de ser simulado: `Date.now()` corregido con el desfase que manda el servidor al conectar (`{ tipo: 'hola', ahora }`), para que los conteos de 30 s, 3 min y 5 min coincidan en los dos teléfonos.

## Archivos (fotos y comprobantes)

Hoy las fotos viajan como `data:` JPEG comprimido (`platform/camera.ts`, 640 px, calidad 0,6). En el backend:

1. `POST /archivos` con `multipart/form-data` (`tipo`: `documento` | `selfie` | `comprobante` | `factura` | `recibo` | `entrega` | `chat` | `queja` | `carga`) → `{ id, url }` (URL firmada y temporal).
2. Los cuerpos de arriba envían el `id` del archivo en el mismo campo donde hoy va el `data:` (`foto`, `comprobante`, `cedulaFoto`…).

Las fotos de La Plaza (V10) ya viajan así: la pantalla las guarda en IndexedDB en 1280 px y JPEG 0,75 más una miniatura de 400 px, y la publicación lleva `{ ref, refMiniatura, ancho, alto }`. Las del seed son URL fijas (`/plaza/*.svg`).

El video y el audio ya viajan como `{ id, segundos }`: el archivo vive en IndexedDB (`platform/archivos.ts`) y solo hay que cambiar ese módulo por la subida. Límites: `CONFIG.referencia`.

Los documentos de identidad y las fotos, videos y audios de niños (CU-33, CU-34) se guardan cifrados y con acceso solo del administrador y de las partes del servicio.

## Fuera de la app (administrador y negocio)

Las acciones que hoy hace `/sim` (`src/mock/server/admin.ts`) pasan a un panel web propio con su API bajo `/admin/*` y `/negocio/*` (aprobar registros, confirmar pagos, suspender, reabrir chat, resolver casos, confirmar pedidos, pedir domiciliario). No forman parte de este contrato.
