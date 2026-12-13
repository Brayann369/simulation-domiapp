// Video y audio del usuario. Pesan demasiado para localStorage (donde vive la base simulada), así que
// se guardan en IndexedDB, que comparten las pestañas, y en los datos queda solo su identificador.
// Con backend, guardar() sube el archivo y urlDe() devuelve la URL firmada.

const BASE = 'domiapp-archivos'
const TIENDA = 'archivos'

/** Respaldo en memoria donde no hay IndexedDB (pruebas, modo privado de algunos navegadores). */
const memoria = new Map<string, Blob>()

function abrir(): Promise<IDBDatabase> | null {
  if (typeof indexedDB === 'undefined') return null
  return new Promise((ok, mal) => {
    const p = indexedDB.open(BASE, 1)
    p.onupgradeneeded = () => p.result.createObjectStore(TIENDA)
    p.onsuccess = () => ok(p.result)
    p.onerror = () => mal(p.error)
  })
}

async function operar<T>(modo: IDBTransactionMode, fn: (t: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const abierta = abrir()
  if (!abierta) return undefined
  const db = await abierta
  try {
    return await new Promise<T>((ok, mal) => {
      const tx = db.transaction(TIENDA, modo)
      const r = fn(tx.objectStore(TIENDA))
      tx.oncomplete = () => ok(r.result)
      tx.onerror = () => mal(tx.error)
      tx.onabort = () => mal(tx.error)
    })
  } finally {
    db.close()
  }
}

/** Guarda el archivo y devuelve su identificador. */
export async function guardarArchivo(archivo: Blob): Promise<string> {
  const id = `arch-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  if (typeof indexedDB === 'undefined') memoria.set(id, archivo)
  else await operar('readwrite', (t) => t.put(archivo, id))
  return id
}

export async function leerArchivo(id: string): Promise<Blob | null> {
  if (typeof indexedDB === 'undefined') return memoria.get(id) ?? null
  return ((await operar('readonly', (t) => t.get(id))) as Blob | undefined) ?? null
}

export async function borrarArchivo(id: string): Promise<void> {
  memoria.delete(id)
  await operar('readwrite', (t) => t.delete(id))
}

/** Al reiniciar los datos simulados. */
export async function vaciarArchivos(): Promise<void> {
  memoria.clear()
  await operar('readwrite', (t) => t.clear())
}

/** V10: una referencia que ya es una URL (fotos del seed en `public/`, data: o blob:) no está en IndexedDB. */
export function esUrlDirecta(ref: string): boolean {
  return /^(\/|data:|blob:|https?:)/.test(ref)
}

/**
 * V10: URL para pintar una referencia: la misma si ya es una URL, o una URL temporal del archivo
 * guardado (null si ya no está). Quien la pide llama a `liberar()` cuando deja de usarla.
 */
export async function urlDe(ref: string): Promise<{ url: string; liberar: () => void } | null> {
  if (esUrlDirecta(ref)) return { url: ref, liberar: () => {} }
  const blob = await leerArchivo(ref).catch(() => null)
  if (!blob) return null
  const url = URL.createObjectURL(blob)
  return { url, liberar: () => URL.revokeObjectURL(url) }
}
