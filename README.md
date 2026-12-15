# OIDC Client

[![Continuous Integration](https://github.com/AxaFrance/oidc-client/actions/workflows/npm-publish.yml/badge.svg)](https://github.com/AxaFrance/oidc-client/actions/workflows/npm-publish.yml)
[![npm version](https://img.shields.io/npm/v/@axa-fr/oidc-client)](https://www.npmjs.com/package/@axa-fr/oidc-client)
[![npm version](https://img.shields.io/npm/v/@axa-fr/react-oidc)](https://www.npmjs.com/package/@axa-fr/react-oidc)

Add OpenID Connect (OIDC) sign-in to browser applications using the OAuth 2.0
Authorization Code flow with PKCE. Use the framework-independent client directly,
or the React components and hooks.

- [Choose a package](#choose-a-package)
- [Getting started](#getting-started)
- [How it works](#how-it-works)
- [Multiple APIs and resource indicators](#multiple-apis-and-resource-indicators)
- [Security and deployment](#security-and-deployment)
- [Run the demos](#run-the-demos)
- [FAQ](#faq)
- [Migrations](#migrations)
- [Contribute](#contribute)

## Choose a package

| Package                              | Use it for                                                                            | Documentation                                                                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@axa-fr/oidc-client`                | Browser applications using any JavaScript framework, or no framework                  | [Installation, configuration, and API](./packages/oidc-client/README.md)                                                                          |
| `@axa-fr/react-oidc`                 | React providers, protected components, authentication hooks, and authenticated fetch  | [React quick start and recipes](./packages/react-oidc/README.md)                                                                                  |
| `@axa-fr/oidc-client-service-worker` | The worker used by both clients to isolate tokens and attach them to trusted requests | [Setup and deployment](./packages/oidc-client-service-worker/README.md) · [Protocol reference](./packages/oidc-client-service-worker/PROTOCOL.md) |

Most applications install only one of the first two packages. The service worker
is included as a dependency; it does not replace the browser client.

Features include automatic token renewal, named configurations for multiple
providers or scopes, optional service-worker token isolation, and support for
[DPoP](https://www.rfc-editor.org/rfc/rfc9449.html) and
[Pushed Authorization Requests (PAR)](./packages/oidc-client/README.md#pushed-authorization-requests-par)
when supported by your authorization server.

Authenticated fetch binds DPoP proofs to the HTTP method and absolute request
URI, with the query and fragment omitted from the proof. See the
[FAQ on DPoP target mismatches](./FAQ.md#why-does-my-api-reject-the-dpop-target-uri).

## Getting started

1. Register a **public browser client** with your OIDC provider. Enable the
   Authorization Code flow with PKCE and register your exact callback and
   post-logout URLs. Do not put a client secret in browser code.
2. Install the package for your application:

   ```sh
   # Framework-independent applications
   npm install @axa-fr/oidc-client

   # React applications — choose this instead
   npm install @axa-fr/react-oidc
   ```

3. Follow the [vanilla JavaScript quick start](./packages/oidc-client/README.md#getting-started)
   or the [React quick start](./packages/react-oidc/README.md#getting-started).
   Set your provider's `authority`, `client_id`, `redirect_uri`, and `scope`.
4. Choose whether to use the service worker. Its setup requires serving
   `OidcServiceWorker.js` and configuring `OidcTrustedDomains.js`; installing the
   npm package alone is not sufficient.

Your provider must allow requests from your application origin to the endpoints
the browser calls, including the token endpoint. Request `offline_access` only
when your provider and client registration support refresh tokens.

## How it works

The client creates a PKCE challenge, redirects the browser to the provider, and
exchanges the returned authorization code for tokens. In service-worker mode,
the worker intercepts the token exchange and authenticated API requests:

```mermaid
sequenceDiagram
    actor User
    participant App as Browser application
    participant Worker as OIDC service worker
    participant Provider as OIDC provider
    participant API as Trusted API
    User->>App: Select sign in
    App->>Provider: Authorization request with PKCE challenge
    Provider->>User: Authenticate and request consent
    Provider-->>App: Redirect to callback with authorization code
    App->>Worker: Exchange code with PKCE verifier
    Worker->>Provider: Token request
    Provider-->>Worker: Tokens
    Worker-->>App: Token metadata and secured placeholders
    App->>Worker: Request to a configured trusted API
    Worker->>API: Request with access token
    API-->>App: API response
```

With the default token-hiding settings, the real access and refresh tokens stay
in the worker; the application receives placeholders instead. Without the worker,
the client manages tokens in browser storage and the authenticated fetch wrapper
adds the access token to API requests.

With `token_renew_mode: 'access_token_invalid'`, a refresh can succeed after
the previous ID token expires if the provider omits a new one. The client
retains the original identity claims and their expiry. See the
[refresh troubleshooting guide](./FAQ.md#why-do-i-see-two-refresh-requests-in-worker-mode).

Routine service-worker synchronization checks for script updates at most once
per hour per registration within a page. Cold starts and version-mismatch
recovery still check for updates. See the [worker update FAQ](./FAQ.md#why-do-i-see-service-worker-script-update-requests).

Session restoration tolerates missing or malformed saved login parameters in
both storage modes and waits for expired tokens to be renewed before reporting
success. Await restoration before reading tokens or starting authenticated work.
Failed restoration clears page tokens and stops renewal and
session monitoring before worker cleanup. See [session restoration](./packages/oidc-client/README.md#session-restoration)
for retry behavior and cleanup limitations.

The React `renewTokens()` hook returns null token fields when core
renewal produces no tokens, and authentication state follows current tokens on
renewal/error events. See the [React hook guide](./packages/react-oidc/README.md).

Observe renewal checks through `subscribeEvents` in the core client or `onEvent`
in React. The [token synchronization events guide](./packages/oidc-client/README.md#token-synchronization-events)
explains their payloads and timing: an `_end` event can also report session loss
or deferred renewal, and does not guarantee that tokens were refreshed.

## Multiple APIs and resource indicators

[RFC 8707 Resource Indicators](https://www.rfc-editor.org/rfc/rfc8707.html)
let one OIDC session acquire separate access tokens for explicitly configured
APIs. Configure `resources` with permitted API URL prefixes and, for JWT access
tokens, the provider's audience values. `resource` selects the resource or
resources included in the initial authorization grant.

```javascript
// After signing in with the multi-API configuration linked below:
const ordersFetch = oidcClient.fetchForResource('https://orders.example.com', fetch);
const inventoryFetch = oidcClient.fetchForResource('https://inventory.example.com', fetch);
const [orders, inventory] = await Promise.all([
  ordersFetch('https://orders.example.com/v1/orders'),
  inventoryFetch('https://inventory.example.com/v1/items'),
]);
if (!orders.ok || !inventory.ok) throw new Error('A protected API request failed.');
```

See the [complete multi-API configuration and lifecycle example](./packages/oidc-client/README.md#resource-indicators-and-multiple-apis)
and [React resource hooks](./packages/react-oidc/README.md#resource-aware-api-hooks).
Resource caches do not overwrite the default or sibling access tokens.
Resource fetch rejects destinations outside its mappings and automatic
redirects; a configured worker additionally enforces its trusted-domain rules.
Use explicit resource selection for resource-managed API origins, including with
`fetchWithTokens()`. Existing configurations without `resources` keep their
current fetch behavior.
Without a resource registry, callbacks and local session clearing continue to
honor custom storage without adding native `sessionStorage` access. Explicit
iframe-only login retains its fulfilled error-result convention; check the
returned value for `Error`. The new resource-acquisition methods reject on failure.

Default-token renewal keeps its own entry even with a single configured resource.
Restoring persisted resource tokens notifies subscribers, while resource clearing
also invalidates in-flight cache lookups. Concurrent login calls share one
authorization transaction while resource state is cleared.

Providers must honor resource indicators. The client checks configured JWT
audiences but cannot inspect opaque-token audiences. Unsupported targets,
missing silent-login setup, login/consent requirements, and incompatible
workers produce errors rather than a different-resource token fallback.
Short-lived resource tokens cap the renewal margin at half their lifetime.
Additional authorization requires a fresh ID token for the same user; resource
refresh grants may omit ID tokens.

## Security and deployment

- **Service-worker isolation is not an XSS or CSRF prevention mechanism.** Malicious
  code running in the application can still make requests on the user's behalf.
  Apply a restrictive Content Security Policy and normal input/output protections.
- Use HTTPS in production. Service workers require a secure context; localhost
  is suitable for development.
- Restrict `OidcTrustedDomains.js` to the provider endpoints and API URLs that
  should receive tokens. If your app never calls UserInfo, the worker can
  [ignore the discovered UserInfo endpoint](./packages/oidc-client-service-worker/README.md#trusted-domains)
  with `ignoreUserInfoEndpoint: true`.
- Keep `OidcServiceWorker.js` aligned with the installed library version using the
  copy command and `postinstall` instructions in the package guides.
- Decide explicitly whether to permit fallback to browser storage or require the
  worker with `service_worker_only: true`. Browser storage is accessible to
  same-origin JavaScript.
- Configure your host to serve the application at callback URLs. If you enable
  silent sign-in, use a separate silent callback URL and account for browser
  restrictions on third-party cookies.
- Protect APIs on the server: a client-side route guard is not an authorization
  boundary.

See the [FAQ](./FAQ.md) for deployment and security considerations.

## Run the demos

Local development now defaults to the [OpenIddict .NET fixture](./examples/openiddict-server/README.md).
Install the .NET 10 SDK with runtime 10.0.16 or a later 10.0 patch.
Run `pnpm install --frozen-lockfile` and `pnpm build` from the repository root.
Then run `pnpm demo:server`, `pnpm demo:react`, and `pnpm demo:native`
in separate terminals. Use React at `http://localhost:5173/resources` and native
at `http://localhost:5174/` to test two isolated RFC 8707 API audiences.
Append `?dpop=true&worker=on` or `?dpop=true&worker=off` to compare DPoP modes.
Use the registered `localhost` origins, not `127.0.0.1` or `[::1]`.
Switching to browser storage removes the demo's OIDC worker and reloads before
authentication starts. Close other tabs of the same demo when switching modes;
worker registrations are origin-wide and tokens are not migrated between modes.
Changing `dpop` clears this tab's demo OIDC sessions, resource tokens and proof
keys, and releases the demo worker before obtaining a grant in the selected
proof mode. The Alice provider session is retained.

On React's `/multi-auth` page, sign in as Alice once, then use **Silent Login**
with a configuration that enables silent callbacks. It reuses the provider
session and the selected configuration's scopes/resources without navigating
the main page. Select `config_with_dpop` to use DPoP for that named configuration;
its **Selected configuration proof** label is independent of the default
configuration's mode banner. Missing provider sessions report `login_required`.

Production builds retain Duende. Set `VITE_OIDC_PROVIDER=duende` to use Duende
in development. The fixture's DPoP and session-monitoring adapters are custom
demo-only integrations, not native OpenIddict features or production security.
See the fixture guide for registered origins, callback differences, provider
limitations and the credential-masked [browser evidence](./examples/e2e/screenshots/).

The local-demo Actions workflow checks the built packages' public types, both
demo production builds, .NET tests and Chromium end-to-end scenarios.

### GitHub Pages

The [Pages workflow](./.github/workflows/pages.yml) builds and tests both Vite
demos on pull requests to `main`. Pushes to `main` publish them together at
[the project site](https://axafrance.github.io/oidc-client/) with separate
[React](https://axafrance.github.io/oidc-client/react/) and
[vanilla JavaScript](https://axafrance.github.io/oidc-client/vanilla/) paths.
For the first deployment, select **GitHub Actions** in **Settings → Pages →
Build and deployment → Source**. You can also run the workflow manually on `main`.

Pages serves static files. Sign-in depends on Duende accepting the new origin
and exact callback URLs. See the [Pages FAQ](./FAQ.md#how-do-i-check-the-github-pages-demos)
for local verification and provider requirements. The existing Azure
[React](https://black-rock-0dc6b0d03.1.azurestaticapps.net/) and
[vanilla](https://icy-glacier-004ab4303.2.azurestaticapps.net/) deployments are independent.

### Local setup

To run locally, use a Node.js version supported by the root
[`package.json`](./package.json) and its pinned pnpm version. From the repository
root:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm build
```

Start `pnpm demo:server` for the Vite demos, then choose one command, also from
the repository root:

| Demo                      | Command                                      | Guide                                                                                                          |
| ------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Vanilla JavaScript (Vite) | `pnpm demo:native` | [Callbacks, session restoration, and token isolation](./examples/oidc-client-demo/README.md)                   |
| React (Vite)              | `pnpm demo:react`  | [Hooks, protected components, API requests, and multiple configurations](./examples/react-oidc-demo/README.md) |
| Next.js (Pages Router)    | `pnpm --dir examples/nextjs-demo dev`        | [Browser authentication and custom history integration](./examples/nextjs-demo/README.md)                      |

The Vite demo commands require the registered ports: React uses
`http://localhost:5173` and native uses `http://localhost:5174`.
The Next.js demo retains its external provider and uses `http://localhost:3001`.
When using an external provider, register the actual origin and callback URLs
before testing sign-in; its availability and registrations are outside this
repository's control.

## FAQ

Start with the [FAQ](./FAQ.md) for common integration questions, then consult the
package guides for configuration and error handling. To report a problem, open an
[issue](https://github.com/AxaFrance/oidc-client/issues) with a minimal reproduction,
browser and package versions, and sanitized configuration. Never include tokens
or credentials.

## Migrations

- [v3 to v4](./MIGRATION_GUIDE_V3_TO_V4.md)
- [v3 to v5](./MIGRATION_GUIDE_V3_TO_V5.md)
- [v4 to v5](./MIGRATION_GUIDE_V4_TO_V5.md)
- [v5 to v6](./MIGRATION_GUIDE_V5_TO_V6.md)
- [v6 to v7](./MIGRATION_GUIDE_V6_TO_V7.md)

## Contribute

Read the [contribution guide](./CONTRIBUTING.md) and
[code of conduct](./CODE_OF_CONDUCT.md). The workspace contains the client, React
bindings, service worker, and demo applications.

Dependency updates must include the affected workspace manifests and
`pnpm-lock.yaml`. CI reads the pinned pnpm version (12.29.0) from the root
`packageManager` field. If Corepack cannot find `pnpm.cjs`, see the
[setup FAQ](./FAQ.md#why-does-ci-fail-to-locate-pnpm-during-node-setup).
Keep Vitest and `@vitest/coverage-v8` on matching versions and respect pnpm's
release-age policy. The publishing workflow pins npm 12.2.3 for trusted publishing.

Run `pnpm audit --audit-level low` to check all workspace dependencies, including
development and optional dependencies. CI runs the same audit without ignored
advisories. A clean audit covers only the advisories known to the registry.
The .NET fixture audits direct and transitive NuGet dependencies during restore,
with audit warnings treated as errors. Its Microsoft dependencies stay on the
latest .NET 10 patch line. See the [fixture guide](./examples/openiddict-server/README.md)
for the runtime and package requirements.

GitHub Actions installs Node.js before pnpm. The Node setup steps disable
automatic package-manager caching (`package-manager-cache: false`) so they do
not try to invoke pnpm before it is installed. Workflow actions are pinned to
commit hashes, with release versions in comments.

[Dependabot](./.github/dependabot.yml) groups eligible security fixes separately
for the pnpm workspace, NuGet and GitHub Actions. Scheduled version PRs are
disabled. See the [dependency FAQ](./FAQ.md#how-are-dependency-vulnerabilities-checked).

Before submitting or updating any pull request, all of these checks must pass,
including for documentation-only changes. Run them sequentially so the tests
use completed build artifacts:

```sh
pnpm lint-fix
pnpm lint
pnpm build
pnpm test:ci
pnpm test:e2e
```

The E2E suite requires the .NET 10 SDK and Playwright Chromium
(`pnpm exec playwright install chromium`). It starts its own local demo servers;
stop manually started instances first. See the [local fixture verification guide](./examples/openiddict-server/README.md#verification-and-evidence).
