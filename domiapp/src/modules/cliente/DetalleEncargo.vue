<script setup lang="ts">
// V6: lo propio de cada servicio en el seguimiento del cliente.
// Compras (CU-43, CU-46, CU-65), pago o consignación (CU-45), acarreo (CU-48) y niño (CU-33, CU-34).
import { computed, ref } from 'vue'
import { AlertTriangle, Check, CircleDashed, Undo2 } from 'lucide-vue-next'
import type { VistaServicio } from '@/api'
import UiBadge from '@/design/UiBadge.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import { dinero } from '@/domain/formato'
import { CONFIG } from '@/domain/config'
import { SI_NO_HAY } from '@/domain/rules/compras'
import { nombreDelPago } from '@/domain/rules/pago'
import { INFO_VEHICULO_CARGA } from '@/domain/rules/acarreo'
import DetalleProducto from '@/modules/compartido/DetalleProducto.vue'
import Reproductor from '@/modules/compartido/Reproductor.vue'
import VerReferencia from '@/modules/compartido/VerReferencia.vue'
import { TAMANO_CARGA, terminado, tipoPedidoDe } from './servicio'

const props = defineProps<{ vista: VistaServicio }>()

const s = computed(() => props.vista.servicio)
const tipo = computed(() => tipoPedidoDe(s.value))
const final = computed(() => terminado(s.value.estado))

// ---------- compras ----------
const totalCompras = computed(() => s.value.comprobante?.total ?? props.vista.compras?.total ?? 0)
const tope = computed(() => props.vista.compras?.tope ?? CONFIG.adelantoMaximo)
const pasaTope = computed(() => props.vista.compras?.pasaTope ?? totalCompras.value > tope.value)
const valorServicio = computed(() => s.value.tarifa ?? s.value.precioPropuesto ?? null)
const renglonesListos = computed(() => (s.value.listaCompras ?? []).filter((i) => i.comprado || i.noHabia).length)

// ---------- acarreo del Diseño 2 ----------
const vehiculoCarga = computed(() => {
  const v = s.value.carga?.vehiculo
  if (!v) return null
  return v === 'no_se' ? 'Que te aconsejen' : INFO_VEHICULO_CARGA[v].nombre
})

// ---------- pago ----------
const pasosPago = computed(() => {
  const x = s.value
  const hechos = [!!x.recogidaValidadaEn, !!x.comprobante, x.estado === 'finalizado' || !!x.entregaValidadaEn]
  const actual = hechos.findIndex((h) => !h)
  return ['Recoge el dinero', 'Paga', 'Te trae el recibo'].map((texto, i) => ({
    texto,
    hecho: hechos[i],
    actual: i === actual && (x.estado === 'en_camino_recoger' || x.estado === 'en_camino_entregar'),
  }))
})

// ---------- foto ampliada ----------
const fotoAbierta = ref<{ src: string; titulo: string } | null>(null)
const hojaFoto = computed({
  get: () => fotoAbierta.value !== null,
  set: (v) => {
    if (!v) fotoAbierta.value = null
  },
})
</script>

