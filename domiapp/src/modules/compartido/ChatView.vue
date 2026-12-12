<script setup lang="ts">
// CU-28: chat temporal del servicio (cliente y prestador). Se oculta al terminar (RN-21).
// CU-19: tarjetas de precio con Aceptar / No para el cliente.
// V6: fotos con texto (factura, recibo, entrega del niño) que se abren en grande.
// V8 (CU-31): si atención al cliente reabrió el chat por un reclamo, se ve y se puede escribir con un aviso.
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { AlertTriangle, Camera, Headset, MapPin, MessageCircleOff, Phone, SendHorizontal, Sparkles } from 'lucide-vue-next'
import { api, ApiError, mensajeDe, type VistaServicio } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiButton from '@/design/UiButton.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiMap from '@/design/UiMap.vue'
import { useToasts } from '@/stores/toasts'
import { useAhora } from '@/composables/useAhora'
import { fotoDeEjemplo, tomarFoto } from '@/platform/camera'
import DetalleProducto from './DetalleProducto.vue'
import Reproductor from './Reproductor.vue'
import type { MensajeChat, Punto } from '@/domain/types'
import { dinero, hora, nombreCorto } from '@/domain/formato'
import { posicionPrestador } from '@/modules/cliente/servicio'

const route = useRoute()
const router = useRouter()
const toasts = useToasts()
const ahora = useAhora()
const id = String(route.params.id)

const vista = ref<VistaServicio | null>(null)
const mensajes = ref<MensajeChat[]>([])
const cerrado = ref(false)
const cargando = ref(true)
const error = ref<string | null>(null)

let enCurso = false
let otraVez = false
async function cargar() {
  if (enCurso) {
    otraVez = true
    return
  }
  enCurso = true
  try {
    const v = await api.servicios.obtener(id)
    vista.value = v
    if (!v.chatVisible && !v.chatReabierto) {
      cerrado.value = true
      mensajes.value = []
    } else {
      mensajes.value = await api.chat.mensajes(id)
      cerrado.value = false
    }
    error.value = null
  } catch (e) {
    if (e instanceof ApiError && e.codigo === 'no_permitido') cerrado.value = true
    else error.value = mensajeDe(e)
  } finally {
    cargando.value = false
    enCurso = false
    if (otraVez) {
      otraVez = false
      void cargar()
    }
  }
}
const quitar = api.tiempoReal.escuchar((e) => {
  if (e.tipo === 'cambio') void cargar()
})
onUnmounted(quitar)
void cargar()

const soy = computed(() => vista.value?.soy ?? 'cliente')
const otro = computed(() => {
  const v = vista.value
  if (!v) return null
  return v.soy === 'cliente' ? v.prestador : v.cliente
})
const reabierto = computed(() => !!vista.value?.chatReabierto)
const titulo = computed(() => (otro.value ? nombreCorto(otro.value.nombre) : reabierto.value ? 'Chat del reclamo' : 'Chat'))
const rutaServicio = computed(() => (soy.value === 'cliente' ? `/c/servicio/${id}` : `/p/servicio/${id}`))
const puedeEscribir = computed(() => !cerrado.value && (!!vista.value?.puede.chatear || reabierto.value))

// Al llegar mensajes nuevos, baja al final.
watch(
  () => mensajes.value.length,
  async () => {
    await nextTick()
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })
  },
)

// ---------- enviar ----------
const texto = ref('')
const enviando = ref(false)
const RAPIDAS = ['Ya voy', 'Estoy afuera', '¿Dónde estás?', 'Gracias']

