// V9, entrega 1: reglas puras de Trabajos (RN-48 a RN-63 y decisiones del plan de la v9).
import { describe, expect, it } from 'vitest'
import { CONFIG, TIEMPO } from '@/domain/config'
import type { AcuerdoTrabajo, Oficio, Publicacion } from '@/domain/types'
import { oficiosIniciales } from '@/mock/seed/oficios'
import {
  errorOficiosElegidos,
  esBusquedaDeNegocio,
  normalizar,
  oficiosParecidos,
  porCategoria,
  reconocerOficio,
  sugerirOficioDeTexto,
  terminosRepetidos,
} from '@/domain/rules/oficios'
import {
  disponibleHoy,
  esNuevo,
  estrellasAjustadas,
  medianocheDe,
  ordenarTrabajadores,
  puntajeRespuesta,
  relacionConMunicipio,
  separarPorCercania,
  visibleEnOficio,
  type EstadoVisibilidad,
  type TrabajadorParaOrden,
} from '@/domain/rules/trabajadores'
import {
  cuposLlenos,
  debeAvisarRenovar,
  elegirDestinatarios,
  fechaPermitida,
  haVencido,
  recibidasHoy,
  razonNoPostular,
  renovada,
  revisarTexto,
  sumarRecibida,
  venceEn,
  type CandidatoRecomendacion,
} from '@/domain/rules/publicaciones'
import { chatAbierto, debePreguntarTermino, debeTerminarSolo, promedioEstrellas, puedeCalificar, resumenContratante } from '@/domain/rules/acuerdos'
import { debeOcultar, reportantesDistintos } from '@/domain/rules/reportes'

const { DIA, HORA } = TIEMPO
/** Sábado 12 de diciembre de 2026, 10:00 (hora local). */
const T0 = new Date(2026, 11, 12, 10).getTime()
const CATALOGO = oficiosIniciales()
const id = (o: Oficio | null) => o?.id ?? null

describe('lista de oficios del seed (P12)', () => {
  it('tiene 37 oficios en 9 categorías; aseo y cuidado exigen verificado (RN-50)', () => {
    expect(CATALOGO).toHaveLength(37)
    expect(porCategoria(CATALOGO)).toHaveLength(9)
    expect(CATALOGO.filter((o) => o.exigeVerificado).map((o) => o.id)).toEqual(['aseo-casas', 'cuidado-ninos', 'cuidado-adultos'])
  })

  it('ningún nombre ni sinónimo lleva a dos oficios', () => {
    expect(terminosRepetidos(CATALOGO)).toEqual([])
  })
})

