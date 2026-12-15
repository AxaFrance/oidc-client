// Node ESM entry: named exports over the CommonJS build, so import and require share one runtime.
import cjs from './dist/index.umd.cjs';

export const {
  DPOP_TOKEN_PLACEHOLDER_PREFIX,
  OidcClient,
  OidcError,
  OidcErrorCode,
  OidcLocation,
  OidcStateError,
  OidcStateErrorCode,
  PROTOCOL_VERSION,
  PushedAuthorizationRequestError,
  PushedAuthorizationRequestErrorCode,
  STORAGE_KEY_PREFIX,
  SW_CONTROLLER_CHANGE_RELOAD_COUNT_KEY,
  ServiceWorkerMessageType,
  TOKEN_PLACEHOLDERS,
  TokenAutomaticRenewMode,
  TokenRenewMode,
  buildDpopSecuredPlaceholder,
  buildSecuredTokenPlaceholder,
  buildStorageKey,
  getFetchDefault,
  getParseQueryStringFromLocation,
  getPath,
  isOidcError,
  isOidcStateError,
  isPushedAuthorizationRequestError,
  isServiceWorkerMessageType,
  signalServiceWorkerAsync,
} = cjs;

// Keeps `import pkg from` working, as it did when Node loaded the CommonJS build directly.
export default cjs;
