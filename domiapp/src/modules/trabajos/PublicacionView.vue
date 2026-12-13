<script setup lang="ts">
// Una publicación según quién la mira. Quien publicó ve los interesados (CU-81), cuántos recibieron
// la recomendación, "Ampliar a municipios cercanos" (CU-79 1a), Renovar (CU-83 1a) y "Ya conseguí"
// (CU-83). El trabajador ve "Me interesa" (CU-80) o por qué no puede postularse (decisión 6).
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  BriefcaseBusiness,
  CalendarDays,
  CircleCheck,
  Clock,
  FileX,
  Flag,
  Hammer,
  MapPin,
  MapPinned,
  MessageCircle,
  RefreshCw,
  Send,
  Truck,
  Users,
  Wallet,
} from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiAvatar from '@/design/UiAvatar.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useDatos } from '@/composables/useDatos'
import { useAccion } from '@/composables/useAccion'
import { useAhora } from '@/composables/useAhora'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { haceCuanto } from '@/domain/formato'
import HojaMeInteresa from './HojaMeInteresa.vue'
import ListaInteresados from './ListaInteresados.vue'
import HojaDespuesDeContratar from './HojaDespuesDeContratar.vue'
import HojaReportar from './HojaReportar.vue'
import { ESTADO_PUBLICACION, textoCuando, textoPresupuesto, textoVence } from './formulario'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const toasts = useToasts()
const ahora = useAhora(60_000)
const id = String(route.params.id)

const { datos: p, cargando, error } = useDatos(() => api.trabajos.publicacion(id))
const presupuesto = computed(() => (p.value ? textoPresupuesto(p.value.presupuesto) : null))
const activa = computed(() => p.value?.estado === 'activa')

const MOTIVO: Record<string, string> = {
  ya_consegui: 'Se cerró porque ya consiguieron a alguien.',
  cupos_llenos: 'Se cerró porque se llenaron los cupos.',
  contratado: 'Se cerró porque ya contrataron a alguien.',
  vencida: 'Venció sin que la renovaran.',
  retirada: 'DomiApp la retiró por reportes.',
}

const hojaInteres = ref(false)
const hojaCerrar = ref(false)
const hojaDespues = ref(false)
const hojaReportar = ref(false)
const contratado = computed(() => p.value?.listaInteresados?.find((i) => i.acuerdo && i.acuerdo !== 'propuesto' && i.acuerdo !== 'rechazado')?.trabajador.nombre ?? 'el trabajador')
const accion = useAccion()

async function renovar() {
  await accion.ejecutar(() => api.trabajos.renovar(id), { exito: 'Renovada', toastError: true })
}
async function ampliar() {
  const r = await accion.ejecutar(() => api.trabajos.ampliarACercanos(id), { toastError: true })
  if (r) toasts.exito(r.notificados ? `Se la enviamos a ${r.notificados === 1 ? '1 trabajador más' : `${r.notificados} trabajadores más`}` : 'La ampliamos: te avisamos si alguien se interesa')
}
async function cerrar() {
  hojaCerrar.value = false
  await accion.ejecutar(() => api.trabajos.cerrar(id), { exito: 'Listo: la cerramos y avisamos a los interesados', toastError: true })
}

function irAlChat(chatId: string) {
  void router.push({ name: 'trabajos-chat', params: { id: chatId } })
}
</script>

