# @axa-fr/oidc-client

A framework-independent OpenID Connect (OIDC) client for browser applications, written in TypeScript. It supports Authorization Code Flow with PKCE, session restoration, token renewal, multiple named configurations, optional service-worker token isolation, Pushed Authorization Requests (PAR), and DPoP.

For React applications, use [`@axa-fr/react-oidc`](../react-oidc/README.md).

- [Quick start](#quick-start)
- [Session restoration](#session-restoration)
- [Service worker](#service-worker)
- [Configuration](#configuration)
- [Token renewal](#token-renewal)
- [Resource indicators and multiple APIs](#resource-indicators-and-multiple-apis)
- [Pushed Authorization Requests (PAR)](#pushed-authorization-requests-par)
- [DPoP](#dpop)
- [API](#api)
- [Errors and events](#errors-and-events)
- [Named configurations and routing](#named-configurations-and-routing)
- [Service-worker protocol](#service-worker-protocol)
- [Examples and further reading](#examples-and-further-reading)

<a id="getting-started"></a>

## Quick start

```sh
npm install @axa-fr/oidc-client
```

Register a **public browser client** with your identity provider:

1. Enable Authorization Code Flow with PKCE.
2. Register your application's exact callback URL, such as `https://app.example.com/authentication/callback`, and its post-logout URL.
3. Allow your application's origin to call the provider's browser-accessible endpoints through CORS.
4. Choose the scopes your application needs. Request `offline_access` only if your provider uses it to issue refresh tokens.

Never put a client secret in browser code. Replace the example issuer and client ID below with your own values. Configure your web server to serve the application on the callback route as well as `/`.

Add these elements to your page:

```html
<p id="session-status" role="status">Loading session…</p>
<button id="login" type="button" hidden>Sign in</button>
<button id="logout" type="button" hidden>Sign out</button>
```

Run this module when those elements are available, including on the callback route:

```javascript
import { OidcClient } from '@axa-fr/oidc-client';

const configuration = {
  client_id: 'your-public-client',
  authority: 'https://issuer.example.com',
  redirect_uri: `${window.location.origin}/authentication/callback`,
  scope: 'openid profile',
};

const oidcClient = OidcClient.getOrCreate(() => fetch)(configuration);
const status = document.getElementById('session-status');
const loginButton = document.getElementById('login');
const logoutButton = document.getElementById('logout');

function showError() {
  status.textContent = 'Authentication could not be completed. Please try again.';
}

loginButton.addEventListener('click', () => {
  oidcClient.loginAsync('/').catch(showError);
});
logoutButton.addEventListener('click', () => {
  oidcClient.logoutAsync('/').catch(showError);
});

async function start() {
  if (window.location.pathname === new URL(configuration.redirect_uri).pathname) {
    const { callbackPath } = await oidcClient.loginCallbackAsync();
    window.history.replaceState(null, '', callbackPath || '/');
  } else {
    await oidcClient.tryKeepExistingSessionAsync();
  }

  const isAuthenticated = oidcClient.tokens != null;
  status.textContent = isAuthenticated ? 'Signed in' : 'Not signed in';
  loginButton.hidden = isAuthenticated;
  logoutButton.hidden = !isAuthenticated;
}

start().catch(showError);
```

This minimal example uses browser storage, not a service worker. Read the next section before choosing a token-storage strategy for production.

### Call a protected API

Use the client's fetch wrapper after authentication:

```javascript
const oidcFetch = oidcClient.fetchWithTokens(fetch);
const response = await oidcFetch('https://api.example.com/profile');

if (!response.ok) {
  throw new Error(`API request failed with status ${response.status}`);
}
const profile = await response.json();
```

The wrapper attaches an access token, or a token placeholder when the service worker hides it, and integrates with token renewal. Only use it for API URLs you trust: the wrapper itself is not a destination allowlist. HTTP error responses still need an explicit `response.ok` check.

## Session restoration

`tryKeepExistingSessionAsync()` can restore existing tokens from the service
worker or configured browser storage when saved login parameters are missing or
cannot be parsed. Renewal then starts without saved extras or scope overrides.
This does not recover missing tokens or bypass login callback state/nonce checks.

Restoration checks token expiry before reporting success. When the restored
tokens are expired, it awaits renewal using the available refresh token or
configured silent sign-in flow, including in fetch-triggered renewal mode. It
starts the renewal timer, session monitoring and optional user-info preload only
after renewal succeeds. Unexpired tokens do not trigger an initial renewal.
If renewal returns no valid tokens, restoration returns `false` with cleared page
tokens. A refresh token or usable silent sign-in flow is still required.
Await the restoration promise before reading `tokens` or starting authenticated
work; the internal token snapshot is used while renewal is pending.

If restoration fails, the client clears page tokens and cached user information,
cancels its renewal timer, and stops session monitoring before awaiting worker
cleanup. A subsequent call can retry restoration. Worker cleanup failures still
reject the call, but leave page authentication state cleared.

## Resource indicators and multiple APIs

For a runnable multi-API example, use the [local OpenIddict demos](../../examples/openiddict-server/README.md).
They exercise resource isolation, shared refresh rotation and DPoP in browser and
worker modes. Concurrent login requests retain one transaction while resource
entries are cleared, and silent authorization failures before redirect are
reported to the parent instead of becoming timeout-only errors.

The additive `resource` option supports one absolute URI or an array of URIs.
The client sends repeated `resource` parameters in authorization, PAR, code
exchange, and refresh requests, preserving the existing scope encoding.
Use `resources` to register each managed resource exactly once and specify its
permitted API URL prefixes. A resource is an API identifier, not a scope.

Clients without a resource registry retain the existing callback, custom-storage,
fetch and local-session-clearing paths. Resource transaction bookkeeping uses
native tab-scoped `sessionStorage`; configuring custom storage does not remove
that requirement when opting into resource management.

This example is illustrative: replace the issuer, resource identifiers,
audiences, scopes, and callback routes with values supported by your provider.
It does not claim that the hosted demo providers support RFC 8707.

```typescript
import { OidcClient, type OidcConfiguration } from '@axa-fr/oidc-client';

const ordersResource = 'https://orders.example.com';
const inventoryResource = 'https://inventory.example.com';
const configuration: OidcConfiguration = {
  authority: 'https://issuer.example.com',
  client_id: 'your-public-client',
  redirect_uri: `${window.location.origin}/authentication/callback`,
  silent_redirect_uri: `${window.location.origin}/authentication/silent-callback`,
  silent_login_uri: `${window.location.origin}/authentication/silent-login`,
  scope: 'openid profile offline_access orders.read inventory.read',
  resource: [ordersResource, inventoryResource],
  resources: [
    {
      resource: ordersResource,
      allowedUrlPrefixes: ['https://orders.example.com/v1'],
      scope: 'orders.read',
      audiences: ['orders-api'],
    },
    {
      resource: inventoryResource,
      allowedUrlPrefixes: ['https://inventory.example.com/v1'],
      scope: 'inventory.read',
      audiences: ['inventory-api'],
    },
  ],
};
const oidcClient = OidcClient.getOrCreate(() => fetch)(configuration);

// Process callbacks or restore the existing session as in the quick start,
// and let the user sign in before acquiring resource tokens.
async function loadApis(): Promise<void> {
  const ordersFetch = oidcClient.fetchForResource(ordersResource, fetch);
  const inventoryFetch = oidcClient.fetchForResource(inventoryResource, fetch);
  const [orders, inventory] = await Promise.all([
    ordersFetch('https://orders.example.com/v1/orders'),
    inventoryFetch('https://inventory.example.com/v1/items'),
  ]);
  if (!orders.ok || !inventory.ok) throw new Error('A protected API request failed.');
  const data = await Promise.all([orders.json(), inventory.json()]);
  console.log(data); // API data, not tokens.
}

// Equivalent selection through the existing fetch pipeline:
const selectedFetch = oidcClient.fetchWithTokens(fetch, false, { resource: ordersResource });

const token = await oidcClient.getAccessTokenForResourceAsync(ordersResource);
await oidcClient.getAccessTokenForResourceAsync(ordersResource, { forceRenew: true });
const cached = oidcClient.getAccessTokenForResource(ordersResource); // token or null; no authorization
await oidcClient.clearResourceTokensAsync(ordersResource);
```

`ResourceAccessToken` contains `resource`, `issuer`, `clientId`,
`configurationName`, `accessToken`, Unix-seconds `expiresAt`, and optional
`scope`/`tokenType`. It does not expose refresh tokens or DPoP private keys.
In worker mode `accessToken` is a secured placeholder, even when default-token
`showAccessToken` is enabled. Do not log token values or use placeholders outside
the configured worker.

### Acquisition, renewal, and clearing

- Each existing OIDC client owns one reusable resource manager. Separate entries
  retain default and sibling access tokens; no additional OIDC client is created.
  Default renewal updates only the default entry, even for single-resource grants.
  Restoring a persisted resource entry emits `resource_token_acquired` when its
  public snapshot changes; unchanged cache hits do not emit another event.
- Resources and requested scopes already included in the initial grant may use
  its refresh token. Rotation is serialized with default-token renewal using
  Web Locks, or a local queue when Web Locks are unavailable.
- A new resource, additional scope, unavailable refresh token, or `invalid_grant`
  triggers bounded silent authorization with `prompt=none`. Serve both silent
  routes using the existing callback integration (React's provider supplies
  this routing). Cookies, provider consent, and provider capabilities still apply.
  Additional authorization requires a fresh ID token for the same authenticated
  subject. Resource refresh may omit an ID token; an earlier ID token's expiration
  does not prevent renewal of the resource access token.
- Separately authorized resources retain independent grants. Providers reusing
  the identical refresh token across separate authorization transactions are
  rejected; use an initial multi-resource grant with such providers.
- Resource tokens follow `token_automatic_renew_mode`; the fetch-only mode renews
  on acquisition/fetch. Concurrent acquisition of the same resource is deduplicated.
  The renewal margin is capped at half the issued access-token lifetime to avoid
  immediate renewal loops for short-lived API tokens.
- Clearing a resource is local-only: it drops that entry and its transaction
  state, but does not revoke the shared grant or clear siblings. Clearing
  invalidates in-flight cache lookups as well as network responses. Session
  clearing removes all resource entries. Logout follows
  `logout_tokens_to_invalidate`, including resource access tokens and independent
  refresh grants, deduplicating shared refresh tokens.
- Resource entries follow the client's existing storage/tab configuration.
  Resource responses cannot change the authenticated subject or recreate a
  cleared entry. A new default authorization invalidates prior resource entries.

### Destination and provider limitations

- API prefixes match parsed HTTP(S) origins and pathname boundaries, not
  hostname suffixes or regular expressions. Resource URIs may also be URNs.
  Fragments, credentials, and encoded path separators are rejected for API URLs;
  prefixes must not contain queries.
- Resource fetch always rejects automatic redirects; `redirect: 'follow'` in
  fetch options is rejected before acquisition. With `redirect: 'manual'`, handle the response
  yourself and issue a separately validated request if appropriate.
- API origins registered in `resources` require explicit selection in authenticated
  fetch, including paths outside their permitted prefixes (which require a new
  mapping before resource fetch will permit them). Plain fetch can still make anonymous requests. Outside managed origins,
  legacy fetch behavior is unchanged.
- Worker selection must satisfy both resource mappings and
  `OidcTrustedDomains.js`. Deploy the matching worker: missing/older workers
  reject resource acquisition with `RESOURCE_WORKER_UNSUPPORTED` instead of
  falling back to browser storage. Lost worker memory requires restoring or
  reauthenticating the original session; stale placeholders cannot recover grants.
- DPoP tokens retain their grant's key and nonce, and API proofs hash the selected
  resource access token. Follow the existing DPoP setup, including worker settings.
  Proof targets omit URL queries and fragments as required by RFC 9449.
  API `DPoP-Nonce` responses are retained separately for each resource, not mixed
  with token-endpoint nonces. API HTTP responses are returned without automatic
  retries; callers decide whether to retry a nonce challenge.
- Configure `audiences` for JWT access tokens; resource identifiers need not equal
  JWT audiences. Configured audience and issuer mismatches are rejected.
  Without an audience mapping, and for opaque tokens, the client must trust the
  provider to honor `resource`. No token introspection, signature-verification
  extension, or token exchange is introduced. APIs must validate tokens themselves.
- Explicit insufficient returned scopes are rejected. As specified by OAuth,
  omitted `scope` is treated as the requested scope; this also requires a
  conforming provider.
- `invalid_target`, login/consent requirements, network failures, and silent
  timeouts remain explicit. The client never retries by stripping `resource`,
  using a default/sibling token, or navigating interactively. Catch acquisition
  errors and offer a user-driven sign-in/consent action appropriate to the provider.

Observe `resource_token_acquired`, `resource_token_cleared`, and
`resource_token_error` through `subscribeEvents`; each identifies its resource,
and errors include the typed `OidcError`. See the [FAQ](../../FAQ.md#how-do-i-call-multiple-apis-with-different-audiences)
for troubleshooting.

<a id="service-worker-support"></a>

## Service worker

The optional service worker can keep access and refresh tokens outside the application's JavaScript context and attach access tokens to configured API requests. It does **not** prevent XSS: injected code can still act through your application and make requests. Continue to use normal XSS defenses, carefully restrict trusted destinations, and avoid rendering or logging raw tokens.

```mermaid
sequenceDiagram
    participant App as Browser application
    participant IdP as Identity provider
    participant SW as OIDC service worker
    participant API as Trusted API
    App->>IdP: Authorization request with PKCE
    IdP-->>App: Redirect with authorization code
    App->>SW: Token request
    SW->>IdP: Exchange code and verifier
    IdP-->>SW: Tokens
    SW-->>App: Token placeholders and session information
    App->>SW: Protected API request
    SW->>API: Request with access token
    API-->>App: Response through service worker
```

The diagram shows worker mode with access-token hiding enabled. The ID token and decoded claims may still be available to application code.

### Install and update the worker

```sh
node ./node_modules/@axa-fr/oidc-client/bin/copy-service-worker-files.mjs public
```

Replace `public` with your application's static-assets directory, and ensure that directory exists before running the command. This creates or updates `OidcServiceWorker.js` and creates `OidcTrustedDomains.js` if it does not already exist. Keep the worker version aligned with the client package; for example, merge this script into your `package.json`:

```json
{
  "scripts": {
    "postinstall": "node ./node_modules/@axa-fr/oidc-client/bin/copy-service-worker-files.mjs public"
  }
}
```

Edit `public/OidcTrustedDomains.js`, not the generated worker:

```javascript
const trustedDomains = {
  default: {
    oidcDomains: [/^https:\/\/issuer\.example\.com(?:\/|$)/],
    accessTokenDomains: [/^https:\/\/api\.example\.com\//],
  },
};
```

Include the provider's endpoint origins if they differ from its issuer URL. Keep access-token destinations as narrow as possible; patterns can include paths. String entries are interpreted as regular-expression prefixes, not exact origin matches. The example uses anchored regular expressions with escaped dots and hostname boundaries to avoid unintended matches. The `default` key must match the OIDC configuration name.

Add these options to your client configuration:

```javascript
service_worker_relative_url: '/OidcServiceWorker.js',
service_worker_only: true,
```

Serve the worker from a URL whose scope covers your application, using HTTPS (or localhost for development). With `service_worker_only: true`, login requires an available service worker. With `false` (the default), the client can fall back to browser storage when worker mode is unavailable. Choose that fallback deliberately.

Worker initialization explicitly checks for script updates once on cold start,
then at most once per hour per registration within the page, even if a check
fails. Concurrent and repeated synchronization calls share that limit. New
registrations and version-mismatch recovery can check immediately. Browser
initiated checks are independent. Update listeners remain active between checks,
and controller claiming and worker activation still run during initialization.

### Trusted-domain options

These options belong in each named entry in `OidcTrustedDomains.js`, not in `OidcConfiguration`.

| Option                                                    | Purpose                                                                                                                                                            |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `oidcDomains`                                             | Provider URLs the worker is allowed to handle.                                                                                                                     |
| `ignoreUserInfoEndpoint`                                  | Defaults to `false`. Set to `true` if you never call UserInfo. The worker skips its trust check and automatic token handling. Independent API rules still apply.     |
| `accessTokenDomains`                                      | API URLs to which the worker may attach an access token.                                                                                                           |
| `domains`                                                 | Shorthand for a shared provider/API destination list; separate lists give finer control.                                                                           |
| `showAccessToken`                                         | Defaults to `false`. Set to `true` only when an integration requires the real access token in application JavaScript; refresh tokens remain hidden in worker mode. |
| `allowMultiTabLogin`                                      | Isolates login state, nonce, and PKCE verifier by tab. Requires the OIDC fetch wrapper for protected API requests; see below.                                      |
| `convertAllRequestsToCorsExceptNavigate`                  | Defaults to `false`; optionally changes non-navigation requests to CORS mode.                                                                                      |
| `setAccessTokenToNavigateRequests`                        | Defaults to `true`; controls token attachment to matching navigation requests.                                                                                     |
| `bypassAllNonOidcRequests`                                | Defaults to `false`. When enabled for all initialized worker configurations, requests outside OIDC and access-token destinations are left to the browser.          |
| `demonstratingProofOfPossession`                          | Enables worker-side DPoP for this configuration.                                                                                                                   |
| `demonstratingProofOfPossessionOnlyWhenDpopHeaderPresent` | Defaults to `true` when worker DPoP is enabled. Requires a DPoP header before worker-side DPoP injection; set to `false` to remove that condition.                 |
| `demonstratingProofOfPossessionConfiguration`             | Overrides the worker's cryptographic algorithms; see [DPoP](#dpop).                                                                                                |

With `allowMultiTabLogin: true`, **use `oidcClient.fetchWithTokens(fetch)` for protected API requests**. Its tab-specific token placeholder tells the worker which session to use. Plain `fetch` or a default Axios request does not provide that marker, so automatic token attachment cannot select the tab's token and requests may receive HTTP 401. Use the OIDC fetch directly, or an integration that actually routes requests through it.

## Configuration

The public [`OidcConfiguration` type](./src/types.ts) is the complete reference. Required fields are `client_id`, `authority`, `redirect_uri`, and `scope`.

| Option                                            | Default / behavior                                                                                                                                                                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `authority_configuration`                         | Supply endpoint metadata instead of discovery. See `AuthorityConfiguration` in the type reference, including PAR metadata.                                                                                   |
| `storage`                                         | `sessionStorage` when worker storage is not used. `localStorage` persists across tabs and browser sessions, but both are accessible to application JavaScript.                                               |
| `login_state_storage`                             | Defaults to `storage`; separates authorization state, verifier, nonce, and login parameters from token storage. If tokens use `localStorage`, consider `sessionStorage` here to avoid cross-tab login races. |
| `silent_redirect_uri`                             | Enables the iframe-based silent-login flow. Must differ from `redirect_uri`; register it with the provider.                                                                                                  |
| `silent_login_uri`                                | Page that starts silent login; derived from `silent_redirect_uri` if omitted.                                                                                                                                |
| `silent_login_timeout`                            | `12000` milliseconds.                                                                                                                                                                                        |
| `refresh_time_before_tokens_expiration_in_second` | `120` seconds; the client applies random jitter when this setting is greater than 60.                                                                                                                        |
| `token_renew_mode`                                | `'access_token_or_id_token_invalid'`; alternatives are `'access_token_invalid'` and `'id_token_invalid'`.                                                                                                    |
| `token_automatic_renew_mode`                      | `TokenAutomaticRenewMode.AutomaticBeforeTokenExpiration`; see [token renewal](#token-renewal).                                                                                                               |
| `token_request_timeout`                           | Token-request timeout in milliseconds.                                                                                                                                                                       |
| `extras`                                          | Additional authorization-request parameters, such as `{ prompt: 'consent' }`.                                                                                                                                |
| `token_request_extras`                            | Additional token-request parameters. Never use this to embed a browser client secret.                                                                                                                        |
| `par`, `par_request_timeout`                      | `'disabled'` and `10000` milliseconds; see [PAR](#pushed-authorization-requests-par).                                                                                                                        |
| `authority_time_cache_wellknowurl_in_second`      | Discovery-cache lifetime; defaults to one hour.                                                                                                                                                              |
| `authority_timeout_wellknowurl_in_millisecond`    | Discovery timeout; defaults to `10000` milliseconds.                                                                                                                                                         |
| `monitor_session`                                 | `false`; enables OIDC session monitoring when supported by the provider and browser.                                                                                                                         |
| `logout_tokens_to_invalidate`                     | `['access_token', 'refresh_token']`; token types to revoke during standard logout.                                                                                                                           |
| `preload_user_info`                               | `false`; fetch user information during login/session restoration instead of waiting for a consumer.                                                                                                          |
| `demonstrating_proof_of_possession`               | `false`; see [DPoP](#dpop).                                                                                                                                                                                  |
| `demonstrating_proof_of_possession_configuration` | Cryptographic settings for client-side DPoP.                                                                                                                                                                 |
| `service_worker_relative_url`                     | URL of the worker; omit to disable worker mode.                                                                                                                                                              |
| `service_worker_only`                             | `false`; disallows browser-storage fallback when `true`.                                                                                                                                                     |
| `service_worker_keep_alive_path`                  | `'/'`; path used by worker keep-alive requests.                                                                                                                                                              |
| `service_worker_activate`                         | Function to override the default browser-based activation decision.                                                                                                                                          |
| `service_worker_register`                         | Custom `(url) => Promise<ServiceWorkerRegistration>` registration function.                                                                                                                                  |
| `loading_timeout_ms`                              | Used by the React provider's loading watchdog; see the [React guide](../react-oidc/README.md#custom-components-and-provider-options).                                                                        |

### Silent login

Silent login uses an iframe and the provider's existing session. It depends on provider support and browser cookie/privacy policies; it is not a guaranteed replacement for refresh tokens.

For a vanilla application, implement both the `silent_login_uri` page and the `silent_redirect_uri` callback page. The login page starts `loginAsync` with `isSilentSignin: true` (the third argument); the callback page calls `silentLoginCallbackAsync()`. Keep these routes separate from the interactive callback. The React provider handles these routes for you; its [silent-login route implementation](../react-oidc/src/core/default-component/SilentLogin.component.tsx) is also a reference for forwarding silent-login parameters.

To request iframe-only sign-in from the main page, call
`loginAsync(undefined, undefined, false, undefined, true)`. This existing entry
point preserves its fulfilled-result convention: provider and timeout failures
resolve with an `Error` value, and disabled silent callbacks resolve `undefined`.
Check `result instanceof Error` after awaiting it; errors are also reported by
silent-login events. Resource-acquisition methods reject on failure. A failed
attempt does not replace the current main-session tokens or cancel their renewal
timer. Supply both silent routes, and retain all API scopes required by configured
resources if overriding the scope.

## Token renewal

By default, the client schedules renewal before tokens expire. It uses a refresh token when available, or the configured silent-login flow. Refresh-token issuance and lifetime remain provider decisions.

With `token_renew_mode: 'access_token_invalid'`, if a refresh response omits
`id_token`, the client retains the previous ID token and claims after checking
the response. Their original expiration still applies. A newly returned ID
token still goes through validation. The other renewal modes continue to
consider ID-token expiry. See the [worker refresh FAQ](../../FAQ.md#why-do-i-see-two-refresh-requests-in-worker-mode).

For renewal only when an API request needs it:

```typescript
import { TokenAutomaticRenewMode } from '@axa-fr/oidc-client';

const renewalOptions = {
  token_automatic_renew_mode: TokenAutomaticRenewMode.AutomaticOnlyWhenFetchExecuted,
};
```

Merge this option into your configuration and use `fetchWithTokens(fetch)` or `getValidTokenAsync()` before protected requests. Plain fetch does not trigger this renewal mode.

- `renewTokensAsync(extras?, scope?)` requests renewal and preserves the non-throwing behavior for terminal OIDC failures.
- `renewTokensOrThrowAsync(extras?, scope?)` returns tokens or rejects, for callers that need explicit failure handling.
- Silent-login renewal reuses the `scope` and `extras` saved by `loginAsync`; values passed to the renewal methods take precedence and are kept for later renewals.
- Automatic renewal reports failures through [events](#errors-and-events).

## Pushed Authorization Requests (PAR)

[PAR (RFC 9126)](https://www.rfc-editor.org/rfc/rfc9126.html) sends authorization parameters to the provider before navigating the browser.

| `par` mode             | Behavior                                                                                                                                              |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'disabled'` (default) | Uses the normal front-channel request and ignores PAR metadata.                                                                                       |
| `'auto'`               | Uses a discovered or configured `pushed_authorization_request_endpoint`. Falls back only when no endpoint exists and the server does not require PAR. |
| `'required'`           | Requires a PAR endpoint; fails before navigation if none is available.                                                                                |

If metadata says `require_pushed_authorization_requests: true`, `'auto'` also fails when the endpoint is missing. Set `par_request_timeout` to adjust the default 10-second timeout.

Once PAR is selected, the client sends authorization parameters (including state, nonce, PKCE, and login extras) as `application/x-www-form-urlencoded` data. The subsequent browser redirect carries `client_id` and the returned `request_uri`. An endpoint failure or invalid response **never silently downgrades** to the front-channel flow.

Failures use `PushedAuthorizationRequestError`, with codes from `PushedAuthorizationRequestErrorCode`: `ENDPOINT_UNAVAILABLE`, `REQUEST_FAILED`, or `INVALID_RESPONSE`. Use `isPushedAuthorizationRequestError(error)` and inspect `code`, plus `status`, `oauthError`, and `oauthErrorDescription` when available.

The PAR endpoint must allow CORS from your application and accept public clients without a client secret. If discovery is unavailable, configure `pushed_authorization_request_endpoint` and, where applicable, `require_pushed_authorization_requests` in `authority_configuration`.

## DPoP

Generated `htu` values contain the absolute request URI without its query or
fragment. Authenticated fetch resolves relative URLs against the document's base
URL and uses the URL and effective HTTP method of `Request` inputs. The HTTP
request retains its query parameters. See the
[FAQ on DPoP target mismatches](../../FAQ.md#why-does-my-api-reject-the-dpop-target-uri).

Worker registration preserves existing URL query parameters when appending the
SDK version.

[Demonstrating Proof of Possession (RFC 9449)](https://www.rfc-editor.org/rfc/rfc9449.html) binds supported tokens to a key and uses signed proofs for requests. It requires support from the authorization server and resource server. It reduces the usefulness of a stolen token without its key; it does not make an application immune to XSS.

For client-side DPoP, set `demonstrating_proof_of_possession: true` in the OIDC configuration and opt in for protected requests:

```javascript
const dpopFetch = oidcClient.fetchWithTokens(fetch, true);
const response = await dpopFetch('https://api.example.com/profile', { method: 'GET' });
```

Similarly, pass `true` as the second argument to `userInfoAsync(false, true)` if the user-info endpoint requires DPoP. For worker-side DPoP, configure `demonstratingProofOfPossession` in the matching trusted-domain entry and review `demonstratingProofOfPossessionOnlyWhenDpopHeaderPresent`.

The default cryptographic configuration uses ECDSA P-256, SHA-256, and the `ES256` JWT algorithm. Override algorithms through `demonstrating_proof_of_possession_configuration` (client) or `demonstratingProofOfPossessionConfiguration` (worker). See [`DemonstratingProofOfPossessionConfiguration`](./src/types.ts).

## API

See [`OidcClient`](./src/oidcClient.ts) for full TypeScript signatures.

| API                                                                                | Use                                                                                                                           |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `OidcClient.getOrCreate(getFetch, location?)(configuration, name?)`                | Create or reuse a named client. Pass `() => fetch` for the browser fetch implementation; the default name is `'default'`.     |
| `OidcClient.get(name?)`                                                            | Retrieve an existing client, or `null` if it has not been initialized.                                                        |
| `OidcClient.getOrThrow(name?)`                                                     | Retrieve an existing client, or throw on missing initialization.                                                              |
| `tryKeepExistingSessionAsync()`                                                    | Restore an existing session; returns whether it was kept.                                                                     |
| `loginAsync(callbackPath?, extras?, isSilentSignin?, scope?, silentLoginOnly?)`    | Start authentication. `callbackPath` is the application destination after the callback, not the registered `redirect_uri`.    |
| `loginCallbackAsync()`                                                             | Complete interactive authentication, start automatic renewal, and return `{ callbackPath }`.                                  |
| `silentLoginCallbackAsync()`                                                       | Complete the iframe silent-login callback.                                                                                    |
| `logoutAsync(callbackPathOrUrl?, extras?)`                                         | Clear the session, revoke configured tokens, and use the provider's logout endpoint when available.                           |
| `clearSessionAsync()`                                                              | Clear the local session without provider logout or token revocation.                                                          |
| `isLoggingOut`                                                                     | Indicates logout is in progress; avoid starting a competing login flow.                                                       |
| `renewTokensAsync(extras?, scope?)`                                                | Request token renewal.                                                                                                        |
| `renewTokensOrThrowAsync(extras?, scope?)`                                         | Request renewal with a rejected promise on failure.                                                                           |
| `getValidTokenAsync(waitMs?, numberWait?)`                                         | Wait for usable tokens; also supports on-demand renewal.                                                                      |
| `fetchWithTokens(fetch, demonstratingProofOfPossession?)`                          | Wrap fetch for protected API requests.                                                                                        |
| `userInfoAsync<T>(noCache?, demonstratingProofOfPossession?)`                      | Load user information, optionally bypassing the cache.                                                                        |
| `userInfo<T>()`                                                                    | Read cached user information.                                                                                                 |
| `tokens`, `configuration`                                                          | Inspect current session data and effective configuration. Tokens can contain worker placeholders; do not display or log them. |
| `subscribeEvents(handler)`                                                         | Subscribe to `(eventName, data)` and receive a subscription ID.                                                               |
| `removeEventSubscription(id)`                                                      | Remove an event subscription.                                                                                                 |
| `OidcClient.eventNames`                                                            | Discover supported event names.                                                                                               |
| `publishEvent(name, data)`                                                         | Publish an event to the client's subscribers.                                                                                 |
| `generateDemonstrationOfProofOfPossessionAsync(accessToken, url, method, extras?)` | Low-level proof generation; prefer the fetch wrapper for normal requests.                                                     |
| `signalServiceWorker(message, options?)`                                           | Send a typed worker-protocol message.                                                                                         |

You can inject a custom location adapter as the second argument to `getOrCreate`, using the exported `ILOidcLocation` interface and `OidcLocation` implementation.

## Errors and events

Known authentication, callback, renewal, and network failures use `OidcError`. Inspect stable `code` and `phase` fields rather than parsing messages. Other fields include `retryable`, optional `status`, `oauthError`, `oauthErrorDescription`, and `cause`.

```typescript
import { OidcError, OidcErrorCode } from '@axa-fr/oidc-client';

try {
  await oidcClient.renewTokensOrThrowAsync();
} catch (error) {
  if (error instanceof OidcError && error.code === OidcErrorCode.LOGIN_REQUIRED) {
    await oidcClient.loginAsync('/');
  } else {
    throw error;
  }
}
```

`retryable` means a retry without user interaction may succeed, not that one is always performed automatically. Network failures, HTTP 408/429/5xx responses, and DPoP nonce challenges can be retryable; `LOGIN_REQUIRED` needs an interactive login.

Non-throwing flows also expose errors through events. Refresh event payloads include an `error` field; user-info, logout, and protected API requests have dedicated error events. Log only selected diagnostic fields, not complete event payloads:

```typescript
const subscriptionId = oidcClient.subscribeEvents((name, data) => {
  const error = data instanceof OidcError ? data : data?.error;
  if (error instanceof OidcError) {
    console.warn(name, error.code, error.phase, error.status);
  }
});

// When the subscriber is no longer needed:
oidcClient.removeEventSubscription(subscriptionId);
```

### Token synchronization events

Use `OidcClient.eventNames` with `subscribeEvents` to observe synchronization, including checks that reuse valid tokens without a refresh request. Automatic renewal checks can emit these events approximately once per second; browser scheduling and the time spent synchronizing can delay them.

| Event                   | Payload                         | Meaning                                                                                                                                                                                    |
| ----------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `syncTokensAsync_begin` | `{}`                            | Synchronization is starting.                                                                                                                                                               |
| `syncTokensAsync_end`   | `{ status }`                    | Synchronization resolved; inspect `status` to determine the outcome.                                                                                                                       |
| `syncTokensAsync_error` | `{ message, error, exception }` | Synchronization threw. `message` is `'sync tokens error'`; `exception` is the original thrown value, and `error` is that same value only when it is an `OidcError`, otherwise `undefined`. |

One synchronization run emits a begin event followed by an end or error event. Internal refresh retries do not emit additional lifecycle pairs. When a cross-tab lock is needed but unavailable, `syncTokensAsync_lock_not_available` is emitted before synchronization begins and can repeat while waiting for the lock. The lifecycle events are emitted both with and without a lock.

An end event reports resolution, including the following outcomes:

| `status`         | Meaning                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'LOGGED_IN'`    | Tokens are valid, were refreshed, or were synchronized from another tab.                                                                                            |
| `'LOGGED'`       | Silent login supplied tokens.                                                                                                                                       |
| `'SESSION_LOST'` | Synchronization could not retain the session. Existing `refreshTokensAsync_error` events carry the renewal error.                                                   |
| `'LOGGED_OUT'`   | Synchronization detected logout or missing stored tokens.                                                                                                           |
| `'GIVE_UP'`      | Renewal was deferred, for example while offline in a hidden document or when waiting for an API request to trigger renewal. This does not establish token validity. |
| `null`           | There were no current tokens to synchronize.                                                                                                                        |

Resolved failures such as `'SESSION_LOST'` emit an end event rather than a synchronization error event. After an error event, the original synchronization exception is rethrown; no end event follows it.

These events cover synchronization itself. Initial worker setup and lock acquisition happen before the begin event; subsequent storage updates, session destruction, and timer scheduling happen after the end event. Failures in those steps are outside this event boundary, so an end event does not guarantee that the renewal call has finished successfully.

Keep subscribers lightweight and do not throw: subscriber exceptions propagate and can interrupt renewal. Log only selected diagnostic fields. The error payload contains the original exception, whose properties or cause may include sensitive data; do not log complete payloads, exceptions, or tokens.

```typescript
import { isOidcError, OidcClient } from '@axa-fr/oidc-client';

// Use an already initialized client.
const oidcClient = OidcClient.getOrThrow();
const subscriptionId = oidcClient.subscribeEvents((name, data) => {
  if (name === OidcClient.eventNames.syncTokensAsync_end) {
    console.debug(name, data.status);
  } else if (name === OidcClient.eventNames.syncTokensAsync_error) {
    if (isOidcError(data.error)) {
      console.warn(name, data.error.code, data.error.phase, data.error.status);
    } else {
      console.warn(name);
    }
  }
});

// When the subscriber is no longer needed:
oidcClient.removeEventSubscription(subscriptionId);
```

React applications can observe the same payloads with the provider's `onEvent(configurationName, eventName, data)` callback. See [React error handling](../react-oidc/README.md#errors-and-missing-providers) for its session-loss response.

### Missing or mismatched login state

`OidcStateError` extends `OidcError` and identifies callback-state failures:

- `OidcStateErrorCode.STATE_MISSING`: stored authorization state is missing.
- `OidcStateErrorCode.STATE_MISMATCH`: returned state does not match stored state.
- `OidcStateErrorCode.NONCE_MISSING`: stored nonce is missing.

Use `isOidcStateError(error)` and inspect `error.code`, especially for errors passed through silent-login handling. Storage clearing, eviction, and competing login attempts can cause these failures. Do not bypass state or nonce checks; offer a fresh login. During silent renewal, a missing nonce is reported through the session-lost flow.

## Named configurations and routing

Use distinct names for separate providers or sessions with different scopes:

```javascript
const paymentsClient = OidcClient.getOrCreate(() => fetch)(paymentsConfiguration, 'payments');
const existingClient = OidcClient.get('payments');
```

Each name reuses its initialized configuration. Give configurations distinct callback routes and matching keys in `OidcTrustedDomains.js`.

The library retains hash-route callback matching for legacy integrations. However, OAuth redirect URIs must not contain a fragment: use path-based callback URLs, as in the quick start, for new deployments. Existing hash-callback setups depend on provider-specific behavior and need matching application routing. Interactive and silent callback URLs must be different.

## Service-worker protocol

The worker's versioned `postMessage` protocol is documented in [`PROTOCOL.md`](../oidc-client-service-worker/PROTOCOL.md). Constants and helpers such as `PROTOCOL_VERSION`, `ServiceWorkerMessageType`, `TOKEN_PLACEHOLDERS`, and `buildSecuredTokenPlaceholder` are exported from `@axa-fr/oidc-client` and `@axa-fr/oidc-client-service-worker/protocol`.

```typescript
import { OidcClient, ServiceWorkerMessageType } from '@axa-fr/oidc-client';

const client = OidcClient.getOrThrow();
const result = await client.signalServiceWorker<{ state: string }>({
  type: ServiceWorkerMessageType.GET_STATE,
  configurationName: 'default',
  data: null,
});
```

This requires an active worker. See the protocol reference for payloads, timeouts, and compatibility guarantees; avoid logging protocol responses containing session state.

## Examples and further reading

- [Vanilla JavaScript demo](../../examples/oidc-client-demo/README.md) — complete application and local development instructions.
- [Vanilla JavaScript on GitHub Pages](../../examples/oidc-client-demo/README.md#github-pages) — path-based callbacks and worker scope.
- [React guide](../react-oidc/README.md) and [React demo](../../examples/react-oidc-demo/README.md).
- [FAQ and deployment guidance](../../FAQ.md).
- [Service-worker source and protocol](../oidc-client-service-worker/PROTOCOL.md).
- [Service-worker package guide](../oidc-client-service-worker/README.md).

The demos belong to the pnpm monorepo. Follow their READMEs rather than installing each workspace independently.

For source development, use the root [contributor commands](../../README.md#contribute)
and run `pnpm install --frozen-lockfile` at the repository root. The workspace
[TypeScript setup](../../CONTRIBUTING.md) provides `tsc` for the package build
and the compiler API for declaration generation. Keep Vitest and
`@vitest/coverage-v8` aligned. Run `pnpm audit --audit-level low` at the root
to include development dependencies.
