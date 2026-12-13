<script setup lang="ts">
// V10 (P13, CU-92, CU-93, CU-94 y CU-95): publicar o editar. El formulario cambia según la sección:
// en el Mercado pide título, precio o "A convenir" y de 1 a 5 fotos. Las fotos se comprimen y se
// guardan en el teléfono antes de enviar. Si la cuenta es nueva, avisa que quedará en revisión (RN-69,
// RN-71). Las reglas las valida el servidor; aquí solo se reflejan para avisar antes. Fase 3: antes de la
// primera publicación pide aceptar las reglas (CU-91), y con una sanción vigente no deja publicar (RN-85).
// Fase 4: en Noticias, la entidad oficial y el administrador pueden marcarla urgente (CU-109, RN-75).
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Ban, Clock, Send, TriangleAlert } from 'lucide-vue-next'
import { api } from '@/api'
import type { MiPerfilPlaza, NuevaPublicacionPlaza, PublicacionPlazaVista } from '@/api'
import { CONFIG } from '@/domain/config'
import { categoriasPermitidas } from '@/domain/rules/plaza/niveles'
import { errorPublicacion } from '@/domain/rules/plaza/validacion'
import type { SeccionPlaza } from '@/domain/types'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import UiFotos, { type FotoGuardada } from '@/design/UiFotos.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import { useDatos } from '@/composables/useDatos'
import { useAccion } from '@/composables/useAccion'
import { useToasts } from '@/stores/toasts'
import HojaReglasPlaza from './HojaReglasPlaza.vue'
import { hastaSancion, NOMBRE_SECCION, seccionDeSlug } from './textos'

const P = CONFIG.plaza
const route = useRoute()
const router = useRouter()
const toasts = useToasts()
const editarId = typeof route.query.editar === 'string' ? route.query.editar : null

// Una sola carga: el perfil y, si edita, la publicación. No se recarga con cada `cambio` para no
// pisar lo que la persona está escribiendo.
let cargado: { perfil: MiPerfilPlaza; original: PublicacionPlazaVista | null } | null = null
const { datos, cargando, error, reintentar } = useDatos(async () => {
  if (cargado) return cargado
  const [perfil, original] = await Promise.all([api.plaza.miPerfil(), editarId ? api.plaza.detalle(editarId) : Promise.resolve(null)])
  cargado = { perfil, original }
  return cargado
})

const seccion = ref<SeccionPlaza>(seccionDeSlug(route.query.seccion))
const categoria = ref('')
const titulo = ref('')
const texto = ref('')
const precio = ref('')
const aConvenir = ref(false)
const fotos = ref<FotoGuardada[]>([])
const urgente = ref(false)
const intento = ref(false)

function llenar(o: PublicacionPlazaVista) {
  seccion.value = o.seccion
  categoria.value = o.categoria.id
  titulo.value = o.titulo ?? ''
  texto.value = o.texto
  aConvenir.value = o.precio === null
  precio.value = typeof o.precio === 'number' ? String(o.precio) : ''
  fotos.value = o.medios.map((m) => ({ ref: m.ref, refMiniatura: m.refMiniatura, ancho: m.ancho, alto: m.alto }))
}
const listo = ref(false)
// CU-91: la hoja de reglas sale al entrar a la primera publicación y otra vez al tocar Publicar.
const reglasAceptadas = ref(true)
const hojaReglas = ref(false)
let enviarAlAceptar = false
watch(datos, (d) => {
  if (!d || listo.value) return
  listo.value = true
  reglasAceptadas.value = Boolean(d.perfil.aceptoReglasEn) || Boolean(editarId)
  hojaReglas.value = !reglasAceptadas.value && !d.perfil.sancion
  if (d.original) llenar(d.original)
  else if (!d.perfil.secciones.includes(seccion.value)) seccion.value = d.perfil.secciones.includes('comunidad') ? 'comunidad' : d.perfil.secciones[0]!
})

