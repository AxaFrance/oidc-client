import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { initSession } from './initSession';
import * as initWorker from './initWorker';
import { loginCallbackAsync } from './login';
import { destroyAsync } from './logout';
import { TokenRenewMode } from './parseTokens';
import { userInfoAsync } from './user';

const issuer = 'https://issuer.example.com';
const userInfoKey = 'oidc.default.userInfo';

describe('user info cache', () => {
  let storage: Storage;
  let oidc: any;

  beforeEach(() => {
    const values: Record<string, unknown> = {};
    Object.defineProperty(values, 'getItem', { value: (key: string) => values[key] ?? null });
    storage = values as unknown as Storage;
    storage[userInfoKey] = JSON.stringify({ sub: 'previous-user' });
    oidc = {
      configurationName: 'default',
      configuration: {
        authority: issuer,
        client_id: 'client',
        redirect_uri: 'https://client.example.com/callback',
        scope: 'openid',
        storage,
        token_renew_mode: TokenRenewMode.access_token_or_id_token_invalid,
      },
      location: {
        getCurrentHref: () => 'https://client.example.com/callback?code=code&state=state-value',
      },
      userInfo: { sub: 'previous-user' },
      initAsync: vi.fn().mockResolvedValue({ issuer, tokenEndpoint: `${issuer}/token` }),
      startCheckSessionAsync: vi.fn().mockResolvedValue(undefined),
      publishEvent: vi.fn(),
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is cleared with the session when the tokens are held by the service worker', async () => {
    const clearAsync = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(initWorker, 'initWorkerAsync').mockResolvedValue({ clearAsync } as any);

    await destroyAsync(oidc)('LOGGED_OUT');

    expect(clearAsync).toHaveBeenCalledWith('LOGGED_OUT');
    expect(oidc.userInfo).toBeNull();
    expect(storage[userInfoKey]).toBeUndefined();
  });

  it('is not reused for the user of a new login', async () => {
    const session = initSession('default', storage, storage);
    await session.setStateAsync('state-value');
    await session.setNonceAsync({ nonce: 'nonce-value' });
    await session.setCodeVerifierAsync('verifier');
    session.setLoginParams({ callbackPath: '/' });
    const now = Math.floor(Date.now() / 1000);
    const payload = { iss: issuer, sub: 'new-user', nonce: 'nonce-value', iat: now, exp: now + 60 };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            access_token: 'opaque-token',
            id_token: `header.${btoa(JSON.stringify(payload))}.signature`,
            expires_in: 60,
          }),
        ),
      ),
    );

    const { tokens } = await loginCallbackAsync(oidc)();

    expect(tokens.idTokenPayload.sub).toBe('new-user');
    expect(oidc.userInfo).toBeNull();
    expect(storage[userInfoKey]).toBeUndefined();
  });

  it('is still used while the session is unchanged', async () => {
    oidc.userInfo = null;

    expect(await userInfoAsync(oidc)()).toEqual({ sub: 'previous-user' });
    expect(oidc.initAsync).not.toHaveBeenCalled();
  });
});
