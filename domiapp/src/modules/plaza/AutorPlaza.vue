<script setup lang="ts">
// V10: autor de una publicación con su insignia de verificación y cuándo publicó (RN-84: nunca anónimo).
import { BadgeCheck, Store } from 'lucide-vue-next'
import type { AutorPlazaVista } from '@/api'
import UiAvatar from '@/design/UiAvatar.vue'
import { haceCuanto } from '@/domain/formato'
import { INSIGNIA, nombreDe } from './textos'

defineProps<{ autor: AutorPlazaVista; en: number; ahora: number; tamano?: number }>()
</script>

<template>
  <div class="flex min-w-0 items-center gap-2.5">
    <div v-if="autor.esNegocio" class="grid shrink-0 place-items-center rounded-full bg-amber-100 text-amber-800" :style="{ width: `${tamano ?? 40}px`, height: `${tamano ?? 40}px` }" aria-hidden="true">
      <Store class="size-5" />
    </div>
    <UiAvatar v-else :nombre="nombreDe(autor)" :foto="autor.foto" :tamano="tamano ?? 40" />
    <div class="min-w-0">
      <p class="flex items-center gap-1 truncate text-sm font-bold">
        <span class="truncate">{{ nombreDe(autor) }}</span>
        <BadgeCheck v-if="INSIGNIA[autor.verificacion]" class="size-4 shrink-0 text-sky-600" :aria-label="INSIGNIA[autor.verificacion]!" />
      </p>
      <p class="truncate text-xs text-stone-500">
        <template v-if="INSIGNIA[autor.verificacion]">{{ INSIGNIA[autor.verificacion] }} · </template>{{ haceCuanto(en, ahora) }}
      </p>
    </div>
  </div>
</template>
