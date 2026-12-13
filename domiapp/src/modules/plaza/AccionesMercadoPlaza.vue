<script setup lang="ts">
// V10, La Plaza, Fase 5: acciones del Mercado y de las promociones.
// - Autor: hasta cuándo sale (RN-73), Marcar vendida (CU-96) y Renovar (CU-97).
// - Otra persona: Escribir al vendedor (CU-101), Pedir que me lo traigan (CU-102) y en qué va.
// - Promoción o producto de un negocio: Pedir abre su tienda en DomiApp (RN-74).
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CircleCheck, MessageCircle, RefreshCw, ShoppingBag, Store } from 'lucide-vue-next'
import { api, type PublicacionPlazaVista } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import { useAccion } from '@/composables/useAccion'
import { CONFIG } from '@/domain/config'
import { fecha } from '@/domain/formato'
import { diasParaVencer } from '@/domain/rules/plaza/mercado'
import { useSesion } from '@/stores/sesion'
import EstadoRecogidaPlaza from './EstadoRecogidaPlaza.vue'

const props = defineProps<{ p: PublicacionPlazaVista; ahora: number }>()
const emit = defineEmits<{ cambio: [] }>()
const router = useRouter()
const sesion = useSesion()
const accion = useAccion()

const vence = computed(() => {
  const p = props.p
  if (!p.propia || p.seccion !== 'mercado' || p.estado !== 'publicada' || !p.venceEn) return null
  const dias = diasParaVencer(p.venceEn, props.ahora)
  if (dias <= CONFIG.plaza.diasAvisoVencimiento) return { texto: dias <= 1 ? 'Vence mañana' : `Vence en ${dias} días`, aviso: true }
  return { texto: `Sale en el Mercado hasta el ${fecha(p.venceEn)}`, aviso: false }
})

const recogida = computed(() => props.p.miRecogida)
/** La solicitud en curso (o con mandado) se muestra; una rechazada deja volver a pedir. */
const recogidaVigente = computed(() => (recogida.value && recogida.value.estado !== 'rechazada' ? recogida.value : undefined))
const pedirTienda = computed(() => Boolean(props.p.negocioId) && Boolean(sesion.cliente) && (props.p.seccion === 'mercado' || props.p.categoria.id === 'promociones'))

const hojaVendida = ref(false)
async function marcarVendida() {
  hojaVendida.value = false
  if (await accion.ejecutar(() => api.plaza.marcarVendida(props.p.id), { exito: '¡Felicitaciones por la venta!', toastError: true })) emit('cambio')
}
async function renovar() {
  if (await accion.ejecutar(() => api.plaza.renovar(props.p.id), { exito: `Renovada por ${CONFIG.plaza.diasVigenciaMercado} días`, toastError: true })) emit('cambio')
}
async function escribir() {
  const r = await accion.ejecutar(() => api.plaza.contactarVendedor(props.p.id), { toastError: true })
  if (r) void router.push({ name: 'trabajos-chat', params: { id: r.chatId } })
}
async function pedir() {
  const r = await accion.ejecutar(() => api.plaza.pedirQueMeLoTraigan(props.p.id), { exito: 'Le avisamos al vendedor. Te contamos cuando confirme', toastError: true })
  if (r) emit('cambio')
}
</script>

<template>
  <div v-if="vence || p.puede.vender || p.puede.renovar || p.puede.contactar || recogida || pedirTienda" class="flex flex-col gap-2">
    <p v-if="vence" class="text-sm" :class="vence.aviso ? 'font-semibold text-amber-700' : 'text-stone-500'">{{ vence.texto }}</p>
    <UiButton v-if="p.puede.renovar" bloque :cargando="accion.cargando.value" @click="renovar"><RefreshCw class="size-5" aria-hidden="true" />Renovar</UiButton>
    <UiButton v-if="p.puede.vender" bloque variante="secundario" :disabled="accion.cargando.value" @click="hojaVendida = true">
      <CircleCheck class="size-5" aria-hidden="true" />Marcar como vendida
    </UiButton>

    <EstadoRecogidaPlaza v-if="recogida && (recogidaVigente || p.puede.contactar)" :r="recogida" @cambio="emit('cambio')" />
    <template v-if="p.puede.contactar">
      <UiButton bloque :cargando="accion.cargando.value" @click="escribir"><MessageCircle class="size-5" aria-hidden="true" />Escribir al vendedor</UiButton>
      <UiButton v-if="sesion.cliente && !recogidaVigente" bloque variante="secundario" :disabled="accion.cargando.value" @click="pedir">
        <ShoppingBag class="size-5" aria-hidden="true" />Pedir que me lo traigan
      </UiButton>
      <p class="text-xs text-stone-500">DomiApp no participa en el pago: acuérdalo con el vendedor y revisa el producto antes de pagar.</p>
    </template>

    <UiButton v-if="pedirTienda" bloque @click="router.push({ name: 'c-negocio', params: { id: p.negocioId } })"><Store class="size-5" aria-hidden="true" />Pedir</UiButton>
  </div>

  <UiBottomSheet v-model="hojaVendida" titulo="¿Ya lo vendiste?">
    <p class="mb-4 text-stone-600">Saldrá del Mercado y nadie más te escribirá por esta publicación.</p>
    <div class="flex flex-col gap-2">
      <UiButton bloque @click="marcarVendida">Sí, ya lo vendí</UiButton>
      <UiButton variante="secundario" bloque @click="hojaVendida = false">Todavía no</UiButton>
    </div>
  </UiBottomSheet>
</template>
