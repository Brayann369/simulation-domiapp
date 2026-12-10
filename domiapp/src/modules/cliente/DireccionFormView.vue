<script setup lang="ts">
// CU-05: direcciones guardadas, con búsqueda (geocodificación simulada) o tocando el mapa.
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Search, Trash2 } from 'lucide-vue-next'
import { api } from '@/api'
import UiTopBar from '@/design/UiTopBar.vue'
import UiInput from '@/design/UiInput.vue'
import UiButton from '@/design/UiButton.vue'
import UiBadge from '@/design/UiBadge.vue'
import UiMap from '@/design/UiMap.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import type { Direccion, Punto } from '@/domain/types'
import { useSesion } from '@/stores/sesion'
import { useAccion } from '@/composables/useAccion'

const route = useRoute()
const router = useRouter()
const sesion = useSesion()
const id = String(route.params.id)
const existente = computed(() => sesion.cliente?.direcciones.find((d) => d.id === id))

const etiqueta = ref(existente.value?.etiqueta ?? '')
const texto = ref(existente.value?.texto ?? '')
const referencia = ref(existente.value?.referencia ?? '')
const punto = ref<Punto>(existente.value?.punto ?? { lat: 0, lng: 0 })
// Sin dirección previa, el mapa arranca en el centro del municipio del cliente.
if (!existente.value)
  void api.geo.municipios().then((ms) => {
    const m = ms.find((x) => x.id === sesion.cliente?.municipioId) ?? ms[0]
    if (m) punto.value = m.centro
  })
const fuera = ref(false)
const busqueda = ref('')
const resultados = ref<Direccion[]>([])
const borrar = ref(false)
const { cargando, error, ejecutar } = useAccion()

let espera: ReturnType<typeof setTimeout> | undefined
watch(busqueda, (q) => {
  clearTimeout(espera)
  if (q.trim().length < 2) return void (resultados.value = [])
  espera = setTimeout(async () => (resultados.value = await api.geo.buscarDirecciones(q, 'barbosa')), 250)
})

function usar(d: Direccion) {
  texto.value = d.texto.split(' · ').pop()!
  referencia.value = d.referencia ?? d.texto.split(' · ')[0]!
  punto.value = d.punto
  fuera.value = Boolean(d.rural)
  busqueda.value = ''
  resultados.value = []
}

async function alTocarMapa(p: Punto) {
  punto.value = p
  const r = await api.geo.describirPunto(p)
  fuera.value = r.fueraDelPueblo
  if (!texto.value) texto.value = r.texto
}

async function guardar() {
  const ok = await ejecutar(() =>
    api.perfil.guardarDireccion({ id: existente.value?.id, etiqueta: etiqueta.value, texto: texto.value, referencia: referencia.value || undefined, punto: punto.value }),
    { exito: 'Dirección guardada' },
  )
  if (ok) await router.replace('/c/perfil/direcciones')
}

async function eliminar() {
  borrar.value = false
  const ok = await ejecutar(() => api.perfil.eliminarDireccion(id), { exito: 'Dirección eliminada' })
  if (ok) await router.replace('/c/perfil/direcciones')
}
</script>

<template>
  <UiTopBar :titulo="existente ? 'Editar dirección' : 'Nueva dirección'" atras="/c/perfil/direcciones">
    <template v-if="existente" #derecha>
      <button class="flex size-11 items-center justify-center rounded-full text-peligro" aria-label="Eliminar dirección" @click="borrar = true"><Trash2 class="size-5" /></button>
    </template>
  </UiTopBar>
  <main class="flex flex-col gap-4 px-5 py-4">
    <div class="relative">
      <UiInput v-model="busqueda" etiqueta="Buscar dirección" inputmode="search" placeholder="Ej. parque, calle 9, hospital">
        <template #derecha><Search class="mr-4 size-5 text-stone-400" /></template>
      </UiInput>
      <ul v-if="resultados.length" class="tarjeta absolute inset-x-0 top-full z-[600] mt-1 max-h-64 overflow-y-auto">
        <li v-for="r in resultados" :key="r.id">
          <button class="w-full px-4 py-3 text-left hover:bg-stone-50" @click="usar(r)">
            <p class="text-sm font-medium">{{ r.texto }}</p>
            <p v-if="r.referencia" class="text-xs text-stone-500">{{ r.referencia }}</p>
          </button>
        </li>
      </ul>
    </div>

    <div class="overflow-hidden rounded-2xl ring-1 ring-stone-200">
      <UiMap :centro="punto" :marcadores="[{ id: 'pin', punto, tipo: 'pin' }]" seleccionable alto="220px" @elegir="alTocarMapa" />
    </div>
    <p class="-mt-2 flex items-center gap-2 text-xs text-stone-500">
      Toca el mapa para ajustar el punto exacto.
      <UiBadge v-if="fuera" tono="alerta">Fuera del pueblo</UiBadge>
    </p>

    <UiInput v-model="etiqueta" etiqueta="Nombre" placeholder="Casa, Trabajo, Donde mi mamá…" />
    <UiInput v-model="texto" etiqueta="Dirección" placeholder="Calle 9 # 7-34" />
    <UiInput v-model="referencia" etiqueta="Referencia (opcional)" placeholder="Casa esquinera, portón verde" />
    <p v-if="error" class="text-sm text-peligro" role="alert">{{ error }}</p>
    <UiButton bloque :cargando="cargando" @click="guardar">Guardar dirección</UiButton>
  </main>

  <UiBottomSheet v-model="borrar" titulo="¿Eliminar esta dirección?">
    <div class="flex flex-col gap-2">
      <UiButton bloque variante="peligro" @click="eliminar">Eliminar</UiButton>
      <UiButton bloque variante="fantasma" @click="borrar = false">Cancelar</UiButton>
    </div>
  </UiBottomSheet>
</template>
