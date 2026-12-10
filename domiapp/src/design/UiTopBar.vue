<script setup lang="ts">
import { ChevronLeft } from 'lucide-vue-next'
import { useRouter } from 'vue-router'

const props = defineProps<{ titulo?: string; atras?: boolean | string; transparente?: boolean }>()
const router = useRouter()

function volver() {
  if (typeof props.atras === 'string') router.replace(props.atras)
  else if (window.history.state?.back) router.back()
  else router.replace('/')
}
</script>

<template>
  <header
    class="pt-seguro sticky top-0 z-20"
    :class="transparente ? 'bg-transparent' : 'bg-white/95 backdrop-blur border-b border-stone-100'"
  >
    <div class="flex h-14 items-center gap-1 px-2">
      <button
        v-if="atras"
        type="button"
        class="flex size-11 items-center justify-center rounded-full hover:bg-stone-100"
        aria-label="Volver"
        @click="volver"
      >
        <ChevronLeft class="size-6" aria-hidden="true" />
      </button>
      <div v-else class="w-3" />
      <h1 class="flex-1 truncate text-lg font-bold">{{ titulo }}</h1>
      <slot name="derecha" />
    </div>
  </header>
</template>
