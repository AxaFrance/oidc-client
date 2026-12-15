# React OIDC demo

This Vite application demonstrates `@axa-fr/react-oidc` with React Router:
login and logout, protected components, authenticated requests, token renewal,
service worker options, and multiple named OIDC configurations.

This README is a walkthrough of the demo. For component and hook usage, see the
[React package documentation](../../packages/react-oidc/README.md).
For workspace requirements and the authentication flow, see the
[repository README](../../README.md).

## Run locally

Run these commands from the **repository root**, using the Node.js version required
by the [root package manifest](../../package.json):

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm build
pnpm demo:server
```

Keep the server running, then run `pnpm demo:react` in another terminal and open
`http://localhost:5173`. These local scripts require the .NET 10 SDK and fixed
registered ports; see the [OpenIddict fixture guide](../openiddict-server/README.md).
Local mode requires `localhost`; the unregistered `127.0.0.1` and `[::1]` aliases
are rejected.
The original package start script also refreshes the worker before starting Vite.
The `public` directory contains browser assets only; service-worker build
manifests and tooling configurations belong in the workspace package.
[`vite.config.js`](vite.config.js) does not fix a port; a busy port may cause Vite
to choose another. Register the actual browser origin with your identity provider.

## GitHub Pages

On pushes to `main`, the [Pages workflow](../../README.md#github-pages) publishes the
[React demo](https://axafrance.github.io/oidc-client/react/) under
`/oidc-client/react/`. The router, worker and OIDC return paths share this base.
The default login and silent callbacks end in `authentication/callback/` and
`authentication/silent-callback/`. Multi Auth uses
`multi-auth/authentification/callback/` and
`multi-auth/authentification/silent-callback/` for the standard configurations.
The Google example uses `multi-auth/callback-google/` and
`multi-auth/silent-callback-google/`. The legacy hash example adds its fragment
after `multi-auth/authentification/`.

The provider must accept the full URLs and browser origin. The Pages build
omits the JavaScript executor. Use local OpenIddict for the resource APIs.

## Configuration and callbacks

- [`src/configurations.ts`](src/configurations.ts) defines the default provider,
  a hash-routing variant, a configuration without discovery, and a Google example.
- [`src/App.tsx`](src/App.tsx) mounts the default `OidcProvider` and routes.
- [`src/MultiAuth.tsx`](src/MultiAuth.tsx) defines the named configurations used
  by the **Multi Auth** page.
- [`public/OidcTrustedDomains.js`](public/OidcTrustedDomains.js) defines service
  worker trust rules for each configuration name.

Development defaults to local OpenIddict. Production builds and
`VITE_OIDC_PROVIDER=duende` use the external
[Duende demo provider](https://demo.duendesoftware.com), client ID
`interactive.public.short`, and scopes `openid profile email api offline_access`.
Use the provider's published sign-in options. Its accounts, availability, and
registered redirect URLs are outside this repository's control.

The local **RFC 8707 resources** page exercises Orders and Inventory audiences,
shared refresh rotation, short-lived renewal, clearing and explicit errors.
Compare `?dpop=true&worker=on` with `?dpop=true&worker=off`; local modes persist
across redirects. The Google-labeled local entry is a synthetic public client.
Local hash-example callbacks are registered fragment-free paths. DPoP and session
monitoring use custom demo-only adapters, as documented in the fixture guide.
Changing `dpop` resets this tab's demo OIDC sessions, resource tokens and proof
keys and releases the demo worker before obtaining a fresh grant. The Alice
provider cookie is retained. Close other tabs of this demo before changing modes.

In online mode at the domain root, these suffixes are appended to `window.location.origin`.
For example, the default login callback is normally
`http://localhost:5173/authentication/callback`.

| Configuration                         | Login callback suffix                                  | Silent callback suffix                                        |
| ------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------- |
| Default                               | `/authentication/callback`                             | `/authentication/silent-callback`                             |
| Multi Auth, except the variants below | `/multi-auth/authentification/callback`                | `/multi-auth/authentification/silent-callback`                |
| `config_with_hash`                    | `/multi-auth/authentification#authentication-callback` | `/multi-auth/authentification#authentication-silent-callback` |
| Google                                | `/multi-auth/callback-google`                          | `/multi-auth/silent-callback-google`                          |

Local mode uses the same paths except for `config_with_hash`, whose callbacks
are `/multi-auth/authentification/hash-callback` and
`/multi-auth/authentification/hash-silent-callback`, without fragments.

The spelling `authentification` is intentional here: it matches the existing
source. The online hash variant also sets `silent_login_uri` to
`/multi-auth/authentification#authentication-silent-login`.
The variants with `without_silent_login` or `without_refresh_token_silent_login`
in their names disable the silent callback.

OAuth redirect URIs must not contain fragments. The hash variant is a legacy
demonstration and may be rejected by your provider; prefer registered path-based
callbacks for a new integration.

To use your own provider, register a **public browser client** supporting
Authorization Code with PKCE. Update the authority, client ID, allowed scopes,
exact redirect URLs, post-logout return URLs, and provider CORS settings for your
origin. Refresh-token, session-monitoring, PAR, and DPoP support depend on the
provider. Silent sign-in can be affected by browser restrictions on third-party
cookies.

The online Google example is not a ready-to-use registration: configure your own
provider-approved browser flow and allowed URLs. The local Google-labeled example
uses the synthetic fixture client instead. Never ship a confidential client secret
in browser code.

## What to try

| Page or control              | What it demonstrates                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Home**                     | Login returning to `/profile`, several logout options, manual token renewal, and navigation without forcing login. |
| **Profile**                  | Authentication state, token information, and user information.                                                     |
| **Secure Profile Component** | Protecting content with `OidcSecure`.                                                                              |
| **Secure Profile Hoc**       | Protecting content with `withOidcSecure`.                                                                          |
| **Secure User Fetch Hoc**    | Calling the provider's user-info endpoint through `withOidcFetch`.                                                 |
| **Secure User Fetch Hook**   | The same request through `useOidcFetch`.                                                                           |
| **Multi Auth**               | Switching between named configurations and observing their independent authentication state.                       |
| **RFC 8707 resources** | Calling two APIs with isolated audiences, renewing and clearing entries, and rejecting wrong targets. |

Start with **Login** on Home, inspect Profile, and then try a protected page after
logging out. Return to Home to renew tokens manually. The **Default configuration
Events** panel shows lifecycle events; Multi Auth adds a panel for its selected
configuration.

In Multi Auth, compare configurations with and without refresh tokens or silent
sign-in, then explore session monitoring, hash callbacks, token visibility,
separate OIDC/API trust rules, DPoP, and multi-tab login. The selected configuration
name is kept in session storage. Some examples need provider-side setup; the
separate-domain example includes an API placeholder rather than a working API.
The fetch demonstrations derive userinfo from the selected authority and opt in
to DPoP in local DPoP mode. Online separate-domain placeholders are unchanged;
the local worker allows only the registered userinfo and API paths.

### Local silent login and DPoP

1. Open `/multi-auth`, select `config_classic`, and use **Login** to sign in as Alice.
2. Select another configuration with silent callbacks, or keep the current one,
   and click **Silent Login**. The main page stays in place and the iframe reuses
   Alice's provider session, including when worker tokens have already been restored.
3. Select `config_with_dpop` and use **Silent Login**, then **Call both APIs**.
   Both results must report `tokenType: "DPoP"`. **Selected configuration proof**
   reflects the named configuration; the top mode banner describes the default.
   Use `?dpop=true&worker=on` or `?dpop=true&worker=off` to enable DPoP globally.

Silent Login uses the selected configuration's complete scopes and resources.
Do not narrow its scope to `openid profile email` while still requesting Orders
and Inventory: OpenIddict requires the corresponding API read scopes and
otherwise rejects the request with `invalid_scope`. A missing provider session
reports `login_required` on the page; use interactive Login rather than retrying
silently. Configurations that deliberately disable silent callbacks do not show
the button. Close other demo tabs before changing storage modes.

## Service worker behavior

The online default configuration enables `OidcServiceWorker.js` under the demo base path and sets
`service_worker_only: false`, allowing fallback when the worker cannot be used.
Local mode defaults to `worker=on` and requires worker support instead of falling
back. Selecting `worker=off` uses browser storage; startup first unregisters the
demo's OIDC worker and reloads if that worker still controls the page. Unrelated
worker registrations are preserved.

Close other tabs of this demo before switching storage modes, since worker
registration is origin-wide. Tokens are not migrated between modes. Use HTTPS
or localhost for worker support, and review the active mode in browser developer
tools instead of assuming tokens are always hidden.

In worker mode, access and refresh tokens normally remain in the worker, while
the page receives placeholders. The `config_show_access_token` trust rule
deliberately exposes the access token. Changing providers or API destinations also
requires updating the matching trust rules; do not solve trust errors by allowing
all destinations. See the
[service worker documentation](../../packages/oidc-client-service-worker/README.md).

## Educational code, not a production template

The **Execute your JavaScript Code** panel in
[`src/CodeExecutor.tsx`](src/CodeExecutor.tsx) uses `eval`. It intentionally runs
code in the page's context; use only code you understand with test accounts.

Do not deploy that executor or copy permissive CSP settings, token displays, or
debug logging into a production application. Service worker token isolation is
not a complete defense against XSS: malicious page code can still make
authenticated requests.
