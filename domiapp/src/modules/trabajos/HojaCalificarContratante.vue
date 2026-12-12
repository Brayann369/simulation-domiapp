<script setup lang="ts">
// CU-84 paso 4 (RN-61, decisión 25): el trabajador dice si le pagaron lo acordado y si respetaron el
// trato. Solo lo ven otros trabajadores, como porcentajes, antes de aceptar un trabajo.
import { computed, ref, watch } from 'vue'
import { ThumbsDown, ThumbsUp } from 'lucide-vue-next'
import { api } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import { useAccion } from '@/composables/useAccion'

const props = defineProps<{ acuerdoId: string; nombre: string }>()
const abierto = defineModel<boolean>({ default: false })
const emit = defineEmits<{ listo: [] }>()

const pago = ref<boolean | null>(null)
const trato = ref<boolean | null>(null)
const { cargando, error, ejecutar } = useAccion()

watch(abierto, (v) => {
  if (v) error.value = null
})

const preguntas = computed(() => [
  { id: 'pago', texto: '¿Te pagó lo acordado?', valor: pago },
  { id: 'trato', texto: '¿Respetó lo que acordaron (horario, trabajo, trato)?', valor: trato },
])
const completo = computed(() => pago.value !== null && trato.value !== null)

async function enviar() {
  if (pago.value === null || trato.value === null) return
  const datos = { pagoLoAcordado: pago.value, respetoElTrato: trato.value }
  const r = await ejecutar(() => api.trabajos.calificarUsuario(props.acuerdoId, datos), { exito: 'Gracias: así otros trabajadores saben con quién trabajan' })
  if (!r) return
  abierto.value = false
  emit('listo')
}
</script>

<template>
  <UiBottomSheet v-model="abierto" :titulo="`¿Cómo te fue con ${nombre}?`">
    <p class="text-sm text-stone-600">Solo lo ven otros trabajadores. {{ nombre }} no sabrá qué respondiste.</p>
    <div class="mt-4 flex flex-col gap-4">
      <fieldset v-for="q in preguntas" :key="q.id">
        <legend class="mb-2 font-medium">{{ q.texto }}</legend>
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            :aria-pressed="q.valor.value === true"
            class="flex min-h-12 items-center justify-center gap-2 rounded-2xl font-semibold ring-1"
            :class="q.valor.value === true ? 'bg-exito/10 text-exito ring-exito' : 'bg-white text-stone-700 ring-stone-200'"
            @click="q.valor.value = true"
          >
            <ThumbsUp class="size-5" aria-hidden="true" />Sí
          </button>
          <button
            type="button"
            :aria-pressed="q.valor.value === false"
            class="flex min-h-12 items-center justify-center gap-2 rounded-2xl font-semibold ring-1"
            :class="q.valor.value === false ? 'bg-peligro/10 text-peligro ring-peligro' : 'bg-white text-stone-700 ring-stone-200'"
            @click="q.valor.value = false"
          >
            <ThumbsDown class="size-5" aria-hidden="true" />No
          </button>
        </div>
      </fieldset>
      <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
      <UiButton bloque :cargando="cargando" :deshabilitado="!completo" @click="enviar">Enviar</UiButton>
    </div>
  </UiBottomSheet>
</template>
