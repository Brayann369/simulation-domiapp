<script setup lang="ts">
// V10, La Plaza, Fase 5 (CU-101): conversaciones del Mercado, como comprador o como vendedor. Usan el
// chat de Trabajos, pero no salen en sus chats. Las cerradas quedan en el historial.
import { computed } from 'vue'
import { MessagesSquare } from 'lucide-vue-next'
import { api, type ResumenChatTrabajo } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiAvatar from '@/design/UiAvatar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import UiImagen from '@/design/UiImagen.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useDatos } from '@/composables/useDatos'
import { useAhora } from '@/composables/useAhora'
import { useSesion } from '@/stores/sesion'
import { fecha, hora } from '@/domain/formato'

const sesion = useSesion()
const ahora = useAhora(60_000)
const { datos: chats, cargando, error, reintentar } = useDatos(() => api.plaza.chats())
const abiertos = computed(() => (chats.value ?? []).filter((c) => c.abierto))
const historial = computed(() => (chats.value ?? []).filter((c) => !c.abierto))

const cuando = (t: number) => (fecha(t) === fecha(ahora.value) ? hora(t) : fecha(t))
const volver = computed(() => (sesion.prestador ? '/p/plaza?seccion=mercado' : '/c/plaza?seccion=mercado'))
const detalle = (c: ResumenChatTrabajo) => `${c.plaza?.soyVendedor ? 'Te escribe por' : 'Le escribiste por'} ${c.plaza?.titulo ?? 'una publicación'}`
</script>

<template>
  <UiTopBar :atras="volver" titulo="Mensajes del Mercado" />
  <main class="pb-seguro px-4 pt-2">
    <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
    <div v-else-if="cargando" class="flex flex-col gap-2"><UiSkeleton alto="4.5rem" /><UiSkeleton alto="4.5rem" /></div>
    <UiEmptyState
      v-else-if="!chats?.length"
      :icono="MessagesSquare"
      titulo="Todavía no tienes mensajes"
      texto="Cuando le escribas a un vendedor del Mercado, o alguien te escriba por lo que vendes, la conversación queda aquí."
    />

    <template v-else>
      <section v-for="grupo in [{ titulo: '', lista: abiertos }, { titulo: 'Historial', lista: historial }]" :key="grupo.titulo">
        <h2 v-if="grupo.titulo && grupo.lista.length" class="mt-5 mb-1 text-sm font-semibold text-stone-500">{{ grupo.titulo }}</h2>
        <ul class="tarjeta divide-y divide-stone-100 overflow-hidden" :class="!grupo.lista.length && 'hidden'">
          <li v-for="c in grupo.lista" :key="c.id">
            <RouterLink :to="{ name: 'trabajos-chat', params: { id: c.id } }" class="flex min-h-18 items-center gap-3 px-4 py-3 active:bg-stone-50" :class="!c.abierto && 'opacity-75'">
              <div class="relative shrink-0">
                <UiAvatar :nombre="c.otro.nombre" :foto="c.otro.foto" :tamano="48" />
                <div v-if="c.plaza?.foto" class="absolute -right-1 -bottom-1 size-6 overflow-hidden rounded-md ring-2 ring-white"><UiImagen :src="c.plaza.foto" /></div>
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex items-baseline justify-between gap-2">
                  <p class="truncate font-semibold">{{ c.otro.nombre }}</p>
                  <span v-if="c.ultimo" class="shrink-0 text-xs text-stone-400">{{ cuando(c.ultimo.en) }}</span>
                </div>
                <p class="truncate text-xs text-stone-500">{{ detalle(c) }}</p>
                <div class="flex items-center justify-between gap-2">
                  <p class="truncate text-sm" :class="c.noLeidos ? 'font-semibold text-tinta' : 'text-stone-600'">
                    {{ c.ultimo ? `${c.ultimo.mio ? 'Tú: ' : ''}${c.ultimo.texto}` : 'Sin mensajes todavía' }}
                  </p>
                  <span v-if="c.noLeidos" class="grid min-w-5 shrink-0 place-items-center rounded-full bg-marca-500 px-1.5 text-xs font-bold text-white">
                    {{ c.noLeidos }}<span class="sr-only"> sin leer</span>
                  </span>
                </div>
              </div>
            </RouterLink>
          </li>
        </ul>
      </section>
    </template>
  </main>
</template>
