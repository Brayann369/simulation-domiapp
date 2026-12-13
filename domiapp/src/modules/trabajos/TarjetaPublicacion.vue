<script setup lang="ts">
// RN-56 y RN-65: una publicación en una lista (Ofertas, Mis publicaciones, Ofertas para mí). Nunca
// lleva la dirección exacta: solo el barrio o la vereda.
import { computed } from 'vue'
import { BriefcaseBusiness, CalendarDays, CircleCheck, MapPin, Users } from 'lucide-vue-next'
import type { ResumenPublicacion } from '@/api'
import UiBadge from '@/design/UiBadge.vue'
import { useAhora } from '@/composables/useAhora'
import { ESTADO_PUBLICACION, textoCuando, textoPresupuesto, textoVence } from './formulario'

const props = defineProps<{ p: ResumenPublicacion }>()
const ahora = useAhora(60_000)
const precio = computed(() => (props.p.tipo === 'empleo' ? props.p.empleo?.pago : textoPresupuesto(props.p.presupuesto)))
</script>

<template>
  <RouterLink :to="{ name: 'trabajos-publicacion', params: { id: p.id } }" class="tarjeta flex gap-3 p-3 active:bg-stone-50">
    <img v-if="p.foto" :src="p.foto" alt="" class="size-16 shrink-0 rounded-xl object-cover" />
    <div class="min-w-0 flex-1">
      <div class="flex items-start justify-between gap-2">
        <p class="min-w-0 font-bold">
          <BriefcaseBusiness v-if="p.tipo === 'empleo'" class="mr-1 inline size-4 -translate-y-px text-marca-600" aria-label="Empleo" />{{ p.oficio.nombre }}
        </p>
        <UiBadge v-if="p.propia || p.estado !== 'activa'" class="shrink-0" :tono="ESTADO_PUBLICACION[p.estado].tono">{{ ESTADO_PUBLICACION[p.estado].texto }}</UiBadge>
        <UiBadge v-else-if="p.paraMi" class="shrink-0" tono="marca">Para ti</UiBadge>
        <UiBadge v-if="p.enRevision" class="shrink-0" tono="alerta">En revisión</UiBadge>
      </div>
      <p class="mt-0.5 line-clamp-2 text-sm text-stone-700">{{ p.descripcion }}</p>
      <p class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-stone-500">
        <span class="flex items-center gap-0.5"><MapPin class="size-3.5" aria-hidden="true" />{{ p.sector }}, {{ p.municipio.nombre }}</span>
        <span class="flex items-center gap-0.5"><CalendarDays class="size-3.5" aria-hidden="true" />{{ textoCuando(p.cuando) }}</span>
        <span v-if="p.tipo === 'empleo' && p.empleo">{{ p.empleo.cupos === 1 ? '1 cupo' : `${p.empleo.cupos} cupos` }}</span>
      </p>
      <p class="mt-1 flex flex-wrap items-center justify-between gap-x-3 text-xs">
        <span v-if="precio" class="font-semibold text-stone-700">{{ precio }}</span>
        <span v-if="p.propia" class="flex items-center gap-0.5 font-semibold text-marca-700">
          <Users class="size-3.5" aria-hidden="true" />{{ p.interesados === 1 ? '1 interesado' : `${p.interesados} interesados` }}
        </span>
        <span v-else-if="p.meInteresa" class="flex items-center gap-0.5 font-semibold text-emerald-700"><CircleCheck class="size-3.5" aria-hidden="true" />Te postulaste</span>
        <span v-else class="text-stone-500">
          {{ p.autor.nombre }}<template v-if="p.calificacionAutor"> · <span :title="`${p.calificacionAutor.pagoPct} % de los trabajadores dice que pagó lo acordado`">pagó {{ p.calificacionAutor.pagoPct }} %</span></template>
        </span>
        <span v-if="p.propia && p.estado === 'activa'" class="text-stone-500">{{ textoVence(p.venceEn, ahora) }}</span>
      </p>
    </div>
  </RouterLink>
</template>
