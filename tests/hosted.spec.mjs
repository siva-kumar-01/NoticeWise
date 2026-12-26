import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { fixture, temporary } from './fixture.mjs'
import { existsSync } from 'node:fs'

async function withWorker(page, run, seed = false) {
  test.skip(!existsSync('.tmp/site-build/server/index.js'), 'Run npm run build:site first')
  const { default: worker } = await import('../.tmp/site-build/server/index.js')
  const { env, headers, student, close } = fixture(seed)
  delete headers['x-noticewise-membership']
  delete student['x-noticewise-membership']
  delete student['x-noticewise-session']
  student['oai-authenticated-user-email'] = 'student@iitm.ac.in'
  student['oai-authenticated-user-id'] = 'local-student'
  let identity = {}
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = chunks.length ? Buffer.concat(chunks) : undefined
    const request = new Request('http://127.0.0.1:' + server.address().port + req.url, {
      method: req.method,
      headers: { ...req.headers, ...identity },
      body,
    })
    const response = await worker.fetch(request, env)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    await page.goto('http://127.0.0.1:' + server.address().port + '/')
    await run({
      headers,
      student,
      setIdentity: (value) => {
        identity = value
      },
    })
  } finally {
    server.closeAllConnections()
    server.close()
    close()
  }
}

test('faculty and student sessions stay separate on the same device', async ({ page }) => {
  await withWorker(
    page,
    async ({ headers, student, setIdentity }) => {
      await expect(page.getByText('Welcome back')).toBeVisible()
      await expect(page.getByText(/ChatGPT/)).toHaveCount(0)
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: '.tmp/public-login.png' })
      await page.setViewportSize({ width: 390, height: 844 })
      await page.screenshot({ path: '.tmp/public-phone.png' })
      await page.setViewportSize({ width: 1440, height: 940 })
      setIdentity(student)
      await page.reload()
      await expect(page.getByText('Welcome back')).toBeVisible()
      await expect(page.locator('.notice')).toHaveCount(0)
      setIdentity(headers)
      await page.reload()
      await expect(page.getByText('Admin', { exact: true })).toBeVisible()
      await page.screenshot({ path: '.tmp/admin-dashboard.png' })
      await page.getByRole('button', { name: 'Members', exact: true }).click()
      await page.getByRole('button', { name: 'Create member login' }).click()
      await page.getByLabel('First name').fill('Sam')
      await page.getByLabel('Last name').fill('Kumar')
      await page.getByLabel('User ID', { exact: true }).fill('student.test')
      await page.getByLabel('Member password').fill('fictional first password')
      await page.getByLabel('Member email').fill('student@iitm.ac.in')
      await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption('3')
      await page.getByRole('button', { name: 'Add member' }).click()
      await expect(page.getByText('student@iitm.ac.in', { exact: true })).toBeVisible()
      await page.screenshot({ path: '.tmp/enrollment.png' })
      await page.getByRole('dialog').getByLabel('Close').click()
      await expect(page.getByText(/Student preview|Switch to student|Student settings/)).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Deadlines', exact: true })).toHaveCount(0)
      await page.getByLabel('Account menu').click()
      await expect(page.getByText(/Student preview|Switch to student|Student settings/)).toHaveCount(0)
      await page.getByLabel('Account menu').click()
      await page.getByText('Create notice').click()
      const dialog = page.getByRole('dialog')
      await dialog.getByText('Try sample').click()
      await dialog.getByText('Generate draft').click()
      await expect(dialog.getByLabel('Published by')).toHaveValue('Alex Rao')
      await expect(dialog.getByLabel('Published by')).not.toBeEditable()
      await dialog.getByText('Review notice').click()
      await dialog.getByText('Publish notice').click()
      await expect(page.locator('.notice')).toHaveCount(1)
      await page.reload()
      await expect(page.locator('.notice')).toHaveCount(1)
      await expect(page.getByText('Create notice')).toBeVisible()
      setIdentity(student)
      await page.evaluate(() => {
        localStorage.setItem('nw-faculty', 'true')
        localStorage.setItem('nw-user-student%3Alocal-student:faculty', 'true')
      })
      await page.reload()
      await expect(page.getByText('Welcome back')).toBeVisible()
      await page.getByLabel('User ID', { exact: true }).fill('student.test')
      await page.getByLabel('Password', { exact: true }).fill('fictional first password')
      await page.locator('form').getByRole('button', { name: 'Log in' }).click()
      await expect(page.getByText('Student', { exact: true })).toBeVisible({ timeout: 15000 })
      await expect(page.getByRole('button', { name: 'Members', exact: true })).toHaveCount(0)
      await expect(page.getByText('Create notice')).toHaveCount(0)
      await expect(page.getByText('Switch to faculty')).toHaveCount(0)
      await expect(page.locator('.notice')).toHaveCount(1)
      await page.locator('.notice h3 button').click()
      await expect(page.getByRole('dialog').getByText('Revise notice')).toHaveCount(0)
      await page.getByRole('dialog').getByLabel('Close').click()
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      await expect(page.getByRole('dialog').getByText('Computer Science · Year 3')).toBeVisible()
      await expect(page.getByRole('dialog').getByLabel('Department')).toHaveCount(0)
      await page.getByRole('dialog').getByLabel('Close').click()
      await page.getByLabel('Account menu').click()
      await expect(page.getByText('Switch to faculty')).toHaveCount(0)
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready
      })
      await page.getByRole('button', { name: 'Sign out' }).click()
      await expect(page.getByText('Welcome back')).toBeVisible()
      await expect(page.getByText(/ChatGPT/)).toHaveCount(0)
      await expect(page.locator('.notice')).toHaveCount(0)
      expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
        'Data Structures Lab Report',
      )
      expect(
        await page.evaluate(async () => {
          const names = await caches.keys()
          return (await Promise.all(names.map(async (key) => (await caches.open(key)).keys())))
            .flat()
            .some((item) => item.url.includes('/api/'))
        }),
      ).toBeFalsy()
    },
    'browser',
  )
})

