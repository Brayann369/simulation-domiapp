// V9, Trabajos (entrega 5): dos teléfonos en el mismo contexto. El cliente básico publica que busca
// un albañil, el cliente con oficio dice "Me interesa", el cliente toca "Contraté a", el trabajador
// acepta y marca terminado, y los dos se califican (CU-78, CU-80, CU-82, CU-84).
import { expect, test } from '@playwright/test'
import { entrarComo, prepararContexto, reiniciarDatos } from './utiles'

test.setTimeout(180_000)

test('publicar, postularse, contratar, aceptar, terminar y calificar', async ({ context, page }) => {
  const errores = await prepararContexto(context)
  const cliente = page
  const trabajador = await context.newPage()

  await reiniciarDatos(cliente)

  // A: publica.
  await entrarComo(cliente, 'Cliente básico')
  await cliente.goto('/c/trabajos/publicar')
  await cliente.getByRole('button', { name: 'Continuar' }).click()
  await cliente.getByLabel('Descripción').fill('Busco maestro para construir una habitación en el patio')
  await expect(cliente.getByText('Lo sugerimos por lo que escribiste.')).toBeVisible()
  await cliente.getByRole('button', { name: 'Continuar' }).click()
  await cliente.getByRole('button', { name: 'El Prado' }).click()
  await cliente.getByRole('button', { name: 'Esta semana' }).click()
  await cliente.getByRole('button', { name: 'Continuar' }).click()
  await cliente.getByRole('button', { name: 'Continuar' }).click()
  await cliente.getByRole('button', { name: 'Publicar', exact: true }).click()
  await expect(cliente).toHaveURL(/\/trabajos\/publicacion\//)
  const publicacion = cliente.url()

  // B: dice "Me interesa" y queda en el chat.
  await entrarComo(trabajador, 'Cliente con oficio (albañil)')
  await trabajador.goto(publicacion)
  await trabajador.getByRole('button', { name: 'Me interesa' }).click()
  await trabajador.getByLabel('Tu mensaje').fill('Tengo 12 años en obra, puedo ir mañana a mirar.')
  await trabajador.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(trabajador).toHaveURL(/\/trabajos\/chat\//)
  const chat = trabajador.url()

  // A: "Contraté a".
  await cliente.goto(chat)
  await cliente.getByRole('button', { name: /Contraté a Ramiro/ }).click()
  await cliente.getByRole('dialog').getByRole('button', { name: 'Sí, lo contraté' }).click()
  await expect(cliente.getByText('Esperando que Ramiro Galvis confirme')).toBeVisible()

  // B: le llega sin recargar y acepta.
  await expect(trabajador.getByText('¿Laura Gómez te contrató?')).toBeVisible()
  await trabajador.getByRole('button', { name: 'Sí, acordamos' }).click()

  // A: ve que aceptó, con la opción de acarreo o ferretería; la publicación queda cerrada.
  await expect(cliente.getByRole('dialog').getByText('Pedir un acarreo')).toBeVisible()
  await cliente.getByRole('dialog').getByRole('button', { name: 'Ahora no' }).click()
  await cliente.goto(publicacion)
  await expect(cliente.getByText('Se cerró porque ya contrataron a alguien.')).toBeVisible()

  // B: marca terminado y califica a quien lo contrató.
  await trabajador.getByRole('button', { name: 'Trabajo terminado' }).click()
  await trabajador.getByRole('dialog').getByRole('button', { name: 'Sí, ya terminó' }).click()
  const hojaB = trabajador.getByRole('dialog')
  await expect(hojaB.getByText('¿Te pagó lo acordado?')).toBeVisible()
  await hojaB.getByRole('group').nth(0).getByRole('button', { name: 'Sí' }).click()
  await hojaB.getByRole('group').nth(1).getByRole('button', { name: 'Sí' }).click()
  await hojaB.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(trabajador.getByText('Ya calificaste')).toBeVisible()

  // A: califica al trabajador; la reseña sale en su perfil.
  await cliente.goto(chat)
  await cliente.getByRole('button', { name: /Calificar a Ramiro/ }).click()
  const hojaA = cliente.getByRole('dialog')
  await hojaA.getByRole('radio', { name: '5 estrellas' }).click()
  await hojaA.getByRole('button', { name: 'Puntual' }).click()
  await hojaA.getByLabel('Reseña (opcional)').fill('Muy cumplido, dejó la habitación perfecta.')
  await hojaA.getByRole('button', { name: 'Enviar calificación' }).click()
  await expect(cliente.getByText('Ya calificaste')).toBeVisible()
  await cliente.goto('/c/trabajos/trabajador/c-oficio')
  await expect(cliente.getByText('Muy cumplido, dejó la habitación perfecta.')).toBeVisible()

  expect(errores).toEqual([])
})
