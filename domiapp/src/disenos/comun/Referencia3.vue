<script setup lang="ts">
// Diseño 3: cuatro botones redondos (nota, foto, video, audio); los usados quedan marcados.
import { computed, ref } from 'vue'
import { Camera, Check, LoaderCircle, Mic, NotebookPen, Square, Trash2, Video } from 'lucide-vue-next'
import UiInput from '@/design/UiInput.vue'
import { CONFIG } from '@/domain/config'
import type { Referencia } from '@/domain/types'
import Reproductor from '@/modules/compartido/Reproductor.vue'
import Simular from './Simular.vue'
import { grabandoAhora, useReferencia } from './useReferencia'

const props = withDefaults(defineProps<{ titulo: string; ejemplo?: string; conTexto?: boolean; conVideo?: boolean }>(), {
  ejemplo: 'Ej. Casa verde de dos pisos, al lado de la tienda',
  conTexto: true,
  conVideo: true,
})
const referencia = defineModel<Referencia | undefined>()
const r = useReferencia(referencia, () => props.titulo)
const { texto, ocupado, grabando, tiempo } = r

type Boton = 'nota' | 'foto' | 'video' | 'audio'
const ICONO = { nota: NotebookPen, foto: Camera, video: Video, audio: Mic }
const NOMBRE = { nota: 'Nota', foto: 'Foto', video: 'Video', audio: 'Audio' }
const botones = computed(() => (['nota', 'foto', 'video', 'audio'] as const).filter((b) => (b === 'nota' ? props.conTexto : b !== 'video' || props.conVideo)))
const notaAbierta = ref(false)
const verNota = computed(() => props.conTexto && (notaAbierta.value || !!texto.value))
const listo = (b: Boton) => (b === 'nota' ? !!texto.value.trim() : !!referencia.value?.[b])
const faltan = computed(() => botones.value.filter((b): b is Exclude<Boton, 'nota'> => b !== 'nota' && !listo(b)))

function tocar(b: Boton) {
  if (b === 'nota') notaAbierta.value = true
  else if (b === 'audio' && grabando.value) void r.terminar()
  else void r[b]()
}
const QUITAR = 'flex size-11 shrink-0 items-center justify-center rounded-full text-peligro active:bg-rose-50'
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex justify-around gap-1">
      <button
        v-for="b in botones"
        :key="b"
        type="button"
        class="flex min-w-16 flex-col items-center gap-1.5 text-sm font-semibold text-noche disabled:opacity-40"
        :aria-label="b === 'audio' && grabando ? 'Terminar grabación' : listo(b) ? `Cambiar ${b}` : `Agregar ${b}`"
        :disabled="!!ocupado || (grabandoAhora && !(b === 'audio' && grabando))"
        @click="tocar(b)"
      >
        <span
          class="relative flex size-14 items-center justify-center rounded-full transition"
          :class="b === 'audio' && grabando ? 'animate-pulse bg-peligro text-white' : listo(b) ? 'bg-noche text-turquesa' : 'bg-marca-100 text-marca-700'"
        >
          <LoaderCircle v-if="ocupado === b" class="size-6 animate-spin" aria-hidden="true" />
          <Square v-else-if="b === 'audio' && grabando" class="size-5 fill-current" aria-hidden="true" />
          <component :is="ICONO[b]" v-else class="size-6" aria-hidden="true" />
          <span v-if="listo(b)" class="absolute -top-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full bg-turquesa text-noche ring-2 ring-white"><Check class="size-3" aria-hidden="true" /></span>
        </span>
        {{ b === 'audio' && grabando ? tiempo : NOMBRE[b] }}
      </button>
    </div>
    <p v-if="grabando" class="flex items-center justify-center gap-2 text-sm text-stone-600" role="status">
      Grabando, hasta {{ CONFIG.referencia.audioSeg }} segundos.
      <button type="button" class="min-h-11 px-1 font-medium underline" @click="r.cancelar">Descartar</button>
    </p>
    <Simular :medios="grabando ? [] : faltan" :ocupado="!!ocupado" class="justify-center" @usar="r.simular[$event]()" />

    <UiInput v-if="verNota" v-model="texto" etiqueta="Nota para llegar" :placeholder="ejemplo" multilinea :maxlength="CONFIG.referencia.maximoTexto" />
    <div v-if="referencia?.foto" class="relative">
      <img :src="referencia.foto" :alt="`Foto: ${titulo}`" class="h-40 w-full rounded-2xl object-cover" />
      <button type="button" :class="QUITAR" class="absolute top-2 right-2 bg-white shadow" aria-label="Quitar foto" @click="r.quitar('foto')"><Trash2 class="size-5" aria-hidden="true" /></button>
    </div>
    <div v-if="referencia?.video" class="flex items-center gap-1">
      <Reproductor tipo="video" :archivo="referencia.video" :etiqueta="`Video: ${titulo}`" class="min-w-0 flex-1" />
      <button type="button" :class="QUITAR" aria-label="Quitar video" @click="r.quitar('video')"><Trash2 class="size-5" aria-hidden="true" /></button>
    </div>
    <div v-if="referencia?.audio" class="flex items-center gap-1">
      <Reproductor tipo="audio" :archivo="referencia.audio" :etiqueta="`Audio: ${titulo}`" class="flex-1" />
      <button type="button" :class="QUITAR" aria-label="Quitar audio" @click="r.quitar('audio')"><Trash2 class="size-5" aria-hidden="true" /></button>
    </div>
  </div>
</template>
