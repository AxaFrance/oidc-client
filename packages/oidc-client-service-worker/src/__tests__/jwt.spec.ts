import { createHash } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import {
  defaultDemonstratingProofOfPossessionConfiguration,
  generateJwkAsync,
  generateJwtDemonstratingProofOfPossessionAsync,
  JWK,
} from '../jwt';

const decodePayload = (jwt: string) => {
  const payload = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(payload));
};

// RFC 7638: SHA-256 over the required members in lexicographic order.
describe('JWK.thumbprint', () => {
  const digestAlgorithm = { name: 'SHA-256' };

  it('matches the RFC 7638 section 3.1 example', async () => {
    const jwk = {
      kty: 'RSA',
      n: '0vx7agoebGcQSuuPiLJXZptN9nndrQmbXEps2aiAFbWhM78LhWx4cbbfAAtVT86zwu1RK7aPFFxuhDR1L6tSoc_BJECPebWKRXjBZCiFV4n3oknjhMstn64tZ_2W-5JsGY4Hc5n9yBXArwl93lqt7_RN5w6Cf0h4QyQ5v-65YGjQR0_FDW2QvzqY368QQMicAtaSqzs8KJZgnYb9c7d0zgdAZHzu6qMQvRL5hajrn1n91CbOpbISD08qNLyrdkt-bFTWhAI4vMQFh6WeZu0fM4lFd2NcRwr3XPksINHaQ-G_xBniIqbw0Ls1jF44-csFCur-kEgU8awapJzKnqDKgw',
      e: 'AQAB',
    };
    expect(await JWK.thumbprint(globalThis)(jwk, digestAlgorithm)).toBe(
      'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs',
    );
  });

  it('is correct when the x coordinate contains the letter Y', async () => {
    const jwk = {
      kty: 'EC',
      crv: 'P-256',
      x: 'fYsqKXDSYMGvSvGXSgOGgJSbKWMnGcEmOvVqFkvPNIo',
      y: 'nhNXyhR0Sl1GRsV5XRjGTdXTFTXXTXBqUhWBRjPcXEw',
    };
    const canonicalJwk = `{"crv":"P-256","kty":"EC","x":"${jwk.x}","y":"${jwk.y}"}`;
    expect(await JWK.thumbprint(globalThis)(jwk, digestAlgorithm)).toBe(
      createHash('sha256').update(canonicalJwk).digest('base64url'),
    );
  });
});

describe('generateJwtDemonstratingProofOfPossessionAsync', () => {
  it.each([
    ['https://api.example.com/resource?limit=2#section', 'https://api.example.com/resource'],
    ['/resource?limit=2#section', 'https://api.example.com/resource'],
  ])('excludes query and fragment from the worker DPoP target %s', async (url, expected) => {
    const environment = {
      crypto: globalThis.crypto,
      location: { href: 'https://api.example.com/' },
    };
    const jwk = await generateJwkAsync(environment)(
      defaultDemonstratingProofOfPossessionConfiguration.generateKeyAlgorithm,
    );
    const jwt = await generateJwtDemonstratingProofOfPossessionAsync(environment)(
      defaultDemonstratingProofOfPossessionConfiguration,
    )(jwk, 'GET', url);
    expect(decodePayload(jwt).htu).toBe(expected);
  });

  it('uses a cryptographically secure UUID for the DPoP jti in the service worker', async () => {
    const uuid = '123e4567-e89b-42d3-a456-426614174000';
    const randomUUID = vi.fn(() => uuid);
    const webCrypto = {
      subtle: globalThis.crypto.subtle,
      randomUUID,
    };
    const jwk = await generateJwkAsync(globalThis)(
      defaultDemonstratingProofOfPossessionConfiguration.generateKeyAlgorithm,
    );

    const jwt = await generateJwtDemonstratingProofOfPossessionAsync({ crypto: webCrypto })(
      defaultDemonstratingProofOfPossessionConfiguration,
    )(jwk, 'GET', 'https://api.example.com/resource');

    expect(randomUUID).toHaveBeenCalledOnce();
    expect(decodePayload(jwt).jti).toBe(btoa(uuid));
  });
});
