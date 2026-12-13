<script setup lang="ts">
// CU-77 Chatear sobre un trabajo: texto, fotos y notas de voz para acordar precio, fecha y detalles.
// No es temporal como el del servicio (RN-52). El número solo se ve si cada uno lo comparte (RN-51,
// decisión 24). Lo usan el contratante (app de clientes) y el trabajador (las dos apps).
// Entrega 5: "Contraté a" (CU-82) y la tarjeta del acuerdo con terminar y calificar (CU-84). El
// trabajador ve cómo califican a quien lo contrata (decisión 25).
// V10, La Plaza (CU-101, CU-102): también es la conversación con el vendedor de una publicación del
// Mercado. Entonces no hay oficios, perfil ni "Contraté a", y arriba va PanelChatPlaza.
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Camera, ChevronRight, Flag, Handshake, Lock, Megaphone, Mic, Phone, SendHorizontal, Sparkles, Trash2, UserRound } from 'lucide-vue-next'
import { api, ApiError, mensajeDe, type NuevoMensajeTrabajo } from '@/api'
import type { MensajeTrabajo } from '@/domain/types'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import Reproductor from '@/modules/compartido/Reproductor.vue'
import { useDatos } from '@/composables/useDatos'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { fotoDeEjemplo, tomarFoto } from '@/platform/camera'
import { fecha, hora } from '@/domain/formato'
import { useNotaDeVoz } from './useNotaDeVoz'
import TarjetaAcuerdo from './TarjetaAcuerdo.vue'
import HojaContratar from './HojaContratar.vue'
import HojaDespuesDeContratar from './HojaDespuesDeContratar.vue'
import HojaReportar from './HojaReportar.vue'
import PanelChatPlaza from '@/modules/plaza/PanelChatPlaza.vue'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const toasts = useToasts()
const id = String(route.params.id)
const esDev = import.meta.env.DEV

const { datos: chat, cargando, error, cargar } = useDatos(() => api.trabajos.chat(id))
const yo = computed(() => sesion.usuario?.id)
const noDisponible = computed(() => !!error.value && !chat.value)

// Al llegar mensajes nuevos, baja al final.
watch(
  () => chat.value?.mensajes.length,
  async () => {
    await nextTick()
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })
  },
)

const RAPIDAS_CONTRATANTE = ['¿Está disponible?', '¿Cuánto cobra?', '¿Puede venir a mirar?']
const RAPIDAS_TRABAJADOR = ['¿Para cuándo lo necesita?', '¿En qué sector es?', 'Paso a mirar sin compromiso']
const RAPIDAS_COMPRADOR = ['¿Todavía lo tiene?', '¿Me lo deja en menos?', '¿Dónde lo puedo ver?']
const RAPIDAS_VENDEDOR = ['Sí, todavía lo tengo', 'Ese es el último precio', 'Ya se vendió']
const rapidas = computed(() =>
  chat.value?.plaza
    ? chat.value.soyTrabajador ? RAPIDAS_VENDEDOR : RAPIDAS_COMPRADOR
    : chat.value?.soyTrabajador ? RAPIDAS_TRABAJADOR : RAPIDAS_CONTRATANTE,
)

// ---------- enviar ----------
const texto = ref('')
const enviando = ref(false)

async function enviar(m: NuevoMensajeTrabajo | 'numero') {
  if (enviando.value) return false
  enviando.value = true
  try {
    if (m === 'numero') await api.trabajos.compartirNumero(id)
    else await api.trabajos.enviar(id, m)
    await cargar()
    return true
  } catch (e) {
    toasts.error(mensajeDe(e))
    if (e instanceof ApiError && e.codigo === 'no_permitido') await cargar()
    return false
  } finally {
    enviando.value = false
  }
}

async function enviarTexto() {
  const t = texto.value.trim()
  if (t && (await enviar({ texto: t }))) texto.value = ''
}

