<script setup lang="ts">
// RN-13 / CU-44: los códigos del servicio, con compartir (Web Share o copiar).
// RN-35: en traslados solo se usa el de recogida; en compras la factura reemplaza la recogida.
// V7 (CU-40, CU-71): en un pedido a negocio el cliente solo da el código de entrega (el de recogida
// lo da el negocio); en ruta compartida, el código es el de su parada (`codigoEntrega`).
import { computed } from 'vue'
import { Share2 } from 'lucide-vue-next'
import { compartir } from '@/platform/compartir'
import { useToasts } from '@/stores/toasts'
import type { TipoPedido } from './servicio'

const props = withDefaults(
  defineProps<{
    codigos: { recogida: string; entrega: string }
    recogidaValidada?: boolean
    entregaValidada?: boolean
    tipo?: TipoPedido
    paraNino?: boolean
    /** Nombre de quien recibe (niño o paquete). */
    recibe?: string
    /** V7: pedido a un negocio: solo el código de entrega. */
    pedidoNegocio?: boolean
    /** V7: código de la parada del cliente en una ruta compartida (reemplaza `codigos.entrega`). */
    codigoEntrega?: string
  }>(),
  { tipo: 'paquete' },
)
const toasts = useToasts()

type Cual = 'recogida' | 'entrega'
interface Codigo {
  id: Cual
  titulo: string
  hecho?: boolean
}

const valores = computed(() => ({
  recogida: props.codigos.recogida,
  entrega: props.codigoEntrega ?? props.codigos.entrega,
}))

const config = computed<{ titulo: string; lista: Codigo[]; ayuda: string }>(() => {
  const rec = { id: 'recogida' as const, hecho: props.recogidaValidada }
  const ent = { id: 'entrega' as const, hecho: props.entregaValidada }
  if (props.pedidoNegocio)
    return {
      titulo: 'Tu código de entrega',
      lista: [{ ...ent, titulo: 'Al recibir tu pedido' }],
      ayuda: 'Dáselo al domiciliario cuando te entregue el pedido. El código de recogida lo da el negocio.',
    }
  switch (props.tipo) {
    case 'llevarme':
      return props.paraNino
        ? {
            titulo: 'Código para entregar al niño',
            lista: [{ ...rec, titulo: 'Entrega del niño' }],
            ayuda: 'Dáselo al domiciliario cuando le entregues al niño. Al llegar te enviamos la foto de la entrega.',
          }
        : { titulo: 'Tu código', lista: [{ ...rec, titulo: 'Al subirte' }], ayuda: 'Dale este código al subirte.' }
    case 'compras':
      return {
        titulo: 'Tu código',
        lista: [{ ...ent, titulo: 'Al recibir' }],
        ayuda: 'Dáselo al domiciliario cuando te entregue las compras. La foto de la factura reemplaza el código de recogida.',
      }
    case 'pago':
      return {
        titulo: 'Tus códigos',
        lista: [
          { ...rec, titulo: 'Al darle el dinero' },
          { ...ent, titulo: 'Al recibir el recibo' },
        ],
        ayuda: 'Dale el primero cuando le entregues el dinero y el segundo cuando te traiga el recibo.',
      }
    case 'acarreo':
      return {
        titulo: 'Tus códigos',
        lista: [
          { ...rec, titulo: 'Al cargar' },
          { ...ent, titulo: 'Al descargar' },
        ],
        ayuda: 'Dale el de carga a quien entrega la carga y el de descarga a quien la recibe.',
      }
    default:
      return {
        titulo: 'Tus códigos',
        lista: [
          { ...rec, titulo: 'Recogida' },
          { ...ent, titulo: 'Entrega' },
        ],
        ayuda: props.recibe
          ? `Dale el de recogida a quien entrega el paquete y el de entrega a ${props.recibe}. El domiciliario te los pedirá.`
          : 'Dale el de recogida a quien entrega el paquete y el de entrega a quien lo recibe. El domiciliario te los pedirá.',
      }
  }
})

async function compartirCodigo(c: Codigo) {
  const r = await compartir(`Código de DomiApp (${c.titulo.toLowerCase()}): ${valores.value[c.id]}`, 'DomiApp')
  if (r === 'copiado') toasts.exito('Código copiado')
  else if (r === 'fallo') toasts.error('No pudimos compartir el código')
}
</script>

<template>
  <section class="tarjeta p-4" aria-labelledby="titulo-codigos">
    <h3 id="titulo-codigos" class="font-bold">{{ config.titulo }}</h3>
    <div class="mt-3 grid gap-3" :class="config.lista.length > 1 ? 'grid-cols-2' : 'grid-cols-1'">
      <div
        v-for="c in config.lista"
        :key="c.id"
        class="flex flex-col items-center gap-2 rounded-2xl p-3 text-center"
        :class="c.hecho ? 'bg-emerald-50' : 'bg-stone-100'"
      >
        <p class="text-sm font-medium text-stone-600">{{ c.titulo }}</p>
        <p class="font-mono text-3xl font-extrabold tracking-[0.2em]" :class="c.hecho && 'text-emerald-700 line-through decoration-2'">
          {{ valores[c.id] || '····' }}
        </p>
        <p v-if="c.hecho" class="text-xs font-semibold text-emerald-700">Validado</p>
        <button
          v-else
          type="button"
          class="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-marca-700 ring-1 ring-marca-200 active:bg-marca-50"
          :aria-label="`Compartir código: ${c.titulo}`"
          @click="compartirCodigo(c)"
        >
          <Share2 class="size-4" aria-hidden="true" /> Compartir
        </button>
      </div>
    </div>
    <p class="mt-3 text-sm text-stone-500">{{ config.ayuda }}</p>
  </section>
</template>
