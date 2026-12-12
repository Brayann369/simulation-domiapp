<script setup lang="ts">
// RN-64 Registro asistido (decisión 7): un vecino o familiar crea el perfil de trabajador de alguien
// que no sabe usar bien el celular. El perfil queda inactivo hasta que esa persona entra con su
// celular, pone el código que le llegó por SMS y lo aprueba.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { MessageSquareText, UserPlus } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import UiStepper from '@/design/UiStepper.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import { useDatos } from '@/composables/useDatos'
import { useAccion } from '@/composables/useAccion'
import { useSesion } from '@/stores/sesion'
import { celularSchema, errorDe, formatearCelular, nombreSchema } from '@/domain/rules/validacion'
import { errorOficiosElegidos } from '@/domain/rules/oficios'
import ElegirOficios from './ElegirOficios.vue'
import ElegirMunicipios from './ElegirMunicipios.vue'
import { anios, paraEnviar, type OficioEnFormulario } from './formulario'

const router = useRouter()
const sesion = useSesion()
const { datos, cargando, error, reintentar } = useDatos(async () => {
  const [categorias, municipios] = await Promise.all([api.trabajos.oficios(), api.geo.municipios()])
  return { categorias, municipios }
})

const paso = ref(0)
const nombre = ref('')
const celular = ref('')
const mayorDeEdad = ref(false)
const oficios = ref<OficioEnFormulario[]>([])
const base = ref(sesion.usuario?.municipioId ?? 'barbosa')
const otros = ref<string[]>([])
const errores = ref<Record<string, string | null>>({})
const enviadoA = ref<string | null>(null)
const { cargando: enviando, error: errorEnvio, ejecutar } = useAccion()

const nombreMunicipio = (id: string) => datos.value?.municipios.find((m) => m.id === id)?.nombre ?? id
const primerNombre = computed(() => nombre.value.trim().split(/\s+/)[0] ?? '')

function seguirDePersona() {
  errores.value = {
    nombre: errorDe(nombreSchema, nombre.value),
    celular: errorDe(celularSchema, celular.value),
    mayor: mayorDeEdad.value ? null : 'Confirma que la persona es mayor de 18 años',
  }
  if (!Object.values(errores.value).some(Boolean)) paso.value = 1
}

function seguirDeOficios() {
  errores.value = { oficios: errorOficiosElegidos(oficios.value) }
  if (!errores.value.oficios) paso.value = 2
}

async function enviar() {
  const r = await ejecutar(() =>
    api.trabajos.registrarAsistido({
      nombre: nombre.value,
      celular: celular.value,
      mayorDeEdad: mayorDeEdad.value,
      oficios: paraEnviar(oficios.value),
      municipioBaseId: base.value,
      municipios: otros.value,
    }),
  )
  if (r) enviadoA.value = r.celular
}
</script>

