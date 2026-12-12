<script setup lang="ts">
// CU-48: la carga de un acarreo (qué es, cuánto, tamaño y foto opcional). Se usa en la oferta y
// en el servicio en curso del conductor de carga. El acarreo del Diseño 2 trae, en vez de cantidad
// y tamaño, el vehículo que pidió el cliente y la foto, el video y el audio de la carga.
import { computed } from 'vue'
import { Package } from 'lucide-vue-next'
import { textoVehiculoPedido } from '@/domain/rules/acarreo'
import type { CargaAcarreo } from '@/domain/types'
import Reproductor from '@/modules/compartido/Reproductor.vue'
import VerReferencia from '@/modules/compartido/VerReferencia.vue'
import { NOMBRE_TAMANO } from './textos'

const props = defineProps<{ carga: CargaAcarreo }>()
const vehiculo = computed(() => textoVehiculoPedido(props.carga.vehiculo))
/** En el Diseño 2 la foto ya sale con la referencia. */
const fotoArriba = computed(() => (props.carga.referencia ? undefined : props.carga.foto))
const adjuntos = computed(() => !!props.carga.referencia || !!props.carga.audioNotas)
</script>

<template>
  <div class="tarjeta flex flex-col gap-3 overflow-hidden p-3">
    <div class="flex items-stretch gap-3">
      <img v-if="fotoArriba" :src="fotoArriba" alt="Foto de la carga" class="size-24 shrink-0 rounded-xl object-cover" />
      <div v-else-if="!carga.referencia?.foto" class="flex size-24 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-400">
        <Package class="size-10" aria-hidden="true" />
      </div>
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <p class="text-xs text-stone-500">Carga</p>
        <p class="font-bold break-words">{{ carga.descripcion || (adjuntos ? 'Mira lo que mandó el cliente' : 'Pregúntale al cliente qué es') }}</p>
        <p v-if="carga.cantidad" class="text-sm text-stone-600 break-words">Cantidad: {{ carga.cantidad }}</p>
        <p v-if="carga.tamano" class="text-sm">
          Tamaño: <b>{{ NOMBRE_TAMANO[carga.tamano] }}</b>
        </p>
        <p v-if="vehiculo" class="text-sm font-medium text-marca-800">{{ vehiculo }}</p>
      </div>
    </div>
    <VerReferencia v-if="carga.referencia" :referencia="carga.referencia" titulo="La carga" />
    <Reproductor v-if="carga.audioNotas" tipo="audio" :archivo="carga.audioNotas" etiqueta="Audio: notas del cliente" />
  </div>
</template>
