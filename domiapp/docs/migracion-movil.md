# Migración a celular (Android e iOS)

DomiApp se construyó solo para móvil y con dos capas de aislamiento para que pasar a celular no obligue a tocar las vistas:

- **`src/api/`**: contratos TypeScript. Hoy los implementa el servidor simulado (`src/mock`); mañana una implementación HTTP + WebSocket (`contratos-api.md`, `eventos-tiempo-real.md`).
- **`src/platform/`**: todo lo que depende del teléfono (cámara, avisos, almacenamiento…). Hoy usa APIs web; en el celular cada archivo cambia su interior por un plugin de **Capacitor** con la misma firma.

Camino recomendado: empaquetar esta misma app Vue con **Capacitor 7** (una base de código, Android + iOS) y dejar la PWA (ya instalable, ver `README.md`) como canal web. Si después se reescribe en nativo, estas tablas sirven igual como lista de capacidades.

## Equivalencias de `src/platform`

| Archivo / función | Hoy (web) | Capacitor | Notas |
| --- | --- | --- | --- |
| `camera.ts` · `tomarFoto(lente)` | `<input type="file" capture>` + compresión en canvas (640 px, JPEG 0,6) | `@capacitor/camera` → `Camera.getPhoto({ source: CameraSource.Camera, direction: lente === 'frontal' ? 'FRONT' : 'REAR', quality: 60, width: 1280, resultType: 'uri' })` | Subir el archivo a `POST /archivos` (no `data:` en el JSON). `comprimir()` se conserva para la web. `fotoDeEjemplo` es solo de desarrollo. |
| `camera.ts` · `elegirImagenes(origen, maximo)`, `comprimirBlob` (V10) | `<input type="file" accept="image/*" multiple>` (con `capture` si es la cámara) + compresión en canvas a 1280 px y JPEG 0,75, y miniatura de 400 px | `Camera.pickImages({ limit: maximo, quality: 75, width: 1280 })` para la galería y `Camera.getPhoto({ source: CameraSource.Camera })` para la cámara | La Plaza. Hoy los archivos van a IndexedDB (`platform/archivos.ts`) y en la base solo queda el id; en el celular se suben con `POST /archivos`. `UiImagen` pinta tanto un id como una URL. |
| `notifier.ts` · `vibrar`, `sonar` | `navigator.vibrate`, oscilador de `AudioContext`; respeta las preferencias de sonido y vibración (`fijarPreferenciasAviso`) | `@capacitor/haptics` (`Haptics.vibrate`, `impact`) y sonido con `@capacitor/local-notifications` (canal con sonido propio) o `@capacitor-community/native-audio` | Las preferencias las sigue cargando `App.vue`. La oferta entrante del prestador (30 s) debe sonar aunque el teléfono esté bloqueado: notificación de alta prioridad (Android: canal `ofertas` con importancia `HIGH` y `fullScreenIntent`; iOS: notificación *time-sensitive*). |
| *(nuevo)* notificaciones push | — (hoy solo el centro de notificaciones y el bus) | `@capacitor/push-notifications` (FCM en Android, APNs en iOS) | Registrar el token con `PUT /yo/dispositivos/{deviceId}`. Al tocar la notificación se navega a `Notificacion.ir` (nombre de ruta). |
| `storage.ts` · `deviceId`, `guardarSesion` | `sessionStorage` (cada pestaña es un teléfono) | `@capacitor/preferences` para `deviceId`; **tokens en almacenamiento seguro** (`@capacitor-community/secure-storage` / Keychain y Keystore) | En el celular la sesión sobrevive al cierre de la app. `deviceId` se genera una sola vez por instalación (RN-40). |
| `compartir.ts` · `compartir` | Web Share con respaldo al portapapeles | `@capacitor/share` | Se usa para compartir los códigos del servicio y las publicaciones de La Plaza (V10). |
| *(nuevo)* enlaces de La Plaza | `/pl/:id` es una ruta de la misma SPA, sin sesión | Android App Links e iOS Universal Links para `https://domiapp.co/pl/*` (`assetlinks.json` y `apple-app-site-association`), con `@capacitor/app` (`appUrlOpen`) | Con la app instalada, el enlace abre el detalle (`/plaza/publicacion/:id`); sin ella, la página web pública con su botón para descargar. |
| *(nuevo)* alertas de La Plaza | `plaza:alerta` por el bus entre pestañas y la hoja `AlertaPlaza.vue`, con `vibrar` y `sonar` | `@capacitor/push-notifications` con un canal de Android de importancia alta ("Alertas de mi municipio") y `interruption-level: time-sensitive` en iOS; con la app abierta, la misma hoja | V10, CU-109. Respeta las preferencias de sonido y vibración (no es una emergencia del servicio). El reporte del domiciliario usa la cámara y la ubicación que ya tiene el turno, sin permisos nuevos. |
| *(nuevo)* privacidad del vendedor en La Plaza | El simulador redondea el punto del vendedor y cambia el texto del origen en la vista del comprador y en la oferta (`domain/rules/plaza/mercado.ts`) | El servidor real aplica la misma regla antes de responder; la app no recibe nunca la dirección del vendedor si no es el domiciliario asignado | V10, CU-102, RN-88. En el seguimiento el comprador ve moverse la moto hacia el punto de recogida, como en cualquier mandado; si se quiere ocultar también eso, hay que decidirlo antes de pasar a producción. |
| `portapapeles.ts` · `copiar` | `navigator.clipboard` con respaldo `execCommand` | `@capacitor/clipboard` | |
| `mapas.ts` · `abrirEnMapas` | Google Maps en web; `geo:` en Android | `@capacitor/app-launcher` (`geo:` / `comgooglemaps://` / `maps://` en iOS) | Solo se envían coordenadas. |
| `conexion.ts` · `useConexion`, `escucharConexion` | `navigator.onLine` + eventos `online`/`offline` | `@capacitor/network` (`Network.getStatus`, `networkStatusChange`) | Lo usa el aviso "Sin conexión" de `App.vue`. |
| *(nuevo)* `ubicacion.ts` | hoy simulada en el servidor (`posicionPrestador`, `recorrido`, "Usar mi ubicación" = centro del municipio) | `@capacitor/geolocation` en primer plano; **`@capacitor-community/background-geolocation`** (o `@transistorsoft/capacitor-background-geolocation`) para el prestador en turno | Envía `ubicacion` por el WebSocket. Ver permisos abajo. |
| *(nuevo)* `llamar.ts` | `LlamadaView` simulada sin números (`api.servicios.llamar`) | Llamada enmascarada por proveedor (Twilio Proxy, Vonage, Infobip): el servidor devuelve un número puente temporal y la app abre `tel:` con `@capacitor/app-launcher`, o VoIP in-app (Twilio Voice SDK + CallKit / ConnectionService) | Nunca se muestran los celulares (RN-22). El puente vence al terminar el servicio (RN-21). |
| *(nuevo)* emergencia | `BotonEmergencia` llama a la API y ofrece el 123 | `tel:123` con `@capacitor/app-launcher`; ubicación de alta precisión al momento | CU-64, RN-37. |
| *(nuevo)* ciclo de vida | — | `@capacitor/app` (`appStateChange`, botón atrás de Android, enlaces profundos), `@capacitor/splash-screen`, `@capacitor/status-bar` | Al volver a primer plano: reconectar el WebSocket y refrescar. El botón atrás de Android debe cerrar primero las hojas inferiores. |

