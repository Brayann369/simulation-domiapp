<script setup lang="ts">
// CU-51: pagar el rodamiento por transferencia y subir el comprobante.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CircleCheck, Copy, Hourglass, Wallet } from 'lucide-vue-next'
import { api, ApiError, mensajeDe } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import { useDatos } from '@/composables/useDatos'
import { useToasts } from '@/stores/toasts'
import { copiar } from '@/platform/portapapeles'
import { dinero } from '@/domain/formato'

const router = useRouter()
const toasts = useToasts()
const { datos: r, cargando, error: errorCarga, reintentar } = useDatos(() => api.rodamiento.resumen())

const comprobante = ref<string>()
const enviando = ref(false)
const error = ref<string | null>(null)
/** El servidor respondió nada_que_pagar. */
const alDiaPorError = ref(false)
const alDia = computed(() => alDiaPorError.value || (r.value !== null && r.value.totalPorPagar <= 0))

const datosCuenta = computed(() => {
  const c = r.value?.cuenta
  if (!c) return []
  return [
    { etiqueta: 'Banco', valor: c.banco },
    { etiqueta: 'Tipo de cuenta', valor: c.tipo },
    { etiqueta: 'Número', valor: c.numero },
    { etiqueta: 'Titular', valor: c.titular },
    { etiqueta: 'NIT', valor: c.nit },
  ]
})

async function copiarDato(texto: string) {
  if (await copiar(texto)) toasts.exito('Copiado')
  else toasts.error('No se pudo copiar')
}

async function enviar() {
  if (!comprobante.value) return
  enviando.value = true
  error.value = null
  try {
    await api.rodamiento.pagar(comprobante.value)
    toasts.exito('Enviamos tu comprobante. Queda en revisión')
    await router.replace({ name: 'p-ganancias' })
  } catch (e) {
    if (e instanceof ApiError && e.codigo === 'nada_que_pagar') alDiaPorError.value = true
    else error.value = mensajeDe(e)
  } finally {
    enviando.value = false
  }
}
</script>

<template>
  <UiTopBar titulo="Pagar rodamiento" atras="/p/ganancias" />
  <main class="pb-seguro px-5 py-5">
    <template v-if="!r && !alDiaPorError">
      <div v-if="cargando" class="flex flex-col gap-3" aria-busy="true">
        <UiSkeleton alto="6rem" />
        <UiSkeleton alto="14rem" />
        <UiSkeleton alto="9rem" />
      </div>
      <UiEmptyState v-else-if="errorCarga" :icono="Wallet" titulo="No pudimos cargar el rodamiento" :texto="errorCarga">
        <UiButton tamano="md" variante="secundario" @click="reintentar">Reintentar</UiButton>
      </UiEmptyState>
    </template>

    <UiEmptyState
      v-else-if="alDia"
      :icono="r?.enRevision ? Hourglass : CircleCheck"
      :titulo="r?.enRevision ? 'Comprobante en revisión' : 'Estás al día'"
      :texto="r?.enRevision ? 'Ya enviaste tu comprobante. Te avisamos cuando lo confirmen.' : 'No tienes rodamiento por pagar.'"
    >
      <UiButton tamano="md" variante="secundario" @click="router.replace({ name: 'p-ganancias' })">Volver a ganancias</UiButton>
    </UiEmptyState>

    <div v-else-if="r" class="flex flex-col gap-5">
      <section class="text-center">
        <p class="text-sm text-stone-500">Valor a pagar</p>
        <p class="text-4xl font-extrabold">{{ dinero(r.totalPorPagar) }}</p>
        <button
          class="mx-auto mt-1 flex min-h-11 items-center gap-1.5 px-3 text-sm font-semibold text-marca-700"
          @click="copiarDato(String(r.totalPorPagar))"
        >
          <Copy class="size-4" aria-hidden="true" />Copiar valor
        </button>
      </section>

      <section>
        <h2 class="mb-2 font-bold">1. Transfiere a esta cuenta</h2>
        <ul class="tarjeta divide-y divide-stone-100">
          <li v-for="d in datosCuenta" :key="d.etiqueta" class="flex items-center gap-2 py-1 pr-1 pl-4">
            <div class="min-w-0 flex-1 py-1.5">
              <p class="text-xs text-stone-500">{{ d.etiqueta }}</p>
              <p class="font-semibold break-words">{{ d.valor }}</p>
            </div>
            <button
              class="flex size-11 shrink-0 items-center justify-center rounded-full text-marca-700 active:bg-marca-50"
              :aria-label="`Copiar ${d.etiqueta.toLowerCase()}`"
              @click="copiarDato(d.valor)"
            >
              <Copy class="size-5" />
            </button>
          </li>
        </ul>
      </section>

      <section class="flex flex-col gap-3">
        <h2 class="font-bold">2. Sube el comprobante</h2>
        <UiPhotoPicker v-model="comprobante" etiqueta="Foto del comprobante" ayuda="Que se vean el valor, la fecha y la cuenta de destino." />
        <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
        <UiButton bloque :deshabilitado="!comprobante" :cargando="enviando" @click="enviar">Enviar comprobante</UiButton>
      </section>
    </div>
  </main>
</template>
