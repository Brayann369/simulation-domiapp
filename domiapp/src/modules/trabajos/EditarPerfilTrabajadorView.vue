<script setup lang="ts">
// CU-73 Editar perfil de trabajador: descripción, oficios y años, municipios, herramientas, tarifa
// de referencia y fotos de trabajos. Estrellas, reseñas, trabajos e insignias no se editan: los
// calcula el sistema.
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { X } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiInput from '@/design/UiInput.vue'
import UiPhotoPicker from '@/design/UiPhotoPicker.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import UiErrorReintentar from '@/design/UiErrorReintentar.vue'
import { useDatos } from '@/composables/useDatos'
import { useAccion } from '@/composables/useAccion'
import { CONFIG } from '@/domain/config'
import { errorOficiosElegidos } from '@/domain/rules/oficios'
import ElegirOficios from './ElegirOficios.vue'
import ElegirMunicipios from './ElegirMunicipios.vue'
import { desdePerfil, paraEnviar, type OficioEnFormulario } from './formulario'

const MAXIMO_FOTOS = CONFIG.trabajos.maximoFotosPerfil
const MAXIMO_DESCRIPCION = 500

const router = useRouter()
const { datos, cargando, error, reintentar } = useDatos(async () => {
  const [perfil, categorias, municipios] = await Promise.all([api.trabajos.miPerfil(), api.trabajos.oficios(), api.geo.municipios()])
  return { perfil, categorias, municipios }
})

const listo = ref(false)
const descripcion = ref('')
const oficios = ref<OficioEnFormulario[]>([])
const base = ref('')
const otros = ref<string[]>([])
const herramientas = ref<'si' | 'no' | ''>('')
const tarifa = ref('')
const fotos = ref<string[]>([])
const nuevaFoto = ref<string>()
const errores = ref<{ oficios?: string | null; tarifa?: string | null }>({})
const { cargando: guardando, error: errorGuardar, ejecutar } = useAccion()

// Se llena una sola vez: los avisos de tiempo real no borran lo que se está escribiendo.
watch(
  datos,
  (d) => {
    if (!d || listo.value) return
    if (!d.perfil) return void router.replace({ name: 'trabajos-oficios' })
    const p = d.perfil.perfil
    descripcion.value = p.descripcion ?? ''
    oficios.value = desdePerfil(d.perfil.oficios)
    base.value = p.municipioBaseId
    otros.value = [...p.municipios]
    herramientas.value = p.herramientasPropias === undefined ? '' : p.herramientasPropias ? 'si' : 'no'
    tarifa.value = p.tarifaDesde ? String(p.tarifaDesde) : ''
    fotos.value = [...p.fotos]
    listo.value = true
  },
  { immediate: true },
)

watch(nuevaFoto, (f) => {
  if (!f) return
  if (fotos.value.length < MAXIMO_FOTOS) fotos.value = [...fotos.value, f]
  nuevaFoto.value = undefined
})

const tarifaNumero = computed(() => Number(tarifa.value.replace(/\D/g, '')) || 0)

async function guardar() {
  errores.value = {
    oficios: errorOficiosElegidos(oficios.value),
    tarifa: tarifa.value.trim() && tarifaNumero.value < 1000 ? 'Escribe la tarifa en pesos, por ejemplo 80000' : null,
  }
  if (errores.value.oficios || errores.value.tarifa) return
  const r = await ejecutar(
    () =>
      api.trabajos.actualizarPerfil({
        descripcion: descripcion.value,
        oficios: paraEnviar(oficios.value),
        municipioBaseId: base.value,
        municipios: otros.value,
        herramientasPropias: herramientas.value === '' ? undefined : herramientas.value === 'si',
        tarifaDesde: tarifa.value.trim() ? tarifaNumero.value : null,
        fotos: fotos.value,
      }),
    { exito: 'Perfil guardado' },
  )
  if (r) await router.replace({ name: 'trabajos-mi-perfil' })
}
</script>

