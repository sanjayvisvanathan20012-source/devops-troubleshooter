import { expect, test } from '@playwright/test'

test.describe('ShellAid live mode (mocked /api/troubleshoot)', () => {
  test('hides Demo Mode badge and renders live command response', async ({ page }) => {
    await page.route('**/api/troubleshoot', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'command',
          summary: 'Inspect listening TCP sockets on port 5173.',
          command: 'lsof -nP -iTCP:5173 -sTCP:LISTEN',
          commandKind: 'diagnostic',
          explanation: 'Lists processes listening on port 5173 without modifying state.',
          flags: [{ flag: '-nP', description: 'Show numeric hosts and ports.' }],
          riskLevel: 'low',
          warnings: ['Read-only diagnostic command.'],
          rollback: 'Not applicable.',
          verificationSteps: ['Review the PID and COMMAND columns.'],
        }),
      })
    })

    await page.goto('/')

    await expect(page.getByText('Demo Mode', { exact: true })).toHaveCount(0)
    await expect(page.getByText(/processed by Adaption/i)).toBeVisible()

    await page.locator('#terminal-input').fill('What is listening on port 5173?')
    await page.getByRole('button', { name: 'Troubleshoot', exact: true }).click()

    const resultCard = page.getByRole('article')
    await expect(resultCard).toBeVisible()
    await expect(resultCard.getByText('Sample Demo Result')).toHaveCount(0)
    await expect(resultCard.locator('pre code')).toContainText(
      'lsof -nP -iTCP:5173 -sTCP:LISTEN',
    )
  })

  test('renders clarification response without inventing a command', async ({ page }) => {
    await page.route('**/api/troubleshoot', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          kind: 'clarification',
          message: 'Please share a bit more detail so I can help safely.',
          questions: ['Are you using Ubuntu or macOS?', 'What exact error was printed?'],
        }),
      })
    })

    await page.goto('/')
    await page.locator('#terminal-input').fill('my app crashed')
    await page.getByRole('button', { name: 'Troubleshoot', exact: true }).click()

    await expect(page.getByRole('heading', { name: 'More details needed' })).toBeVisible()
    await expect(page.getByText('Are you using Ubuntu or macOS?')).toBeVisible()
    await expect(page.locator('article pre code')).toHaveCount(0)
  })

  test('surfaces sanitized error without falling back to demo data', async ({ page }) => {
    await page.route('**/api/troubleshoot', async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Live AI troubleshooting is not configured on this server.',
          },
        }),
      })
    })

    await page.goto('/')
    await page.getByRole('button', { name: /Linux: Permission denied/i }).click()
    await page.getByRole('button', { name: 'Troubleshoot', exact: true }).click()

    const alert = page.getByRole('alert')
    await expect(alert).toBeVisible()
    await expect(alert).toContainText('Troubleshooting request failed')
    await expect(alert).toContainText('Live AI troubleshooting is not configured on this server.')
    await expect(page.getByRole('article')).toHaveCount(0)
  })
})