## Permisos y declaraciones para las tiendas

| Capacidad | Quién | Android (`AndroidManifest.xml`) | iOS (`Info.plist`) | Texto para el usuario (es-CO) |
| --- | --- | --- | --- | --- |
| Ubicación en primer plano | cliente y prestador | `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` | `NSLocationWhenInUseUsageDescription` | "Usamos tu ubicación para recogerte, mostrarte los domiciliarios cerca y calcular la tarifa." |
| **Ubicación en segundo plano** | solo prestador en turno o activo | `ACCESS_BACKGROUND_LOCATION` + servicio en primer plano `FOREGROUND_SERVICE_LOCATION` con notificación fija "Estás en turno" | `NSLocationAlwaysAndWhenInUseUsageDescription` + `UIBackgroundModes: location` | "Mientras estás en turno compartimos tu ubicación para asignarte servicios cercanos y que el cliente vea por dónde vas." |
| Cámara | ambos (documentos, selfie, facturas, recibos, foto de entrega, quejas) | `CAMERA` | `NSCameraUsageDescription` | "Para tomar la foto de tus documentos, facturas y entregas." |
| Fotos / galería | ambos | Photo Picker (Android 13+) sin permiso; `READ_MEDIA_IMAGES` solo si hace falta | `NSPhotoLibraryUsageDescription` | "Para adjuntar un comprobante o las fotos de lo que publicas en La Plaza." |
| Notificaciones | ambos | `POST_NOTIFICATIONS` (Android 13+); `USE_FULL_SCREEN_INTENT` para la oferta del prestador | permiso de notificaciones en tiempo de ejecución; *Time Sensitive Notifications* (capability) | "Te avisamos cuando tu domiciliario llegue, de nuevos servicios y de tus pedidos." |
| Vibración | ambos | `VIBRATE` | — | — |
| Llamadas (si es VoIP) | ambos | `RECORD_AUDIO`, `MANAGE_OWN_CALLS` | `NSMicrophoneUsageDescription`, `UIBackgroundModes: voip` | "Para hablar con tu domiciliario sin compartir tu número." |
| Internet | ambos | `INTERNET`, `ACCESS_NETWORK_STATE` | — | — |

