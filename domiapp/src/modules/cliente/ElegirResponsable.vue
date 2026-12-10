<script setup lang="ts">
// CU-47: el cliente elige un domiciliario responsable en turno (RN-12), mejor calificados primero.
// Si no hay ninguno, lo dice y el padre no deja continuar (1a).
import { computed, ref, watch } from 'vue'
import { RefreshCw, ShieldCheck, UserRoundX } from 'lucide-vue-next'
import { api, mensajeDe, type ResponsableDisponible } from '@/api'
import UiAvatar from '@/design/UiAvatar.vue'
import UiButton from '@/design/UiButton.vue'
import UiRating from '@/design/UiRating.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useAhora } from '@/composables/useAhora'
import type { Punto } from '@/domain/types'
import { antiguedad } from '@/domain/formato'
import { distanciaTexto, nombresResponsables } from './servicio'

const props = defineProps<{
  origen: Punto
  /** Responsables que ya no se pueden elegir (p. ej. el que no aceptó). */
  excluir?: string[]
}>()
const elegido = defineModel<string | null>({ default: null })
const emit = defineEmits<{ cargado: [cantidad: number] }>()

const ahora = useAhora(60_000)
const lista = ref<ResponsableDisponible[] | null>(null)
const cargando = ref(false)
const error = ref<string | null>(null)

const visibles = computed(() => (lista.value ?? []).filter((r) => !props.excluir?.includes(r.id)))

async function cargar() {
  cargando.value = true
  error.value = null
  try {
    const r = await api.servicios.responsablesDisponibles(props.origen)
    for (const x of r) nombresResponsables.set(x.id, x.nombre)
    lista.value = r
    if (elegido.value && !visibles.value.some((x) => x.id === elegido.value)) elegido.value = null
  } catch (e) {
    error.value = mensajeDe(e)
    lista.value = null
  } finally {
    cargando.value = false
    emit('cargado', visibles.value.length)
  }
}
watch(() => [props.origen.lat, props.origen.lng], cargar, { immediate: true })

defineExpose({ cargar })
</script>

<template>
  <div class="flex flex-col gap-3">
    <template v-if="cargando && !lista">
      <UiSkeleton v-for="i in 3" :key="i" alto="5.5rem" />
    </template>

    <div v-else-if="error" class="tarjeta flex flex-col gap-3 p-4">
      <p class="text-sm text-peligro" role="alert">{{ error }}</p>
      <UiButton variante="secundario" tamano="md" @click="cargar">Reintentar</UiButton>
    </div>

    <div v-else-if="!visibles.length" class="tarjeta flex flex-col items-center gap-2 p-5 text-center" role="status">
      <UserRoundX class="size-10 text-stone-400" aria-hidden="true" />
      <p class="font-bold">No hay domiciliarios responsables en turno ahora</p>
      <p class="text-sm text-stone-500">Por seguridad este servicio solo lo hacen responsables. Intenta en unos minutos.</p>
      <UiButton variante="secundario" tamano="md" :cargando="cargando" class="mt-1" @click="cargar">
        <RefreshCw class="size-4" aria-hidden="true" /> Buscar de nuevo
      </UiButton>
    </div>

    <template v-else>
      <fieldset class="flex flex-col gap-2">
        <legend class="sr-only">Domiciliarios responsables en turno</legend>
        <label
          v-for="r in visibles"
          :key="r.id"
          class="tarjeta flex min-h-20 cursor-pointer items-center gap-3 p-3 ring-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-marca-400"
          :class="elegido === r.id ? 'ring-marca-500' : 'ring-transparent'"
        >
          <input v-model="elegido" type="radio" name="responsable" :value="r.id" class="sr-only" />
          <UiAvatar :nombre="r.nombre" :foto="r.foto" :tamano="52" />
          <span class="min-w-0 flex-1">
            <span class="flex items-center gap-1.5">
              <span class="truncate font-bold">{{ r.nombre }}</span>
              <ShieldCheck class="size-4 shrink-0 text-exito" aria-label="Responsable" />
            </span>
            <span class="flex flex-wrap items-center gap-x-2 text-sm text-stone-500">
              <UiRating :valor="r.calificacion" />
              <span>{{ r.totalServicios }} servicios</span>
            </span>
            <span class="block text-sm text-stone-500">{{ antiguedad(r.desde, ahora) }} en DomiApp · a {{ distanciaTexto(r.distanciaM) }}</span>
          </span>
          <span
            class="flex size-6 shrink-0 items-center justify-center rounded-full ring-2"
            :class="elegido === r.id ? 'bg-marca-500 ring-marca-500' : 'ring-stone-300'"
            aria-hidden="true"
          >
            <span v-if="elegido === r.id" class="size-2.5 rounded-full bg-white" />
          </span>
        </label>
      </fieldset>
      <button type="button" class="inline-flex min-h-11 items-center gap-1.5 self-start px-1 text-sm font-medium text-marca-700" :disabled="cargando" @click="cargar">
        <RefreshCw class="size-4" :class="cargando && 'animate-spin'" aria-hidden="true" /> Actualizar lista
      </button>
    </template>
  </div>
</template>
