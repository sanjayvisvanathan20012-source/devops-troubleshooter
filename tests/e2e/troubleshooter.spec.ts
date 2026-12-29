import { expect, test, type Page } from '@playwright/test'

const SCREENSHOT_DIR = 'tests/screenshots'

const EXAMPLES = [
  {
    name: /Linux: Permission denied executing script/i,
    expectedCommand: 'ls -l ./deploy.sh',
    expectedKind: 'Read-only diagnostic',
    expectedRisk: 'Low risk',
    extraCheck: /chmod u\+x \.\/deploy\.sh/i,
  },
  {
    name: /Docker: Container keeps restarting/i,
    expectedCommand: 'docker logs --tail 100 --timestamps api-server',
    expectedKind: 'Read-only diagnostic',
    expectedRisk: 'Low risk',
    extraCheck: /read-only/i,
  },
  {
    name: /Git: Local changes overwritten by merge/i,
    expectedCommand: 'git stash push -u -m "pre-merge backup"',
    expectedKind: 'State-changing',
    expectedRisk: 'Medium risk',
    extraCheck: /git stash apply/i,
  },
  {
    name: /Networking: Identify process using port 3000/i,
    expectedCommand: 'lsof -nP -iTCP:3000 -sTCP:LISTEN',
    expectedKind: 'Read-only diagnostic',
    expectedRisk: 'Low risk',
    extraCheck: /read-only/i,
  },
] as const

const VIEWPORTS = [
  { name: 'mobile-375x812', width: 375, height: 812 },
  { name: 'tablet-768x1024', width: 768, height: 1024 },
  { name: 'laptop-1024x768', width: 1024, height: 768 },
  { name: 'desktop-1440x900', width: 1440, height: 900 },
] as const

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(msg.text())
    }
  })
  page.on('pageerror', (err) => {
    errors.push(err.message)
  })
  return errors
}

