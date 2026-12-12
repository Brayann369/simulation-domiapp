<script setup lang="ts">
// "Llevarme", Diseño 3: mapa grande arriba y un panel que sube desde abajo, en azul noche y turquesa.
// Misma lógica que el Diseño 2 (usePedirLlevarme.ts).
import { computed, ref } from 'vue'
import { ArrowRight, Banknote, ChevronLeft, Landmark, Plus } from 'lucide-vue-next'
import UiInput from '@/design/UiInput.vue'
import UiMap, { type Marcador } from '@/design/UiMap.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { CONFIG } from '@/domain/config'
import { dinero } from '@/domain/formato'
import ElegirResponsable from '@/modules/cliente/ElegirResponsable.vue'
import VerReferencia from '@/modules/compartido/VerReferencia.vue'
import { useToasts } from '@/stores/toasts'
import Direccion3 from '../comun/Direccion3.vue'
import HojaEnCurso from '../comun/HojaEnCurso.vue'
import Referencia3 from '../comun/Referencia3.vue'
import SinVerificar from '../comun/SinVerificar.vue'
import { usePuntoMapa } from '../comun/useDireccion'
import { AVISO_NINO_SIN_DESTINO, AVISO_SIN_DESTINO, usePedirLlevarme, type Paso } from './usePedirLlevarme'
import { grabandoAhora } from '../comun/useReferencia'
import '../comun/noche.css'