Revisión de las tiendas:

- **Google Play** exige el formulario de *ubicación en segundo plano* con un video que muestre el aviso previo dentro de la app y la función (el prestador en turno). Pedir primero el permiso en primer plano y, solo al iniciar turno, el de segundo plano, con una pantalla propia que explique por qué. Declarar el tipo de servicio en primer plano `location` (Android 14+).
- **App Store**: la ubicación "Siempre" debe estar justificada por la función principal del prestador; el cliente solo pide "Mientras se usa". Llenar las *Privacy Nutrition Labels* (ubicación precisa, fotos, contacto, identificadores) y en Play el formulario de *Seguridad de los datos*.
- Ambas: política de privacidad pública (la app ya muestra la autorización de tratamiento de datos en el registro, `PoliticaDatos.vue`; el texto legal completo debe cumplir la Ley 1581 de 2012) y **opción para borrar la cuenta desde la app** (requisito de las dos tiendas): agregar `DELETE /yo` y una entrada en Perfil.
- Fotos de niños (CU-34) y documentos: no se guardan en la galería del teléfono; solo se suben al servidor.

## Iniciar sesión con Apple (RN-40)

RN-40 permite entrar con celular, **Google o Apple**. Apple (App Store Review Guideline 4.8) exige que, si la app ofrece un inicio de sesión de terceros como Google, también ofrezca **Iniciar sesión con Apple** (u otro equivalente que cumpla sus condiciones de privacidad). Por eso el botón de Apple ya está en `BotonesSociales.vue` y en el contrato (`ProveedorSocial = 'google' | 'apple'`).

Para producción:

1. iOS: capability *Sign in with Apple* y plugin `@capacitor-community/apple-sign-in`; Android y web: *Sign in with Apple JS* (Service ID + dominio verificado).
2. La app manda el `identityToken` a `POST /auth/sesiones/social`; el servidor lo valida con las llaves públicas de Apple (`aud`, `iss`, `exp`, `nonce`).
3. Apple puede entregar un correo de relevo (`…@privaterelay.appleid.com`, como la cuenta de prueba del simulador) y el nombre solo la primera vez: guardarlo en ese momento. El celular igual se pide y se verifica con OTP (CU-03), porque es el dato de contacto del servicio.
4. Botón según las guías de Apple (negro o blanco, mismo tamaño que el de Google, texto "Continuar con Apple").
5. Al borrar la cuenta hay que revocar el token con el endpoint `auth/revoke` de Apple.
6. Sesión única del prestador (también RN-40): el servidor guarda el `deviceId` vigente y, si entra desde otro celular, cierra el anterior con `sesion:cerrada`.

## Lista de pasos

1. `npm i @capacitor/core @capacitor/cli && npx cap init DomiApp co.domiapp.app --web-dir dist`; `npx cap add android ios`.
2. Implementación HTTP de `src/api` y selección por `VITE_API_MODE`; quitar `src/mock` del build de producción (`/sim` y `/design` ya solo existen en desarrollo).
3. Cambiar el interior de cada archivo de `src/platform` según la tabla (detectar con `Capacitor.isNativePlatform()` para seguir sirviendo la PWA).
4. Permisos y textos de arriba; íconos y *splash* nativos a partir de `public/icono-512.png` y `public/icono-maskable-512.png` (`@capacitor/assets`).
5. Push (FCM/APNs) y canal de alta prioridad para las ofertas.
6. Ubicación en segundo plano del prestador con aviso previo propio.
7. Llamadas enmascaradas con el proveedor elegido.
8. Pruebas: las de Playwright (`tests/e2e`) siguen sirviendo contra la build web; en dispositivo, Appium o Maestro con los mismos flujos.
