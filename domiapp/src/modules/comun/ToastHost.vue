<script setup lang="ts">
// Avisos breves. Dos regiones vivas que existen desde el inicio (así los lectores de pantalla las
// anuncian): "polite" para info y éxito, "assertive" para errores.
import { computed } from 'vue'
import { CheckCircle2, CircleAlert, Info } from 'lucide-vue-next'
import { useToasts } from '@/stores/toasts'
const toasts = useToasts()
const normales = computed(() => toasts.lista.filter((t) => t.tono !== 'error'))
const errores = computed(() => toasts.lista.filter((t) => t.tono === 'error'))
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 bottom-24 z-[60]">
    <div class="contenedor-movil flex flex-col items-center gap-2 px-4">
      <div role="alert" aria-live="assertive" aria-atomic="true" class="flex w-full flex-col gap-2">
        <TransitionGroup enter-from-class="opacity-0 translate-y-2" leave-to-class="opacity-0" enter-active-class="transition" leave-active-class="transition">
          <div v-for="t in errores" :key="t.id" class="flex w-full items-start gap-2 rounded-2xl bg-tinta px-4 py-3 text-sm text-white shadow-lg">
            <CircleAlert class="size-5 shrink-0 text-rose-400" aria-hidden="true" />
            <span class="solo-lector">Error:</span>
            {{ t.texto }}
          </div>
        </TransitionGroup>
      </div>
      <div role="status" aria-live="polite" aria-atomic="true" class="flex w-full flex-col gap-2">
        <TransitionGroup enter-from-class="opacity-0 translate-y-2" leave-to-class="opacity-0" enter-active-class="transition" leave-active-class="transition">
          <div v-for="t in normales" :key="t.id" class="flex w-full items-start gap-2 rounded-2xl bg-tinta px-4 py-3 text-sm text-white shadow-lg">
            <CheckCircle2 v-if="t.tono === 'exito'" class="size-5 shrink-0 text-emerald-400" aria-hidden="true" />
            <Info v-else class="size-5 shrink-0 text-sky-300" aria-hidden="true" />
            {{ t.texto }}
          </div>
        </TransitionGroup>
      </div>
    </div>
  </div>
</template>
