<script setup lang="ts">
// CU-76: el perfil del trabajador como lo ven los demás. En la entrega 2 se usa en "Así te ven"
// (CU-73 paso 4); en la entrega 3, al abrir un trabajador desde la búsqueda. Nunca muestra el
// celular (RN-51): el contacto es por el chat de la app.
import { BadgeCheck, Clock, Hammer, MapPin, MessageCircle, Sparkles, Star, Sun, Wrench } from 'lucide-vue-next'
import type { VistaTrabajador } from '@/api'
import UiAvatar from '@/design/UiAvatar.vue'
import UiBadge from '@/design/UiBadge.vue'
import { dinero, fecha } from '@/domain/formato'
import { anios, NOMBRE_INSIGNIA, textoRespuesta } from './formulario'

defineProps<{ t: VistaTrabajador }>()

const ICONO = { verificado: BadgeCheck, nuevo: Sparkles, disponible_hoy: Sun } as const
const TONO = { verificado: 'exito', nuevo: 'info', disponible_hoy: 'marca' } as const
</script>

<template>
  <article class="flex flex-col gap-4">
    <header class="flex flex-col items-center text-center">
      <UiAvatar :nombre="t.nombre" :foto="t.foto" :tamano="80" />
      <h2 class="mt-2 text-xl font-extrabold">{{ t.nombre }}</h2>
      <p class="flex items-center gap-1 text-sm text-stone-500">
        <MapPin class="size-4" aria-hidden="true" />{{ t.municipioBase.nombre }}
        <template v-if="t.municipios.length"> · también va a {{ t.municipios.map((m) => m.nombre).join(', ') }}</template>
      </p>
      <div v-if="t.insignias.length" class="mt-2 flex flex-wrap justify-center gap-1.5">
        <UiBadge v-for="i in t.insignias" :key="i" :tono="TONO[i]"><component :is="ICONO[i]" class="size-3.5" aria-hidden="true" />{{ NOMBRE_INSIGNIA[i] }}</UiBadge>
      </div>
    </header>

    <div class="grid grid-cols-3 gap-2 text-center">
      <div class="tarjeta p-3">
        <p class="flex items-center justify-center gap-1 font-bold">
          <Star class="size-4 fill-amber-400 text-amber-400" aria-hidden="true" />{{ t.totalResenas ? t.estrellas.toFixed(1) : '—' }}
        </p>
        <p class="text-xs text-stone-500">{{ t.totalResenas === 1 ? '1 reseña' : `${t.totalResenas} reseñas` }}</p>
      </div>
      <div class="tarjeta p-3">
        <p class="font-bold">{{ t.trabajosConfirmados }}</p>
        <p class="text-xs text-stone-500">{{ t.trabajosConfirmados === 1 ? 'Trabajo hecho' : 'Trabajos hechos' }}</p>
      </div>
      <div class="tarjeta p-3">
        <p class="font-bold">{{ t.tarifaDesde ? dinero(t.tarifaDesde) : 'A convenir' }}</p>
        <p class="text-xs text-stone-500">{{ t.tarifaDesde ? 'Desde, el día' : 'Precio' }}</p>
      </div>
    </div>

    <section class="tarjeta p-4" aria-labelledby="oficios-publicos">
      <h3 id="oficios-publicos" class="flex items-center gap-2 font-bold"><Hammer class="size-4" aria-hidden="true" />Oficios</h3>
      <p v-if="!t.oficios.length" class="mt-1 text-sm text-stone-500">Ningún oficio aparece todavía.</p>
      <ul v-else class="mt-1 divide-y divide-stone-100">
        <li v-for="o in t.oficios" :key="o.oficioId" class="flex items-center justify-between gap-2 py-2">
          <span class="font-medium">{{ o.nombre }}</span>
          <span class="text-sm text-stone-500">{{ anios(o.anios) }}</span>
        </li>
      </ul>
      <p v-if="t.herramientasPropias !== undefined" class="mt-2 flex items-center gap-2 text-sm text-stone-600">
        <Wrench class="size-4" aria-hidden="true" />{{ t.herramientasPropias ? 'Lleva sus herramientas' : 'No tiene herramientas propias' }}
      </p>
      <p v-if="textoRespuesta(t.respuestaMin)" class="mt-1 flex items-center gap-2 text-sm text-stone-600">
        <Clock class="size-4" aria-hidden="true" />{{ textoRespuesta(t.respuestaMin) }}
      </p>
    </section>

    <section v-if="t.descripcion" class="tarjeta p-4" aria-labelledby="sobre-trabajador">
      <h3 id="sobre-trabajador" class="font-bold">Sobre su trabajo</h3>
      <p class="mt-1 whitespace-pre-line text-stone-700">{{ t.descripcion }}</p>
    </section>

    <section v-if="t.fotos.length" aria-labelledby="fotos-trabajos">
      <h3 id="fotos-trabajos" class="font-bold">Trabajos que ha hecho</h3>
      <div class="mt-2 grid grid-cols-3 gap-2">
        <img v-for="(f, i) in t.fotos" :key="i" :src="f" :alt="`Foto de un trabajo ${i + 1} de ${t.fotos.length}`" class="aspect-square w-full rounded-xl object-cover" />
      </div>
    </section>

    <section aria-labelledby="resenas">
      <h3 id="resenas" class="font-bold">Reseñas</h3>
      <p v-if="!t.resenas.length" class="mt-1 text-sm text-stone-500">Todavía no tiene reseñas{{ t.insignias.includes('nuevo') ? ': es nuevo en Trabajos' : '' }}.</p>
      <ul v-else class="mt-2 flex flex-col gap-2">
        <li v-for="(r, i) in t.resenas" :key="i" class="tarjeta p-3">
          <div class="flex items-center justify-between gap-2">
            <p class="font-semibold">{{ r.autor }}</p>
            <p class="text-xs text-stone-500">{{ fecha(r.en) }}</p>
          </div>
          <p class="mt-0.5 text-sm text-amber-500" :aria-label="`${r.estrellas} de 5 estrellas`">{{ '★'.repeat(r.estrellas) }}<span class="text-stone-300">{{ '★'.repeat(5 - r.estrellas) }}</span></p>
          <div v-if="r.etiquetas.length" class="mt-1 flex flex-wrap gap-1">
            <UiBadge v-for="e in r.etiquetas" :key="e">{{ e }}</UiBadge>
          </div>
          <p v-if="r.texto" class="mt-1 text-sm text-stone-700">{{ r.texto }}</p>
          <p v-if="r.respuesta" class="mt-2 rounded-xl bg-stone-50 p-2 text-sm text-stone-600"><span class="font-semibold">Respuesta:</span> {{ r.respuesta }}</p>
        </li>
      </ul>
    </section>

    <p class="flex items-start gap-2 rounded-2xl bg-stone-100 p-3 text-sm text-stone-600">
      <MessageCircle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      Se le escribe por el chat de DomiApp. Su número no se muestra.
    </p>
  </article>
</template>
