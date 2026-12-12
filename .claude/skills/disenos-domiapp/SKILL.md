---
name: disenos-domiapp
description: Proceso para personalizar las pantallas de DomiApp con varios diseños comparables (Diseño 1, 2, 3…) que se cambian con el botón violeta. Úsala siempre que se pida modificar, rediseñar, mover, quitar o agregar algo en una pantalla de DomiApp, crear o clonar un diseño, corregir "el Diseño 2", comparar diseños o elegir el definitivo, aunque solo digan "modifiquemos esta vista", "no me gustó dónde quedó" o "cambia esto", y también si preguntan cómo se está haciendo el diseño de la app.
---

# Diseños de DomiApp

DomiApp es una demo: sirve para definir las funciones y comparar cómo se ve cada pantalla **antes** de pasar a
desarrollo. Por eso no se reemplaza una pantalla al cambiarla. Se clona, se cambia la copia y las dos quedan
disponibles para compararlas.

El proyecto está en la carpeta `domiapp/` del repositorio. Las rutas de este documento parten de ahí.

## La regla principal

**El Diseño 1 es la pantalla original y no se toca.** Cada propuesta nueva es un clon: Diseño 2, Diseño 3…

| Lo que piden | Qué se hace |
| --- | --- |
| "Modifiquemos esta pantalla", sin decir número, y solo existe la original | Clonar la original como Diseño 2 |
| Cambios al Diseño 1 | Clonarlo con el siguiente número libre |
| "Modificaciones Diseño 2", "no me gustó dónde pusiste…" | Corregir **ese mismo** diseño, sin crear otro |
| "Hazme otro a tu gusto" | Número nuevo, con una propuesta visual de verdad distinta |
| "Modifiquemos esta pantalla" y ya hay varios diseños | Preguntar cuál, si la conversación no lo deja claro |

No borres diseños sin que lo pidan: compararlos es el propósito.

## Cómo funciona

- El **botón violeta** de la derecha, debajo del botón del simulador, dice qué diseño se ve y permite cambiarlo.
- Los clones van en `src/disenos/<clave>/Diseno<N>.vue`, con N desde 2. **Se registran solos**: no hay que tocar el
  router ni el botón.
- La clave es el `name` de la ruta en `src/router/index.ts`. Si la ruta tiene `:tipo`, se le agrega el tipo, porque cada
  servicio se diseña aparte: `/c/inicio` es `c-inicio` y `/c/pedir/llevarme` es `c-pedir.llevarme`.
- El diseño elegido queda guardado en el navegador (`domiapp:disenos`).
- Debajo está el **botón de color** (blanco, con un círculo): prueba otro color de marca en toda la app. Se guarda en
  `domiapp:color`. Es para comparar; el color definitivo aún no se ha elegido.
- Los botones y los clones solo existen en desarrollo. La versión compilada muestra siempre el Diseño 1.

El código está en `src/disenos/registro.ts` y `src/disenos/BotonDisenos.vue`; el del color, en `color.ts` y `BotonColor.vue`. El ejemplo más completo es
`src/disenos/c-pedir.llevarme/`; el más reciente, `src/disenos/c-pedir.acarreo/`.

Las piezas que sirven para varios servicios están en `src/disenos/comun/`: elegir dirección con advertencia, referencia y
atajos (`Direccion2`, `Direccion3`) y fotos y audios (`Referencia2`, `Referencia3`). Empieza por ahí.

**Estilos de los Diseños 3.** El azul noche y turquesa (`comun/noche.css`, en "Llevarme" y "Recoger un paquete") **no gustó:
no lo uses en diseños nuevos**. "Mandado de compras" estrena otro, la libreta de mercado (`c-pedir.compras/libreta.css`):
papel, renglones, tinta azul para lo que escribe el cliente y botones verdes. Antes de llevarlo a otros servicios, confirma
que gustó.

## Paso a paso

### 1. Entender el pedido
Lee la pantalla completa, sus componentes y las reglas que usa en `src/domain/`. Luego devuelve en pocas líneas lo que
entendiste, con las mejoras que propongas aparte, para que se puedan aceptar o rechazar.

