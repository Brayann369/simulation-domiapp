<script setup lang="ts">
// V10 · Simulador, sección La Plaza (P13). Fase 1: la cola de publicaciones en revisión (CU-105),
// con Aprobar y Rechazar con motivo. El simulador actúa como el moderador o el administrador
// sembrados, así queda registrado quién aprobó (plazaAcciones).
import { computed, onBeforeUnmount, ref } from 'vue'
import { mensajeDe } from '@/api'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import { escuchar } from '@/mock/bus'
import { leer } from '@/mock/db'
import { plazaAdmin } from '@/mock/server/plaza/admin'
import { fechaHora } from '@/domain/formato'
import { useToasts } from '@/stores/toasts'
import { NOMBRE_SECCION } from '@/modules/plaza/textos'

const toasts = useToasts()
const version = ref(0)
const quitar = escuchar(() => version.value++)
onBeforeUnmount(quitar)

const moderadores = computed(() => (version.value, plazaAdmin.moderadores()))
const actor = ref(moderadores.value[0]?.id ?? '')
const pendientes = computed(() => (version.value, plazaAdmin.pendientes()))
const publicadas = computed(() => (version.value, leer().plazaPublicaciones.filter((p) => p.estado === 'publicada').length))
const motivo = ref<Record<string, string>>({})

// --- Fase 2 ---
const publicadasLista = computed(() => (version.value, plazaAdmin.publicadas()))
const paraComentar = ref('')
function vecinoComenta() {
  const id = paraComentar.value || publicadasLista.value[0]?.id
  if (!id) return
  try {
    toasts.mostrar(`${plazaAdmin.vecinoComenta(id)} comentó`)
  } catch (e) {
    toasts.mostrar(mensajeDe(e), 'error')
  }
}

function intentar(accion: () => void, exito: string) {
  try {
    accion()
    toasts.mostrar(exito)
  } catch (e) {
    toasts.mostrar(mensajeDe(e), 'error')
  }
}

function aprobar(id: string) {
  intentar(() => plazaAdmin.aprobar(id, actor.value), 'Publicación aprobada')
}

function rechazar(id: string) {
  intentar(() => {
    plazaAdmin.rechazar(id, (motivo.value[id] ?? '').trim(), actor.value)
    delete motivo.value[id]
  }, 'Publicación rechazada')
}
</script>

<template>
  <section class="tarjeta p-4">
    <h2 class="font-bold">La Plaza · CU-89 en adelante</h2>
    <p class="mt-1 text-xs text-stone-500">{{ publicadas }} publicadas · {{ pendientes.length }} en revisión</p>

    <label class="mt-3 block text-sm font-semibold" for="plaza-actor">Actuar como</label>
    <select id="plaza-actor" v-model="actor" class="mt-1 w-full rounded-lg bg-stone-100 px-3 py-2 text-base">
      <option v-for="m in moderadores" :key="m.id" :value="m.id">{{ m.nombre }} ({{ m.rol === 'admin' ? 'administrador' : 'moderador' }})</option>
    </select>

    <h3 class="mt-4 text-sm font-semibold">En revisión · CU-105</h3>
    <p v-if="!pendientes.length" class="mt-1 text-sm text-stone-500">No hay publicaciones esperando revisión.</p>
    <article v-for="p in pendientes" :key="p.id" class="mt-2 rounded-lg border border-stone-200 p-3" :aria-label="`Pendiente de ${p.autor.nombre}`">
      <div class="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <UiBadge>{{ NOMBRE_SECCION[p.seccion] }}</UiBadge>
        <span>{{ p.categoria.nombre }} · {{ p.municipio.nombre }}</span>
        <span>· {{ p.autor.nombre }} · {{ fechaHora(p.creadaEn) }}</span>
      </div>
      <p v-if="p.titulo" class="mt-1 font-semibold">{{ p.titulo }}</p>
      <p class="mt-1 line-clamp-3 text-sm">{{ p.texto }}</p>
      <p v-if="p.medios.length" class="mt-1 text-xs text-stone-500">{{ p.medios.length }} foto(s)</p>
      <input
        v-model="motivo[p.id]"
        :aria-label="`Motivo del rechazo de ${p.autor.nombre}`"
        placeholder="Motivo si la rechazas"
        class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base"
      />
      <div class="mt-2 flex gap-2">
        <UiButton tamano="sm" @click="aprobar(p.id)">Aprobar</UiButton>
        <UiButton tamano="sm" variante="peligro" :disabled="!motivo[p.id]?.trim()" @click="rechazar(p.id)">Rechazar</UiButton>
      </div>
    </article>

    <h3 class="mt-4 text-sm font-semibold">Un vecino comenta · CU-98</h3>
    <p class="mt-1 text-xs text-stone-500">Un vecino bot comenta la publicación elegida. Si es de la cuenta con la que entraste, te llega el aviso.</p>
    <select v-model="paraComentar" aria-label="Publicación para comentar" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base">
      <option value="">La más reciente</option>
      <option v-for="p in publicadasLista" :key="p.id" :value="p.id">{{ p.texto.slice(0, 60) }}</option>
    </select>
    <UiButton class="mt-2" tamano="sm" variante="secundario" @click="vecinoComenta">Comentar como vecino</UiButton>
  </section>
</template>