const p = usePedirLlevarme()
const toasts = useToasts()
const TITULOS: Record<Paso, string> = { lugares: 'Tu viaje', viajero: '¿Quién viaja?', responsable: 'Elige tu domiciliario', revisa: 'Revisa y confirma' }
const QUIENES = [
  { id: 'yo' as const, titulo: 'Yo', emoji: '🙋' },
  { id: 'nino' as const, titulo: 'Un niño', emoji: '🧒' },
  { id: 'otra' as const, titulo: 'Otra persona', emoji: '🧑‍🤝‍🧑' },
]
const FORMAS_PAGO = [
  { id: 'efectivo' as const, titulo: 'Efectivo', texto: 'Le pagas al llegar', icono: Banknote },
  { id: 'transferencia' as const, titulo: 'Transferencia', texto: 'A la cuenta del domiciliario', icono: Landmark },
]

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
    <!-- Mapa: se queda quieto mientras el panel sube por encima -->
    <div class="sticky top-0 z-0 w-full bg-marca-100" :class="marcando ? 'h-[62dvh]' : p.pasoActual === 'lugares' ? 'h-[36dvh]' : 'h-[24dvh]'">
      <UiMap v-if="centro && !p.faltaVerificar" :key="`${marcando}-${p.pasoActual}`" :centro="centro" :marcadores="marcadores" :ruta="marcando ? [] : p.ruta" :seleccionable="!!marcando" :encuadrar="!marcando" @elegir="mapa.tocar" />
      <header class="pt-seguro absolute inset-x-0 top-0 z-10 flex items-center gap-3 p-3">
        <button class="flex size-12 shrink-0 items-center justify-center rounded-full bg-noche text-white shadow-lg" aria-label="Volver" @click="volver"><ChevronLeft class="size-6" /></button>
        <span v-if="!p.faltaVerificar && !marcando" class="rounded-full bg-noche px-4 py-2 text-sm font-bold text-white shadow-lg">Paso {{ p.paso + 1 }} de {{ p.pasos.length }}</span>
        <span v-else-if="marcando" class="rounded-2xl bg-noche px-4 py-2 text-sm font-bold text-white shadow-lg">Toca el punto exacto</span>
      </header>
    </div>

    <main class="relative z-10 -mt-6 min-h-[70dvh] rounded-t-[2rem] bg-white px-5 pt-3 pb-36 shadow-hoja" :class="marcando && 'min-h-0!'">
      <div class="mx-auto mb-4 h-1.5 w-10 rounded-full bg-marca-200" aria-hidden="true" />
      <SinVerificar v-if="p.faltaVerificar" />

      <!-- ===== Marcando en el mapa ===== -->
      <div v-else-if="marcando" class="flex flex-col gap-3">
        <h1 class="text-xl font-extrabold text-noche">{{ p.etiquetas[marcando] }}</h1>
        <p class="min-h-6" :class="texto ? 'font-semibold' : 'text-stone-500'" role="status">{{ describiendo ? 'Buscando la dirección…' : texto || 'Toca el mapa para marcar el punto.' }}</p>
        <p v-if="fuera" class="text-sm font-medium text-alerta">Fuera del pueblo</p>
      </div>

      <div v-else class="flex flex-col gap-5">
        <h1 class="text-2xl font-extrabold tracking-tight text-noche">{{ TITULOS[p.pasoActual] }}</h1>

        <!-- ===== Lugares ===== -->
        <template v-if="p.pasoActual === 'lugares'">
          <div v-if="p.municipio" class="relative flex flex-col gap-6">
            <span class="absolute top-8 bottom-6 left-[11px] w-0.5 bg-marca-200" aria-hidden="true" />
            <Direccion3 v-model="p.origen" v-model:texto="p.textoOrigen" :etiqueta="p.etiquetas.origen" marca="origen" :municipio="p.municipio" :guardadas="p.sesion.cliente?.direcciones ?? []" :error="p.errores.origen" @marcar="marcar('origen')" />
            <div v-if="p.conDestino">
              <Direccion3 v-model="p.destino" v-model:texto="p.textoDestino" :etiqueta="`${p.etiquetas.destino} (opcional)`" marca="destino" :municipio="p.municipio" :guardadas="p.sesion.cliente?.direcciones ?? []" :error="p.errores.destino" @marcar="marcar('destino')" />
              <button type="button" class="mt-1 ml-9 min-h-11 text-sm font-semibold text-marca-700 underline" @click="p.quitarDestino">Seguir sin destino</button>
            </div>
            <button v-else type="button" class="relative flex min-h-12 items-center gap-3 text-left" aria-label="Agregar destino" @click="p.conDestino = true">
              <span class="flex size-6 items-center justify-center rounded-md bg-noche text-white"><Plus class="size-4" aria-hidden="true" /></span>
              <span><span class="block text-lg font-extrabold text-noche">Agregar destino</span><span class="block text-sm text-stone-500">{{ p.etiquetas.destino }} Es opcional</span></span>
            </button>
          </div>
          <UiSkeleton v-else alto="9rem" />
          <p v-if="!p.destino" :class="INFO">{{ AVISO_SIN_DESTINO }}</p>
        </template>

        <!-- ===== Quién viaja ===== -->
        <template v-else-if="p.pasoActual === 'viajero'">
          <fieldset class="grid grid-cols-3 gap-2">
            <legend class="sr-only">¿Quién viaja?</legend>
            <label
              v-for="q in QUIENES"
              :key="q.id"
              class="flex min-h-34 cursor-pointer flex-col items-center justify-center gap-2 rounded-3xl p-2 text-center font-bold transition has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-marca-500"
              :class="p.quien === q.id ? 'bg-noche text-white shadow-lg' : 'bg-fondo text-noche'"
            >
              <input v-model="p.quien" type="radio" name="quien" :value="q.id" class="sr-only" />
              <span class="flex size-16 items-center justify-center rounded-full text-4xl" :class="p.quien === q.id ? 'bg-turquesa' : 'bg-white'" aria-hidden="true">{{ q.emoji }}</span>
              <span class="text-sm leading-tight">{{ q.titulo }}</span>
            </label>
          </fieldset>

          <template v-if="p.quien === 'nino'">
            <p v-if="!p.destino" :class="INFO">{{ AVISO_NINO_SIN_DESTINO }}</p>
            <UiInput v-model="p.recibe" :etiqueta="p.destino ? 'Quién lo recibe' : 'Quién lo recibe (opcional)'" placeholder="Ej. Abuela Rosa" :maxlength="60" autocomplete="off" :error="p.errores.recibe" />
            <UiInput v-model="p.notas" etiqueta="Cuéntanos del niño (opcional)" placeholder="Ej. Se llama Tomás, tiene 9 años. Va donde la abuela" multilinea :maxlength="CONFIG.referencia.maximoTexto" />
            <Referencia3 v-model="p.sobreNino" titulo="Sobre el niño" :con-texto="false" :con-video="false" />
          </template>
          <template v-else>
            <UiInput v-if="p.quien === 'otra'" v-model="p.nombreOtra" etiqueta="Nombre de quien viaja" placeholder="Ej. Doña Marta" :maxlength="60" autocomplete="off" :error="p.errores.nombreOtra" />
            <UiInput v-model="p.notas" etiqueta="Nota para el domiciliario (opcional)" :placeholder="p.quien === 'otra' ? 'Ej. Es mi mamá, tiene una blusa roja' : 'Ej. Llevo un maletín, espero en la portería'" multilinea :maxlength="200" />
          </template>
          <p :class="INFO">
            <template v-if="p.esNino">Te va a llevar un domiciliario responsable que eliges en el siguiente paso. Dale el código de recogida al entregarle al niño; al llegar confirma con una foto.</template>
            <template v-else-if="p.quien === 'otra'">Solo se usa un código: pásaselo a quien viaja para que lo diga al subirse.</template>
            <template v-else>Solo usas un código: dáselo al domiciliario al subirte.</template>
          </p>
        </template>

        <!-- ===== Responsable (CU-47) ===== -->
        <template v-else-if="p.pasoActual === 'responsable'">
          <p class="-mt-3 text-sm text-stone-600">Llevará al niño. Solo ves responsables en turno, con {{ String(CONFIG.responsableCalificacionMinima).replace('.', ',') }} ★ o más.</p>
          <ElegirResponsable v-if="p.origen" v-model="p.responsableId" :origen="p.origen.punto" @cargado="p.cantidadResponsables = $event" />
        </template>

        <!-- ===== Revisa ===== -->
        <template v-else>
          <div class="rounded-3xl bg-noche p-5 text-white">
            <p v-if="p.cotizando" class="text-sm">Calculando el precio…</p>
            <template v-else-if="p.errorCotizar">
              <p class="text-sm" role="alert">{{ p.errorCotizar }}</p>
              <button type="button" class="mt-2 min-h-11 font-bold text-turquesa underline" @click="p.cotizar">Reintentar</button>
            </template>
            <template v-else-if="p.cotizacion">
              <p class="text-sm text-white/80">{{ p.cotizacion.tarifaBase ? 'Tarifa base' : 'Tarifa' }}</p>
              <p class="text-4xl font-extrabold text-turquesa">{{ p.cotizacion.tarifa === null ? 'Por acordar' : dinero(p.cotizacion.tarifa) }}</p>
              <p class="mt-1 text-sm text-white/80">
                <template v-if="!p.cotizacion.tarifaBase">{{ p.distancia }} · {{ p.cotizacion.duracionMin }} min · </template>{{ p.cotizacion.prestadoresDisponibles }} en turno
              </p>
              <p v-if="p.avisoPrecio" class="mt-3 border-t border-white/20 pt-3 text-sm">{{ p.avisoPrecio }}</p>
              <p v-if="p.avisoNadie" class="mt-2 text-sm">{{ p.avisoNadie }}</p>
            </template>
          </div>

          <ol class="relative flex flex-col gap-5">
            <li v-for="l in [{ letra: 'A', nombre: 'Recogida', lugar: p.origen }, { letra: 'B', nombre: 'Destino', lugar: p.destino }]" :key="l.letra" class="relative flex gap-3">
              <span v-if="l.letra === 'A'" class="absolute top-7 -bottom-4 left-[11px] w-0.5 bg-marca-200" aria-hidden="true" />
              <span class="flex size-6 shrink-0 items-center justify-center text-xs font-extrabold" :class="l.letra === 'A' ? 'rounded-full bg-turquesa text-noche' : 'rounded-md bg-noche text-white'" aria-hidden="true">{{ l.letra }}</span>
              <div class="flex min-w-0 flex-1 flex-col gap-2">
                <p class="break-words"><span class="block text-xs text-stone-500">{{ l.nombre }}</span><b>{{ l.lugar?.texto ?? 'Por definir' }}</b><span v-if="l.lugar?.sinPunto" class="block text-sm text-alerta">No está en el mapa</span></p>
                <VerReferencia :referencia="l.lugar?.referencia" :titulo="l.nombre" />
              </div>
            </li>
          </ol>

          <div class="flex flex-col gap-2 rounded-3xl bg-fondo p-4">
            <p class="break-words"><span class="block text-xs text-stone-500">Viaja</span><b>{{ p.quienTexto }}</b><template v-if="p.esNino && p.recibe.trim()"> · Lo recibe {{ p.recibe.trim() }}</template></p>
            <p v-if="p.nombreResponsable" class="text-sm">Lo lleva <b>{{ p.nombreResponsable }}</b></p>
            <p v-if="p.notas.trim()" class="text-sm break-words whitespace-pre-line text-stone-600">{{ p.notas }}</p>
            <VerReferencia v-if="p.esNino" :referencia="p.sobreNino" titulo="Sobre el niño" />
          </div>

          <fieldset>
            <legend class="mb-2 font-extrabold text-noche">¿Cómo le pagas al domiciliario?</legend>
            <div class="grid grid-cols-2 gap-2">
              <label v-for="op in FORMAS_PAGO" :key="op.id" class="flex min-h-24 cursor-pointer flex-col justify-center gap-1 rounded-3xl p-3 has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-marca-500" :class="p.formaPago === op.id ? 'bg-noche text-white' : 'bg-fondo text-noche'">
                <input v-model="p.formaPago" type="radio" name="forma-pago" :value="op.id" class="sr-only" />
                <component :is="op.icono" class="size-6" :class="p.formaPago === op.id ? 'text-turquesa' : 'text-marca-500'" aria-hidden="true" />
                <span class="text-sm font-bold">{{ op.titulo }}</span><span class="text-xs">{{ op.texto }}</span>
              </label>
            </div>
            <p class="mt-2 text-sm text-stone-500">DomiApp no recibe este dinero: le pagas directo a quien te presta el servicio.</p>
          </fieldset>
          <p :class="INFO">Cuando un domiciliario acepte, este resumen le llega por el chat.</p>
        </template>
      </div>
    </main>

    <div v-if="!p.faltaVerificar" class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 rounded-t-3xl bg-noche px-5 pt-4">
      <div v-if="marcando" class="flex gap-2">
        <button type="button" class="min-h-13 px-4 font-semibold text-white" @click="marcando = null">Cancelar</button>
        <button type="button" class="boton-turquesa flex-1" :disabled="!texto || describiendo" @click="usarPunto">Usar este punto</button>
      </div>
      <button v-else-if="p.pasoActual !== 'revisa'" type="button" class="boton-turquesa w-full" :disabled="!p.puedeContinuar" @click="p.siguiente">Continuar <ArrowRight class="size-5" aria-hidden="true" /></button>
      <button v-else type="button" class="boton-turquesa w-full" :disabled="!p.cotizacion || !p.solicitud || p.enviando" :aria-busy="p.enviando" @click="p.confirmar">{{ p.enviando ? 'Pidiendo…' : 'Pedir traslado' }}</button>
    </div>
    <HojaEnCurso v-model="p.hojaEnCurso" tema="tema-noche" />
  </div>
</template>
