<script setup lang="ts">
// CU-72 Registrar mis oficios: mayor de 18 (RN-48, decisión 1) → oficios con años (máximo 3) →
// municipios (RN-53) → resumen. Se llega desde el Perfil o al terminar de crear la cuenta; en ese
// caso `?siguiente=` dice a dónde seguir.
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Hammer, ShieldCheck } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiStepper from '@/design/UiStepper.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import { useDatos } from '@/composables/useDatos'
import { useAccion } from '@/composables/useAccion'
import { useSesion } from '@/stores/sesion'
import { useToasts } from '@/stores/toasts'
import { errorOficiosElegidos } from '@/domain/rules/oficios'
import ElegirOficios from './ElegirOficios.vue'
import ElegirMunicipios from './ElegirMunicipios.vue'
import { anios, paraEnviar, rutaInterna, type OficioEnFormulario } from './formulario'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const toasts = useToasts()
const siguiente = rutaInterna(route.query.siguiente)

const { datos, cargando, error, reintentar } = useDatos(async () => {
  const [categorias, municipios, perfil] = await Promise.all([api.trabajos.oficios(), api.geo.municipios(), api.trabajos.miPerfil()])
  return { categorias, municipios, perfil }
})
// Quien ya tiene perfil va a verlo (CU-72 se hace una sola vez; después se edita, CU-73).
watch(datos, (d) => {
  if (d?.perfil && !enviado.value) void router.replace({ name: 'trabajos-mi-perfil' })
})

const paso = ref(0)
const mayorDeEdad = ref(false)
const oficios = ref<OficioEnFormulario[]>([])
const base = ref(sesion.usuario?.municipioId ?? 'barbosa')
const otros = ref<string[]>([])
const errorOficios = ref<string | null>(null)
const enviado = ref(false)
const { cargando: enviando, error: errorEnvio, ejecutar } = useAccion()

const nombreMunicipio = (id: string) => datos.value?.municipios.find((m) => m.id === id)?.nombre ?? id
const piden = computed(() => oficios.value.filter((o) => o.exigeVerificado))
const otrosEscritos = computed(() => oficios.value.filter((o) => !o.oficioId))

function seguirDeOficios() {
  errorOficios.value = errorOficiosElegidos(oficios.value)
  if (!errorOficios.value) paso.value = 2
}

async function registrar() {
  const r = await ejecutar(() =>
    api.trabajos.registrarOficios({ mayorDeEdad: mayorDeEdad.value, oficios: paraEnviar(oficios.value), municipioBaseId: base.value, municipios: otros.value }),
  )
  if (!r) return
  enviado.value = true
  toasts.exito('Listo: ya tienes perfil de trabajador')
  await router.replace(siguiente ?? { name: 'trabajos-mi-perfil' })
}

function ahoraNo() {
  void router.replace(siguiente ?? { name: 'c-inicio' })
}
</script>

<template>
  <UiTopBar :atras="paso === 0 && !siguiente" titulo="">
    <template v-if="paso > 0" #derecha>
      <button class="min-h-11 px-3 text-sm font-semibold text-stone-500" @click="paso--">Atrás</button>
    </template>
  </UiTopBar>
  <main class="pb-seguro px-5">
    <UiStepper :total="4" :actual="paso" class="mb-6" />

    <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
    <div v-else-if="cargando || !datos" class="flex flex-col gap-3"><UiSkeleton alto="2.5rem" /><UiSkeleton alto="10rem" /></div>

    <section v-else-if="paso === 0">
      <span class="grid size-14 place-items-center rounded-2xl bg-marca-50 text-marca-600"><Hammer class="size-7" aria-hidden="true" /></span>
      <h1 class="mt-4 text-3xl font-extrabold">Además tengo un oficio</h1>
      <p class="mt-2 text-stone-600">Ofrece tu trabajo en el pueblo: albañilería, aseo, cuidado de niños, cosecha… La gente te encuentra y te escribe por la app.</p>
      <ul class="mt-4 flex flex-col gap-2 text-sm text-stone-600">
        <li>• Puedes registrar hasta 3 oficios.</li>
        <li>• No cobramos comisión: el precio lo acuerdas con quien te contrata.</li>
        <li>• Tu número no se muestra a nadie.</li>
      </ul>
      <label class="tarjeta mt-6 flex min-h-14 cursor-pointer items-center gap-3 p-4">
        <input v-model="mayorDeEdad" type="checkbox" class="size-6 shrink-0 accent-marca-500" />
        <span class="font-semibold">Soy mayor de 18 años</span>
      </label>
      <p class="mt-2 text-sm text-stone-500">Para ofrecer trabajos en DomiApp debes ser mayor de edad.</p>
      <UiButton bloque class="mt-6" :deshabilitado="!mayorDeEdad" @click="paso = 1">Continuar</UiButton>
      <UiButton v-if="siguiente" bloque variante="fantasma" class="mt-2" @click="ahoraNo">Ahora no</UiButton>
    </section>

    <section v-else-if="paso === 1">
      <h1 class="text-3xl font-extrabold">¿Qué sabes hacer?</h1>
      <p class="mt-1 mb-5 text-stone-500">Escríbelo como lo dices tú. Elige hasta 3 oficios.</p>
      <ElegirOficios v-model="oficios" :categorias="datos.categorias" :error="errorOficios" />
      <UiButton bloque class="mt-6" :deshabilitado="!oficios.length" @click="seguirDeOficios">Continuar</UiButton>
    </section>

    <section v-else-if="paso === 2">
      <h1 class="text-3xl font-extrabold">¿Dónde trabajas?</h1>
      <p class="mt-1 mb-5 text-stone-500">Primero te ven las personas de tu municipio.</p>
      <ElegirMunicipios v-model:base="base" v-model:otros="otros" :municipios="datos.municipios" />
      <UiButton bloque class="mt-6" @click="paso = 3">Continuar</UiButton>
    </section>

    <section v-else>
      <h1 class="text-3xl font-extrabold">Revisa y listo</h1>
      <div class="tarjeta mt-5 divide-y divide-stone-100">
        <div v-for="o in oficios" :key="o.oficioId ?? o.propuesto" class="flex items-center justify-between gap-2 p-4">
          <span class="font-semibold">{{ o.nombre }}</span>
          <span class="text-sm text-stone-500">{{ anios(o.anios) }}</span>
        </div>
        <div class="p-4 text-sm">
          <p class="text-stone-500">Vives en</p>
          <p class="font-semibold">{{ nombreMunicipio(base) }}</p>
          <template v-if="otros.length">
            <p class="mt-2 text-stone-500">También vas a</p>
            <p class="font-semibold">{{ otros.map(nombreMunicipio).join(', ') }}</p>
          </template>
        </div>
      </div>
      <p v-if="piden.length" class="mt-3 flex gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
        <ShieldCheck class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>{{ piden.map((o) => o.nombre).join(' y ') }} {{ piden.length === 1 ? 'pide' : 'piden' }} verificar tu identidad. En tu perfil te decimos cómo; los demás oficios aparecen de una vez.</span>
      </p>
      <p v-if="otrosEscritos.length" class="mt-3 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900">
        DomiApp revisa «{{ otrosEscritos.map((o) => o.nombre).join('», «') }}» antes de mostrarlo. Te avisamos.
      </p>
      <p v-if="errorEnvio" class="mt-3 text-sm text-peligro" role="alert">{{ errorEnvio }}</p>
      <UiButton bloque class="mt-6" :cargando="enviando" @click="registrar">Registrar mis oficios</UiButton>
    </section>
  </main>
</template>
