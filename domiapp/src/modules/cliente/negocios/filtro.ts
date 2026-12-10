// Filtros de la lista de negocios. Viven fuera del componente para que no se pierdan al entrar a un
// negocio y volver.
import { reactive } from 'vue'
import type { AlcanceNegocios } from '@/api'

export const filtroNegocios = reactive({
  alcance: 'mi_municipio' as AlcanceNegocios,
  municipioId: '',
  categorias: [] as string[],
  texto: '',
})