describe('RN-49: reconocer el oficio por sus sinónimos', () => {
  it('normaliza sin tildes, mayúsculas ni signos', () => {
    expect(normalizar('  Albañil / MAESTRO de obra ')).toBe('albanil maestro de obra')
  })

  it('reconoce nombres y sinónimos sin distinguir tildes ni mayúsculas', () => {
    expect(id(reconocerOficio('maestro', CATALOGO))).toBe('albanil')
    expect(id(reconocerOficio('PAÑETE', CATALOGO))).toBe('albanil')
    expect(id(reconocerOficio('enchapé', CATALOGO))).toBe('albanil')
    expect(id(reconocerOficio('cotero', CATALOGO))).toBe('cargue-descargue')
    expect(id(reconocerOficio('Señora del aseo', CATALOGO))).toBe('aseo-casas')
    expect(id(reconocerOficio('maestro de obra', CATALOGO))).toBe('albanil')
  })

  it('acepta plurales y el comienzo de una palabra si es de un solo oficio', () => {
    expect(id(reconocerOficio('pintores', CATALOGO))).toBe('pintor')
    expect(id(reconocerOficio('albañiles', CATALOGO))).toBe('albanil')
    expect(id(reconocerOficio('electri', CATALOGO))).toBe('electricista')
    expect(reconocerOficio('xyz', CATALOGO)).toBeNull()
  })

  it('no reconoce un oficio desactivado (CU-87)', () => {
    const sinPintor = CATALOGO.map((o) => (o.id === 'pintor' ? { ...o, activo: false } : o))
    expect(reconocerOficio('pintor', sinPintor)).toBeNull()
  })

  it('CU-75 2a: sugiere los oficios más parecidos', () => {
    expect(id(oficiosParecidos('plomeo', CATALOGO)[0] ?? null)).toBe('plomero')
    expect(id(oficiosParecidos('carpintro', CATALOGO)[0] ?? null)).toBe('carpintero')
    expect(oficiosParecidos('zzzzzzzz', CATALOGO)).toEqual([])
    // "empanadas" se parece a "empleada" (Aseo de casas), pero no lo suficiente.
    expect(oficiosParecidos('empanadas', CATALOGO)).toEqual([])
  })

  it('CU-78 paso 3: sugiere el oficio a partir del texto de la publicación', () => {
    expect(id(sugerirOficioDeTexto('Busco maestro para construir una habitación en el patio', CATALOGO))).toBe('albanil')
    expect(id(sugerirOficioDeTexto('Necesito recolectores de café para la finca', CATALOGO))).toBe('recolector')
    // Gana el término más largo: "ayudante de construcción" y no "construcción" (Albañil).
    expect(id(sugerirOficioDeTexto('Se necesita ayudante de construcción por 3 días', CATALOGO))).toBe('ayudante-construccion')
    expect(sugerirOficioDeTexto('Hola, buenas tardes', CATALOGO)).toBeNull()
  })

  it('decisión 14 (RN-66): reconoce búsquedas de vendedores', () => {
    expect(esBusquedaDeNegocio('empanadas')).toBe(true)
    expect(esBusquedaDeNegocio('Vendedora ambulante')).toBe(true)
    expect(esBusquedaDeNegocio('pintor')).toBe(false)
  })
})

describe('RN-48: hasta 3 oficios', () => {
  it('pide al menos uno, máximo 3, sin repetir y con "Otro" escrito', () => {
    expect(errorOficiosElegidos([])).toMatch(/al menos/)
    expect(errorOficiosElegidos([{ oficioId: 'a' }, { oficioId: 'b' }, { oficioId: 'c' }, { oficioId: 'd' }])).toMatch(/hasta 3/)
    expect(errorOficiosElegidos([{ oficioId: 'pintor' }, { oficioId: 'pintor' }])).toMatch(/dos veces/)
    expect(errorOficiosElegidos([{ propuesto: '  ' }])).toMatch(/Escribe/)
    expect(errorOficiosElegidos([{ oficioId: 'pintor' }, { oficioId: 'albanil' }, { propuesto: 'Tejedora' }])).toBeNull()
  })
})

// ---------- trabajadores ----------

function trabajador(id: string, datos: Partial<TrabajadorParaOrden> = {}): TrabajadorParaOrden {
  return { id, municipioBaseId: 'barbosa', municipios: [], estrellas: 4.5, totalResenas: 10, trabajosConfirmados: 10, ...datos }
}

describe('RN-54: "Disponible hoy"', () => {
  it('dura hasta la medianoche', () => {
    const fin = medianocheDe(T0)
    expect(new Date(fin).getHours()).toBe(0)
    expect(fin - T0).toBe(14 * HORA)
    expect(disponibleHoy(fin, T0)).toBe(true)
    expect(disponibleHoy(fin, fin)).toBe(false)
    expect(disponibleHoy(undefined, T0)).toBe(false)
  })
})

