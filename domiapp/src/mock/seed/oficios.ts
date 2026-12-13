// V9, Trabajos: lista inicial de oficios con sus sinónimos (P12, "Lista inicial de oficios").
// exigeVerificado = RN-50 (aseo de casas, cuidado de niños y de adultos mayores).
import type { Oficio } from '@/domain/types'

type Fila = [id: string, nombre: string, sinonimos: string[], exigeVerificado?: boolean]

const CATEGORIAS: [categoria: string, filas: Fila[]][] = [
  [
    'Construcción y hogar',
    [
      ['albanil', 'Albañil / maestro de obra', ['maestro', 'obra', 'construcción', 'pañete', 'pañetar', 'enchape', 'enchapar', 'ladrillo', 'mampostería']],
      ['ayudante-construccion', 'Ayudante de construcción', ['obrero', 'ayudante', 'peón']],
      ['pintor', 'Pintor', ['pintura', 'pintar', 'pintar casas', 'estuco']],
      ['plomero', 'Plomero', ['fontanero', 'plomería', 'tubería']],
      ['electricista', 'Electricista', ['instalaciones eléctricas', 'luz', 'cableado']],
      ['carpintero', 'Carpintero', ['ebanista', 'muebles', 'madera', 'puertas']],
      ['soldador', 'Soldador / ornamentador', ['ornamentación', 'rejas', 'soldadura']],
      ['cerrajero', 'Cerrajero', ['cerraduras', 'chapas', 'llaves']],
      ['techos', 'Techos y goteras', ['tejas', 'techador', 'goteras']],
    ],
  ],
  [
    'Campo',
    [
      ['jornalero', 'Jornalero', ['jornal', 'trabajador de finca', 'labores de campo']],
      ['recolector', 'Recolector de cosecha', ['cosecha', 'recolector', 'guayaba', 'café']],
      ['guadanador', 'Guadañador / jardinero', ['guadaña', 'guadañar', 'jardín', 'poda', 'rozar']],
      ['fumigador', 'Fumigador', ['fumigar', 'fumigación']],
      ['ordeno', 'Ordeñador', ['ordeño', 'ordeñar']],
      ['cana-trapiche', 'Corte de caña y trapiche', ['caña', 'molienda', 'trapiche', 'panela']],
    ],
  ],
  ['Carga', [['cargue-descargue', 'Cargue y descargue', ['cotero', 'cargar camiones', 'descargar', 'bultos']]]],
  [
    'Aseo y cuidado',
    [
      ['aseo-casas', 'Aseo de casas', ['empleada por días', 'aseo', 'limpieza', 'señora del aseo'], true],
      ['cuidado-ninos', 'Cuidado de niños', ['niñera', 'cuidar niños'], true],
      ['cuidado-adultos', 'Cuidado de adultos mayores', ['cuidadora', 'acompañante'], true],
      ['lavado-planchado', 'Lavado y planchado', ['lavar ropa', 'planchar']],
    ],
  ],
  [
    'Belleza',
    [
      ['estilista', 'Estilista', ['peluquera', 'peluquería', 'tintes', 'cepillado']],
      ['barbero', 'Barbero', ['barbería', 'motilar', 'corte de pelo']],
      ['manicurista', 'Manicurista', ['uñas', 'manicure', 'pedicure']],
      ['maquilladora', 'Maquilladora', ['maquillaje']],
    ],
  ],
  [
    'Técnicos',
    [
      ['mecanico-motos', 'Mecánico de motos', ['moto', 'mecánica de motos']],
      ['mecanico-carros', 'Mecánico de carros', ['mecánica automotriz', 'carro']],
      ['tecnico-celulares', 'Técnico de celulares', ['celular', 'pantalla', 'reparar celular']],
      ['tecnico-electrodomesticos', 'Técnico de electrodomésticos', ['nevera', 'lavadora', 'estufa']],
      ['tecnico-computadores', 'Técnico de computadores', ['computador', 'portátil', 'formatear']],
    ],
  ],
  [
    'Eventos y cocina',
    [
      ['cocinera-eventos', 'Cocinera para eventos', ['cocinera', 'banquetes', 'almuerzos']],
      ['mesero-eventos', 'Mesero para eventos', ['mesera', 'mesero']],
      ['decoracion-eventos', 'Decoración de eventos', ['decoradora', 'globos', 'fiestas']],
      ['musico', 'Músico / serenatas', ['serenata', 'mariachi', 'trío']],
      ['fotografo', 'Fotógrafo', ['fotos', 'video', 'fotografía']],
    ],
  ],
  [
    'Costura',
    [
      ['modista', 'Modista', ['costurera', 'arreglos de ropa', 'confección']],
      ['zapatero', 'Zapatero', ['arreglo de zapatos']],
    ],
  ],
  ['Clases', [['clases-particulares', 'Clases particulares', ['profesor', 'refuerzo escolar', 'tareas']]]],
]

/** Los 37 oficios de P12. Una copia nueva cada vez: el administrador los edita (CU-87). */
export function oficiosIniciales(): Oficio[] {
  return CATEGORIAS.flatMap(([categoria, filas]) =>
    filas.map(([id, nombre, sinonimos, exigeVerificado]) => ({
      id,
      nombre,
      categoria,
      sinonimos: [...sinonimos],
      exigeVerificado: exigeVerificado ?? false,
      activo: true,
    })),
  )
}
