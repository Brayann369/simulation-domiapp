# Acuerdos de la V7: pedidos a negocios y rutas compartidas

Documento del orquestador para los 3 agentes de la V7. **Ya están escritos y compilan:**

- `src/domain/types.ts`: `FormaPagoPedido`, `ItemPedido`, `EstadoPedido`, `Pedido`, `MensajeNegocio`, `Resena`, `EstadoRuta`, `RutaCompartida`, `EntregaRuta`, campos V7 de `Negocio` (`fotos`, `cuenta`) y de `Servicio` (`pedidoId`, `adelanto`, `programadoPara`, `entregas`, `entregaActual`, `rutaId`). `Cliente.favoritos` ya existía.
- `src/api/contratos.ts`: `NegociosApi`, `PedidosApi`, `ChatNegocioApi` (en `api.negocios`, `api.pedidos`, `api.chatNegocio`), `VistaServicio.pedido / entregas / entregaActual`, `OfertaServicio.pedido / adelanto / programadoPara / ruta`, `ServiciosApi.programados()`.
- `src/domain/rules/pedidos.ts`: `subtotalPedido`, `montosPedido` (RN-16), `adelantoPasaTope` (RN-41), `precioRuta` (RN-44), `rutaCompletaMinimo` (RN-45), `negocioAbierto`, `NOMBRE_FORMA_PAGO_PEDIDO`.
- `src/domain/config.ts`: `rutaCompartida.tarifasEntreMunicipios / minimoPorDefecto / cuposPorDefecto / cierreAntesDeSalirMs`, `buscarAntesDeProgramadoMs`.
- Stubs en `src/mock/server/negocios.ts`, `pedidos.ts`, `chatNegocio.ts` (lanzan "Próximamente") y `servicios.programados()` (devuelve []).

Si un contrato no alcanza, **no lo cambies por tu cuenta**: agrega solo campos opcionales y avísalo en tu informe final.

## Flujo del pedido (CU-36 → CU-40)

1. Cliente arma el carrito en el perfil del negocio (o escribe en el chat) → `pedidos.enviar` → pedido `enviado` y una tarjeta `tipo: 'pedido'` en el chat del negocio.
2. Bot del negocio (5–30 s; o el panel /sim) confirma: puede marcar ítems `faltante` (CU-37 2a, con mensaje en el chat) y fija `domicilio` (tarifa RN-09 desde el negocio hasta el municipio del cliente; en ruta, el precio fijo). Pedido `confirmado`.
3. Cliente → `definirEntrega(destino, formaPago)`:
   - `contraentrega` → `preparando`.
   - transferencias → `esperando_pago` → `subirComprobante` → `pago_en_revision` → el bot confirma (→ `preparando`) o, en el escenario "pago no aparece", marca `pagoNoAparece` y escribe en el chat (CU-39 1a; el cliente puede volver a subir comprobante).
4. En `preparando` el bot del negocio pide domiciliario: **inmediato** (servicio tipo `'pedido'` en `buscando`) o **programado** ("sale en ~20 min": servicio `programado` con `programadoPara`; el Temporizador lo pasa a `buscando` `buscarAntesDeProgramadoMs` antes). Pedido `con_domiciliario`, `servicioId` puesto.
   - Servicio `'pedido'`: origen = negocio, destino = cliente, `negocioId`, `pedidoId`, `adelanto` (contraentrega), `tarifa = pedido.domicilio`, `formaPago` del servicio = efectivo. Código de recogida lo da el negocio (el bot lo valida solo cuando el domiciliario es real: el negocio "se lo dice"; en la vista del prestador real, el código de recogida aparece en el chat de sistema como "El negocio te da el código: 1234"). El cliente solo ve y da el **código de entrega**.
5. Al finalizar el servicio → pedido `entregado`; el cliente puede reseñar (CU-55).

## Rutas compartidas (CU-69, CU-70, CU-71)

