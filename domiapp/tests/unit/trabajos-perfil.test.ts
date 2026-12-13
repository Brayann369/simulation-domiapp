// V9, entrega 2: perfil de trabajador (CU-72, CU-73, CU-74, RN-48, RN-50, RN-54, RN-64).
import { beforeEach, describe, expect, it } from 'vitest'
import { api, type DatosRegistroOficios } from '@/api'
import { leer, mutar } from '@/mock/db'
import { ahora, avanzar } from '@/mock/clock'
import { admin } from '@/mock/server/admin'
import { trabajosAdmin } from '@/mock/server/trabajos/admin'
import { CUENTAS_DEMO } from '@/mock/seed'
import { CLIENTE_CON_OFICIO, SEMILLA_TRABAJOS } from '@/mock/seed/trabajos'
import { medianocheDe } from '@/domain/rules/trabajadores'
import { baseLimpia, otroTelefono } from './preparar'

async function como(id: string) {
  otroTelefono()
  await api.auth.entrarComoDemo(id)
}

const datos = (cambios: Partial<DatosRegistroOficios> = {}): DatosRegistroOficios => ({
  mayorDeEdad: true,
  oficios: [{ oficioId: 'albanil', anios: 5 }],
  municipioBaseId: 'barbosa',
  municipios: ['guepsa'],
  ...cambios,
})

describe('seed de Trabajos (entrega 2)', () => {
  beforeEach(baseLimpia)

  it('trae 13 trabajadores, las cuentas demo y uno de aseo sin verificar que no aparece', async () => {
    const db = leer()
    expect(db.semillaTrabajos).toBe(SEMILLA_TRABAJOS)
    expect(db.perfilesTrabajador).toHaveLength(13)
    expect(CUENTAS_DEMO.map((c) => c.usuarioId)).toEqual(expect.arrayContaining([CLIENTE_CON_OFICIO, 'p-06']))
    await como('c-tr-02')
    const p = await api.trabajos.miPerfil()
    expect(p!.visible).toBe(false)
    expect(p!.oficios[0]!.estado).toBe('falta_verificar')
  })

  it('las cifras salen de los acuerdos: estrellas, trabajos confirmados, nuevos y rapidez', async () => {
    await como(CLIENTE_CON_OFICIO)
    const p = (await api.trabajos.miPerfil())!
    expect(p.visible).toBe(true)
    expect(p.publico.trabajosConfirmados).toBe(6)
    expect(p.publico.estrellas).toBe(4.7)
    expect(p.publico.totalResenas).toBe(6)
    expect(p.publico.respuestaMin).toBeGreaterThan(0)
    expect(p.publico.insignias).not.toContain('nuevo')
    expect(p.publico.resenas.length).toBeGreaterThan(0)
    // RN-51: el perfil público nunca trae el celular.
    expect(JSON.stringify(p.publico)).not.toContain('3011000000')
    await como('c-tr-05')
    expect((await api.trabajos.miPerfil())!.publico.insignias).toContain('nuevo')
    await como('c-tr-01')
    expect((await api.trabajos.miPerfil())!.publico.insignias).toEqual(expect.arrayContaining(['verificado', 'disponible_hoy']))
  })
})

