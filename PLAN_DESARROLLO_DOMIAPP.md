# DomiApp: plan de desarrollo en 5 fases y 8 versiones (Vue 3, mobile, datos simulados)

## Alcance

El informe de casos de uso de DomiApp (71 CU, 47 RN, 11 paquetes) describe una app de domicilios para Barbosa (Santander) con cuatro servicios: llevar personas, pedidos a negocios, mandados y acarreos. Se necesita un plan para construir el **frontend en Vue 3 con datos simulados**, **solo en formato móvil** (luego se migrará a celular), centrado en las dos apps que usará la gente en la calle:

- **App del cliente**: pide, sigue, chatea, paga por fuera de la app y califica.
- **App del prestador**, con dos modos: **domiciliario** (turnos de 3 h, rechazos, retardos) y **conductor de carga** (se activa cuando quiere, solo acarreos).

El negocio y el administrador **no tienen app propia** en este plan: sus acciones (aprobar registros, confirmar pedidos y pagos, suspender, etc.) las ejecutan **bots y un panel de simulación**, para que los flujos del cliente y del prestador se puedan probar completos.

Decisiones: prestador con ambos modos · **Vue 3 + Tailwind** · **TypeScript** · **5 fases de desarrollo que agrupan las 8 versiones** · datos simulados, sin backend real.

---

## 1. Stack y decisiones técnicas

| Pieza | Elección | Por qué |
| --- | --- | --- |
| Framework | Vue 3.5 + Vite + TypeScript (`<script setup>`) | Pedido por el usuario |
| Estilos | Tailwind CSS v4 con tokens propios | Componentes propios, libres de cualquier kit; sirven igual si luego se empaqueta con Capacitor o se reescribe |
| Estado | Pinia | Stores por dominio (sesión, servicio activo, turno, chat…) |
| Rutas | Vue Router 4 con guards por rol y estado de cuenta | Cliente `/c/*`, prestador `/p/*` |
| Utilidades | VueUse (`useStorage`, `useIntervalFn`, `useBroadcastChannel`, `useVibrate`) | Menos código propio para timers y sincronización |
| Mapas | Leaflet + teselas de OpenStreetMap | Gratis, sin API key; centrado en Barbosa |
| Fechas | dayjs con locale `es` | Formatos "hace 5 min", horas de eventos |
| Validación | Zod | Formularios y contratos de datos simulados |
| Íconos | lucide-vue-next | Livianos y consistentes |
| Pruebas | Vitest (reglas de negocio) + Playwright en viewport móvil (flujos) | Las reglas RN son funciones puras y se prueban solas |
| Calidad | ESLint + Prettier + `vue-tsc --noEmit` | Parte de la definición de terminado |

### Solo formato móvil

- `viewport-fit=cover`, alto con `100dvh`, márgenes con `env(safe-area-inset-*)`.
- Contenedor único de máximo **430 px**; en escritorio se ve centrado como un teléfono (solo para desarrollar). No hay layouts de escritorio.
- Navegación inferior por pestañas, hojas inferiores (bottom sheets) en vez de modales centrados, áreas táctiles de mínimo 44 px, inputs con 16 px para que iOS no haga zoom, nada que dependa de `hover`.
- Viewports de prueba: **360×740** (Android pequeño), **390×844** (iPhone), **412×915** (Android grande).

### Preparado para migrar a celular

- **Capa `api/`**: cada módulo expone una interfaz TypeScript (`ServiciosApi`, `TurnosApi`, `ChatApi`…). Hoy la implementa `mock/`; mañana una implementación HTTP con las mismas firmas. Las vistas nunca importan `mock/`.
- **Capa `platform/`**: cámara, ubicación, notificaciones (sonido/vibración), compartir, llamar y almacenamiento pasan por adaptadores. Hoy usan APIs web; luego se cambian por plugins de Capacitor o se traducen en la reescritura.
- **Eventos en tiempo real**: el bus simulado usa los mismos nombres de evento que luego tendrá el WebSocket real.

## 2. Arquitectura del proyecto

```
domiapp/
  src/
    main.ts · App.vue
    router/            index.ts, guards.ts (sesión, rol, cuenta suspendida/pendiente)
    layouts/           MobileShell, AuthLayout, ClienteLayout (tabs), PrestadorLayout (tabs)
    design/            componentes Ui* (ver abajo) y tokens
    domain/
      types.ts         Usuario, Cliente, Prestador, Vehiculo, Servicio, EventoServicio,
                       Chat, Mensaje, Negocio, Producto, Pedido, RutaCompartida,
                       Rodamiento, Queja, Bloqueo, Notificacion
      config.ts        todas las constantes de las RN (tarifas, tiempos, límites)
      rules/           tarifa.ts, estados.ts, codigos.ts, asignacion.ts,
                       retardos.ts, rodamiento.ts, rutas.ts   (funciones puras + tests)
    api/               contratos (interfaces) + index.ts que elige la implementación
    mock/
      db.ts            base en memoria persistida en localStorage (versión + reset)
      seed/            municipios, usuarios, prestadores, negocios, catálogos, historial
      server/          implementación de cada contrato de api/ con latencia simulada
      clock.ts         reloj simulado con velocidad x1/x10/x60 (el "Temporizador")
      bus.ts           BroadcastChannel entre pestañas + elección de líder (navigator.locks)
      geo.ts           distancias (haversine), rutas simuladas e interpolación
      bots/            prestadorBot, clienteBot, negocioBot, adminBot
    platform/          camera, geolocation, notifier, share, phone, storage
    stores/            session, servicioActivo, turno, chat, notificaciones, carrito
    modules/
      auth/  cliente/  prestador/  compartido/ (chat, llamada, calificar)  simulador/
  tests/               unit/ (reglas) · e2e/ (Playwright móvil)
```

