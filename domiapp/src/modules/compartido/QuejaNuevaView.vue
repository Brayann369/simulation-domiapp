<script setup lang="ts">
// CU-58 (cliente contra el domiciliario o el negocio) y queja del prestador contra el cliente (CU-26 2a).
// Llega con ?servicio=<id> o ?pedido=<id>. Categoría, descripción y foto opcional.
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Info } from 'lucide-vue-next'
import { api, mensajeDe, type CategoriaQueja } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiInput from '@/design/UiInput.vue'
import UiButton from '@/design/UiButton.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { fechaHora } from '@/domain/formato'
import { CATEGORIA_QUEJA, CATEGORIAS_DE, CHIP } from './moderacion'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const toasts = useToasts()

const unico = (x: unknown) =>
  typeof x === 'string' && x ? x : Array.isArray(x) && typeof x[0] === 'string' ? x[0] : undefined
const servicioId = unico(route.query.servicio)
const pedidoId = servicioId ? undefined : unico(route.query.pedido)
const soyPrestador = computed(() => !!sesion.prestador)

const categorias = computed(() => {
  const base = CATEGORIAS_DE[soyPrestador.value ? 'prestador' : 'cliente']
  // Un pedido es contra el negocio: el producto es lo más común.
  return pedidoId ? (['producto', 'cobro', 'demora', 'trato', 'otro'] as CategoriaQueja[]) : base
})
const sugerida = unico(route.query.categoria)
const categoria = ref<CategoriaQueja | null>(
  sugerida && categorias.value.includes(sugerida as CategoriaQueja)
    ? (sugerida as CategoriaQueja)
    : null,
)
const descripcion = ref('')
const foto = ref<string | undefined>()
const intentado = ref(false)
const enviando = ref(false)
const errorEnvio = ref<string | null>(null)

/** De qué se queja: "Tu servicio del 5 dic, 3:20 p. m." o el negocio del pedido. */
const contexto = ref<string | null>(null)
onMounted(async () => {
  try {
    if (servicioId) {
      const v = await api.servicios.obtener(servicioId)
      contexto.value = `${soyPrestador.value ? 'Servicio' : 'Tu servicio'} del ${fechaHora(v.servicio.creadoEn)}`
    } else if (pedidoId) {
      const p = await api.pedidos.obtener(pedidoId)
      contexto.value = `Tu pedido a ${p.negocio.nombre} del ${fechaHora(p.pedido.creadoEn)}`
    }
  } catch {
    contexto.value = null
  }
})

const MIN = 10
const errorCategoria = computed(() =>
  intentado.value && !categoria.value ? 'Elige una categoría' : null,
)
const errorDescripcion = computed(() =>
  intentado.value && descripcion.value.trim().length < MIN
    ? `Cuéntanos qué pasó (mínimo ${MIN} caracteres)`
    : null,
)

async function enviar() {
  intentado.value = true
  errorEnvio.value = null
  if (!categoria.value || descripcion.value.trim().length < MIN) return
  enviando.value = true
  try {
    await api.moderacion.presentarQueja({
      servicioId,
      pedidoId,
      categoria: categoria.value,
      descripcion: descripcion.value.trim(),
      foto: foto.value,
    })
    toasts.exito('Recibimos tu queja. Te avisamos cuando la revisemos.')
    await router.replace({ name: 'quejas' })
  } catch (e) {
    errorEnvio.value = mensajeDe(e)
  } finally {
    enviando.value = false
  }
}
</script>

<template>
  <UiTopBar :titulo="soyPrestador ? 'Queja sobre el cliente' : 'Presentar queja'" :atras="true" />
  <main>
    <form class="flex min-w-0 flex-col gap-5 p-4 pb-10" novalidate @submit.prevent="enviar">
      <p
        v-if="contexto"
        class="rounded-2xl bg-stone-100 px-4 py-3 text-sm font-medium text-stone-700"
      >
        {{ contexto }}
      </p>

      <fieldset class="flex flex-col gap-2">
        <legend class="mb-2 text-sm font-medium text-stone-700">¿Qué pasó?</legend>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Categoría">
          <button
            v-for="c in categorias"
            :key="c"
            type="button"
            :class="[
              CHIP,
              categoria === c
                ? 'bg-marca-500 text-white ring-marca-500'
                : 'bg-white text-stone-700 ring-stone-200',
            ]"
            :aria-pressed="categoria === c"
            @click="categoria = c"
          >
            <span aria-hidden="true">{{ CATEGORIA_QUEJA[c].emoji }}</span>{{
              CATEGORIA_QUEJA[c].texto
            }}
          </button>
        </div>
        <p v-if="errorCategoria" class="text-sm text-peligro">{{ errorCategoria }}</p>
      </fieldset>

      <UiInput
        v-model="descripcion"
        etiqueta="Cuéntanos con detalle"
        placeholder="Qué pasó, cuándo y cómo te afectó"
        multilinea
        :maxlength="1000"
        :error="errorDescripcion"
        :ayuda="`${descripcion.trim().length}/1000`"
      />

      <UiPhotoPicker
        v-model="foto"
        etiqueta="Foto (opcional)"
        ayuda="Una foto del producto, del recibo o de lo que pasó ayuda a resolver más rápido."
      />

      <p class="flex items-start gap-2 rounded-2xl bg-sky-50 p-3 text-sm text-sky-800">
        <Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        Atención al cliente revisa cada queja y te responde aquí mismo. Solo puedes presentar una
        queja por servicio.
      </p>

      <p v-if="errorEnvio" class="rounded-2xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">
        {{ errorEnvio }}
      </p>

      <UiButton tipo="submit" bloque :cargando="enviando">Enviar queja</UiButton>
    </form>
  </main>
</template>