async function enviar(m: { texto?: string; foto?: string; punto?: Punto }) {
  if (!puedeEscribir.value || enviando.value) return false
  enviando.value = true
  try {
    const nuevo = await api.chat.enviar(id, m)
    if (!mensajes.value.some((x) => x.id === nuevo.id)) mensajes.value = [...mensajes.value, nuevo]
    return true
  } catch (e) {
    if (e instanceof ApiError && e.codigo === 'no_permitido') cerrado.value = true
    else toasts.error(mensajeDe(e))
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
  await enviar({ foto: fotoDeEjemplo('Foto del chat') })
}
function alTocarFoto() {
  if (esDev) hojaFoto.value = true
  else void adjuntarFoto()
}

// ---------- ubicación ----------
const hojaUbicacion = ref(false)
const puntoUbicacion = ref<Punto | null>(null)
function abrirUbicacion() {
  const v = vista.value
  if (!v) return
  puntoUbicacion.value = (v.soy === 'prestador' ? posicionPrestador(v, ahora.value) : undefined) ?? v.servicio.origen.punto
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

// ---------- ver foto en grande ----------
const fotoAbierta = ref<MensajeChat | null>(null)
const hojaVerFoto = computed({
  get: () => fotoAbierta.value !== null,
  set: (v) => {
    if (!v) fotoAbierta.value = null
  },
})
function abrirFoto(m: MensajeChat) {
  fotoAbierta.value = m
}

// ---------- precio (CU-19) ----------
const respondiendo = ref(false)
async function responderPrecio(acepta: boolean) {
  respondiendo.value = true
  try {
    vista.value = await api.servicios.responderPrecio(id, acepta)
    // Con tarifa base, decir que no mantiene al domiciliario y la base.
    const sigue = !acepta && vista.value.servicio.estado !== 'buscando'
    toasts.mostrar(acepta ? 'Aceptaste el precio' : sigue ? 'Sigue la tarifa base' : 'Buscamos otro domiciliario')
    if (!acepta && !sigue) await router.replace(rutaServicio.value)
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    respondiendo.value = false
  }
}

const ESTADO_PRECIO = {
  propuesto: { texto: 'Esperando respuesta', tono: 'alerta' },
  aceptado: { texto: 'Aceptado', tono: 'exito' },
  rechazado: { texto: 'No aceptado', tono: 'neutro' },
} as const
</script>

<template>
  <UiTopBar :titulo="titulo" :atras="rutaServicio">
    <template v-if="vista?.puede.llamar && !cerrado" #derecha>
      <button
        class="flex size-11 items-center justify-center rounded-full text-marca-600 active:bg-marca-50"
        :aria-label="`Llamar a ${titulo}`"
        @click="router.push(`/servicio/${id}/llamada`)"
      >
        <Phone class="size-5" />
      </button>
    </template>
  </UiTopBar>

  <main v-if="cargando" class="flex flex-col gap-3 p-4">
    <UiSkeleton alto="3rem" class="w-2/3" />
    <UiSkeleton alto="3rem" class="ml-auto w-1/2" />
    <UiSkeleton alto="3rem" class="w-3/5" />
  </main>

  <UiEmptyState v-else-if="cerrado" :icono="MessageCircleOff" titulo="Este chat se cerró al terminar el servicio">
    <UiButton variante="secundario" @click="router.replace(rutaServicio)">Ver el servicio</UiButton>
  </UiEmptyState>

  <UiEmptyState v-else-if="error && !vista" :icono="AlertTriangle" titulo="No pudimos cargar el chat" :texto="error">
    <UiButton @click="cargar">Reintentar</UiButton>
  </UiEmptyState>

  <main v-else class="flex flex-col gap-2 px-3 pt-3 pb-44" aria-live="polite">
    <!-- CU-31 -->
    <p v-if="reabierto" class="sticky top-16 z-10 flex items-start gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900 shadow-sm ring-1 ring-sky-200" role="status">
      <Headset class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <span>Atención al cliente reabrió este chat para resolver un reclamo. Cuéntale aquí lo que pasó; se cerrará cuando quede resuelto.</span>
    </p>
    <p v-if="!mensajes.length" class="py-10 text-center text-sm text-stone-500">{{ reabierto ? 'Aún no hay mensajes.' : `Escribe para coordinar con ${titulo}.` }}</p>

    <template v-for="m in mensajes" :key="m.id">
      <!-- Sistema -->
      <p v-if="m.de === 'sistema' && m.tipo !== 'precio' && !m.foto" class="mx-auto my-1 max-w-[85%] rounded-full bg-stone-200/70 px-3 py-1 text-center text-xs text-stone-600">
        {{ m.texto }} · {{ hora(m.en) }}
      </p>

      <!-- Tarjeta de precio -->
      <div v-else-if="m.tipo === 'precio' && m.precio" class="tarjeta mx-auto my-1 w-full max-w-72 p-4 text-center">
        <p class="text-sm text-stone-500">Precio propuesto</p>
        <p class="text-3xl font-extrabold">{{ dinero(m.precio.valor) }}</p>
        <div
          v-if="soy === 'cliente' && m.precio.estado === 'propuesto' && vista?.puede.responderPrecio"
          class="mt-3 grid grid-cols-2 gap-2"
        >
          <UiButton tamano="md" :deshabilitado="respondiendo" @click="responderPrecio(true)">Aceptar</UiButton>
          <UiButton tamano="md" variante="secundario" :deshabilitado="respondiendo" @click="responderPrecio(false)">No</UiButton>
        </div>
        <UiBadge v-else class="mt-2" :tono="ESTADO_PRECIO[m.precio.estado].tono">{{ ESTADO_PRECIO[m.precio.estado].texto }}</UiBadge>
        <p class="mt-1 text-xs text-stone-400">{{ hora(m.en) }}</p>
      </div>

      <!-- Foto del sistema (p. ej. factura o recibo registrados) -->
      <figure v-else-if="m.de === 'sistema' && m.foto" class="tarjeta mx-auto my-1 w-full max-w-72 overflow-hidden">
        <button type="button" class="block w-full" :aria-label="`Ver foto: ${m.texto ?? 'foto'}`" @click="abrirFoto(m)">
          <img :src="m.foto" alt="" class="max-h-64 w-full object-cover" />
        </button>
        <figcaption class="px-3 py-2 text-center">
          <span v-if="m.texto" class="block font-semibold break-words">{{ m.texto }}</span>
          <span class="text-xs text-stone-400">{{ hora(m.en) }}</span>
        </figcaption>
      </figure>

      <!-- Lista de compras (Diseños 2 y 3): cada foto y audio junto a su producto -->
      <section v-else-if="m.tipo === 'lista'" class="tarjeta w-[88%] p-3 ring-1 ring-stone-200" :class="m.de === soy ? 'self-end' : 'self-start'" aria-label="Lista de compras">
        <p class="font-bold">🛒 Lista de compras</p>
        <ol class="mt-1 divide-y divide-stone-100">
          <li v-for="(i, k) in vista?.servicio.listaCompras" :key="i.id" class="flex gap-2 py-2.5">
            <span class="w-5 shrink-0 text-right text-sm font-bold text-stone-400 tabular-nums">{{ k + 1 }}</span>
            <div class="flex min-w-0 flex-1 flex-col gap-1.5">
              <p class="font-semibold break-words">{{ i.texto }}</p>
              <DetalleProducto :producto="i" con-cantidad @foto="abrirFoto({ ...m, texto: i.texto, foto: $event })" />
            </div>
          </li>
        </ol>
        <p class="text-right text-[11px] text-stone-400">{{ hora(m.en) }}</p>
      </section>

      <!-- Burbuja -->
      <div v-else class="flex" :class="m.de === soy ? 'justify-end' : 'justify-start'">
        <div
          class="max-w-[80%] overflow-hidden rounded-2xl"
          :class="m.de === soy ? 'rounded-br-md bg-marca-500 text-white' : 'rounded-bl-md bg-white text-tinta shadow-sm'"
        >
          <button v-if="m.foto" type="button" class="block w-full" :aria-label="`Ver foto${m.texto ? `: ${m.texto}` : ''}`" @click="abrirFoto(m)">
            <img :src="m.foto" alt="" class="max-h-64 w-full object-cover" />
          </button>
          <Reproductor v-if="m.video" tipo="video" :archivo="m.video" class="rounded-none" />
          <div v-if="m.audio" class="w-64 max-w-full px-2 pt-2"><Reproductor tipo="audio" :archivo="m.audio" /></div>
          <button
            v-if="m.punto"
            type="button"
            class="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left"
            @click="verPunto = m.punto ?? null"
          >
            <MapPin class="size-5 shrink-0" aria-hidden="true" />
            <span><span class="block font-semibold">{{ m.texto ?? 'Ubicación compartida' }}</span><span class="text-xs opacity-80">Toca para verla</span></span>
          </button>
          <p v-if="m.texto && !m.punto" class="px-3 pt-2 break-words whitespace-pre-line" :class="(m.foto || m.video || m.audio) && 'font-semibold'">{{ m.texto }}</p>
          <p class="px-3 pb-1.5 text-right text-[11px]" :class="m.de === soy ? 'text-white/80' : 'text-stone-400'">{{ hora(m.en) }}</p>
        </div>
      </div>
    </template>
  </main>

  <!-- Barra inferior -->
  <div v-if="!cargando && puedeEscribir" class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 border-t border-stone-100 bg-white pt-2">
    <div v-if="!reabierto" class="flex gap-2 overflow-x-auto px-3 pb-2">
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
    <p class="mt-2 text-sm text-stone-500">Toca el mapa para ajustar el punto.</p>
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

  <UiBottomSheet v-model="hojaVerFoto" :titulo="fotoAbierta?.texto ?? 'Foto'">
    <img v-if="fotoAbierta?.foto" :src="fotoAbierta.foto" :alt="fotoAbierta.texto ?? 'Foto del chat'" class="max-h-[70dvh] w-full rounded-2xl object-contain" />
  </UiBottomSheet>
</template>
