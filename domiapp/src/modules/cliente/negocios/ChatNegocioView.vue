<script setup lang="ts">
// CU-30 / CU-36: chat persistente con el negocio (no se cierra como el del servicio). El pedido llega
// como tarjeta; tocarla abre el detalle del pedido. Texto, foto y ubicación.
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { AlertTriangle, Camera, ChevronRight, MapPin, SendHorizontal, Sparkles, Store } from 'lucide-vue-next'
import { api, mensajeDe, type VistaPedido } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiButton from '@/design/UiButton.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiMap from '@/design/UiMap.vue'
import { useDatos } from '@/composables/useDatos'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { fotoDeEjemplo, tomarFoto } from '@/platform/camera'
import type { MensajeNegocio, Punto } from '@/domain/types'
import { dinero, hora } from '@/domain/formato'
import { ESTADO_PEDIDO_TEXTO, ESTADO_PEDIDO_TONO, plural } from './textos'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const toasts = useToasts()
const id = String(route.params.id)

const { datos: mensajes, cargando, error, reintentar } = useDatos(() => api.chatNegocio.mensajes(id))
const { datos: negocio } = useDatos(() => api.negocios.obtener(id))
const { datos: pedidos } = useDatos(() => api.pedidos.mios())
const pedidoPorId = computed(() => new Map<string, VistaPedido>((pedidos.value ?? []).map((v) => [v.pedido.id, v])))
const titulo = computed(() => negocio.value?.negocio.nombre ?? 'Chat con el negocio')

// Centro para compartir ubicación: el del municipio del cliente (o el del negocio).
const centro = ref<Punto | null>(null)
onMounted(async () => {
  try {
    const lista = await api.geo.municipios()
    centro.value = lista.find((m) => m.id === sesion.cliente?.municipioId)?.centro ?? null
  } catch {
    // se usa el punto del negocio
  }
})

watch(
  () => mensajes.value?.length,
  async () => {
    await nextTick()
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })
  },
)

// ---------- enviar ----------
const texto = ref('')
const enviando = ref(false)
const RAPIDAS = ['Hola', '¿Cuánto se demora?', '¿Tienen domicilio ya?', 'Gracias']

async function enviar(m: { texto?: string; foto?: string; punto?: Punto }) {
  if (enviando.value) return false
  enviando.value = true
  try {
    const nuevo = await api.chatNegocio.enviar(id, m)
    const lista = mensajes.value ?? []
    if (!lista.some((x) => x.id === nuevo.id)) mensajes.value = [...lista, nuevo]
    return true
  } catch (e) {
    toasts.error(mensajeDe(e))
    return false
  } finally {
    enviando.value = false
  }
}
async function enviarTexto() {
  const t = texto.value.trim()
  if (!t) return
  if (await enviar({ texto: t })) texto.value = ''
}

// ---------- foto ----------
const esDev = import.meta.env.DEV
const hojaFoto = ref(false)
async function adjuntarFoto() {
  hojaFoto.value = false
  const f = await tomarFoto('trasera')
  if (f) await enviar({ foto: f })
}
async function fotoSimulada() {
  hojaFoto.value = false
  await enviar({ foto: fotoDeEjemplo('Foto para el negocio') })
}
function alTocarFoto() {
  if (esDev) hojaFoto.value = true
  else void adjuntarFoto()
}

// ---------- ubicación ----------
const hojaUbicacion = ref(false)
const puntoUbicacion = ref<Punto | null>(null)
function abrirUbicacion() {
  puntoUbicacion.value = centro.value ?? negocio.value?.negocio.punto ?? null
  if (!puntoUbicacion.value) {
    toasts.error('Aún no tenemos el mapa. Inténtalo en un momento.')
    return
  }
  hojaUbicacion.value = true
}
async function enviarUbicacion() {
  if (!puntoUbicacion.value) return
  if (await enviar({ punto: puntoUbicacion.value })) hojaUbicacion.value = false
}

const verPunto = ref<Punto | null>(null)
const hojaVerPunto = computed({
  get: () => verPunto.value !== null,
  set: (v) => {
    if (!v) verPunto.value = null
  },
})
const enlaceMapa = (p: Punto) => `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=18/${p.lat}/${p.lng}`

// ---------- ver foto ----------
const fotoAbierta = ref<MensajeNegocio | null>(null)
const hojaVerFoto = computed({
  get: () => fotoAbierta.value !== null,
  set: (v) => {
    if (!v) fotoAbierta.value = null
  },
})

