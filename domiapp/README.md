# DomiApp

App de domicilios para Barbosa (Santander): llevar personas, pedidos a negocios, mandados y acarreos. Frontend **solo móvil** en Vue 3 + Vite 8 + TypeScript estricto + Tailwind v4, con **datos simulados** (no hay backend). Cada pestaña del navegador es un teléfono: comparten la base en `localStorage` y se avisan por `BroadcastChannel`; la pestaña líder corre el "servidor" simulado (Temporizador, motor de asignación y bots).

Plan completo: `../PLAN_DESARROLLO_DOMIAPP.md`. Cambios por versión: `CHANGELOG.md`. Guiones de demo: `docs/demos/`.

## Requisitos

- Node 22 o más reciente.
- Para las pruebas de punta a punta: el Chromium de Playwright 1.61 (`chromium-1228`) en `~/.cache/ms-playwright`. Si no está, `npx playwright install chromium` o usa el del sistema con `PW_CHROMIUM=/usr/bin/chromium npm run e2e`.

## Correr

```bash
npm install
npm run dev        # http://localhost:5173 (también en la red local: ábrelo en el celular)
```

En el navegador de escritorio la app se ve centrada como un teléfono de 430 px; para probar de verdad usa el modo dispositivo (390×844 o 360×740).

- **Simulador** (`/sim`, solo en desarrollo, botón flotante): reloj (x1/x10/x60, +5 min, +1 h, día siguiente), entrar como cualquier cuenta, acciones del administrador y del negocio, escenarios (nadie acepta, falta el código, precio sin acuerdo…), comportamiento de los bots, bitácora y **Reiniciar todos los datos**. La sección **La Plaza** hace de panel de moderación ("Actuar como" la moderadora o el administrador) y trae los seis escenarios de la demo v10, los bots de La Plaza (prender, apagar y "Que actúen ya") y las métricas por municipio.
- **Dos teléfonos**: en `/sim` toca *Abrir otro teléfono* (o abre otra pestaña) y entra con otra cuenta. El guion completo está en `docs/demos/v4-v5.md`; el de La Plaza, en `docs/demos/v10.md`.
- **Catálogo de componentes**: `/design`.
- **Diseños** (botón morado debajo del simulador, solo en desarrollo): cambia entre los diseños de la pantalla actual. El Diseño 1 es la vista original; los demás son clones en `src/disenos/<nombre de la ruta>/Diseno<N>.vue` (con el tipo si la ruta lo tiene, p. ej. `c-pedir.llevarme`) y se registran solos.

## Cuentas de prueba

En la pantalla de entrada (o en `/sim` → *Entrar como…*) se entra en un toque, sin escribir datos. Para entrar con el celular, el código OTP llega como un SMS simulado en la parte de arriba.

