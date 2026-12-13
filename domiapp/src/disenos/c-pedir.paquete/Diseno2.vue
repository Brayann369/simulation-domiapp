<script setup lang="ts">
// "Recoger un paquete", Diseño 2: la pantalla de hoy con advertencia si la dirección no está en el mapa,
// referencias, atajos, todo opcional sobre el paquete y quién paga en vez de la forma de pago.
// La lógica está en usePedirPaquete.ts (la comparte con el Diseño 3).
import { Check, ChevronLeft, Clock, Info, Route as IconoRuta, User, UserCheck, Users } from 'lucide-vue-next'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import UiMap from '@/design/UiMap.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiStepper from '@/design/UiStepper.vue'
import { dinero } from '@/domain/formato'
import VerReferencia from '@/modules/compartido/VerReferencia.vue'
import Direccion2 from '../comun/Direccion2.vue'
import AvisoRecogidaPlaza from '@/modules/plaza/AvisoRecogidaPlaza.vue'
import HojaEnCurso from '../comun/HojaEnCurso.vue'
import Referencia2 from '../comun/Referencia2.vue'
import { AVISO_DIRECCION, ETIQUETAS, MAXIMO_DESCRIPCION, usePedirPaquete } from './usePedirPaquete'

const p = usePedirPaquete()
const TITULOS = { lugares: '¿De dónde a dónde?', detalles: '¿Qué llevamos?', revisa: 'Revisa y confirma' }
const RAPIDAS = ['Documentos', 'Comida', 'Ropa', 'Medicinas', 'Llaves', 'Caja pequeña', 'Caja grande', 'Es frágil']
const PAGAN = [
  { id: 'cliente' as const, titulo: 'Pago yo', texto: 'Le pago al domiciliario', icono: User },
  { id: 'recibe' as const, titulo: 'Paga quien recibe', texto: 'Al entregarle el paquete', icono: UserCheck },
]
const AVISO = 'flex gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-800'
</script>

