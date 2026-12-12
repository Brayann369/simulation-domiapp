<script setup lang="ts">
// CU-73 y CU-74: el perfil de trabajador propio. Dice si aparece en las búsquedas y por qué no,
// pide la verificación de los oficios que la exigen (RN-50), activa "Disponible hoy" y muestra
// "Así te ven" (CU-73 paso 4). Lo usan clientes, domiciliarios y conductores de carga.
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { CircleAlert, CircleCheck, Eye, Hammer, Handshake, Megaphone, MessagesSquare, Pencil, ShieldCheck, UserPlus } from 'lucide-vue-next'
import { api, type MiPerfilTrabajador } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiButton from '@/design/UiButton.vue'
import UiListItem from '@/design/UiListItem.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import { useDatos } from '@/composables/useDatos'
import { useAccion } from '@/composables/useAccion'
import { useSesion } from '@/stores/sesion'
import DisponibleHoy from './DisponibleHoy.vue'
import HojaAprobarAsistido from './HojaAprobarAsistido.vue'
import PerfilPublicoTrabajador from './PerfilPublicoTrabajador.vue'
import TarjetaTrabajador from './TarjetaTrabajador.vue'
import SilenciarOfertas from './SilenciarOfertas.vue'
import { anios, ESTADO_OFICIO } from './formulario'

const router = useRouter()
const sesion = useSesion()
const { datos: perfil, cargando, error, reintentar } = useDatos(() => api.trabajos.miPerfil())
// CU-77: lo que le escriben por su perfil (en la app de prestadores se entra por aquí).
const { datos: chats } = useDatos(() => api.trabajos.chats())
const sinLeer = computed(() => (chats.value ?? []).reduce((s, c) => s + c.noLeidos, 0))
const hoja = ref<InstanceType<typeof HojaAprobarAsistido> | null>(null)
const vista = ref<'editar' | 'asi'>('editar')

const pendienteAsistido = computed(() => perfil.value?.perfil.estado === 'pendiente_asistido')
const faltaVerificar = computed(() => perfil.value?.oficios.some((o) => o.estado === 'falta_verificar' || o.estado === 'verificacion_en_revision') ?? false)

// Selfie del prestador (decisión 3).
const selfie = ref<string>()
const { cargando: enviandoSelfie, error: errorSelfie, ejecutar } = useAccion()
async function enviarSelfie() {
  if (!selfie.value) return
  const r = await ejecutar(() => api.trabajos.enviarSelfieTrabajos(selfie.value!), { exito: 'Selfie enviada: la revisamos pronto' })
  if (r) {
    perfil.value = r
    selfie.value = undefined
  }
}

function actualizado(p: MiPerfilTrabajador) {
  perfil.value = p
}

const volverA = computed(() => (sesion.prestador ? '/p/perfil' : '/c/perfil'))
watch(vista, () => window.scrollTo({ top: 0 }))
</script>