| Cuenta | Nombre | Celular | Para probar |
| --- | --- | --- | --- |
| Cliente básico | Laura Gómez Rincón | 300 111 2233 | pedir paquetes, compras y acarreos; ver el bloqueo de "Llevarme" sin verificación (RN-26); en La Plaza, comprar en el Mercado con domicilio (V10) |
| Cliente verificado | Andrés Pardo Suárez | 300 222 3344 | todos los servicios, contacto de confianza, negocios y rutas; en La Plaza vende la bicicleta del Mercado (V10) |
| Cliente con verificación pendiente | Marcela Díaz Ortiz | 300 333 4455 | aprobar o rechazar la verificación desde `/sim` |
| Cliente suspendido | Jorge Castro León | 300 444 5566 | pantalla de suspensión y su fin con el reloj |
| Domiciliario responsable | Carlos Ruiz Mendoza | 310 100 0001 | turno, ofertas, servicio completo, traslados de niños; en La Plaza, Enviar reporte (V10) |
| Domiciliario con 5 quejas este mes | Luisa Fernanda Cely | 310 100 0005 | quejas del mes y aviso de evaluación (RN-25) |
| Domiciliario con deuda de rodamiento | Jhon Fredy Lozano | — | bloqueo por rodamiento y pago (CU-51, CU-52) |
| Domiciliario pendiente de aprobación | Camilo Herrera Niño | 310 100 0012 | pantalla de espera y aprobación desde `/sim` |
| Conductor de carga | Héctor Murillo Ávila | 310 200 0001 | activarse y hacer acarreos |
| Cliente con oficio (albañil) | Ramiro Galvis Ortiz | 301 100 0000 | Trabajos como trabajador: recibir chats y recomendaciones, "Me interesa", aceptar una contratación y responder reseñas |
| Domiciliario con oficio (cargue y descargue) | Óscar Téllez Ríos | 310 100 0006 | la pestaña Trabajos y "Ofertas para mí" en la app de prestadores |
| Moderadora de La Plaza | Diana Carolina Moreno | 302 100 0004 | La Plaza como moderadora: ve lo que está en revisión (la cola se atiende en `/sim`) |
| Administrador de La Plaza | Equipo DomiApp | 302 100 0005 | La Plaza como administrador: publica en Noticias |
| Alcaldía (entidad verificada) | Prensa Alcaldía de Barbosa | 302 100 0001 | publicar en Noticias con la insignia de entidad |

Cuentas sociales simuladas: Google (`andres.pardo@gmail.com`, ya registrada; `nuevo.usuario@gmail.com`, nueva) y Apple (`privado.12ab@privaterelay.appleid.com`, nueva).

## Probar

```bash
npm run typecheck   # vue-tsc --noEmit
npm run lint        # eslint src tests
npm test            # Vitest: reglas de negocio y servidor simulado (tests/unit)
npm run test:cov    # lo mismo con cobertura (carpeta coverage/)
npm run e2e         # Playwright en 390×844 contra el servidor de desarrollo (tests/e2e)
npm run e2e:ui      # Playwright con su interfaz, para depurar
```

`npm run e2e` arranca `npm run dev` en el puerto 5173 (o reutiliza el que ya esté corriendo) y prueba:

- `bienvenida.spec.ts`: bienvenida → entrar como cliente desde `/sim` → inicio con el mapa; aviso "Sin conexión".
- `dos-telefonos.spec.ts`: dos pestañas del mismo navegador (cliente y domiciliario). Reinicia los datos, activa *Nadie acepta*, el cliente pide un paquete y Carlos lo acepta, llega, valida un código errado y los dos códigos, y lo finaliza.
- `trabajos-dos-telefonos.spec.ts`: dos pestañas (Laura y Ramiro). Laura publica que busca albañil, Ramiro toca "Me interesa", Laura lo contrata, él acepta, marcan el trabajo terminado y se califican.
- `plaza-dos-telefonos.spec.ts`: dos pestañas (Laura y Andrés). Laura, cuenta nueva, publica en Comunidad y queda en revisión; Andrés no la ve hasta que se aprueba en `/sim`, y le aparece sin recargar. Andrés, Confiable, publica en el Mercado con dos fotos y sale de inmediato.
- `plaza-interaccion.spec.ts`: dos pestañas (Andrés y Laura) y una sin sesión. Laura comenta la pregunta de Andrés y a él le aparece sin recargar; Andrés responde y a Laura le llega el aviso; Me gusta, Compartir (copia el enlace) y la página pública `/pl/:id`, que no muestra lo que está en revisión.
- `plaza-moderacion.spec.ts`: dos pestañas (Andrés y Laura). Laura hace la tercera denuncia de una publicación sospechosa y a Andrés se le quita del feed sin recargar; el filtro no deja comentar un insulto. Desde `/sim` se retira la publicación sancionando a su autor y se sanciona a Laura 7 días: a ella le cambia la pantalla sin recargar, puede leer pero no comentar ni publicar, y su cuenta sigue activa.
- `plaza-alerta.spec.ts`: tres pestañas (Andrés, el domiciliario y `/sim`). El domiciliario envía un reporte; el administrador lo publica como noticia urgente desde `/sim`; a Andrés le llega la alerta sin recargar y abre la noticia con el crédito al domiciliario, que ve su reporte publicado con los $500 de descuento en el rodamiento.
- `plaza-venta.spec.ts`: cuatro pestañas (Laura, Andrés, Carlos y `/sim` con *Nadie acepta*). Laura le escribe a Andrés por la bicicleta y pide que se la traigan; Andrés confirma con su dirección guardada; Laura pide el domicilio con el origen precargado; Carlos recibe la oferta sin la dirección y, al aceptar, la ve. Laura nunca la ve (RN-88).
- `plaza-escenarios.spec.ts`: dos pestañas (Andrés y `/sim`). Un vecino bot nuevo publica en Comunidad y queda en revisión; al aprobarlo, Andrés lo ve sin recargar. La alcaldía publica urgentes hasta pasar el tope: a Andrés le llega la alerta y la tercera sale sin alerta. Los bots actúan a pedido y las métricas cuentan a Andrés entre quienes entraron hoy.
- `sin-scroll-horizontal.spec.ts`: ninguna pantalla principal de los dos roles tiene scroll horizontal a 360 px, y ninguna etiqueta de la barra de pestañas se sale de su casilla.

