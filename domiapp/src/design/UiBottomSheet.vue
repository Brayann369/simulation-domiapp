<script setup lang="ts">
// Hoja inferior (en vez de modales centrados). Accesible: role="dialog", foco al abrir y de vuelta
// al cerrar, y Escape cierra (salvo `sinCerrar`).
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'

const props = defineProps<{ titulo?: string; sinCerrar?: boolean }>()
const abierto = defineModel<boolean>({ default: false })
const hoja = ref<HTMLDivElement>()
let foco: HTMLElement | null = null

function alTeclear(e: KeyboardEvent) {
  if (e.key === 'Escape' && !props.sinCerrar) abierto.value = false
}

watch(
  abierto,
  async (v, antes) => {
    if (!v && antes === undefined) return // montada cerrada: no toca nada
    document.body.style.overflow = v ? 'hidden' : ''
    if (v) {
      foco = document.activeElement instanceof HTMLElement ? document.activeElement : null
      document.addEventListener('keydown', alTeclear)
      await nextTick()
      hoja.value?.focus({ preventScroll: true })
    } else {
      document.removeEventListener('keydown', alTeclear)
      foco?.focus?.({ preventScroll: true })
      foco = null
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  document.removeEventListener('keydown', alTeclear)
  if (abierto.value) document.body.style.overflow = ''
})
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-from-class="opacity-0"
      leave-to-class="opacity-0"
      enter-active-class="transition duration-200"
      leave-active-class="transition duration-200"
    >
      <div v-if="abierto" class="fixed inset-0 z-50 flex items-end">
        <div class="absolute inset-0 bg-black/40" aria-hidden="true" @click="!sinCerrar && (abierto = false)" />
        <div
          ref="hoja"
          role="dialog"
          aria-modal="true"
          :aria-label="titulo"
          tabindex="-1"
          class="pb-seguro contenedor-movil relative max-h-[90dvh] overflow-y-auto rounded-t-3xl bg-white px-5 pt-3 shadow-hoja outline-none"
        >
          <div class="mx-auto mb-3 h-1.5 w-10 rounded-full bg-stone-300" aria-hidden="true" />
          <div v-if="titulo || !sinCerrar" class="mb-3 flex items-start gap-2">
            <h2 class="flex-1 text-lg font-bold">{{ titulo }}</h2>
            <button
              v-if="!sinCerrar"
              type="button"
              class="-mt-1 -mr-2 flex size-11 items-center justify-center rounded-full hover:bg-stone-100"
              aria-label="Cerrar"
              @click="abierto = false"
            >
              <X class="size-5" aria-hidden="true" />
            </button>
          </div>
          <slot />
          <div class="h-3" />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
