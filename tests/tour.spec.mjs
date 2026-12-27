import { test, expect } from '@playwright/test'
import { withWorker } from './harness.mjs'

test('a visitor can try targeting and deadline reconciliation without a session or API calls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 710 })
  await withWorker(page, async () => {
    const start = page.getByRole('link', { name: 'Try the demo' })
    await expect(start).toBeVisible()
    const requests = []
    page.on('request', (r) => {
      if (new URL(r.url()).pathname.startsWith('/api/')) requests.push(r.method())
    })
    await start.focus()
    await page.keyboard.press('Enter')
    const act = async (name) => {
      const button = page.getByRole('button', { name, exact: true })
      await expect(button).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
      await button.press('Enter')
      await expect(page.locator('h2')).toBeFocused()
    }
    await act('Generate draft')
    await expect(page.getByLabel('Department')).toHaveValue('Computer Science')
    await expect(page.getByRole('status')).toContainText('Maya receives')
    await page.getByLabel('Department').selectOption('Civil')
    await expect(page.getByRole('status')).toContainText('Leena receives')
    await page.getByLabel('Year').selectOption('2')
    await expect(page.getByRole('status')).toContainText('Kabir receives')
    await act('Send in demo')
    await expect(page.getByText('Kabir sees', { exact: false })).toBeVisible()
    await act('Mark complete')
    await expect(page.getByText(/Matched to/)).toBeVisible()
    await act('Apply revision')
    await expect(page.locator('s')).toContainText('12 Apr')
    await expect(page.getByText(/Due 15 Apr/)).toBeVisible()
    await expect(page.getByText(/Version 2 · Open/)).toBeVisible()
    await page.getByLabel('Remind me').selectOption('1440')
    await expect(page.getByRole('status')).toContainText('14 Apr')
    await act('Start again')
    await act('Generate draft')
    await expect(page.getByRole('status')).toContainText('Maya receives')
    expect(requests).toEqual([])
  })
})