const productos = (v: VistaPedido) => v.pedido.items.filter((i) => !i.faltante).reduce((t, i) => t + i.cantidad, 0)
</script>

<template>
  <UiTopBar :titulo="titulo" :atras="true">
    <template #derecha>
      <RouterLink :to="`/c/negocios/${id}`" class="flex size-11 items-center justify-center rounded-full text-stone-600 active:bg-stone-100" aria-label="Ver el negocio">
        <Store class="size-5" />
      </RouterLink>
    </template>
  </UiTopBar>

  <main v-if="cargando" class="flex flex-col gap-3 p-4">
    <UiSkeleton alto="3rem" class="w-2/3" />
    <UiSkeleton alto="3rem" class="ml-auto w-1/2" />
    <UiSkeleton alto="3rem" class="w-3/5" />
  </main>

  <UiEmptyState v-else-if="error && !mensajes" :icono="AlertTriangle" titulo="No pudimos cargar el chat" :texto="error">
    <UiButton @click="reintentar">Reintentar</UiButton>
  </UiEmptyState>

  <main v-else class="flex min-w-0 flex-col gap-2 px-3 pt-3 pb-44" aria-live="polite">
    <div v-if="!mensajes?.length" class="py-10 text-center text-sm text-stone-500">
      <p class="text-4xl" aria-hidden="true">{{ negocio?.negocio.emoji ?? '🛍️' }}</p>
      <p class="mt-2">Escríbele a {{ titulo }}: pregunta lo que quieras o cuéntale qué necesitas.</p>
    </div>

    <template v-for="m in mensajes ?? []" :key="m.id">
      <!-- Tarjeta de pedido -->
      <button
        v-if="m.tipo === 'pedido' && m.pedidoId"
        type="button"
        class="tarjeta my-1 flex w-full max-w-80 items-center gap-3 p-4 text-left active:scale-[0.99]"
        :class="m.de === 'cliente' ? 'ml-auto' : 'mr-auto'"
        @click="router.push(`/c/pedidos/${m.pedidoId}`)"
      >
        <span class="text-3xl" aria-hidden="true">🧾</span>
        <span class="min-w-0 flex-1">
          <span class="block font-bold">Pedido</span>
          <template v-if="pedidoPorId.get(m.pedidoId)">
            <span class="block text-sm text-stone-600">
              {{ plural(productos(pedidoPorId.get(m.pedidoId)!), 'producto', 'productos') }} · {{ dinero(pedidoPorId.get(m.pedidoId)!.pedido.total) }}
            </span>
            <UiBadge class="mt-1" :tono="ESTADO_PEDIDO_TONO[pedidoPorId.get(m.pedidoId)!.pedido.estado]">
              {{ ESTADO_PEDIDO_TEXTO[pedidoPorId.get(m.pedidoId)!.pedido.estado] }}
            </UiBadge>
          </template>
          <span v-else-if="m.texto" class="block text-sm break-words text-stone-600">{{ m.texto }}</span>
          <span class="mt-1 block text-xs font-semibold text-marca-700">Ver el pedido · {{ hora(m.en) }}</span>
        </span>
        <ChevronRight class="size-5 shrink-0 text-stone-400" aria-hidden="true" />
      </button>

      <!-- Sistema -->
      <p v-else-if="m.de === 'sistema' || m.tipo === 'sistema'" class="mx-auto my-1 max-w-[85%] rounded-2xl bg-stone-200/70 px-3 py-1 text-center text-xs break-words text-stone-600">
        {{ m.texto }} · {{ hora(m.en) }}
      </p>

      <!-- Burbuja -->
      <div v-else class="flex" :class="m.de === 'cliente' ? 'justify-end' : 'justify-start'">
        <div
          class="max-w-[80%] min-w-0 overflow-hidden rounded-2xl"
          :class="m.de === 'cliente' ? 'rounded-br-md bg-marca-500 text-white' : 'rounded-bl-md bg-white text-tinta shadow-sm'"
        >
          <button v-if="m.foto" type="button" class="block w-full" :aria-label="`Ver foto${m.texto ? `: ${m.texto}` : ''}`" @click="fotoAbierta = m">
            <img :src="m.foto" alt="" class="max-h-64 w-full object-cover" />
          </button>
          <button v-if="m.punto" type="button" class="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left" @click="verPunto = m.punto ?? null">
            <MapPin class="size-5 shrink-0" aria-hidden="true" />
            <span><span class="block font-semibold">Ubicación compartida</span><span class="text-xs opacity-80">Toca para verla</span></span>
          </button>
          <p v-if="m.texto" class="px-3 pt-2 break-words whitespace-pre-line">{{ m.texto }}</p>
          <p class="px-3 pb-1.5 text-right text-[11px]" :class="m.de === 'cliente' ? 'text-white/80' : 'text-stone-400'">{{ hora(m.en) }}</p>
        </div>
      </div>
    </template>
  </main>

  <!-- Barra inferior -->
  <div v-if="!cargando && !(error && !mensajes)" class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 border-t border-stone-100 bg-white pt-2">
    <div class="flex gap-2 overflow-x-auto px-3 pb-2">
      <button
        v-for="r in RAPIDAS"
        :key="r"
        type="button"
        class="min-h-11 shrink-0 rounded-full bg-stone-100 px-4 text-sm font-medium active:bg-stone-200"
        :disabled="enviando"
        @click="enviar({ texto: r })"
      >
        {{ r }}
      </button>
    </div>
    <form class="flex items-center gap-1 px-2" @submit.prevent="enviarTexto">
      <button type="button" class="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-600 active:bg-stone-100" aria-label="Adjuntar foto" @click="alTocarFoto">
        <Camera class="size-6" />
      </button>
      <button type="button" class="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-600 active:bg-stone-100" aria-label="Compartir ubicación" @click="abrirUbicacion">
        <MapPin class="size-6" />
      </button>
      <input
        v-model="texto"
        type="text"
        enterkeyhint="send"
        placeholder="Escribe un mensaje"
        aria-label="Mensaje"
        maxlength="500"
        class="min-h-11 min-w-0 flex-1 rounded-full bg-stone-100 px-4 text-base outline-none focus:bg-white focus:ring-1 focus:ring-marca-400"
      />
      <button
        type="submit"
        class="flex size-11 shrink-0 items-center justify-center rounded-full bg-marca-500 text-white disabled:opacity-50"
        aria-label="Enviar"
        :disabled="!texto.trim() || enviando"
      >
        <SendHorizontal class="size-5" />
      </button>
    </form>
  </div>

  <UiBottomSheet v-model="hojaFoto" titulo="Adjuntar foto">
    <div class="flex flex-col gap-2">
      <UiButton bloque @click="adjuntarFoto"><Camera class="size-5" /> Tomar o elegir foto</UiButton>
      <UiButton v-if="esDev" bloque variante="secundario" @click="fotoSimulada"><Sparkles class="size-5" /> Usar foto simulada</UiButton>
    </div>
  </UiBottomSheet>

  <UiBottomSheet v-model="hojaUbicacion" titulo="Compartir ubicación">
    <div v-if="puntoUbicacion" class="overflow-hidden rounded-2xl ring-1 ring-stone-200">
      <UiMap :centro="puntoUbicacion" :marcadores="[{ id: 'pin', punto: puntoUbicacion, tipo: 'pin' }]" seleccionable alto="260px" @elegir="puntoUbicacion = $event" />
    </div>
    <p class="mt-2 text-sm text-stone-500">Toca el mapa para marcar dónde te entregan.</p>
    <UiButton bloque class="mt-4" :cargando="enviando" @click="enviarUbicacion">Enviar ubicación</UiButton>
  </UiBottomSheet>

  <UiBottomSheet v-model="hojaVerPunto" titulo="Ubicación compartida">
    <div v-if="verPunto" class="overflow-hidden rounded-2xl ring-1 ring-stone-200">
      <UiMap :centro="verPunto" :marcadores="[{ id: 'pin', punto: verPunto, tipo: 'pin' }]" :zoom="17" alto="260px" />
    </div>
    <a
      v-if="verPunto"
      :href="enlaceMapa(verPunto)"
      target="_blank"
      rel="noopener"
      class="mt-4 flex min-h-11 items-center justify-center rounded-2xl bg-marca-50 font-semibold text-marca-700 ring-1 ring-marca-200"
    >
      Abrir en mapas
    </a>
  </UiBottomSheet>

  <UiBottomSheet v-model="hojaVerFoto" titulo="Foto">
    <img v-if="fotoAbierta?.foto" :src="fotoAbierta.foto" :alt="fotoAbierta.texto ?? 'Foto del chat'" class="max-h-[70dvh] w-full rounded-2xl object-contain" />
  </UiBottomSheet>
</template>