const perfil = computed(() => datos.value?.perfil)
const secciones = computed(() => (editarId ? [seccion.value] : (perfil.value?.secciones ?? [])))
const categorias = computed(() => (perfil.value ? categoriasPermitidas(seccion.value, perfil.value) : []))
watch(seccion, () => {
  if (!categorias.value.some((c) => c.id === categoria.value)) categoria.value = ''
})
const esMercado = computed(() => seccion.value === 'mercado')
// CU-109: solo al publicar una noticia nueva.
const ofreceUrgente = computed(() => !editarId && seccion.value === 'noticia' && Boolean(perfil.value?.puedeMarcarUrgente))

const datosEnvio = computed((): NuevaPublicacionPlaza => {
  const valor = Number(precio.value.replace(/\D/g, ''))
  return {
    seccion: seccion.value,
    categoria: categoria.value,
    titulo: esMercado.value ? titulo.value : undefined,
    texto: texto.value,
    precio: esMercado.value ? (aConvenir.value ? null : precio.value.trim() ? valor : undefined) : undefined,
    medios: fotos.value.map((f) => ({ tipo: 'imagen', ...f })),
    urgente: ofreceUrgente.value && urgente.value ? true : undefined,
  }
})
const problema = computed(() => (perfil.value ? errorPublicacion(datosEnvio.value, perfil.value) : null))
// Va a revisión: cuenta nueva publicando, o editando algo que ya estaba publicado o pendiente.
const vaARevision = computed(() => perfil.value && !perfil.value.sinRevision)

function alAceptarReglas() {
  reglasAceptadas.value = true
  if (enviarAlAceptar) void enviar()
}

const accion = useAccion()
async function enviar() {
  intento.value = true
  if (problema.value) return
  enviarAlAceptar = false
  if (!reglasAceptadas.value) {
    enviarAlAceptar = true
    hojaReglas.value = true
    return
  }
  const p = await accion.ejecutar(() => (editarId ? api.plaza.editar(editarId, datosEnvio.value) : api.plaza.publicar(datosEnvio.value)))
  if (!p) return
  if (p.urgente && p.alertaEnviada === false)
    toasts.mostrar(`Publicada y fijada ${P.horasFijadaUrgente} horas, sin alerta: ya salieron las ${P.maxAlertasDiaMunicipio} alertas de hoy en ${p.municipio.nombre}`, 'info', 6000)
  else toasts.exito(p.estado === 'pendiente' ? 'Quedó en revisión. Te avisamos cuando salga' : editarId ? 'Cambios guardados' : p.urgente ? `Publicada. La alerta llegó a todo ${p.municipio.nombre}` : 'Publicada')
  void router.replace({ name: 'plaza-publicacion', params: { id: p.id } })
}
</script>

