// V9, Trabajos (P12): implementación simulada de TrabajosApi. Cada entrega de la v9 agrega aquí sus
// métodos desde los archivos de esta carpeta. No confundir con ../trabajo.ts (turnos, V3).
import type { TrabajosApi } from '@/api/contratos'
import { porCategoria } from '@/domain/rules/oficios'
import { leer } from '../../db'
import { copia, red } from '../util'
import { perfilTrabajosMock } from './perfil'
import { busquedaTrabajosMock } from './busqueda'
import { chatTrabajosMock } from './chat'
import { publicacionesTrabajosMock } from './publicaciones'
import { acuerdosTrabajosMock } from './acuerdos'
import { moderacionTrabajosMock } from './moderacion'

export const trabajosMock: TrabajosApi = {
  async oficios() {
    await red('lectura')
    return copia(porCategoria(leer().oficios))
  },
  ...perfilTrabajosMock,
  ...busquedaTrabajosMock,
  ...chatTrabajosMock,
  ...publicacionesTrabajosMock,
  ...acuerdosTrabajosMock,
  ...moderacionTrabajosMock,
}