### Simulación: cómo se prueban los dos lados

1. **Una pestaña = un teléfono.** Abres el cliente en una pestaña y el prestador en otra; comparten la base en `localStorage` y se avisan por `BroadcastChannel`. Solo la pestaña líder (`navigator.locks`) corre el "servidor": temporizadores, motor de asignación y bots, para que no se dupliquen.
2. **Bots como contraparte.** Si no hay nadie manejando el otro lado, un bot lo hace: prestadores sembrados que aceptan con cierta probabilidad, clientes que responden el chat y dan códigos, negocios que confirman pedidos, un administrador que aprueba.
3. **Panel de simulación** (`/sim`, solo en desarrollo, botón flotante):
   - Reloj: velocidad x1/x10/x60, saltar +5 min / +1 h, **"pasar al día siguiente"** (dispara rodamiento, vencimiento de retardos, levantar suspensiones).
   - Cambiar de usuario sembrado en un toque.
   - Acciones de **administrador**: aprobar/rechazar registros y verificaciones (con motivo), aprobar/retirar responsable, confirmar pago de rodamiento, suspender, reabrir chat por reclamo, resolver caso archivado.
   - Acciones de **negocio**: confirmar pedido y total, "no hay un producto", confirmar pago, pedir domiciliario inmediato o programado.
   - Comportamiento de bots: probabilidad de aceptar, tiempo de respuesta, si dan el código, si aceptan el precio.
   - **Escenarios** de un toque: nadie acepta · prestador cancela · falta el código · nadie aparece · precio sin acuerdo · deuda de rodamiento · cuenta suspendida · compra de más de $100.000.
   - Bitácora de eventos (lo que el servidor simulado hizo) y botón **reset de datos**.
4. **SMS simulado:** el código OTP aparece como una notificación falsa en la parte superior.

### Datos simulados (seed)

| Dato | Cantidad / contenido |
| --- | --- |
| Municipios | Barbosa (casco urbano con radio para marcar "fuera del pueblo"), Guepsa, Vélez, Moniquirá, con coordenadas aproximadas y veredas de ejemplo |
| Direcciones | ~40 direcciones ficticias en Barbosa para el autocompletado (parque, hospital, terminal, barrios) |
| Clientes | 4: básico, verificado (con contacto de confianza), con verificación pendiente, suspendido |
| Domiciliarios | 12 en moto/carro/motocarro, 3 responsables (≥ 4,5 ★), 1 con deuda de rodamiento, 1 pendiente de aprobación; antigüedad, nº de servicios y calificaciones variadas |
| Conductores de carga | 3 (camioneta, camión pequeño, motocarro de carga) |
| Negocios | 10 aprobados (empanadas, asadero, frutería, hamburguesas, droguería, ferretería…) con 6–10 productos cada uno y reseñas |
| Rutas compartidas | 2 abiertas (p. ej. Vélez → Barbosa a las 6 p. m.) con la tabla de tarifas entre municipios |
| Historial | Servicios finalizados "ayer" por cada prestador, para calcular el rodamiento desde el primer día |
| Config | Fecha de lanzamiento simulada (para el periodo gratis de 2 meses, RN-03) que se puede mover desde el panel |

Cuentas de prueba con nombre visible en el login simulado ("Cliente verificado", "Domiciliario responsable"…) para entrar sin escribir datos.

### Máquina de estados del servicio (sección 9 del informe)

`Programado → Buscando prestador → (Acordando precio) → En camino a recoger → En camino a entregar → Finalizado`, con salidas a `Cancelado` y `Caso archivado`. Vive en `domain/rules/estados.ts`: tabla de transiciones permitidas, y **cada transición guarda un `EventoServicio` con hora y actor** (de ahí salen reclamos, rodamiento y retardos). Las vistas solo llaman a acciones del contrato; nunca cambian el estado a mano.

### Componentes base (`design/`)

`UiButton`, `UiInput`, `UiOtpInput`, `UiTopBar`, `UiTabBar`, `UiBottomSheet`, `UiDialog`, `UiToast`, `UiAvatar`, `UiBadge`, `UiRating` (estrellas, lectura y edición), `UiCountdown` (anillo y texto), `UiMoney` (formato `$3.500` COP), `UiStepper`, `UiPhotoPicker` (cámara/galería con compresión), `UiMap` (Leaflet con marcadores y ruta), `UiAddressPicker`, `UiEmptyState`, `UiSkeleton`, `UiSwitchGrande` (iniciar turno / activarse).

---

## 3. Fases y versiones

El desarrollo se organiza en **5 fases**; cada fase agrupa una o dos de las **8 versiones**. Cada versión es demostrable de punta a punta y termina con un tag `v0.N.0`; cada fase termina con un **hito** y un **criterio de salida** que hay que cumplir antes de empezar la siguiente. Los lados cliente y prestador avanzan juntos para que todo se pueda probar con dos pestañas.

| Fase | Nombre | Versiones | Estimado (1 dev) | Hito al cerrar la fase |
| --- | --- | --- | --- | --- |
| 1 | Cimientos | V1, V2 | 2 semanas | Cliente y prestador se registran, se verifican y entran a su app |
| 2 | Prestador listo para trabajar | V3 | 1 semana | El prestador inicia turno o se activa, con retardos y rodamiento reales |
| 3 | Núcleo del servicio | V4, V5 | 3,5 semanas | Un servicio completo entre dos pestañas: pedir → asignar → códigos → finalizar → calificar |
| 4 | Los cuatro servicios | V6, V7 | 4 semanas | Personas, mandados, acarreos y pedidos a negocios funcionando de punta a punta |
| 5 | Cierre y paso a celular | V8 | 1,5 semanas | App pulida, probada, instalable y documentada para la migración |