describe('RN-50, RN-53 y RN-55: visibilidad, cercanía y nuevos', () => {
  const visible: EstadoVisibilidad = { perfilActivo: true, cuentaActiva: true, oculto: false, verificado: false, oficioAprobado: true }
  const aseo = CATALOGO.find((o) => o.id === 'aseo-casas')!
  const pintor = CATALOGO.find((o) => o.id === 'pintor')!

  it('RN-50: aseo exige el nivel verificado; pintor no', () => {
    expect(visibleEnOficio(visible, pintor)).toBe(true)
    expect(visibleEnOficio(visible, aseo)).toBe(false)
    expect(visibleEnOficio({ ...visible, verificado: true }, aseo)).toBe(true)
  })

  it('no se ve si está oculto, pendiente, suspendido o con un "Otro" sin aprobar', () => {
    expect(visibleEnOficio({ ...visible, oculto: true }, pintor)).toBe(false)
    expect(visibleEnOficio({ ...visible, perfilActivo: false }, pintor)).toBe(false)
    expect(visibleEnOficio({ ...visible, cuentaActiva: false }, pintor)).toBe(false)
    expect(visibleEnOficio({ ...visible, oficioAprobado: false }, pintor)).toBe(false)
    expect(visibleEnOficio(visible, { ...pintor, activo: false })).toBe(false)
  })

  it('RN-53: propio, cercano (marcó el municipio) o nada; ampliar suma los vecinos', () => {
    const deGuepsa = trabajador('g', { municipioBaseId: 'guepsa', municipios: ['barbosa'] })
    const deVelez = trabajador('v', { municipioBaseId: 'velez' })
    expect(relacionConMunicipio(trabajador('b'), 'barbosa')).toBe('propio')
    expect(relacionConMunicipio(deGuepsa, 'barbosa')).toBe('cercano')
    expect(relacionConMunicipio(deVelez, 'barbosa')).toBeNull()
    expect(relacionConMunicipio(deVelez, 'barbosa', true)).toBe('cercano')
    expect(relacionConMunicipio(trabajador('m', { municipioBaseId: 'moniquira' }), 'velez', true)).toBeNull()
  })

  it('RN-55: menos de 3 trabajos confirmados es nuevo', () => {
    expect(esNuevo(0)).toBe(true)
    expect(esNuevo(2)).toBe(true)
    expect(esNuevo(CONFIG.trabajos.trabajosParaDejarDeSerNuevo)).toBe(false)
  })

  it('una sola reseña de 5 no le gana a veinte de 4,8; la rapidez va de 0 a 1', () => {
    expect(estrellasAjustadas(5, 1)).toBeLessThan(estrellasAjustadas(4.8, 20))
    expect(puntajeRespuesta(undefined)).toBe(0.5)
    expect(puntajeRespuesta(5)).toBe(1)
    expect(puntajeRespuesta(1000)).toBe(0)
  })
})

describe('decisión 8: orden de los resultados', () => {
  it('los disponibles hoy van primero aunque tengan menos estrellas', () => {
    const lista = [trabajador('a', { estrellas: 5 }), trabajador('b', { estrellas: 3, disponibleHasta: medianocheDe(T0) })]
    expect(ordenarTrabajadores(lista, 'barbosa', T0).map((x) => x.id)).toEqual(['b', 'a'])
    // Al día siguiente ya no está disponible.
    expect(ordenarTrabajadores(lista, 'barbosa', T0 + DIA).map((x) => x.id)).toEqual(['a', 'b'])
  })

  it('los nuevos tienen reservados los puestos 3 y 6', () => {
    const expertos = ['e1', 'e2', 'e3', 'e4', 'e5', 'e6'].map((x, i) => trabajador(x, { estrellas: 5 - i * 0.05, totalResenas: 30 }))
    const nuevos = [trabajador('n1', { estrellas: 0, totalResenas: 0, trabajosConfirmados: 0 }), trabajador('n2', { estrellas: 0, totalResenas: 0, trabajosConfirmados: 1 })]
    const orden = ordenarTrabajadores([...nuevos, ...expertos], 'barbosa', T0).map((x) => x.id)
    expect(orden.indexOf('n1')).toBe(2)
    expect(orden.indexOf('n2')).toBe(5)
    expect(orden.filter((x) => x.startsWith('e'))).toEqual(['e1', 'e2', 'e3', 'e4', 'e5', 'e6'])
  })

  it('separa los del municipio y los "Cercanos", y deja fuera a los que no van', () => {
    const lista = [
      trabajador('b1'),
      trabajador('g1', { municipioBaseId: 'guepsa', municipios: ['barbosa'] }),
      trabajador('v1', { municipioBaseId: 'velez' }),
    ]
    const { propios, cercanos } = separarPorCercania(lista, 'barbosa', T0)
    expect(propios.map((x) => x.id)).toEqual(['b1'])
    expect(cercanos.map((x) => x.id)).toEqual(['g1'])
  })
})

