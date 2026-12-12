<script setup lang="ts">
// "Llevarme", Diseño 2: la pantalla de hoy con destino opcional, referencias, direcciones guardadas,
// viaje para otra persona y tipo de moto. Sin opción de niño ni forma de pago. La lógica está en usePedirLlevarme.ts (la comparte con el Diseño 3).
import { Check, ChevronLeft, Clock, Info, MapPinPlus, Motorbike, Route as IconoRuta, Shuffle, User, Users } from 'lucide-vue-next'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import UiMap from '@/design/UiMap.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiStepper from '@/design/UiStepper.vue'
import { CONFIG } from '@/domain/config'
import { dinero } from '@/domain/formato'
import { NOMBRE_MOTO } from '@/domain/rules/llevarme'
import VerReferencia from '@/modules/compartido/VerReferencia.vue'
import Direccion2 from '../comun/Direccion2.vue'
import HojaEnCurso from '../comun/HojaEnCurso.vue'
import Referencia2 from '../comun/Referencia2.vue'
import SinVerificar from '../comun/SinVerificar.vue'
import { AVISO_SIN_DESTINO, usePedirLlevarme } from './usePedirLlevarme'

const p = usePedirLlevarme({ corto: true })
const TITULOS = { lugares: '¿De dónde a dónde?', viajero: '¿Quién viaja?', responsable: '', revisa: 'Revisa y confirma' }
const QUIENES = [
  { id: 'yo' as const, titulo: 'Yo', texto: 'El viaje es para mí', icono: User },
  { id: 'otra' as const, titulo: 'Otra persona', texto: 'Pido el viaje para alguien más', icono: Users },
]
/** "Cualquiera" va marcada siempre, para no limitar a quién se le ofrece el viaje. */
const MOTOS = [
  { id: null, titulo: 'Cualquiera', texto: 'La que llegue más rápido', icono: Shuffle, tamano: 'size-8' },
  { id: 'grande' as const, titulo: NOMBRE_MOTO.grande, texto: 'Más alta y con espacio', icono: Motorbike, tamano: 'size-11' },
  { id: 'bajita' as const, titulo: NOMBRE_MOTO.bajita, texto: 'Fácil para subirse', icono: Motorbike, tamano: 'size-8' },
]
const AVISO = 'flex gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-800'
</script>

