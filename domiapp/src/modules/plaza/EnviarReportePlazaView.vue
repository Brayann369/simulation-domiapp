<script setup lang="ts">
// V10, La Plaza, Fase 4 (CU-104, RN-86): el domiciliario manda lo que ve en la calle: de 1 a 3 fotos y
// una línea. La ubicación y la hora las pone el servidor. Un moderador lo revisa en PlazaSim; si sale
// como noticia, el domiciliario recibe el premio en el rodamiento. Máximo 5 al día.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Megaphone, Send, TriangleAlert } from 'lucide-vue-next'
import { api } from '@/api'
import { CONFIG } from '@/domain/config'
import { dinero, fechaHora } from '@/domain/formato'
import { errorReporte } from '@/domain/rules/plaza/reportes'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import UiFotos, { type FotoGuardada } from '@/design/UiFotos.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiImagen from '@/design/UiImagen.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import { useDatos } from '@/composables/useDatos'
import { useAccion } from '@/composables/useAccion'
import { useToasts } from '@/stores/toasts'
import { AVISO_REPORTE, ESTADO_REPORTE, textoSancion } from './textos'

const P = CONFIG.plaza
const router = useRouter()
const toasts = useToasts()

const { datos: perfil, cargando: cargandoPerfil, error, reintentar } = useDatos(() => api.plaza.miPerfil())
const { datos: mios } = useDatos(() => api.plaza.misReportes())

const texto = ref('')
const fotos = ref<FotoGuardada[]>([])
const mostrarNombre = ref(false)
const intento = ref(false)
const problema = computed(() => errorReporte({ texto: texto.value, fotos: fotos.value.length }))
const agotados = computed(() => mios.value?.restantesHoy === 0)

const accion = useAccion()
async function enviar() {
  intento.value = true
  if (problema.value || agotados.value) return
  const r = await accion.ejecutar(() => api.plaza.enviarReporte({ texto: texto.value, fotos: fotos.value.map((f) => ({ tipo: 'imagen', ...f })), mostrarNombre: mostrarNombre.value }))
  if (!r) return
  toasts.exito('Reporte enviado. Un moderador lo revisa')
  texto.value = ''
  fotos.value = []
  mostrarNombre.value = false
  intento.value = false
}
</script>

<template>
  <UiTopBar atras titulo="Enviar reporte" />
  <main class="pb-seguro flex min-w-0 flex-col gap-5 px-4 pt-2">
    <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
    <div v-else-if="cargandoPerfil || !perfil" class="flex flex-col gap-3"><UiSkeleton alto="3rem" /><UiSkeleton alto="10rem" /></div>
    <UiEmptyState v-else-if="!perfil.puedeReportar" :icono="Megaphone" titulo="Los reportes los envían los domiciliarios" texto="Si viste algo, cuéntalo en Comunidad." />
    <template v-else-if="perfil.sancion">
      <UiEmptyState :icono="Megaphone" titulo="Por ahora no puedes enviar reportes" :texto="textoSancion(perfil.sancion)" />
    </template>
    <form v-else class="flex flex-col gap-5" novalidate @submit.prevent="enviar">
      <p class="flex gap-2 rounded-2xl bg-amber-50 px-3 py-2.5 text-sm font-medium text-amber-900" role="note">
        <TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{{ AVISO_REPORTE }}</span>
      </p>
      <p class="text-sm text-stone-600">
        Cuéntanos lo que ves en la calle: un accidente, un derrumbe, un corte de agua. Si lo publicamos como noticia, te descontamos {{ dinero(P.premioReportePesos) }} del rodamiento de ese día.
      </p>

      <UiFotos v-model="fotos" etiqueta="Fotos" :maximo="P.maxFotosReporte" :lado-max="P.ladoMayorFotoPx" :lado-miniatura="P.ladoMiniaturaPx" :calidad="P.calidadFoto" :ayuda="`De 1 a ${P.maxFotosReporte}`" />

      <div class="flex flex-col gap-1">
        <UiInput v-model="texto" etiqueta="Qué está pasando" placeholder="Ej.: Choque frente al parque, hay trancón" :maxlength="P.maxCaracteresReporte" />
        <p class="self-end text-xs text-stone-500" aria-live="polite">{{ texto.length }} / {{ P.maxCaracteresReporte }}</p>
      </div>

      <label class="flex min-h-11 items-center gap-3 text-sm font-medium text-stone-700">
        <input v-model="mostrarNombre" type="checkbox" class="size-5 accent-marca-600" />
        Mostrar mi nombre en la noticia
      </label>
      <p class="-mt-3 text-xs text-stone-500">Si no lo marcas, sale como "Reportado por un domiciliario DomiApp". La ubicación y la hora se agregan solas.</p>

      <p v-if="mios" class="text-sm text-stone-600" aria-live="polite">
        {{ agotados ? `Ya enviaste los ${P.maxReportesDiaDomiciliario} reportes de hoy. Mañana puedes enviar más.` : `Te quedan ${mios.restantesHoy} de ${P.maxReportesDiaDomiciliario} hoy.` }}
      </p>
      <p v-if="(intento && problema) || accion.error.value" class="text-sm text-peligro" role="alert">{{ (intento && problema) || accion.error.value }}</p>
      <UiButton tipo="submit" bloque :cargando="accion.cargando.value" :deshabilitado="agotados"><Send class="size-5" aria-hidden="true" />Enviar reporte</UiButton>
    </form>

    <section v-if="perfil?.puedeReportar && mios?.reportes.length" class="flex flex-col gap-2" aria-labelledby="tus-reportes">
      <h2 id="tus-reportes" class="text-base font-bold">Tus reportes</h2>
      <ul class="flex flex-col gap-2">
        <li v-for="r in mios.reportes" :key="r.id" class="tarjeta flex gap-3 p-3">
          <div v-if="r.fotos[0]" class="size-16 shrink-0 overflow-hidden rounded-xl"><UiImagen :src="r.fotos[0].refMiniatura" /></div>
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <p class="text-sm break-words">{{ r.texto }}</p>
            <div class="flex flex-wrap items-center gap-2 text-xs text-stone-500">
              <UiBadge :tono="ESTADO_REPORTE[r.estado].tono">{{ ESTADO_REPORTE[r.estado].texto }}</UiBadge>
              <span>{{ fechaHora(r.creadoEn) }}</span>
            </div>
            <p v-if="r.estado === 'publicado'" class="text-xs text-emerald-800">
              {{ r.premio ? `−${dinero(r.premio)} en tu rodamiento. ` : '' }}
              <button type="button" class="font-semibold underline" @click="router.push({ name: 'plaza-publicacion', params: { id: r.publicacionId! } })">Ver la noticia</button>
            </p>
            <p v-else-if="r.estado === 'descartado'" class="text-xs text-stone-500">{{ r.motivoDescarte ? `${r.motivoDescarte}. ` : '' }}No te afecta en nada.</p>
          </div>
        </li>
      </ul>
    </section>
  </main>
</template>
