<script setup lang="ts">
// V10 (P13, CU-90): detalle de una publicación. Fotos en carrusel, texto, precio en el Mercado y
// contadores. El autor ve el estado con su motivo, Editar y Eliminar (CU-95). Comentarios, Me gusta,
// Compartir y Denunciar llegan en las fases 2 y 3; Escribir al vendedor y Pedir que me lo traigan, en la 5.
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { FileX, Heart, MapPin, MessageCircle, PenLine, Pin, Tag, Trash2, TriangleAlert } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiCarrusel from '@/design/UiCarrusel.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useDatos } from '@/composables/useDatos'
import { useAccion } from '@/composables/useAccion'
import { useAhora } from '@/composables/useAhora'
import { fechaHora } from '@/domain/formato'
import AutorPlaza from './AutorPlaza.vue'
import { ESTADO_PLAZA, NOMBRE_SECCION, textoPrecio } from './textos'

const route = useRoute()
const router = useRouter()
const ahora = useAhora(60_000)
const id = String(route.params.id)

const { datos: p, cargando, error } = useDatos(() => api.plaza.detalle(id))
const fotos = computed(() => (p.value?.medios ?? []).map((m, i) => ({ src: m.ref, alt: `Foto ${i + 1}` })))
const precio = computed(() => textoPrecio(p.value?.precio))

const hojaEliminar = ref(false)
const accion = useAccion()
async function eliminar() {
  hojaEliminar.value = false
  const ok = await accion.ejecutar(() => api.plaza.eliminar(id).then(() => true), { exito: 'Eliminada', toastError: true })
  if (ok) void router.replace({ name: 'plaza-mias' })
}
</script>

<template>
  <UiTopBar atras :titulo="p ? NOMBRE_SECCION[p.seccion] : 'La Plaza'" />
  <main class="pb-seguro flex min-w-0 flex-col gap-4 px-4 pt-2">
    <div v-if="cargando" class="flex flex-col gap-3"><UiSkeleton alto="3rem" /><UiSkeleton alto="16rem" /></div>
    <UiEmptyState v-else-if="error || !p" :icono="FileX" titulo="Esta publicación no está disponible" :texto="error ?? undefined" />
    <template v-else>
      <div v-if="p.propia && p.estado !== 'publicada'" class="rounded-2xl px-3 py-2.5 text-sm" :class="p.estado === 'rechazada' ? 'bg-rose-50 text-rose-900' : 'bg-amber-50 text-amber-900'" role="status">
        <p class="font-semibold">{{ ESTADO_PLAZA[p.estado].texto }}</p>
        <p>{{ ESTADO_PLAZA[p.estado].detalle }}</p>
        <p v-if="p.motivoEstado" class="mt-1">Motivo: {{ p.motivoEstado }}</p>
      </div>

      <div class="flex items-start justify-between gap-2">
        <AutorPlaza :autor="p.autor" :en="p.publicadaEn ?? p.creadaEn" :ahora="ahora" :tamano="44" />
        <div class="flex shrink-0 flex-col items-end gap-1">
          <UiBadge v-if="p.urgente" tono="peligro"><TriangleAlert class="mr-0.5 inline size-3.5 -translate-y-px" aria-hidden="true" />Urgente</UiBadge>
          <UiBadge v-if="p.fijada" tono="info"><Pin class="mr-0.5 inline size-3.5 -translate-y-px" aria-hidden="true" />Fijada</UiBadge>
        </div>
      </div>

      <div v-if="p.seccion === 'mercado'">
        <h1 class="text-2xl font-extrabold">{{ p.titulo }}</h1>
        <p v-if="precio" class="text-xl font-extrabold text-marca-700">{{ precio }}</p>
      </div>

      <UiCarrusel v-if="fotos.length" :fotos="fotos" />

      <p class="text-base whitespace-pre-line text-stone-800">{{ p.texto }}</p>
      <p v-if="p.creditoReportero" class="text-sm text-stone-500">{{ p.creditoReportero }}</p>

      <p class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-500">
        <span class="flex items-center gap-1"><Tag class="size-4" aria-hidden="true" />{{ p.categoria.nombre }}</span>
        <span class="flex items-center gap-1"><MapPin class="size-4" aria-hidden="true" />{{ p.municipio.nombre }}</span>
        <span v-if="p.editadaEn">Editada {{ fechaHora(p.editadaEn) }}</span>
      </p>

      <div class="flex items-center gap-5 border-t border-stone-200 pt-3 text-sm text-stone-600">
        <span class="flex items-center gap-1.5"><Heart class="size-5" aria-hidden="true" />{{ p.totalMeGusta }} Me gusta</span>
        <span class="flex items-center gap-1.5"><MessageCircle class="size-5" aria-hidden="true" />{{ p.totalComentarios }} comentarios</span>
      </div>

      <div v-if="p.puede.editar || p.puede.eliminar" class="flex flex-col gap-2">
        <UiButton v-if="p.puede.editar" variante="secundario" bloque @click="router.push({ name: 'plaza-publicar', query: { editar: p.id } })">
          <PenLine class="size-5" aria-hidden="true" />Editar
        </UiButton>
        <UiButton v-if="p.puede.eliminar" variante="fantasma" bloque :cargando="accion.cargando.value" @click="hojaEliminar = true">
          <Trash2 class="size-5" aria-hidden="true" />Eliminar
        </UiButton>
      </div>
    </template>
  </main>

  <UiBottomSheet v-model="hojaEliminar" titulo="¿Eliminar esta publicación?">
    <p class="mb-4 text-stone-600">Ya no la verá nadie. No se puede deshacer.</p>
    <div class="flex flex-col gap-2">
      <UiButton variante="peligro" bloque @click="eliminar">Sí, eliminar</UiButton>
      <UiButton variante="secundario" bloque @click="hojaEliminar = false">Cancelar</UiButton>
    </div>
  </UiBottomSheet>
</template>
