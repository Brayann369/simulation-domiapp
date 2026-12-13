<script setup lang="ts">
// V10 (P13, CU-98): un comentario con sus respuestas (un solo nivel). Un comentario eliminado que
// tiene respuestas deja solo su lugar. Fase 3: Denunciar (CU-103) y, para su autor, el aviso de oculto.
import { BadgeCheck, Store } from 'lucide-vue-next'
import type { ComentarioPlazaVista } from '@/api'
import UiAvatar from '@/design/UiAvatar.vue'
import { haceCuanto } from '@/domain/formato'
import { INSIGNIA, nombreDe } from './textos'

defineProps<{ c: ComentarioPlazaVista; ahora: number }>()
const emit = defineEmits<{ responder: [c: ComentarioPlazaVista]; eliminar: [c: ComentarioPlazaVista]; denunciar: [c: ComentarioPlazaVista] }>()
</script>

<template>
  <article class="flex min-w-0 gap-2.5" :aria-label="c.autor ? `Comentario de ${nombreDe(c.autor)}` : 'Comentario eliminado'">
    <template v-if="c.autor">
      <div v-if="c.autor.esNegocio" class="grid size-8 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-800" aria-hidden="true">
        <Store class="size-4" />
      </div>
      <UiAvatar v-else :nombre="nombreDe(c.autor)" :foto="c.autor.foto" :tamano="32" />
    </template>
    <div v-else class="size-8 shrink-0 rounded-full bg-stone-200" aria-hidden="true" />

    <div class="min-w-0 flex-1">
      <div v-if="c.estado !== 'eliminado' && c.autor" class="rounded-2xl px-3 py-2" :class="c.estado === 'oculto' ? 'bg-amber-50 ring-1 ring-amber-200' : 'bg-stone-100'">
        <p class="flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm font-bold">
          <span class="truncate">{{ nombreDe(c.autor) }}</span>
          <BadgeCheck v-if="INSIGNIA[c.autor.verificacion]" class="size-4 shrink-0 text-sky-600" :aria-label="INSIGNIA[c.autor.verificacion]!" />
          <span v-if="c.delAutor" class="rounded-full bg-marca-100 px-1.5 text-[11px] font-semibold text-marca-800">Autor</span>
        </p>
        <p class="text-sm break-words whitespace-pre-line text-stone-800">{{ c.texto }}</p>
        <p v-if="c.estado === 'oculto'" class="mt-1 text-xs text-amber-900">
          Solo tú lo ves: está oculto mientras un moderador lo revisa.<template v-if="c.motivoEstado"> {{ c.motivoEstado }}.</template>
        </p>
      </div>
      <p v-else class="rounded-2xl bg-stone-50 px-3 py-2 text-sm text-stone-500 italic">Este comentario fue eliminado.</p>

      <div class="flex items-center gap-1 pl-1 text-xs text-stone-500">
        <span class="py-2">{{ haceCuanto(c.creadoEn, ahora) }}</span>
        <button v-if="c.puede.responder" type="button" class="min-h-9 px-2 font-semibold text-stone-700" :aria-label="`Responder a ${c.autor ? nombreDe(c.autor) : ''}`" @click="emit('responder', c)">
          Responder
        </button>
        <button v-if="c.puede.eliminar" type="button" class="min-h-9 px-2 font-semibold text-stone-700" @click="emit('eliminar', c)">Eliminar</button>
        <button v-if="c.puede.denunciar" type="button" class="min-h-9 px-2 font-semibold text-stone-500" :aria-label="`Denunciar el comentario de ${c.autor ? nombreDe(c.autor) : ''}`" @click="emit('denunciar', c)">
          Denunciar
        </button>
        <span v-else-if="c.yaDenuncie" class="px-2 text-rose-600">Denunciado</span>
      </div>

      <ul v-if="c.respuestas.length" class="mt-1 flex flex-col gap-2" :aria-label="`Respuestas (${c.respuestas.length})`">
        <li v-for="r in c.respuestas" :key="r.id">
          <ComentarioPlazaItem :c="r" :ahora="ahora" @responder="emit('responder', $event)" @eliminar="emit('eliminar', $event)" @denunciar="emit('denunciar', $event)" />
        </li>
      </ul>
    </div>
  </article>
</template>
