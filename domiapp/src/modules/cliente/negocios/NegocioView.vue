<script setup lang="ts">
// Perfil del negocio: portada, datos, horario, fotos, catálogo por secciones con carrito, reseñas,
// favorito (CU-56) y "Escribir al negocio" (CU-30). Si tiene rutas abiertas hacia el municipio del
// cliente, deja pedir "en la ruta" con precio fijo (CU-69, RN-44).
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { AlertTriangle, Clock, Heart, Info, MapPin, MessageCircle, Minus, NotebookPen, Plus, Route, ShoppingBag, Star, Store } from 'lucide-vue-next'
import { api, mensajeDe, type RutaVista } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiButton from '@/design/UiButton.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiRating from '@/design/UiRating.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import { useDatos } from '@/composables/useDatos'
import { useAhora } from '@/composables/useAhora'
import { useCarrito } from '@/stores/carrito'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { dinero, fecha } from '@/domain/formato'
import HojaCarrito from './HojaCarrito.vue'
import { cuando, esImagen, horaCo, horaHorario, plural, porSeccion } from './textos'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const carrito = useCarrito()
const toasts = useToasts()
const ahora = useAhora(30_000)
const id = String(route.params.id)

const { datos: d, cargando, error, reintentar } = useDatos(() => api.negocios.obtener(id))
const n = computed(() => d.value?.negocio)
const secciones = computed(() => porSeccion(d.value?.productos ?? []))
const mismoMunicipio = computed(() => !!n.value && n.value.municipioId === sesion.cliente?.municipioId)

// ---------- favorito (CU-56) ----------
const favorito = ref<boolean | null>(null)
const esFavorito = computed(() => favorito.value ?? d.value?.favorito ?? false)
const marcando = ref(false)
async function alternarFavorito() {
  if (marcando.value) return
  const nuevo = !esFavorito.value
  favorito.value = nuevo
  marcando.value = true
  try {
    await api.negocios.marcarFavorito(id, nuevo)
    toasts.mostrar(nuevo ? 'Agregado a tus favoritos' : 'Quitado de tus favoritos')
  } catch (e) {
    favorito.value = !nuevo
    toasts.error(mensajeDe(e))
  } finally {
    marcando.value = false
  }
}

// ---------- rutas compartidas (CU-69) ----------
const rutaDisponible = (r: RutaVista) => r.ruta.estado === 'abierta' && r.cuposLibres > 0
const rutas = computed(() => (d.value?.rutas ?? []).filter((r) => r.ruta.estado === 'abierta'))
const rutaElegida = computed(() => {
  const rid = carrito.de(id).rutaId
  return rutas.value.find((r) => r.ruta.id === rid && rutaDisponible(r))
})
// Al cargar: la ruta que viene de "Rutas compartidas" (?ruta=) o, si el negocio es de otro
// municipio, la primera con cupo (no hay domicilio normal).
watch(
  d,
  (v) => {
    if (!v) return
    const pedida = typeof route.query.ruta === 'string' ? route.query.ruta : undefined
    const conCupo = rutas.value.filter(rutaDisponible)
    if (pedida && conCupo.some((r) => r.ruta.id === pedida)) carrito.elegirRuta(id, pedida)
    else if (!rutaElegida.value && !mismoMunicipio.value && conCupo[0]) carrito.elegirRuta(id, conCupo[0].ruta.id)
  },
  { once: true },
)
function elegirRuta(rid: string | undefined) {
  carrito.elegirRuta(id, rid)
}

// ---------- carrito ----------
const puedePedir = computed(() => !!d.value?.puedePedir && (mismoMunicipio.value || !!rutaElegida.value))
const cantidad = computed(() => carrito.cantidad(id))
const subtotal = computed(() => carrito.subtotal(id))
const hojaCarrito = ref(false)

// ---------- pedido escrito (CU-36: "escribirle lo que quiere") ----------
const hojaTexto = ref(false)
const textoLibre = ref('')
const enviandoTexto = ref(false)
async function enviarTexto() {
  const t = textoLibre.value.trim()
  if (!t) return
  enviandoTexto.value = true
  try {
    await api.pedidos.enviar({ negocioId: id, items: [], textoLibre: t, rutaId: rutaElegida.value?.ruta.id })
    textoLibre.value = ''
    hojaTexto.value = false
    toasts.exito('Enviamos tu pedido al negocio')
    await router.push(`/c/negocios/${id}/chat`)
  } catch (e) {
    toasts.error(mensajeDe(e))
  } finally {
    enviandoTexto.value = false
  }
}