Total estimado: **12 semanas** para una persona (estimación, se ajusta al cerrar la fase 1).

| Versión | Tema | Fase | Estimado |
| --- | --- | --- | --- |
| V1 | Base del proyecto, diseño móvil y simulador | 1 | 1 semana |
| V2 | Cuentas, registro y verificación | 1 | 1 semana |
| V3 | Prestador: turnos, disponibilidad, retardos y rodamiento | 2 | 1 semana |
| V4 | Núcleo I: solicitar, buscar y asignar | 3 | 1,5 semanas |
| V5 | Núcleo II: seguimiento, chat, códigos y cierre | 3 | 2 semanas |
| V6 | Llevar personas, mandados y acarreos | 4 | 2 semanas |
| V7 | Pedidos a negocios y rutas compartidas | 4 | 2 semanas |
| V8 | Moderación, historial y preparación para celular | 5 | 1,5 semanas |

---

## FASE 1 — Cimientos (V1 + V2 · 2 semanas)

**Objetivo:** dejar la base técnica sobre la que se construye todo (arquitectura, diseño móvil, datos simulados, servidor falso) y que cliente y prestador puedan crear su cuenta y entrar a su app.

**Por qué primero:** todo lo demás depende de la capa `api/`↔`mock/`, del reloj simulado y de tener usuarios con sesión, rol y estado de cuenta.

**Criterio de salida:** se cumplen los criterios de V1 y V2; el simulador aprueba registros; las dos pestañas se sincronizan; las reglas de `config.ts` reflejan las 47 RN.

**Riesgos:** sobrediseñar el sistema de componentes (mitigación: solo los componentes que piden V1–V2, el resto se agrega cuando se necesite); el `localStorage` se llena con fotos (mitigación: comprimir imágenes en `UiPhotoPicker`).

### V1 — Base del proyecto, diseño móvil y simulador

**Objetivo:** proyecto andando con la arquitectura completa, el sistema de diseño, los datos sembrados y el servidor simulado; ambos roles navegan entre pantallas base.

**Entregables**
1. Proyecto Vite + Vue 3 + TS + Tailwind + Router + Pinia + VueUse + ESLint/Prettier + Vitest, alias `@/`, scripts `dev`, `build`, `test`, `typecheck`, `lint`.
2. `MobileShell` con las reglas de formato móvil de la sección 1.
3. Tokens de diseño (colores primario/éxito/alerta/peligro/neutros, tipografía, radios, sombras) y los componentes base. Ruta `/design` (solo desarrollo) con el catálogo de componentes.
4. `domain/types.ts` y `domain/config.ts` con todas las constantes de las RN.
5. `mock/`: `db` con versión de esquema y reset, seed completo, latencia simulada (300–900 ms) con inyección opcional de errores, `clock`, `bus` con elección de líder.
6. Contratos en `api/` (vacíos donde aún no hay funcionalidad) y la implementación simulada conectada.
7. Adaptadores de `platform/` con su primera versión web.
8. Rutas y guards: `/bienvenida`, `/auth/*`, `/c/inicio|actividad|negocios|perfil`, `/p/inicio|servicios|ganancias|perfil`, `/sim`.

**Pantallas**
- Común: Splash, Bienvenida (carrusel de 3 tarjetas sobre los 4 servicios), "¿Qué quieres hacer?" → *Pedir un servicio* / *Trabajar con DomiApp*.
- Cliente: Inicio con `UiMap` centrado en Barbosa mostrando los prestadores sembrados; pestañas vacías con estado vacío.
- Prestador: Inicio con tarjeta de estado (fuera de turno) y pestañas vacías.
- Simulador: reloj, cambio de usuario, reset, bitácora.

**Criterios de aceptación**
- `npm run dev` levanta sin errores; `typecheck`, `lint` y `test` pasan.
- En 360, 390 y 412 px no hay scroll horizontal y la barra inferior respeta el área segura.
- Los datos persisten al recargar y el reset los restaura.
- Con dos pestañas abiertas, un evento emitido en una aparece en la bitácora de la otra, y solo una corre el servidor.

**Demo:** abrir → splash → elegir rol → ver el mapa de Barbosa con domiciliarios → abrir el simulador → acelerar el reloj → cambiar a un usuario prestador.

---

### V2 — Cuentas, registro y verificación (P01)

**Casos de uso:** CU-01, CU-02, CU-03, CU-04, CU-05, CU-06, CU-07, CU-08 · simulados: CU-10, CU-11.
**Reglas:** RN-07, RN-08, RN-25 (pantalla de suspendido), RN-26, RN-40.

**Cliente**
- **Registro (CU-01):** nombre, celular (10 dígitos que empiezan en 3), correo opcional → OTP → aceptar política de tratamiento de datos → cuenta en nivel **básico**. Si el celular ya existe: ofrecer iniciar sesión (1a).
- **OTP (CU-03):** 6 casillas con autoavance y pegado, SMS simulado, reenviar con espera de 30 s, código vencido o errado con mensaje.
- **Iniciar sesión (CU-04):** celular + OTP, "Continuar con Google" y "Continuar con Apple" simulados; si la cuenta social no tiene celular verificado, se pide antes de entrar. Sesión persistente.
- **Verificar identidad (CU-02):** stepper foto de cédula → selfie → enviar → estados *pendiente / aprobada / rechazada con motivo* y reintento. Insignia **"Cliente verificado"**.
- **Perfil (CU-05):** foto, nombre, correo, **direcciones guardadas** (crear/editar/borrar con mapa: Casa, Trabajo, otra) y **contacto de confianza** (nombre + celular) para el botón de emergencia.
- **Cuenta suspendida (CU-04 3a):** pantalla que bloquea pedir, con la fecha hasta la que dura.

