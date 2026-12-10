<script setup lang="ts">
import { ref } from 'vue'
import { Camera, ImagePlus, RefreshCw, Sparkles } from 'lucide-vue-next'
import { fotoDeEjemplo, tomarFoto, type Lente } from '@/platform/camera'

const props = withDefaults(
  defineProps<{ etiqueta: string; ayuda?: string; lente?: Lente; redonda?: boolean; error?: string | null }>(),
  { lente: 'trasera' },
)
const foto = defineModel<string | undefined>()
const cargando = ref(false)

async function elegir() {
  cargando.value = true
  try {
    const f = await tomarFoto(props.lente)
    if (f) foto.value = f
  } finally {
    cargando.value = false
  }
}

/** Atajo de desarrollo: foto simulada sin abrir la cámara. */
function usarEjemplo() {
  foto.value = fotoDeEjemplo(props.etiqueta)
}
const esDev = import.meta.env.DEV
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <p class="text-sm font-medium text-stone-700">{{ etiqueta }}</p>
    <button
      type="button"
      class="group relative flex items-center justify-center overflow-hidden bg-stone-100 ring-1 transition active:scale-[0.99]"
      :class="[
        redonda ? 'mx-auto size-32 rounded-full' : 'h-36 w-full rounded-2xl',
        error ? 'ring-rose-300' : foto ? 'ring-emerald-300' : 'ring-stone-200 ring-dashed',
      ]"
      :aria-label="foto ? `Cambiar ${etiqueta}` : `Tomar ${etiqueta}`"
      :disabled="cargando"
      @click="elegir"
    >
      <img v-if="foto" :src="foto" alt="" class="absolute inset-0 h-full w-full object-cover" />
      <div v-if="foto" aria-hidden="true" class="absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs text-white">
        <RefreshCw class="size-3.5" aria-hidden="true" /> Cambiar
      </div>
      <div v-else aria-hidden="true" class="flex flex-col items-center gap-1 text-stone-500">
        <Camera v-if="lente === 'frontal'" class="size-8" aria-hidden="true" />
        <ImagePlus v-else class="size-8" aria-hidden="true" />
        <span class="text-sm font-medium">Tomar foto</span>
      </div>
    </button>
    <p v-if="error || ayuda" class="text-sm" :class="error ? 'text-peligro' : 'text-stone-500'">{{ error || ayuda }}</p>
    <button v-if="esDev && !foto" type="button" class="inline-flex items-center gap-1 self-start text-xs font-medium text-sky-700" @click="usarEjemplo">
      <Sparkles class="size-3.5" aria-hidden="true" /> Usar foto simulada
    </button>
  </div>
</template>
