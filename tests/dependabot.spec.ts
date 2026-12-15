import { readFileSync } from 'node:fs';

import { load } from 'js-yaml';
import { expect, it } from 'vitest';

const config = load(readFileSync('.github/dependabot.yml', 'utf8')) as {
  updates: Array<{
    'package-ecosystem': string;
    groups: Record<string, unknown>;
  }>;
};

it.each(['npm', 'nuget', 'github-actions'])('groups only security fixes for %s', ecosystem => {
  const updates = config.updates.filter(update => update['package-ecosystem'] === ecosystem);
  expect(updates).toHaveLength(1);
  const [update] = updates;
  expect(update).toHaveProperty('open-pull-requests-limit', 0);
  expect(update).not.toHaveProperty('target-branch');
  expect(Object.values(update.groups)).toEqual([
    { 'applies-to': 'security-updates', patterns: ['*'] },
  ]);
});
