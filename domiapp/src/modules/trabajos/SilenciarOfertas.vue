<script setup lang="ts">
// RN-57: el trabajador puede silenciar las recomendaciones (deja de recibir avisos de ofertas; las
// sigue viendo en "Ofertas para mí"). Se recibe como máximo 5 al día.
import { ref } from 'vue'
import { BellOff, BellRing } from 'lucide-vue-next'
import { api } from '@/api'
import { useAccion } from '@/composables/useAccion'

const props = defineProps<{ silenciado: boolean; recibidasHoy?: number; maximoDia?: number }>()
const { cargando, ejecutar } = useAccion()
const local = ref<boolean | null>(null)

async function cambiar() {
  const silenciar = !(local.value ?? props.silenciado)
  local.value = silenciar
  await ejecutar(() => api.trabajos.silenciarRecomendaciones(silenciar), { exito: silenciar ? 'No te enviaremos avisos de ofertas' : 'Te avisamos de las ofertas para ti', toastError: true })
  local.value = null
}
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="!(local ?? silenciado)"
    :disabled="cargando"
    class="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left active:bg-stone-50"
    @click="cambiar"
  >
    <component :is="(local ?? silenciado) ? BellOff : BellRing" class="size-5 shrink-0 text-marca-600" aria-hidden="true" />
    <span class="min-w-0 flex-1">
      <span class="block font-semibold">Avisos de ofertas</span>
      <span class="block text-sm text-stone-500">
        {{ (local ?? silenciado) ? 'Silenciados' : maximoDia ? `Hoy: ${recibidasHoy ?? 0} de ${maximoDia}` : `Máximo 5 al día` }}
      </span>
    </span>
    <span class="relative h-7 w-12 shrink-0 rounded-full transition" :class="(local ?? silenciado) ? 'bg-stone-300' : 'bg-marca-500'" aria-hidden="true">
      <span class="absolute top-1 size-5 rounded-full bg-white shadow transition-all" :class="(local ?? silenciado) ? 'left-1' : 'left-6'" />
    </span>
  </button>
</template>
