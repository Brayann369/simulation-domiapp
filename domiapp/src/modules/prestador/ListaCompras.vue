<script setup lang="ts">
// CU-43 / CU-65 / CU-46 (RN-15): lista del mandado de compras para el domiciliario. Cada renglón
// se marca "Comprado" con su precio real o "No había", y se guarda al momento con
// actualizarCompras. Arriba va el contador del adelanto con tope de $100.000; si lo pasa, hay que
// acordar una transferencia por el chat antes de subir la factura.
import { computed, ref } from 'vue'
import { Check, LoaderCircle, MessageCircle, PackageX, TriangleAlert } from 'lucide-vue-next'
import { api, mensajeDe, type VistaServicio } from '@/api'
import UiBadge from '@/design/UiBadge.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiProgreso from '@/design/UiProgreso.vue'
import { CONFIG } from '@/domain/config'
import { dinero } from '@/domain/formato'
import { SI_NO_HAY } from '@/domain/rules/compras'
import type { ItemCompra } from '@/domain/types'
import DetalleProducto from '@/modules/compartido/DetalleProducto.vue'
import Reproductor from '@/modules/compartido/Reproductor.vue'
import { useToasts } from '@/stores/toasts'

const props = defineProps<{ vista: VistaServicio }>()
const emit = defineEmits<{ actualizado: [v: VistaServicio]; chat: [] }>()
const toasts = useToasts()

const s = computed(() => props.vista.servicio)
const items = computed<ItemCompra[]>(() => s.value.listaCompras ?? [])
const editable = computed(() => props.vista.puedeV6.editarCompras)

const total = computed(
  () => props.vista.compras?.total ?? items.value.reduce((t, i) => t + (i.comprado && !i.noHabia ? (i.precio ?? 0) : 0), 0),
)
const tope = computed(() => props.vista.compras?.tope ?? CONFIG.adelantoMaximo)
const pasaTope = computed(() => props.vista.compras?.pasaTope ?? total.value > tope.value)
// ---------- Diseños 2 y 3: lo que pidió el cliente ----------
const pref = computed(() => s.value.preferenciasCompra)
/** El cliente avisó que la compra pasa del tope: conviene acordarlo antes de empezar. */
const avisoTope = computed(() => !!pref.value?.pasaTope && !s.value.transferenciaAcordada && !pasaTope.value && s.value.estado === 'en_camino_recoger')
const AL_NO_HABER = {
  preguntar: 'Pregúntale al cliente por el chat antes de seguir.',
  parecido: 'El cliente acepta algo parecido. Si lo consigues, quita "No había" y pon su precio.',
  no_llevar: 'El cliente pidió no reemplazarlo.',
}
const fotoAbierta = ref<{ src: string; titulo: string } | null>(null)
const hojaFoto = computed({
  get: () => fotoAbierta.value !== null,
  set: (v) => {
    if (!v) fotoAbierta.value = null
  },
})

const listos = computed(() => items.value.filter((i) => i.comprado || i.noHabia).length)

// ---------- guardado por renglón ----------
const guardando = ref<string | null>(null)
async function guardar(cambio: { id: string; comprado?: boolean; precio?: number; noHabia?: boolean }) {
  guardando.value = cambio.id
  try {
    emit('actualizado', await api.servicios.actualizarCompras(s.value.id, [cambio]))
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    guardando.value = null
  }
}

function alternarComprado(i: ItemCompra) {
  if (!editable.value || guardando.value) return
  void guardar({ id: i.id, comprado: !i.comprado, noHabia: false })
}
function alternarNoHabia(i: ItemCompra) {
  if (!editable.value || guardando.value) return
  const no = !i.noHabia
  if (no) borradores.value = { ...borradores.value, [i.id]: '' }
  void guardar({ id: i.id, noHabia: no, comprado: false, ...(no ? { precio: 0 } : {}) })
}

// Precio: se escribe con miles ("12.500") y se guarda al salir del campo o con Enter.
const borradores = ref<Record<string, string>>({})
const miles = (n: number) => (n > 0 ? n.toLocaleString('es-CO') : '')
const textoPrecio = (i: ItemCompra) => borradores.value[i.id] ?? miles(i.precio ?? 0)
function alEscribir(i: ItemCompra, e: Event) {
  const campo = e.target as HTMLInputElement
  const digitos = campo.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 7)
  const texto = digitos ? Number(digitos).toLocaleString('es-CO') : ''
  campo.value = texto
  borradores.value = { ...borradores.value, [i.id]: texto }
}
function alSalir(i: ItemCompra) {
  const texto = borradores.value[i.id]
  if (texto === undefined) return
  const resto = { ...borradores.value }
  delete resto[i.id]
  borradores.value = resto
  const precio = Number(texto.replace(/\D/g, '')) || 0
  if (precio === (i.precio ?? 0)) return
  // Escribir un precio marca el renglón como comprado.
  void guardar(precio > 0 ? { id: i.id, precio, comprado: true, noHabia: false } : { id: i.id, precio: 0 })
}

