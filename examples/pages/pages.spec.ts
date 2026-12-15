import { expect, test } from '@playwright/test';

const authority = 'https://demo.duendesoftware.com';

test.beforeEach(async ({ context }) => {
  // Exercise the real worker and authorization request without using an external account.
  await context.route(`${authority}/**`, route =>
    route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        issuer: authority,
        authorization_endpoint: authority + '/connect/authorize',
        token_endpoint: authority + '/connect/token',
      },
    }),
  );
});

for (const demo of ['react', 'vanilla']) {
  test(`${demo} loads from the landing page and uses its own worker and callbacks`, async ({
    page,
    baseURL,
    request,
  }) => {
    const root = `${baseURL}${demo}/`;
    await page.goto('./');
    await page.locator(`a[href="./${demo}/"]`).click();
    await expect(page).toHaveURL(root);
    await expect(page.getByTestId('demo-mode')).toContainText('Duende (online)');
    const login = page.getByRole('button', { name: 'Login', exact: true });
    await expect(login).toBeVisible();
    await expect(page.locator('textarea')).toHaveCount(0);
    expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)).toBe(root);

    for (const route of ['callback', 'silent-callback', 'silent-login']) {
      const response = await request.get(`${root}authentication/${route}/?state=test`, {
        maxRedirects: 0,
      });
      expect(response.status()).toBe(200);
      expect(await response.text()).toContain(`/${demo}/assets/`);
    }

    await login.click();
    await page.waitForURL(`${authority}/connect/authorize?**`);
    expect(new URL(page.url()).searchParams.get('redirect_uri')).toBe(
      `${root}authentication/callback/`,
    );
  });
}

test('React navigation and deep links work on a static server', async ({ page, baseURL }) => {
  await page.goto('./react/');
  await page.getByRole('button', { name: 'Navigate to profile' }).click();
  await expect(page).toHaveURL(`${baseURL}react/profile`);
  expect((await page.reload())?.status()).toBe(200);
  await expect(page.getByText('you are not authenticated').first()).toBeVisible();
  await page.goto('./react/multi-auth/');
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  await page.waitForURL(`${authority}/connect/authorize?**`);
  expect(new URL(page.url()).searchParams.get('redirect_uri')).toBe(
    `${baseURL}react/multi-auth/authentification/callback/`,
  );
});
