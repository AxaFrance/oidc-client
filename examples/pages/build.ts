import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, rmSync } from 'node:fs';
import process from 'node:process';

const project = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'oidc-client';
const site = `examples/pages/dist/${project}`;
const callbacks = ['callback', 'silent-callback', 'silent-login'];

rmSync('examples/pages/dist', { recursive: true, force: true });
mkdirSync(site, { recursive: true });
copyFileSync('examples/pages/index.html', `${site}/index.html`);

function buildDemo(directory: string, name: string, routes: string[]) {
  const source = `examples/${directory}/dist`;
  const target = `${site}/${name}`;
  execFileSync(
    process.env.npm_execpath ?? 'pnpm',
    [
      '--dir',
      `examples/${directory}`,
      'build',
      '--mode',
      'pages',
      '--sourcemap',
      'false',
      '--base',
      `/${project}/${name}/`,
    ],
    { stdio: 'inherit' },
  );

  mkdirSync(target);
  cpSync(`${source}/assets`, `${target}/assets`, {
    recursive: true,
  });
  for (const file of ['index.html', 'favicon.ico', 'OidcTrustedDomains.js']) {
    copyFileSync(`${source}/${file}`, `${target}/${file}`);
  }
  copyFileSync(
    'packages/oidc-client-service-worker/dist/OidcServiceWorker.js',
    `${target}/OidcServiceWorker.js`,
  );

  // Pages has no SPA rewrite rule. Serve the app directly at each browser route.
  for (const route of [...routes, ...callbacks.map(path => `authentication/${path}`)]) {
    mkdirSync(`${target}/${route}`, { recursive: true });
    copyFileSync(`${target}/index.html`, `${target}/${route}/index.html`);
  }
}

buildDemo('react-oidc-demo', 'react', [
  'profile',
  'profile-secure-component',
  'profile-secure-hoc',
  'user-fetch-secure-hoc',
  'user-fetch-secure-hook',
  'resources',
  'multi-auth',
  'multi-auth/authentification',
  ...callbacks.map(path => `multi-auth/authentification/${path}`),
  'multi-auth/callback-google',
  'multi-auth/silent-callback-google',
  'multi-auth/silent-google-login',
]);
buildDemo('oidc-client-demo', 'vanilla', []);