test('students and faculty can log in immediately after registration with user ID and password', async ({
  page,
}) => {
  test.setTimeout(120000)
  await withWorker(page, async () => {
    for (const role of ['student', 'faculty']) {
      const id = role + '.test'
      const password = 'noticewise fixture only'
      const getButton = (name) => page.getByRole('button', { name, exact: true })
      await getButton('Register').click()
      await getButton(role === 'student' ? 'Student' : 'Faculty').click()
      await page.getByLabel('First name').fill('Anika')
      await page.getByLabel('Last name').fill('Kapoor')
      await page.getByLabel('University name').fill('IIT Madras')
      await page.getByRole('option', { name: /U-0456/ }).click()
      await page.getByLabel('University email').fill(id + '@iitm.ac.in')
      if (role === 'student') {
        await page.getByRole('combobox', { name: 'Department' }).selectOption('Computer Science')
        await page.getByRole('combobox', { name: 'Year' }).selectOption('3')
      }
      await page.getByLabel('User ID').fill(id)
      await page.getByLabel('Password', { exact: true }).fill(password)
      if (role === 'student') {
        await page.screenshot({ path: '.tmp/student-register.png', fullPage: true })
        await page.setViewportSize({ width: 390, height: 844 })
        await page.screenshot({ path: '.tmp/student-register-phone.png', fullPage: true })
        await page.setViewportSize({ width: 1440, height: 940 })
      }
      await getButton('Register as ' + role).click()
      await expect(page.getByText(/Registration complete/)).toBeVisible({ timeout: 15000 })
      await expect(page.getByLabel('Activation code')).toHaveCount(0)
      const login = async () => {
        await page.getByLabel('User ID').fill(id)
        await page.getByLabel('Password', { exact: true }).fill(password)
        await page.locator('form').getByRole('button', { name: 'Log in' }).click()
      }
      await login()
      const dash = role === 'faculty' ? 'Create notice' : 'Deadlines'
      await expect(getButton(dash)).toBeVisible({ timeout: 15000 })
      await expect(getButton('Members')).toHaveCount(0)
      const exit = async () => {
        await page.getByLabel('Account menu').click()
        await getButton('Sign out').click()
        await expect(page.getByText('Welcome back')).toBeVisible()
      }
      await exit()
      await login()
      await expect(getButton(dash)).toBeVisible({ timeout: 15000 })
      await expect(getButton(role === 'faculty' ? 'Deadlines' : 'Create notice')).toHaveCount(0)
      await exit()
    }
  })
})

