<script setup lang="ts">
// CU-53 / CU-54: hoja inferior para calificar al otro al terminar el servicio.
// a='prestador': estrellas por atención, recorrido y presentación + comentario (CU-53).
// a='cliente': estrellas + comentario (CU-54). Llama a api.servicios.calificarPrestador/calificarCliente
// y emite 'listo' al guardar o al tocar "Ahora no".
import { computed, reactive, ref, watch } from 'vue'
import { Star } from 'lucide-vue-next'
import { api, mensajeDe } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import { useToasts } from '@/stores/toasts'

const props = defineProps<{ servicioId: string; a: 'prestador' | 'cliente'; nombre: string }>()
const abierto = defineModel<boolean>({ required: true })
const emit = defineEmits<{ listo: [] }>()
const toasts = useToasts()

type Aspecto = 'atencion' | 'recorrido' | 'presentacion' | 'general'
const notas = reactive<Record<Aspecto, number>>({ atencion: 0, recorrido: 0, presentacion: 0, general: 0 })
const comentario = ref('')
const enviando = ref(false)
const error = ref<string | null>(null)

const filas = computed<{ id: Aspecto; etiqueta: string }[]>(() =>
  props.a === 'prestador'
    ? [
        { id: 'atencion', etiqueta: 'Atención' },
        { id: 'recorrido', etiqueta: 'Recorrido' },
        { id: 'presentacion', etiqueta: 'Presentación' },
      ]
    : [{ id: 'general', etiqueta: '¿Cómo te fue?' }],
)
const completo = computed(() => filas.value.every((f) => notas[f.id] > 0))

watch(abierto, (v) => {
  if (v) error.value = null
})

async function enviar() {
  if (!completo.value) return
  enviando.value = true
  error.value = null
  try {
    const texto = comentario.value.trim() || undefined
    if (props.a === 'prestador') {
      const aspectos = { atencion: notas.atencion, recorrido: notas.recorrido, presentacion: notas.presentacion }
      const estrellas = Math.round((aspectos.atencion + aspectos.recorrido + aspectos.presentacion) / 3)
      await api.servicios.calificarPrestador(props.servicioId, { estrellas, aspectos, comentario: texto })
    } else {
      await api.servicios.calificarCliente(props.servicioId, { estrellas: notas.general, comentario: texto })
    }
    toasts.exito('¡Gracias por calificar!')
    abierto.value = false
    emit('listo')
  } catch (e) {
    error.value = mensajeDe(e)
  } finally {
    enviando.value = false
  }
}

function ahoraNo() {
  abierto.value = false
  emit('listo')
}
</script>

<template>
  <UiBottomSheet v-model="abierto" :titulo="`Califica a ${nombre}`" sin-cerrar>
    <div class="flex flex-col gap-4">
      <div v-for="f in filas" :key="f.id" role="radiogroup" :aria-label="f.etiqueta">
        <p class="mb-1 text-sm font-medium text-stone-700">{{ f.etiqueta }}</p>
        <div class="flex">
          <button
            v-for="n in 5"
            :key="n"
            type="button"
            role="radio"
            :aria-checked="notas[f.id] === n"
            :aria-label="`${n} ${n === 1 ? 'estrella' : 'estrellas'}`"
            class="flex size-12 items-center justify-center rounded-full active:bg-amber-50"
            @click="notas[f.id] = n"
          >
            <Star class="size-8 transition" :class="n <= notas[f.id] ? 'fill-amber-400 text-amber-400' : 'text-stone-300'" aria-hidden="true" />
          </button>
        </div>
      </div>

      <label class="flex flex-col gap-1.5">
        <span class="text-sm font-medium text-stone-700">Comentario (opcional)</span>
        <textarea
          v-model="comentario"
          rows="3"
          maxlength="300"
          placeholder="Cuéntanos cómo te fue"
          class="w-full resize-none rounded-2xl bg-stone-100 px-4 py-3 text-base outline-none focus:bg-white focus:ring-1 focus:ring-marca-400"
        />
      </label>

      <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
      <div class="flex flex-col gap-2">
        <UiButton bloque :cargando="enviando" :deshabilitado="!completo" @click="enviar">Enviar calificación</UiButton>
        <UiButton bloque variante="fantasma" :deshabilitado="enviando" @click="ahoraNo">Ahora no</UiButton>
      </div>
    </div>
  </UiBottomSheet>
</template>
