import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ILOidcLocation } from './location';
import { OidcClient } from './oidcClient';
import type { Fetch, OidcConfiguration, StringMap } from './types';

const authority = 'https://issuer.example.com';
const redirectUri = 'https://app.example.com/authentication/callback';
const loginScope = 'openid profile orders.read';

const encode = (value: object) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

describe('silent renewal after a login with a scope override', () => {
  let client: OidcClient;
  let nonce = '';
  let iframeUrls: string[] = [];

  beforeEach(() => {
    iframeUrls = [];
    const storage = {} as Storage;
    vi.stubGlobal('sessionStorage', storage);
    vi.stubGlobal('window', {
      sessionStorage: storage,
      crypto: globalThis.crypto,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('document', {
      hidden: false,
      createElement: () => ({
        setAttribute: (_name: string, url: string) => iframeUrls.push(url),
        style: {},
        remove: vi.fn(),
      }),
      body: { appendChild: vi.fn() },
    });
  });

  afterEach(async () => {
    await client.clearSessionAsync();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const signInAsync = async (name: string, expiresIn: number): Promise<void> => {
    let currentHref = 'https://app.example.com/';
    const location: ILOidcLocation = {
      open: url => {
        const parameters = new URL(url).searchParams;
        nonce = parameters.get('nonce');
        // No `scope` in the authorization response: RFC 6749 does not define one.
        currentHref = `${redirectUri}?code=code&state=${parameters.get('state')}`;
      },
      reload: () => undefined,
      getCurrentHref: () => currentHref,
      getPath: () => new URL(currentHref).pathname,
      getOrigin: () => new URL(currentHref).origin,
    };
    const network = vi.fn<Fetch>(async () => {
      const now = Math.floor(Date.now() / 1000);
      const claims = { iss: authority, sub: 'alice', nonce, iat: now, exp: now + 3600 };
      return Response.json({
        access_token: 'access',
        id_token: `${encode({ alg: 'none' })}.${encode(claims)}.signature`,
        expires_in: expiresIn,
      });
    });
    vi.stubGlobal('fetch', network);
    const configuration: OidcConfiguration = {
      authority,
      authority_configuration: {
        issuer: authority,
        authorization_endpoint: `${authority}/authorize`,
        token_endpoint: `${authority}/token`,
        userinfo_endpoint: `${authority}/userinfo`,
        end_session_endpoint: `${authority}/logout`,
        revocation_endpoint: `${authority}/revoke`,
      },
      client_id: 'client',
      redirect_uri: redirectUri,
      silent_redirect_uri: 'https://app.example.com/authentication/silent-callback',
      silent_login_uri: 'https://app.example.com/authentication/silent-login',
      silent_login_timeout: 100,
      refresh_time_before_tokens_expiration_in_second: 0,
      scope: 'openid profile',
    };
    client = OidcClient.getOrCreate(() => network, location)(configuration, name);
    await client.loginAsync('/', null, false, loginScope);
    await client.loginCallbackAsync();
  };

  const getSilentLoginScopeAsync = async (): Promise<string> => {
    await vi.waitFor(() => expect(iframeUrls).not.toHaveLength(0), { timeout: 5000 });
    return new URL(iframeUrls[0]).searchParams.get('scope');
  };

  it('keeps the login scope in the automatic renewal', async () => {
    await signInAsync('automatic', 1);

    await expect(getSilentLoginScopeAsync()).resolves.toBe(loginScope);
  });

  it.each<[string, StringMap, string, string]>([
    ['keeps the login scope', null, null, loginScope],
    ['prefers the scope argument', null, 'openid', 'openid'],
    ['prefers a scope in extras', { scope: 'openid' }, null, 'openid'],
  ])('%s in renewTokensAsync', async (name, extras, scope, expected) => {
    await signInAsync(name, 3600);
    const renewal = client.renewTokensAsync(extras, scope);

    await expect(getSilentLoginScopeAsync()).resolves.toBe(expected);
    await renewal;
  });
});
