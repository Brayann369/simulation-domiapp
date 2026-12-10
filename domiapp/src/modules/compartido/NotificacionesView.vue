<script setup lang="ts">
// V8: centro de notificaciones (cliente y prestador) con preferencias de sonido y vibración.
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { AlertTriangle, BellOff, CheckCheck, Volume2, Vibrate } from 'lucide-vue-next'
import { api, mensajeDe, type Notificacion, type PreferenciasNotificacion } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiButton from '@/design/UiButton.vue'
import { useDatos } from '@/composables/useDatos'
import { useAhora } from '@/composables/useAhora'
import { useToasts } from '@/stores/toasts'
import { haceCuanto } from '@/domain/formato'
import { iconoNotificacion } from './moderacion'

const router = useRouter()
const toasts = useToasts()
const ahora = useAhora(30_000)
const { datos, cargando, error, cargar, reintentar } = useDatos(() => api.notificaciones.listar())

const lista = computed(() => [...(datos.value ?? [])].sort((a, b) => b.en - a.en))
const sinLeer = computed(() => lista.value.filter((n) => !n.leida).length)

function marcarLocal(ids?: string[]) {
  if (!datos.value) return
  datos.value = datos.value.map((n) => (!ids || ids.includes(n.id) ? { ...n, leida: true } : n))
}

async function abrir(n: Notificacion) {
  if (!n.leida) {
    marcarLocal([n.id])
    api.notificaciones.marcarLeidas([n.id]).catch(() => void cargar())
  }
  if (n.ir && router.hasRoute(n.ir.name)) await router.push({ name: n.ir.name, params: n.ir.params ?? {} })
}

const marcando = ref(false)
async function marcarTodas() {
  marcando.value = true
  try {
    await api.notificaciones.marcarLeidas()
    marcarLocal()
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    marcando.value = false
  }
}

// ---------- preferencias ----------
const prefs = ref<PreferenciasNotificacion | null>(null)
const guardando = ref(false)
onMounted(async () => {
  try {
    prefs.value = await api.notificaciones.preferencias()
  } catch {
    prefs.value = null
  }
})
async function alternar(clave: keyof PreferenciasNotificacion) {
  if (!prefs.value || guardando.value) return
  const antes = prefs.value
  const nuevas = { ...antes, [clave]: !antes[clave] }
  prefs.value = nuevas
  guardando.value = true
  try {
    await api.notificaciones.guardarPreferencias(nuevas)
  } catch (e) {
    prefs.value = antes
    toasts.error(mensajeDe(e))
  } finally {
    guardando.value = false
  }
}
const PREFERENCIAS = [
  { clave: 'sonido', titulo: 'Sonido', texto: 'Un tono cuando llega algo importante', icono: Volume2 },
  { clave: 'vibracion', titulo: 'Vibración', texto: 'El celular vibra con cada aviso', icono: Vibrate },
] as const
</script>

<template>
  <UiTopBar titulo="Notificaciones" :atras="true" />
  <main class="flex min-w-0 flex-col gap-4 p-4 pb-10">
    <!-- Preferencias -->
    <section v-if="prefs" class="tarjeta divide-y divide-stone-100 overflow-hidden" aria-label="Preferencias de avisos">
      <button
        v-for="p in PREFERENCIAS"
        :key="p.clave"
        type="button"
        role="switch"
        :aria-checked="prefs[p.clave]"
        :disabled="guardando"
        class="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left active:bg-stone-50 disabled:opacity-70"
        @click="alternar(p.clave)"
      >
        <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-700">
          <component :is="p.icono" class="size-5" aria-hidden="true" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block font-medium">{{ p.titulo }}</span>
          <span class="block text-sm text-stone-500">{{ p.texto }}</span>
        </span>
        <span class="h-7 w-12 shrink-0 rounded-full p-1 transition" :class="prefs[p.clave] ? 'bg-exito' : 'bg-stone-300'" aria-hidden="true">
          <span class="block size-5 rounded-full bg-white shadow transition" :class="prefs[p.clave] && 'translate-x-5'" />
        </span>
      </button>
    </section>

    <div class="flex items-center justify-between gap-2">
      <h2 class="text-lg font-extrabold">
        Recientes<span v-if="sinLeer" class="ml-1 text-sm font-semibold text-marca-600">· {{ sinLeer }} sin leer</span>
      </h2>
      <UiButton v-if="sinLeer" variante="fantasma" tamano="md" :cargando="marcando" @click="marcarTodas">
        <CheckCheck class="size-5" aria-hidden="true" />Marcar todas
      </UiButton>
    </div>

    <template v-if="cargando">
      <UiSkeleton v-for="i in 4" :key="i" alto="4.5rem" />
    </template>

    <UiEmptyState v-else-if="error && !datos" :icono="AlertTriangle" titulo="No pudimos cargar tus notificaciones" :texto="error">
      <UiButton @click="reintentar">Reintentar</UiButton>
    </UiEmptyState>

    <UiEmptyState v-else-if="!lista.length" :icono="BellOff" titulo="No tienes notificaciones" texto="Aquí verás los avisos de tus servicios, pedidos y cuenta." />

    <ul v-else class="tarjeta divide-y divide-stone-100 overflow-hidden">
      <li v-for="n in lista" :key="n.id">
        <button
          type="button"
          class="flex min-h-16 w-full items-start gap-3 px-4 py-3 text-left active:bg-stone-50"
          :class="!n.leida && 'bg-marca-50/60'"
          :aria-label="`${n.leida ? '' : 'Sin leer. '}${n.titulo}. ${n.texto}`"
          @click="abrir(n)"
        >
          <span class="flex size-10 shrink-0 items-center justify-center rounded-xl" :class="iconoNotificacion(n.tipo).clase">
            <component :is="iconoNotificacion(n.tipo).icono" class="size-5" aria-hidden="true" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="flex items-start justify-between gap-2">
              <span class="min-w-0 break-words" :class="n.leida ? 'font-medium' : 'font-bold'">{{ n.titulo }}</span>
              <span class="shrink-0 pt-0.5 text-xs text-stone-500">{{ haceCuanto(n.en, ahora) }}</span>
            </span>
            <span class="block text-sm break-words" :class="n.leida ? 'text-stone-500' : 'text-stone-700'">{{ n.texto }}</span>
          </span>
          <span v-if="!n.leida" class="mt-2 size-2.5 shrink-0 rounded-full bg-marca-500" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </main>
</template>
