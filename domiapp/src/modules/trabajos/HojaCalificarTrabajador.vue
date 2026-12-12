<script setup lang="ts">
// CU-84 pasos 2 y 3 (RN-61): quien contrató califica al trabajador con estrellas, etiquetas
// ("Puntual", "Limpio", "Cumplió el precio") y una reseña opcional. Es pública en su perfil.
import { computed, ref, watch } from 'vue'
import { Check, Star } from 'lucide-vue-next'
import { api } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import { CONFIG } from '@/domain/config'
import { useAccion } from '@/composables/useAccion'

const props = defineProps<{ acuerdoId: string; nombre: string }>()
const abierto = defineModel<boolean>({ default: false })
const emit = defineEmits<{ listo: [] }>()
const MAXIMO = 300
const ETIQUETAS = CONFIG.trabajos.etiquetasTrabajador

const estrellas = ref(0)
const etiquetas = ref<string[]>([])
const resena = ref('')
const { cargando, error, ejecutar } = useAccion()

watch(abierto, (v) => {
  if (v) error.value = null
})

const TEXTO_ESTRELLAS = ['', 'Muy mal', 'Mal', 'Regular', 'Bien', 'Excelente']
const completo = computed(() => estrellas.value > 0)

function alternar(e: string) {
  etiquetas.value = etiquetas.value.includes(e) ? etiquetas.value.filter((x) => x !== e) : [...etiquetas.value, e]
}

async function enviar() {
  const r = await ejecutar(() => api.trabajos.calificarTrabajador(props.acuerdoId, { estrellas: estrellas.value, etiquetas: etiquetas.value, resena: resena.value.trim() || undefined }), {
    exito: '¡Gracias! Tu reseña ya aparece en su perfil',
  })
  if (!r) return
  abierto.value = false
  emit('listo')
}
</script>

<template>
  <UiBottomSheet v-model="abierto" :titulo="`Califica a ${nombre}`">
    <div class="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Estrellas">
        <div class="flex">
          <button
            v-for="n in 5"
            :key="n"
            type="button"
            role="radio"
            :aria-checked="estrellas === n"
            :aria-label="`${n} ${n === 1 ? 'estrella' : 'estrellas'}`"
            class="flex size-12 items-center justify-center rounded-full active:bg-amber-50"
            @click="estrellas = n"
          >
            <Star class="size-8 transition" :class="n <= estrellas ? 'fill-amber-400 text-amber-400' : 'text-stone-300'" aria-hidden="true" />
          </button>
        </div>
        <p class="mt-1 h-5 text-sm font-medium text-stone-600" aria-live="polite">{{ TEXTO_ESTRELLAS[estrellas] }}</p>
      </div>

      <div>
        <p class="mb-2 text-sm font-medium text-stone-700">¿Qué destacas? (opcional)</p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="e in ETIQUETAS"
            :key="e"
            type="button"
            :aria-pressed="etiquetas.includes(e)"
            class="flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium ring-1 transition"
            :class="etiquetas.includes(e) ? 'bg-marca-50 text-marca-800 ring-marca-300' : 'bg-white text-stone-700 ring-stone-200'"
            @click="alternar(e)"
          >
            <Check v-if="etiquetas.includes(e)" class="size-4" aria-hidden="true" />{{ e }}
          </button>
        </div>
      </div>

      <div>
        <UiInput v-model="resena" multilinea etiqueta="Reseña (opcional)" :maxlength="MAXIMO" placeholder="Cuéntales a otros vecinos cómo te fue" />
        <p class="mt-1 text-right text-xs text-stone-400">{{ resena.length }}/{{ MAXIMO }} · La verán en su perfil</p>
      </div>

      <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
      <UiButton bloque :cargando="cargando" :deshabilitado="!completo" @click="enviar">Enviar calificación</UiButton>
    </div>
  </UiBottomSheet>
</template>
