import { test, expect } from '@playwright/test';

// Locators below were observed on https://github.com (logged out) with Playwright MCP.
// Counts (results, stars, issues) and result positions are intentionally not asserted.
test('Search, filter, and open a repository on GitHub', async ({ page }) => {
  await test.step('1. Open https://github.com/', async () => {
    await page.goto('https://github.com/');
    await expect(page).toHaveURL('https://github.com/');
  });

  await test.step('2. Search for "playwright"', async () => {
    await page.getByRole('button', { name: 'Search or jump to, type / to search' }).click();
    const searchBox = page.getByRole('combobox', { name: 'Search or jump to' });
    await searchBox.fill('playwright');
    await searchBox.press('Enter');

    await expect(page).toHaveURL(/\/search\?/);
    await expect(page).toHaveURL(/[?&]q=playwright(&|$)/);
  });

  await test.step('3. Results show repositories', async () => {
    await expect(page).toHaveURL(/[?&]type=repositories(&|$)/);
    await expect(page.getByRole('heading', { level: 1, name: 'repositories Search Results · playwright' })).toBeVisible();
  });

  await test.step('4. Filter by language TypeScript', async () => {
    await page.getByRole('list', { name: 'Languages' }).getByRole('link', { name: 'TypeScript', exact: true }).click();

    await expect(page).toHaveURL(/[?&]l=TypeScript(&|$)/);
    await expect(page).toHaveURL(/language%3ATypeScript/);
  });

  await test.step('5. Sort by "Most stars"', async () => {
    await page.getByRole('button', { name: 'Sort by: Best match' }).click();
    await page.getByRole('menuitemradio', { name: 'Most stars' }).click();

    await expect(page).toHaveURL(/[?&]s=stars&o=desc(&|$)/);
    await expect(page.getByRole('button', { name: 'Sort by: Most stars' })).toBeVisible();
  });

  await test.step('6. Open microsoft/playwright', async () => {
    await page.getByRole('link', { name: 'microsoft/playwright', exact: true }).click();

    await expect(page).toHaveURL('https://github.com/microsoft/playwright');
    // No heading carries the repository name; the repo name is shown in the "Breadcrumbs" navigation.
    await expect(
      page.getByRole('navigation', { name: 'Breadcrumbs' }).getByRole('link', { name: 'playwright', exact: true }),
    ).toBeVisible();
  });

  await test.step('7. Open the Issues tab', async () => {
    const issuesTab = page.getByRole('navigation', { name: 'Repository' }).getByRole('link', { name: /^Issues\b/ });
    await issuesTab.click();

    await expect(page).toHaveURL(/\/microsoft\/playwright\/issues/);
    await expect(issuesTab).toHaveAttribute('aria-current', 'page');
  });
});