// Foto
const hojaFoto = ref(false)
async function adjuntarFoto() {
  hojaFoto.value = false
  const f = await tomarFoto()
  if (f) await enviar({ foto: f })
}
async function fotoSimulada() {
  hojaFoto.value = false
  await enviar({ foto: fotoDeEjemplo('Trabajo') })
}
function alTocarFoto() {
  if (esDev) hojaFoto.value = true
  else void adjuntarFoto()
}

// Nota de voz
const hojaVoz = ref(false)
const voz = useNotaDeVoz((audio) => enviar({ audio }))
function alTocarVoz() {
  if (esDev) hojaVoz.value = true
  else void voz.empezar()
}
function grabarDeVerdad() {
  hojaVoz.value = false
  void voz.empezar()
}
function vozSimulada() {
  hojaVoz.value = false
  void voz.simular()
}

// Número (RN-51): se confirma, porque es decisión de cada uno.
const hojaNumero = ref(false)
async function compartirNumero() {
  hojaNumero.value = false
  if (await enviar('numero')) toasts.exito('Compartiste tu número en este chat')
}

// Foto en grande
const fotoAbierta = ref<MensajeTrabajo | null>(null)
const hojaVerFoto = computed({ get: () => !!fotoAbierta.value, set: (v) => !v && (fotoAbierta.value = null) })

/** Fecha antes del primer mensaje de cada día. */
function cambiaDia(i: number): boolean {
  const ms = chat.value?.mensajes ?? []
  return i === 0 || fecha(ms[i]!.en) !== fecha(ms[i - 1]!.en)
}

const volver = computed(() => (chat.value?.plaza ? '/plaza/mensajes' : sesion.prestador ? '/trabajos/chats' : true))

// ---------- Entrega 5: acuerdo ----------
const hojaContratar = ref(false)
const hojaReportar = ref(false)
const acuerdoDe = (m: MensajeTrabajo) => chat.value?.acuerdos.find((a) => a.id === m.acuerdoId)
const tipoPublicacion = computed(() => chat.value?.publicacion?.tipo)

// Al confirmarse un acuerdo, el cliente que contrató ve una sola vez "¿Necesitas algo más?".
const hojaDespues = ref(false)
const VISTO = 'domiapp:despues-contratar:'
watch(
  () => chat.value?.acuerdos.filter((a) => !a.soyTrabajador && a.estado === 'confirmado').map((a) => a.id) ?? [],
  (ids) => {
    if (!sesion.cliente) return
    const nuevo = ids.find((x) => !localStorage.getItem(VISTO + x))
    if (!nuevo) return
    localStorage.setItem(VISTO + nuevo, '1')
    hojaDespues.value = true
  },
)
</script>