/** Guarda el precio que se esté escribiendo (para el botón "Guardar"). */
function guardarTodo() {
  const pendientes = items.value.filter((i) => borradores.value[i.id] !== undefined)
  if (pendientes.length === 0) {
    toasts.exito('La lista está guardada')
    return
  }
  for (const i of pendientes) alSalir(i)
}

// ---------- CU-46 ----------
const acordando = ref(false)
async function acordarTransferencia() {
  acordando.value = true
  try {
    emit('actualizado', await api.servicios.acordarTransferencia(s.value.id))
    toasts.exito('Listo: ya puedes pasar de ' + dinero(tope.value))
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    acordando.value = false
  }
}
</script>

<template>
  <section class="tarjeta flex flex-col gap-3 p-4" aria-labelledby="titulo-compras">
    <div class="flex items-center justify-between gap-2">
      <h2 id="titulo-compras" class="text-lg font-bold">Lista de compras</h2>
      <span class="text-sm text-stone-500 tabular-nums">{{ listos }} de {{ items.length }}</span>
    </div>

    <!-- RN-15: contador del adelanto -->
    <div class="flex flex-col gap-1.5 rounded-2xl bg-stone-50 p-3">
      <p class="flex items-baseline justify-between gap-2 text-sm">
        <span>Adelanto <b class="text-lg tabular-nums" :class="pasaTope && 'text-peligro'">{{ dinero(total) }}</b></span>
        <span class="text-stone-500 tabular-nums">de {{ dinero(tope) }}</span>
      </p>
      <UiProgreso :valor="total / tope" :tono="pasaTope ? 'alerta' : 'marca'" etiqueta="Adelanto de las compras" />
      <UiBadge v-if="s.transferenciaAcordada" tono="exito" class="self-start">Transferencia acordada</UiBadge>
    </div>

    <!-- CU-46 -->
    <div v-if="pasaTope && !s.transferenciaAcordada" class="flex flex-col gap-2 rounded-2xl bg-amber-50 p-3 ring-1 ring-amber-200" role="alert">
      <p class="flex items-start gap-2 font-semibold text-amber-900">
        <TriangleAlert class="size-5 shrink-0" aria-hidden="true" />
        Pasa de {{ dinero(tope) }}: acuerden una transferencia por el chat
      </p>
      <UiButton bloque tamano="md" variante="secundario" @click="emit('chat')">
        <MessageCircle class="size-5" aria-hidden="true" />Ir al chat
      </UiButton>
      <UiButton v-if="vista.puedeV6.acordarTransferencia" bloque tamano="md" :cargando="acordando" @click="acordarTransferencia">
        Ya acordamos la transferencia
      </UiButton>
    </div>

    <!-- Diseños 2 y 3 -->
    <div v-if="avisoTope" class="flex flex-col gap-2 rounded-2xl bg-amber-50 p-3 ring-1 ring-amber-200" role="status">
      <p class="flex items-start gap-2 text-sm text-amber-900">
        <TriangleAlert class="size-5 shrink-0" aria-hidden="true" />
        <span><b>El cliente cree que pasa de {{ dinero(tope) }}.</b> Acuerden una transferencia por el chat antes de comprar.</span>
      </p>
      <UiButton bloque tamano="md" variante="secundario" @click="emit('chat')"><MessageCircle class="size-5" aria-hidden="true" />Ir al chat</UiButton>
      <UiButton v-if="vista.puedeV6.acordarTransferencia" bloque tamano="md" :cargando="acordando" @click="acordarTransferencia">Ya acordamos la transferencia</UiButton>
    </div>
    <p v-if="pref" class="flex items-start gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900">
      <PackageX class="size-5 shrink-0" aria-hidden="true" />
      <span><b>Si no hay algo:</b> {{ SI_NO_HAY[pref.siNoHay].domiciliario.toLowerCase() }}</span>
    </p>
    <div v-if="pref?.audioNotas" class="flex flex-col gap-1">
      <p class="text-sm font-semibold">Notas del cliente</p>
      <Reproductor tipo="audio" :archivo="pref.audioNotas" etiqueta="Audio: notas del cliente" />
    </div>

    <p v-if="s.lugares?.length" class="text-sm text-stone-600"><span class="text-stone-500">Dónde comprar: </span>{{ s.lugares.join(' · ') }}</p>

    <ul class="flex flex-col divide-y divide-stone-100">
      <li v-for="i in items" :key="i.id" class="flex flex-col gap-2 py-3">
        <div class="flex items-center gap-3">
          <button
            type="button"
            class="flex size-12 shrink-0 items-center justify-center rounded-2xl ring-2 transition active:scale-95 disabled:opacity-60"
            :class="i.comprado ? 'bg-exito text-white ring-exito' : 'bg-white text-transparent ring-stone-300'"
            :aria-pressed="!!i.comprado"
            :aria-label="`Comprado: ${i.texto}`"
            :disabled="!editable || guardando === i.id"
            @click="alternarComprado(i)"
          >
            <LoaderCircle v-if="guardando === i.id" class="size-6 animate-spin text-stone-400" aria-hidden="true" />
            <Check v-else class="size-7" stroke-width="3" aria-hidden="true" />
          </button>
          <div class="min-w-0 flex-1">
            <p class="font-semibold break-words" :class="i.noHabia && 'text-stone-400 line-through'">{{ i.texto }}</p>
            <p v-if="i.cantidad" class="text-sm text-stone-500">{{ i.cantidad }}</p>
          </div>
        </div>
        <DetalleProducto :producto="i" class="pl-15" @foto="fotoAbierta = { src: $event, titulo: i.texto }" />
        <div v-if="editable" class="flex items-center gap-2 pl-15">
          <label
            class="flex min-w-0 flex-1 items-center gap-1 rounded-xl bg-stone-50 px-3 ring-1 ring-stone-200 focus-within:ring-2 focus-within:ring-marca-500"
            :class="i.noHabia && 'opacity-40'"
          >
            <span class="font-bold text-stone-400">$</span>
            <span class="sr-only">Precio de {{ i.texto }}</span>
            <input
              :value="textoPrecio(i)"
              inputmode="numeric"
              enterkeyhint="done"
              autocomplete="off"
              placeholder="Precio"
              class="min-h-12 w-full min-w-0 bg-transparent text-base font-bold tabular-nums outline-none"
              :disabled="i.noHabia"
              @input="alEscribir(i, $event)"
              @change="alSalir(i)"
              @keydown.enter="($event.target as HTMLInputElement).blur()"
            />
          </label>
          <button
            type="button"
            class="min-h-12 shrink-0 rounded-xl px-3 text-sm font-semibold ring-1 transition active:scale-95"
            :class="i.noHabia ? 'bg-rose-50 text-peligro ring-rose-200' : 'bg-white text-stone-600 ring-stone-200'"
            :aria-pressed="!!i.noHabia"
            :disabled="guardando === i.id"
            @click="alternarNoHabia(i)"
          >
            No había
          </button>
        </div>
        <p v-if="editable && pref && i.noHabia" class="ml-15 rounded-xl bg-amber-50 p-2.5 text-sm text-amber-900" role="status">
          {{ AL_NO_HABER[pref.siNoHay] }}
          <button v-if="pref.siNoHay === 'preguntar'" type="button" class="block min-h-11 font-bold underline" @click="emit('chat')">Ir al chat</button>
        </p>
        <p v-if="!editable" class="pl-15 text-sm">
          <span v-if="i.noHabia" class="text-peligro">No había</span>
          <b v-else-if="i.precio" class="tabular-nums">{{ dinero(i.precio) }}</b>
          <span v-else class="text-stone-400">Sin precio</span>
        </p>
      </li>
    </ul>

    <UiButton v-if="editable" bloque tamano="md" variante="secundario" :cargando="!!guardando" @click="guardarTodo">
      Guardar
    </UiButton>
    <p v-if="editable" class="text-xs text-stone-500">Si algo no está o cuesta distinto, pregúntale al cliente por el chat.</p>

    <UiBottomSheet v-model="hojaFoto" :titulo="fotoAbierta?.titulo">
      <img v-if="fotoAbierta" :src="fotoAbierta.src" :alt="`Foto: ${fotoAbierta.titulo}`" class="max-h-[70dvh] w-full rounded-2xl object-contain" />
    </UiBottomSheet>
  </section>
</template>