// ---------- publicaciones ----------

function publicacion(datos: Partial<Publicacion> = {}): Publicacion {
  const cuando = datos.cuando ?? { tipo: 'semana' }
  return {
    id: 'pub-1',
    autor: { tipo: 'usuario', id: 'c-basico' },
    tipo: 'puntual',
    oficioId: 'albanil',
    descripcion: 'Busco maestro',
    municipioId: 'barbosa',
    sector: 'El Prado',
    cuando,
    fotos: [],
    estado: 'activa',
    creadaEn: T0,
    venceEn: venceEn(cuando, T0),
    renovaciones: 0,
    interesados: [],
    notificadosA: [],
    ...datos,
  }
}

describe('RN-59 y CU-83: vigencia y renovación', () => {
  it('dura 7 días; "para hoy", 24 horas', () => {
    expect(venceEn({ tipo: 'semana' }, T0) - T0).toBe(7 * DIA)
    expect(venceEn({ tipo: 'fecha', dia: '2026-12-15' }, T0) - T0).toBe(7 * DIA)
    expect(venceEn({ tipo: 'hoy' }, T0) - T0).toBe(24 * HORA)
  })

  it('decisión 15: la fecha va de hoy a 7 días', () => {
    expect(fechaPermitida('2026-12-12', T0)).toBe(true)
    expect(fechaPermitida('2026-12-19', T0)).toBe(true)
    expect(fechaPermitida('2026-12-20', T0)).toBe(false)
    expect(fechaPermitida('2026-12-11', T0)).toBe(false)
    expect(fechaPermitida('2026-02-30', T0)).toBe(false)
    expect(fechaPermitida('mañana', T0)).toBe(false)
  })

  it('CU-83 1a: pregunta por renovar un día antes (2 h antes si es "para hoy") y una sola vez', () => {
    const p = publicacion()
    expect(debeAvisarRenovar(p, T0 + 5 * DIA)).toBe(false)
    expect(debeAvisarRenovar(p, T0 + 6 * DIA)).toBe(true)
    expect(debeAvisarRenovar({ ...p, avisoRenovarEnviado: true }, T0 + 6 * DIA)).toBe(false)
    const hoy = publicacion({ cuando: { tipo: 'hoy' } })
    expect(debeAvisarRenovar(hoy, T0 + 21 * HORA)).toBe(false)
    expect(debeAvisarRenovar(hoy, T0 + 22 * HORA)).toBe(true)
  })

  it('vence al cumplirse el plazo; renovar suma otra vigencia completa', () => {
    const p = publicacion()
    expect(haVencido(p, p.venceEn - 1)).toBe(false)
    expect(haVencido(p, p.venceEn)).toBe(true)
    expect(haVencido({ ...p, estado: 'cerrada' }, p.venceEn)).toBe(false)
    expect(renovada(p) - p.venceEn).toBe(7 * DIA)
    expect(renovada(publicacion({ cuando: { tipo: 'hoy' }, venceEn: T0 + DIA })) - (T0 + DIA)).toBe(DIA)
  })
})

describe('CU-78 5a: texto que no se publica', () => {
  it('detecta cobros al trabajador y trabajos ilegales, sin tildes', () => {
    expect(revisarTexto('Se necesitan meseros, pague la INSCRIPCIÓN de $20.000')).toEqual({ tipo: 'cobro', palabra: 'inscripción' })
    expect(revisarTexto('Consigne $50.000 y empieza mañana')?.tipo).toBe('cobro')
    expect(revisarTexto('Se buscan raspachines para finca')?.tipo).toBe('ilegal')
  })

  it('no confunde textos normales', () => {
    expect(revisarTexto('Busco maestro para una habitación, pago a convenir')).toBeNull()
    expect(revisarTexto('Llevar gaseosas Coca-Cola al depósito de materiales')).toBeNull()
  })
})