**Prestador**
- **Registro (CU-06 / CU-07):** elegir *Domiciliario* o *Conductor de carga* → datos + OTP → foto de perfil → **documentos (CU-08):** cédula, licencia, papeles del vehículo (SOAT, tecnomecánica, tarjeta de propiedad) → **vehículo:** tipo (moto, carro, motocarro / camioneta, camión, motocarro de carga), placa con validación de formato, marca y color → resumen → enviar.
- **Pendiente de aprobación:** pantalla de espera con el estado de cada documento; **rechazado con motivo** → corregir solo lo rechazado y reenviar.
- **Sesión en un solo celular (RN-40):** cada pestaña tiene un `deviceId`; el simulador permite "entrar desde otro celular", que pide OTP y cierra la sesión anterior con aviso.
- **Perfil:** datos, vehículo, documentos, insignia *Responsable* si la tiene; cambiar cédula o vehículo devuelve la cuenta a revisión.

**Simulador:** aprobar/rechazar registros y verificaciones con motivo (CU-10), aprobar o retirar *domiciliario responsable* solo a quien tenga ≥ 4,5 ★ (CU-11), suspender una cuenta. Opción de auto-aprobar a los N segundos.

**Criterios de aceptación**
- Un cliente nuevo queda básico; tras aprobar la verificación en el simulador, ve la insignia sin recargar.
- Un prestador nuevo no entra al inicio de trabajo hasta ser aprobado; si lo rechazan, ve el motivo y puede reenviar.
- Entrar como prestador desde una segunda pestaña ("otro celular") cierra la sesión de la primera.
- Un usuario suspendido ve la pantalla de suspensión en cualquier ruta protegida.

---

## FASE 2 — Prestador listo para trabajar (V3 · 1 semana)

**Objetivo:** que el domiciliario pueda iniciar y terminar turno y el conductor de carga activarse, con las reglas de retardos y rodamiento funcionando y probadas.

**Por qué antes del núcleo:** el motor de asignación de la fase 3 necesita saber quién está en turno, quién espera para volver a la fila y quién debe rodamiento.

**Criterio de salida:** criterios de V3 cumplidos y `retardos.ts` y `rodamiento.ts` con todas sus pruebas en verde.

**Riesgos:** malinterpretar RN-42 (saldo, espera de 5 o 10 min, vencimiento a 7 días). Mitigación: escribir primero las pruebas con los ejemplos del informe y validarlas con quien escribió las reglas.

### V3 — Prestador: turnos, disponibilidad, retardos y rodamiento (P02, P09)

**Casos de uso:** CU-12, CU-13, CU-14, CU-15, CU-50, CU-51, CU-52 (CU-16 queda listo en `retardos.ts` y se dispara en V4).
**Reglas:** RN-03, RN-04, RN-05, RN-06, RN-08, RN-17, RN-42.

**Domiciliario — Inicio**
- Interruptor grande **"Iniciar turno"** → verifica rodamiento (CU-52). Si debe: pantalla de bloqueo con el valor y botón *Pagar rodamiento*.
- En turno: cronómetro del turno y barra hacia las **3 h mínimas**; estado **"En la fila"** o **"Vuelves a la fila en mm:ss"** (espera RN-42: 5 min, o 10 si el saldo pasa de 30; cuenta como tiempo de turno).
- Tarjetas: **saldo de retardo** (x/60 min, vence en N días), **rechazos de hoy** (x de 2 sin retardo), servicios del turno.
- **Terminar turno (CU-13):** si hay servicio en curso, no deja (1a); si no lleva 3 h, hoja de advertencia "Se te sumarán 30 minutos de retardo" → confirmar suma el retardo (CU-14).

**Conductor de carga — Inicio**
- Interruptor **Activo / Inactivo** (CU-15), con la misma verificación de rodamiento; sin turno mínimo, sin rechazos contados, sin retardos.

**Ganancias y rodamiento (ambos)**
- **Rodamiento de hoy:** desglose de ayer (servicios × $200, rutas compartidas × $400, − $500 por cada viaje perdido por cancelación del cliente) y total. Banner **"Periodo gratis: te quedan N días"** mientras dure (comisión $0).
- **Pagar (CU-51):** datos de la cuenta de DomiApp (ficticia) con botón copiar → subir foto del comprobante → estado *en revisión* → el administrador confirma en el simulador → *al día*.
- Historial de rodamientos por día y estado.
- Resumen informativo de lo cobrado a clientes (DomiApp no maneja ese dinero; solo se muestra).

**Servidor simulado (Temporizador)**
- Cada "medianoche" del reloj simulado: calcula el rodamiento (CU-50), marca deuda, vence saldos de retardo con 7 días sin faltas.
- Espera de la fila al iniciar turno y al terminar cada servicio.

**Pruebas unitarias (obligatorias en esta versión)**
- `retardos.ts`: tope de 60 min, espera 5 vs 10, descuento del saldo, vencimiento a los 7 días, 2 rechazos gratis y 10 min desde el tercero, excepciones (fuera del pueblo, desacuerdo de precio, nadie apareció).
- `rodamiento.ts`: periodo gratis, $200/$400, compensación de $500, bloqueo por deuda de días anteriores.

**Criterios de aceptación**
- El domiciliario con deuda no puede iniciar turno; tras pagar y confirmar en el simulador, sí.
- Terminar a las 2 h suma 30 min de saldo y la siguiente vez que inicia turno espera 5 min antes de entrar a la fila (10 si el saldo pasa de 30).
- "Pasar al día siguiente" genera el rodamiento correcto con los servicios sembrados.

