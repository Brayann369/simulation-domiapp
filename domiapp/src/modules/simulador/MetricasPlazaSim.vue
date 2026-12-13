<script setup lang="ts">
// V10 · Simulador, La Plaza (Fase 6): métricas de un municipio (P13, secciones 10 y 18). Es lo mismo que
// devuelve PlazaApi.metricas a un moderador.
import { computed, onBeforeUnmount, ref } from 'vue'
import { escuchar } from '@/mock/bus'
import { leer } from '@/mock/db'
import { plazaMetricasSim } from '@/mock/server/plaza/metricas'
import { CONFIG } from '@/domain/config'
import dayjs from 'dayjs'

const version = ref(0)
const quitar = escuchar(() => version.value++)
onBeforeUnmount(quitar)

const municipio = ref(CONFIG.municipios.inicial)
const municipios = computed(() => (version.value, leer().municipios))
const m = computed(() => (version.value, plazaMetricasSim.metricas(municipio.value)))
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const dia = (clave: string) => {
  const d = dayjs(clave)
  return `${DIAS[d.day()]} ${d.date()}`
}
</script>

<template>
  <div>
    <h3 class="mt-5 text-sm font-semibold">Métricas · últimos {{ CONFIG.plaza.diasMetricas }} días</h3>
    <select v-model="municipio" aria-label="Municipio de las métricas" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base">
      <option v-for="x in municipios" :key="x.id" :value="x.id">{{ x.nombre }}</option>
    </select>
    <dl class="mt-2 grid grid-cols-3 gap-2 text-center" aria-label="Totales de La Plaza">
      <div class="rounded-lg bg-stone-100 p-2">
        <dt class="text-xs text-stone-500">Publicaciones</dt>
        <dd class="text-lg font-bold">{{ m.totales.publicaciones }}</dd>
      </div>
      <div class="rounded-lg bg-stone-100 p-2">
        <dt class="text-xs text-stone-500">Personas</dt>
        <dd class="text-lg font-bold">{{ m.totales.visitantes }}</dd>
      </div>
      <div class="rounded-lg bg-stone-100 p-2">
        <dt class="text-xs text-stone-500">Compartidos</dt>
        <dd class="text-lg font-bold">{{ m.totales.compartidos }}</dd>
      </div>
      <div class="rounded-lg bg-stone-100 p-2">
        <dt class="text-xs text-stone-500">Mandados</dt>
        <dd class="text-lg font-bold">{{ m.totales.mandados }}</dd>
      </div>
      <div class="rounded-lg bg-stone-100 p-2">
        <dt class="text-xs text-stone-500">En revisión</dt>
        <dd class="text-lg font-bold">{{ m.totales.pendientes }}</dd>
      </div>
      <div class="rounded-lg bg-stone-100 p-2">
        <dt class="text-xs text-stone-500">Alertas hoy</dt>
        <dd class="text-lg font-bold">{{ m.totales.alertasHoy }}</dd>
      </div>
    </dl>
    <table class="mt-3 w-full text-right text-xs tabular-nums" aria-label="Métricas por día">
      <thead class="text-stone-500">
        <tr>
          <th class="py-1 text-left font-medium">Día</th>
          <th class="py-1 font-medium">Publ.</th>
          <th class="py-1 font-medium">Entraron</th>
          <th class="py-1 font-medium">Compart.</th>
          <th class="py-1 font-medium">Mandados</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="d in m.dias" :key="d.dia" class="border-t border-stone-100">
          <td class="py-1 text-left">{{ dia(d.dia) }}</td>
          <td class="py-1">{{ d.publicaciones }}</td>
          <td class="py-1">{{ d.visitantes }}</td>
          <td class="py-1">{{ d.compartidos }}</td>
          <td class="py-1">{{ d.mandados }}</td>
        </tr>
      </tbody>
    </table>
    <p class="mt-1 text-xs text-stone-500">"Personas" cuenta a cada quien una vez en el periodo; "Entraron" cuenta las de cada día. Mandados: los pedidos con "Pedir que me lo traigan".</p>
  </div>
</template>
