# Acuerdos de la V8: moderación, historial y preparación para celular

Documento del orquestador para los 3 agentes de la V8 (fase 5, la última). **Ya están escritos y compilan** en `src/api/contratos.ts`: `CategoriaQueja`, `QuejaVista`, `CasoAtencion`, `BloqueoVista`, `Notificacion`, `PreferenciasNotificacion`, `ModeracionApi` (`api.moderacion`), `NotificacionesApi` (`api.notificaciones`) y en `VistaServicio`: `chatReabierto`, `caso`, `puedeV8 { bloquear, quejarse }`. Stubs en `src/mock/server/moderacion.ts` y `notificaciones.ts` (devuelven vacío o "Próximamente").

Si un contrato no alcanza, agrega solo campos **opcionales** y dilo en tu informe.

## Reglas de negocio (resumen)

- **CU-57 / RN-24:** el cliente bloquea al prestador desde el detalle de un servicio terminado; el motor de asignación nunca más se lo ofrece (ya existe `Cliente.bloqueados`; verificar que `asignacion.ts` lo respete). Se puede desbloquear desde el perfil.
- **CU-58:** queja con categoría, descripción y foto opcional; estado recibida → en revisión → resuelta (el administrador responde en /sim).
- **Prestador:** quejas del mes (x de 6) incluidas las automáticas de RN-30 (cancelar un servicio aceptado, ya existe en `nucleo.ts` en `db.quejas`). Al llegar a 6: aviso "Tu cuenta está en evaluación" (RN-25); el administrador decide suspender en /sim (7 días, se levanta sola con el reloj: ya existe). Queja del prestador contra un cliente (p. ej. no pagó, CU-26 2a).
- **CU-31:** el administrador reabre el chat de un servicio terminado por reclamo: `chatReabierto: true`, el chat vuelve a verse para los dos con un aviso de sistema; el administrador lo cierra en /sim.
- **CU-61:** los servicios archivados (falta de código), mandados cancelados con compras y reclamos abiertos crean un `CasoAtencion` visible para el usuario; /sim los resuelve con un texto.
- **Notificaciones:** el servidor crea una `Notificacion` para cada evento importante del usuario (oferta aceptada, llegó, finalizado, pedido confirmado, pago confirmado, rodamiento generado o confirmado, verificación aprobada, queja respondida, caso resuelto, chat reabierto, suspensión). Preferencias de sonido y vibración por usuario; `platform/notifier.ts` las respeta.

## Dueños de archivos

| Agente | Archivos (solo esos) |
| --- | --- |
| **Servidor** | `src/mock/**`, `src/domain/**` (solo agregar), `src/api/errores.ts` (solo agregar), `src/modules/simulador/**`, `tests/unit/**`, `vite.config.ts` (solo el bloque `test` para cobertura), `package.json` (solo agregar `@vitest/coverage-v8` y el script `test:cov`) |
| **Vistas** | `src/modules/cliente/**`, `src/modules/prestador/**`, `src/modules/compartido/**`, `src/layouts/**`, `src/router/**`, `src/stores/**` |
| **Transversal** | `src/design/**`, `src/platform/**`, `src/modules/comun/**`, `src/App.vue`, `src/main.ts`, `index.html`, `public/**`, `vite.config.ts` (todo salvo el bloque `test`), `package.json` (dependencias de PWA y Playwright, scripts `e2e`), `tests/e2e/**`, `playwright.config.ts`, `docs/contratos-api.md`, `docs/eventos-tiempo-real.md`, `docs/migracion-movil.md`, `README.md` |

`package.json` y `vite.config.ts` los tocan dos agentes: cada uno cambia **solo su parte** y relee el archivo justo antes de editarlo.

## Pantallas (agente Vistas)

| Nombre | Ruta | Qué es |
| --- | --- | --- |
| `notificaciones` | `/notificaciones` | centro de notificaciones (ambos roles), con preferencias de sonido y vibración |
| `quejas` | `/quejas` | mis quejas y su estado (ambos roles) |
| `queja-nueva` | `/quejas/nueva?servicio=<id>` o `?pedido=<id>` | formulario de queja |
| `c-bloqueados` | `/c/bloqueados` | domiciliarios bloqueados, desbloquear |
| `casos` | `/casos` | casos en atención al cliente |
| `p-historial` | `/p/historial` | historial del prestador agrupado por día con lo cobrado |
| `p-quejas` | `/p/quejas` | quejas recibidas del mes (x de 6), aviso de evaluación |

- Campana con número de no leídas en la barra superior de Inicio de los dos roles.
- Actividad del cliente: filtros por tipo y estado; detalle del servicio terminado con la **línea de tiempo** de `servicio.eventos` (hora y texto legible), sin datos del prestador (RN-23), y acciones *Bloquear a este domiciliario* y *Presentar queja* según `puedeV8`; estado del caso si hay `caso`; aviso y acceso al chat si `chatReabierto`.

## Transversal

- Estados vacíos, skeletons, errores de red simulados con reintento (la latencia y errores de `red()` en mock ya existen: hay un interruptor en /sim), aviso sin conexión (`navigator.onLine`).
- Accesibilidad en `src/design/**` y `src/modules/comun/**`: contraste AA, `aria-label` en íconos, foco visible, `prefers-reduced-motion` (estilos globales).
- PWA con `vite-plugin-pwa`: manifiesto en español, íconos, tema, shell sin conexión. `npm run build` debe pasar.
- Playwright en 390×844 (los navegadores ya están en `~/.cache/ms-playwright`) contra el dev server: flujos clave, incluido uno con **dos pestañas** (cliente pide un paquete, prestador real acepta y lo finaliza).
- Documentos de migración de la tabla.
