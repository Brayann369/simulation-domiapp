<script setup lang="ts">
// "Recoger un paquete", Diseño 3: todo el envío en una pantalla (mapa, recorrido y paquete) y el resumen
// como una guía de envío, en azul noche y turquesa. Misma lógica que el Diseño 2 (usePedirPaquete.ts).
import { computed, ref } from 'vue'
import { ArrowRight, Check, ChevronDown, ChevronLeft } from 'lucide-vue-next'
import UiInput from '@/design/UiInput.vue'
import UiMap, { type Marcador } from '@/design/UiMap.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { dinero } from '@/domain/formato'
import { referenciaVacia } from '@/domain/rules/llevarme'
import VerReferencia from '@/modules/compartido/VerReferencia.vue'
import { useToasts } from '@/stores/toasts'
import Direccion3 from '../comun/Direccion3.vue'
import AvisoRecogidaPlaza from '@/modules/plaza/AvisoRecogidaPlaza.vue'
import HojaEnCurso from '../comun/HojaEnCurso.vue'
import Referencia3 from '../comun/Referencia3.vue'
import { usePuntoMapa } from '../comun/useDireccion'
import { grabandoAhora } from '../comun/useReferencia'
import '../comun/noche.css'
import { AVISO_DIRECCION, ETIQUETAS, MAXIMO_DESCRIPCION, usePedirPaquete } from './usePedirPaquete'

const p = usePedirPaquete({ unaPantalla: true })
const toasts = useToasts()
const RAPIDAS = [
  { texto: 'Documentos', emoji: '📄' },
  { texto: 'Comida', emoji: '🍲' },
  { texto: 'Ropa', emoji: '👕' },
  { texto: 'Medicinas', emoji: '💊' },
  { texto: 'Regalo', emoji: '🎁' },
  { texto: 'Caja', emoji: '📦' },
]
const PAGAN = [
  { id: 'cliente' as const, titulo: 'Pago yo' },
  { id: 'recibe' as const, titulo: 'Paga quien recibe' },
]

const detallesAbiertos = ref(false)
const conDetalles = computed(() => [!referenciaVacia(p.sobrePaquete), p.recibe.trim(), p.notas.trim()].filter(Boolean).length)

// ---------- marcar en el mapa de arriba ----------
const marcando = ref<'origen' | 'destino' | null>(null)
const mapa = usePuntoMapa()
const { punto, texto, fuera, describiendo } = mapa
function marcar(cual: 'origen' | 'destino') {
  if (grabandoAhora.value) return toasts.error('Termina primero la grabación')
  mapa.limpiar()
  marcando.value = cual
  window.scrollTo({ top: 0 })
}
function usarPunto() {
  if (!punto.value || !marcando.value) return
  const lugar = { texto: texto.value, punto: punto.value }
  if (marcando.value === 'origen') {
    p.origen = lugar
    p.textoOrigen = ''
  } else {
    p.destino = lugar
    p.textoDestino = ''
  }
  marcando.value = null
}
const marcadores = computed<Marcador[]>(() =>
  marcando.value ? (punto.value ? [{ id: 'pin', punto: punto.value, tipo: marcando.value }] : []) : p.marcadores,
)
const centro = computed(() => (marcando.value ? (punto.value ?? p.municipio?.centro) : (p.marcadores[0]?.punto ?? p.municipio?.centro)))

function volver() {
  if (marcando.value) marcando.value = null
  else p.atras()
}
const INFO = 'rounded-2xl border-l-4 border-turquesa bg-fondo p-3 text-sm text-noche'
</script>