---

## FASE 3 — Núcleo del servicio (V4 + V5 · 3,5 semanas)

**Objetivo:** el flujo común a los cuatro servicios (P03 y P04), completo en los dos lados: solicitar, calcular tarifa, buscar y asignar, aceptar o rechazar, seguir en vivo, chatear, llamar, acordar precio, validar códigos, finalizar, cancelar y calificar.

**Por qué es la fase más importante:** los paquetes P05 a P08 heredan este flujo; si el núcleo queda bien, cada servicio de la fase 4 solo agrega sus pasos propios.

**Criterio de salida:** criterios de V4 y V5 cumplidos; el flujo completo de un paquete funciona con dos pestañas y también solo con bots; todos los escenarios del simulador del núcleo (nadie acepta, prestador cancela, falta el código, nadie aparece, precio sin acuerdo) terminan en el estado correcto.

**Riesgos:** condiciones de carrera entre pestañas (dos aceptan la misma oferta). Mitigación: solo la pestaña líder cambia estados y toda transición pasa por `estados.ts`. Timers difíciles de probar. Mitigación: todo tiempo sale del reloj simulado, nunca de `setTimeout` directo.

### V4 — Núcleo I: solicitar, buscar y asignar (P03, parte 1)

**Casos de uso:** CU-17, CU-18, CU-20, CU-21, CU-22, CU-16, CU-27, CU-49, CU-66 · CU-44 (recogida de paquete) como primer servicio real; los demás tipos muestran "Próximamente" hasta V6/V7.
**Reglas:** RN-06, RN-09, RN-11, RN-13, RN-24, RN-28, RN-29, RN-32, RN-34, RN-39, RN-42.

**Cliente**
- **Inicio:** mapa + 4 tarjetas de servicio (*Llevarme*, *Pedir a un negocio*, *Mandado*, *Acarreo*) y acceso a *Recoger un paquete*.
- **Origen y destino (`UiAddressPicker`):** autocompletado sobre las direcciones sembradas (geocodificación simulada), pin arrastrable en el mapa, "mi ubicación", direcciones guardadas. Si un punto cae fuera del casco urbano: etiqueta **"Fuera del pueblo"** (2a).
- **Resumen (CU-18):** distancia, tarifa según RN-09 o **"Por acordar"** (fuera del pueblo o sin tarifa fija), **forma de pago (CU-49):** efectivo o transferencia al prestador, notas para el prestador → *Confirmar*.
- **Buscando prestador (CU-20):** animación, cuenta regresiva **5:00 (10:00 en acarreos)**, botón cancelar. Al terminar: hoja **"¿Buscamos otra ronda?"** con su propia cuenta de 3 min (CU-66); *No* o sin respuesta → cancelado y aviso de poca cobertura en la bitácora.
- **Asignado:** tarjeta del prestador (foto, nombre, vehículo y placa, antigüedad, nº de servicios, calificación) y **los dos códigos** (recogida y entrega) con copiar/compartir.
- **Cancelar (CU-27):** confirmación; sin prestador se cancela sin más; con prestador asignado muestra el mensaje textual de RN-32 y registra la compensación de $500 para el rodamiento del prestador.

**Prestador**
- **Oferta entrante (CU-21):** pantalla completa con sonido y vibración: tipo, origen, destino, distancia a recoger, tarifa o "Por acordar", insignias *Fuera del pueblo* y *Cliente verificado*, anillo de **30 s**, *Aceptar* / *Rechazar*.
- **Rechazar o dejar vencer (CU-22):** suma al conteo del día salvo fuera del pueblo; desde el tercero, aviso "+10 min de retardo" (CU-16).
- **Aceptado:** pantalla de servicio en curso con dirección y mapa, estado *En camino a recoger* (la navegación y los códigos llegan en V5).

**Servidor simulado — motor de asignación (`rules/asignacion.ts` + `mock/server`)**
1. Candidatos: en turno o activos, del tipo correcto (conductores solo acarreos), sin servicio en curso, no bloqueados por el cliente, aprobados.
2. Ordena por distancia al origen; deja al final a los que esperan para volver a la fila (RN-42: se les ofrece si no hay nadie más).
3. Ofrece 30 s a cada uno; quien rechaza no vuelve a recibirlo en esa ronda.
4. Los bots aceptan con probabilidad configurable tras 3–20 s; si el prestador "real" de otra pestaña es candidato, la oferta le llega a él.

**Pruebas:** tarifas y "fuera del pueblo", orden y exclusiones de la asignación, transiciones permitidas y prohibidas de la máquina de estados, códigos distintos de 4 dígitos.

**Criterios de aceptación**
- Con dos pestañas: el cliente pide un paquete y la oferta llega al prestador real si es el más cercano; si la deja vencer, pasa al siguiente y su conteo de rechazos sube.
- Escenario "nadie acepta": a los 5 min (acelerado) aparece la pregunta de otra ronda; sin respuesta en 3 min, el servicio queda cancelado.
- Cancelar con prestador asignado muestra el mensaje de RN-32 y el prestador ve la compensación en su rodamiento del día siguiente.

---

### V5 — Núcleo II: seguimiento, chat, códigos y cierre (P03 parte 2, P04, calificaciones)

**Casos de uso:** CU-19, CU-23, CU-24, CU-25, CU-26, CU-28, CU-29, CU-53, CU-54, CU-67.
**Reglas:** RN-10, RN-13, RN-14, RN-21, RN-22, RN-23, RN-30, RN-31, RN-33.

