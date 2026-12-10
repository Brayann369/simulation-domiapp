import { beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/api'
import { ApiError } from '@/api/errores'
import { leer } from '@/mock/db'
import { avanzar } from '@/mock/clock'
import { escuchar } from '@/mock/bus'
import { admin } from '@/mock/server/admin'
import { TIEMPO, DOCUMENTOS_PRESTADOR } from '@/domain/config'
import type { Cliente, Prestador } from '@/domain/types'
import { baseLimpia, otroTelefono } from './preparar'

const codigoDe = (celular: string) => leer().otps[celular]!.codigo

async function verificar(celular: string) {
  await api.auth.enviarCodigo(celular)
  await api.auth.verificarCodigo(celular, codigoDe(celular))
}

const FOTO = 'data:image/jpeg;base64,AAAA'
const datosPrestador = (celular: string) => ({
  tipo: 'domiciliario' as const,
  nombre: 'Pedro Nuevo Díaz',
  cedula: '1098765432',
  celular,
  foto: FOTO,
  vehiculo: { tipo: 'moto' as const, placa: 'abc12d', marca: 'Honda', color: 'Rojo' },
  documentos: DOCUMENTOS_PRESTADOR.map((tipo) => ({ tipo, foto: FOTO })),
})

describe('CU-03 código SMS', () => {
  beforeEach(baseLimpia)

  it('envía un SMS a este teléfono y valida el código', async () => {
    let sms = ''
    const quitar = api.tiempoReal.escuchar((e) => e.tipo === 'sms' && (sms = e.codigo))
    await api.auth.enviarCodigo('3209998877')
    expect(sms).toHaveLength(6)
    await expect(api.auth.verificarCodigo('3209998877', '000000x')).rejects.toBeInstanceOf(ApiError)
    await api.auth.verificarCodigo('3209998877', sms)
    quitar()
  })

  it('no deja pedir otro código antes de 30 s y el código vence', async () => {
    await api.auth.enviarCodigo('3209998877')
    await expect(api.auth.enviarCodigo('3209998877')).rejects.toMatchObject({ codigo: 'espera_reenvio' })
    avanzar(6 * TIEMPO.MIN)
    await expect(api.auth.verificarCodigo('3209998877', codigoDe('3209998877'))).rejects.toMatchObject({ codigo: 'codigo_vencido' })
  })
})

describe('CU-01 registro de cliente', () => {
  beforeEach(baseLimpia)

  it('exige celular verificado y política aceptada; queda en nivel básico', async () => {
    const datos = { nombre: 'Ana María Ruiz', celular: '3209998877', aceptaPolitica: true }
    await expect(api.auth.registrarCliente(datos)).rejects.toMatchObject({ codigo: 'celular_no_verificado' })
    await verificar('3209998877')
    await expect(api.auth.registrarCliente({ ...datos, aceptaPolitica: false })).rejects.toMatchObject({ codigo: 'politica_no_aceptada' })
    const sesion = await api.auth.registrarCliente(datos)
    const u = (await api.auth.usuarioActual()) as Cliente
    expect(sesion.rol).toBe('cliente')
    expect(u.nivel).toBe('basico')
  })

  it('1a: un celular ya registrado no se vuelve a registrar', async () => {
    expect(await api.auth.existeCelular('3001112233')).toEqual({ existe: true, rol: 'cliente' })
    await verificar('3001112233')
    await expect(api.auth.registrarCliente({ nombre: 'Otra Persona', celular: '3001112233', aceptaPolitica: true })).rejects.toMatchObject({ codigo: 'celular_registrado' })
  })
})

describe('CU-02 verificación de identidad', () => {
  beforeEach(baseLimpia)

  it('pendiente → aprobada sube a nivel verificado; rechazada guarda el motivo', async () => {
    await api.auth.entrarComoDemo('c-basico')
    await api.perfil.solicitarVerificacion({ cedulaFoto: FOTO, selfie: FOTO })
    expect(((await api.auth.usuarioActual()) as Cliente).verificacion.estado).toBe('pendiente')
    admin.rechazarVerificacion('c-basico', 'La foto no se lee')
    expect(((await api.auth.usuarioActual()) as Cliente).verificacion.motivoRechazo).toBe('La foto no se lee')
    await api.perfil.solicitarVerificacion({ cedulaFoto: FOTO, selfie: FOTO })
    admin.aprobarVerificacion('c-basico')
    expect(((await api.auth.usuarioActual()) as Cliente).nivel).toBe('verificado')
  })
})

describe('CU-06 / CU-10 registro y aprobación de prestador', () => {
  beforeEach(baseLimpia)

  it('queda pendiente, se rechaza un documento, se corrige y se aprueba', async () => {
    await verificar('3207776655')
    await api.auth.registrarPrestador(datosPrestador('3207776655'))
    let p = (await api.auth.usuarioActual()) as Prestador
    expect(p.estadoCuenta).toBe('pendiente')
    expect(p.vehiculo.placa).toBe('ABC12D')

    admin.rechazarPrestador(p.id, ['soat'], 'SOAT vencido')
    p = (await api.auth.usuarioActual()) as Prestador
    expect(p.estadoCuenta).toBe('rechazada')
    expect(p.documentos.find((d) => d.tipo === 'soat')!.estado).toBe('rechazado')

    await expect(api.perfil.actualizarDocumentos({ documentos: [{ tipo: 'licencia', foto: FOTO }] })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    await api.perfil.actualizarDocumentos({ documentos: [{ tipo: 'soat', foto: FOTO }] })
    expect(((await api.auth.usuarioActual()) as Prestador).estadoCuenta).toBe('pendiente')

    admin.aprobarPrestador(p.id)
    expect(((await api.auth.usuarioActual()) as Prestador).estadoCuenta).toBe('activa')
  })

  it('rechaza placas mal escritas', async () => {
    await verificar('3207776655')
    const datos = datosPrestador('3207776655')
    await expect(api.auth.registrarPrestador({ ...datos, vehiculo: { ...datos.vehiculo, placa: 'ABC123' } })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
  })

  it('cambiar el vehículo devuelve la cuenta a revisión (CU-05)', async () => {
    await api.auth.entrarComoDemo('p-05')
    await api.perfil.actualizarDocumentos({
      vehiculo: { tipo: 'moto', placa: 'XYZ98A', marca: 'AKT', color: 'Negro' },
      documentos: [{ tipo: 'tarjeta_propiedad', foto: FOTO }],
    })
    const p = (await api.auth.usuarioActual()) as Prestador
    expect(p.estadoCuenta).toBe('pendiente')
    expect(p.disponibilidad.activo).toBe(false)
  })
})

describe('CU-04 / RN-40 sesión', () => {
  beforeEach(baseLimpia)

  it('entra con celular y código', async () => {
    await expect(api.auth.iniciarSesion('3002223344')).rejects.toMatchObject({ codigo: 'celular_no_verificado' })
    await verificar('3002223344')
    expect((await api.auth.iniciarSesion('3002223344')).usuarioId).toBe('c-verificado')
  })

  it('un prestador solo tiene sesión en un celular', async () => {
    await api.auth.entrarComoDemo('p-01')
    const telefonoA = sessionStorage.getItem('domiapp:deviceId')!
    const guardadoA = { ...sessionStorage }
    const cerradas: string[] = []
    const quitar = escuchar((e) => e.tipo === 'sesion:cerrada' && cerradas.push(e.deviceId))

    otroTelefono()
    await api.auth.entrarComoDemo('p-01')
    expect(cerradas).toEqual([telefonoA])

    // De vuelta en el teléfono A, la sesión ya no vale.
    sessionStorage.clear()
    Object.entries(guardadoA).forEach(([k, v]) => sessionStorage.setItem(k, v as string))
    expect(api.auth.estadoSesion()).toEqual({ sesion: null, cerradaPorOtroCelular: true })
    quitar()
  })

  it('Google: cuenta vinculada entra; cuenta nueva pide registro', async () => {
    const r1 = await api.auth.iniciarSesionSocial('google', 'andres.pardo@gmail.com')
    expect(r1.tipo).toBe('sesion')
    const r2 = await api.auth.iniciarSesionSocial('google', 'nuevo.usuario@gmail.com')
    expect(r2).toMatchObject({ tipo: 'requiere_registro', nombre: 'Valentina Ríos Acosta' })
  })
})

describe('CU-11 y suspensión', () => {
  beforeEach(baseLimpia)

  it('solo marca responsables con 4,5 o más', () => {
    expect(() => admin.marcarResponsable('p-10', true)).toThrow(ApiError)
    admin.marcarResponsable('p-04', true)
    expect((leer().usuarios.find((u) => u.id === 'p-04') as Prestador).responsable).toBe(true)
  })

  it('una suspensión vencida ya no bloquea', async () => {
    await api.auth.entrarComoDemo('c-suspendido')
    expect((await api.auth.usuarioActual())!.estadoCuenta).toBe('suspendida')
    avanzar(5 * TIEMPO.DIA)
    expect((await api.auth.usuarioActual())!.estadoCuenta).toBe('activa')
  })
})