<template>
  <UiTopBar atras="/trabajos/perfil" titulo="Editar mi perfil" />
  <main class="pb-seguro px-4">
    <UiErrorReintentar v-if="error" :mensaje="error" @reintentar="reintentar" />
    <div v-else-if="cargando || !listo || !datos" class="flex flex-col gap-3 pt-2"><UiSkeleton alto="6rem" /><UiSkeleton alto="12rem" /></div>

    <form v-else class="flex flex-col gap-8 pt-2" @submit.prevent="guardar">
      <section aria-labelledby="sobre-ti" class="flex flex-col gap-2">
        <h2 id="sobre-ti" class="text-lg font-bold">Sobre tu trabajo</h2>
        <UiInput
          v-model="descripcion"
          multilinea
          etiqueta="Descripción (opcional)"
          placeholder="Ej. Hago casas, pañetes y enchapes. Trabajo con mi ayudante."
          :maxlength="MAXIMO_DESCRIPCION"
          :ayuda="`${descripcion.length} de ${MAXIMO_DESCRIPCION} letras`"
        />
        <UiInput
          v-model="tarifa"
          etiqueta="Tarifa de referencia, el día (opcional)"
          prefijo="$"
          inputmode="numeric"
          placeholder="80000"
          :maxlength="9"
          :error="errores.tarifa"
          ayuda="Se muestra como «desde». El precio final lo acuerdas con quien te contrata."
        />
        <fieldset class="mt-2">
          <legend class="text-sm font-medium text-stone-700">¿Tienes herramientas propias?</legend>
          <div class="mt-1.5 grid grid-cols-2 gap-2">
            <label
              v-for="(t, v) in { si: 'Sí', no: 'No' }"
              :key="v"
              class="flex min-h-12 cursor-pointer items-center justify-center rounded-2xl text-sm font-medium ring-1 ring-stone-200 has-checked:bg-marca-50 has-checked:ring-2 has-checked:ring-marca-400"
            >
              <input v-model="herramientas" type="radio" name="herramientas" :value="v" class="sr-only" />{{ t }}
            </label>
          </div>
        </fieldset>
      </section>

      <section aria-labelledby="editar-oficios">
        <h2 id="editar-oficios" class="mb-3 text-lg font-bold">Oficios</h2>
        <ElegirOficios v-model="oficios" :categorias="datos.categorias" :error="errores.oficios" />
      </section>

      <section aria-labelledby="editar-municipios">
        <h2 id="editar-municipios" class="mb-3 text-lg font-bold">Municipios</h2>
        <ElegirMunicipios v-model:base="base" v-model:otros="otros" :municipios="datos.municipios" />
      </section>

      <section aria-labelledby="editar-fotos">
        <h2 id="editar-fotos" class="text-lg font-bold">Fotos de trabajos</h2>
        <p class="text-sm text-stone-500">Hasta {{ MAXIMO_FOTOS }}. Muestra lo que ya has hecho.</p>
        <div v-if="fotos.length" class="mt-3 grid grid-cols-3 gap-2">
          <div v-for="(f, i) in fotos" :key="i" class="relative">
            <img :src="f" :alt="`Foto ${i + 1}`" class="aspect-square w-full rounded-xl object-cover" />
            <button
              type="button"
              class="absolute top-1 right-1 grid size-9 place-items-center rounded-full bg-black/60 text-white"
              :aria-label="`Quitar foto ${i + 1}`"
              @click="fotos = fotos.filter((_, j) => j !== i)"
            >
              <X class="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div v-if="fotos.length < MAXIMO_FOTOS" class="mt-3">
          <UiPhotoPicker v-model="nuevaFoto" etiqueta="Agregar una foto" />
        </div>
      </section>

      <div>
        <p v-if="errorGuardar" class="mb-3 text-sm text-peligro" role="alert">{{ errorGuardar }}</p>
        <UiButton bloque tipo="submit" :cargando="guardando">Guardar</UiButton>
      </div>
    </form>
  </main>
</template>
