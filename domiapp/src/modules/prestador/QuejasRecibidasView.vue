<script setup lang="ts">
// CU-59: quejas recibidas este mes (x de 6), incluidas las automáticas por aceptar y no hacer el
// servicio (RN-30). Al llegar al máximo: aviso de cuenta en evaluación (RN-25).
import { computed } from 'vue'
import { AlertTriangle, ShieldAlert, ShieldCheck } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiButton from '@/design/UiButton.vue'
import UiProgreso from '@/design/UiProgreso.vue'
import { useDatos } from '@/composables/useDatos'
import TarjetaQueja from '@/modules/compartido/TarjetaQueja.vue'

const { datos: r, cargando, error, reintentar } = useDatos(() => api.moderacion.quejasRecibidas())
const maximo = computed(() => Math.max(1, r.value?.maximo ?? 6))
const delMes = computed(() => r.value?.delMes ?? 0)
const enEvaluacion = computed(() => delMes.value >= maximo.value)
const cerca = computed(() => !enEvaluacion.value && delMes.value >= maximo.value - 2 && delMes.value > 0)
const lista = computed(() => [...(r.value?.lista ?? [])].sort((a, b) => b.en - a.en))
const automaticas = computed(() => lista.value.filter((q) => q.automatica).length)
</script>

<template>
  <UiTopBar titulo="Quejas recibidas" :atras="true" />
  <main class="flex min-w-0 flex-col gap-4 p-4 pb-10">
    <template v-if="cargando && !r">
      <UiSkeleton alto="7rem" />
      <UiSkeleton alto="6rem" />
    </template>

    <UiEmptyState v-else-if="error && !r" :icono="AlertTriangle" titulo="No pudimos cargar tus quejas" :texto="error">
      <UiButton @click="reintentar">Reintentar</UiButton>
    </UiEmptyState>

    <template v-else-if="r">
      <!-- RN-25 -->
      <div v-if="enEvaluacion" class="flex items-start gap-3 rounded-2xl bg-rose-50 p-4 text-rose-900 ring-1 ring-rose-200" role="alert">
        <ShieldAlert class="mt-0.5 size-6 shrink-0" aria-hidden="true" />
        <div>
          <p class="font-bold">Tu cuenta está en evaluación</p>
          <p class="text-sm">
            Llegaste a {{ maximo }} quejas este mes. Atención al cliente revisará tu caso y puede suspender tu cuenta por 7 días.
          </p>
        </div>
      </div>

      <section class="tarjeta flex flex-col gap-3 p-4" aria-label="Quejas del mes">
        <div class="flex items-end justify-between gap-2">
          <div>
            <p class="text-sm text-stone-500">Este mes</p>
            <p class="text-3xl font-extrabold tabular-nums" :class="enEvaluacion ? 'text-peligro' : cerca ? 'text-alerta' : ''">
              {{ delMes }} <span class="text-lg font-bold text-stone-500">de {{ maximo }}</span>
            </p>
          </div>
          <p v-if="automaticas" class="pb-1 text-right text-sm text-stone-500">{{ automaticas }} {{ automaticas === 1 ? 'automática' : 'automáticas' }}</p>
        </div>
        <UiProgreso :valor="Math.min(1, delMes / maximo)" :tono="enEvaluacion || cerca ? 'alerta' : 'marca'" etiqueta="Quejas del mes sobre el máximo" />
        <p class="text-sm text-stone-500">
          Al llegar a {{ maximo }} tu cuenta pasa a evaluación. Aceptar un servicio y no hacerlo suma una queja automática.
        </p>
      </section>

      <UiEmptyState v-if="!lista.length" :icono="ShieldCheck" titulo="Sin quejas este mes" texto="¡Sigue así! Los clientes valoran la puntualidad y el buen trato." />

      <template v-else>
        <h2 class="text-lg font-extrabold">Detalle</h2>
        <TarjetaQueja v-for="q in lista" :key="q.id" :queja="q" mostrar-autor />
      </template>
    </template>
  </main>
</template>
