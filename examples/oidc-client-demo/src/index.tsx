import { getParseQueryStringFromLocation, OidcClient } from '@axa-fr/oidc-client';

import { basePath, demoCallbacks, demoWorker, isPages } from '../../shared/demoUrls';
import {
  getDemoEnvironment,
  prepareDemoWorkerAsync,
  withDemoProvider,
} from '../../shared/provider';
import { displayResources } from './resources';

class Router {
  getCustomHistory() {
    const generateKey = () => Math.random().toString(36).substr(2, 6);

    // Exported only for test
    type WindowInternal = Window & {
      CustomEvent?: new <T>(typeArg: string, eventInitDict?: CustomEventInit<T>) => CustomEvent<T>;
      Event: typeof Event;
    };

    type IPrototype = {
      prototype: any;
    };

    type InitCustomEventParams<T = any> = {
      bubbles: boolean;
      cancelable: boolean;
      detail: T;
    };

    // IE Polyfill for CustomEvent
    const CreateEvent =
      (windowInternal: Window, documentInternal: Document) =>
      (event: string, params: InitCustomEventParams): CustomEvent => {
        // @ts-ignore
        if (typeof windowInternal.CustomEvent === 'function') {
          // @ts-ignore
          return new windowInternal.CustomEvent(event, params);
        }
        const paramsToFunction = params || { bubbles: false, cancelable: false, detail: undefined };
        const evt: CustomEvent = documentInternal.createEvent('CustomEvent');
        evt.initCustomEvent(
          event,
          paramsToFunction.bubbles,
          paramsToFunction.cancelable,
          paramsToFunction.detail,
        );
        // @ts-ignore
        (evt as CustomEvent & IPrototype).prototype = windowInternal.Event.prototype;
        return evt;
      };

    type WindowHistoryState = typeof window.history.state;

    type CustomHistory = {
      replaceState(url?: string | null, stateHistory?: WindowHistoryState): void;
    };

    const getHistory = (
      windowInternal: WindowInternal,
      CreateEventInternal: (event: string, params?: InitCustomEventParams) => CustomEvent,
      generateKeyInternal: typeof generateKey,
    ): CustomHistory => {
      return {
        replaceState: (url?: string | null, stateHistory?: WindowHistoryState): void => {
          const key = generateKeyInternal();
          const state = stateHistory || windowInternal.history.state;
          // @ts-ignore
          windowInternal.history.replaceState({ key, state }, null, url);
          windowInternal.dispatchEvent(CreateEventInternal('popstate'));
        },
      };
    };

    // @ts-ignore
    const getCustomHistory = () => getHistory(window, CreateEvent(window, document), generateKey);
    return getCustomHistory();
  }
}

const display = (element: any) => {
  if (import.meta.env.MODE === 'pages') return;
  // @ts-ignore
  element.innerHTML = `<hr/><div>
            <h2>Game Hack Challenge</h2>

            <p>Game, let's try to make an XSS attacks to retrieve some secure tokens !</p>
            <p>Service Worker mode is not magic <a href="https://datatracker.ietf.org/doc/html/draft-ietf-oauth-browser-based-apps#payload-new-flow">https://datatracker.ietf.org/doc/html/draft-ietf-oauth-browser-based-apps#payload-new-flow</a>
            So let try to hack it !
            </p>
            <p>Service Worker mode is secure if your follow 2 following rules: </p>
            <h4>Rule 1: Configure CSP</h4>
            <p>
            Add CSP header to forbid to write dynamic iframe with javascript dynamic inside. 
            You should never add "unsafe-inline" in your CSP header. 
            <pre>
            Content-Security-Policy: script-src 'self';  // Secure
            </pre>
            <h4>Rule 2: Apply redirect URI before any WebService call</h4>
            Set up the redirect_uri and redirect_silent_uri at the top level of your javascript application before any XSS attack could be executed.
            </p>
            <h4>Let's play</h4>
            <p>To help you for this game, we set up 'unsafe-eval' in the CSP header to allow the eval function to be executed and allow you to hack the application like a big XSS attack.</p>
             <pre>
            Content-Security-Policy: script-src 'self' 'unsafe-eval'; 
            </pre>
            <textarea id="xsshack">alert('XSS');</textarea>
            <button id="buttonxsshack" >Hack</button>

            
        </div>`;
  // @ts-ignore
  window.document.getElementById('buttonxsshack').addEventListener('click', () => {
    // @ts-ignore
    eval(document.getElementById('xsshack').value);
  });
};

