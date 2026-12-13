// V10, La Plaza (fase 5): escenario "Venta con domicilio" con cuatro pestañas. Laura le escribe a Andrés
// por la bicicleta, pide que se la traigan; Andrés confirma dónde se recoge; Laura pide el domicilio con
// "Recoger un paquete" y el origen precargado; el domiciliario recibe la oferta sin la dirección y, al
// aceptar, la ve completa. Laura nunca ve la dirección de Andrés (CU-101, CU-102; RN-83, RN-88).
import { expect, test } from '@playwright/test'
import { abrirSimulador, entrarComo, escenario, prepararContexto, reiniciarDatos } from './utiles'

test.setTimeout(240_000)

test('venta con domicilio: chat con el vendedor, recogida confirmada y mandado sin revelar la dirección', async ({ context, page }) => {
  const errores = await prepararContexto(context)
  const laura = page
  const andres = await context.newPage()
  const domi = await context.newPage()
  const sim = await context.newPage()

  // Datos limpios y bots que no aceptan, para que la oferta llegue al domiciliario real.
  await reiniciarDatos(sim)
  await escenario(sim, 'Nadie acepta')
  await entrarComo(domi, 'Domiciliario responsable')
  await entrarComo(andres, 'Cliente verificado')
  await andres.goto('/c/plaza?seccion=mercado')

  // Laura le escribe al vendedor desde la publicación.
  await entrarComo(laura, 'Cliente básico')
  await laura.goto('/plaza/publicacion/pl-m-bici')
  await laura.getByRole('button', { name: 'Escribir al vendedor' }).click()
  await expect(laura).toHaveURL(/\/trabajos\/chat\//)
  await expect(laura.getByText('Conversación sobre:')).toContainText('Bicicleta todoterreno rin 26')
  await expect(laura.getByText(/DomiApp no participa en el pago/)).toBeVisible()
  await laura.getByLabel('Mensaje').fill('Buenas, ¿todavía la tiene? Me interesa.')
  await laura.getByRole('button', { name: 'Enviar', exact: true }).click()
  await laura.getByRole('button', { name: 'Pedir que me lo traigan' }).click()
  await expect(laura.getByText('Le pediste a Andrés Pardo que te lo envíe.', { exact: false })).toBeVisible()

  // Andrés ve el mensaje sin leer en La Plaza y confirma la recogida con su dirección guardada.
  await andres.getByRole('link', { name: 'Mensajes del Mercado, 1 sin leer' }).click()
  await andres.getByRole('link', { name: /Laura Gómez/ }).click()
  await expect(andres.getByText('Buenas, ¿todavía la tiene? Me interesa.')).toBeVisible()
  await andres.getByRole('button', { name: 'Confirmar la recogida' }).click()
  const hoja = andres.getByRole('dialog', { name: '¿Dónde se recoge?' })
  await hoja.getByRole('button', { name: 'Casa', exact: true }).first().click()
  await hoja.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(andres.getByText('Se recoge en:')).toContainText('Calle 9 # 7-34')

  // Laura pide el domicilio: el origen ya viene y no se puede cambiar ni ver.
  await laura.getByRole('button', { name: 'Pedir el domicilio' }).click()
  await expect(laura).toHaveURL(/\/c\/pedir\/paquete\?plaza=/)
  await expect(laura.getByText('Donde Andrés Pardo, el vendedor')).toBeVisible()
  await expect(laura.getByText('Su dirección solo la verá el domiciliario que acepte.')).toBeVisible()
  await laura.getByRole('searchbox').fill('hospital')
  await laura.getByRole('button', { name: /Hospital/ }).first().click()
  await laura.getByRole('button', { name: 'Continuar' }).click()
  await expect(laura.getByLabel('Qué se lleva')).toHaveValue('Bicicleta todoterreno rin 26')
  await laura.getByRole('button', { name: 'Continuar' }).click()
  await laura.getByRole('button', { name: 'Confirmar pedido' }).click()
  await expect(laura.getByText(/Buscando domiciliario/).first()).toBeVisible()
  await expect(laura.getByText('Donde el vendedor (La Plaza)').first()).toBeVisible()
  await expect(laura.getByText('Calle 9 # 7-34')).toHaveCount(0)

  // Andrés recibe el código de recogida por la conversación.
  await expect(andres.getByText(/pidió el domicilio\. Cuando llegue el domiciliario/)).toBeVisible()

  // El domiciliario: la oferta no trae la dirección; al aceptar, la ve completa.
  await abrirSimulador(sim)
  await expect(domi.getByText('Donde el vendedor (La Plaza)').first()).toBeVisible({ timeout: 90_000 })
  await expect(domi.getByText('Calle 9 # 7-34')).toHaveCount(0)
  await domi.getByRole('button', { name: 'Aceptar', exact: true }).click()
  await expect(domi.getByText('Calle 9 # 7-34').first()).toBeVisible()

  // Laura sigue sin verla con el domiciliario en camino.
  await expect(laura.getByText(/Va a recoger/).first()).toBeVisible()
  await expect(laura.getByText('Calle 9 # 7-34')).toHaveCount(0)

  expect(errores, errores.join('\n')).toEqual([])
})
