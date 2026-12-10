// V7 (CU-36): carrito del cliente, uno por negocio. Vive en sessionStorage porque cada pestaña es
// un "teléfono" distinto; la clave incluye el usuario para que otra cuenta en la misma pestaña no
// herede el carrito.
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { Producto } from '@/domain/types'
import { subtotalPedido } from '@/domain/rules/pedidos'
import { useSesion } from './sesion'

export interface ItemCarrito {
  productoId: string
  nombre: string
  precio: number
  emoji: string
  cantidad: number
  nota?: string
}

export interface CarritoNegocio {
  items: ItemCarrito[]
  notas: string
  /** CU-69: pedir en esta ruta compartida (precio fijo). */
  rutaId?: string
}

const CLAVE = 'domiapp:carrito'

function leer(): Record<string, CarritoNegocio> {
  try {
    const raw = typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(CLAVE)
    return raw ? (JSON.parse(raw) as Record<string, CarritoNegocio>) : {}
  } catch {
    return {}
  }
}

export const useCarrito = defineStore('carrito', () => {
  const sesion = useSesion()
  const carritos = ref<Record<string, CarritoNegocio>>(leer())

  watch(
    carritos,
    (v) => {
      try {
        sessionStorage.setItem(CLAVE, JSON.stringify(v))
      } catch {
        // sin almacenamiento: el carrito vive solo en memoria
      }
    },
    { deep: true },
  )

  const clave = (negocioId: string) => `${sesion.usuario?.id ?? 'anonimo'}:${negocioId}`

  /** Carrito del negocio (o uno vacío que no se guarda hasta que se agregue algo). */
  function de(negocioId: string): CarritoNegocio {
    return carritos.value[clave(negocioId)] ?? { items: [], notas: '' }
  }

  function asegurar(negocioId: string): CarritoNegocio {
    const k = clave(negocioId)
    if (!carritos.value[k]) carritos.value[k] = { items: [], notas: '' }
    return carritos.value[k]
  }

  const cantidadDe = (negocioId: string, productoId: string) => de(negocioId).items.find((i) => i.productoId === productoId)?.cantidad ?? 0
  const cantidad = (negocioId: string) => de(negocioId).items.reduce((t, i) => t + i.cantidad, 0)
  const subtotal = (negocioId: string) => subtotalPedido(de(negocioId).items)

  function agregar(p: Producto) {
    const c = asegurar(p.negocioId)
    const item = c.items.find((i) => i.productoId === p.id)
    if (item) item.cantidad++
    else c.items.push({ productoId: p.id, nombre: p.nombre, precio: p.precio, emoji: p.emoji, cantidad: 1 })
  }

  /** Una unidad más de un ítem que ya está en el carrito. */
  function sumar(negocioId: string, productoId: string) {
    const item = carritos.value[clave(negocioId)]?.items.find((i) => i.productoId === productoId)
    if (item) item.cantidad++
  }

  function quitar(negocioId: string, productoId: string) {
    const c = carritos.value[clave(negocioId)]
    if (!c) return
    const item = c.items.find((i) => i.productoId === productoId)
    if (!item) return
    item.cantidad--
    if (item.cantidad <= 0) c.items = c.items.filter((i) => i.productoId !== productoId)
  }

  function fijarNota(negocioId: string, productoId: string, nota: string) {
    const item = carritos.value[clave(negocioId)]?.items.find((i) => i.productoId === productoId)
    if (item) item.nota = nota || undefined
  }

  function fijarNotas(negocioId: string, notas: string) {
    asegurar(negocioId).notas = notas
  }

  function elegirRuta(negocioId: string, rutaId: string | undefined) {
    asegurar(negocioId).rutaId = rutaId
  }

  function vaciar(negocioId: string) {
    const { [clave(negocioId)]: _quitado, ...resto } = carritos.value
    void _quitado
    carritos.value = resto
  }

  return { carritos, de, cantidadDe, cantidad, subtotal, agregar, sumar, quitar, fijarNota, fijarNotas, elegirRuta, vaciar }
})
