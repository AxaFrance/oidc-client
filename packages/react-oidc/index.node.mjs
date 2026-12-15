// Node ESM entry: named exports over the CommonJS build, so import and require share one runtime.
import cjs from './dist/index.umd.cjs';

export const {
  OidcClient,
  OidcError,
  OidcErrorCode,
  OidcLocation,
  OidcProvider,
  OidcSecure,
  OidcStateError,
  OidcStateErrorCode,
  OidcUserStatus,
  PushedAuthorizationRequestError,
  PushedAuthorizationRequestErrorCode,
  TokenAutomaticRenewMode,
  TokenRenewMode,
  isOidcError,
  isOidcStateError,
  isPushedAuthorizationRequestError,
  useOidc,
  useOidcAccessToken,
  useOidcAccessTokenForResource,
  useOidcFetch,
  useOidcFetchForResource,
  useOidcIdToken,
  useOidcUser,
  withOidcFetch,
  withOidcSecure,
} = cjs;

// Keeps `import pkg from` working, as it did when Node loaded the CommonJS build directly.
export default cjs;
