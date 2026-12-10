<script setup lang="ts">
// CU-69: rutas compartidas abiertas hacia el municipio del cliente. Precio fijo por pedido (RN-44),
// salida, hora límite, cupos y cuántos pedidos faltan para el mínimo (RN-45).
import { computed } from 'vue'
import { AlertTriangle, ArrowRight, Clock, Route, Users } from 'lucide-vue-next'
import { api, type RutaVista } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiButton from '@/design/UiButton.vue'
import UiBadge from '@/design/UiBadge.vue'
import { useDatos } from '@/composables/useDatos'
import { useAhora } from '@/composables/useAhora'
import { dinero } from '@/domain/formato'
import { cuando, ESTADO_RUTA_TEXTO, faltaPara, horaCo, plural } from './textos'

const ahora = useAhora(15_000)
const { datos, cargando, error, reintentar } = useDatos(() => api.negocios.rutas())
const lista = computed(() => [...(datos.value ?? [])].sort((a, b) => a.ruta.saleEn - b.ruta.saleEn))

const recibe = (r: RutaVista) => r.ruta.estado === 'abierta' && r.cuposLibres > 0 && r.ruta.cierraEn > ahora.value
</script>

<template>
  <UiTopBar titulo="Rutas compartidas" atras="/c/negocios" />

  <main class="flex min-w-0 flex-col gap-3 p-4">
    <p class="text-sm text-stone-600">
      Negocios de otros pueblos que salen hacia tu municipio. El domicilio tiene precio fijo por pedido y la ruta sale cuando completa el mínimo de pedidos.
    </p>

    <template v-if="cargando">
      <UiSkeleton v-for="i in 2" :key="i" alto="12rem" />
    </template>

    <UiEmptyState v-else-if="error && !datos" :icono="AlertTriangle" titulo="No pudimos cargar las rutas" :texto="error">
      <UiButton @click="reintentar">Reintentar</UiButton>
    </UiEmptyState>

    <UiEmptyState v-else-if="!lista.length" :icono="Route" titulo="No hay rutas abiertas" texto="Cuando un negocio de un pueblo vecino abra una ruta hacia ti, la verás aquí." />

    <article v-for="r in lista" v-else :key="r.ruta.id" class="tarjeta flex min-w-0 flex-col gap-3 p-4">
      <div class="flex items-center gap-3">
        <span class="text-3xl" aria-hidden="true">{{ r.negocio.emoji }}</span>
        <div class="min-w-0 flex-1">
          <h2 class="truncate font-bold">{{ r.negocio.nombre }}</h2>
          <p class="flex flex-wrap items-center gap-1 text-sm text-stone-600">
            {{ r.origen }} <ArrowRight class="size-3.5" aria-label="hacia" /> {{ r.destino }}
          </p>
        </div>
        <UiBadge :tono="r.ruta.estado === 'abierta' ? 'info' : r.ruta.estado === 'lista' ? 'exito' : 'neutro'">{{ ESTADO_RUTA_TEXTO[r.ruta.estado] }}</UiBadge>
      </div>

      <dl class="grid grid-cols-2 gap-2 text-sm">
        <div class="rounded-xl bg-stone-50 p-2.5">
          <dt class="text-stone-500">Domicilio por pedido</dt>
          <dd class="text-lg font-extrabold">{{ dinero(r.ruta.precioPorPedido) }}</dd>
        </div>
        <div class="rounded-xl bg-stone-50 p-2.5">
          <dt class="text-stone-500">Sale</dt>
          <dd class="font-bold">{{ cuando(r.ruta.saleEn, ahora) }}</dd>
        </div>
        <div class="rounded-xl bg-stone-50 p-2.5">
          <dt class="flex items-center gap-1 text-stone-500"><Clock class="size-3.5" aria-hidden="true" />Pide hasta</dt>
          <dd class="font-bold">{{ horaCo(r.ruta.cierraEn) }}</dd>
          <dd class="text-xs text-stone-500">{{ r.ruta.cierraEn > ahora ? `cierra ${faltaPara(r.ruta.cierraEn, ahora)}` : 'ya cerró' }}</dd>
        </div>
        <div class="rounded-xl bg-stone-50 p-2.5">
          <dt class="flex items-center gap-1 text-stone-500"><Users class="size-3.5" aria-hidden="true" />Cupos libres</dt>
          <dd class="font-bold" :class="!r.cuposLibres && 'text-peligro'">{{ r.cuposLibres }} de {{ r.ruta.cupos }}</dd>
        </div>
      </dl>

      <p v-if="r.faltanParaMinimo" class="rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
        {{ r.faltanParaMinimo === 1 ? 'Falta' : 'Faltan' }} {{ plural(r.faltanParaMinimo, 'pedido', 'pedidos') }} para que salga
      </p>
      <p v-else class="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">Ya completó el mínimo: sale seguro</p>

      <RouterLink
        v-if="r.miPedidoId"
        :to="`/c/pedidos/${r.miPedidoId}`"
        class="flex min-h-11 items-center justify-center rounded-2xl bg-marca-50 font-semibold text-marca-700 ring-1 ring-marca-200"
      >
        Ver mi pedido en esta ruta
      </RouterLink>
      <RouterLink
        v-else-if="recibe(r)"
        :to="{ path: `/c/negocios/${r.negocio.id}`, query: { ruta: r.ruta.id } }"
        class="flex min-h-13 items-center justify-center rounded-2xl bg-marca-500 font-semibold text-white"
      >
        Pedir en esta ruta
      </RouterLink>
      <p v-else class="text-center text-sm text-stone-500">{{ r.cuposLibres ? 'Ya no recibe pedidos' : 'Ya no quedan cupos' }}</p>
    </article>
  </main>
</template>
