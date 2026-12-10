// Punto único de acceso a la API. Hoy siempre es la simulada; cuando exista el backend,
// aquí se elige la implementación HTTP según VITE_API_MODE.
import type { Api } from './contratos'
import { apiMock } from '@/mock'

export const api: Api = apiMock
export * from './contratos'
export * from './errores'
