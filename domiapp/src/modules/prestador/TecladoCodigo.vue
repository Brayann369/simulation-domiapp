<script setup lang="ts">
// CU-24: casillas del código de 4 dígitos con teclado numérico propio y grande (se usa con una
// mano y con prisa). No llama a la API: emite `completo` y el padre valida.
import { computed, ref, watch } from 'vue'
import { CircleCheck, Delete, LoaderCircle } from 'lucide-vue-next'

const props = withDefaults(
  defineProps<{
    /** "Código de recogida" / "Código de entrega". */
    etiqueta: string
    longitud?: number
    /** Mensaje de error (código incorrecto); al cambiar, las casillas tiemblan. */
    error?: string | null
    cargando?: boolean
    /** Muestra el check de éxito en lugar del teclado. */
    exito?: boolean
    textoExito?: string
  }>(),
  { longitud: 4, error: null, textoExito: 'Código validado' },
)
const codigo = defineModel<string>({ default: '' })
const emit = defineEmits<{ completo: [codigo: string] }>()

const casillas = computed(() => Array.from({ length: props.longitud }, (_, i) => codigo.value[i] ?? ''))
const bloqueado = computed(() => props.cargando || props.exito)
const temblar = ref(false)

watch(
  () => props.error,
  (e) => {
    if (!e) return
    temblar.value = false
    requestAnimationFrame(() => (temblar.value = true))
  },
)

function tocar(d: string) {
  if (bloqueado.value || codigo.value.length >= props.longitud) return
  // Con v-model, codigo.value no cambia hasta que el padre se actualiza: usar el valor nuevo.
  const nuevo = codigo.value + d
  codigo.value = nuevo
  if (nuevo.length === props.longitud) emit('completo', nuevo)
}
function borrar() {
  if (bloqueado.value) return
  codigo.value = codigo.value.slice(0, -1)
}

/** Teclado físico (pruebas en escritorio). */
function alTeclear(e: KeyboardEvent) {
  if (/^\d$/.test(e.key)) tocar(e.key)
  else if (e.key === 'Backspace') borrar()
}

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
</script>

<template>
  <div class="flex flex-col items-center gap-4 outline-none" tabindex="0" @keydown="alTeclear">
    <p class="text-sm font-semibold text-stone-500">{{ etiqueta }}</p>

    <div
      class="flex gap-3"
      :class="temblar && 'temblar'"
      role="status"
      :aria-label="`${etiqueta}: ${codigo.length} de ${longitud} dígitos`"
      @animationend="temblar = false"
    >
      <div
        v-for="(c, i) in casillas"
        :key="i"
        class="flex h-16 w-14 items-center justify-center rounded-2xl bg-white text-3xl font-extrabold tabular-nums ring-2 transition"
        :class="exito ? 'ring-exito text-exito' : error ? 'ring-peligro' : i === codigo.length ? 'ring-marca-500' : 'ring-stone-200'"
      >
        {{ c }}
      </div>
    </div>

    <p v-if="exito" class="flex items-center gap-2 text-lg font-bold text-exito" role="status">
      <CircleCheck class="size-7" aria-hidden="true" />{{ textoExito }}
    </p>
    <p v-else-if="cargando" class="flex items-center gap-2 text-stone-500" role="status">
      <LoaderCircle class="size-5 animate-spin" aria-hidden="true" />Validando…
    </p>
    <p v-else-if="error" class="min-h-6 text-center font-semibold text-peligro" role="alert">{{ error }}</p>
    <p v-else class="min-h-6 text-center text-sm text-stone-500">Pídeselo a la persona y escríbelo aquí</p>

    <div v-if="!exito" class="grid w-full max-w-xs grid-cols-3 gap-2">
      <button
        v-for="t in TECLAS"
        :key="t"
        type="button"
        class="h-16 rounded-2xl bg-stone-100 text-2xl font-bold active:bg-stone-200 disabled:opacity-50"
        :disabled="bloqueado"
        @click="tocar(t)"
      >
        {{ t }}
      </button>
      <div />
      <button
        type="button"
        class="h-16 rounded-2xl bg-stone-100 text-2xl font-bold active:bg-stone-200 disabled:opacity-50"
        :disabled="bloqueado"
        @click="tocar('0')"
      >
        0
      </button>
      <button
        type="button"
        class="flex h-16 items-center justify-center rounded-2xl active:bg-stone-200 disabled:opacity-50"
        aria-label="Borrar"
        :disabled="bloqueado || !codigo"
        @click="borrar"
      >
        <Delete class="size-7" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.temblar {
  animation: temblar 0.4s;
}
@keyframes temblar {
  0%,
  100% {
    transform: translateX(0);
  }
  20%,
  60% {
    transform: translateX(-8px);
  }
  40%,
  80% {
    transform: translateX(8px);
  }
}
</style>
