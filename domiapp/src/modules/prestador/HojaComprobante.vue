<script setup lang="ts">
// CU-65 (RN-35) y CU-45: foto de la factura de las compras o del recibo del pago, con el total.
// Reemplaza el código de recogida y se le envía al cliente por el chat.
import { computed, ref, watch } from 'vue'
import { api, mensajeDe, type VistaServicio } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'

const props = defineProps<{
  servicioId: string
  /** factura: mandado de compras · recibo: pago o consignación. */
  clase: 'factura' | 'recibo'
  /** Total con que se prellena (compras.total o el valor del pago). */
  totalInicial: number
}>()
const abierto = defineModel<boolean>({ default: false })
const emit = defineEmits<{ listo: [v: VistaServicio] }>()

const foto = ref<string | undefined>()
const totalTexto = ref('')
const error = ref<string | null>(null)
const enviando = ref(false)

const titulo = computed(() => (props.clase === 'factura' ? 'Subir factura' : 'Subir recibo'))
const total = computed(() => Number(totalTexto.value.replace(/\D/g, '')) || 0)

watch(abierto, (a) => {
  if (!a) return
  foto.value = undefined
  error.value = null
  totalTexto.value = props.totalInicial > 0 ? props.totalInicial.toLocaleString('es-CO') : ''
})

function alEscribir(e: Event) {
  const campo = e.target as HTMLInputElement
  const digitos = campo.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 8)
  totalTexto.value = digitos ? Number(digitos).toLocaleString('es-CO') : ''
  campo.value = totalTexto.value
}

async function enviar() {
  if (!foto.value) {
    error.value = props.clase === 'factura' ? 'Toma la foto de la factura' : 'Toma la foto del recibo'
    return
  }
  if (total.value <= 0) {
    error.value = 'Escribe el total'
    return
  }
  enviando.value = true
  error.value = null
  try {
    const v = await api.servicios.subirComprobante(props.servicioId, foto.value, total.value)
    abierto.value = false
    emit('listo', v)
  } catch (e) {
    error.value = mensajeDe(e)
  } finally {
    enviando.value = false
  }
}
</script>

<template>
  <UiBottomSheet v-model="abierto" :titulo="titulo" :sin-cerrar="enviando">
    <form class="flex flex-col gap-4" @submit.prevent="enviar">
      <UiPhotoPicker
        v-model="foto"
        :etiqueta="clase === 'factura' ? 'Foto de la factura' : 'Foto del recibo'"
        ayuda="Que se lean el total y la fecha"
      />
      <div class="flex flex-col gap-1.5">
        <label for="total-comprobante" class="text-sm font-medium text-stone-700">Total</label>
        <div class="flex items-center gap-2 rounded-2xl bg-stone-50 px-4 ring-1 ring-stone-200 focus-within:ring-2 focus-within:ring-marca-500">
          <span class="text-2xl font-extrabold text-stone-400">$</span>
          <input
            id="total-comprobante"
            :value="totalTexto"
            inputmode="numeric"
            autocomplete="off"
            placeholder="0"
            class="min-h-14 w-full min-w-0 bg-transparent text-2xl font-extrabold tabular-nums outline-none"
            @input="alEscribir"
          />
        </div>
      </div>
      <p v-if="error" class="rounded-2xl bg-rose-50 p-3 text-sm font-semibold text-peligro" role="alert">{{ error }}</p>
      <p class="text-sm text-stone-500">Se la enviamos al cliente por el chat.</p>
      <UiButton tipo="submit" bloque class="min-h-16 text-lg" :cargando="enviando">Enviar {{ clase }}</UiButton>
    </form>
  </UiBottomSheet>
</template>