test.describe('ShellAid functional suite (desktop)', () => {
  test('renders homepage with Demo Mode disclosure, no fake API status, and terminal favicon', async ({
    page,
  }) => {
    const errors = trackConsoleErrors(page)
    await page.goto('/')

    await expect(page).toHaveTitle('ShellAid')
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/favicon.svg')
    await expect(page.getByText('ShellAid', { exact: true })).toBeVisible()
    await expect(page.getByText('Demo Mode', { exact: true })).toBeVisible()
    await expect(
      page.getByRole('heading', { level: 1, name: 'Troubleshoot your terminal.' }),
    ).toBeVisible()
    await expect(page.getByText('0 / 3000')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Troubleshoot', exact: true })).toBeDisabled()

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/homepage-desktop.png`,
      fullPage: true,
    })

    expect(errors).toEqual([])
  })

  test('prevents empty and whitespace-only submission', async ({ page }) => {
    await page.goto('/')
    const textarea = page.locator('#terminal-input')
    const submitButton = page.getByRole('button', { name: 'Troubleshoot', exact: true })

    await expect(submitButton).toBeDisabled()

    await textarea.fill('   \n\t   ')
    await expect(submitButton).toBeDisabled()

    await textarea.press('ControlOrMeta+Enter')
    await expect(page.getByRole('article')).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  for (const example of EXAMPLES) {
    test(`example flow: ${example.expectedKind} — ${example.expectedCommand}`, async ({
      page,
    }) => {
      const errors = trackConsoleErrors(page)
      await page.goto('/')

      await page.getByRole('button', { name: example.name }).click()
      await expect(page.locator('#terminal-input')).not.toHaveValue('')

      await page.getByRole('button', { name: 'Troubleshoot', exact: true }).click()
      await expect(page.getByText('Analyzing...')).toBeVisible()

      const resultCard = page.getByRole('article')
      await expect(resultCard).toBeVisible()
      await expect(resultCard.getByText('Sample Demo Result')).toBeVisible()
      await expect(resultCard.getByText(example.expectedKind, { exact: true })).toBeVisible()
      await expect(resultCard.getByText(example.expectedRisk)).toBeVisible()
      await expect(resultCard.locator('pre code')).toContainText(example.expectedCommand)
      await expect(resultCard).toContainText(example.extraCheck)

      if (example.expectedCommand === 'ls -l ./deploy.sh') {
        await expect(resultCard).toContainText(/possible cause/i)
        await expect(resultCard).toContainText(/originally lacked it/i)
        await page.screenshot({
          path: `${SCREENSHOT_DIR}/success-desktop.png`,
          fullPage: true,
        })
      }

      if (example.expectedCommand.startsWith('git stash push')) {
        await expect(resultCard).toContainText(/git stash drop/i)
      }

      // Focus moves to the result heading for accessibility
      await expect(page.locator('#result-summary-heading')).toBeFocused()
      expect(errors).toEqual([])
    })
  }

  test('copy button copies exact command to clipboard and shows success feedback', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/')

    await page.getByRole('button', { name: EXAMPLES[0].name }).click()
    await page.getByRole('button', { name: 'Troubleshoot', exact: true }).click()
    await expect(page.getByRole('article')).toBeVisible()

    await page.getByRole('button', { name: /^Copy command:/i }).click()
    await expect(page.getByRole('button', { name: /Command copied to clipboard/i })).toBeVisible()
    await expect(page.getByText('Copied', { exact: true })).toBeVisible()

    const clipboardText = await page.evaluate(() => navigator.clipboard.readText())
    expect(clipboardText).toBe('ls -l ./deploy.sh')
  })

  test('copy button handles clipboard failure gracefully', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: () => Promise.reject(new Error('Clipboard blocked')),
        },
      })
    })

    await page.goto('/')
    await page.getByRole('button', { name: EXAMPLES[3].name }).click()
    await page.getByRole('button', { name: 'Troubleshoot', exact: true }).click()
    await expect(page.getByRole('article')).toBeVisible()

    await page.getByRole('button', { name: /^Copy command:/i }).click()
    await expect(page.getByText('Copy failed', { exact: true })).toBeVisible()
    await expect(
      page.getByRole('button', { name: /Failed to copy command to clipboard/i }),
    ).toBeVisible()
  })

  test('clear resets input and results', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: EXAMPLES[1].name }).click()
    await page.getByRole('button', { name: 'Troubleshoot', exact: true }).click()
    await expect(page.getByRole('article')).toBeVisible()

    await page.getByRole('button', { name: /Clear/i }).click()
    await expect(page.locator('#terminal-input')).toHaveValue('')
    await expect(page.getByText('0 / 3000')).toBeVisible()
    await expect(page.getByRole('article')).toHaveCount(0)
    await expect(page.locator('#terminal-input')).toBeFocused()
  })

  test('loading state prevents duplicate submission', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: EXAMPLES[0].name }).click()

    const submitButton = page.getByRole('button', { name: 'Troubleshoot', exact: true })
    await submitButton.click()

    const analyzingButton = page.getByRole('button', { name: 'Analyzing...' })
    await expect(analyzingButton).toBeDisabled()
    await expect(page.getByRole('article')).toHaveCount(0)

    await expect(page.getByRole('article')).toBeVisible()
  })

  test('unsupported query displays clear Demo Mode error alert', async ({ page }) => {
    const errors = trackConsoleErrors(page)
    await page.goto('/')

    await page.locator('#terminal-input').fill('kubectl describe pod payments-api CrashLoopBackOff')
    await page.getByRole('button', { name: 'Troubleshoot', exact: true }).click()

    const alert = page.getByRole('alert')
    await expect(alert).toBeVisible()
    await expect(alert).toContainText('No live AI response available')
    await expect(alert).toContainText(/Demo Mode/i)
    await expect(alert).toContainText(/supported example chips/i)
    await expect(alert).toBeFocused()

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/error-desktop.png`,
      fullPage: true,
    })

    expect(errors).toEqual([])
  })

  test('enforces 3000-character maximum limit and updates counter', async ({ page }) => {
    await page.goto('/')
    const textarea = page.locator('#terminal-input')
    await textarea.fill('a'.repeat(3050))

    const value = await textarea.inputValue()
    expect(value.length).toBe(3000)
    await expect(page.getByText('3000 / 3000')).toBeVisible()
  })

  test('supports Cmd/Ctrl + Enter keyboard submission', async ({ page }) => {
    await page.goto('/')
    const textarea = page.locator('#terminal-input')
    await page.getByRole('button', { name: EXAMPLES[2].name }).click()
    await textarea.focus()
    await textarea.press('ControlOrMeta+Enter')

    await expect(page.getByRole('article')).toBeVisible()
    await expect(page.getByRole('article').locator('pre code')).toContainText(
      'git stash push -u -m "pre-merge backup"',
    )
  })

  test('prevents stale responses when cleared during loading', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: EXAMPLES[0].name }).click()
    await page.getByRole('button', { name: 'Troubleshoot', exact: true }).click()
    await expect(page.getByText('Analyzing...')).toBeVisible()

    // Cancel in-flight request immediately
    await page.getByRole('button', { name: /Clear/i }).click()

    // Wait longer than simulated Demo Mode latency (550ms)
    await page.waitForTimeout(800)

    await expect(page.getByRole('article')).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.locator('#terminal-input')).toHaveValue('')
  })

  test('supports keyboard navigation across controls', async ({ page }) => {
    await page.goto('/')

    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: EXAMPLES[0].name })).toBeFocused()

    await page.keyboard.press('Enter')
    await expect(page.locator('#terminal-input')).toBeFocused()
    await expect(page.locator('#terminal-input')).not.toHaveValue('')
  })
})

test.describe('ShellAid responsive smoke tests', () => {
  for (const viewport of VIEWPORTS) {
    test(`no overflow or clipped controls at ${viewport.name}`, async ({ page }) => {
      const errors = trackConsoleErrors(page)
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.goto('/')

      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Troubleshoot', exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: /Clear/i })).toBeVisible()

      const hasHorizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      )
      expect(hasHorizontalOverflow).toBe(false)

      // Check submit button stays within viewport width
      const submitBox = await page.getByRole('button', { name: 'Troubleshoot', exact: true }).boundingBox()
      expect(submitBox).not.toBeNull()
      if (submitBox) {
        expect(submitBox.x).toBeGreaterThanOrEqual(0)
        expect(submitBox.x + submitBox.width).toBeLessThanOrEqual(viewport.width + 1)
      }

      if (viewport.width === 375) {
        await page.screenshot({
          path: `${SCREENSHOT_DIR}/homepage-mobile-375.png`,
          fullPage: true,
        })
      }

      // Trigger a result with a longer command (Docker) and verify no page overflow
      await page.getByRole('button', { name: EXAMPLES[1].name }).click()
      await page.getByRole('button', { name: 'Troubleshoot', exact: true }).click()
      await expect(page.getByRole('article')).toBeVisible()

      const resultOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      )
      expect(resultOverflow).toBe(false)

      const codePreOverflowStyle = await page
        .locator('article pre')
        .evaluate((el) => getComputedStyle(el).overflowX)
      expect(codePreOverflowStyle).toBe('auto')

      expect(errors).toEqual([])
    })
  }
})
