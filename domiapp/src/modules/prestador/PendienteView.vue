<script setup lang="ts">
// Registro pendiente de aprobación (CU-06 paso 3) o rechazado con motivo (CU-10 flujo 3a).
import { computed, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { Hourglass, LogOut, TriangleAlert } from 'lucide-vue-next'
import { api } from '@/api'
import UiButton from '@/design/UiButton.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import { NOMBRE_DOCUMENTO } from '@/domain/config'
import { fechaHora } from '@/domain/formato'
import type { TipoDocumento } from '@/domain/types'
import { useSesion } from '@/stores/sesion'
import { useAccion } from '@/composables/useAccion'
import EstadoDocumento from './EstadoDocumento.vue'

const sesion = useSesion()
const router = useRouter()
const p = computed(() => sesion.prestador!)
const rechazada = computed(() => p.value.estadoCuenta === 'rechazada')
const rechazados = computed(() => p.value.documentos.filter((d) => d.estado === 'rechazado'))
const nuevas = reactive<Partial<Record<TipoDocumento, string>>>({})
const listo = computed(() => rechazados.value.every((d) => nuevas[d.tipo]))
const { cargando, error, ejecutar } = useAccion()

async function reenviar() {
  await ejecutar(
    () => api.perfil.actualizarDocumentos({ documentos: rechazados.value.map((d) => ({ tipo: d.tipo, foto: nuevas[d.tipo]! })) }),
    { exito: 'Enviamos tus correcciones a revisión' },
  )
}

async function salir() {
  await sesion.cerrarSesion()
  await router.replace({ name: 'bienvenida' })
}
</script>

<template>
  <main v-if="sesion.prestador" class="pt-seguro pb-seguro px-5 pb-8">
    <div class="flex justify-end py-2">
      <button class="flex items-center gap-1 text-sm font-semibold text-stone-500" @click="salir"><LogOut class="size-4" />Salir</button>
    </div>

    <div class="flex flex-col items-center text-center">
      <div class="flex size-20 items-center justify-center rounded-full" :class="rechazada ? 'bg-rose-50 text-peligro' : 'bg-amber-50 text-alerta'">
        <TriangleAlert v-if="rechazada" class="size-10" />
        <Hourglass v-else class="size-10" />
      </div>
      <h1 class="mt-4 text-2xl font-extrabold">{{ rechazada ? 'Hay que corregir algo' : 'Estamos revisando tu registro' }}</h1>
      <p class="mt-1 text-stone-500">
        <template v-if="rechazada">Revisa el motivo, vuelve a subir lo que se rechazó y envíalo de nuevo.</template>
        <template v-else>El equipo de DomiApp revisa tus documentos a mano. Te avisaremos aquí cuando esté listo.</template>
      </p>
      <p v-if="!rechazada && p.registroEnviadoEn" class="mt-2 text-xs text-stone-400">Enviado el {{ fechaHora(p.registroEnviadoEn) }}</p>
    </div>

    <div v-if="rechazada && p.motivoRechazo" class="mt-6 rounded-2xl bg-rose-50 p-4 text-sm text-rose-900" role="alert">
      <b>Motivo:</b> {{ p.motivoRechazo }}
    </div>

    <ul class="tarjeta mt-6 divide-y divide-stone-100">
      <li v-for="d in p.documentos" :key="d.tipo" class="flex items-center justify-between gap-3 p-4">
        <span class="font-medium">{{ NOMBRE_DOCUMENTO[d.tipo] }}</span>
        <EstadoDocumento :estado="d.estado" />
      </li>
    </ul>

    <section v-if="rechazada" class="mt-6 flex flex-col gap-5">
      <h2 class="text-lg font-bold">Vuelve a subir</h2>
      <UiPhotoPicker v-for="d in rechazados" :key="d.tipo" v-model="nuevas[d.tipo]" :etiqueta="NOMBRE_DOCUMENTO[d.tipo]!" :ayuda="d.motivoRechazo" />
      <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
      <UiButton bloque :deshabilitado="!listo" :cargando="cargando" @click="reenviar">Enviar de nuevo</UiButton>
    </section>
  </main>
</template>
