<script setup lang="ts">
// CU-84 4a: el trabajador responde la reseña una sola vez. La respuesta sale debajo en su perfil.
import { ref } from 'vue'
import { api } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import { useAccion } from '@/composables/useAccion'

const props = defineProps<{ acuerdoId: string; resena?: string }>()
const abierto = defineModel<boolean>({ default: false })
const emit = defineEmits<{ listo: [] }>()
const MAXIMO = 300

const texto = ref('')
const { cargando, error, ejecutar } = useAccion()

async function enviar() {
  const r = await ejecutar(() => api.trabajos.responderResena(props.acuerdoId, texto.value), { exito: 'Tu respuesta ya aparece en tu perfil' })
  if (!r) return
  abierto.value = false
  emit('listo')
}
</script>

<template>
  <UiBottomSheet v-model="abierto" titulo="Responder la reseña">
    <p v-if="resena" class="rounded-2xl bg-stone-100 px-3 py-2 text-sm text-stone-700">«{{ resena }}»</p>
    <p class="mt-3 text-sm text-stone-600">Solo puedes responder una vez y no se puede cambiar.</p>
    <UiInput v-model="texto" class="mt-3" multilinea etiqueta="Tu respuesta" :maxlength="MAXIMO" placeholder="Ej.: Gracias, fue un gusto trabajar con usted." />
    <p v-if="error" class="mt-3 text-sm text-peligro" role="alert">{{ error }}</p>
    <UiButton bloque class="mt-5" :cargando="cargando" :deshabilitado="!texto.trim()" @click="enviar">Publicar respuesta</UiButton>
  </UiBottomSheet>
</template>