// ---------- reseñas ----------
const todasResenas = ref(false)
const resenas = computed(() => {
  const r = [...(d.value?.resenas ?? [])].sort((a, b) => b.en - a.en)
  return todasResenas.value ? r : r.slice(0, 3)
})
</script>

<template>
  <UiTopBar :titulo="n?.nombre ?? 'Negocio'" :atras="true">
    <template v-if="n" #derecha>
      <button
        type="button"
        class="flex size-11 items-center justify-center rounded-full active:bg-rose-50"
        :aria-label="esFavorito ? 'Quitar de favoritos' : 'Agregar a favoritos'"
        :aria-pressed="esFavorito"
        @click="alternarFavorito"
      >
        <Heart class="size-6" :class="esFavorito ? 'fill-rose-500 text-rose-500' : 'text-stone-600'" />
      </button>
    </template>
  </UiTopBar>

  <main v-if="cargando" class="flex flex-col gap-3 p-4">
    <UiSkeleton alto="10rem" />
    <UiSkeleton alto="5rem" />
    <UiSkeleton v-for="i in 4" :key="i" alto="4rem" />
  </main>

  <UiEmptyState v-else-if="error && !d" :icono="AlertTriangle" titulo="No pudimos cargar el negocio" :texto="error">
    <UiButton @click="reintentar">Reintentar</UiButton>
  </UiEmptyState>

  <main v-else-if="d && n" class="min-w-0 pb-36">
    <!-- Portada -->
    <div class="flex h-36 items-center justify-center text-7xl" :style="{ backgroundColor: n.color }" aria-hidden="true">{{ n.emoji }}</div>

    <section class="relative -mt-5 flex flex-col gap-3 rounded-t-3xl bg-stone-50 px-4 pt-5">
      <div class="min-w-0">
        <h2 class="text-2xl leading-tight font-extrabold break-words">{{ n.nombre }}</h2>
        <p class="text-sm text-stone-500">{{ n.categorias.join(' · ') }}</p>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <UiRating :valor="n.calificacion" :total="n.totalResenas" />
          <UiBadge :tono="d.abierto ? 'exito' : 'neutro'">{{ d.abierto ? 'Abierto' : 'Cerrado' }}</UiBadge>
        </div>
      </div>

      <p v-if="n.descripcion" class="text-stone-700">{{ n.descripcion }}</p>

      <ul class="tarjeta flex flex-col divide-y divide-stone-100 text-sm">
        <li class="flex items-start gap-3 p-3">
          <MapPin class="mt-0.5 size-5 shrink-0 text-stone-500" aria-hidden="true" />
          <span class="min-w-0 break-words">{{ n.direccion }} · {{ d.municipio }}</span>
        </li>
        <li class="flex items-start gap-3 p-3">
          <Clock class="mt-0.5 size-5 shrink-0 text-stone-500" aria-hidden="true" />
          <span>Abre de {{ horaHorario(n.abre) }} a {{ horaHorario(n.cierra) }}</span>
        </li>
      </ul>

      <!-- Fotos del local -->
      <div v-if="n.fotos?.length" class="-mx-4 flex gap-2 overflow-x-auto px-4" aria-label="Fotos del negocio">
        <template v-for="(f, i) in n.fotos" :key="i">
          <img v-if="esImagen(f)" :src="f" :alt="`Foto ${i + 1} de ${n.nombre}`" class="size-24 shrink-0 rounded-2xl object-cover" />
          <div v-else class="flex size-24 shrink-0 items-center justify-center rounded-2xl bg-white text-5xl shadow-sm" role="img" :aria-label="`Foto ${i + 1} de ${n.nombre}`">{{ f }}</div>
        </template>
      </div>

      <UiButton variante="secundario" bloque @click="router.push(`/c/negocios/${id}/chat`)">
        <MessageCircle class="size-5" aria-hidden="true" /> Escribir al negocio
      </UiButton>

      <!-- No se le puede pedir (RN-38) -->
      <div v-if="!d.puedePedir" class="flex gap-3 rounded-2xl bg-amber-50 p-4 text-amber-900 ring-1 ring-amber-200" role="note">
        <Info class="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div class="min-w-0">
          <p class="font-semibold">Por ahora no puedes pedirle</p>
          <p class="text-sm">{{ d.motivoNoPedir ?? 'Este negocio no entrega en tu municipio en este momento.' }}</p>
        </div>
      </div>

      <!-- Rutas compartidas -->
      <fieldset v-if="d.puedePedir && rutas.length" class="tarjeta min-w-0 p-4">
        <legend class="sr-only">Cómo te llega</legend>
        <p class="flex items-center gap-2 font-bold"><Route class="size-5 text-sky-700" aria-hidden="true" /> ¿Cómo te llega?</p>
        <div class="mt-3 flex flex-col gap-2">
          <label
            v-if="mismoMunicipio"
            class="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl p-3 ring-1"
            :class="!rutaElegida ? 'bg-marca-50 ring-marca-300' : 'ring-stone-200'"
          >
            <input type="radio" name="entrega" class="size-5 shrink-0 accent-marca-500" :checked="!rutaElegida" @change="elegirRuta(undefined)" />
            <span class="min-w-0">
              <span class="block font-semibold">Domicilio normal</span>
              <span class="text-sm text-stone-500">El negocio te confirma el valor</span>
            </span>
          </label>
          <label
            v-for="r in rutas"
            :key="r.ruta.id"
            class="flex min-h-14 items-center gap-3 rounded-2xl p-3 ring-1"
            :class="[rutaElegida?.ruta.id === r.ruta.id ? 'bg-sky-50 ring-sky-300' : 'ring-stone-200', rutaDisponible(r) ? 'cursor-pointer' : 'opacity-60']"
          >
            <input
              type="radio"
              name="entrega"
              class="size-5 shrink-0 accent-sky-600"
              :checked="rutaElegida?.ruta.id === r.ruta.id"
              :disabled="!rutaDisponible(r)"
              @change="elegirRuta(r.ruta.id)"
            />
            <span class="min-w-0 flex-1">
              <span class="block font-semibold">En la ruta · {{ dinero(r.ruta.precioPorPedido) }} fijo</span>
              <span class="block text-sm text-stone-600">Sale {{ cuando(r.ruta.saleEn, ahora) }} · pide hasta las {{ horaCo(r.ruta.cierraEn) }}</span>
              <span class="block text-sm" :class="r.cuposLibres ? 'text-stone-500' : 'text-peligro'">
                {{ r.cuposLibres ? plural(r.cuposLibres, 'cupo libre', 'cupos libres') : 'Sin cupos' }}<template v-if="r.faltanParaMinimo">
                  · {{ r.faltanParaMinimo === 1 ? 'falta 1' : `faltan ${r.faltanParaMinimo}` }} para que salga</template
                >
              </span>
            </span>
          </label>
        </div>
      </fieldset>

      <!-- Catálogo -->
      <h3 class="mt-2 text-lg font-extrabold">Catálogo</h3>
      <p v-if="!secciones.length" class="text-sm text-stone-500">Este negocio aún no tiene catálogo. Escríbele lo que necesitas.</p>
      <section v-for="s in secciones" :key="s.seccion" class="min-w-0">
        <h4 class="mb-2 text-sm font-bold tracking-wide text-stone-500 uppercase">{{ s.seccion }}</h4>
        <ul class="tarjeta divide-y divide-stone-100">
          <li v-for="p in s.productos" :key="p.id" class="flex items-center gap-3 p-3">
            <span class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-3xl" aria-hidden="true">{{ p.emoji }}</span>
            <div class="min-w-0 flex-1">
              <p class="font-semibold break-words">{{ p.nombre }}</p>
              <p class="text-sm text-stone-600">{{ dinero(p.precio) }}</p>
            </div>
            <template v-if="puedePedir">
              <button
                v-if="!carrito.cantidadDe(id, p.id)"
                type="button"
                class="flex size-11 shrink-0 items-center justify-center rounded-full bg-marca-500 text-white active:bg-marca-600"
                :aria-label="`Agregar ${p.nombre}`"
                @click="carrito.agregar(p)"
              >
                <Plus class="size-5" />
              </button>
              <div v-else class="flex shrink-0 items-center rounded-full bg-marca-50 ring-1 ring-marca-200">
                <button type="button" class="flex size-11 items-center justify-center rounded-full text-marca-700" :aria-label="`Uno menos de ${p.nombre}`" @click="carrito.quitar(id, p.id)">
                  <Minus class="size-4" />
                </button>
                <span class="w-5 text-center font-bold text-marca-800">{{ carrito.cantidadDe(id, p.id) }}</span>
                <button type="button" class="flex size-11 items-center justify-center rounded-full text-marca-700" :aria-label="`Uno más de ${p.nombre}`" @click="carrito.agregar(p)">
                  <Plus class="size-4" />
                </button>
              </div>
            </template>
          </li>
        </ul>
      </section>

      <button
        v-if="puedePedir"
        type="button"
        class="tarjeta flex min-h-14 items-center gap-3 p-3 text-left active:scale-[0.99]"
        @click="hojaTexto = true"
      >
        <NotebookPen class="size-6 shrink-0 text-marca-600" aria-hidden="true" />
        <span class="min-w-0">
          <span class="block font-semibold">¿No está en el catálogo?</span>
          <span class="text-sm text-stone-500">Escribe tu pedido y el negocio te confirma</span>
        </span>
      </button>

      <!-- Reseñas -->
      <h3 class="mt-2 text-lg font-extrabold">Reseñas</h3>
      <p v-if="!resenas.length" class="text-sm text-stone-500">Aún no tiene reseñas.</p>
      <ul v-else class="flex flex-col gap-2">
        <li v-for="r in resenas" :key="r.id" class="tarjeta p-3">
          <div class="flex items-center justify-between gap-2">
            <p class="min-w-0 truncate font-semibold">{{ r.autor }}</p>
            <span class="flex shrink-0 items-center gap-0.5" :aria-label="`${r.estrellas} de 5 estrellas`">
              <Star v-for="i in 5" :key="i" class="size-4" :class="i <= r.estrellas ? 'fill-amber-400 text-amber-400' : 'text-stone-300'" aria-hidden="true" />
            </span>
          </div>
          <p v-if="r.texto" class="mt-1 text-sm break-words text-stone-700">{{ r.texto }}</p>
          <p class="mt-1 text-xs text-stone-400">{{ fecha(r.en) }}</p>
        </li>
      </ul>
      <UiButton v-if="d.resenas.length > 3" variante="fantasma" tamano="md" @click="todasResenas = !todasResenas">
        {{ todasResenas ? 'Ver menos' : `Ver las ${d.resenas.length} reseñas` }}
      </UiButton>
    </section>
  </main>

  <UiEmptyState v-else :icono="Store" titulo="Negocio no encontrado" />

  <!-- Barra flotante del carrito -->
  <div v-if="d && cantidad > 0" class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 px-4 pt-2">
    <button
      type="button"
      class="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-marca-500 px-4 text-white shadow-lg shadow-marca-500/30 active:scale-[0.99]"
      @click="hojaCarrito = true"
    >
      <span class="relative">
        <ShoppingBag class="size-6" aria-hidden="true" />
        <span class="absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full bg-white text-xs font-bold text-marca-700">{{ cantidad }}</span>
      </span>
      <span class="min-w-0 flex-1 truncate text-left font-semibold">Ver pedido · {{ plural(cantidad, 'producto', 'productos') }}</span>
      <span class="shrink-0 font-bold">{{ dinero(subtotal) }}</span>
    </button>
  </div>

  <HojaCarrito v-if="d && n" v-model="hojaCarrito" :negocio-id="id" :negocio-nombre="n.nombre" :ruta="rutaElegida" :ahora="ahora" />

  <UiBottomSheet v-model="hojaTexto" titulo="Escribe tu pedido">
    <label class="flex flex-col gap-1.5">
      <span class="text-sm text-stone-600">Cuéntale al negocio qué necesitas. Te confirma productos y total por el chat.</span>
      <textarea
        v-model="textoLibre"
        rows="4"
        maxlength="500"
        placeholder="Ej.: 2 libras de arroz, 1 aceite de 1 litro…"
        class="w-full resize-none rounded-2xl bg-stone-100 px-4 py-3 outline-none focus:bg-white focus:ring-1 focus:ring-marca-400"
      />
    </label>
    <p v-if="rutaElegida" class="mt-2 text-sm text-sky-800">Va en la ruta con domicilio fijo de {{ dinero(rutaElegida.ruta.precioPorPedido) }}.</p>
    <UiButton bloque class="mt-4" :cargando="enviandoTexto" :deshabilitado="!textoLibre.trim()" @click="enviarTexto">Enviar al negocio</UiButton>
  </UiBottomSheet>
</template>
