<script setup lang="ts">
// V10: fotos que se pasan deslizando (scroll-snap), con puntos que dicen cuál se ve. Sin `hover`.
import { ref } from 'vue'
import UiImagen from './UiImagen.vue'

const props = withDefaults(defineProps<{ fotos: { src: string; alt?: string }[]; proporcion?: string }>(), { proporcion: '4 / 3' })
const pista = ref<HTMLDivElement>()
const actual = ref(0)

function alDesplazar() {
  const el = pista.value
  if (!el || !el.clientWidth) return
  actual.value = Math.round(el.scrollLeft / el.clientWidth)
}
function ir(i: number) {
  const el = pista.value
  if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' })
}
</script>

<template>
  <div class="relative overflow-hidden rounded-2xl bg-stone-100" role="region" aria-roledescription="carrusel" :aria-label="`${props.fotos.length} fotos`">
    <div ref="pista" class="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]" :style="{ aspectRatio: proporcion }" @scroll.passive="alDesplazar">
      <div
        v-for="(f, i) in fotos"
        :key="i"
        class="h-full w-full shrink-0 snap-center"
        role="group"
        aria-roledescription="foto"
        :aria-label="`Foto ${i + 1} de ${fotos.length}`"
      >
        <UiImagen :src="f.src" :alt="f.alt" ajuste="contener" />
      </div>
    </div>
    <div v-if="fotos.length > 1" class="absolute inset-x-0 bottom-2 flex justify-center gap-1">
      <button
        v-for="(_, i) in fotos"
        :key="i"
        type="button"
        class="grid size-6 place-items-center"
        :aria-label="`Ver la foto ${i + 1}`"
        :aria-current="actual === i ? 'true' : undefined"
        @click="ir(i)"
      >
        <span class="block size-2 rounded-full shadow" :class="actual === i ? 'bg-white' : 'bg-white/50'" />
      </button>
    </div>
  </div>
</template>