describe('CU-72 Registrar mis oficios', () => {
  beforeEach(baseLimpia)

  it('RN-48: sin la casilla de mayor de 18 o con 4 oficios no deja; una sola vez', async () => {
    await como('c-basico')
    expect(await api.trabajos.miPerfil()).toBeNull()
    await expect(api.trabajos.registrarOficios(datos({ mayorDeEdad: false }))).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    const cuatro = ['albanil', 'pintor', 'plomero', 'electricista'].map((oficioId) => ({ oficioId, anios: 1 }))
    await expect(api.trabajos.registrarOficios(datos({ oficios: cuatro }))).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    const p = await api.trabajos.registrarOficios(datos())
    expect(p.visible).toBe(true)
    expect(p.perfil.municipios).toEqual(['guepsa'])
    await expect(api.trabajos.registrarOficios(datos())).rejects.toMatchObject({ codigo: 'no_permitido' })
  })

  it('CU-72 3a: "Otro" queda pendiente; si la lista ya lo reconoce, se guarda como ese oficio', async () => {
    await como('c-basico')
    const p = await api.trabajos.registrarOficios(datos({ oficios: [{ propuesto: 'Tejedora', anios: 10 }, { propuesto: 'pañete', anios: 3 }] }))
    expect(p.oficios.map((o) => [o.nombre, o.estado])).toEqual([
      ['Tejedora', 'otro_pendiente'],
      ['Albañil / maestro de obra', 'visible'],
    ])
    // El seed ya trae el "Tejedora" de Ana Belén: este es otro, de Laura.
    expect(leer().oficiosPropuestos.filter((o) => o.usuarioId === 'c-basico').map((o) => o.texto)).toEqual(['Tejedora'])
    // Al editar, el "Otro" se conserva por su id.
    const editado = await api.trabajos.actualizarPerfil({ oficios: [{ propuestoId: p.oficios[0]!.propuestoId, anios: 11 }] })
    expect(editado.oficios).toHaveLength(1)
    expect(editado.oficios[0]!.anios).toBe(11)
    expect(editado.visible).toBe(false)
  })

  it('CU-72 3b (cliente): aseo pide la verificación; con CU-02 aprobado aparece', async () => {
    await como('c-basico')
    const p = await api.trabajos.registrarOficios(datos({ oficios: [{ oficioId: 'aseo-casas', anios: 2 }] }))
    expect(p.verificacion.tipo).toBe('cliente')
    expect(p.oficios[0]!.estado).toBe('falta_verificar')
    expect(p.visible).toBe(false)
    expect(p.motivoNoVisible).toMatch(/verificar/)

    await como('c-pendiente')
    const enRevision = await api.trabajos.registrarOficios(datos({ oficios: [{ oficioId: 'cuidado-ninos', anios: 2 }] }))
    expect(enRevision.oficios[0]!.estado).toBe('verificacion_en_revision')
    admin.aprobarVerificacion('c-pendiente')
    expect((await api.trabajos.miPerfil())!.visible).toBe(true)
  })

  it('CU-72 3b (prestador, decisión 3): pide una selfie aparte que aprueba el administrador', async () => {
    await como('p-01')
    const p = await api.trabajos.registrarOficios(datos({ oficios: [{ oficioId: 'cuidado-ninos', anios: 4 }, { oficioId: 'pintor', anios: 2 }] }))
    expect(p.verificacion).toMatchObject({ tipo: 'selfie', estado: 'ninguna' })
    expect(p.oficios.map((o) => o.estado)).toEqual(['falta_verificar', 'visible'])
    expect(p.publico.oficios.map((o) => o.oficioId)).toEqual(['pintor'])
    const enviada = await api.trabajos.enviarSelfieTrabajos('data:image/jpeg;base64,AAAA')
    expect(enviada.oficios[0]!.estado).toBe('verificacion_en_revision')
    expect(trabajosAdmin.selfiesPendientes().map((s) => s.usuarioId)).toEqual(['p-01'])
    trabajosAdmin.aprobarSelfie('p-01')
    const aprobada = (await api.trabajos.miPerfil())!
    expect(aprobada.oficios.map((o) => o.estado)).toEqual(['visible', 'visible'])
    expect(aprobada.publico.insignias).toContain('verificado')

    await como('c-basico')
    await api.trabajos.registrarOficios(datos())
    await expect(api.trabajos.enviarSelfieTrabajos('data:image/jpeg;base64,AAAA')).rejects.toMatchObject({ codigo: 'no_permitido' })
  })

  it('rechazar la selfie deja el motivo y se puede volver a enviar', async () => {
    await como('p-02')
    await api.trabajos.registrarOficios(datos({ oficios: [{ oficioId: 'aseo-casas', anios: 1 }] }))
    await api.trabajos.enviarSelfieTrabajos('data:image/jpeg;base64,AAAA')
    trabajosAdmin.rechazarSelfie('p-02', 'La foto salió borrosa')
    const p = (await api.trabajos.miPerfil())!
    expect(p.verificacion).toMatchObject({ estado: 'rechazada', motivoRechazo: 'La foto salió borrosa' })
    expect(p.oficios[0]!.estado).toBe('falta_verificar')
    await api.trabajos.enviarSelfieTrabajos('data:image/jpeg;base64,BBBB')
    expect((await api.trabajos.miPerfil())!.verificacion.estado).toBe('pendiente')
  })

  it('decisión 2: el conductor de carga también registra oficios; el prestador pendiente aparece al ser aprobado', async () => {
    await como('k-01')
    expect((await api.trabajos.registrarOficios(datos({ oficios: [{ oficioId: 'cargue-descargue', anios: 3 }] }))).visible).toBe(true)
    await como('p-12')
    const pendiente = await api.trabajos.registrarOficios(datos())
    expect(pendiente.visible).toBe(false)
    expect(pendiente.motivoNoVisible).toMatch(/aprueben tu cuenta/)
    admin.aprobarPrestador('p-12')
    expect((await api.trabajos.miPerfil())!.visible).toBe(true)
  })
})

