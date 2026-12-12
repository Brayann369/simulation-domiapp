<script setup lang="ts">
// Reproduce un video o un audio guardado en platform/archivos.ts.
import { onBeforeUnmount, ref, watch } from 'vue'
import { leerArchivo } from '@/platform/archivos'
import type { ArchivoGuardado } from '@/domain/types'

const props = defineProps<{ tipo: 'audio' | 'video'; archivo: ArchivoGuardado; etiqueta?: string }>()
const url = ref<string | null>(null)
const falta = ref(false)

function soltar() {
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = null
}
watch(
  () => props.archivo.id,
  async (id) => {
    soltar()
    falta.value = false
    const blob = await leerArchivo(id).catch(() => null)
    if (id !== props.archivo.id) return
    if (blob) url.value = URL.createObjectURL(blob)
    else falta.value = true
  },
  { immediate: true },
)
onBeforeUnmount(soltar)
</script>

<template>
  <p v-if="falta" class="text-sm text-stone-500">{{ tipo === 'audio' ? 'Este audio' : 'Este video' }} ya no está disponible.</p>
  <audio v-else-if="tipo === 'audio'" :src="url ?? undefined" controls preload="metadata" class="h-11 w-full min-w-0" :aria-label="etiqueta ?? `Audio de ${archivo.segundos} segundos`" />
  <video v-else :src="url ?? undefined" controls playsinline preload="metadata" class="max-h-64 w-full rounded-xl bg-black" :aria-label="etiqueta ?? `Video de ${archivo.segundos} segundos`" />
</template>