<template>
  <UiTopBar atras titulo="Publicación" />

  <main v-if="cargando" class="flex flex-col gap-3 px-4 pt-2"><UiSkeleton alto="12rem" /><UiSkeleton alto="6rem" /></main>

  <UiEmptyState v-else-if="error && !p" :icono="FileX" titulo="Esta publicación no está disponible" :texto="error">
    <UiButton variante="secundario" @click="router.replace(sesion.prestador ? '/p/trabajos' : '/c/trabajos?seccion=ofertas')">Ver ofertas</UiButton>
  </UiEmptyState>

  <main v-else-if="p" class="flex flex-col gap-4 px-4 pt-2" :class="!p.propia && activa && (p.puedePostularse || p.miChatId) ? 'pb-28' : 'pb-seguro'">
    <article class="tarjeta p-4">
      <div class="flex flex-wrap items-center gap-2">
        <UiBadge :tono="p.tipo === 'empleo' ? 'info' : 'marca'">
          <BriefcaseBusiness v-if="p.tipo === 'empleo'" class="mr-1 inline size-3.5" aria-hidden="true" /><Hammer v-else class="mr-1 inline size-3.5" aria-hidden="true" />{{
            p.tipo === 'empleo' ? 'Empleo' : 'Trabajo'
          }}
        </UiBadge>
        <UiBadge :tono="ESTADO_PUBLICACION[p.estado].tono">{{ ESTADO_PUBLICACION[p.estado].texto }}</UiBadge>
        <UiBadge v-if="p.paraMi && activa" tono="marca">Para ti</UiBadge>
      </div>
      <h1 class="mt-2 text-2xl font-extrabold">{{ p.oficio.nombre }}</h1>
      <p class="mt-2 whitespace-pre-line text-stone-700">{{ p.descripcion }}</p>

      <div v-if="p.fotos.length" class="-mx-4 mt-3 flex snap-x gap-2 overflow-x-auto px-4">
        <img v-for="(f, i) in p.fotos" :key="i" :src="f" :alt="`Foto ${i + 1}`" class="h-40 w-60 shrink-0 snap-start rounded-2xl object-cover" />
      </div>

      <dl class="mt-4 flex flex-col gap-2 text-sm">
        <div class="flex items-start gap-2">
          <dt><MapPin class="size-4 text-stone-400" aria-label="Dónde" /></dt>
          <dd>{{ p.sector }}, {{ p.municipio.nombre }}</dd>
        </div>
        <div class="flex items-start gap-2">
          <dt><CalendarDays class="size-4 text-stone-400" aria-label="Cuándo" /></dt>
          <dd>{{ textoCuando(p.cuando) }}</dd>
        </div>
        <template v-if="p.tipo === 'empleo' && p.empleo">
          <div class="flex items-start gap-2">
            <dt><Users class="size-4 text-stone-400" aria-label="Cupos" /></dt>
            <dd>{{ p.empleo.cupos === 1 ? '1 cupo' : `${p.empleo.cupos} cupos` }}</dd>
          </div>
          <div class="flex items-start gap-2">
            <dt><Clock class="size-4 text-stone-400" aria-label="Horario" /></dt>
            <dd>{{ p.empleo.horario }}</dd>
          </div>
          <div class="flex items-start gap-2">
            <dt><Wallet class="size-4 text-stone-400" aria-label="Pago" /></dt>
            <dd class="font-semibold">{{ p.empleo.pago }}</dd>
          </div>
        </template>
        <div v-else-if="presupuesto" class="flex items-start gap-2">
          <dt><Wallet class="size-4 text-stone-400" aria-label="Presupuesto" /></dt>
          <dd class="font-semibold">{{ presupuesto }}</dd>
        </div>
      </dl>

      <div class="mt-4 flex items-center gap-3 border-t border-stone-100 pt-3">
        <UiAvatar :nombre="p.autor.nombre" :foto="p.autor.foto" :tamano="40" />
        <div class="min-w-0 flex-1">
          <p class="truncate font-semibold">{{ p.propia ? 'Tú' : p.autor.nombre }}</p>
          <p class="text-xs text-stone-500">{{ p.autor.esNegocio ? 'Negocio · ' : '' }}Publicada {{ haceCuanto(p.creadaEn, ahora) }}</p>
        </div>
      </div>
      <!-- Decisión 25: solo los trabajadores ven cómo califican a quien publicó -->
      <p v-if="!p.propia && p.puedePostularse !== undefined" class="mt-2 rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-600">
        <template v-if="p.calificacionAutor">
          Según {{ p.calificacionAutor.total === 1 ? '1 trabajador' : `${p.calificacionAutor.total} trabajadores` }}:
          <span class="font-semibold text-stone-800">{{ p.calificacionAutor.pagoPct }} %</span> pagó lo acordado ·
          <span class="font-semibold text-stone-800">{{ p.calificacionAutor.tratoPct }} %</span> respetó el trato
        </template>
        <template v-else>Todavía ningún trabajador ha calificado a {{ p.autor.esNegocio ? 'este negocio' : 'esta persona' }}.</template>
      </p>
    </article>

    <!-- ===== Quien publicó ===== -->
    <template v-if="p.propia">
      <!-- RN-63: oculta por reportes -->
      <p v-if="p.enRevision && activa" class="rounded-2xl bg-amber-50 p-3 text-sm text-amber-950" role="status">
        <span class="font-semibold">Tu publicación está en revisión.</span> Otros usuarios la reportaron: no se muestra hasta que DomiApp la revise. Los chats que ya tenías siguen abiertos.
      </p>
      <p v-if="!activa && p.motivoCierre" class="rounded-2xl bg-stone-100 p-3 text-sm text-stone-700">{{ MOTIVO[p.motivoCierre] }}</p>
      <button
        v-if="p.motivoCierre === 'contratado' && sesion.cliente"
        type="button"
        class="-mt-2 flex min-h-11 items-center gap-2 self-start text-sm font-semibold text-marca-700"
        @click="hojaDespues = true"
      >
        <Truck class="size-4" aria-hidden="true" />¿Necesitas un acarreo o materiales?
      </button>
      <p v-if="p.contratados !== undefined && p.empleo" class="flex items-center gap-2 text-sm text-stone-600">
        <Users class="size-4 shrink-0 text-marca-600" aria-hidden="true" />Contrataste {{ p.contratados }} de {{ p.empleo.cupos === 1 ? '1 cupo' : `${p.empleo.cupos} cupos` }}
      </p>

      <!-- CU-83 1a -->
      <section v-if="p.puedeRenovar" class="rounded-2xl bg-amber-50 p-4 text-amber-950">
        <p class="font-semibold">{{ activa ? '¿Todavía lo necesitas?' : '¿Lo sigues necesitando?' }}</p>
        <p class="mt-1 text-sm">{{ activa ? `${textoVence(p.venceEn, ahora)}. Renuévala para que siga apareciendo.` : 'Vuelve a publicarla con los mismos datos.' }}</p>
        <UiButton tamano="md" class="mt-3" :cargando="accion.cargando.value" @click="renovar"><RefreshCw class="size-5" aria-hidden="true" />{{ activa ? 'Renovar' : 'Volver a publicar' }}</UiButton>
      </section>

      <!-- CU-79 1a -->
      <section v-if="p.sinTrabajadores" class="rounded-2xl bg-sky-50 p-4 text-sky-950">
        <p class="font-semibold">Todavía no hay {{ p.oficio.nombre.toLowerCase() }} que trabajen en {{ p.municipio.nombre }}</p>
        <p class="mt-1 text-sm">{{ p.puedeAmpliar ? 'Podemos enviársela a los de los municipios cercanos.' : 'Te avisamos si alguien se interesa.' }}</p>
        <UiButton v-if="p.puedeAmpliar" tamano="md" class="mt-3" :cargando="accion.cargando.value" @click="ampliar"><MapPinned class="size-5" aria-hidden="true" />Enviar a municipios cercanos</UiButton>
      </section>

      <section v-if="activa" class="flex items-center gap-2 text-sm text-stone-600">
        <Send class="size-4 shrink-0 text-marca-600" aria-hidden="true" />
        <span class="flex-1">{{ p.notificados ? `Se la enviamos a ${p.notificados === 1 ? '1 trabajador' : `${p.notificados} trabajadores`}` : 'Todavía no se la enviamos a nadie' }} · {{ textoVence(p.venceEn, ahora) }}</span>
      </section>
      <button
        v-if="activa && p.puedeAmpliar && !p.sinTrabajadores"
        type="button"
        class="-mt-2 flex min-h-11 items-center gap-2 self-start text-sm font-semibold text-marca-700"
        :disabled="accion.cargando.value"
        @click="ampliar"
      >
        <MapPinned class="size-4" aria-hidden="true" />Enviarla también a municipios cercanos
      </button>

      <section aria-labelledby="interesados">
        <h2 id="interesados" class="mb-2 font-bold">Interesados ({{ p.listaInteresados?.length ?? 0 }})</h2>
        <ListaInteresados v-if="p.listaInteresados?.length" :interesados="p.listaInteresados" />
        <p v-else class="tarjeta p-4 text-sm text-stone-500">
          {{ activa ? 'Cuando alguien diga "Me interesa", aparece aquí y se abre un chat para que acuerden.' : 'Nadie se postuló.' }}
        </p>
      </section>

      <UiButton v-if="activa" bloque variante="secundario" @click="hojaCerrar = true"><CircleCheck class="size-5" aria-hidden="true" />Ya conseguí</UiButton>
    </template>

    <!-- ===== Trabajador ===== -->
    <template v-else>
      <p v-if="!activa" class="rounded-2xl bg-stone-100 p-3 text-sm text-stone-700">Esta publicación ya no recibe interesados.</p>
      <p v-else-if="p.noPuedePostularse && !p.miChatId" class="rounded-2xl bg-stone-100 p-3 text-sm text-stone-700">{{ p.noPuedePostularse }}.</p>
      <section v-else-if="p.puedePostularse === undefined && sesion.cliente" class="tarjeta p-4">
        <p class="font-semibold">¿Sabes hacer este trabajo?</p>
        <p class="mt-1 text-sm text-stone-600">Crea tu perfil de trabajador para postularte a ofertas como esta.</p>
        <UiButton tamano="md" variante="secundario" class="mt-3" @click="router.push({ name: 'trabajos-oficios' })">Además tengo un oficio</UiButton>
      </section>
      <!-- CU-86 -->
      <button type="button" class="flex min-h-11 items-center gap-2 self-start text-sm font-medium text-stone-500 active:text-peligro" @click="hojaReportar = true">
        <Flag class="size-4" aria-hidden="true" />Reportar publicación
      </button>
    </template>
  </main>

  <div v-if="p && !p.propia && activa && (p.puedePostularse || p.miChatId)" class="pb-seguro contenedor-movil fixed inset-x-0 bottom-0 z-30 border-t border-stone-100 bg-white/95 px-4 pt-3 backdrop-blur">
    <UiButton v-if="p.miChatId" bloque variante="secundario" class="mb-3" @click="irAlChat(p.miChatId)">
      <MessageCircle class="size-5" aria-hidden="true" />Ya te postulaste · Ver el chat
    </UiButton>
    <UiButton v-else bloque class="mb-3" @click="hojaInteres = true">Me interesa</UiButton>
  </div>

  <HojaMeInteresa v-if="p" v-model="hojaInteres" :publicacion-id="p.id" :oficio="p.oficio.nombre" @enviado="irAlChat" />

  <HojaDespuesDeContratar v-model="hojaDespues" :nombre="contratado" />
  <HojaReportar v-if="p && !p.propia" v-model="hojaReportar" :objetivo="{ tipo: 'publicacion', id: p.id }" @listo="router.replace(sesion.prestador ? '/p/trabajos' : '/c/trabajos?seccion=ofertas')" />

  <UiBottomSheet v-model="hojaCerrar" titulo="¿Ya conseguiste a alguien?">
    <p class="text-stone-600">La publicación se cierra y les avisamos a los interesados. Los chats quedan en tu historial.</p>
    <UiButton bloque class="mt-5" :cargando="accion.cargando.value" @click="cerrar">Sí, cerrarla</UiButton>
    <UiButton bloque variante="fantasma" class="mt-2" @click="hojaCerrar = false">Todavía no</UiButton>
  </UiBottomSheet>
</template>