describe('CU-73 Editar perfil de trabajador', () => {
  beforeEach(baseLimpia)

  it('guarda descripción, tarifa, herramientas, fotos y municipios; no toca las cifras', async () => {
    await como(CLIENTE_CON_OFICIO)
    const antes = (await api.trabajos.miPerfil())!
    const p = await api.trabajos.actualizarPerfil({
      descripcion: '  Hago casas  ',
      tarifaDesde: 120_000,
      herramientasPropias: false,
      fotos: ['data:image/jpeg;base64,AAAA'],
      municipioBaseId: 'guepsa',
      municipios: ['barbosa', 'guepsa', 'velez'],
      // Lo que calcula el sistema no se puede cambiar.
      ...({ estrellas: 1, trabajosConfirmados: 99 } as object),
    })
    expect(p.perfil).toMatchObject({ descripcion: 'Hago casas', tarifaDesde: 120_000, herramientasPropias: false, municipioBaseId: 'guepsa', municipios: ['barbosa', 'velez'] })
    expect(p.publico.estrellas).toBe(antes.publico.estrellas)
    expect(p.publico.trabajosConfirmados).toBe(antes.publico.trabajosConfirmados)
    expect((await api.trabajos.actualizarPerfil({ tarifaDesde: null })).perfil.tarifaDesde).toBeUndefined()
    await expect(api.trabajos.actualizarPerfil({ fotos: Array(7).fill('data:image/jpeg;base64,A') })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    await expect(api.trabajos.actualizarPerfil({ municipioBaseId: 'bogota' })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
  })
})

describe('CU-74 "Disponible hoy"', () => {
  beforeEach(baseLimpia)

  it('dura hasta la medianoche o hasta apagarlo (RN-54)', async () => {
    await como(CLIENTE_CON_OFICIO)
    const encendido = await api.trabajos.disponibleHoy(true)
    expect(encendido.disponibleHoy).toBe(true)
    expect(encendido.perfil.disponibleHasta).toBe(medianocheDe(ahora()))
    expect(encendido.publico.insignias).toContain('disponible_hoy')
    expect((await api.trabajos.disponibleHoy(false)).disponibleHoy).toBe(false)
    await api.trabajos.disponibleHoy(true)
    avanzar(medianocheDe(ahora()) - ahora() + 1000)
    expect((await api.trabajos.miPerfil())!.disponibleHoy).toBe(false)
  })
})

describe('RN-64 Registro asistido', () => {
  beforeEach(baseLimpia)

  it('crea la cuenta y el perfil pendientes; se activa con el código y la política', async () => {
    await como('c-verificado')
    const r = await api.trabajos.registrarAsistido({ ...datos({ oficios: [{ oficioId: 'pintor', anios: 30 }] }), nombre: 'Pedro Ruiz Gil', celular: '3209998877' })
    expect(r.celular).toBe('3209998877')
    const nuevo = leer().usuarios.find((u) => u.celular === '3209998877')!
    expect(nuevo.rol).toBe('cliente')
    const espera = trabajosAdmin.asistidosEnEspera()
    expect(espera).toHaveLength(1)
    expect(espera[0]).toMatchObject({ usuarioId: nuevo.id, porNombre: 'Andrés Pardo Suárez' })
    expect(leer().bitacora.some((b) => b.tipo === 'sms' && b.texto.includes(espera[0]!.codigo))).toBe(true)

    await como(nuevo.id)
    const pendiente = await api.trabajos.asistidoPendiente()
    expect(pendiente).toMatchObject({ porNombre: 'Andrés Pardo Suárez', oficios: ['Pintor'], municipioBase: 'Barbosa', requierePolitica: true })
    const perfil = (await api.trabajos.miPerfil())!
    expect(perfil.visible).toBe(false)
    expect(perfil.perfil.asistido?.codigo).toBeUndefined()
    await expect(api.trabajos.disponibleHoy(true)).rejects.toMatchObject({ codigo: 'no_permitido' })
    await expect(api.trabajos.confirmarAsistido('000000', true)).rejects.toMatchObject({ codigo: 'codigo_invalido' })
    await expect(api.trabajos.confirmarAsistido(espera[0]!.codigo, false)).rejects.toMatchObject({ codigo: 'politica_no_aceptada' })
    const activo = await api.trabajos.confirmarAsistido(espera[0]!.codigo, true)
    expect(activo.visible).toBe(true)
    expect(await api.trabajos.asistidoPendiente()).toBeNull()
    expect(trabajosAdmin.asistidosEnEspera()).toEqual([])
  })

  it('a una cuenta que ya existe le crea el perfil sin pedir la política otra vez; puede rechazarlo', async () => {
    await como('p-03')
    await api.trabajos.registrarAsistido({ ...datos(), nombre: 'Laura Gómez Rincón', celular: '3001112233' })
    await como('c-basico')
    expect((await api.trabajos.asistidoPendiente())!.requierePolitica).toBe(false)
    expect(leer().notificaciones['c-basico']![0]!.tipo).toBe('trabajos')
    await api.trabajos.rechazarAsistido()
    expect(await api.trabajos.miPerfil()).toBeNull()
  })

  it('no se puede para sí mismo, para quien ya tiene perfil ni desde una cuenta de prestador pendiente', async () => {
    await como('c-verificado')
    await expect(api.trabajos.registrarAsistido({ ...datos(), nombre: 'Andrés Pardo', celular: '3002223344' })).rejects.toMatchObject({ codigo: 'datos_invalidos' })
    await expect(api.trabajos.registrarAsistido({ ...datos(), nombre: 'Ramiro Galvis', celular: '3011000000' })).rejects.toMatchObject({ codigo: 'no_permitido' })
    await como('p-12')
    await expect(api.trabajos.registrarAsistido({ ...datos(), nombre: 'Pedro Ruiz', celular: '3209998877' })).rejects.toMatchObject({ codigo: 'no_permitido' })
  })

  it('el administrador también puede crearlo desde el simulador', () => {
    const r = trabajosAdmin.registrarAsistido({ ...datos(), nombre: 'Rosa Elvira Peña', celular: '3157776655' })
    expect(r.codigo).toMatch(/^\d{6}$/)
    expect(trabajosAdmin.asistidosEnEspera()[0]).toMatchObject({ celular: '3157776655', porNombre: 'Administrador' })
  })
})

describe('decisión 28: los datos sembrados de una entrega se agregan sin borrar los demás', () => {
  beforeEach(baseLimpia)

  it('una base con la semilla 1 recibe a los trabajadores al cargar', () => {
    mutar((db) => {
      db.perfilesTrabajador = []
      db.acuerdosTrabajo = []
      db.semillaTrabajos = 1
      db.usuarios[0]!.nombre = 'Dato de prueba'
    })
    window.dispatchEvent(new StorageEvent('storage', { key: 'domiapp:db' }))
    const db = leer()
    expect(db.semillaTrabajos).toBe(SEMILLA_TRABAJOS)
    expect(db.perfilesTrabajador).toHaveLength(13)
    expect(db.acuerdosTrabajo.length).toBeGreaterThan(0)
    expect(db.usuarios[0]!.nombre).toBe('Dato de prueba')
    // Los usuarios sembrados no se repiten.
    expect(db.usuarios.filter((u) => u.id === CLIENTE_CON_OFICIO)).toHaveLength(1)
  })
})

describe('acceso a las pantallas de Trabajos', () => {
  beforeEach(baseLimpia)

  it('el prestador en revisión puede registrar oficios al crear la cuenta, pero nada más', async () => {
    const { resolverAcceso } = await import('@/router/acceso')
    const pendiente = leer().usuarios.find((u) => u.id === 'p-12')!
    const ruta = (name: string, meta = {}) => ({ name, meta }) as unknown as Parameters<typeof resolverAcceso>[0]
    expect(resolverAcceso(ruta('trabajos-oficios', { permitePendiente: true }), pendiente)).toBe(true)
    expect(resolverAcceso(ruta('trabajos-mi-perfil'), pendiente)).toEqual({ name: 'p-pendiente' })
    const cliente = leer().usuarios.find((u) => u.id === 'c-basico')!
    expect(resolverAcceso(ruta('trabajos-mi-perfil'), cliente)).toBe(true)
  })
})
