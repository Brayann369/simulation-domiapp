<script setup lang="ts">
// CU-36: hoja del carrito con ítems, notas por ítem y del pedido, y "Enviar pedido al negocio".
// Al enviar, el pedido llega como tarjeta al chat del negocio y se abre ese chat.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Minus, PencilLine, Plus, Route, Trash2 } from 'lucide-vue-next'
import { api, mensajeDe, type RutaVista } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import { useCarrito } from '@/stores/carrito'
import { useToasts } from '@/stores/toasts'
import { dinero } from '@/domain/formato'
import { cuando } from './textos'

const props = defineProps<{ negocioId: string; negocioNombre: string; ruta?: RutaVista; ahora: number }>()
const abierto = defineModel<boolean>({ default: false })

const carrito = useCarrito()
const toasts = useToasts()
const router = useRouter()

const c = computed(() => carrito.de(props.negocioId))
const subtotal = computed(() => carrito.subtotal(props.negocioId))
const notas = computed({
  get: () => c.value.notas,
  set: (v: string) => carrito.fijarNotas(props.negocioId, v),
})

// Notas por ítem: se abren con "Agregar nota".
const notasAbiertas = ref<Set<string>>(new Set())
function abrirNota(id: string) {
  notasAbiertas.value = new Set([...notasAbiertas.value, id])
}

function quitarTodo(productoId: string, cantidad: number) {
  for (let i = 0; i < cantidad; i++) carrito.quitar(props.negocioId, productoId)
}

const enviando = ref(false)
async function enviar() {
  if (!c.value.items.length || enviando.value) return
  enviando.value = true
  try {
    await api.pedidos.enviar({
      negocioId: props.negocioId,
      items: c.value.items.map((i) => ({ productoId: i.productoId, cantidad: i.cantidad, nota: i.nota?.trim() || undefined })),
      notas: c.value.notas.trim() || undefined,
      rutaId: props.ruta?.ruta.id,
    })
    carrito.vaciar(props.negocioId)
    abierto.value = false
    toasts.exito(`Enviamos tu pedido a ${props.negocioNombre}`)
    await router.push(`/c/negocios/${props.negocioId}/chat`)
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    enviando.value = false
  }
}
</script>

<template>
  <UiBottomSheet v-model="abierto" titulo="Tu pedido">
    <p v-if="!c.items.length" class="py-6 text-center text-stone-500">Tu carrito está vacío.</p>

    <ul v-else class="flex flex-col divide-y divide-stone-100">
      <li v-for="i in c.items" :key="i.productoId" class="flex flex-col gap-2 py-3">
        <div class="flex items-center gap-3">
          <span class="text-2xl" aria-hidden="true">{{ i.emoji }}</span>
          <div class="min-w-0 flex-1">
            <p class="font-semibold break-words">{{ i.nombre }}</p>
            <p class="text-sm text-stone-500">{{ dinero(i.precio * i.cantidad) }}</p>
          </div>
          <div class="flex shrink-0 items-center rounded-full bg-stone-100">
            <button
              type="button"
              class="flex size-11 items-center justify-center rounded-full active:bg-stone-200"
              :aria-label="i.cantidad === 1 ? `Quitar ${i.nombre}` : `Uno menos de ${i.nombre}`"
              @click="carrito.quitar(negocioId, i.productoId)"
            >
              <Trash2 v-if="i.cantidad === 1" class="size-4" />
              <Minus v-else class="size-4" />
            </button>
            <span class="w-6 text-center font-bold" aria-live="polite">{{ i.cantidad }}</span>
            <button type="button" class="flex size-11 items-center justify-center rounded-full active:bg-stone-200" :aria-label="`Uno más de ${i.nombre}`" @click="carrito.sumar(negocioId, i.productoId)">
              <Plus class="size-4" />
            </button>
          </div>
        </div>
        <input
          v-if="i.nota || notasAbiertas.has(i.productoId)"
          :value="i.nota ?? ''"
          type="text"
          maxlength="120"
          placeholder="Ej.: sin cebolla, bien asado…"
          :aria-label="`Nota para ${i.nombre}`"
          class="min-h-11 w-full min-w-0 rounded-xl bg-stone-100 px-3 outline-none focus:bg-white focus:ring-1 focus:ring-marca-400"
          @input="carrito.fijarNota(negocioId, i.productoId, ($event.target as HTMLInputElement).value)"
        />
        <div v-else class="flex gap-2">
          <button type="button" class="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-marca-700" @click="abrirNota(i.productoId)">
            <PencilLine class="size-4" aria-hidden="true" /> Agregar nota
          </button>
          <button v-if="i.cantidad > 1" type="button" class="ml-auto min-h-11 text-sm text-stone-500" @click="quitarTodo(i.productoId, i.cantidad)">Quitar todos</button>
        </div>
      </li>
    </ul>

    <label v-if="c.items.length" class="mt-2 flex flex-col gap-1.5">
      <span class="text-sm font-medium text-stone-700">Notas para el negocio</span>
      <textarea
        v-model="notas"
        rows="2"
        maxlength="300"
        placeholder="Ej.: con cubiertos, que llamen al llegar…"
        class="w-full resize-none rounded-2xl bg-stone-100 px-4 py-3 outline-none focus:bg-white focus:ring-1 focus:ring-marca-400"
      />
    </label>

    <div v-if="c.items.length" class="mt-4 rounded-2xl bg-stone-50 p-4">
      <div class="flex justify-between gap-2">
        <span class="text-stone-600">Subtotal</span>
        <span class="font-bold">{{ dinero(subtotal) }}</span>
      </div>
      <div class="mt-1 flex justify-between gap-2 text-sm">
        <span class="text-stone-600">Domicilio</span>
        <span v-if="ruta" class="font-semibold">{{ dinero(ruta.ruta.precioPorPedido) }} fijo</span>
        <span v-else class="text-right text-stone-500">Te lo confirma el negocio</span>
      </div>
      <p v-if="ruta" class="mt-2 flex items-start gap-1.5 text-sm text-sky-800">
        <Route class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span class="min-w-0">En la ruta {{ ruta.origen }} → {{ ruta.destino }}, sale {{ cuando(ruta.ruta.saleEn, ahora).replace(/\.$/, "") }}.</span>
      </p>
      <p class="mt-2 text-xs text-stone-500">El negocio revisa tu pedido y te confirma el total por el chat. Pagas después de confirmar.</p>
    </div>

    <UiButton v-if="c.items.length" bloque class="mt-4" :cargando="enviando" @click="enviar">Enviar pedido al negocio</UiButton>
  </UiBottomSheet>
</template>