test('super admin sets up and renames an admin who can sign in and manage a reminder', async ({
  page,
}) => {
  test.setTimeout(90000)
  await withWorker(page, async () => {
    const button = (name) => page.getByRole('button', { name, exact: true })
    const password = 'fictional admin for test'
    await page.getByLabel('User ID').fill('other.person')
    await button('Super admin').click()
    await expect(page.getByLabel('User ID')).toHaveValue('')
    await page.goto(new URL('/#super-admin', page.url()).href)
    await page.reload()
    await expect(page.getByText('Super admin login', { exact: true })).toBeVisible()
    await expect(page.getByLabel('User ID')).toHaveValue('')
    await page.screenshot({ path: '.tmp/super-login.png' })
    await expect(page.getByRole('link', { name: 'Sign in with ChatGPT' })).toHaveCount(0)
    await page.getByLabel('User ID').fill('superadmin')
    await page.getByLabel('Password', { exact: true }).fill(temporary)
    await button('Log in as super admin').click()
    await expect(page.getByLabel('New password', { exact: true })).toBeVisible({ timeout: 15000 })
    await page.getByLabel('New password', { exact: true }).fill('temporary test owner change')
    await page.getByLabel('Confirm new password').fill('temporary test owner change')
    await button('Save password and log in').click()
    await button('Change my login').click()
    const settings = page.getByRole('dialog')
    await settings.getByLabel('Current password').fill('temporary test owner change')
    await settings.getByLabel('New user ID').fill('owner.test')
    await settings.getByRole('button', { name: 'Change my login' }).click()
    await expect(page.getByText('Welcome back')).toBeVisible({ timeout: 15000 })
    await button('Super admin').click()
    await expect(page.getByLabel('User ID')).toHaveValue('')
    await page.getByLabel('User ID').fill('owner.test')
    await page.getByLabel('Password', { exact: true }).fill('temporary test owner change')
    await button('Log in as super admin').click()
    await button('Create admin').click()
    await page.getByLabel('University name').fill('IIT Madras')
    await page.getByRole('option', { name: /U-0456/ }).click()
    await page.getByLabel('Admin user ID').fill('campus.admin')
    await page.getByLabel('Admin password', { exact: true }).fill(password)
    await page.getByLabel('Confirm admin password').fill(password)
    await page.getByRole('dialog').getByRole('button', { name: 'Create admin' }).click()
    await expect(page.getByText('campus.admin', { exact: true })).toBeVisible()
    await page.screenshot({ path: '.tmp/super-dashboard.png' })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: '.tmp/super-phone.png', fullPage: true })
    await button('Edit email domain').click()
    await page.getByLabel('University email domain').fill('campus.example.test')
    await page.getByRole('dialog').getByRole('button', { name: 'Set email domain' }).click()
    await expect(page.getByText('U-0456 · @campus.example.test')).toBeVisible()
    await button('Set email domain').click()
    await page.getByLabel('University name').fill('U-1311')
    await page.getByRole('option', { name: /U-1311/ }).click()
    await page.getByLabel('University email domain').fill('bidar.university.test')
    await page.getByRole('dialog').getByRole('button', { name: 'Set email domain' }).click()
    await expect(page.getByText('U-1311 · @bidar.university.test')).toBeVisible()
    await button('Edit admin').click()
    await page.getByLabel('Admin user ID').fill('campus.updated')
    await button('Save changes').click()
    await expect(page.getByText('campus.updated', { exact: true })).toBeVisible()
    await page.setViewportSize({ width: 1440, height: 940 })
    await button('Sign out').click()
    await button('Admin').click()
    await expect(page.getByRole('link', { name: 'Sign in with ChatGPT' })).toHaveCount(0)
    await page.getByLabel('User ID').fill('campus.updated')
    await page.getByLabel('Password', { exact: true }).fill(password)
    await button('Log in as admin').click()
    await button('Reminders').click()
    await button('Create reminder').click()
    await page.getByLabel('Notice title').fill('Return library books')
    await page.getByLabel('Deadline', { exact: true }).fill('2030-10-12T14:30')
    await expect(page.getByLabel('Send to')).toHaveValue('both')
    await page.getByLabel('Send to').selectOption('faculty')
    await button('Review reminder').click()
    await button('Publish reminder').click()
    await page.locator('.notice h3 button').click()
    await button('Delete reminder').click()
    await button('Confirm deletion').click()
    await expect(page.locator('.notice')).toHaveCount(0)
  })
})

test('the mobile university picker distinguishes same-name campuses by state and code', async ({
  page,
}) => {
  await withWorker(page, async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Register', exact: true }).click()
    const field = page.getByLabel('University name')
    await field.fill('Chandigarh University')
    await expect(page.getByRole('option', { name: /U-0747/ })).toBeVisible()
    await page.getByRole('option', { name: /U-1382/ }).click()
    await expect(page.getByText(/Uttar Pradesh · U-1382 · @culko.in/)).toBeVisible()
    await field.fill('U-0747')
    await expect(page.getByRole('option', { name: /U-0747/ })).toBeVisible()
    await field.press('Enter')
    await expect(page.getByText(/Punjab · U-0747 · @cuchd.in/)).toBeVisible()
    await expect(page.getByLabel('University email')).toHaveAttribute('placeholder', 'student@cuchd.in')
    await page.getByRole('button', { name: 'Faculty', exact: true }).click()
    await expect(page.getByLabel('University email')).toHaveAttribute('placeholder', 'faculty@cuchd.in')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
    await page.screenshot({ path: '.tmp/campus-picker.png', fullPage: true })
  })
})
