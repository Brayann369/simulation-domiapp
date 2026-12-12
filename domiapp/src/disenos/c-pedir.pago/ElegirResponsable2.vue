<script setup lang="ts">
// Diseño 2 de pago: los responsables en turno con foto; al tocar uno se abre su perfil y desde ahí se elige.
import { computed, ref, watch } from 'vue'
import { Check, ChevronRight, RefreshCw, ShieldCheck, UserRoundX } from 'lucide-vue-next'
import { api, mensajeDe, type ResponsableDisponible } from '@/api'
import UiAvatar from '@/design/UiAvatar.vue'
import UiButton from '@/design/UiButton.vue'
import UiRating from '@/design/UiRating.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import type { Punto } from '@/domain/types'
import { distanciaTexto } from '@/modules/cliente/servicio'
import PerfilResponsable2 from './PerfilResponsable2.vue'

const props = defineProps<{ origen: Punto }>()
const elegido = defineModel<ResponsableDisponible | null>({ default: null })

const lista = ref<ResponsableDisponible[] | null>(null)
const cargando = ref(false)
const error = ref<string | null>(null)

async function cargar() {
  cargando.value = true
  error.value = null
  try {
    lista.value = await api.servicios.responsablesDisponibles(props.origen)
    if (elegido.value && !lista.value.some((x) => x.id === elegido.value!.id)) elegido.value = null
  } catch (e) {
    error.value = mensajeDe(e)
  } finally {
    cargando.value = false
  }
}
watch(() => [props.origen.lat, props.origen.lng], cargar, { immediate: true })

const viendo = ref<ResponsableDisponible | null>(null)
const hoja = ref(false)
function ver(r: ResponsableDisponible) {
  viendo.value = r
  hoja.value = true
}
function elegir() {
  elegido.value = viendo.value
  hoja.value = false
}
const elegidoId = computed(() => elegido.value?.id)
</script>

<template>
  <div class="flex flex-col gap-3">
    <template v-if="cargando && !lista">
      <UiSkeleton v-for="i in 3" :key="i" alto="5.5rem" />
    </template>

    <div v-else-if="error && !lista" class="tarjeta flex flex-col gap-3 p-4">
      <p class="text-sm text-peligro" role="alert">{{ error }}</p>
      <UiButton variante="secundario" tamano="md" @click="cargar">Reintentar</UiButton>
    </div>

    <div v-else-if="!lista?.length" class="tarjeta flex flex-col items-center gap-2 p-5 text-center" role="status">
      <UserRoundX class="size-10 text-stone-400" aria-hidden="true" />
      <p class="font-bold">No hay domiciliarios responsables en turno ahora</p>
      <p class="text-sm text-stone-500">Por seguridad este servicio solo lo hacen responsables. Intenta en unos minutos.</p>
      <UiButton variante="secundario" tamano="md" :cargando="cargando" class="mt-1" @click="cargar">
        <RefreshCw class="size-4" aria-hidden="true" /> Buscar de nuevo
      </UiButton>
    </div>

    <template v-else>
      <p class="text-sm text-stone-600">Toca a uno para ver su perfil y sus comentarios.</p>
      <ul class="flex flex-col gap-2">
        <li v-for="r in lista" :key="r.id">
          <button
            type="button"
            class="tarjeta flex min-h-20 w-full items-center gap-3 p-3 text-left ring-2"
            :class="elegidoId === r.id ? 'ring-marca-500' : 'ring-transparent'"
            :aria-label="`Ver el perfil de ${r.nombre}${elegidoId === r.id ? ', elegido' : ''}`"
            @click="ver(r)"
          >
            <span class="relative shrink-0">
              <UiAvatar :nombre="r.nombre" :foto="r.foto" :tamano="56" />
              <span v-if="elegidoId === r.id" class="absolute -right-1 -bottom-1 flex size-6 items-center justify-center rounded-full bg-marca-500 text-white ring-2 ring-white">
                <Check class="size-4" aria-hidden="true" />
              </span>
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-center gap-1.5">
                <span class="truncate font-bold">{{ r.nombre }}</span>
                <ShieldCheck class="size-4 shrink-0 text-exito" aria-hidden="true" />
              </span>
              <span class="flex flex-wrap items-center gap-x-2 text-sm text-stone-500">
                <UiRating :valor="r.calificacion" />
                <span>{{ r.totalServicios.toLocaleString('es-CO') }} servicios</span>
              </span>
              <span class="block text-sm text-stone-500">A {{ distanciaTexto(r.distanciaM) }}</span>
            </span>
            <span class="flex shrink-0 items-center text-sm font-semibold text-marca-700">
              {{ elegidoId === r.id ? 'Elegido' : 'Ver' }}<ChevronRight class="size-5" aria-hidden="true" />
            </span>
          </button>
        </li>
      </ul>
      <button type="button" class="inline-flex min-h-11 items-center gap-1.5 self-start px-1 text-sm font-medium text-marca-700" :disabled="cargando" @click="cargar">
        <RefreshCw class="size-4" :class="cargando && 'animate-spin'" aria-hidden="true" /> Actualizar lista
      </button>
    </template>

    <PerfilResponsable2 v-model="hoja" :responsable="viendo" :elegido="!!viendo && viendo.id === elegidoId" @elegir="elegir" />
  </div>
</template>
