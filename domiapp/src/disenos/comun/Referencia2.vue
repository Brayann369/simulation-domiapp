<script setup lang="ts">
// Diseño 2: botones de foto, video y audio en fila, y debajo lo que se va agregando.
import { computed } from 'vue'
import { Camera, CircleStop, LoaderCircle, Mic, Trash2, Video } from 'lucide-vue-next'
import UiInput from '@/design/UiInput.vue'
import { CONFIG } from '@/domain/config'
import type { Referencia } from '@/domain/types'
import Reproductor from '@/modules/compartido/Reproductor.vue'
import Simular from './Simular.vue'
import { grabandoAhora, useReferencia } from './useReferencia'

const props = withDefaults(
  defineProps<{ titulo: string; etiquetaTexto?: string; ejemplo?: string; conTexto?: boolean; conFoto?: boolean; conVideo?: boolean }>(),
  { etiquetaTexto: 'Referencia', ejemplo: 'Ej. Casa verde de dos pisos, al lado de la tienda', conTexto: true, conFoto: true, conVideo: true },
)
const referencia = defineModel<Referencia | undefined>()
const r = useReferencia(referencia, () => props.titulo)
const { texto, ocupado, grabando, tiempo } = r

const BOTONES = { foto: { texto: 'Foto', icono: Camera }, video: { texto: 'Video', icono: Video }, audio: { texto: 'Audio', icono: Mic } }
const medios = computed(() => (['foto', 'video', 'audio'] as const).filter((m) => (m === 'foto' ? props.conFoto : m !== 'video' || props.conVideo)))
const faltan = computed(() => medios.value.filter((m) => !referencia.value?.[m]))
const QUITAR = 'flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-2 text-sm font-medium text-peligro'
</script>

<template>
  <div class="flex flex-col gap-3">
    <UiInput v-if="conTexto" v-model="texto" :etiqueta="etiquetaTexto" :placeholder="ejemplo" multilinea :maxlength="CONFIG.referencia.maximoTexto" />

    <div v-if="grabando" class="flex items-center gap-3 rounded-2xl bg-rose-50 p-3 ring-1 ring-rose-200" role="status">
      <span class="size-3 animate-pulse rounded-full bg-peligro" aria-hidden="true" />
      <span class="flex-1 font-semibold">Grabando {{ tiempo }} <span class="block text-sm font-normal text-stone-600">Hasta {{ CONFIG.referencia.audioSeg }} s</span></span>
      <button type="button" class="min-h-11 px-2 text-sm font-medium text-stone-600" @click="r.cancelar">Descartar</button>
      <button type="button" class="flex min-h-11 items-center gap-1.5 rounded-xl bg-peligro px-3 font-semibold text-white" @click="r.terminar"><CircleStop class="size-5" aria-hidden="true" /> Listo</button>
    </div>
    <div v-else-if="faltan.length" class="grid gap-2" :style="{ gridTemplateColumns: `repeat(${faltan.length}, minmax(0, 1fr))` }">
      <button
        v-for="m in faltan"
        :key="m"
        type="button"
        class="flex min-h-18 flex-col items-center justify-center gap-1 rounded-2xl bg-white text-sm font-semibold text-stone-700 ring-1 ring-stone-200 active:bg-stone-100 disabled:opacity-50"
        :aria-label="`Agregar ${m}`"
        :disabled="!!ocupado || grabandoAhora"
        @click="r[m]()"
      >
        <LoaderCircle v-if="ocupado === m" class="size-6 animate-spin text-marca-500" aria-hidden="true" />
        <component :is="BOTONES[m].icono" v-else class="size-6 text-marca-500" aria-hidden="true" />
        {{ BOTONES[m].texto }}
      </button>
    </div>
    <Simular :medios="grabando ? [] : faltan" :ocupado="!!ocupado" @usar="r.simular[$event]()" />

    <div v-if="referencia?.foto" class="flex items-center gap-3">
      <img :src="referencia.foto" :alt="`Foto: ${titulo}`" class="h-20 w-28 rounded-xl object-cover" />
      <span class="flex-1 text-sm">Foto</span>
      <button type="button" :class="QUITAR" aria-label="Quitar foto" @click="r.quitar('foto')"><Trash2 class="size-4" aria-hidden="true" /> Quitar</button>
    </div>
    <div v-if="referencia?.video" class="flex flex-col gap-1">
      <Reproductor tipo="video" :archivo="referencia.video" :etiqueta="`Video: ${titulo}`" />
      <button type="button" :class="QUITAR" class="self-end" aria-label="Quitar video" @click="r.quitar('video')"><Trash2 class="size-4" aria-hidden="true" /> Quitar</button>
    </div>
    <div v-if="referencia?.audio" class="flex items-center gap-1">
      <Reproductor tipo="audio" :archivo="referencia.audio" :etiqueta="`Audio: ${titulo}`" class="flex-1" />
      <button type="button" :class="QUITAR" aria-label="Quitar audio" @click="r.quitar('audio')"><Trash2 class="size-4" aria-hidden="true" /> Quitar</button>
    </div>
  </div>
</template>
