<script setup lang="ts">
// V10 · Simulador, La Plaza: los seis escenarios de P13 (sección 17) juntos y en orden. Los cuatro primeros
// estaban repartidos por PlazaSim (Fases 3 a 5); la Fase 6 agrega "Vecino nuevo" y "Tope de alertas".
import { computed, onBeforeUnmount, ref } from 'vue'
import { ApiError, mensajeDe } from '@/api'
import UiButton from '@/design/UiButton.vue'
import { escuchar } from '@/mock/bus'
import { plazaAdmin, plazaModeracionSim, plazaNoticiasSim } from '@/mock/server/plaza/admin'
import { plazaMercadoSim } from '@/mock/bots/plaza'
import { plazaBotsSim } from '@/mock/bots/plazaActividad'
import { CONFIG } from '@/domain/config'
import { useToasts } from '@/stores/toasts'

const P = CONFIG.plaza
const toasts = useToasts()
const version = ref(0)
const quitar = escuchar(() => version.value++)
onBeforeUnmount(quitar)

const publicadas = computed(() => (version.value, plazaAdmin.publicadas()))
const mercado = computed(() => (version.value, plazaMercadoSim.mercado().filter((m) => m.estado === 'publicada')))
const paraDenunciar = ref('')
const paraVender = ref('pl-m-bici')

/** Un error del simulador (Error) o de la API (ApiError), listo para mostrar. */
const textoError = (e: unknown) => (e instanceof ApiError || !(e instanceof Error) ? mensajeDe(e) : e.message)

function correr(accion: () => string) {
  try {
    toasts.mostrar(accion())
  } catch (e) {
    toasts.mostrar(textoError(e), 'error')
  }
}

const accidente = () => correr(() => (plazaNoticiasSim.accidenteEnElParque(), 'Llegó un reporte nuevo: conviértelo en noticia urgente actuando como administrador'))
const vecinoNuevo = () => correr(() => plazaBotsSim.vecinoNuevo())
function denuncias() {
  const id = paraDenunciar.value || publicadas.value[0]?.id
  if (!id) return
  correr(() => {
    if (!plazaModeracionSim.vecinosDenuncian(id)) throw new Error('Ya la denunciaron todos los vecinos bot')
    return 'Los vecinos la denunciaron'
  })
}
const venta = () => correr(() => plazaMercadoSim.ventaConDomicilio(paraVender.value))
const adelantar = (dias: number) => correr(() => (plazaMercadoSim.adelantarDias(dias), `Reloj adelantado ${dias} días`))
function tope() {
  correr(() => {
    const r = plazaBotsSim.topeDeAlertas()
    const sin = r.publicadas - r.conAlerta
    return `La alcaldía publicó ${r.publicadas} urgente(s): ${r.conAlerta} con alerta y ${sin} sin alerta`
  })
}
</script>

<template>
  <div class="mt-4 rounded-lg border border-stone-200 p-3">
    <h3 class="text-sm font-semibold">Escenarios de La Plaza</h3>
    <p class="mt-1 text-xs text-stone-500">Los seis de la demo v10, en orden. Cada uno dice qué hacer después.</p>

    <h4 class="mt-3 text-sm font-semibold">1. Accidente en el parque</h4>
    <p class="mt-1 text-xs text-stone-500">Un domiciliario bot manda un reporte con foto. Conviértelo abajo, en "Reportes de domiciliarios", en noticia urgente actuando como administrador: la alerta llega a todas las pestañas del municipio.</p>
    <UiButton class="mt-2" tamano="sm" variante="secundario" @click="accidente">El domiciliario reporta</UiButton>

    <h4 class="mt-4 text-sm font-semibold">2. Vecino nuevo</h4>
    <p class="mt-1 text-xs text-stone-500">Un vecino bot que nunca había publicado acepta las reglas y pregunta algo en Comunidad. Queda en revisión: apruébalo en "En revisión" y aparece en el feed de todos.</p>
    <UiButton class="mt-2" tamano="sm" variante="secundario" @click="vecinoNuevo">Un vecino nuevo publica</UiButton>

    <h4 class="mt-4 text-sm font-semibold">3. Denuncias</h4>
    <p class="mt-1 text-xs text-stone-500">Los vecinos bot denuncian la publicación elegida hasta que se oculta sola ({{ P.denunciasParaOcultar }} de personas distintas).</p>
    <select v-model="paraDenunciar" aria-label="Publicación para denunciar" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base">
      <option value="">La más reciente</option>
      <option v-for="p in publicadas" :key="p.id" :value="p.id">{{ p.texto.slice(0, 60) }}</option>
    </select>
    <UiButton class="mt-2" tamano="sm" variante="secundario" @click="denuncias">Los vecinos la denuncian</UiButton>

    <h4 class="mt-4 text-sm font-semibold">4. Venta con domicilio</h4>
    <p class="mt-1 text-xs text-stone-500">
      Un vecino bot le escribe al vendedor y pide que se lo traigan. Entra como el vendedor (la bicicleta es de Andrés, "Cliente verificado") para confirmar la recogida; luego el
      vecino pide el mandado y le llega a un domiciliario.
    </p>
    <select v-model="paraVender" aria-label="Publicación del Mercado para comprar" class="mt-2 w-full rounded-lg bg-stone-100 px-3 py-2 text-base">
      <option v-for="m in mercado" :key="m.id" :value="m.id">{{ m.titulo }} ({{ m.vendedor }})</option>
    </select>
    <UiButton class="mt-2" tamano="sm" variante="secundario" @click="venta">Un vecino la compra</UiButton>

    <h4 class="mt-4 text-sm font-semibold">5. Vencimiento</h4>
    <p class="mt-1 text-xs text-stone-500">
      Adelanta el reloj de toda la simulación: con {{ P.diasVigenciaMercado - P.diasAvisoVencimiento }} días llegan los avisos; con {{ P.diasAvisoVencimiento }} más, las publicaciones
      vencen y se pueden renovar desde Mis publicaciones.
    </p>
    <div class="mt-2 flex flex-wrap gap-2">
      <UiButton tamano="sm" variante="secundario" @click="adelantar(P.diasVigenciaMercado - P.diasAvisoVencimiento)">Adelantar {{ P.diasVigenciaMercado - P.diasAvisoVencimiento }} días</UiButton>
      <UiButton tamano="sm" variante="secundario" @click="adelantar(P.diasAvisoVencimiento)">Adelantar {{ P.diasAvisoVencimiento }} días más</UiButton>
    </div>

    <h4 class="mt-4 text-sm font-semibold">6. Tope de alertas</h4>
    <p class="mt-1 text-xs text-stone-500">
      La alcaldía publica noticias urgentes hasta llenar el cupo de {{ P.maxAlertasDiaMunicipio }} alertas de hoy, más una: esa sale urgente y fijada, pero sin alerta (RN-75), y a la
      alcaldía le llega el aviso.
    </p>
    <UiButton class="mt-2" tamano="sm" variante="secundario" @click="tope">La alcaldía publica urgentes</UiButton>
  </div>
</template>
