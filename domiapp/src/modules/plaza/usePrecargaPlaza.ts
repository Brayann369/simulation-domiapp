// V10, La Plaza, Fase 5 (CU-102): "Pedir el domicilio" abre "Recoger un paquete" con `?plaza=<solicitud>`.
// Precarga el origen (texto fijo y punto aproximado: RN-88) y lo que se lleva. El servidor pone la
// dirección real del vendedor como origen. Lo usan los tres diseños de la pantalla; sin `?plaza=` no hace nada.
import { onMounted, ref, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { api, mensajeDe, type RecogidaPlazaVista } from '@/api'
import type { Lugar } from '@/domain/types'

export function usePrecargaPlaza(origen: Ref<Lugar | null>, descripcion: Ref<string>) {
  const route = useRoute()
  const plazaRecogidaId = typeof route.query.plaza === 'string' && route.query.plaza ? route.query.plaza : undefined
  const recogidaPlaza = ref<RecogidaPlazaVista | null>(null)
  const errorPlaza = ref<string | null>(null)

  onMounted(async () => {
    if (!plazaRecogidaId) return
    try {
      const r = await api.plaza.recogida(plazaRecogidaId)
      recogidaPlaza.value = r
      if (r.origen) origen.value = r.origen
      if (!descripcion.value.trim()) descripcion.value = r.publicacion.titulo.slice(0, 120)
    } catch (e) {
      errorPlaza.value = mensajeDe(e)
    }
  })

  return { plazaRecogidaId, recogidaPlaza, errorPlaza }
}