<template>
  <UiTopBar :atras="paso === 0 || !!enviadoA" titulo="">
    <template v-if="paso > 0 && !enviadoA" #derecha>
      <button class="min-h-11 px-3 text-sm font-semibold text-stone-500" @click="paso--">Atrás</button>
    </template>
  </UiTopBar>
  <main class="pb-seguro px-5">
    <section v-if="enviadoA" class="flex flex-col items-center pt-6 text-center">
      <span class="grid size-20 place-items-center rounded-full bg-emerald-50 text-emerald-700"><MessageSquareText class="size-9" aria-hidden="true" /></span>
      <h1 class="mt-4 text-2xl font-extrabold">Le enviamos un código a {{ primerNombre }}</h1>
      <p class="mt-2 text-stone-600">
        Llegó por mensaje de texto al {{ formatearCelular(enviadoA) }}. Cuando {{ primerNombre }} entre a DomiApp con ese número, verá su perfil y lo podrá aprobar con el código.
      </p>
      <p class="mt-2 text-sm text-stone-500">Mientras no lo apruebe, nadie ve el perfil.</p>
      <UiButton bloque class="mt-8" @click="router.back()">Listo</UiButton>
    </section>

    <template v-else>
      <UiStepper :total="4" :actual="paso" class="mb-6" />
      <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
      <div v-else-if="cargando || !datos" class="flex flex-col gap-3"><UiSkeleton alto="2.5rem" /><UiSkeleton alto="10rem" /></div>

      <section v-else-if="paso === 0">
        <span class="grid size-14 place-items-center rounded-2xl bg-marca-50 text-marca-600"><UserPlus class="size-7" aria-hidden="true" /></span>
        <h1 class="mt-4 text-3xl font-extrabold">Crea el perfil de otra persona</h1>
        <p class="mt-2 text-stone-600">Para un vecino o familiar que tiene un oficio pero no sabe usar bien el celular. Le llega un código y debe aprobarlo.</p>
        <form class="mt-6 flex flex-col gap-5" @submit.prevent="seguirDePersona">
          <UiInput v-model="nombre" etiqueta="Nombre y apellido de la persona" autocomplete="off" placeholder="Ej. Pedro Ruiz" :error="errores.nombre" />
          <UiInput v-model="celular" etiqueta="Su celular" prefijo="+57" inputmode="tel" autocomplete="off" placeholder="300 123 4567" :maxlength="12" :error="errores.celular" ayuda="Ahí le llega el código para aprobar su perfil." />
          <div>
            <label class="tarjeta flex min-h-14 cursor-pointer items-center gap-3 p-4">
              <input v-model="mayorDeEdad" type="checkbox" class="size-6 shrink-0 accent-marca-500" />
              <span class="font-semibold">La persona es mayor de 18 años</span>
            </label>
            <p v-if="errores.mayor" class="mt-1.5 text-sm text-peligro" role="alert">{{ errores.mayor }}</p>
          </div>
          <UiButton bloque tipo="submit">Continuar</UiButton>
        </form>
      </section>

      <section v-else-if="paso === 1">
        <h1 class="text-3xl font-extrabold">¿Qué sabe hacer {{ primerNombre }}?</h1>
        <p class="mt-1 mb-5 text-stone-500">Hasta 3 oficios, con sus años de experiencia.</p>
        <ElegirOficios v-model="oficios" :categorias="datos.categorias" :error="errores.oficios" />
        <UiButton bloque class="mt-6" :deshabilitado="!oficios.length" @click="seguirDeOficios">Continuar</UiButton>
      </section>

      <section v-else-if="paso === 2">
        <h1 class="text-3xl font-extrabold">¿Dónde trabaja?</h1>
        <p class="mt-1 mb-5 text-stone-500">El municipio donde vive y otros a los que va.</p>
        <ElegirMunicipios v-model:base="base" v-model:otros="otros" :municipios="datos.municipios" />
        <UiButton bloque class="mt-6" @click="paso = 3">Continuar</UiButton>
      </section>

      <section v-else>
        <h1 class="text-3xl font-extrabold">Revisa y envía</h1>
        <div class="tarjeta mt-5 divide-y divide-stone-100">
          <div class="p-4">
            <p class="font-semibold">{{ nombre }}</p>
            <p class="text-sm text-stone-500">{{ formatearCelular(celular) }}</p>
          </div>
          <div v-for="o in oficios" :key="o.oficioId ?? o.propuesto" class="flex items-center justify-between gap-2 p-4">
            <span class="font-semibold">{{ o.nombre }}</span>
            <span class="text-sm text-stone-500">{{ anios(o.anios) }}</span>
          </div>
          <p class="p-4 text-sm">
            <span class="text-stone-500">Vive en </span><span class="font-semibold">{{ nombreMunicipio(base) }}</span>
            <template v-if="otros.length"><span class="text-stone-500"> · también va a </span><span class="font-semibold">{{ otros.map(nombreMunicipio).join(', ') }}</span></template>
          </p>
        </div>
        <p class="mt-3 rounded-2xl bg-stone-100 p-3 text-sm text-stone-600">Si no tiene cuenta en DomiApp, se la creamos con ese celular. Tu nombre aparece como quien creó el perfil.</p>
        <p v-if="errorEnvio" class="mt-3 text-sm text-peligro" role="alert">{{ errorEnvio }}</p>
        <UiButton bloque class="mt-6" :cargando="enviando" @click="enviar">Enviar código a {{ primerNombre }}</UiButton>
      </section>
    </template>
  </main>
</template>
