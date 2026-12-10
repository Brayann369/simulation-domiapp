import { beforeEach, describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { api } from '@/api'
import type { Cliente } from '@/domain/types'
import { baseLimpia } from './preparar'

describe('CU-05 direcciones guardadas', () => {
  beforeEach(baseLimpia)

  it('guarda una dirección aunque el punto venga de un objeto reactivo de Vue', async () => {
    await api.auth.entrarComoDemo('c-verificado')
    const punto = reactive({ lat: 5.93, lng: -73.61 })
    const u = (await api.perfil.guardarDireccion({ etiqueta: 'Donde mi mamá', texto: 'Calle 5 # 3-10', punto })) as Cliente
    const nueva = u.direcciones.find((d) => d.etiqueta === 'Donde mi mamá')
    expect(nueva?.punto).toEqual({ lat: 5.93, lng: -73.61 })
  })

  it('pide nombre y dirección', async () => {
    await api.auth.entrarComoDemo('c-verificado')
    expect(() => api.perfil.guardarDireccion({ etiqueta: ' ', texto: '', punto: { lat: 0, lng: 0 } })).toThrow()
  })
})
