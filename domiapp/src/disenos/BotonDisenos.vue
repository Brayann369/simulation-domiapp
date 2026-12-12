<script setup lang="ts">
// Botón flotante (solo desarrollo), debajo del del simulador: dice qué diseño se está viendo y
// permite cambiarlo en la pantalla actual.
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Check, Palette } from 'lucide-vue-next'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import { claveDe, disenoActual, disenosDe, elegirDiseno } from './registro'

const route = useRoute()
const ruta = computed(() => claveDe(route))
const oculto = computed(() => !ruta.value || route.meta.dev || ['splash', 'no-encontrada'].includes(ruta.value))
const actual = computed(() => disenoActual(ruta.value))
const disenos = computed(() => disenosDe(ruta.value))
const abierto = ref(false)
watch(ruta, () => (abierto.value = false))

function elegir(n: number) {
  elegirDiseno(ruta.value, n)
  abierto.value = false
  window.scrollTo({ top: 0 })
}
</script>

<template>
  <button
    v-if="!oculto"
    type="button"
    class="fixed z-40 flex h-12 w-10 flex-col items-center justify-center rounded-l-2xl bg-violet-700/90 text-white shadow-lg"
    style="top: calc(50% + 1.75rem); right: max(0px, calc((100vw - var(--ancho-movil)) / 2))"
    :aria-label="`Cambiar diseño. Estás viendo el Diseño ${actual}`"
    @click="abierto = true"
  >
    <Palette class="size-4" aria-hidden="true" />
    <span class="mt-0.5 text-center text-[9px] leading-none font-bold">Diseño<br />{{ actual }}</span>
  </button>

  <UiBottomSheet v-model="abierto" titulo="Diseños de esta pantalla">
    <ul class="flex flex-col gap-2">
      <li v-for="n in disenos" :key="n">
        <button
          type="button"
          class="flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 text-left ring-2"
          :class="n === actual ? 'bg-violet-50 ring-violet-700' : 'bg-stone-50 ring-transparent'"
          :aria-pressed="n === actual"
          @click="elegir(n)"
        >
          <span class="flex-1 font-bold">Diseño {{ n }}</span>
          <span v-if="n === 1" class="text-sm text-stone-500">Original</span>
          <Check v-if="n === actual" class="size-5 text-violet-700" aria-hidden="true" />
        </button>
      </li>
    </ul>
    <p v-if="disenos.length === 1" class="mt-3 text-sm text-stone-500">Esta pantalla todavía no tiene otros diseños.</p>
  </UiBottomSheet>
</template>