Pregunta solo lo que cambie el resultado, por ejemplo qué pasa si no hay disponibilidad o si un dato es obligatorio. Si el
cambio es grande (pasos nuevos, datos nuevos, varias pantallas), presenta un plan y espera la aprobación. Si es mover o
cambiar algo puntual, hazlo.

### 2. Guardar lo que hay
Revisa `git status`. Si el diseño que vas a corregir tiene cambios sin commit o no está en git, copia su carpeta fuera del
proyecto antes de empezar: no habría otra forma de volver atrás. No hagas commits si no los piden.

### 3. Clonar
1. Busca la ruta en `src/router/index.ts`: da la clave y el archivo original.
2. Mira los números que ya existen en `src/disenos/<clave>/` y usa el siguiente.
3. Copia la vista a `src/disenos/<clave>/Diseno<N>.vue`.
4. Cambia los imports relativos (`./Algo.vue`) por absolutos (`@/modules/cliente/Algo.vue`). Desde la carpeta nueva los
   relativos ya no funcionan.
5. Pon al comienzo un comentario corto que diga qué pantalla es, qué número y en qué se diferencia.

Si la vista es de una ruta con `:tipo`, el clon atiende un solo tipo: quita lo que era de los demás.

### 4. Cambiar la copia
- **Reutiliza** los componentes `Ui*` de `src/design/` y los colores de `src/design/estilos.css`. Todos se ven en `/design`.
- **Nunca escribas el naranja a mano** (`#c94a0e`, `orange-500`): usa `marca-50` a `marca-900`, o
  `var(--color-marca-…)`. Si no, el botón de color no lo cambia. Verde, amarillo y rojo quedan para "listo", aviso y cancelar.
- **Un diseño con paleta propia** redefine esas variables en una clase de su raíz (`.libreta`, `.tema-noche`). Agrégala al
  `querySelector` de `src/disenos/BotonColor.vue`, que avisa que esa pantalla no cambia.
- **Componentes propios de un diseño:** en su carpeta y con el número del diseño. Sin número, si los comparten varios. Si
  sirven para otro servicio, en `src/disenos/comun/`; lo que deba variar entra como opción que, sin usarla, no cambia nada.
- **Lógica común:** si dos diseños hacen lo mismo y solo cambia la apariencia, ponla en un `use….ts` de la carpeta. Cuando
  uno deba comportarse distinto, agrega una opción que, sin usarla, deje a los otros igual
  (`usePedirLlevarme({ corto: true })` es el Diseño 2; sin opciones, el 3).

### 5. Si el cambio sale de esa pantalla
Un dato nuevo suele verse también en el chat, en el servicio o en lo que recibe el domiciliario. Esas pantallas las usan
todos los diseños, así que ahí solo se **agrega**, y lo pedido desde el Diseño 1 se debe ver como siempre:

- Campos nuevos opcionales en `src/domain/types.ts` y `src/api/contratos.ts`.
- Reglas en `src/domain/rules/`, con prueba unitaria.
- El servidor simulado está en `src/mock/`. Si cambia lo que se guarda, sube `DB_VERSION` en `src/mock/db.ts` y agrega la
  migración, para no borrar los datos de prueba de quien ya usa la demo.

Si encuentras un error en una pantalla original, avísalo y espera respuesta. No lo corrijas de paso.

### 6. Comprobar
Desde `domiapp/`:

```bash
npm run typecheck && npm run lint && npm test && npm run build
npm run e2e
```

- Prueba el recorrido completo en el navegador a **360 px** de ancho y mira las capturas: sin scroll horizontal, textos
  completos y botones de al menos 44 px. Con dos teléfonos, si el cambio le llega al domiciliario.
- Confirma que la original no cambió: `git diff --stat -- <archivo original>` debe salir vacío.
- Abre los otros diseños de la pantalla si tocaste la lógica que comparten.
- Si agregas un diseño a un servicio que ya tiene varios, actualiza su lista en `tests/unit/disenos.test.ts`.