<template>
  <UiTopBar :atras="volverA" titulo="Mi perfil de trabajador" />
  <main class="pb-seguro px-4">
    <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
    <div v-else-if="cargando" class="flex flex-col gap-3 pt-2"><UiSkeleton alto="4rem" /><UiSkeleton alto="5rem" /><UiSkeleton alto="12rem" /></div>

    <UiEmptyState v-else-if="!perfil" :icono="Hammer" titulo="Todavía no tienes oficios" texto="Ofrece tu trabajo en el pueblo: la gente te encuentra y te escribe por la app.">
      <UiButton class="mt-4" @click="router.push({ name: 'trabajos-oficios' })">Además tengo un oficio</UiButton>
    </UiEmptyState>

    <template v-else>
      <!-- RN-64: lo creó otra persona y falta aprobarlo -->
      <section v-if="pendienteAsistido" class="tarjeta mt-2 p-4">
        <p class="font-bold">Falta que apruebes tu perfil</p>
        <p class="mt-1 text-sm text-stone-600">Otra persona lo creó por ti. Mientras no lo apruebes con el código, nadie lo ve.</p>
        <UiButton bloque tamano="md" class="mt-3" @click="hoja?.abrir()">Aprobar o rechazar</UiButton>
      </section>

      <template v-else>
        <div class="mt-2 flex rounded-2xl bg-stone-100 p-1" role="tablist" aria-label="Ver">
          <button
            v-for="(t, k) in { editar: 'Mi perfil', asi: 'Así te ven' }"
            :key="k"
            role="tab"
            :aria-selected="vista === k"
            class="min-h-11 flex-1 rounded-xl text-sm font-semibold"
            :class="vista === k ? 'bg-white shadow-sm' : 'text-stone-500'"
            @click="vista = k"
          >
            {{ t }}
          </button>
        </div>

        <!-- CU-73 paso 4: "Así te ven" -->
        <section v-if="vista === 'asi'" class="mt-4 flex flex-col gap-4" aria-label="Así te ven">
          <div>
            <p class="mb-2 text-sm font-semibold text-stone-600">En la lista de resultados</p>
            <TarjetaTrabajador :t="perfil.publico" />
          </div>
          <div>
            <p class="mb-2 text-sm font-semibold text-stone-600">Al abrir tu perfil</p>
            <PerfilPublicoTrabajador :t="perfil.publico" />
          </div>
        </section>

        <template v-else>
          <p
            class="mt-4 flex items-start gap-2 rounded-2xl p-3 text-sm"
            :class="perfil.visible ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'"
            role="status"
          >
            <CircleCheck v-if="perfil.visible" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <CircleAlert v-else class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{{ perfil.visible ? 'Apareces en las búsquedas de Trabajos.' : perfil.motivoNoVisible }}</span>
          </p>

          <div class="mt-4"><DisponibleHoy :perfil="perfil" @actualizado="actualizado" /></div>

          <section class="tarjeta mt-4 p-4" aria-labelledby="mis-oficios">
            <h2 id="mis-oficios" class="font-bold">Mis oficios</h2>
            <ul class="mt-1 divide-y divide-stone-100">
              <li v-for="o in perfil.oficios" :key="o.oficioId ?? o.propuestoId" class="flex items-center justify-between gap-2 py-2.5">
                <span>
                  <span class="block font-medium">{{ o.nombre }}</span>
                  <span class="text-sm text-stone-500">{{ anios(o.anios) }}</span>
                </span>
                <UiBadge :tono="ESTADO_OFICIO[o.estado].tono">{{ ESTADO_OFICIO[o.estado].texto }}</UiBadge>
              </li>
            </ul>
          </section>

          <!-- RN-50: verificación para los oficios que la exigen -->
          <section v-if="faltaVerificar" class="tarjeta mt-4 p-4" aria-labelledby="verificacion">
            <h2 id="verificacion" class="flex items-center gap-2 font-bold"><ShieldCheck class="size-5 text-marca-600" aria-hidden="true" />Verifica tu identidad</h2>
            <p class="mt-1 text-sm text-stone-600">
              {{ perfil.oficios.filter((o) => o.exigeVerificado).map((o) => o.nombre).join(' y ') }}: son trabajos dentro de las casas o con niños y adultos mayores, por eso piden saber quién eres.
            </p>
            <p v-if="perfil.verificacion.estado === 'pendiente'" class="mt-3 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900">Estamos revisando tu verificación. Te avisamos.</p>
            <template v-else-if="perfil.verificacion.tipo === 'cliente'">
              <p v-if="perfil.verificacion.estado === 'rechazada'" class="mt-3 text-sm text-peligro">La verificación anterior no se aprobó. Inténtalo de nuevo.</p>
              <UiButton bloque tamano="md" class="mt-3" @click="router.push({ name: 'c-verificar' })">Verificar mi identidad</UiButton>
            </template>
            <template v-else>
              <p v-if="perfil.verificacion.estado === 'rechazada'" class="mt-3 text-sm text-peligro">No se aprobó: {{ perfil.verificacion.motivoRechazo }}. Toma otra.</p>
              <p class="mt-3 text-sm text-stone-600">Tu cédula ya la tenemos de tu registro. Solo falta una selfie con buena luz.</p>
              <div class="mt-3"><UiPhotoPicker v-model="selfie" etiqueta="Selfie" lente="frontal" redonda /></div>
              <p v-if="errorSelfie" class="mt-2 text-sm text-peligro" role="alert">{{ errorSelfie }}</p>
              <UiButton bloque tamano="md" class="mt-3" :deshabilitado="!selfie" :cargando="enviandoSelfie" @click="enviarSelfie">Enviar selfie</UiButton>
            </template>
          </section>

          <div class="tarjeta mt-4 divide-y divide-stone-100 overflow-hidden">
            <UiListItem :icono="Megaphone" titulo="Ofertas para mí" subtitulo="Publicaciones de tus oficios" :to="sesion.prestador ? '/p/trabajos' : '/c/trabajos?seccion=ofertas&para=mi'" />
            <UiListItem :icono="Handshake" titulo="Mis trabajos" subtitulo="Los que te contrataron y tus calificaciones" to="/trabajos/acuerdos" />
            <!-- RN-57 -->
            <SilenciarOfertas :silenciado="!!perfil.perfil.silenciado" />
            <UiListItem :icono="MessagesSquare" titulo="Chats de Trabajos" :subtitulo="sinLeer ? (sinLeer === 1 ? '1 mensaje sin leer' : `${sinLeer} mensajes sin leer`) : 'Tus conversaciones de trabajo'" to="/trabajos/chats" />
            <UiListItem :icono="Pencil" titulo="Editar mi perfil" subtitulo="Oficios, fotos y tarifa" to="/trabajos/perfil/editar" />
            <UiListItem :icono="Eye" titulo="Así te ven" subtitulo="Tu perfil como lo ve la gente" @click="vista = 'asi'" />
            <UiListItem :icono="UserPlus" titulo="Crear el perfil de otra persona" subtitulo="Para quien no maneja el celular" to="/trabajos/asistido" />
          </div>
        </template>
      </template>
    </template>

    <HojaAprobarAsistido ref="hoja" />
  </main>
</template>
