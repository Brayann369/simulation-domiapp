<script setup lang="ts">
// V10 · Simulador, La Plaza (Fase 6): los bots periódicos (P13, sección 17). Muestra cuándo le toca a cada
// uno, los prende o apaga y los hace actuar ya. También "Un vecino comenta" (Fase 2), que es lo mismo a mano.
import { computed, onBeforeUnmount, ref } from 'vue'
import { mensajeDe } from '@/api'
import UiButton from '@/design/UiButton.vue'
import { escuchar } from '@/mock/bus'
import { plazaAdmin } from '@/mock/server/plaza/admin'
import { plazaBotsSim, TAREAS_BOT_PLAZA } from '@/mock/bots/plazaActividad'
import type { TareaBotPlaza } from '@/mock/db'
import { CONFIG } from '@/domain/config'
import { fechaHora } from '@/domain/formato'
import { useToasts } from '@/stores/toasts'

const B = CONFIG.plaza.bots
const toasts = useToasts()
const version = ref(0)
const quitar = escuchar(() => version.value++)
onBeforeUnmount(quitar)

const activos = computed(() => (version.value, plazaBotsSim.activos()))
const agenda = computed(() => (version.value, plazaBotsSim.agenda()))
const TAREA: Record<TareaBotPlaza, string> = {
  comentario: `Un vecino comenta (cada ${B.minutosComentario.join(' a ')} min)`,
  meGusta: `Un vecino da Me gusta (cada ${B.minutosMeGusta.join(' a ')} min)`,
  comunicado: `La alcaldía publica un comunicado (cada ${B.horasComunicado.join(' a ')} h)`,
  promocion: `La panadería publica su promoción (a las ${B.horaPromocion} a. m.)`,
  reporte: `Un domiciliario envía un reporte (cada ${B.horasReporte.join(' a ')} h)`,
}

function activar(e: Event) {
  plazaBotsSim.activar((e.target as HTMLInputElement).checked)
}
function actuarYa() {
  try {
    const hechos = plazaBotsSim.actuarYa()
    toasts.mostrar(hechos.length ? hechos.join(' · ') : 'Los bots no encontraron nada que hacer')
  } catch (e) {
    toasts.mostrar(e instanceof Error ? e.message : mensajeDe(e), 'error')
  }
}

// --- Fase 2: un vecino comenta la publicación elegida ---
const publicadas = computed(() => (version.value, plazaAdmin.publicadas()))
const paraComentar = ref('')
function vecinoComenta() {
  const id = paraComentar.value || publicadas.value[0]?.id
  if (!id) return
  try {
    toasts.mostrar(`${plazaAdmin.vecinoComenta(id)} comentó`)
  } catch (e) {
    toasts.mostrar(mensajeDe(e), 'error')
  }
}
</script>

<template>
  <div>
    <h3 class="mt-5 text-sm font-semibold">Bots de La Plaza</h3>
    <p class="mt-1 text-xs text-stone-500">
      Actúan solos con el reloj simulado, solo con cuentas que no tienen un teléfono abierto. El vendedor bot del Mercado responde siempre, aunque estén apagados.
    </p>
    <label class="mt-2 flex items-center gap-2 text-sm font-medium">
      <input type="checkbox" class="size-4" :checked="activos" @change="activar" />Bots de La Plaza prendidos
    </label>
    <ul class="mt-2 flex flex-col gap-1 text-xs text-stone-600" aria-label="Turnos de los bots de La Plaza">
      <li v-for="k in TAREAS_BOT_PLAZA" :key="k">
        {{ TAREA[k] }} · <span class="text-stone-400">{{ agenda[k] ? `próximo: ${fechaHora(agenda[k]!)}` : 'sin turno todavía' }}</span>
      </li>
    </ul>
    <UiButton class="mt-2" tamano="sm" variante="secundario" :disabled="!activos" @click="actuarYa">Que actúen ya</UiButton>

    <h3 class="mt-5 text-sm font-semibold">Un vecino comenta · CU-98</h3>
    <p class="mt-1 text-xs text-stone-500">Un vecino bot comenta la publicación elegida. Si es de la cuenta con la que entraste, te llega el aviso.</p>
    <select v-model="paraComentar" aria-label="Publicación para comentar" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base">
      <option value="">La más reciente</option>
      <option v-for="p in publicadas" :key="p.id" :value="p.id">{{ p.texto.slice(0, 60) }}</option>
    </select>
    <UiButton class="mt-2" tamano="sm" variante="secundario" @click="vecinoComenta">Comentar como vecino</UiButton>
  </div>
</template>
