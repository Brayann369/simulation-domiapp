<script setup lang="ts">
// V8 · Simulador, sección Moderación: quejas (en revisión, responder y resolver), casos en atención
// al cliente (CU-61), reabrir y cerrar el chat de un servicio terminado (CU-31) y aviso de
// prestadores con 6 quejas en el mes con el botón para suspenderlos 7 días (RN-25, CU-59).
import { computed, onBeforeUnmount, ref } from 'vue'
import { mensajeDe } from '@/api'
import UiButton from '@/design/UiButton.vue'
import UiBadge from '@/design/UiBadge.vue'
import { escuchar } from '@/mock/bus'
import { leer } from '@/mock/db'
import { admin } from '@/mock/server/admin'
import { moderacionAdmin } from '@/mock/server/moderacion'
import { PRESTADOR_CON_QUEJAS } from '@/mock/seed'
import { CONFIG } from '@/domain/config'
import { fechaHora } from '@/domain/formato'
import { NOMBRE_CATEGORIA } from '@/domain/rules/moderacion'
import { esPrestador } from '@/domain/types'
import { useToasts } from '@/stores/toasts'

const toasts = useToasts()
const version = ref(0)
const quitar = escuchar(() => version.value++)
onBeforeUnmount(quitar)

const quejas = computed(() => (version.value, moderacionAdmin.quejas()))
const casos = computed(() => (version.value, moderacionAdmin.casos()))
const terminados = computed(() => (version.value, moderacionAdmin.serviciosTerminados(8)))
const enEvaluacion = computed(() => (version.value, moderacionAdmin.enEvaluacion()))
const prestadores = computed(() => (version.value, leer().usuarios.filter(esPrestador).filter((p) => p.estadoCuenta === 'activa')))
const verTodas = ref(false)
const visibles = computed(() => (verTodas.value ? quejas.value : quejas.value.filter((q) => q.estado !== 'resuelta')))

const respuestas = ref<Record<string, string>>({})
const resoluciones = ref<Record<string, string>>({})
const prestadorPrueba = ref(PRESTADOR_CON_QUEJAS)

const ESTADO_QUEJA: Record<string, string> = { recibida: 'Recibida', en_revision: 'En revisión', resuelta: 'Resuelta' }
const ESTADO_SERVICIO: Record<string, string> = { finalizado: 'Finalizado', cancelado: 'Cancelado', archivado: 'Archivado' }
const nombreDe = (id?: string) => (id ? (leer().usuarios.find((u) => u.id === id)?.nombre ?? id) : '—')

function intentar(fn: () => void, exito?: string) {
  try {
    fn()
    if (exito) toasts.exito(exito)
  } catch (e) {
    toasts.error(mensajeDe(e))
  }
}

function responder(id: string, resolver: boolean) {
  intentar(() => {
    moderacionAdmin.responderQueja(id, respuestas.value[id] ?? '', resolver)
    respuestas.value[id] = ''
  }, resolver ? 'Queja resuelta' : 'Respuesta enviada')
}

function resolverCaso(id: string) {
  intentar(() => {
    moderacionAdmin.resolverCaso(id, resoluciones.value[id] ?? '')
    resoluciones.value[id] = ''
  }, 'Caso resuelto')
}
</script>

