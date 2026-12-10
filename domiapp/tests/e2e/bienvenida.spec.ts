// (a) Bienvenida → entrar como cliente desde el simulador → inicio con el mapa.
import { expect, test } from '@playwright/test'
import { entrarComo, prepararContexto, reiniciarDatos } from './utiles'

test('bienvenida, entrar como cliente y ver el inicio con el mapa', async ({ page, context }) => {
  const errores = await prepararContexto(context)
  await reiniciarDatos(page)

  // Sin sesión: splash y luego la bienvenida con su carrusel.
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Te llevamos' })).toBeVisible()
  await page.getByRole('button', { name: 'Siguiente' }).click()
  await expect(page.getByRole('button', { name: 'Ir a Pedidos y mandados' })).toHaveAttribute('aria-current', 'step')
  await page.getByRole('link', { name: 'Saltar' }).click()
  await expect(page.getByRole('heading', { name: '¿Qué quieres hacer?' })).toBeVisible()

  await entrarComo(page, 'Cliente verificado')
  await expect(page).toHaveURL(/\/c\/inicio/)
  await expect(page.getByRole('application', { name: 'Mapa' })).toBeVisible()
  await expect(page.locator('.leaflet-marker-icon').first()).toBeVisible()
  await expect(page.getByRole('heading', { name: '¿Qué necesitas hoy?' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible()

  // Aviso "Sin conexión" al perder la red y "Conexión restablecida" al volver.
  await context.setOffline(true)
  await expect(page.getByTestId('sin-conexion')).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText('Conexión restablecida')).toBeVisible()
  await expect(page.getByTestId('sin-conexion')).toBeHidden()

  expect(errores, errores.join('\n')).toEqual([])
})
