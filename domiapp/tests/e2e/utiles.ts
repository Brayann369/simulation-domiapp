// Ayudas compartidas de las pruebas de punta a punta.
import { expect, type BrowserContext, type Page } from '@playwright/test'

// PNG transparente de 1×1 para no depender de la red al pintar las teselas del mapa.
const TESELA = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')

/** Sirve teselas vacías y anota los errores de consola de cada página del contexto. */
export async function prepararContexto(context: BrowserContext): Promise<string[]> {
  await context.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: TESELA }))
  const errores: string[] = []
  const vigilar = (p: Page) => {
    p.on('console', (m) => {
      if (m.type() === 'error') errores.push(`[${p.url()}] ${m.text()}`)
    })
    p.on('pageerror', (e) => errores.push(`[${p.url()}] ${e.message}`))
  }
  context.pages().forEach(vigilar)
  context.on('page', vigilar)
  return errores
}

/** Abre el simulador de esta pestaña. */
export async function abrirSimulador(page: Page): Promise<void> {
  await page.goto('/sim')
  await expect(page.getByRole('heading', { name: 'Reloj simulado' })).toBeVisible()
}

/** Reinicia la base simulada (queda en la bienvenida, sin sesión). */
export async function reiniciarDatos(page: Page): Promise<void> {
  await abrirSimulador(page)
  await page.getByRole('button', { name: 'Reiniciar todos los datos' }).click()
  await expect(page).not.toHaveURL(/\/sim/)
}

/** Entra con una cuenta de prueba desde la sección "Entrar como…" del simulador. */
export async function entrarComo(page: Page, etiqueta: string): Promise<void> {
  await abrirSimulador(page)
  await page.locator('button', { has: page.getByText(etiqueta, { exact: true }) }).click()
  await expect(page).not.toHaveURL(/\/sim/)
}

/** Toca un escenario del simulador (sección Servicios). */
export async function escenario(page: Page, nombre: string): Promise<void> {
  await abrirSimulador(page)
  await page.getByRole('button', { name: nombre, exact: true }).click()
  await expect(page.getByText(`Escenario: ${nombre}`)).toBeVisible()
}

/** Ancho del documento menos el de la ventana: > 0 significa scroll horizontal. */
export async function desbordeHorizontal(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
}