<template>
  <UiTopBar atras :titulo="editarId ? 'Editar publicación' : 'Publicar'" />
  <main class="pb-seguro flex min-w-0 flex-col gap-5 px-4 pt-2">
    <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
    <div v-else-if="cargando || !perfil" class="flex flex-col gap-3"><UiSkeleton alto="3rem" /><UiSkeleton alto="10rem" /></div>
    <template v-else-if="perfil.sancion">
      <UiEmptyState :icono="Ban" titulo="Por ahora no puedes publicar" :texto="`Tienes una sanción en La Plaza ${hastaSancion(perfil.sancion)}. Motivo: ${perfil.sancion.motivo}. Tu cuenta de DomiApp sigue activa.`" />
      <UiButton variante="secundario" bloque @click="router.push({ name: 'plaza-reglas' })">Ver las reglas de La Plaza</UiButton>
    </template>
    <form v-else class="flex flex-col gap-5" novalidate @submit.prevent="enviar">
      <div v-if="secciones.length > 1" role="radiogroup" aria-label="Dónde publicar" :class="['grid gap-1 rounded-2xl bg-stone-200/70 p-1', secciones.length === 3 ? 'grid-cols-3' : 'grid-cols-2']">
        <button
          v-for="s in secciones"
          :key="s"
          type="button"
          role="radio"
          :aria-checked="seccion === s"
          class="min-h-11 rounded-xl px-1 text-sm font-semibold"
          :class="seccion === s ? 'bg-white text-tinta shadow-sm' : 'text-stone-600'"
          @click="seccion = s"
        >
          {{ NOMBRE_SECCION[s] }}
        </button>
      </div>
      <p v-else class="text-sm text-stone-500">En {{ NOMBRE_SECCION[seccion] }}</p>

      <fieldset class="flex min-w-0 flex-col gap-2">
        <legend class="mb-2 text-sm font-medium text-stone-700">Categoría</legend>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="c in categorias"
            :key="c.id"
            type="button"
            class="min-h-10 rounded-full px-3 text-sm font-medium ring-1"
            :class="categoria === c.id ? 'bg-tinta text-white ring-tinta' : 'bg-white text-stone-700 ring-stone-200'"
            :aria-pressed="categoria === c.id"
            @click="categoria = c.id"
          >
            {{ c.nombre }}
          </button>
        </div>
      </fieldset>

      <template v-if="esMercado">
        <UiInput v-model="titulo" etiqueta="Título" placeholder="Ej.: Bicicleta todoterreno rin 26" :maxlength="P.maxCaracteresTitulo" />
        <div class="flex flex-col gap-2">
          <UiInput v-if="!aConvenir" v-model="precio" etiqueta="Precio" prefijo="$" inputmode="numeric" placeholder="0" />
          <label class="flex min-h-11 items-center gap-3 text-sm font-medium text-stone-700">
            <input v-model="aConvenir" type="checkbox" class="size-5 accent-marca-600" />
            A convenir
          </label>
          <p class="text-xs text-stone-500">DomiApp no recibe pagos: el precio y la forma de pago los acuerdan entre ustedes.</p>
        </div>
      </template>

      <div class="flex flex-col gap-1">
        <UiInput
          v-model="texto"
          multilinea
          :etiqueta="esMercado ? 'Descripción' : 'Texto'"
          :placeholder="esMercado ? 'Estado, medidas, dónde se entrega…' : seccion === 'noticia' ? 'Qué pasó, dónde y desde cuándo' : 'Cuéntales a tus vecinos'"
          :maxlength="P.maxCaracteresPublicacion"
        />
        <p class="self-end text-xs text-stone-500" aria-live="polite">{{ texto.length.toLocaleString('es-CO') }} / {{ P.maxCaracteresPublicacion.toLocaleString('es-CO') }}</p>
      </div>

      <UiFotos
        v-model="fotos"
        etiqueta="Fotos"
        :maximo="P.maxFotos"
        :lado-max="P.ladoMayorFotoPx"
        :lado-miniatura="P.ladoMiniaturaPx"
        :calidad="P.calidadFoto"
        :ayuda="esMercado ? 'Al menos una foto de lo que vendes' : 'Opcional'"
      />

      <div v-if="ofreceUrgente" class="flex flex-col gap-1 rounded-2xl bg-rose-50 px-3 py-2.5">
        <label class="flex min-h-11 items-center gap-3 text-sm font-semibold text-rose-900">
          <input v-model="urgente" type="checkbox" class="size-5 accent-rose-700" />
          <TriangleAlert class="size-4 shrink-0" aria-hidden="true" />Urgente: alertar a todo el municipio
        </label>
        <p class="text-xs text-rose-900">
          Queda fijada arriba {{ P.horasFijadaUrgente }} horas y avisa a todos los vecinos. Máximo {{ P.maxAlertasDiaMunicipio }} alertas al día por municipio: si ya salieron, se publica fijada pero sin alerta.
        </p>
      </div>

      <p v-if="vaARevision" class="flex gap-2 rounded-2xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
        <Clock class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Quedará en revisión: un moderador la aprueba antes de que salga. Después de {{ perfil.aprobadasParaConfiable }} publicaciones aprobadas, las tuyas salen de inmediato.
        </span>
      </p>

      <p v-if="(intento && problema) || accion.error.value" class="text-sm text-peligro" role="alert">{{ (intento && problema) || accion.error.value }}</p>
      <UiButton tipo="submit" bloque :cargando="accion.cargando.value">
        <Send class="size-5" aria-hidden="true" />{{ editarId ? 'Guardar cambios' : 'Publicar' }}
      </UiButton>
    </form>
  </main>
  <HojaReglasPlaza v-model="hojaReglas" @aceptadas="alAceptarReglas" />
</template>
