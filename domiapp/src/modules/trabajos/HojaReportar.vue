<script setup lang="ts">
// CU-86 Reportar una publicación, un perfil o un chat. Con 3 reportes de personas distintas lo
// reportado se oculta hasta que DomiApp lo revise (RN-63); un reporte desde el chat lo cierra para
// los dos (CU-77 3a).
import { computed, ref, watch } from 'vue'
import { api, type ObjetivoReporte } from '@/api'
import type { MotivoReporte } from '@/domain/types'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import { NOMBRE_MOTIVO_REPORTE } from '@/domain/rules/reportes'
import { useAccion } from '@/composables/useAccion'

const props = defineProps<{ objetivo: ObjetivoReporte }>()
const abierto = defineModel<boolean>({ default: false })
const emit = defineEmits<{ listo: [] }>()
const MAXIMO = 300

const motivo = ref<MotivoReporte | null>(null)
const texto = ref('')
const { cargando, error, ejecutar } = useAccion()

watch(abierto, (v) => {
  if (v) {
    motivo.value = null
    texto.value = ''
    error.value = null
  }
})

const titulo = computed(() => ({ publicacion: 'Reportar publicación', perfil: 'Reportar perfil', chat: 'Reportar este chat' })[props.objetivo.tipo])
const motivos = Object.entries(NOMBRE_MOTIVO_REPORTE) as [MotivoReporte, string][]
const completo = computed(() => motivo.value !== null && (motivo.value !== 'otro' || texto.value.trim().length > 0))

async function enviar() {
  if (!motivo.value) return
  const m = motivo.value
  const r = await ejecutar(() => api.trabajos.reportar(props.objetivo, m, texto.value.trim() || undefined).then(() => true), {
    exito: props.objetivo.tipo === 'chat' ? 'Cerramos el chat. Gracias por avisarnos' : 'Gracias por avisarnos. Lo vamos a revisar',
  })
  if (!r) return
  abierto.value = false
  emit('listo')
}
</script>

<template>
  <UiBottomSheet v-model="abierto" :titulo="titulo">
    <p v-if="objetivo.tipo === 'chat'" class="rounded-2xl bg-amber-50 p-3 text-sm text-amber-950">El chat se cierra para los dos y nadie podrá escribir más. DomiApp lo revisa.</p>
    <p v-else class="text-sm text-stone-600">Nadie sabrá que fuiste tú. Si varias personas lo reportan, lo ocultamos mientras lo revisamos.</p>
    <fieldset class="mt-4">
      <legend class="mb-2 font-medium">¿Qué pasó?</legend>
      <div class="flex flex-col gap-2" role="radiogroup">
        <button
          v-for="[id, nombre] in motivos"
          :key="id"
          type="button"
          role="radio"
          :aria-checked="motivo === id"
          class="flex min-h-12 items-center gap-3 rounded-2xl px-4 text-left ring-1"
          :class="motivo === id ? 'bg-marca-50 font-semibold text-marca-800 ring-marca-300' : 'bg-white text-stone-700 ring-stone-200'"
          @click="motivo = id"
        >
          <span class="size-4 shrink-0 rounded-full ring-2" :class="motivo === id ? 'bg-marca-500 ring-marca-500' : 'ring-stone-300'" aria-hidden="true" />{{ nombre }}
        </button>
      </div>
    </fieldset>
    <UiInput v-model="texto" class="mt-4" multilinea :etiqueta="motivo === 'otro' ? 'Cuéntanos qué pasó' : 'Detalles (opcional)'" :maxlength="MAXIMO" />
    <p v-if="error" class="mt-3 text-sm text-peligro" role="alert">{{ error }}</p>
    <UiButton bloque variante="peligro" class="mt-5" :cargando="cargando" :deshabilitado="!completo" @click="enviar">Enviar reporte</UiButton>
  </UiBottomSheet>
</template>
