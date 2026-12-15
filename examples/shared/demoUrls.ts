export const isPages = import.meta.env.MODE === 'pages';
export const basePath = import.meta.env.BASE_URL;

export const demoWorker = {
  service_worker_relative_url: basePath + 'OidcServiceWorker.js',
  service_worker_keep_alive_path: basePath,
};

// Pages serves a directory index at each callback. Avoid redirects during sign-in.
export const demoUrl = (path: string) =>
  window.location.origin + basePath + path + (isPages ? '/' : '');

export const demoCallbacks = (path = 'authentication') => ({
  redirect_uri: demoUrl(`${path}/callback`),
  silent_redirect_uri: demoUrl(`${path}/silent-callback`),
  silent_login_uri: demoUrl(`${path}/silent-login`),
});
