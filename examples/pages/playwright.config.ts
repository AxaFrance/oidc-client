import process from 'node:process';

import { defineConfig } from '@playwright/test';

const project = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'oidc-client';
const baseURL = `http://127.0.0.1:4180/${project}/`;

export default defineConfig({
  use: { baseURL },
  outputDir: '../../.cache/pages/test-results',
  webServer: {
    command: 'python3 -m http.server 4180 --bind 127.0.0.1 --directory dist',
    url: baseURL,
    stderr: 'ignore',
  },
});
