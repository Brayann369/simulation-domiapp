<script setup lang="ts">
// Botón flotante (solo desarrollo), debajo del de diseños: prueba otros colores de marca en toda la app.
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Check, Package, Pipette } from 'lucide-vue-next'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiProgreso from '@/design/UiProgreso.vue'
import { COLORES } from '@/design/colores'
import { color, colorDeLista, elegirColor } from './color'

const route = useRoute()
const oculto = computed(() => !route.name || route.name === 'sim' || route.name === 'splash')
const nombre = computed(() => colorDeLista.value?.nombre ?? 'Otro')

const abierto = ref(false)
const oscurecido = ref(false)
const paletaPropia = ref(false)
watch(abierto, (si) => {
  if (!si) return
  oscurecido.value = false
  paletaPropia.value = !!document.querySelector('.tema-noche, .libreta')
})
watch(() => route.fullPath, () => (abierto.value = false))

function elegir(hex: string) {
  oscurecido.value = elegirColor(hex)
}
</script>

<template>
  <button
    v-if="!oculto"
    type="button"
    class="fixed z-40 flex h-11 w-10 items-center justify-center rounded-l-2xl bg-white/95 shadow-lg ring-1 ring-stone-300"
    style="top: calc(50% + 5.25rem); right: max(0px, calc((100vw - var(--ancho-movil)) / 2))"
    :aria-label="`Cambiar color. Estás viendo: ${nombre}`"
    @click="abierto = true"
  >
    <span class="size-6 rounded-full bg-marca-500" aria-hidden="true" />
  </button>

  <UiBottomSheet v-model="abierto" titulo="Color de la app">
    <p v-if="paletaPropia" class="mb-3 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900" role="status">
      <b>Esta pantalla tiene sus propios colores</b> y no va a cambiar. Para comparar, usa el Diseño 1 o el 2.
    </p>

    <div class="flex items-center gap-3 rounded-2xl bg-marca-50 p-3 ring-2 ring-marca-500" aria-hidden="true">
      <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-marca-100 text-marca-700"><Package class="size-6" /></span>
      <div class="min-w-0 flex-1">
        <p class="mb-2 text-sm font-bold text-marca-800">Así se ve</p>
        <UiProgreso :valor="0.6" />
      </div>
      <UiButton tamano="md" tabindex="-1" class="pointer-events-none shrink-0">Pedir</UiButton>
    </div>

    <ul class="mt-4 grid grid-cols-3 gap-2">
      <li v-for="c in COLORES" :key="c.hex">
        <button
          type="button"
          class="flex w-full flex-col items-center gap-1.5 rounded-2xl px-1 py-3 ring-2"
          :class="c.hex === color ? 'bg-stone-100 ring-tinta' : 'bg-stone-50 ring-transparent'"
          :aria-pressed="c.hex === color"
          @click="elegir(c.hex)"
        >
          <span class="flex size-9 items-center justify-center rounded-full text-white" :style="{ background: c.hex }">
            <Check v-if="c.hex === color" class="size-5" aria-hidden="true" />
          </span>
          <span class="text-sm font-semibold">{{ c.nombre }}</span>
        </button>
      </li>
    </ul>

    <label
      class="relative mt-2 flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-4 ring-2 focus-within:ring-tinta"
      :class="colorDeLista ? 'bg-stone-50 ring-transparent' : 'bg-stone-100 ring-tinta'"
    >
      <Pipette class="size-5 text-stone-500" aria-hidden="true" />
      <span class="flex-1 font-semibold">Elegir otro</span>
      <span v-if="!colorDeLista" class="size-7 rounded-full bg-marca-500" aria-hidden="true" />
      <input
        type="color"
        :value="color"
        aria-label="Elegir otro color"
        class="absolute inset-0 size-full cursor-pointer opacity-0"
        @input="elegir(($event.target as HTMLInputElement).value)"
      />
    </label>

    <p v-if="oscurecido" class="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900" role="status">
      Ese color era muy claro. Lo oscurecimos para que el texto blanco se lea.
    </p>
    <p v-else-if="colorDeLista?.nota" class="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900" role="status">{{ colorDeLista.nota }}</p>
    <p class="mt-3 text-sm text-stone-500">Los emojis y los colores de «listo», aviso y cancelar no cambian.</p>
  </UiBottomSheet>
</template>