Todas fallan si aparece un error en la consola. Las teselas del mapa se sirven vacías para no depender de la red.

## Construir e instalar (PWA)

```bash
npm run build       # typecheck + build en dist/ (con service worker y manifiesto)
npm run preview     # http://localhost:4173
```

La build es una PWA instalable (`vite-plugin-pwa`): manifiesto en español (`DomiApp`, vertical, pantalla completa), íconos de 192 y 512 px (normales y *maskable*), `apple-touch-icon` y *shell* sin conexión: la app abre sin red y muestra el aviso "Sin conexión". El service worker solo se registra en la build, no en `npm run dev`. Para instalarla en un celular hay que servirla por HTTPS (o por `localhost`).

Tamaños aproximados de la build (gzip): entrada `index` ~63 kB + `vue` ~44 kB + `zod` ~19 kB + CSS ~17 kB; `leaflet` (~43 kB) y cada pantalla se descargan solo cuando se necesitan.

## Estructura

```
src/
  api/        contratos (interfaces) e index que elige la implementación
  mock/       servidor simulado: base en localStorage, reloj, bus, bots, seed
  domain/     tipos, configuración de las RN y reglas puras (tests/unit)
  platform/   cámara, avisos, almacenamiento, compartir, mapas, conexión (adaptadores)
  design/     tokens (estilos.css) y componentes Ui*
  modules/    auth, cliente, prestador, compartido, comun, simulador
  router/ layouts/ stores/ composables/
tests/unit    Vitest
tests/e2e     Playwright
docs/         acuerdos, demos y documentos de migración
```

## Accesibilidad

- Contraste AA en los tokens (`src/design/estilos.css` documenta cada relación): el naranja de marca para fondos con texto blanco es `marca-500` (#c94a0e, 4,7:1); el naranja vivo del logo (`marca-400`, #f26b1d) es solo decorativo.
- Foco visible con teclado (`:focus-visible`), `aria-label` en los botones de ícono, avisos con regiones vivas (`role="status"` y `role="alert"`), hojas inferiores con `role="dialog"`, foco y Escape.
- `prefers-reduced-motion`: sin animaciones ni transiciones largas en toda la app.
- Errores de carga con *Reintentar*: `UiErrorReintentar` y `UiCarga` en `src/design` (uso en el comentario de cada componente, junto con `useDatos`).

## Migración a celular

- `docs/contratos-api.md`: endpoints REST derivados de `src/api/contratos.ts`.
- `docs/eventos-tiempo-real.md`: eventos del bus que pasarán a WebSocket.
- `docs/migracion-movil.md`: equivalencias de `src/platform` con Capacitor, permisos de las tiendas e "Iniciar sesión con Apple".