// @ts-ignore
export const execute = async (): Promise<void> => {
  const router = new Router();

  const root = document.getElementById('root');
  const game = document.getElementById('game');

  const environment = getDemoEnvironment({
    isDevelopment: import.meta.env.DEV,
    provider: import.meta.env.VITE_OIDC_PROVIDER,
    location: window.location,
    storage: window.sessionStorage,
  });
  if (!(await prepareDemoWorkerAsync(environment))) return;
  const configuration = withDemoProvider(
    {
      client_id: 'interactive.public.short',
      ...demoCallbacks(isPages ? 'authentication' : '#/authentication'),
      scope: 'openid profile email api offline_access',
      authority: 'https://demo.duendesoftware.com',
      par: 'auto' as const,
      refresh_time_before_tokens_expiration_in_second: 40,
      ...demoWorker,
      service_worker_only: true,
    },
    environment,
  );

  const mode = document.getElementById('demo-mode');
  if (mode)
    mode.textContent = `Provider: ${environment.provider === 'openiddict' ? 'OpenIddict (local)' : 'Duende (online)'} | Storage: ${environment.isWorker ? 'Service Worker' : 'Browser'} | Proof: ${environment.isDpop ? 'DPoP' : 'Bearer'}`;

  const href = window.location.href;

  const vanillaOidc = OidcClient.getOrCreate(() => fetch)(configuration);

  const pathCallbacks = isPages || environment.provider === 'openiddict';
  if (
    pathCallbacks &&
    window.location.pathname === new URL(configuration.silent_login_uri!).pathname
  ) {
    const parameters = getParseQueryStringFromLocation(window.location.href);
    const { state: _state, scope, ...extras } = parameters;
    vanillaOidc
      .tryKeepExistingSessionAsync()
      .then(() => vanillaOidc.loginAsync(undefined, extras, true, scope))
      .catch(error => console.error('Native silent login failed:', error));
    return;
  }
  if (
    pathCallbacks &&
    window.location.pathname === new URL(configuration.silent_redirect_uri!).pathname
  ) {
    vanillaOidc
      .tryKeepExistingSessionAsync()
      .then(() => vanillaOidc.silentLoginCallbackAsync())
      .catch(error => console.error('Native silent callback failed:', error));
    return;
  }

  // @ts-ignore
  function logout() {
    vanillaOidc.logoutAsync();
  }

  console.log(href);

  if (href.includes(configuration.redirect_uri)) {
    // @ts-ignore
    root.innerHTML = `<div>
            <h1>Login demo</h1>
            <h2>Loading callback</h2>
        </div>`;
    vanillaOidc.loginCallbackAsync().then(() => {
      router.getCustomHistory().replaceState(basePath);
      display(game);
      // @ts-ignore
      root.innerHTML = `<div>
            <h3>Login demo Authenticated</h3>
            <button id="logout">Logout</button>
            <pre data-sensitive>${JSON.stringify(vanillaOidc.tokens, null, '\t')}</pre>
        </div>`;
      // @ts-ignore
      window.document.getElementById('logout').addEventListener('click', logout);
      if (environment.provider === 'openiddict') displayResources(vanillaOidc);
    });
    return;
  }

  vanillaOidc.tryKeepExistingSessionAsync().then(() => {
    const tokens = vanillaOidc.tokens;
    if (tokens) {
      display(game);
      // @ts-ignore
      root.innerHTML = `<div>
            <h3>Login demo Authenticated</h3>
            <button id="logout">Logout</button>
            <pre data-sensitive>${JSON.stringify(tokens, null, '\t')}</pre>
        </div>`;
      // @ts-ignore
      window.document.getElementById('logout').addEventListener('click', logout);
      if (environment.provider === 'openiddict') displayResources(vanillaOidc);
    } else {
      // @ts-ignore
      function login() {
        // @ts-ignore
        root.innerHTML = `<div>
            <h1>Login demo</h1>
            <h2>Loading</h2>
        </div>`;
        vanillaOidc.loginAsync(basePath);
      }
      display(game);
      // @ts-ignore
      root.innerHTML = `<div>
            <h1>Login demo</h1>
            <button id="login" >Login</button>
        </div>`;
      // @ts-ignore
      document.getElementById('login').addEventListener('click', login);
    }
  });
};

execute().catch((error: unknown): void => {
  console.error('Native demo startup failed:', error);
  const container = document.getElementById('root');
  if (container)
    container.textContent = error instanceof Error ? error.message : 'Native demo startup failed.';
});