**Cliente**
- **Seguimiento en vivo (CU-23):** marcador del prestador moviéndose por una ruta simulada, tiempo estimado, banner de estado y **notificación con sonido al llegar** al origen.
- **Chat temporal (CU-28):** texto, fotos, compartir ubicación, mensajes del sistema ("Recogida validada · 10:42"), respuestas rápidas.
- **Llamar (CU-29):** pantalla de llamada simulada "Llamando a través de DomiApp", sin mostrar números; el botón desaparece al terminar.
- **Acordar precio (CU-19):** tarjeta en el chat "Precio propuesto $X" con *Aceptar* / *No estoy de acuerdo*. Sin acuerdo → vuelve a buscar sin rechazo; tras **3 desacuerdos**, sugerencia de subir el valor (RN-33).
- **El prestador canceló (CU-67):** aviso y vuelta a *Buscando prestador* conservando los códigos.
- **Finalizado (CU-26):** calificar al prestador (CU-53) en atención, recorrido y presentación + comentario; el chat se oculta y el detalle ya no muestra datos del prestador (RN-23).

**Prestador**
- **Navegación:** mapa con la ruta al origen y al destino, botón "Abrir en mapas" (adaptador `platform/`).
- **"Llegué"** → notifica al cliente y arranca la **espera de 3 min** (RN-31); al cumplirse: *Seguir esperando* o *Cancelar sin penalidad*.
- **Validar código (CU-24):** teclado numérico de 4 dígitos, error con reintento (3a), confirmación en el chat; pasa a *En camino a entregar*; repetir en el destino con el código de entrega.
- **"No me dieron el código" (CU-25):** confirmación → servicio en *Caso archivado* → pantalla "Atención al cliente se comunicará".
- **Registrar precio (CU-19):** cuando la tarifa es "Por acordar", campo de precio en el chat que envía la tarjeta al cliente.
- **Cobrar y finalizar (CU-26):** recordatorio de forma de pago y valor → *Finalizar* → calificar al cliente (CU-54) → vuelve a la fila con la espera de RN-42.
- **Cancelar servicio aceptado (CU-67):** advertencia "cuenta como rechazo y se registra una queja"; excepciones sin castigo para fuera del pueblo y para nadie apareció.

**Servidor simulado:** interpolación de la ruta a velocidad según vehículo (posición cada 2 s según el reloj), bot cliente (responde el chat con frases predefinidas, da o no el código según el escenario, acepta precios bajo un umbral), bot prestador equivalente, registro de comisión al finalizar.

**Criterios de aceptación**
- Flujo completo con dos pestañas: pedir paquete → aceptar → chatear → llamar → validar recogida → validar entrega → finalizar → ambos califican; al "pasar al día siguiente", el rodamiento incluye ese servicio.
- Escenario "falta el código" termina en *Caso archivado*; "nadie aparece" permite cancelar a los 3 min sin rechazo ni retardo.
- Tras finalizar, el chat no aparece para ninguno de los dos.

---

## FASE 4 — Los cuatro servicios (V6 + V7 · 4 semanas)

**Objetivo:** sobre el núcleo, agregar lo propio de cada servicio: llevar personas (incluido el niño y el botón de emergencia), mandados (compras, paquetes, consignaciones), acarreos y pedidos a negocios con rutas compartidas.

**Orden dentro de la fase:** V6 primero porque solo extiende el núcleo; V7 después porque además necesita el chat persistente con el negocio, el carrito, los servicios programados y las entregas múltiples.

**Criterio de salida:** criterios de V6 y V7 cumplidos; los cuatro tipos de servicio se pueden pedir desde el inicio del cliente (ya no queda ningún "Próximamente") y cada uno llega al prestador correcto.

**Riesgos:** la fase más larga y con más pantallas. Mitigación: reutilizar las pantallas del núcleo con "pasos extra" por tipo de servicio en lugar de copiarlas; si se atrasa, las rutas compartidas pueden pasar a la fase 5 sin bloquear lo demás.

### V6 — Llevar personas, mandados y acarreos (P05, P07, P08)

**Casos de uso:** CU-32, CU-33, CU-34, CU-64, CU-43, CU-44 (completo), CU-45, CU-46, CU-47, CU-65, CU-48.
**Reglas:** RN-08, RN-09, RN-12, RN-15, RN-26, RN-27, RN-35, RN-36, RN-37.

**Cliente**
- **Llevarme (CU-32):** exige cliente verificado (si no, lleva a CU-02); solo se usa código de recogida.
- **Traslado de un niño (CU-33):** interruptor "Es para un niño" → **elegir domiciliario responsable (CU-47)** de una lista de los mejor calificados en turno (foto, ★, antigüedad); si rechaza, elegir otro; si no hay, no deja continuar. Datos de quien recibe y compartir con esa persona el código de entrega.
- **Botón de emergencia (CU-64):** visible durante cualquier traslado; se activa manteniendo presionado 2 s → alerta al administrador (bitácora) y al contacto de confianza, y ofrece llamar al **123**.
- **Mandado de compras (CU-43):** lista de compras (renglones con cantidad), lugares sugeridos opcionales (varias paradas), tarifa de $4.000 a $10.000 según lugares y espera. En el chat recibe la foto de la factura, preguntas por productos faltantes y, si pasa de $100.000, la tarjeta para acordar transferencia (CU-46). Al recibir: resumen de compras + servicio a pagar.
- **Recogida de paquete (CU-44):** quién entrega y quién recibe, y compartir cada código con la persona correcta (Web Share).
- **Pago de servicios o consignación (CU-45):** cliente verificado + responsable; qué pagar, dónde y cuánto; el domiciliario recoge el dinero primero; recibe la foto del recibo.
- **Acarreo (CU-48):** qué es, cuánto, tamaño (pequeño / mediano / grande), foto opcional; busca **solo conductores de carga por 10 min**; precio por acordar en el chat; quién carga y descarga se acuerda entre ellos.

