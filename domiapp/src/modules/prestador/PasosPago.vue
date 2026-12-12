<script setup lang="ts">
// CU-45 (RN-36): paso a paso del pago o consignación. Aquí no hay adelanto: primero se recoge el
// dinero con el cliente.
import { computed } from 'vue'
import { Check } from 'lucide-vue-next'
import { dinero } from '@/domain/formato'
import { nombreDelPago, textoValor } from '@/domain/rules/pago'
import type { PagoEncargado } from '@/domain/types'

const props = defineProps<{
  pago: PagoEncargado
  /** Paso actual (1 a 4); 5 = todo hecho. */
  paso: number
  /** Foto del recibo, si ya se subió. */
  recibo?: string
}>()

const pasos = computed(() => [
  {
    titulo: props.pago.valor > 0 ? `Recoge el dinero (${dinero(props.pago.valor)}) con el cliente` : 'Recoge el dinero con el cliente',
    detalle: props.pago.valor > 0 ? 'Valida el código de recogida' : 'El valor lo acuerdan en persona. Valida el código de recogida',
  },
  { titulo: props.pago.donde ? `Ve a ${props.pago.donde} y paga` : 'Paga donde te quede más cerca', detalle: nombreDelPago(props.pago) },
  { titulo: 'Sube el recibo', detalle: 'Se lo enviamos al cliente por el chat' },
  { titulo: 'Vuelve con el recibo', detalle: 'Valida el código de entrega' },
])
</script>

<template>
  <section class="tarjeta flex flex-col gap-3 p-4" aria-labelledby="titulo-pago">
    <div class="flex items-center justify-between gap-2">
      <h2 id="titulo-pago" class="text-lg font-bold">Pago paso a paso</h2>
      <span class="text-lg font-extrabold tabular-nums">{{ textoValor(pago) }}</span>
    </div>
    <p class="rounded-2xl bg-sky-50 p-3 text-sm text-sky-900">Aquí no adelantas dinero: el cliente te lo da primero.</p>
    <ol class="flex flex-col gap-2">
      <li
        v-for="(p, i) in pasos"
        :key="i"
        class="flex items-start gap-3 rounded-2xl p-2"
        :class="paso === i + 1 && 'bg-marca-50 ring-1 ring-marca-200'"
        :aria-current="paso === i + 1 ? 'step' : undefined"
      >
        <span
          class="flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold"
          :class="paso > i + 1 ? 'bg-exito text-white' : paso === i + 1 ? 'bg-marca-500 text-white' : 'bg-stone-200 text-stone-500'"
        >
          <Check v-if="paso > i + 1" class="size-5" aria-hidden="true" />
          <template v-else>{{ i + 1 }}</template>
        </span>
        <div class="min-w-0 flex-1">
          <p class="font-semibold break-words" :class="paso > i + 1 && 'text-stone-500'">{{ p.titulo }}</p>
          <p class="text-sm text-stone-500 break-words">{{ p.detalle }}</p>
        </div>
      </li>
    </ol>
    <img v-if="recibo" :src="recibo" alt="Recibo del pago" class="h-28 w-full rounded-xl object-cover" />
  </section>
</template>
