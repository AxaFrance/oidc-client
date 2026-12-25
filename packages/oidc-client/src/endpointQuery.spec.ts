import { describe, expect, it, vi } from 'vitest';

import { ILOidcLocation } from './location';
import { logoutAsync } from './logout';
import { performAuthorizationRequestAsync } from './requests';
import type { Fetch } from './types';

const buildLocation = (): ILOidcLocation => ({
  open: vi.fn(),
  reload: vi.fn(),
  getCurrentHref: () => 'https://client.example.com/',
  getPath: () => '/',
  getOrigin: () => 'https://client.example.com',
});

const buildStorage = () => ({
  setCodeVerifierAsync: vi.fn().mockResolvedValue(undefined),
  setStateAsync: vi.fn().mockResolvedValue(undefined),
});

const getOpenedUrl = (location: ILOidcLocation): URL =>
  new URL(vi.mocked(location.open).mock.calls[0][0]);

// RFC 6749, section 3.1: the authorization endpoint may include a query component,
// which must be retained when adding additional query parameters.
describe('endpoints that already contain a query string', () => {
  const authorizationEndpoint = 'https://issuer.example.com/authorize?p=B2C_1_signin';

  it('keeps the authorization endpoint query', async () => {
    const location = buildLocation();

    await performAuthorizationRequestAsync(buildStorage(), location)(authorizationEndpoint, {
      client_id: 'client',
      state: 'state-value',
    });

    const { searchParams } = getOpenedUrl(location);
    expect(searchParams.get('p')).toBe('B2C_1_signin');
    expect(searchParams.get('client_id')).toBe('client');
    expect(searchParams.get('state')).toBe('state-value');
  });

  it('keeps the authorization endpoint query with pushed authorization requests', async () => {
    const location = buildLocation();
    const fetchMock = vi.fn<Fetch>().mockResolvedValue(
      new Response(JSON.stringify({ request_uri: 'urn:request:abc', expires_in: 60 }), {
        status: 201,
      }),
    );

    await performAuthorizationRequestAsync(buildStorage(), location)(
      authorizationEndpoint,
      { client_id: 'client', state: 'state-value' },
      { endpoint: 'https://issuer.example.com/par', fetch: fetchMock },
    );

    const { searchParams } = getOpenedUrl(location);
    expect([...searchParams]).toEqual([
      ['p', 'B2C_1_signin'],
      ['client_id', 'client'],
      ['request_uri', 'urn:request:abc'],
    ]);
  });

  it('keeps the end-session endpoint query', async () => {
    const location = buildLocation();
    const oidc: any = {
      configuration: { client_id: 'client', logout_tokens_to_invalidate: [] },
      tokens: { idToken: 'id-token', idTokenPayload: { sub: 'user' } },
      initAsync: vi.fn().mockResolvedValue({
        endSessionEndpoint: 'https://issuer.example.com/logout?p=B2C_1_signin',
      }),
      destroyAsync: vi.fn().mockResolvedValue(undefined),
      publishEvent: vi.fn(),
    };

    await logoutAsync(oidc, { default: oidc }, vi.fn(), console, location)('/signed-out');

    expect([...getOpenedUrl(location).searchParams]).toEqual([
      ['p', 'B2C_1_signin'],
      ['id_token_hint', 'id-token'],
      ['post_logout_redirect_uri', 'https://client.example.com/signed-out'],
    ]);
  });
});
