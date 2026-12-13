<script setup lang="ts">
// V10 (P13, CU-103): hoja de denuncia de una publicación o un comentario. Motivo de la lista y detalle
// opcional. Una denuncia por persona (RN-78); con 3 de personas distintas se oculta sola (RN-77).
import { ref, watch } from 'vue'
import { api, type TipoObjetivoModeracion } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import { useAccion } from '@/composables/useAccion'
import { CONFIG } from '@/domain/config'
import { MOTIVOS_DENUNCIA_PLAZA } from '@/domain/rules/plaza/denuncias'
import type { MotivoDenunciaPlaza } from '@/domain/types'
import { useToasts } from '@/stores/toasts'
import { MOTIVO_DENUNCIA } from './textos'

const props = defineProps<{ tipo: TipoObjetivoModeracion; objetivoId: string }>()
const abierta = defineModel<boolean>({ default: false })
const emit = defineEmits<{ denunciado: [oculto: boolean] }>()

const motivo = ref<MotivoDenunciaPlaza | null>(null)
const detalle = ref('')
const intento = ref(false)
const toasts = useToasts()
const accion = useAccion()

watch(abierta, (v) => {
  if (!v) return
  motivo.value = null
  detalle.value = ''
  intento.value = false
  accion.error.value = null
})

async function enviar() {
  intento.value = true
  if (!motivo.value) return
  const r = await accion.ejecutar(() => api.plaza.denunciar({ tipoObjetivo: props.tipo, objetivoId: props.objetivoId, motivo: motivo.value!, detalle: detalle.value }))
  if (!r) return
  abierta.value = false
  const lo = props.tipo === 'publicacion' ? 'la' : 'lo'
  toasts.exito(r.oculto ? `Gracias. ${lo === 'la' ? 'La' : 'Lo'} ocultamos mientras un moderador ${lo} revisa` : `Gracias. Un moderador ${lo} revisará`)
  emit('denunciado', r.oculto)
}
</script>

<template>
  <UiBottomSheet v-model="abierta" :titulo="tipo === 'publicacion' ? 'Denunciar publicación' : 'Denunciar comentario'">
    <form class="flex flex-col gap-4" novalidate @submit.prevent="enviar">
      <fieldset class="flex flex-col gap-1">
        <legend class="mb-2 text-sm font-medium text-stone-700">Elige el motivo</legend>
        <label
          v-for="m in MOTIVOS_DENUNCIA_PLAZA"
          :key="m"
          class="flex min-h-11 items-center gap-3 rounded-xl px-2 text-base"
          :class="motivo === m ? 'bg-marca-50 font-semibold' : ''"
        >
          <input v-model="motivo" type="radio" name="motivo-denuncia" :value="m" class="size-5 accent-marca-600" />
          {{ MOTIVO_DENUNCIA[m] }}
        </label>
      </fieldset>
      <UiInput v-model="detalle" multilinea etiqueta="Cuéntanos más (opcional)" :maxlength="CONFIG.plaza.maxCaracteresDetalleDenuncia" />
      <p v-if="(intento && !motivo) || accion.error.value" class="text-sm text-peligro" role="alert">{{ accion.error.value || 'Elige un motivo' }}</p>
      <p class="text-xs text-stone-500">Nadie sabrá que fuiste tú. Si de verdad corres peligro, llama al 123.</p>
      <UiButton tipo="submit" bloque :cargando="accion.cargando.value">Enviar denuncia</UiButton>
    </form>
  </UiBottomSheet>
</template>