- Seed: 2 rutas abiertas hoy hacia Barbosa (Piqueteadero Vélez 6 p. m., Arepas Moniquirá 7 p. m.), con 1–2 pedidos de bots ya tomados. Reloj simulado: salen hoy; si el reloj pasa la hora, el seed o el Temporizador abre la del día siguiente para que siempre haya alguna.
- Pedir en ruta: `pedidos.enviar({ rutaId })` toma un cupo; `domicilio = ruta.precioPorPedido` (RN-44).
- A `cierraEn` (Temporizador, CU-70): si `rutaCompletaMinimo` → `lista` y, a `saleEn - buscarAntesDeProgramadoMs`, un servicio `'pedido'` con `esRutaCompartida: true`, `entregas[]` (una por pedido confirmado, cada una con su código), solo ofrecido a domiciliarios del municipio de origen (si no hay ninguno en turno, a cualquiera; supuesto del prototipo). Si no completa → `sin_minimo`: el negocio propone por chat un precio mayor (`propuestaRuta`), el cliente acepta (sale igual) o rechaza (su pedido se cancela).
- Servicio de ruta: recorrido origen → entrega 0 → entrega 1…; `marcarLlegada` y `validarCodigo` actúan sobre `entregas[entregaActual]`; al validar la última se puede finalizar; comisión `porRutaCompartida` ($400, RN-17) en vez de $200.

## Pantallas y dueños de archivos

| Agente | Archivos (solo esos) |
| --- | --- |
| **Servidor** | `src/mock/**` (incluye stubs, bots, seed, admin, `db.ts`), `src/domain/rules/**` (puede agregar reglas; no cambiar firmas existentes), `src/domain/config.ts` (solo agregar), `src/api/errores.ts` (solo agregar códigos), `src/modules/simulador/**`, `tests/unit/**` |
| **Cliente** | `src/modules/cliente/NegociosView.vue`, nuevos `src/modules/cliente/negocios/**`, `src/stores/carrito.ts` (nuevo), `src/modules/cliente/ActividadView.vue`, `src/modules/cliente/InicioView.vue`, `src/modules/cliente/PerfilView.vue`, `src/router/index.ts` |
| **Prestador + seguimiento** | `src/modules/prestador/**`, `src/modules/cliente/ServicioView.vue`, `src/modules/cliente/servicio.ts`, `src/modules/cliente/CodigosServicio.vue`, `src/modules/compartido/**` |

### Rutas (las agrega el agente Cliente en `src/router/index.ts`)

| Nombre | Ruta | Vista |
| --- | --- | --- |
| `c-negocios` | `/c/negocios` (ya existe, pestaña) | lista con selector de alcance, chips de categorías, búsqueda, banner de rutas |
| `c-negocio` | `/c/negocios/:id` | perfil, catálogo por secciones, reseñas, favorito, carrito flotante, *Escribir al negocio* |
| `c-chat-negocio` | `/c/negocios/:id/chat` | chat persistente con tarjetas de pedido |
| `c-pedido` | `/c/pedidos/:id` | estado del pedido, dirección + forma de pago, datos de la cuenta y comprobante, propuesta de ruta, reseña, botón "Ver seguimiento" → `c-servicio` |
| `c-rutas` | `/c/rutas` | rutas compartidas abiertas (precio, salida, hora límite, cupos, faltan para el mínimo) |
| `c-favoritos` | `/c/favoritos` | negocios favoritos |

- `ActividadView`: sección "Chats con negocios" (`chatNegocio.chats()`) y "Pedidos" (`pedidos.mios()`) encima del historial de servicios.
- `InicioView`: la tarjeta *Pedir a un negocio* lleva a `c-negocios`.
- `ServicioView` (cliente) para tipo `'pedido'`: A = el negocio, muestra el resumen `vista.pedido`, solo el **código de entrega** (en ruta: `vista.entregas[entregaActual].codigo` del cliente y "Vas en una ruta: entrega 2 de 5"), lo que paga al domiciliario (`cobrarAlEntregar`), y enlace al pedido (`c-pedido`).
- Prestador: `OfertaEntrante` muestra negocio, forma de pago, insignia "Adelantas $X" (rojo si `adelantoPasaTope`: aviso RN-41), hora si `programadoPara`, y "Ruta: N entregas · comisión $400". `ServicioView` del prestador: en pedido, recordatorio de adelanto y de cobro; en ruta, lista de paradas con progreso "2 de 5" y "Llegué" / código por parada. `ServiciosView`: sección "Programados" (`servicios.programados()`).

## Simulador (agente Servidor)

Sección **Negocios** en /sim: pedidos abiertos con botones *Confirmar*, *Falta un producto*, *Confirmar pago*, *Pago no aparece*, *Pedir domiciliario ya*, *Programar en 20 min*; rutas con *Cerrar ahora*. Escenarios nuevos: "Falta un producto", "Pago no aparece", "Ruta sin mínimo". `ConfigBots` gana lo que haga falta.
