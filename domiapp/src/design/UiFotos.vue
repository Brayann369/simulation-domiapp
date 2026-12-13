<script setup lang="ts">
// V10: hasta `maximo` fotos con cámara o galería. Cada foto se comprime en el teléfono (lado mayor y
// miniatura) y se guarda como archivo en IndexedDB (`platform/archivos.ts`); el modelo solo tiene
// las referencias, que son lo que viaja a la API.
import { computed, ref } from 'vue'
import { Camera, Images, Loader2, Sparkles, X } from 'lucide-vue-next'
import { comprimirBlob, ErrorMedio, elegirImagenes, fotoDeEjemploArchivo, type OrigenFoto } from '@/platform/camera'
import { guardarArchivo } from '@/platform/archivos'
import UiImagen from './UiImagen.vue'

export interface FotoGuardada {
  ref: string
  refMiniatura: string
  ancho: number
  alto: number
}

const props = withDefaults(
  defineProps<{ etiqueta: string; maximo: number; ladoMax: number; ladoMiniatura: number; calidad?: number; ayuda?: string; error?: string | null }>(),
  { calidad: 0.75 },
)
const fotos = defineModel<FotoGuardada[]>({ default: () => [] })
const procesando = ref(false)
const fallo = ref<string | null>(null)
const quedan = computed(() => props.maximo - fotos.value.length)
const esDev = import.meta.env.DEV

async function guardar(archivos: Blob[]) {
  if (!archivos.length) return
  procesando.value = true
  fallo.value = null
  try {
    const nuevas: FotoGuardada[] = []
    for (const a of archivos.slice(0, quedan.value)) {
      const grande = await comprimirBlob(a, props.ladoMax, props.calidad)
      const mini = await comprimirBlob(a, props.ladoMiniatura, props.calidad)
      const [ref, refMiniatura] = await Promise.all([guardarArchivo(grande.blob), guardarArchivo(mini.blob)])
      nuevas.push({ ref, refMiniatura, ancho: grande.ancho, alto: grande.alto })
    }
    fotos.value = [...fotos.value, ...nuevas].slice(0, props.maximo)
  } catch (e) {
    fallo.value = e instanceof ErrorMedio ? e.message : 'No pudimos guardar esa foto. Prueba con otra'
  } finally {
    procesando.value = false
  }
}

async function elegir(origen: OrigenFoto) {
  await guardar(await elegirImagenes(origen, quedan.value))
}

/** Atajo de desarrollo: foto simulada sin abrir la cámara. */
async function usarEjemplo() {
  await guardar([await fotoDeEjemploArchivo(`${props.etiqueta} ${fotos.value.length + 1}`)])
}

function quitar(i: number) {
  fotos.value = fotos.value.filter((_, k) => k !== i)
}
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <p class="text-sm font-medium text-stone-700">{{ etiqueta }} <span class="font-normal text-stone-500">({{ fotos.length }} de {{ maximo }})</span></p>
    <ul v-if="fotos.length" class="flex flex-wrap gap-2" :aria-label="etiqueta">
      <li v-for="(f, i) in fotos" :key="f.ref" class="relative size-20 overflow-hidden rounded-xl ring-1 ring-stone-200">
        <UiImagen :src="f.refMiniatura" :alt="`Foto ${i + 1}`" />
        <button
          type="button"
          class="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-tinta/80 text-white"
          :aria-label="`Quitar la foto ${i + 1}`"
          @click="quitar(i)"
        >
          <X class="size-4" aria-hidden="true" />
        </button>
      </li>
    </ul>
    <div v-if="quedan > 0" class="grid grid-cols-2 gap-2">
      <button
        type="button"
        class="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-stone-100 px-3 text-sm font-semibold text-stone-700 ring-1 ring-stone-200 active:bg-stone-200 disabled:opacity-60"
        :disabled="procesando"
        @click="elegir('camara')"
      >
        <Camera class="size-5" aria-hidden="true" /> Cámara
      </button>
      <button
        type="button"
        class="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-stone-100 px-3 text-sm font-semibold text-stone-700 ring-1 ring-stone-200 active:bg-stone-200 disabled:opacity-60"
        :disabled="procesando"
        @click="elegir('galeria')"
      >
        <Images class="size-5" aria-hidden="true" /> Galería
      </button>
    </div>
    <p v-if="procesando" class="flex items-center gap-1.5 text-sm text-stone-500" role="status">
      <Loader2 class="size-4 animate-spin" aria-hidden="true" /> Preparando la foto…
    </p>
    <p v-if="fallo || error || ayuda" class="text-sm" :class="fallo || error ? 'text-peligro' : 'text-stone-500'" :role="fallo || error ? 'alert' : undefined">
      {{ fallo || error || ayuda }}
    </p>
    <button v-if="esDev && quedan > 0" type="button" class="inline-flex items-center gap-1 self-start text-xs font-medium text-sky-700" :disabled="procesando" @click="usarEjemplo">
      <Sparkles class="size-3.5" aria-hidden="true" /> Usar foto simulada
    </button>
  </div>
</template>