**Prestador**
- Insignia *Responsable*; los servicios delicados solo se ofrecen a responsables.
- **Traslado:** al llegar marca *Finalizar* (sin código de entrega); también tiene botón de emergencia.
- **Traslado de un niño (CU-34):** en el destino toma la foto de la entrega → se envía por el chat → finalizar. Si nadie recibe: espera 3 min → contactar a quien lo envió (chat/llamada) → *Devolver al niño*, que crea el tramo de regreso al origen. Nunca permite finalizar sin foto ni sin devolución.
- **Mandado (CU-65):** lista de compras con check y precio real por renglón, contador de **adelanto** con tope de $100.000 (al superarlo dispara CU-46), foto de la factura que reemplaza el código de recogida (RN-35), cobro de compras + servicio al entregar.
- **Consignación:** recoger dinero (código de recogida) → pagar → foto del recibo → entregar (código de entrega).
- **Acarreo (conductor de carga):** la oferta muestra la carga y su foto; registra el precio; código al cargar y al descargar.

**Pruebas:** tarifa de mandados, filtro de responsables (≥ 4,5 ★ y aprobado), evento de emergencia registrado con ubicación, tope de adelanto.

**Criterios de aceptación**
- Un cliente básico no puede pedir traslado sin verificarse.
- Sin responsables en turno, el traslado de un niño no deja continuar.
- El mandado avanza a *En camino a entregar* solo con la foto de la factura.
- Un acarreo nunca se ofrece a un domiciliario.

---

### V7 — Pedidos a negocios y rutas compartidas (P06)

**Casos de uso:** CU-30, CU-35, CU-36, CU-38, CU-40 (lado domiciliario), CU-55, CU-56, CU-69, CU-71 · simulados: CU-37, CU-39, CU-40 (lado negocio), CU-68, CU-70.
**Reglas:** RN-16, RN-19, RN-20, RN-38, RN-41, RN-43, RN-44, RN-45, RN-46, RN-47.

**Cliente**
- **Negocios (CU-35, CU-71):** selector *Mi municipio / Otro municipio / Pueblos cercanos*, chips de categorías (varias), búsqueda, lista con foto, categoría, ★, abierto/cerrado e insignia "Ruta desde Vélez hoy 6 p. m."; los de otros municipios aparecen solo si tienen ruta abierta hacia el del cliente.
- **Perfil del negocio:** portada, descripción, dirección, fotos, catálogo por secciones (nombre, precio, foto), reseñas, **favorito (CU-56)**, *Escribir al negocio*.
- **Carrito:** productos y notas, o escribirle directo al negocio lo que quiere.
- **Chat con el negocio (CU-30, CU-36):** persistente; el pedido llega como tarjeta; el bot del negocio confirma productos y total (pedido + domicilio) o avisa que falta algo para ajustar; luego se pide la dirección o la ubicación (CU-37 paso 3).
- **Forma de pago (RN-16):** transferir pedido + domicilio al negocio · transferir el pedido y pagar el domicilio al domiciliario · todo contraentrega. Con transferencia: datos del negocio, **subir comprobante (CU-38)**, estado "Esperando confirmación" → confirmado, o "no aparece" → chat y opción de queja.
- **Seguimiento:** cuando el negocio pide domiciliario (inmediato o "sale en ~20 min") se usa el seguimiento de V5; el cliente da el código de entrega.
- **Rutas compartidas (CU-69):** precio fijo por pedido (RN-44), hora de salida, hora límite, cupos, cuántos faltan para el mínimo; pedir descuenta un cupo. Al cierre: "Tu ruta sale" o, sin mínimo, el negocio propone por chat un precio mayor o cancelar.
- **Reseñar negocio (CU-55)** después del pedido; lista de **Favoritos**; los chats con negocios en *Actividad*.

**Prestador (domiciliario)**
- **Oferta de pedido (CU-40):** origen = negocio, destino = cliente, forma de pago, insignia "Adelantas $X" si es contraentrega, hora si es programado.
- **En el negocio:** el negocio da el código de recogida; si es contraentrega paga con su dinero; si pasa de $100.000, aviso de RN-41 (lo resuelven negocio y domiciliario).
- **Ruta compartida:** servicio con varias entregas ordenadas, cada una con su código, progreso "2 de 5", comisión de $400; solo para domiciliarios del municipio de origen, programada a la hora de salida.

**Servidor simulado:** bot de negocio (responde en 5–30 s, a veces falta un producto, pide domiciliario inmediato o programado, confirma pagos); el Temporizador cierra rutas a la hora límite (CU-70) y dispara servicios programados a su hora.

**Pruebas:** precio de ruta con el ejemplo de RN-44 ($18.000 / 4 + $1.500 = **$6.000**), cierre con y sin mínimo, totales del carrito, filtro por municipio y categoría.

**Criterios de aceptación**
- Pedido completo: catálogo → chat → confirmación → transferencia con comprobante → confirmación del negocio → domiciliario → entrega con código → reseña.
- Una ruta que no completa el mínimo no genera servicio y abre la negociación por chat.
- Un negocio de otro municipio sin ruta abierta no aparece al cliente.

---

## FASE 5 — Cierre y paso a celular (V8 · 1,5 semanas)

**Objetivo:** cerrar la moderación y el historial, pulir la experiencia, completar las pruebas y dejar todo listo para la migración a celular.

**Criterio de salida:** criterios de V8 cumplidos; los 71 casos de uso están en una versión, simulados o marcados fuera de alcance (sección 4); los documentos de migración están escritos.