describe('CU-80 y decisión 6: quién se puede postular', () => {
  const trabajadorAlbanil = { id: 'c-oficio', oficiosVisibles: ['albanil'] }

  it('solo con el oficio, una vez, nunca a la propia y mientras siga activa', () => {
    expect(razonNoPostular(publicacion(), trabajadorAlbanil, 0)).toBeNull()
    expect(razonNoPostular(publicacion(), { id: 'x', oficiosVisibles: ['pintor'] }, 0)).toBe('sin_oficio')
    expect(razonNoPostular(publicacion({ autor: { tipo: 'usuario', id: 'c-oficio' } }), trabajadorAlbanil, 0)).toBe('propia')
    expect(razonNoPostular(publicacion({ interesados: [{ trabajadorId: 'c-oficio', mensaje: 'hola', en: T0, chatId: 'ch' }] }), trabajadorAlbanil, 0)).toBe('ya_postulado')
    expect(razonNoPostular(publicacion({ estado: 'cerrada' }), trabajadorAlbanil, 0)).toBe('cerrada')
    expect(razonNoPostular(publicacion({ oculta: true }), trabajadorAlbanil, 0)).toBe('cerrada')
  })

  it('RN-59: un empleo se llena con sus cupos; un trabajo puntual no tiene cupos', () => {
    const empleo = publicacion({ tipo: 'empleo', empleo: { cupos: 3, horario: '7 a 4', pago: '$60.000 el día' } })
    expect(cuposLlenos(empleo, 2)).toBe(false)
    expect(cuposLlenos(empleo, 3)).toBe(true)
    expect(razonNoPostular(empleo, trabajadorAlbanil, 3)).toBe('llena')
    expect(cuposLlenos(publicacion(), 5)).toBe(false)
  })
})

describe('RN-57 y CU-79: recomendaciones', () => {
  function candidato(id: string, datos: Partial<CandidatoRecomendacion> = {}): CandidatoRecomendacion {
    return { ...trabajador(id), silenciado: false, recibidasHoy: 0, ...datos }
  }

  it('cuenta las del día y vuelve a cero al día siguiente', () => {
    const uno = sumarRecibida(undefined, T0)
    const dos = sumarRecibida(uno, T0 + HORA)
    expect(recibidasHoy(dos, T0)).toBe(2)
    expect(recibidasHoy(dos, T0 + DIA)).toBe(0)
    expect(sumarRecibida(dos, T0 + DIA).cantidad).toBe(1)
  })

  it('descarta a quien silenció o ya recibió 5 hoy', () => {
    const r = elegirDestinatarios([candidato('a'), candidato('b', { silenciado: true }), candidato('c', { recibidasHoy: 5 }), candidato('d', { recibidasHoy: 4 })], 'barbosa', T0)
    expect(r.map((x) => x.id).sort()).toEqual(['a', 'd'])
  })

  it('primero los disponibles hoy, después los nuevos y después el resto; máximo 15', () => {
    const lista = [
      candidato('experto', { estrellas: 5, totalResenas: 50 }),
      candidato('nuevo', { trabajosConfirmados: 0, estrellas: 0, totalResenas: 0 }),
      candidato('disponible', { estrellas: 3, disponibleHasta: medianocheDe(T0) }),
    ]
    expect(elegirDestinatarios(lista, 'barbosa', T0).map((x) => x.id)).toEqual(['disponible', 'nuevo', 'experto'])
    const muchos = Array.from({ length: 20 }, (_, i) => candidato(`t${i}`))
    expect(elegirDestinatarios(muchos, 'barbosa', T0)).toHaveLength(CONFIG.trabajos.maximoNotificadosPorPublicacion)
  })
})

// ---------- acuerdos y chat ----------

function acuerdo(datos: Partial<AcuerdoTrabajo> = {}): AcuerdoTrabajo {
  return {
    id: 'a-1',
    contratante: { tipo: 'usuario', id: 'c-basico' },
    trabajadorId: 'c-oficio',
    chatId: 'ch-1',
    estado: 'confirmado',
    propuestoEn: T0,
    confirmadoEn: T0,
    calificaciones: {},
    ...datos,
  }
}

