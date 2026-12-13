<script setup lang="ts">
// V10: pinta una imagen guardada como archivo (IndexedDB, `platform/archivos.ts`) o una URL fija.
// Si el archivo ya no está, muestra un recuadro gris con un ícono.
import { onBeforeUnmount, ref, watch } from 'vue'
import { ImageOff } from 'lucide-vue-next'
import { urlDe } from '@/platform/archivos'

const props = withDefaults(defineProps<{ src: string; alt?: string; ajuste?: 'cubrir' | 'contener' }>(), { alt: '', ajuste: 'cubrir' })
const url = ref<string | null>(null)
const falta = ref(false)
let liberar: (() => void) | null = null

function soltar() {
  liberar?.()
  liberar = null
  url.value = null
}
watch(
  () => props.src,
  async (src) => {
    soltar()
    falta.value = false
    const r = await urlDe(src)
    if (src !== props.src) return r?.liberar()
    if (r) {
      url.value = r.url
      liberar = r.liberar
    } else falta.value = true
  },
  { immediate: true },
)
onBeforeUnmount(soltar)
</script>

<template>
  <img v-if="url" :src="url" :alt="alt" class="h-full w-full" :class="ajuste === 'cubrir' ? 'object-cover' : 'object-contain'" draggable="false" />
  <div v-else class="grid h-full w-full place-items-center bg-stone-100 text-stone-400" :role="alt ? 'img' : undefined" :aria-label="alt || undefined">
    <ImageOff v-if="falta" class="size-6" aria-hidden="true" />
  </div>
</template>
