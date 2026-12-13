// V10, La Plaza (P13): implementación simulada de PlazaApi. Cada fase agrega aquí sus métodos desde
// los archivos de esta carpeta.
import type { PlazaApi } from '@/api/contratos'
import { plazaPublicacionesMock } from './publicaciones'
import { plazaModeracionMock } from './moderacion'
import { plazaInteraccionMock } from './interaccion'
import { plazaDenunciasMock } from './denuncias'
import { plazaNoticiasMock } from './noticias'
import { plazaReportesMock } from './reportes'
import { plazaMercadoMock } from './mercado'
import { plazaMetricasMock } from './metricas'

export const plazaMock: PlazaApi = {
  ...plazaPublicacionesMock,
  ...plazaModeracionMock,
  ...plazaInteraccionMock,
  ...plazaDenunciasMock,
  ...plazaNoticiasMock,
  ...plazaReportesMock,
  ...plazaMercadoMock,
  ...plazaMetricasMock,
}
