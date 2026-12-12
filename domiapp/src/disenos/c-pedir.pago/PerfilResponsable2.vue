<script setup lang="ts">
// Perfil de un responsable antes de elegirlo: foto, estrellas, aspectos, moto y comentarios recientes.
import { computed, ref, watch } from 'vue'
import { ShieldCheck, Star } from 'lucide-vue-next'
import { api, mensajeDe, type PerfilResponsable, type ResponsableDisponible } from '@/api'
import UiAvatar from '@/design/UiAvatar.vue'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import UiProgreso from '@/design/UiProgreso.vue'
import UiSkeleton from '@/design/UiSkeleton.vue'
import { useAhora } from '@/composables/useAhora'
import { NOMBRE_VEHICULO } from '@/domain/config'
import { antiguedad, haceCuanto } from '@/domain/formato'
import { NOMBRE_MOTO } from '@/domain/rules/llevarme'
import { distanciaTexto } from '@/modules/cliente/servicio'

const props = defineProps<{ responsable: ResponsableDisponible | null; elegido: boolean }>()
const emit = defineEmits<{ elegir: [] }>()
const abierto = defineModel<boolean>({ default: false })

const ahora = useAhora(60_000)
const perfil = ref<PerfilResponsable | null>(null)
const error = ref<string | null>(null)

async function cargar() {
  if (!props.responsable) return
  perfil.value = null
  error.value = null
  try {
    perfil.value = await api.servicios.perfilResponsable(props.responsable.id)
  } catch (e) {
    error.value = mensajeDe(e)
  }
}
watch(abierto, (si) => si && void cargar())

const ASPECTOS = [
  { clave: 'atencion', nombre: 'Atención' },
  { clave: 'recorrido', nombre: 'Recorrido' },
  { clave: 'presentacion', nombre: 'Presentación' },
] as const
const coma = (n: number) => n.toFixed(1).replace('.', ',')
const vehiculo = computed(() => {
  const v = perfil.value?.vehiculo
  if (!v) return ''
  const tipo = v.porte ? NOMBRE_MOTO[v.porte] : (NOMBRE_VEHICULO[v.tipo] ?? v.tipo)
  return `${tipo} · ${v.marca} · ${v.color.toLowerCase()}`
})
</script>

<template>
  <UiBottomSheet v-model="abierto" :titulo="responsable ? `Perfil de ${responsable.nombre}` : 'Perfil'">
    <div v-if="responsable" class="flex flex-col gap-4">
      <div class="flex items-center gap-4">
        <UiAvatar :nombre="responsable.nombre" :foto="responsable.foto" :tamano="84" />
        <div class="min-w-0 flex-1">
          <p class="text-xl font-extrabold break-words">{{ responsable.nombre }}</p>
          <p class="flex items-center gap-1 text-lg font-bold">
            <Star class="size-5 fill-amber-400 text-amber-400" aria-hidden="true" />{{ coma(responsable.calificacion) }}
            <span v-if="perfil" class="text-sm font-normal text-stone-500">· {{ perfil.totalCalificaciones }} calificaciones</span>
          </p>
          <p class="text-sm text-stone-500">A {{ distanciaTexto(responsable.distanciaM) }} de donde recoge el dinero</p>
        </div>
      </div>

      <p class="flex items-center gap-2 rounded-2xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
        <ShieldCheck class="size-5 shrink-0" aria-hidden="true" />Responsable, con documentos al día
      </p>

      <template v-if="perfil">
        <dl class="grid grid-cols-2 gap-2 text-center">
          <div class="rounded-2xl bg-stone-100 p-3">
            <dt class="text-xs text-stone-500">Servicios</dt>
            <dd class="text-lg font-extrabold tabular-nums">{{ perfil.totalServicios.toLocaleString('es-CO') }}</dd>
          </div>
          <div class="rounded-2xl bg-stone-100 p-3">
            <dt class="text-xs text-stone-500">En DomiApp</dt>
            <dd class="text-lg font-extrabold">{{ antiguedad(perfil.desde, ahora) }}</dd>
          </div>
          <div class="col-span-2 rounded-2xl bg-stone-100 p-3">
            <dt class="text-xs text-stone-500">Vehículo</dt>
            <dd class="font-bold break-words">{{ vehiculo }}</dd>
          </div>
        </dl>

        <section aria-labelledby="titulo-aspectos" class="flex flex-col gap-2">
          <h3 id="titulo-aspectos" class="font-bold">Lo que dicen las calificaciones</h3>
          <div v-for="a in ASPECTOS" :key="a.clave" class="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-2 text-sm">
            <span>{{ a.nombre }}</span>
            <UiProgreso :valor="perfil.aspectos[a.clave] / 5" :etiqueta="`${a.nombre}: ${coma(perfil.aspectos[a.clave])} de 5`" />
            <b class="text-right tabular-nums">{{ coma(perfil.aspectos[a.clave]) }}</b>
          </div>
        </section>

        <section aria-labelledby="titulo-comentarios" class="flex flex-col gap-2">
          <h3 id="titulo-comentarios" class="font-bold">Comentarios recientes</h3>
          <p v-if="!perfil.comentarios.length" class="text-sm text-stone-500">Todavía no tiene comentarios.</p>
          <ul class="flex flex-col gap-2">
            <li v-for="(c, i) in perfil.comentarios" :key="i" class="rounded-2xl bg-stone-50 p-3 ring-1 ring-stone-100">
              <p class="flex items-center justify-between gap-2 text-sm">
                <span class="flex" :aria-label="`${c.estrellas} de 5 estrellas`">
                  <Star v-for="n in 5" :key="n" class="size-4" :class="n <= c.estrellas ? 'fill-amber-400 text-amber-400' : 'text-stone-300'" aria-hidden="true" />
                </span>
                <span class="text-xs text-stone-500">{{ haceCuanto(c.en, ahora) }}</span>
              </p>
              <p class="mt-1 text-sm break-words text-stone-700">{{ c.texto }}</p>
            </li>
          </ul>
        </section>
      </template>
      <div v-else-if="error" class="flex flex-col gap-2 rounded-2xl bg-rose-50 p-3">
        <p class="text-sm text-peligro" role="alert">{{ error }}</p>
        <UiButton variante="secundario" tamano="md" @click="cargar">Reintentar</UiButton>
      </div>
      <template v-else>
        <UiSkeleton alto="5rem" />
        <UiSkeleton alto="8rem" />
      </template>

      <UiButton bloque class="min-h-14" :deshabilitado="!!error" @click="emit('elegir')">
        {{ elegido ? `Ya elegiste a ${responsable.nombre}` : `Elegir a ${responsable.nombre}` }}
      </UiButton>
    </div>
  </UiBottomSheet>
</template>