### 7. Documentar y entregar
Agrega una línea en `CHANGELOG.md`, en "diseños para comparar". Si cambió la API, actualiza `docs/contratos-api.md`.

En la respuesta di, en palabras sencillas: en qué diseño quedó, qué cambió y dónde verlo, qué probaste y qué decisión
falta. Sin nombres de archivos ni términos técnicos, salvo que los pidan.

## Criterios ya decididos

Salieron del trabajo en "Llevarme", "Recoger un paquete", "Mandado de compras" y "Acarreo". Sirven como punto de partida para las demás pantallas:

- **Pedir lo mínimo.** Lo que no sea indispensable es opcional y deja continuar. El destino es opcional solo
  si viaja una persona: muchas veces ya sabe para dónde va. Un paquete sí lo necesita.
- **La opción por defecto no limita.** En la elección de moto, "Cualquiera" viene siempre marcada.
- **El mapa va arriba** y las elecciones secundarias abajo, después del resumen y el precio.
- **Siempre hay un resumen** antes de confirmar, y cambia al momento con lo que se elige.
- **Si algo no está disponible, se ofrece otra cosa y se avisa.** No se bloquea el pedido.
- **Varias formas de explicar un lugar:** texto, foto y audio. Si la dirección no sale en el mapa, se advierte y se pide al
  menos una.
- **No se pregunta el medio de pago.** Se le paga directo al domiciliario; si hay dos personas, se pregunta quién paga.
- **El resumen llega al chat de la app**, no a WhatsApp: nadie comparte su número.
- **Los consejos van donde sirven:** los de preparar, antes de empezar; los de cobrar y reclamar, antes de confirmar. Cortos,
  y que digan lo que la app hace de verdad.
- **Lo que pueda causar un desacuerdo se deja dicho al pedir** (qué hacer si no hay un producto, si la compra es grande), y el
  domiciliario lo ve antes de aceptar o en el momento de decidir.
- **Nada sube el precio sin avisar.** Si algo suma, se dice cuánto y por qué apenas pasa.
- **Cada foto y audio va junto a lo que explica**, no suelto en el chat.
- **Respuestas rápidas** para lo que se pueda tocar en vez de escribir.
- **Pedir lo mínimo también en plata:** si el valor o el lugar se pueden acordar en persona, son opcionales. Sin lugar, va la
  tarifa base y el domiciliario elige.
- **Antes de confiar, conocer:** cuando el cliente elige a alguien, que pueda ver su foto, estrellas y comentarios.
- **Quien presta el servicio decide después de hablar:** si el precio se acuerda en el chat, puede retirarse sin castigo
  mientras lo acuerdan, y se busca a otro.
- **Textos cortos y cotidianos**, como se habla en Barbosa.

Cuando una corrección nueva deje un criterio que sirva para otras pantallas, agrégalo a esta lista.

## Elegir el definitivo

Todavía no se ha elegido ninguno, así que no hay un proceso acordado. Cuando pidan dejar uno como definitivo, confirma
antes qué hacer con la pantalla original y con los otros diseños. Ten en cuenta que los clones no salen en la versión
compilada: el elegido tendría que pasar a ser la vista de la ruta.

## Problemas conocidos

- **Una clase de Tailwind no se aplica** aunque esté bien escrita: el servidor de desarrollo tiene el CSS viejo. Se arregla
  con `touch src/design/estilos.css`.
- **El diseño nuevo no sale en el botón:** revisa que la carpeta sea exactamente la clave y el archivo `Diseno<N>.vue`, sin
  tilde ni ñ, y recarga la página.
- **Un botón del mapa nunca se activa:** si comparas un punto guardado en `ref` con el original, nunca son iguales, porque
  Vue lo envuelve. Usa `shallowRef`.
- **Los botones flotantes tapan algo a la derecha:** solo pasa en desarrollo.
- **El puerto 5173 está ocupado:** suele ser el servidor de quien está usando la demo. Úsalo, no lo cierres.