<template>
  <header class="pt-seguro sticky top-0 z-20 border-b border-stone-100 bg-white/95 backdrop-blur">
    <div class="flex h-14 items-center gap-1 px-2">
      <button class="flex size-11 items-center justify-center rounded-full active:bg-stone-100" aria-label="Volver" @click="p.atras"><ChevronLeft class="size-6" /></button>
      <h1 class="flex-1 truncate text-lg font-bold">Recoger un paquete</h1>
    </div>
    <div class="px-4 pb-3"><UiStepper :total="p.pasos.length" :actual="p.paso" /></div>
  </header>

  <main class="flex flex-col gap-4 px-4 pt-4 pb-32">
    <h2 class="text-xl font-extrabold">{{ TITULOS[p.pasoActual] }}</h2>

    <!-- ===== Lugares ===== -->
    <template v-if="p.pasoActual === 'lugares'">
      <template v-if="p.municipio">
        <AvisoRecogidaPlaza v-if="p.plazaRecogidaId" :etiqueta="ETIQUETAS.origen" :recogida="p.recogidaPlaza" :error="p.errorPlaza" />
        <Direccion2 v-else v-model="p.origen" v-model:texto="p.textoOrigen" :etiqueta="ETIQUETAS.origen" marca="origen" :municipio="p.municipio" :guardadas="p.sesion.cliente?.direcciones ?? []" :error="p.errores.origen" :aviso="AVISO_DIRECCION" :con-video="false" :data-error-lugar="p.errores.origen ? '' : undefined" />
        <Direccion2 v-model="p.destino" v-model:texto="p.textoDestino" :etiqueta="ETIQUETAS.destino" marca="destino" :municipio="p.municipio" :guardadas="p.sesion.cliente?.direcciones ?? []" :error="p.errores.destino" :aviso="AVISO_DIRECCION" :con-video="false" :data-error-lugar="p.errores.destino ? '' : undefined" />
      </template>
      <template v-else>
        <UiSkeleton alto="5rem" />
        <UiSkeleton alto="5rem" />
      </template>
    </template>

    <!-- ===== Detalles ===== -->
    <template v-else-if="p.pasoActual === 'detalles'">
      <p class="-mt-2 text-sm text-stone-600">Todo es opcional. Lo que cuentes le ayuda al domiciliario.</p>
      <div class="flex flex-col gap-2">
        <div class="flex flex-wrap gap-2" role="group" aria-label="Respuestas rápidas">
          <button
            v-for="r in RAPIDAS"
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
        <UiInput v-model="p.descripcion" etiqueta="Qué se lleva (opcional)" placeholder="Toca una opción o escríbelo" :maxlength="MAXIMO_DESCRIPCION" autocomplete="off" />
      </div>
      <div class="flex flex-col gap-2">
        <p class="text-sm font-medium text-stone-700">Foto o audio del paquete (opcional)</p>
        <Referencia2 v-model="p.sobrePaquete" titulo="El paquete" :con-texto="false" :con-video="false" />
      </div>
      <UiInput v-model="p.recibe" etiqueta="Quién lo recibe (opcional)" placeholder="Ej. Doña Marta" :maxlength="60" autocomplete="off" />
      <UiInput v-model="p.notas" etiqueta="Notas para el domiciliario (opcional)" placeholder="Ej. Preguntar por doña Marta, timbre dañado" multilinea :maxlength="200" />
      <p :class="AVISO">
        <Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        Te daremos dos códigos: el de recogida para quien entrega el paquete y el de entrega para quien lo recibe.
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
              <span>{{ p.destino?.texto }}<template v-if="p.destino?.sinPunto"> (no está en el mapa)</template></span>
              <VerReferencia :referencia="p.destino?.referencia" titulo="Destino" />
            </dd>
          </div>
          <div class="flex gap-2">
            <dt aria-label="Qué se lleva">📦</dt>
            <dd class="flex min-w-0 flex-1 flex-col gap-2 break-words">
              <b v-if="p.descripcion.trim()">{{ p.descripcion.trim() }}</b>
              <span v-else class="text-stone-500">No dijiste qué se lleva</span>
              <span v-if="p.recibe.trim()">Recibe <b>{{ p.recibe.trim() }}</b></span>
              <span v-if="p.notas.trim()" class="whitespace-pre-line text-stone-600">{{ p.notas }}</span>
              <VerReferencia :referencia="p.sobrePaquete" titulo="El paquete" />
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
            <p class="text-sm text-stone-500">{{ p.cotizacion.tarifaBase ? 'Tarifa base' : 'Tarifa' }}</p>
            <p class="text-3xl font-extrabold">{{ p.cotizacion.tarifa === null ? 'Por acordar' : dinero(p.cotizacion.tarifa) }}</p>
          </div>
          <UiBadge v-if="p.cotizacion.fueraDelPueblo" tono="alerta">Fuera del pueblo</UiBadge>
        </div>
        <p v-if="p.avisoPrecio" class="rounded-xl p-3 text-sm" :class="p.cotizacion.tarifaBase ? 'bg-sky-50 text-sky-800' : 'bg-amber-50 text-amber-800'">{{ p.avisoPrecio }}</p>
        <div class="grid gap-2 text-center text-sm" :class="p.ruta.length ? 'grid-cols-3' : 'grid-cols-1'">
          <template v-if="p.ruta.length">
            <div class="rounded-xl bg-stone-100 p-2"><IconoRuta class="mx-auto size-4 text-stone-500" aria-hidden="true" /><p class="font-bold">{{ p.distancia }}</p></div>
            <div class="rounded-xl bg-stone-100 p-2"><Clock class="mx-auto size-4 text-stone-500" aria-hidden="true" /><p class="font-bold">{{ p.cotizacion.duracionMin }} min</p></div>
          </template>
          <div class="rounded-xl bg-stone-100 p-2"><Users class="mx-auto size-4 text-stone-500" aria-hidden="true" /><p class="font-bold">{{ p.cotizacion.prestadoresDisponibles }} en turno</p></div>
        </div>
        <p v-if="p.avisoNadie" class="text-sm text-alerta">{{ p.avisoNadie }}</p>
      </div>

      <fieldset>
        <legend class="mb-2 text-sm font-medium text-stone-700">¿Quién paga?</legend>
        <div class="grid grid-cols-2 gap-2">
          <label
            v-for="q in PAGAN"
            :key="q.id"
            class="tarjeta relative flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1 p-3 text-center ring-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-marca-400"
            :class="p.paga === q.id ? 'ring-marca-500' : 'ring-transparent'"
          >
            <input v-model="p.paga" type="radio" name="paga" :value="q.id" class="sr-only" />
            <span v-if="p.paga === q.id" class="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-marca-500 text-white"><Check class="size-3.5" aria-hidden="true" /></span>
            <component :is="q.icono" class="size-7 text-marca-500" aria-hidden="true" />
            <span class="text-sm font-bold">{{ q.titulo }}</span>
            <span class="text-xs text-stone-500">{{ q.texto }}</span>
          </label>
        </div>
      </fieldset>
      <p class="px-1 text-sm text-stone-600">Se le paga directo al domiciliario, en efectivo o por transferencia. DomiApp no recibe este dinero.</p>
      <p :class="AVISO"><Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" /> Cuando un domiciliario acepte, este resumen le llega por el chat.</p>
    </template>
  </main>

  <div class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 border-t border-stone-100 bg-white px-4 pt-3">
    <UiButton v-if="p.pasoActual !== 'revisa'" bloque :cargando="p.revisando" :deshabilitado="!p.municipio" @click="p.siguiente">Continuar</UiButton>
    <UiButton v-else bloque :cargando="p.enviando" :deshabilitado="!p.cotizacion || !p.solicitud" @click="p.confirmar">Confirmar pedido</UiButton>
  </div>

  <HojaEnCurso v-model="p.hojaEnCurso" />
</template>
