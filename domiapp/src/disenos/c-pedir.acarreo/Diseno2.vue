<script setup lang="ts">
// "Acarreo", Diseño 2. Cambia respecto al original:
// - la dirección de carga se acepta aunque no esté en el mapa (con referencia) y se puede guardar; la descarga es opcional;
// - "¿Qué es?" con texto, foto, video o audio (al menos uno), sin "Cuánto";
// - "Elige tu vehículo" en vez del tamaño ("No sé" viene marcado) y notas en texto o audio;
// - consejos en vez de la forma de pago. El resumen llega al chat y el conductor decide si lo toma.
// La lógica está en usePedirAcarreo.ts.
import { Check, ChevronLeft, CircleHelp, Clock, Info, Lightbulb, MapPinPlus, Route as IconoRuta, Users } from 'lucide-vue-next'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import UiMap from '@/design/UiMap.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiStepper from '@/design/UiStepper.vue'
import { INFO_VEHICULO_CARGA, RAPIDAS_ACARREO, VEHICULOS_CARGA } from '@/domain/rules/acarreo'
import Reproductor from '@/modules/compartido/Reproductor.vue'
import VerReferencia from '@/modules/compartido/VerReferencia.vue'
import Direccion2 from '../comun/Direccion2.vue'
import HojaEnCurso from '../comun/HojaEnCurso.vue'
import Referencia2 from '../comun/Referencia2.vue'
import Vehiculo2 from './Vehiculo2.vue'
import { AVISO_DIRECCION, AVISO_SIN_DESCARGA, ETIQUETAS, usePedirAcarreo } from './usePedirAcarreo'

const p = usePedirAcarreo()
const TITULOS = { lugares: '¿De dónde a dónde?', carga: '¿Qué hay que llevar?', revisa: 'Revisa y confirma' }
const CONSEJOS = [
  'El precio lo acuerdan por el chat antes de que salga. Nada cambia sin que tú aceptes.',
  'Cuéntale si hay escaleras, pisos sin ascensor o calles estrechas.',
  'Quién carga y quién descarga lo acuerdan entre ustedes.',
  'Ten la carga lista y a la mano cuando llegue.',
  'Le pagas directo al conductor, en efectivo o por transferencia. DomiApp no recibe ese dinero.',
]
const AVISO = 'flex gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-800'
const OPCION =
  'tarjeta relative flex min-h-18 cursor-pointer items-center gap-3 p-3 pr-8 ring-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-marca-400'
const MARCA = 'absolute top-2 right-2 flex size-5 items-center justify-center rounded-full bg-marca-500 text-white'
</script>