**Riesgos:** dejar la fase de pulido para "si sobra tiempo". Mitigación: la definición de terminado (sección 5) se aplica desde la V1, así esta fase no arrastra deuda acumulada.

### V8 — Moderación, historial y preparación para celular

**Casos de uso:** CU-57, CU-58, CU-31 (vista del usuario), CU-59 y CU-60 (efectos en la app), CU-61 (estado visible del caso) · simulado: CU-62.
**Reglas:** RN-21, RN-23, RN-24, RN-25, RN-30.

**Cliente**
- **Actividad:** historial de servicios con filtros por tipo y estado; detalle con la línea de tiempo de estados y horas, sin datos del prestador (RN-23).
- **Bloquear a un domiciliario (CU-57):** desde el detalle, con motivo opcional; el motor de asignación deja de ofrecérselo.
- **Presentar queja (CU-58):** categoría, descripción y foto; estado de la queja.
- **Chat reabierto por reclamo (CU-31):** cuando el administrador lo reabre en el simulador, vuelve a aparecer con un aviso.
- **Casos en atención al cliente:** estado visible de los casos archivados y de mandados cancelados.

**Prestador**
- Historial de servicios con lo cobrado por día.
- **Quejas del mes** (x de 6) y quejas automáticas por servicios aceptados no realizados.
- Presentar queja contra un cliente (p. ej. no pagó el adelanto, CU-26 2a).
- **Suspensión:** pantalla con la fecha de fin y cuenta regresiva; se levanta sola con el reloj (CU-60).

**Transversal**
- Centro de notificaciones con insignias y preferencias de sonido/vibración.
- Estados vacíos, skeletons, errores de red simulados con reintento, aviso sin conexión.
- Accesibilidad: contraste AA, `aria-label` en íconos, foco visible, `prefers-reduced-motion`.
- Rendimiento: rutas con carga diferida, imágenes comprimidas, revisión del tamaño del bundle.
- PWA instalable (`vite-plugin-pwa`): ícono, splash y shell sin conexión.
- **Pruebas:** reglas con cobertura ≥ 90 %; Playwright en 390×844 con los flujos clave, incluido uno con dos pestañas (cliente + prestador).
- **Documentos para la migración:**
  - `docs/contratos-api.md`: endpoints derivados de las interfaces de `api/`.
  - `docs/eventos-tiempo-real.md`: eventos del bus que pasarán a WebSocket.
  - `docs/migracion-movil.md`: equivalencias de `platform/` (cámara, ubicación, notificaciones push, compartir, llamadas enmascaradas), permisos que pedirán las tiendas (ubicación en segundo plano para el prestador, cámara) y el requisito de Apple sobre iniciar sesión con Apple (RN-40).

**Criterios de aceptación**
- Un domiciliario bloqueado nunca vuelve a recibir servicios de ese cliente.
- Seis quejas en el mes muestran el aviso de evaluación; al suspender en el simulador la cuenta se bloquea y se levanta sola a la semana del reloj simulado.
- Todas las pruebas pasan y la app se instala como PWA en un celular.

---

## 4. Trazabilidad de casos de uso

| Fase | Versión | Casos de uso de cliente y prestador | Simulados (negocio / administrador / Temporizador) |
| --- | --- | --- | --- |
| 1 | V1 | — (base) | — |
| 1 | V2 | CU-01, 02, 03, 04, 05, 06, 07, 08 | CU-10, 11 |
| 2 | V3 | CU-12, 13, 14, 15, 51, 52 | CU-50 |
| 3 | V4 | CU-17, 18, 20, 21, 22, 27, 44 (básico), 49 | CU-16, 66 |
| 3 | V5 | CU-19, 23, 24, 25, 26, 28, 29, 53, 54, 67 | — |
| 4 | V6 | CU-32, 33, 34, 43, 44, 45, 46, 47, 48, 64, 65 | — |
| 4 | V7 | CU-30, 35, 36, 38, 40 (domiciliario), 55, 56, 69, 71 | CU-37, 39, 40 (negocio), 68, 70 |
| 5 | V8 | CU-57, 58, 31 (usuario), 59 y 60 (efectos), 61 (estado) | CU-62 |
| 6 | V9 | CU-72 a 86 | CU-87, 88 (administrador); el negocio publica y contrata |
| 7 | V10 | Fase 1: CU-89 a 95. Fase 2: CU-98 a 100. Fase 3: CU-91, CU-103. Fase 4: CU-104, CU-109. Fase 5: CU-96, 97, 101, 102. Fase 6: bots, los seis escenarios y métricas en `/sim` | CU-105, CU-106, CU-107, CU-108, CU-110 y CU-111 (moderador y administrador desde `/sim`); CU-112 (vencer publicaciones del Mercado); CU-113 (ocultar por denuncias); CU-114 (avisos de comentarios, alertas y vencimientos); métricas de La Plaza (moderador y administrador) |

**Fuera de alcance** (apps del negocio y del administrador): CU-09, CU-41, CU-42 (el negocio llega sembrado) y CU-63 (reportes). De Trabajos (P12): el registro de vendedores sin local de RN-66 (que depende de CU-09) y el registro asistido de quien no tiene celular inteligente.

## 5. Definición de terminado (todas las versiones)

- `typecheck`, `lint` y `test` en verde; sin errores en consola.
- Revisado en 360×740 y 390×844 sin scroll horizontal y con áreas seguras respetadas.
- Las reglas nuevas están en `domain/rules/` con pruebas unitarias.
- Los escenarios nuevos se pueden disparar desde el simulador.
- Guion de demo de la versión escrito en `docs/demos/vN.md`, `CHANGELOG.md` actualizado y tag `v0.N.0`.

