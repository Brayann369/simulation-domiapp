<script setup lang="ts">
// V10 (P13, CU-98): comentarios de una publicación. Hilos del más antiguo al más nuevo, respuestas de
// un solo nivel (RN-79) y caja para escribir al final. Lo que comenta otro teléfono llega sin recargar.
// Fase 3: denunciar un comentario (CU-103) y, con una sanción vigente, el aviso en vez de la caja (RN-85).
import { computed, nextTick, ref } from 'vue'
import { Ban, MessageCircle, Send, X } from 'lucide-vue-next'
import { api, type ComentarioPlazaVista } from '@/api'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import { useDatos } from '@/composables/useDatos'
import { useAccion } from '@/composables/useAccion'
import { CONFIG } from '@/domain/config'
import { errorComentario } from '@/domain/rules/plaza/comentarios'
import ComentarioPlazaItem from './ComentarioPlazaItem.vue'
import HojaDenunciaPlaza from './HojaDenunciaPlaza.vue'
import { nombreDe } from './textos'

const props = defineProps<{ publicacionId: string; puedeComentar: boolean; total: number; ahora: number; bloqueo?: string | null }>()

const MAX = CONFIG.plaza.maxCaracteresComentario
const { datos: hilos, cargando, error, cargar, reintentar } = useDatos(() => api.plaza.comentarios(props.publicacionId))

const texto = ref('')
const respondiendo = ref<ComentarioPlazaVista | null>(null)
const intento = ref(false)
const problema = computed(() => errorComentario(texto.value))
const caja = ref<HTMLElement | null>(null)

async function responder(c: ComentarioPlazaVista) {
  respondiendo.value = c
  await nextTick()
  caja.value?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  caja.value?.querySelector('textarea')?.focus()
}

const enviar = useAccion()
async function comentar() {
  intento.value = true
  if (problema.value) return
  const ok = await enviar.ejecutar(() => api.plaza.comentar(props.publicacionId, texto.value, respondiendo.value?.id))
  if (!ok) return
  texto.value = ''
  intento.value = false
  respondiendo.value = null
  await cargar()
}

const porDenunciar = ref<ComentarioPlazaVista | null>(null)
const hojaDenuncia = ref(false)
function denunciar(c: ComentarioPlazaVista) {
  porDenunciar.value = c
  hojaDenuncia.value = true
}

const porEliminar = ref<ComentarioPlazaVista | null>(null)
const borrar = useAccion()
async function eliminar() {
  const c = porEliminar.value
  porEliminar.value = null
  if (!c) return
  await borrar.ejecutar(() => api.plaza.eliminarComentario(c.id), { exito: 'Comentario eliminado', toastError: true })
  await cargar()
}
</script>

<template>
  <section class="flex flex-col gap-3 border-t border-stone-200 pt-4" aria-labelledby="titulo-comentarios">
    <h2 id="titulo-comentarios" class="text-lg font-bold">Comentarios ({{ total }})</h2>

    <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
    <div v-else-if="cargando" class="flex flex-col gap-2"><UiSkeleton alto="3.5rem" /><UiSkeleton alto="3.5rem" /></div>
    <p v-else-if="!hilos?.length" class="flex items-center gap-2 text-sm text-stone-500">
      <MessageCircle class="size-4" aria-hidden="true" />{{ puedeComentar ? 'Nadie ha comentado. Sé el primero.' : 'Sin comentarios.' }}
    </p>
    <ul v-else class="flex flex-col gap-3" aria-label="Comentarios">
      <li v-for="h in hilos" :key="h.id">
        <ComentarioPlazaItem :c="h" :ahora="ahora" @responder="responder" @eliminar="porEliminar = $event" @denunciar="denunciar" />
      </li>
    </ul>

    <p v-if="bloqueo" class="flex gap-2 rounded-2xl bg-rose-50 px-3 py-2.5 text-sm text-rose-900" role="status">
      <Ban class="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{{ bloqueo }}</span>
    </p>
    <form v-else-if="puedeComentar" ref="caja" class="flex flex-col gap-2" novalidate @submit.prevent="comentar">
      <p v-if="respondiendo" class="flex items-center justify-between gap-2 rounded-xl bg-marca-50 px-3 py-1.5 text-sm text-marca-900">
        <span class="truncate">Respondiendo a {{ respondiendo.autor ? nombreDe(respondiendo.autor) : 'un comentario' }}</span>
        <button type="button" class="grid size-9 shrink-0 place-items-center rounded-full" aria-label="Cancelar la respuesta" @click="respondiendo = null">
          <X class="size-4" aria-hidden="true" />
        </button>
      </p>
      <UiInput
        v-model="texto"
        multilinea
        :etiqueta="respondiendo ? 'Tu respuesta' : 'Tu comentario'"
        placeholder="Escribe con respeto: aquí te leen tus vecinos"
        :maxlength="MAX"
        :error="(intento && problema) || enviar.error.value"
      />
      <div class="flex items-center justify-between gap-3">
        <span class="text-xs text-stone-500" aria-live="polite">{{ texto.length.toLocaleString('es-CO') }} / {{ MAX.toLocaleString('es-CO') }}</span>
        <UiButton tipo="submit" tamano="md" :cargando="enviar.cargando.value"><Send class="size-4" aria-hidden="true" />{{ respondiendo ? 'Responder' : 'Comentar' }}</UiButton>
      </div>
    </form>
  </section>

  <HojaDenunciaPlaza v-if="porDenunciar" v-model="hojaDenuncia" tipo="comentario" :objetivo-id="porDenunciar.id" @denunciado="cargar" />

  <UiBottomSheet :model-value="Boolean(porEliminar)" titulo="¿Eliminar tu comentario?" @update:model-value="(v: boolean) => !v && (porEliminar = null)">
    <p class="mb-4 text-stone-600">Ya no lo verá nadie. No se puede deshacer.</p>
    <div class="flex flex-col gap-2">
      <UiButton variante="peligro" bloque @click="eliminar">Sí, eliminar</UiButton>
      <UiButton variante="secundario" bloque @click="porEliminar = null">Cancelar</UiButton>
    </div>
  </UiBottomSheet>
</template>