<template>
  <UiTopBar :atras="volver" :titulo="chat?.otro.nombre ?? 'Chat'">
    <template v-if="chat" #derecha>
      <!-- CU-86 / CU-77 3a: cierra el chat para los dos -->
      <button
        v-if="chat.abierto"
        type="button"
        class="flex size-11 items-center justify-center rounded-full text-stone-500 active:bg-stone-100"
        aria-label="Reportar este chat"
        @click="hojaReportar = true"
      >
        <Flag class="size-5" aria-hidden="true" />
      </button>
      <button
        v-if="!chat.soyTrabajador && !chat.plaza"
        type="button"
        class="flex size-11 items-center justify-center rounded-full text-marca-600 active:bg-marca-50"
        aria-label="Ver su perfil"
        @click="router.push({ name: 'c-trabajador', params: { id: chat.otro.id } })"
      >
        <UserRound class="size-5" aria-hidden="true" />
      </button>
    </template>
  </UiTopBar>

  <main v-if="cargando" class="flex flex-col gap-3 p-4">
    <UiSkeleton alto="3rem" class="w-2/3" />
    <UiSkeleton alto="3rem" class="ml-auto w-1/2" />
  </main>

  <UiEmptyState v-else-if="noDisponible" :icono="Lock" titulo="Este chat no está disponible" :texto="error ?? undefined">
    <UiButton variante="secundario" @click="router.replace({ name: 'trabajos-chats' })">Ver mis chats</UiButton>
  </UiEmptyState>

  <template v-else-if="chat">
    <PanelChatPlaza v-if="chat.plaza" :chat="chat" @cambio="cargar" />
    <!-- CU-80: el chat que empezó con "Me interesa" lleva a la publicación -->
    <RouterLink
      v-if="chat.publicacion"
      :to="{ name: 'trabajos-publicacion', params: { id: chat.publicacion.id } }"
      class="flex min-h-11 items-center gap-2 border-b border-stone-100 bg-white px-4 py-2 text-sm text-stone-600 active:bg-stone-50"
    >
      <Megaphone class="size-4 shrink-0 text-marca-600" aria-hidden="true" />
      <span class="min-w-0 flex-1 truncate">{{ chat.soyTrabajador ? 'Te interesó la publicación de' : 'Por tu publicación de' }} <span class="font-semibold">{{ chat.publicacion.oficio }}</span></span>
      <ChevronRight class="size-4 shrink-0" aria-hidden="true" />
    </RouterLink>
    <p v-else-if="chat.oficios.length" class="border-b border-stone-100 bg-white px-4 py-2 text-sm text-stone-600">
      {{ chat.soyTrabajador ? 'Te escribe por tu perfil de' : 'Trabajador' }}: <span class="font-semibold">{{ chat.oficios.join(', ') }}</span>
    </p>

    <!-- Decisión 25: el trabajador ve cómo califican a quien lo contrata -->
    <p v-if="chat.soyTrabajador && !chat.plaza" class="border-b border-stone-100 bg-white px-4 py-2 text-xs text-stone-500">
      <template v-if="chat.calificacionContratante">
        Como contratante: <span class="font-semibold text-stone-700">{{ chat.calificacionContratante.pagoPct }} %</span> pagó lo acordado ·
        <span class="font-semibold text-stone-700">{{ chat.calificacionContratante.tratoPct }} %</span> respetó el trato ({{ chat.calificacionContratante.total === 1 ? '1 trabajo' : `${chat.calificacionContratante.total} trabajos` }})
      </template>
      <template v-else>Todavía nadie lo ha calificado como contratante.</template>
    </p>

    <!-- CU-82: "Contraté a" -->
    <div v-if="chat.puedeContratar" class="flex items-center gap-3 border-b border-stone-100 bg-marca-50/60 px-4 py-2">
      <p class="min-w-0 flex-1 text-sm text-stone-700">¿Ya acordaron el trabajo?</p>
      <UiButton tamano="sm" @click="hojaContratar = true"><Handshake class="size-4" aria-hidden="true" />Contraté a {{ chat.otro.nombre.split(' ')[0] }}</UiButton>
    </div>

    <main class="flex flex-col gap-2 px-3 pt-3" :class="chat.abierto ? 'pb-44' : 'pb-28'" aria-live="polite">
      <template v-for="(m, i) in chat.mensajes" :key="m.id">
        <p v-if="cambiaDia(i)" class="my-1 text-center text-xs font-medium text-stone-400">{{ fecha(m.en) }}</p>

        <!-- Sistema (RN-62) -->
        <p v-if="m.de === 'sistema'" class="mx-auto my-1 max-w-[90%] rounded-2xl bg-stone-200/70 px-3 py-2 text-center text-xs text-stone-600">{{ m.texto }}</p>

        <!-- CU-82: tarjeta del acuerdo, con su estado actual -->
        <div v-else-if="m.tipo === 'acuerdo' && acuerdoDe(m)" class="my-1">
          <TarjetaAcuerdo :a="acuerdoDe(m)!" @cambio="cargar" />
          <p class="mt-1 text-center text-[11px] text-stone-400">{{ m.de === yo ? 'Tocaste' : `${chat.otro.nombre} tocó` }} «{{ m.texto }}» · {{ hora(m.en) }}</p>
        </div>

        <!-- RN-51: tarjeta con el número -->
        <div v-else-if="m.tipo === 'numero'" class="flex" :class="m.de === yo ? 'justify-end' : 'justify-start'">
          <div class="tarjeta w-64 max-w-[85%] p-3 ring-1 ring-stone-200">
            <p class="flex items-center gap-2 text-sm text-stone-500"><Phone class="size-4" aria-hidden="true" />{{ m.de === yo ? 'Compartiste tu número' : `Número de ${chat.otro.nombre}` }}</p>
            <p class="mt-1 text-lg font-bold tabular-nums">{{ m.texto?.replace('Mi número es ', '') }}</p>
            <a v-if="m.de !== yo && m.numero" :href="`tel:+57${m.numero}`" class="mt-2 flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-marca-50 font-semibold text-marca-700 ring-1 ring-marca-200">
              <Phone class="size-4" aria-hidden="true" />Llamar
            </a>
            <p class="mt-1 text-right text-[11px] text-stone-400">{{ hora(m.en) }}</p>
          </div>
        </div>

        <!-- Burbuja -->
        <div v-else class="flex" :class="m.de === yo ? 'justify-end' : 'justify-start'">
          <div class="max-w-[80%] overflow-hidden rounded-2xl" :class="m.de === yo ? 'rounded-br-md bg-marca-500 text-white' : 'rounded-bl-md bg-white text-tinta shadow-sm'">
            <button v-if="m.foto" type="button" class="block w-full" aria-label="Ver foto" @click="fotoAbierta = m">
              <img :src="m.foto" alt="" class="max-h-64 w-full object-cover" />
            </button>
            <div v-if="m.audio" class="w-64 max-w-full px-2 pt-2"><Reproductor tipo="audio" :archivo="m.audio" :etiqueta="`Nota de voz de ${m.audio.segundos} segundos`" /></div>
            <p v-if="m.texto" class="px-3 pt-2 break-words whitespace-pre-line">{{ m.texto }}</p>
            <p class="px-3 pb-1.5 text-right text-[11px]" :class="m.de === yo ? 'text-white/80' : 'text-stone-400'">{{ hora(m.en) }}</p>
          </div>
        </div>
      </template>
    </main>

    <!-- Cerrado: queda en el historial (RN-52, CU-77 3a) -->
    <div v-if="!chat.abierto" class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 border-t border-stone-100 bg-white p-4">
      <p class="flex items-start gap-2 text-sm text-stone-600" role="status"><Lock class="mt-0.5 size-4 shrink-0" aria-hidden="true" />{{ chat.motivoCerrado }}</p>
    </div>

    <!-- Barra inferior -->
    <div v-else class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 border-t border-stone-100 bg-white pt-2">
      <div v-if="!voz.grabando.value" class="flex gap-2 overflow-x-auto px-3 pb-2">
        <button
          v-if="!chat.compartiNumero"
          type="button"
          class="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-marca-50 px-4 text-sm font-semibold text-marca-700 ring-1 ring-marca-200"
          :disabled="enviando"
          @click="hojaNumero = true"
        >
          <Phone class="size-4" aria-hidden="true" />Compartir mi número
        </button>
        <button
          v-for="r in rapidas"
          :key="r"
          type="button"
          class="min-h-11 shrink-0 rounded-full bg-stone-100 px-4 text-sm font-medium active:bg-stone-200"
          :disabled="enviando"
          @click="enviar({ texto: r })"
        >
          {{ r }}
        </button>
      </div>

      <div v-if="voz.grabando.value" class="flex items-center gap-2 px-3 pb-2" role="status">
        <span class="size-3 animate-pulse rounded-full bg-peligro motion-reduce:animate-none" aria-hidden="true" />
        <span class="flex-1 font-semibold tabular-nums">Grabando {{ voz.tiempo.value }}</span>
        <button type="button" class="flex size-11 items-center justify-center rounded-full text-stone-600 active:bg-stone-100" aria-label="Cancelar la nota de voz" @click="voz.cancelar()">
          <Trash2 class="size-5" aria-hidden="true" />
        </button>
        <button type="button" class="flex size-11 items-center justify-center rounded-full bg-marca-500 text-white" aria-label="Enviar la nota de voz" @click="voz.terminar()">
          <SendHorizontal class="size-5" aria-hidden="true" />
        </button>
      </div>

      <form v-else class="flex items-center gap-1 px-2 pb-2" @submit.prevent="enviarTexto">
        <button type="button" class="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-600 active:bg-stone-100" aria-label="Enviar foto" :disabled="enviando" @click="alTocarFoto">
          <Camera class="size-6" aria-hidden="true" />
        </button>
        <button type="button" class="flex size-11 shrink-0 items-center justify-center rounded-full text-stone-600 active:bg-stone-100" aria-label="Grabar nota de voz" :disabled="enviando || voz.preparando.value" @click="alTocarVoz">
          <Mic class="size-6" aria-hidden="true" />
        </button>
        <input
          v-model="texto"
          type="text"
          enterkeyhint="send"
          placeholder="Escribe un mensaje"
          aria-label="Mensaje"
          maxlength="1000"
          class="min-h-11 min-w-0 flex-1 rounded-full bg-stone-100 px-4 text-base outline-none focus:bg-white focus:ring-1 focus:ring-marca-400"
        />
        <button type="submit" class="flex size-11 shrink-0 items-center justify-center rounded-full bg-marca-500 text-white disabled:opacity-50" aria-label="Enviar" :disabled="!texto.trim() || enviando">
          <SendHorizontal class="size-5" aria-hidden="true" />
        </button>
      </form>
    </div>
  </template>

  <UiBottomSheet v-model="hojaFoto" titulo="Enviar foto">
    <div class="flex flex-col gap-2">
      <UiButton bloque @click="adjuntarFoto"><Camera class="size-5" aria-hidden="true" /> Tomar o elegir foto</UiButton>
      <UiButton bloque variante="secundario" @click="fotoSimulada"><Sparkles class="size-5" aria-hidden="true" /> Usar foto simulada</UiButton>
    </div>
  </UiBottomSheet>

  <UiBottomSheet v-model="hojaVoz" titulo="Nota de voz">
    <div class="flex flex-col gap-2">
      <UiButton bloque @click="grabarDeVerdad"><Mic class="size-5" aria-hidden="true" /> Grabar con el micrófono</UiButton>
      <UiButton bloque variante="secundario" @click="vozSimulada"><Sparkles class="size-5" aria-hidden="true" /> Usar audio simulado</UiButton>
    </div>
  </UiBottomSheet>

  <UiBottomSheet v-model="hojaNumero" titulo="¿Compartir tu número?">
    <p class="text-stone-600">{{ chat?.otro.nombre }} lo verá en este chat y podrá llamarte. Nadie más lo ve.</p>
    <UiButton bloque class="mt-5" :cargando="enviando" @click="compartirNumero">Compartir mi número</UiButton>
    <UiButton bloque variante="fantasma" class="mt-2" @click="hojaNumero = false">Ahora no</UiButton>
  </UiBottomSheet>

  <HojaContratar v-if="chat" v-model="hojaContratar" :chat-id="id" :nombre="chat.otro.nombre" :tipo="tipoPublicacion" @listo="cargar" />
  <HojaDespuesDeContratar v-if="chat" v-model="hojaDespues" :nombre="chat.otro.nombre" />
  <HojaReportar v-model="hojaReportar" :objetivo="{ tipo: 'chat', id }" @listo="cargar" />

  <UiBottomSheet v-model="hojaVerFoto" titulo="Foto">
    <img v-if="fotoAbierta?.foto" :src="fotoAbierta.foto" alt="Foto del chat" class="max-h-[70dvh] w-full rounded-2xl object-contain" />
  </UiBottomSheet>
</template>