<template>
  <header class="pt-seguro sticky top-0 z-20 border-b border-stone-100 bg-white/95 backdrop-blur">
    <div class="flex h-14 items-center gap-1 px-2">
      <button class="flex size-11 items-center justify-center rounded-full active:bg-stone-100" aria-label="Volver" @click="p.atras"><ChevronLeft class="size-6" /></button>
      <h1 class="flex-1 truncate text-lg font-bold">Llevarme</h1>
    </div>
    <div v-if="!p.faltaVerificar" class="px-4 pb-3"><UiStepper :total="p.pasos.length" :actual="p.paso" /></div>
  </header>

  <SinVerificar v-if="p.faltaVerificar" />

  <main v-else class="flex flex-col gap-4 px-4 pt-4 pb-32">
    <h2 class="text-xl font-extrabold">{{ TITULOS[p.pasoActual] }}</h2>

    <!-- ===== Lugares ===== -->
    <template v-if="p.pasoActual === 'lugares'">
      <template v-if="p.municipio">
        <Direccion2 v-model="p.origen" v-model:texto="p.textoOrigen" :etiqueta="p.etiquetas.origen" marca="origen" :municipio="p.municipio" :guardadas="p.sesion.cliente?.direcciones ?? []" :error="p.errores.origen" />

        <template v-if="p.conDestino">
          <Direccion2 v-model="p.destino" v-model:texto="p.textoDestino" :etiqueta="`${p.etiquetas.destino} (opcional)`" marca="destino" :municipio="p.municipio" :guardadas="p.sesion.cliente?.direcciones ?? []" :error="p.errores.destino" />
          <button type="button" class="-mt-2 min-h-11 self-start px-1 text-sm font-medium text-stone-600 underline" @click="p.quitarDestino">Seguir sin destino</button>
        </template>
        <div v-else class="flex flex-col gap-2">
          <p class="text-sm font-medium text-stone-700">{{ p.etiquetas.destino }} (opcional)</p>
          <button type="button" class="flex min-h-13 items-center gap-3 rounded-2xl px-4 text-left font-semibold text-marca-700 border-2 border-dashed border-marca-200 active:bg-marca-50" @click="p.conDestino = true">
            <MapPinPlus class="size-5" aria-hidden="true" /> Agregar destino
          </button>
        </div>

        <p v-if="!p.destino" :class="AVISO"><Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {{ AVISO_SIN_DESTINO }}</p>
      </template>
      <template v-else>
        <UiSkeleton alto="5rem" />
        <UiSkeleton alto="5rem" />
      </template>
    </template>

    <!-- ===== Quién viaja ===== -->
    <template v-else-if="p.pasoActual === 'viajero'">
      <fieldset class="flex flex-col gap-2">
        <legend class="sr-only">¿Quién viaja?</legend>
        <label
          v-for="q in QUIENES"
          :key="q.id"
          class="tarjeta flex min-h-16 cursor-pointer items-center gap-3 p-3 ring-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-marca-400"
          :class="p.quien === q.id ? 'ring-marca-500' : 'ring-transparent'"
        >
          <input v-model="p.quien" type="radio" name="quien" :value="q.id" class="size-5 accent-marca-500" />
          <component :is="q.icono" class="size-7 shrink-0 text-marca-500" aria-hidden="true" />
          <span class="min-w-0 flex-1"><span class="block font-bold">{{ q.titulo }}</span><span class="block text-sm text-stone-500">{{ q.texto }}</span></span>
        </label>
      </fieldset>

      <template v-if="p.quien === 'otra'">
        <p class="-mb-1 text-sm text-stone-600">Todo es opcional. Cuéntanos lo que ayude a reconocer a la persona.</p>
        <UiInput v-model="p.nombreOtra" etiqueta="Nombre (opcional)" placeholder="Ej. Doña Marta" :maxlength="60" autocomplete="off" />
        <UiInput v-model="p.notas" etiqueta="Nota (opcional)" placeholder="Ej. Es mi mamá, tiene una blusa roja" multilinea :maxlength="CONFIG.referencia.maximoTexto" />
        <div class="flex flex-col gap-2">
          <p class="text-sm font-medium text-stone-700">Foto o audio (opcional)</p>
          <Referencia2 v-model="p.sobreOtra" titulo="Sobre quien viaja" :con-texto="false" :con-video="false" />
        </div>
      </template>
      <UiInput v-else v-model="p.notas" etiqueta="Nota para el domiciliario (opcional)" placeholder="Ej. Llevo un maletín, espero en la portería" multilinea :maxlength="CONFIG.referencia.maximoTexto" />

      <p :class="AVISO">
        <Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span v-if="p.quien === 'otra'">Solo se usa un código: pásaselo a quien viaja para que lo diga al subirse.</span>
        <span v-else>Solo usas un código: dáselo al domiciliario al subirte.</span>
      </p>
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
              <VerReferencia :referencia="p.origen?.referencia" titulo="Punto de recogida" />
            </dd>
          </div>
          <div class="flex gap-2">
            <dt class="font-bold text-red-700">B</dt>
            <dd class="flex min-w-0 flex-1 flex-col gap-2 break-words">
              <span>{{ p.destino?.texto ?? 'Destino por definir' }}<template v-if="p.destino?.sinPunto"> (no está en el mapa)</template></span>
              <VerReferencia :referencia="p.destino?.referencia" titulo="Destino" />
            </dd>
          </div>
          <div class="flex gap-2">
            <dt aria-label="Quién viaja">🧍</dt>
            <dd class="flex min-w-0 flex-1 flex-col gap-2 break-words">
              <span>Viaja: <b>{{ p.quienTexto }}</b></span>
              <span v-if="p.notas.trim()" class="whitespace-pre-line text-stone-600">{{ p.notas }}</span>
              <VerReferencia v-if="p.quien === 'otra'" :referencia="p.sobreOtra" titulo="Sobre quien viaja" />
            </dd>
          </div>
          <div class="flex gap-2">
            <dt aria-label="Moto">🏍️</dt>
            <dd class="min-w-0 flex-1"><b>{{ p.moto ? NOMBRE_MOTO[p.moto] : 'Cualquier moto' }}</b></dd>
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
            <p class="text-sm text-stone-500">{{ p.cotizacion.tarifaBase ? 'Tarifa base' : 'Tarifa' }}</p>
            <p class="text-3xl font-extrabold">{{ p.cotizacion.tarifa === null ? 'Por acordar' : dinero(p.cotizacion.tarifa) }}</p>
          </div>
          <UiBadge v-if="p.cotizacion.fueraDelPueblo" tono="alerta">Fuera del pueblo</UiBadge>
        </div>
        <p v-if="p.avisoPrecio" class="rounded-xl p-3 text-sm" :class="p.cotizacion.tarifaBase ? 'bg-sky-50 text-sky-800' : 'bg-amber-50 text-amber-800'">{{ p.avisoPrecio }}</p>
        <div class="grid gap-2 text-center text-sm" :class="p.cotizacion.tarifaBase ? 'grid-cols-1' : 'grid-cols-3'">
          <template v-if="!p.cotizacion.tarifaBase">
            <div class="rounded-xl bg-stone-100 p-2"><IconoRuta class="mx-auto size-4 text-stone-500" aria-hidden="true" /><p class="font-bold">{{ p.distancia }}</p></div>
            <div class="rounded-xl bg-stone-100 p-2"><Clock class="mx-auto size-4 text-stone-500" aria-hidden="true" /><p class="font-bold">{{ p.cotizacion.duracionMin }} min</p></div>
          </template>
          <div class="rounded-xl bg-stone-100 p-2"><Users class="mx-auto size-4 text-stone-500" aria-hidden="true" /><p class="font-bold">{{ p.cotizacion.prestadoresDisponibles }} en turno</p></div>
        </div>
        <p v-if="p.avisoNadie" class="text-sm text-alerta">{{ p.avisoNadie }}</p>
      </div>

      <fieldset>
        <legend class="mb-2 text-sm font-medium text-stone-700">¿Qué moto prefieres?</legend>
        <div class="grid grid-cols-3 gap-2">
          <label
            v-for="m in MOTOS"
            :key="m.titulo"
            class="tarjeta relative flex min-h-34 cursor-pointer flex-col items-center gap-1 px-2 py-3 text-center ring-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-marca-400"
            :class="p.moto === m.id ? 'ring-marca-500' : 'ring-transparent'"
          >
            <input v-model="p.moto" type="radio" name="moto" :value="m.id" class="sr-only" />
            <span v-if="p.moto === m.id" class="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-marca-500 text-white"><Check class="size-3.5" aria-hidden="true" /></span>
            <span class="flex h-11 items-end"><component :is="m.icono" :class="m.tamano" class="text-marca-500" aria-hidden="true" /></span>
            <span class="text-sm font-bold">{{ m.titulo }}</span>
            <span class="text-xs text-stone-500">{{ m.texto }}</span>
          </label>
        </div>
        <p v-if="p.avisoMoto" class="mt-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-800" role="status">{{ p.avisoMoto }}</p>
      </fieldset>
      <p class="px-1 text-sm text-stone-600">Le pagas directo al domiciliario, en efectivo o por transferencia. DomiApp no recibe este dinero.</p>
      <p :class="AVISO"><Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> Cuando un domiciliario acepte, este resumen le llega por el chat.</p>
    </template>
  </main>

  <div v-if="!p.faltaVerificar" class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 border-t border-stone-100 bg-white px-4 pt-3">
    <UiButton v-if="p.pasoActual !== 'revisa'" bloque :deshabilitado="!p.puedeContinuar" @click="p.siguiente">Continuar</UiButton>
    <UiButton v-else bloque :cargando="p.enviando" :deshabilitado="!p.cotizacion || !p.solicitud" @click="p.confirmar">Pedir traslado</UiButton>
  </div>

  <HojaEnCurso v-model="p.hojaEnCurso" />
</template>
