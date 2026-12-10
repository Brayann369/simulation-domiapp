<script setup lang="ts">
// V8: línea de tiempo de un servicio para el cliente (hora y texto legible, sin datos del prestador: RN-23).
import { computed, ref } from 'vue'
import type { EventoServicio } from '@/domain/types'
import { hora } from '@/domain/formato'
import UiButton from '@/design/UiButton.vue'
import { lineaDeTiempo } from '@/modules/compartido/moderacion'

const props = defineProps<{ eventos: EventoServicio[] }>()
const MAX = 8
const todos = ref(false)
const items = computed(() => lineaDeTiempo(props.eventos))
const visibles = computed(() => (todos.value || items.value.length <= MAX ? items.value : items.value.slice(-MAX)))
const PUNTO = { marca: 'bg-marca-500', exito: 'bg-exito', neutro: 'bg-stone-400', peligro: 'bg-peligro', alerta: 'bg-alerta', info: 'bg-sky-500' } as const
</script>

<template>
  <section v-if="items.length" class="tarjeta p-4" aria-labelledby="titulo-linea">
    <h3 id="titulo-linea" class="mb-3 font-bold">Cómo fue tu servicio</h3>
    <UiButton v-if="items.length > MAX && !todos" variante="fantasma" tamano="md" class="mb-1 -ml-2" @click="todos = true">
      Ver los {{ items.length }} pasos
    </UiButton>
    <ol class="relative flex flex-col">
      <li v-for="(it, i) in visibles" :key="i" class="relative flex gap-3 pb-3 last:pb-0">
        <span class="flex w-16 shrink-0 justify-end pt-px text-xs text-stone-500 tabular-nums">{{ hora(it.en) }}</span>
        <span class="relative flex w-3 shrink-0 justify-center" aria-hidden="true">
          <span class="mt-1 size-2.5 rounded-full" :class="PUNTO[it.tono]" />
          <span v-if="i < visibles.length - 1" class="absolute top-4 -bottom-3 w-px bg-stone-200" />
        </span>
        <span class="min-w-0 flex-1 text-sm break-words">{{ it.texto }}</span>
      </li>
    </ol>
  </section>
</template>
