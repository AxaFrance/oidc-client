import { TokenAutomaticRenewMode, TokenRenewMode } from '@axa-fr/react-oidc';

import { demoCallbacks, demoUrl, demoWorker } from '../../shared/demoUrls';
import { getDemoEnvironment, withDemoProvider } from '../../shared/provider';

export const demoEnvironment = getDemoEnvironment({
  isDevelopment: import.meta.env.DEV,
  provider: import.meta.env.VITE_OIDC_PROVIDER,
  location: window.location,
  storage: window.sessionStorage,
});

export const configurationIdentityServer = withDemoProvider(
  {
    client_id: 'interactive.public.short',
    ...demoCallbacks(),
    scope: 'openid profile email api offline_access',
    authority: 'https://demo.duendesoftware.com',
    par: 'auto' as const,
    refresh_time_before_tokens_expiration_in_second: 40,
    token_renew_mode: TokenRenewMode.access_token_invalid,
    token_automatic_renew_mode: TokenAutomaticRenewMode.AutomaticBeforeTokenExpiration,
    ...demoWorker,
    service_worker_only: false,
  },
  demoEnvironment,
);

export const configurationIdentityServerWithHash = withDemoProvider(
  {
    client_id: 'interactive.public.short',
    redirect_uri: demoUrl('multi-auth/authentification') + '#authentication-callback',
    silent_redirect_uri: demoUrl('multi-auth/authentification') + '#authentication-silent-callback',
    silent_login_uri: demoUrl('multi-auth/authentification') + '#authentication-silent-login',
    scope: 'openid profile email api offline_access',
    authority: 'https://demo.duendesoftware.com',
    par: 'auto' as const,
    refresh_time_before_tokens_expiration_in_second: 10,
    ...demoWorker,
    service_worker_only: false,
  },
  demoEnvironment,
);

export const configurationIdentityServerWithoutDiscovery = withDemoProvider(
  {
    client_id: 'interactive.public.short',
    ...demoCallbacks(),
    scope: 'openid profile email api offline_access',
    authority: 'https://demo.duendesoftware.com',
    par: 'auto' as const,
    authority_configuration: {
      authorization_endpoint: 'https://demo.duendesoftware.com/connect/authorize',
      pushed_authorization_request_endpoint: 'https://demo.duendesoftware.com/connect/par',
      token_endpoint: 'https://demo.duendesoftware.com/connect/token',
      userinfo_endpoint: 'https://demo.duendesoftware.com/connect/userinfo',
      end_session_endpoint: 'https://demo.duendesoftware.com/connect/endsession',
      revocation_endpoint: 'https://demo.duendesoftware.com/connect/revocation',
      check_session_iframe: 'https://demo.duendesoftware.com/connect/checksession',
      issuer: 'https://demo.duendesoftware.com',
    },
    refresh_time_before_tokens_expiration_in_second: 10,
    ...demoWorker,
    service_worker_only: false,
  },
  demoEnvironment,
);

export const configurationGoogle = {
  client_id: '908893276222-f2drloh56ll0g99md38lv2k810d0nk0p.apps.googleusercontent.com',
  redirect_uri: demoUrl('multi-auth/callback-google'),
  silent_redirect_uri: demoUrl('multi-auth/silent-callback-google'),
  silent_login_uri: demoUrl('multi-auth/silent-google-login'),
  scope: 'openid profile email',
  authority: 'https://accounts.google.com/',
  par: 'auto' as const,
  ...demoWorker,
  service_worker_only: false,
  monitor_session: false,
};