<template>
  <section class="tarjeta p-4">
    <h2 class="font-bold">Moderación · CU-31, CU-58 a CU-61</h2>

    <!-- RN-25: prestadores que llegaron a 6 quejas -->
    <div v-for="p in enEvaluacion" :key="p.prestadorId" class="mt-3 rounded-2xl border-2 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900">
      <p class="font-bold">⚠️ {{ p.nombre }} tiene {{ p.delMes }} quejas este mes</p>
      <p class="text-xs">Su cuenta está en evaluación (RN-25). Decide si la suspendes.</p>
      <UiButton tamano="sm" variante="peligro" class="mt-2" @click="intentar(() => admin.suspender(p.prestadorId), 'Cuenta suspendida 7 días')">
        Suspender {{ CONFIG.quejas.suspensionDias }} días
      </UiButton>
    </div>

    <!-- Quejas -->
    <div class="mt-3 flex items-center justify-between">
      <h3 class="text-sm font-semibold">Quejas</h3>
      <label class="flex items-center gap-1 text-xs text-stone-500">
        <input v-model="verTodas" type="checkbox" class="size-4 accent-sky-600" />Ver resueltas
      </label>
    </div>
    <p v-if="!visibles.length" class="mt-1 text-sm text-stone-500">No hay quejas por atender.</p>
    <div v-for="q in visibles" :key="q.id" class="mt-2 rounded-2xl bg-stone-50 p-3 text-sm">
      <div class="flex items-center justify-between gap-2">
        <p class="font-semibold">{{ NOMBRE_CATEGORIA[q.categoria] }}{{ q.automatica ? ' · automática' : '' }}</p>
        <UiBadge :tono="q.estado === 'resuelta' ? 'exito' : q.estado === 'en_revision' ? 'info' : 'peligro'">{{ ESTADO_QUEJA[q.estado] }}</UiBadge>
      </div>
      <p class="text-xs text-stone-500">
        {{ fechaHora(q.en) }} · de {{ q.autorNombre }} contra {{ q.contra.tipo }} {{ q.contraNombre }}{{ q.servicioId ? ` · ${q.servicioId}` : '' }}{{ q.pedidoId ? ` · ${q.pedidoId}` : '' }}
      </p>
      <p class="mt-1">{{ q.descripcion }}</p>
      <img v-if="q.foto?.startsWith('data:')" :src="q.foto" alt="Foto de la queja" class="mt-1 h-16 rounded-lg object-cover" />
      <p v-if="q.respuesta" class="mt-1 text-xs text-emerald-800">Respuesta: {{ q.respuesta }}</p>
      <template v-if="q.estado !== 'resuelta' && !q.automatica">
        <input v-model="respuestas[q.id]" placeholder="Respuesta para quien se quejó" class="mt-2 w-full rounded-lg bg-white px-3 py-2 text-sm" />
        <div class="mt-2 flex flex-wrap gap-2">
          <UiButton v-if="q.estado === 'recibida'" tamano="sm" variante="secundario" @click="intentar(() => moderacionAdmin.marcarEnRevision(q.id), 'En revisión')">En revisión</UiButton>
          <UiButton tamano="sm" variante="secundario" :deshabilitado="!respuestas[q.id]?.trim()" @click="responder(q.id, false)">Responder</UiButton>
          <UiButton tamano="sm" :deshabilitado="!respuestas[q.id]?.trim()" @click="responder(q.id, true)">Responder y resolver</UiButton>
        </div>
      </template>
    </div>

    <h3 class="mt-4 text-sm font-semibold">Quejas de prueba</h3>
    <div class="mt-2 flex items-center gap-2">
      <select v-model="prestadorPrueba" class="min-w-0 flex-1 rounded-lg bg-stone-100 px-2 py-2 text-sm">
        <option v-for="p in prestadores" :key="p.id" :value="p.id">{{ p.nombre }} ({{ moderacionAdmin.quejasDelMes(p.id) }}/{{ CONFIG.quejas.maximoMes }})</option>
      </select>
      <UiButton tamano="sm" variante="secundario" @click="intentar(() => moderacionAdmin.sembrarQuejas(prestadorPrueba, 1), 'Queja sembrada')">+1 queja</UiButton>
    </div>

    <!-- Casos (CU-61) -->
    <h3 class="mt-4 text-sm font-semibold">Casos en atención al cliente</h3>
    <p v-if="!casos.length" class="mt-1 text-sm text-stone-500">No hay casos.</p>
    <div v-for="c in casos" :key="c.id" class="mt-2 rounded-2xl bg-stone-50 p-3 text-sm">
      <div class="flex items-center justify-between gap-2">
        <p class="font-semibold">{{ c.titulo }}</p>
        <UiBadge :tono="c.estado === 'resuelto' ? 'exito' : 'peligro'">{{ c.estado === 'resuelto' ? 'Resuelto' : 'Abierto' }}</UiBadge>
      </div>
      <p class="text-xs text-stone-500">{{ fechaHora(c.abiertoEn) }} · {{ c.servicioId }} · lo ven {{ c.usuarioIds.map(nombreDe).join(', ') }}</p>
      <p class="mt-1">{{ c.motivo }}</p>
      <p v-if="c.resolucion" class="mt-1 text-xs text-emerald-800">Resolución: {{ c.resolucion }}</p>
      <template v-else>
        <input v-model="resoluciones[c.id]" placeholder="Cómo se resolvió" class="mt-2 w-full rounded-lg bg-white px-3 py-2 text-sm" />
        <UiButton tamano="sm" class="mt-2" :deshabilitado="!resoluciones[c.id]?.trim()" @click="resolverCaso(c.id)">Resolver caso</UiButton>
      </template>
    </div>

    <!-- Chat reabierto (CU-31) -->
    <h3 class="mt-4 text-sm font-semibold">Reabrir chat por reclamo</h3>
    <div v-for="s in terminados" :key="s.id" class="mt-2 flex items-center gap-2 rounded-2xl bg-stone-50 p-3 text-sm">
      <div class="min-w-0 flex-1">
        <p class="truncate font-semibold">{{ ESTADO_SERVICIO[s.estado] ?? s.estado }} · {{ s.id }}</p>
        <p class="truncate text-xs text-stone-500">{{ nombreDe(s.clienteId) }} ↔ {{ nombreDe(s.prestadorId) }} · {{ fechaHora(s.finalizadoEn ?? s.creadoEn) }}</p>
      </div>
      <UiButton v-if="s.chatReabierto" tamano="sm" variante="peligro" @click="intentar(() => moderacionAdmin.cerrarChat(s.id), 'Chat cerrado')">Cerrar chat</UiButton>
      <UiButton v-else tamano="sm" variante="secundario" @click="intentar(() => moderacionAdmin.reabrirChat(s.id), 'Chat reabierto')">Reabrir chat</UiButton>
    </div>
  </section>
</template>