<template>
  <header class="pt-seguro sticky top-0 z-20 border-b border-stone-100 bg-white/95 backdrop-blur">
    <div class="flex h-14 items-center gap-1 px-2">
      <button class="flex size-11 items-center justify-center rounded-full active:bg-stone-100" aria-label="Volver" @click="p.atras"><ChevronLeft class="size-6" /></button>
      <h1 class="flex-1 truncate text-lg font-bold">Acarreo</h1>
    </div>
    <div class="px-4 pb-3"><UiStepper :total="p.pasos.length" :actual="p.paso" /></div>
  </header>

  <main class="flex flex-col gap-4 px-4 pt-4 pb-32">
    <h2 class="text-xl font-extrabold">{{ TITULOS[p.pasoActual] }}</h2>

    <!-- ===== Lugares ===== -->
    <template v-if="p.pasoActual === 'lugares'">
      <template v-if="p.municipio">
        <Direccion2 v-model="p.origen" v-model:texto="p.textoOrigen" :etiqueta="ETIQUETAS.origen" marca="origen" :municipio="p.municipio" :guardadas="p.sesion.cliente?.direcciones ?? []" :error="p.errores.origen" :aviso="AVISO_DIRECCION" :data-error-lugar="p.errores.origen ? '' : undefined" />

        <template v-if="p.conDestino">
          <Direccion2 v-model="p.destino" v-model:texto="p.textoDestino" :etiqueta="`${ETIQUETAS.destino} (opcional)`" marca="destino" :municipio="p.municipio" :guardadas="p.sesion.cliente?.direcciones ?? []" :error="p.errores.destino" :aviso="AVISO_DIRECCION" :data-error-lugar="p.errores.destino ? '' : undefined" />
          <button type="button" class="-mt-2 min-h-11 self-start px-1 text-sm font-medium text-stone-600 underline" @click="p.quitarDestino">Seguir sin descarga</button>
        </template>
        <div v-else class="flex flex-col gap-2">
          <p class="text-sm font-medium text-stone-700">{{ ETIQUETAS.destino }} (opcional)</p>
          <button type="button" class="flex min-h-13 items-center gap-3 rounded-2xl border-2 border-dashed border-marca-200 px-4 text-left font-semibold text-marca-700 active:bg-marca-50" @click="p.conDestino = true">
            <MapPinPlus class="size-5" aria-hidden="true" /> Agregar dónde se descarga
          </button>
        </div>

        <p v-if="!p.destino" :class="AVISO"><Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ AVISO_SIN_DESCARGA }}</p>
      </template>
      <template v-else>
        <UiSkeleton alto="5rem" />
        <UiSkeleton alto="5rem" />
      </template>
    </template>

    <!-- ===== Carga ===== -->
    <template v-else-if="p.pasoActual === 'carga'">
      <section class="flex flex-col gap-2" aria-labelledby="titulo-que-es" :data-error-carga="p.errores.carga ? '' : undefined">
        <h3 id="titulo-que-es" class="font-bold">¿Qué es?</h3>
        <p class="-mt-1 text-sm text-stone-600">Escríbelo, o manda una foto, un video o un audio. Con una basta.</p>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Respuestas rápidas">
          <button
            v-for="r in RAPIDAS_ACARREO"
            :key="r"
            type="button"
            class="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium ring-1"
            :class="p.tieneRapida(r) ? 'bg-marca-500 text-white ring-marca-500' : 'bg-white text-stone-700 ring-stone-200 active:bg-stone-100'"
            :aria-pressed="p.tieneRapida(r)"
            @click="p.tocarRapida(r)"
          >
            <Check v-if="p.tieneRapida(r)" class="size-4" aria-hidden="true" />{{ r }}
          </button>
        </div>
        <Referencia2 v-model="p.sobreCarga" titulo="La carga" etiqueta-texto="Escríbelo" ejemplo="Ej. Nevera, dos colchones y unas cajas" />
        <p v-if="p.errores.carga" class="text-sm text-peligro" role="alert">{{ p.errores.carga }}</p>
      </section>

      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 font-bold">Elige tu vehículo</legend>
        <label :class="[OPCION, p.vehiculo === 'no_se' ? 'ring-marca-500' : 'ring-transparent']">
          <input v-model="p.vehiculo" type="radio" name="vehiculo" value="no_se" class="sr-only" />
          <span v-if="p.vehiculo === 'no_se'" :class="MARCA"><Check class="size-3.5" aria-hidden="true" /></span>
          <span class="flex h-12 w-18 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-marca-600"><CircleHelp class="size-7" aria-hidden="true" /></span>
          <span class="min-w-0 flex-1">
            <span class="block font-bold">No sé, que me aconsejen</span>
            <span class="block text-sm text-stone-500">El conductor te dice en el chat cuál sirve</span>
          </span>
        </label>
        <label v-for="v in VEHICULOS_CARGA" :key="v" :class="[OPCION, p.vehiculo === v ? 'ring-marca-500' : 'ring-transparent']">
          <input v-model="p.vehiculo" type="radio" name="vehiculo" :value="v" class="sr-only" />
          <span v-if="p.vehiculo === v" :class="MARCA"><Check class="size-3.5" aria-hidden="true" /></span>
          <span class="flex h-12 w-18 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-marca-600"><Vehiculo2 :tipo="v" class="h-9 w-14" /></span>
          <span class="min-w-0 flex-1">
            <span class="block font-bold">{{ INFO_VEHICULO_CARGA[v].nombre }}</span>
            <span class="block text-sm font-medium text-stone-700">{{ INFO_VEHICULO_CARGA[v].capacidad }}</span>
            <span class="block text-sm text-stone-500">{{ INFO_VEHICULO_CARGA[v].ejemplo }}</span>
          </span>
        </label>
      </fieldset>

      <section class="flex flex-col gap-2" aria-labelledby="titulo-notas">
        <h3 id="titulo-notas" class="font-bold">Notas adicionales (opcional)</h3>
        <Referencia2 v-model="p.notas" titulo="Notas" etiqueta-texto="Escríbelas" ejemplo="Ej. Es un segundo piso sin ascensor" :con-foto="false" :con-video="false" />
      </section>
    </template>

    <!-- ===== Revisa ===== -->
    <template v-else>
      <div class="tarjeta overflow-hidden">
        <div v-if="p.marcadores.length" class="h-48"><UiMap :centro="p.marcadores[0]!.punto" :marcadores="p.marcadores" :ruta="p.ruta" encuadrar /></div>
        <dl class="flex flex-col gap-4 p-4 text-sm">
          <div class="flex gap-2">
            <dt class="font-bold text-green-700">A</dt>
            <dd class="flex min-w-0 flex-1 flex-col gap-2 break-words">
              <span>{{ p.origen?.texto }}<template v-if="p.origen?.sinPunto"> (no está en el mapa)</template></span>
              <VerReferencia :referencia="p.origen?.referencia" titulo="Dónde se carga" />
            </dd>
          </div>
          <div class="flex gap-2">
            <dt class="font-bold text-red-700">B</dt>
            <dd class="flex min-w-0 flex-1 flex-col gap-2 break-words">
              <template v-if="p.destino">
                <span>{{ p.destino.texto }}<template v-if="p.destino.sinPunto"> (no está en el mapa)</template></span>
                <VerReferencia :referencia="p.destino.referencia" titulo="Dónde se descarga" />
              </template>
              <span v-else class="text-stone-500">Dónde se descarga: lo acuerdan por el chat</span>
            </dd>
          </div>
          <div class="flex gap-2">
            <dt aria-label="Qué se lleva">🚚</dt>
            <dd class="flex min-w-0 flex-1 flex-col gap-2 break-words">
              <b v-if="p.queEs">{{ p.queEs }}</b>
              <VerReferencia :referencia="p.sobreCarga && { ...p.sobreCarga, texto: undefined }" titulo="La carga" />
              <span>Vehículo: <b>{{ p.nombreVehiculo }}</b></span>
              <span v-if="p.notasTexto" class="whitespace-pre-line text-stone-600">{{ p.notasTexto }}</span>
              <Reproductor v-if="p.notas?.audio" tipo="audio" :archivo="p.notas.audio" etiqueta="Audio: notas" />
            </dd>
          </div>
        </dl>
      </div>

      <UiSkeleton v-if="p.cotizando" alto="6rem" />
      <div v-else-if="p.errorCotizar" class="tarjeta flex flex-col gap-3 p-4">
        <p class="text-sm text-peligro" role="alert">{{ p.errorCotizar }}</p>
        <UiButton variante="secundario" tamano="md" @click="p.cotizar">Reintentar</UiButton>
      </div>
      <div v-else-if="p.cotizacion" class="tarjeta flex flex-col gap-3 p-4">
        <div class="flex items-end justify-between gap-3">
          <div>
            <p class="text-sm text-stone-500">Precio</p>
            <p class="text-3xl font-extrabold">Por acordar</p>
            <p class="text-sm text-stone-600">Desde {{ p.desde }}, según la carga y el recorrido</p>
          </div>
          <UiBadge v-if="p.cotizacion.fueraDelPueblo" tono="alerta">Fuera del pueblo</UiBadge>
        </div>
        <div class="grid gap-2 text-center text-sm" :class="p.ruta.length ? 'grid-cols-3' : 'grid-cols-1'">
          <template v-if="p.ruta.length">
            <div class="rounded-xl bg-stone-100 p-2"><IconoRuta class="mx-auto size-4 text-stone-500" aria-hidden="true" /><p class="font-bold">{{ p.distancia }}</p></div>
            <div class="rounded-xl bg-stone-100 p-2"><Clock class="mx-auto size-4 text-stone-500" aria-hidden="true" /><p class="font-bold">{{ p.cotizacion.duracionMin }} min</p></div>
          </template>
          <div class="rounded-xl bg-stone-100 p-2"><Users class="mx-auto size-4 text-stone-500" aria-hidden="true" /><p class="font-bold">{{ p.cotizacion.prestadoresDisponibles }} activos</p></div>
        </div>
        <p v-if="p.avisoVehiculo" class="rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="status">{{ p.avisoVehiculo }}</p>
        <p v-if="p.avisoNadie" class="text-sm text-alerta">{{ p.avisoNadie }}</p>
      </div>

      <section class="tarjeta flex flex-col gap-2 p-4" aria-labelledby="titulo-consejos">
        <h3 id="titulo-consejos" class="flex items-center gap-2 font-bold"><Lightbulb class="size-5 text-marca-500" aria-hidden="true" /> Consejos</h3>
        <ul class="flex flex-col gap-2 text-sm text-stone-700">
          <li v-for="c in CONSEJOS" :key="c" class="flex gap-2"><Check class="mt-0.5 size-4 shrink-0 text-marca-500" aria-hidden="true" />{{ c }}</li>
        </ul>
      </section>
      <p :class="AVISO"><Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> Este resumen le llega al conductor por el chat. Ahí te pregunta lo que necesite y decide si lo toma.</p>
    </template>
  </main>

  <div class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 border-t border-stone-100 bg-white px-4 pt-3">
    <UiButton v-if="p.pasoActual !== 'revisa'" bloque :cargando="p.revisando" :deshabilitado="!p.municipio" @click="p.siguiente">Continuar</UiButton>
    <UiButton v-else bloque :cargando="p.enviando" :deshabilitado="!p.cotizacion || !p.solicitud" @click="p.confirmar">Buscar conductor</UiButton>
  </div>

  <HojaEnCurso v-model="p.hojaEnCurso" />
</template>
