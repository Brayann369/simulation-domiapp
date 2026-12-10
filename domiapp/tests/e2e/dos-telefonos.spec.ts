// (b) Dos teléfonos en el mismo contexto (comparten localStorage y BroadcastChannel; cada pestaña
// tiene su propia sesión en sessionStorage): el cliente pide un paquete y el domiciliario real
// (Carlos) lo acepta, llega, valida los dos códigos y lo finaliza. Sigue docs/demos/v4-v5.md.
import { expect, test, type Page } from '@playwright/test'
import { abrirSimulador, entrarComo, escenario, prepararContexto, reiniciarDatos } from './utiles'

test.setTimeout(240_000)

/** Escribe el código en el teclado numérico de la hoja abierta. */
async function teclearCodigo(page: Page, codigo: string) {
  const hoja = page.getByRole('dialog')
  for (const d of codigo) await hoja.getByRole('button', { name: d, exact: true }).click()
}

/** Avanza el reloj simulado desde la pestaña del simulador. */
async function avanzar5min(sim: Page) {
  await sim.getByRole('button', { name: '+5 min' }).click()
}

test('el cliente pide un paquete y el domiciliario real lo acepta y lo finaliza', async ({ context, page }) => {
  const errores = await prepararContexto(context)
  const prestador = page
  const cliente = await context.newPage()
  const sim = await context.newPage()

  // Pestaña del simulador: datos limpios y bots que no aceptan.
  await reiniciarDatos(sim)
  await escenario(sim, 'Nadie acepta')

  // Teléfono B: Carlos, domiciliario responsable, ya en turno.
  await entrarComo(prestador, 'Domiciliario responsable')
  await expect(prestador).toHaveURL(/\/p\//)

  // Teléfono A: cliente verificado pide "Recoger un paquete".
  await entrarComo(cliente, 'Cliente verificado')
  await expect(cliente).toHaveURL(/\/c\/inicio/)
  await cliente.getByRole('button', { name: /Recoger un paquete/ }).click()
  await cliente.getByRole('button', { name: 'Casa', exact: true }).first().click()
  await cliente.getByRole('searchbox').fill('hospital')
  await cliente.getByRole('button', { name: /Hospital/ }).first().click()
  await cliente.getByRole('button', { name: 'Continuar' }).click()
  await cliente.getByLabel('Qué se lleva').fill('Sobre con documentos')
  await cliente.getByRole('button', { name: 'Continuar' }).click()
  await cliente.getByRole('button', { name: 'Confirmar pedido' }).click()
  await expect(cliente.getByText(/Buscando domiciliario/).first()).toBeVisible()

  const codigos = cliente.locator('section[aria-labelledby="titulo-codigos"] p.font-mono')
  await expect(codigos).toHaveCount(2)
  const [recogida, entrega] = (await codigos.allInnerTexts()).map((t) => t.trim())
  expect(recogida).toMatch(/^\d+$/)
  expect(entrega).toMatch(/^\d+$/)

  // B: la oferta pasa por los bots (la rechazan) hasta llegar a Carlos.
  await abrirSimulador(sim)
  await prestador.getByRole('button', { name: 'Aceptar', exact: true }).click({ timeout: 90_000 })

  // A: ve a su domiciliario en camino.
  await expect(cliente.getByText(/Va a recoger/).first()).toBeVisible()

  // B: llega al origen y valida primero un código errado y luego el de recogida.
  await avanzar5min(sim)
  await prestador.getByRole('button', { name: 'Llegué' }).click()
  await expect(cliente.getByText(/llegó/i).first()).toBeVisible()
  await prestador.getByRole('button', { name: 'Validar código de recogida' }).click()
  const errado = recogida === '0000' ? '1111' : '0000'
  await teclearCodigo(prestador, errado.slice(0, recogida!.length))
  await expect(prestador.getByRole('alert').filter({ hasText: /incorrecto/i })).toBeVisible()
  await teclearCodigo(prestador, recogida!)
  await expect(prestador.getByRole('dialog')).toBeHidden()

  // B: llega al destino, valida el código de entrega, cobra y finaliza.
  await avanzar5min(sim)
  await prestador.getByRole('button', { name: 'Llegué' }).click()
  await prestador.getByRole('button', { name: 'Validar código de entrega' }).click()
  await teclearCodigo(prestador, entrega!)
  await expect(prestador.getByRole('dialog')).toBeHidden()
  await prestador.getByRole('button', { name: 'Cobrar y finalizar' }).click()
  await prestador.getByRole('dialog').getByRole('button', { name: 'Finalizar servicio' }).click()

  // A: paquete entregado, sin datos del domiciliario (RN-23).
  await expect(cliente.getByText(/Paquete entregado/).first()).toBeVisible()
  await expect(cliente.getByText('Carlos')).toHaveCount(0)

  expect(errores, errores.join('\n')).toEqual([])
})
