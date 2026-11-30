// The standalone game in a browser (engineering spec, section 17): one player, no server, the
// game kept in the browser. On the demo pack.
import { expect, test, type Page } from '@playwright/test'

const bar = (page: Page) => page.locator('.solobar')
const visible = (loc: ReturnType<Page['locator']>) => loc.first().isVisible().catch(() => false)

/** Close what lies over the game: a letter, a tour, a card of the first build. */
async function closeCovers(page: Page): Promise<void> {
  for (let i = 0; i < 14 && (await visible(page.locator('.scrim, [role="dialog"]'))); i++) {
    const b = page.getByRole('button', { name: /^(Start investigating|Start building|Start the year|End tour|Skip the tutorial|Close|Got it|Take this system)$|Back to the board/ }).first()
    if (await visible(b)) await b.click()
    await page.waitForTimeout(200)
  }
}

async function startGame(page: Page, name: string): Promise<void> {
  await page.goto('/')
  await expect(page.getByText('Start a new game')).toBeVisible()
  await page.getByLabel('Name your practice').fill(name)
  await page.getByRole('button', { name: 'Start the game' }).click()
  await page.waitForURL(/\/play$/)
  await expect(bar(page)).toBeVisible()
}

/** Step through the slides and the results until a phase is in play. */
async function toNextPhase(page: Page): Promise<void> {
  const end = bar(page).getByRole('button', { name: 'End this phase now' })
  for (let i = 0; i < 80 && !(await visible(end)); i++) {
    await closeCovers(page)
    const go = bar(page).locator('.acts .btn.go')
    if (await visible(go)) await go.click()
    await page.waitForTimeout(150)
  }
  await closeCovers(page)
  await expect(end).toBeVisible()
}

async function endPhase(page: Page): Promise<void> {
  await bar(page).getByRole('button', { name: 'End this phase now' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'End the phase' }).click()
  await expect(bar(page).getByRole('button', { name: 'End this phase now' })).toBeHidden()
}

test('the start page offers one game, with no code, no passcode and no session', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('/')
  await expect(page.getByText('Start a new game')).toBeVisible()
  await expect(page.getByText('About this game')).toBeVisible()
  await expect(page.getByLabel('Passcode')).toHaveCount(0)
  await expect(page.getByText(/session code/i)).toHaveCount(0)
  await expect(page.getByText(/facilitator/i)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Start the game' })).toBeDisabled()
  // An address of the game with a facilitator leads here.
  for (const old of ['/j/ABC234', '/host', '/screen']) {
    await page.goto(old)
    await expect(page.getByText('Start a new game')).toBeVisible()
    expect(new URL(page.url()).pathname).toBe('/')
  }
  expect(errors).toEqual([])
})

test('a game is kept in the browser: it survives a reload, waits under "Your games", and is played to its report card', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await startGame(page, 'Alone Branch')
  await expect(page.getByText(/rejoin code/i)).toHaveCount(0)
  // The first slide speaks to a player on their own and shows no code to join with.
  await bar(page).locator('.acts .btn.go').click()
  await expect(page.getByText('You play this one on your own, at your own pace.')).toBeVisible()
  await expect(page.getByText('Join with your phone')).toHaveCount(0)

  await toNextPhase(page)
  await expect(bar(page)).toContainText('The timer is a guide')
  await page.reload()
  await closeCovers(page)
  await expect(bar(page).getByRole('button', { name: 'End this phase now' })).toBeVisible()

  // Leaving is not losing: the start page lists the game, and Continue goes back into it.
  await page.goto('/')
  const row = page.locator('.gamerow', { hasText: 'In progress' })
  await expect(row).toContainText('Alone Branch')
  await row.getByRole('button', { name: 'Continue' }).click()
  await page.waitForURL(/\/play$/)
  await closeCovers(page)
  await endPhase(page)

  await toNextPhase(page)
  await endPhase(page)
  await toNextPhase(page)
  await endPhase(page)
  for (let i = 0; i < 80 && !/\/result\//.test(page.url()); i++) {
    await closeCovers(page)
    const go = bar(page).locator('.acts .btn.go')
    if (await visible(go)) await go.click()
    await page.waitForTimeout(150)
  }
  await page.waitForURL(/\/result\//)
  await expect(page.getByText('Your report card').first()).toBeVisible()
  await expect(page.getByText('Keep this card')).toBeVisible()
  await expect(page.getByText('Look at each phase again')).toBeVisible()
  await expect(page.getByText(/rejoin code/i)).toHaveCount(0)
  await expect(page.getByText(/Played in a session with a facilitator/)).toHaveCount(0)

  // The result is still there in a page that is opened later.
  await page.goto('/')
  const done = page.locator('.gamerow', { hasText: 'Alone Branch' })
  await expect(done).toContainText(/\d+ of 3000 points/)
  await done.getByRole('button', { name: 'See the result' }).click()
  await expect(page.getByText('Your report card').first()).toBeVisible()
  expect(errors).toEqual([])
})