<template>
  <div class="tema-noche min-h-dvh bg-noche">
    <!-- ===== Guía de envío ===== -->
    <div v-if="p.pasoActual === 'revisa'" class="min-h-dvh bg-noche">
      <header class="pt-seguro flex items-center gap-3 p-3 text-white">
        <button class="flex size-12 shrink-0 items-center justify-center rounded-full bg-white/10" aria-label="Volver" @click="volver"><ChevronLeft class="size-6" /></button>
        <h1 class="text-xl font-extrabold">Guía de envío</h1>
      </header>

      <main class="flex flex-col gap-4 px-4 pt-1 pb-36">
        <article class="overflow-hidden rounded-3xl bg-white">
          <div v-if="p.marcadores.length" class="h-36"><UiMap :centro="p.marcadores[0]!.punto" :marcadores="p.marcadores" :ruta="p.ruta" encuadrar /></div>
          <ol class="flex flex-col gap-5 p-5">
            <li v-for="l in [{ letra: 'A', nombre: 'Recogemos en', lugar: p.origen }, { letra: 'B', nombre: 'Entregamos en', lugar: p.destino }]" :key="l.letra" class="relative flex gap-3">
              <span v-if="l.letra === 'A'" class="absolute top-7 -bottom-4 left-[11px] w-0.5 bg-marca-200" aria-hidden="true" />
              <span class="flex size-6 shrink-0 items-center justify-center text-xs font-extrabold" :class="l.letra === 'A' ? 'rounded-full bg-turquesa text-noche' : 'rounded-md bg-noche text-white'" aria-hidden="true">{{ l.letra }}</span>
              <div class="flex min-w-0 flex-1 flex-col gap-2">
                <p class="break-words"><span class="block text-xs text-stone-500">{{ l.nombre }}</span><b>{{ l.lugar?.texto }}</b><span v-if="l.lugar?.sinPunto" class="block text-sm text-alerta">No está en el mapa</span></p>
                <VerReferencia :referencia="l.lugar?.referencia" :titulo="l.letra === 'A' ? 'Punto de recogida' : 'Destino'" />
              </div>
            </li>
          </ol>

          <!-- Corte del tiquete -->
          <div class="relative h-6" aria-hidden="true">
            <span class="absolute inset-x-5 top-1/2 border-t-2 border-dashed border-marca-200" />
            <span class="absolute top-0 -left-3 size-6 rounded-full bg-noche" />
            <span class="absolute top-0 -right-3 size-6 rounded-full bg-noche" />
          </div>

          <div class="flex flex-col gap-3 p-5 pt-2">
            <p class="break-words"><span class="block text-xs text-stone-500">Qué va</span><b v-if="p.descripcion.trim()">{{ p.descripcion.trim() }}</b><span v-else class="text-stone-500">No dijiste qué se lleva</span></p>
            <VerReferencia :referencia="p.sobrePaquete" titulo="El paquete" />
            <p v-if="p.recibe.trim()" class="break-words"><span class="block text-xs text-stone-500">Lo recibe</span><b>{{ p.recibe.trim() }}</b></p>
            <p v-if="p.notas.trim()" class="break-words whitespace-pre-line"><span class="block text-xs text-stone-500">Notas</span>{{ p.notas }}</p>
          </div>

          <div class="flex flex-col gap-3 bg-fondo p-5">
            <p v-if="p.cotizando" class="text-sm" role="status">Calculando el precio…</p>
            <template v-else-if="p.errorCotizar">
              <p class="text-sm text-peligro" role="alert">{{ p.errorCotizar }}</p>
              <button type="button" class="min-h-11 self-start font-bold text-marca-700 underline" @click="p.cotizar">Reintentar</button>
            </template>
            <template v-else-if="p.cotizacion">
              <div class="flex items-end justify-between gap-3">
                <p><span class="block text-xs text-stone-500">{{ p.cotizacion.tarifaBase ? 'Tarifa base' : 'Tarifa' }}</span><span class="text-4xl font-extrabold text-noche">{{ p.cotizacion.tarifa === null ? 'Por acordar' : dinero(p.cotizacion.tarifa) }}</span></p>
                <p class="text-right text-sm text-stone-600"><template v-if="p.ruta.length">{{ p.distancia }} · {{ p.cotizacion.duracionMin }} min<br /></template>{{ p.cotizacion.prestadoresDisponibles }} en turno</p>
              </div>
              <p v-if="p.avisoPrecio" class="text-sm text-noche">{{ p.avisoPrecio }}</p>
              <p v-if="p.avisoNadie" class="text-sm font-medium text-alerta">{{ p.avisoNadie }}</p>
            </template>

            <fieldset>
              <legend class="mb-2 font-extrabold text-noche">¿Quién paga?</legend>
              <div class="grid grid-cols-2 gap-1 rounded-full bg-white p-1">
                <label
                  v-for="q in PAGAN"
                  :key="q.id"
                  class="flex min-h-12 cursor-pointer items-center justify-center rounded-full px-2 text-center text-sm leading-tight font-bold has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-marca-500"
                  :class="p.paga === q.id ? 'bg-noche text-white' : 'text-noche'"
                >
                  <input v-model="p.paga" type="radio" name="paga" :value="q.id" class="sr-only" />{{ q.titulo }}
                </label>
              </div>
              <p class="mt-2 text-sm text-stone-600">Se le paga directo al domiciliario, en efectivo o por transferencia. DomiApp no recibe este dinero.</p>
            </fieldset>
          </div>
        </article>
        <p class="px-2 text-sm text-white">Cuando un domiciliario acepte, esta guía le llega por el chat.</p>
      </main>
    </div>

    <!-- ===== Arma tu envío ===== -->
    <template v-else>
      <div class="sticky top-0 z-0 w-full bg-marca-100" :class="marcando ? 'h-[62dvh]' : 'h-[30dvh]'">
        <UiMap v-if="centro" :key="String(marcando)" :centro="centro" :marcadores="marcadores" :ruta="marcando ? [] : p.ruta" :seleccionable="!!marcando" :encuadrar="!marcando" @elegir="mapa.tocar" />
        <header class="pt-seguro absolute inset-x-0 top-0 z-10 flex items-center gap-3 p-3">
          <button class="flex size-12 shrink-0 items-center justify-center rounded-full bg-noche text-white shadow-lg" aria-label="Volver" @click="volver"><ChevronLeft class="size-6" /></button>
          <span v-if="marcando" class="rounded-2xl bg-noche px-4 py-2 text-sm font-bold text-white shadow-lg">Toca el punto exacto</span>
        </header>
      </div>

      <main class="relative z-10 -mt-6 rounded-t-[2rem] bg-white px-5 pt-3 pb-36 shadow-hoja" :class="!marcando && 'min-h-[76dvh]'">
        <div class="mx-auto mb-4 h-1.5 w-10 rounded-full bg-marca-200" aria-hidden="true" />

        <div v-if="marcando" class="flex flex-col gap-3">
          <h1 class="text-xl font-extrabold text-noche">{{ ETIQUETAS[marcando] }}</h1>
          <p class="min-h-6" :class="texto ? 'font-semibold' : 'text-stone-500'" role="status">{{ describiendo ? 'Buscando la dirección…' : texto || 'Toca el mapa para marcar el punto.' }}</p>
          <p v-if="fuera" class="text-sm font-medium text-alerta">Fuera del pueblo</p>
        </div>

        <!-- v-show: al volver de marcar el mapa no se pierde lo que ya llenó -->
        <div v-show="!marcando" class="flex flex-col gap-6">
          <h1 class="text-2xl font-extrabold tracking-tight text-noche">Arma tu envío</h1>

          <div v-if="p.municipio" class="relative flex flex-col gap-6">
            <span class="absolute top-8 bottom-6 left-[11px] w-0.5 bg-marca-200" aria-hidden="true" />
            <AvisoRecogidaPlaza v-if="p.plazaRecogidaId" :etiqueta="ETIQUETAS.origen" :recogida="p.recogidaPlaza" :error="p.errorPlaza" />
            <Direccion3 v-else v-model="p.origen" v-model:texto="p.textoOrigen" :etiqueta="ETIQUETAS.origen" marca="origen" :municipio="p.municipio" :guardadas="p.sesion.cliente?.direcciones ?? []" :error="p.errores.origen" :aviso="AVISO_DIRECCION" :con-video="false" :data-error-lugar="p.errores.origen ? '' : undefined" @marcar="marcar('origen')" />
            <Direccion3 v-model="p.destino" v-model:texto="p.textoDestino" :etiqueta="ETIQUETAS.destino" marca="destino" :municipio="p.municipio" :guardadas="p.sesion.cliente?.direcciones ?? []" :error="p.errores.destino" :aviso="AVISO_DIRECCION" :con-video="false" :data-error-lugar="p.errores.destino ? '' : undefined" @marcar="marcar('destino')" />
          </div>
          <UiSkeleton v-else alto="12rem" />

          <section class="flex flex-col gap-3" aria-labelledby="titulo-paquete">
            <h2 id="titulo-paquete" class="text-lg font-extrabold text-noche">¿Qué llevamos? <span class="text-sm font-medium text-stone-500">Opcional</span></h2>
            <div class="grid grid-cols-3 gap-2">
              <button
                v-for="r in RAPIDAS"
                :key="r.texto"
                type="button"
                class="relative flex min-h-24 flex-col items-center justify-center gap-1 rounded-3xl text-sm font-bold transition"
                :class="p.tieneRapida(r.texto) ? 'bg-noche text-white' : 'bg-fondo text-noche'"
                :aria-pressed="p.tieneRapida(r.texto)"
                @click="p.tocarRapida(r.texto)"
              >
                <span v-if="p.tieneRapida(r.texto)" class="absolute top-2 right-2 flex size-5 items-center justify-center rounded-full bg-turquesa text-noche"><Check class="size-3.5" aria-hidden="true" /></span>
                <span class="text-3xl" aria-hidden="true">{{ r.emoji }}</span>{{ r.texto }}
              </button>
            </div>
            <UiInput v-model="p.descripcion" etiqueta="O escríbelo" placeholder="Ej. Sobre con documentos" :maxlength="MAXIMO_DESCRIPCION" autocomplete="off" />

            <button type="button" class="flex min-h-13 items-center gap-3 rounded-2xl bg-fondo px-4 text-left font-bold text-noche" :aria-expanded="detallesAbiertos" aria-controls="detalles-paquete" @click="detallesAbiertos = !detallesAbiertos">
              <span class="flex-1">Agregar detalles<span class="block text-xs font-normal text-stone-500">{{ conDetalles ? `${conDetalles} de 3 listos` : 'Foto, audio, quién recibe y notas' }}</span></span>
              <ChevronDown class="size-5 transition" :class="detallesAbiertos && 'rotate-180'" aria-hidden="true" />
            </button>
            <div v-show="detallesAbiertos" id="detalles-paquete" class="flex flex-col gap-4">
              <Referencia3 v-model="p.sobrePaquete" titulo="El paquete" :con-texto="false" :con-video="false" />
              <UiInput v-model="p.recibe" etiqueta="Quién lo recibe (opcional)" placeholder="Ej. Doña Marta" :maxlength="60" autocomplete="off" />
              <UiInput v-model="p.notas" etiqueta="Notas para el domiciliario (opcional)" placeholder="Ej. Preguntar por doña Marta, timbre dañado" multilinea :maxlength="200" />
            </div>
          </section>
          <p :class="INFO">Te daremos dos códigos: el de recogida para quien entrega el paquete y el de entrega para quien lo recibe.</p>
        </div>
      </main>
    </template>

    <div class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 rounded-t-3xl bg-noche px-5 pt-4" :class="p.pasoActual === 'revisa' && 'border-t border-white/15'">
      <div v-if="marcando" class="flex gap-2">
        <button type="button" class="min-h-13 px-4 font-semibold text-white" @click="marcando = null">Cancelar</button>
        <button type="button" class="boton-turquesa flex-1" :disabled="!texto || describiendo" @click="usarPunto">Usar este punto</button>
      </div>
      <button v-else-if="p.pasoActual !== 'revisa'" type="button" class="boton-turquesa w-full" :disabled="!p.municipio || p.revisando" :aria-busy="p.revisando" @click="p.siguiente">Ver mi guía <ArrowRight class="size-5" aria-hidden="true" /></button>
      <button v-else type="button" class="boton-turquesa w-full" :disabled="!p.cotizacion || !p.solicitud || p.enviando" :aria-busy="p.enviando" @click="p.confirmar">{{ p.enviando ? 'Pidiendo…' : 'Confirmar pedido' }}</button>
    </div>
    <HojaEnCurso v-model="p.hojaEnCurso" tema="tema-noche" />
  </div>
</template>