describe('RN-60, RN-61 y CU-84: calificar', () => {
  it('decisión 20: solo un trabajo terminado y dentro de los 15 días', () => {
    expect(puedeCalificar(acuerdo(), T0)).toBe(false)
    const terminado = acuerdo({ estado: 'terminado', terminadoEn: T0 })
    expect(puedeCalificar(terminado, T0 + 14 * DIA)).toBe(true)
    expect(puedeCalificar(terminado, T0 + 15 * DIA)).toBe(false)
  })

  it('decisión 22: pregunta "¿Ya terminó?" a los 30 días y lo termina solo 7 días después', () => {
    expect(debePreguntarTermino(acuerdo(), T0 + 29 * DIA)).toBe(false)
    expect(debePreguntarTermino(acuerdo(), T0 + 30 * DIA)).toBe(true)
    const preguntado = acuerdo({ preguntaTerminoEn: T0 + 30 * DIA })
    expect(debePreguntarTermino(preguntado, T0 + 31 * DIA)).toBe(false)
    expect(debeTerminarSolo(preguntado, T0 + 36 * DIA)).toBe(false)
    expect(debeTerminarSolo(preguntado, T0 + 37 * DIA)).toBe(true)
  })

  it('promedio de estrellas y calificación del contratante en porcentajes', () => {
    expect(promedioEstrellas([])).toBe(0)
    expect(promedioEstrellas([5, 4, 4])).toBe(4.3)
    expect(resumenContratante([
      { pagoLoAcordado: true, respetoElTrato: true, en: T0 },
      { pagoLoAcordado: false, respetoElTrato: true, en: T0 },
    ])).toEqual({ total: 2, pagoPct: 50, tratoPct: 100 })
  })
})

describe('RN-52 y decisión 23: cuándo sigue abierto el chat de Trabajos', () => {
  const base = { cerradoPorReporte: false, tienePublicacion: true, publicacionActiva: true, acuerdos: [], ultimoMensajeEn: T0 }

  it('abierto mientras la publicación esté activa o haya un trabajo sin calificar', () => {
    expect(chatAbierto(base, T0)).toBe(true)
    expect(chatAbierto({ ...base, publicacionActiva: false }, T0)).toBe(false)
    const terminado = acuerdo({ estado: 'terminado', terminadoEn: T0 })
    expect(chatAbierto({ ...base, publicacionActiva: false, acuerdos: [terminado] }, T0 + DIA)).toBe(true)
    // Ya se calificaron los dos, o pasó el plazo: queda en el historial.
    const calificado = { ...terminado, calificaciones: { alTrabajador: { estrellas: 5, etiquetas: [], en: T0 }, alContratante: { pagoLoAcordado: true, respetoElTrato: true, en: T0 } } }
    expect(chatAbierto({ ...base, publicacionActiva: false, acuerdos: [calificado] }, T0 + DIA)).toBe(false)
    expect(chatAbierto({ ...base, publicacionActiva: false, acuerdos: [terminado] }, T0 + 16 * DIA)).toBe(false)
  })

  it('un chat de perfil se cierra tras 15 días sin mensajes; un reporte lo cierra siempre', () => {
    const perfil = { ...base, tienePublicacion: false, publicacionActiva: false }
    expect(chatAbierto(perfil, T0 + 14 * DIA)).toBe(true)
    expect(chatAbierto(perfil, T0 + 15 * DIA)).toBe(false)
    expect(chatAbierto({ ...base, cerradoPorReporte: true, acuerdos: [acuerdo()] }, T0)).toBe(false)
  })
})

describe('RN-63: ocultar con 3 reportes de usuarios distintos', () => {
  it('el mismo usuario cuenta una vez y los descartados no cuentan', () => {
    const r = (autorId: string, estado: 'pendiente' | 'descartado' = 'pendiente') => ({ autorId, estado })
    expect(reportantesDistintos([r('a'), r('a'), r('b')])).toBe(2)
    expect(debeOcultar([r('a'), r('a'), r('b')])).toBe(false)
    expect(debeOcultar([r('a'), r('b'), r('c')])).toBe(true)
    expect(debeOcultar([r('a', 'descartado'), r('b'), r('c')])).toBe(false)
  })
})