<template>
  <!-- Mandado de compras -->
  <section v-if="tipo === 'compras' && s.listaCompras?.length" class="tarjeta p-4" aria-labelledby="titulo-compras">
    <div class="flex items-center justify-between gap-2">
      <h3 id="titulo-compras" class="font-bold">Tu lista</h3>
      <span class="text-sm text-stone-500">{{ renglonesListos }} de {{ s.listaCompras.length }}</span>
    </div>
    <ul class="mt-2 divide-y divide-stone-100">
      <li v-for="i in s.listaCompras" :key="i.id" class="flex min-h-11 items-center gap-3 py-2">
        <span
          class="flex size-6 shrink-0 items-center justify-center rounded-full"
          :class="i.comprado ? 'bg-exito text-white' : i.noHabia ? 'bg-stone-200 text-stone-500' : 'text-stone-300'"
          aria-hidden="true"
        >
          <Check v-if="i.comprado" class="size-4" />
          <AlertTriangle v-else-if="i.noHabia" class="size-3.5" />
          <CircleDashed v-else class="size-5" />
        </span>
        <div class="min-w-0 flex-1 break-words">
          <span :class="i.noHabia && 'text-stone-400 line-through'"><template v-if="i.cantidad">{{ i.cantidad }} · </template>{{ i.texto }}</span>
          <DetalleProducto :producto="i" class="mt-1" @foto="fotoAbierta = { src: $event, titulo: i.texto }" />
        </div>
        <span v-if="i.comprado && i.precio != null" class="shrink-0 font-semibold tabular-nums">{{ dinero(i.precio) }}</span>
        <UiBadge v-else-if="i.noHabia" tono="neutro">No había</UiBadge>
        <span v-else class="sr-only">Pendiente</span>
      </li>
    </ul>
    <div v-if="s.preferenciasCompra" class="mt-1 flex flex-col gap-2 border-t border-stone-100 pt-3 text-sm text-stone-600">
      <p>Si no hay algo: <b class="text-tinta">{{ SI_NO_HAY[s.preferenciasCompra.siNoHay].cliente.toLowerCase() }}</b></p>
      <Reproductor v-if="s.preferenciasCompra.audioNotas" tipo="audio" :archivo="s.preferenciasCompra.audioNotas" etiqueta="Audio: tus notas" />
      <p v-if="s.preferenciasCompra.pasaTope && !s.transferenciaAcordada && !pasaTope && s.estado === 'en_camino_recoger'" class="rounded-2xl bg-amber-50 p-3 text-amber-900" role="status">
        Avisaste que pasa de {{ dinero(tope) }}. Acuérdalo por el chat antes de que compre.
      </p>
    </div>
    <div class="mt-2 flex items-center justify-between gap-3 border-t border-stone-100 pt-3">
      <span class="text-stone-500">Total de compras</span>
      <span class="text-lg font-extrabold tabular-nums">{{ dinero(totalCompras) }}</span>
    </div>
    <p v-if="s.lugares?.length" class="mt-1 text-sm text-stone-500">Dónde: {{ s.lugares.join(', ') }}</p>

    <p v-if="pasaTope && !final" class="mt-3 flex gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-800" role="status">
      <AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span v-if="s.transferenciaAcordada">Pasa de {{ dinero(tope) }}: ya acordaron la transferencia.</span>
      <span v-else>Pasa de {{ dinero(tope) }}: acuerden una transferencia por el chat.</span>
    </p>

    <button
      v-if="s.comprobante"
      type="button"
      class="mt-3 block w-full overflow-hidden rounded-2xl ring-1 ring-stone-200"
      aria-label="Ver la foto de la factura"
      @click="fotoAbierta = { src: s.comprobante.foto, titulo: 'Factura' }"
    >
      <img :src="s.comprobante.foto" alt="" class="h-40 w-full object-cover" />
      <span class="block px-3 py-2 text-left text-sm font-medium">🧾 Factura: {{ dinero(s.comprobante.total) }}</span>
    </button>

    <p v-if="s.comprobante || s.estado === 'finalizado'" class="mt-3 rounded-2xl bg-marca-50 p-3 font-bold text-marca-800">
      <template v-if="valorServicio !== null">
        Pagas: compras {{ dinero(totalCompras) }} + servicio {{ dinero(valorServicio) }} = {{ dinero(totalCompras + valorServicio) }}
      </template>
      <template v-else>Pagas: compras {{ dinero(totalCompras) }} + servicio por acordar</template>
    </p>
  </section>

  <!-- Pago o consignación -->
  <section v-else-if="tipo === 'pago' && s.pago" class="tarjeta p-4" aria-labelledby="titulo-pago">
    <h3 id="titulo-pago" class="font-bold">{{ nombreDelPago(s.pago) }}</h3>
    <p class="text-sm text-stone-500">{{ s.pago.donde || 'Donde le quede más cerca al domiciliario' }}</p>
    <p class="mt-1 text-2xl font-extrabold">{{ s.pago.valor > 0 ? dinero(s.pago.valor) : 'Valor por acordar' }}</p>
    <VerReferencia v-if="s.pago.referencia" :referencia="s.pago.referencia" titulo="El recibo" class="mt-2" />
    <ol class="mt-3 flex flex-col gap-2">
      <li v-for="(p, i) in pasosPago" :key="p.texto" class="flex items-center gap-3">
        <span
          class="flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold"
          :class="p.hecho ? 'bg-exito text-white' : p.actual ? 'bg-marca-500 text-white' : 'bg-stone-100 text-stone-500'"
          aria-hidden="true"
        >
          <Check v-if="p.hecho" class="size-4" />
          <template v-else>{{ i + 1 }}</template>
        </span>
        <span :class="p.hecho ? 'text-stone-500' : p.actual ? 'font-bold' : 'text-stone-600'">{{ p.texto }}</span>
        <span class="sr-only">{{ p.hecho ? '(hecho)' : p.actual ? '(ahora)' : '' }}</span>
      </li>
    </ol>
    <button
      v-if="s.comprobante"
      type="button"
      class="mt-3 block w-full overflow-hidden rounded-2xl ring-1 ring-stone-200"
      aria-label="Ver la foto del recibo"
      @click="fotoAbierta = { src: s.comprobante.foto, titulo: 'Recibo' }"
    >
      <img :src="s.comprobante.foto" alt="" class="h-40 w-full object-cover" />
      <span class="block px-3 py-2 text-left text-sm font-medium">🧾 Recibo: {{ dinero(s.comprobante.total) }}</span>
    </button>
  </section>

  <!-- Acarreo -->
  <section v-else-if="tipo === 'acarreo' && s.carga" class="tarjeta overflow-hidden" aria-labelledby="titulo-carga">
    <button v-if="s.carga.foto && !s.carga.referencia" type="button" class="block w-full" aria-label="Ver la foto de la carga" @click="fotoAbierta = { src: s.carga.foto, titulo: 'Tu carga' }">
      <img :src="s.carga.foto" alt="" class="h-36 w-full object-cover" />
    </button>
    <div class="p-4">
      <div class="flex items-start justify-between gap-2">
        <h3 id="titulo-carga" class="min-w-0 font-bold break-words">🚚 {{ s.carga.descripcion || 'Tu carga' }}</h3>
        <UiBadge v-if="s.carga.tamano" tono="marca">{{ TAMANO_CARGA[s.carga.tamano].texto }}</UiBadge>
        <UiBadge v-else-if="vehiculoCarga" tono="marca">{{ vehiculoCarga }}</UiBadge>
      </div>
      <p v-if="s.carga.cantidad" class="text-sm text-stone-600">{{ s.carga.cantidad }}</p>
      <!-- Acarreo del Diseño 2: foto, video y audio de la carga, y audio de las notas. -->
      <VerReferencia v-if="s.carga.referencia" class="mt-3" :referencia="s.carga.referencia" titulo="Tu carga" />
      <Reproductor v-if="s.carga.audioNotas" tipo="audio" :archivo="s.carga.audioNotas" etiqueta="Audio: notas" class="mt-3" />
      <p v-if="!final" class="mt-2 text-sm text-stone-500">Quién carga y descarga lo acuerdan por el chat.</p>
    </div>
  </section>

  <!-- Traslado de un niño -->
  <section v-else-if="tipo === 'llevarme' && s.paraNino" class="tarjeta p-4" aria-labelledby="titulo-nino">
    <h3 id="titulo-nino" class="font-bold">🧒 Traslado de un niño</h3>
    <p v-if="s.recibe" class="text-sm text-stone-600">Lo recibe: <b class="text-tinta">{{ s.recibe.nombre }}</b></p>
    <p v-if="s.devolucion" class="mt-3 flex gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-800" role="status">
      <Undo2 class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {{ final ? 'Nadie recibió al niño y el domiciliario te lo devolvió.' : 'Nadie recibió al niño. El domiciliario te lo trae de vuelta.' }}
    </p>
    <button
      v-if="s.fotoEntrega"
      type="button"
      class="mt-3 block w-full overflow-hidden rounded-2xl ring-1 ring-stone-200"
      aria-label="Ver la foto de la entrega"
      @click="fotoAbierta = { src: s.fotoEntrega, titulo: 'Foto de la entrega' }"
    >
      <img :src="s.fotoEntrega" alt="" class="h-48 w-full object-cover" />
      <span class="block px-3 py-2 text-left text-sm font-medium">📸 Foto de la entrega</span>
    </button>
    <p v-else-if="!final && !s.devolucion" class="mt-2 text-sm text-stone-500">Al llegar, te enviamos la foto de la entrega.</p>
  </section>

  <UiBottomSheet v-model="hojaFoto" :titulo="fotoAbierta?.titulo">
    <img v-if="fotoAbierta" :src="fotoAbierta.src" :alt="fotoAbierta.titulo" class="max-h-[70dvh] w-full rounded-2xl object-contain" />
  </UiBottomSheet>
</template>
