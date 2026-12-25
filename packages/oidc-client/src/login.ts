import { generateRandom } from './crypto.js';
import { eventNames } from './events.js';
import { initSession } from './initSession.js';
import { initWorkerAsync } from './initWorker.js';
import { generateJwkAsync, generateJwtDemonstratingProofOfPossessionAsync } from './jwt';
import { ILOidcLocation } from './location';
import Oidc from './oidc';
import {
  createNetworkError,
  createOAuthError,
  isNetworkErrorCause,
  isOidcError,
  isRetryableHttpStatus,
  OidcError,
  OidcErrorCode,
} from './oidcError.js';
import { OidcStateError, OidcStateErrorCode } from './oidcStateError.js';
import { isTokensOidcValid } from './parseTokens.js';
import {
  PushedAuthorizationRequestError,
  PushedAuthorizationRequestErrorCode,
} from './pushedAuthorizationRequestError.js';
import { performAuthorizationRequestAsync, performFirstTokenRequestAsync } from './requests.js';
import {
  applyResourceParameters,
  rememberResourceTransaction,
  RESOURCE_LOGIN_PARAMETER,
  resourceContextName,
} from './resourceParameters';
import { getParseQueryStringFromLocation } from './route-utils.js';
import { Fetch, OidcConfiguration, StringMap } from './types.js';
import { clearUserInfoCache } from './user.js';

export type InitAsyncFunction = (authority: string, authorityConfiguration: any) => Promise<any>;

export const defaultLoginAsync =
  (
    configurationName: string,
    configuration: OidcConfiguration,
    publishEvent: (string, any) => void,
    initAsync: InitAsyncFunction,
    oidcLocation: ILOidcLocation,
    getFetch: () => Fetch = () => window.fetch,
  ) =>
  (
    callbackPath: string = undefined,
    extras: StringMap = null,
    isSilentSignin = false,
    scope: string = undefined,
  ): Promise<unknown> => {
    const originExtras = extras;
    extras = { ...extras };
    const resource = extras[RESOURCE_LOGIN_PARAMETER];
    delete extras[RESOURCE_LOGIN_PARAMETER];
    const contextName = resourceContextName(configurationName, resource);
    const loginLocalAsync = async () => {
      const url = callbackPath || oidcLocation.getPath();

      if (!('state' in extras)) {
        extras.state = generateRandom(16);
      }
      if (resource !== undefined)
        rememberResourceTransaction(configurationName, extras.state, resource);

      publishEvent(eventNames.loginAsync_begin, {});
      if (extras) {
        for (const key of Object.keys(extras)) {
          if (key.endsWith(':token_request')) {
            delete extras[key];
          }
        }
      }
      try {
        const redirectUri = isSilentSignin
          ? configuration.silent_redirect_uri
          : configuration.redirect_uri;
        if (!scope) {
          scope = configuration.scope;
        }

        const extraFinal = applyResourceParameters(
          !configuration.extras ? extras : { ...configuration.extras, ...extras },
          configuration,
          resource,
        );
        if (typeof extraFinal.scope === 'string') scope = extraFinal.scope;
        if (!extraFinal.nonce) {
          extraFinal.nonce = generateRandom(12);
        }
        const nonce = { nonce: extraFinal.nonce };
        const serviceWorker = await initWorkerAsync(configuration, contextName);
        const oidcServerConfiguration = await initAsync(
          configuration.authority,
          configuration.authority_configuration,
        );
        let storage;
        if (serviceWorker) {
          serviceWorker.setLoginParams({
            callbackPath: url,
            extras: originExtras,
            scope,
            resource,
          });
          await serviceWorker.initAsync(oidcServerConfiguration, 'loginAsync', {
            ...configuration,
            scope,
          });
          await serviceWorker.setNonceAsync(nonce);
          serviceWorker.startKeepAliveServiceWorker();
          storage = serviceWorker;
        } else {
          const session = initSession(
            contextName,
            configuration.storage ?? sessionStorage,
            configuration.login_state_storage ?? configuration.storage ?? sessionStorage,
          );
          session.setLoginParams({ callbackPath: url, extras: originExtras, scope, resource });
          await session.setNonceAsync(nonce);
          storage = session;
        }

        // @ts-ignore
        const extraInternal = {
          client_id: configuration.client_id,
          redirect_uri: redirectUri,
          scope,
          response_type: 'code',
          ...extraFinal,
        };

        const parMode = configuration.par ?? 'disabled';
        const pushedAuthorizationRequestEndpoint =
          oidcServerConfiguration.pushedAuthorizationRequestEndpoint;
        const serverRequiresPar = oidcServerConfiguration.requirePushedAuthorizationRequests;
        if (
          !pushedAuthorizationRequestEndpoint &&
          (parMode === 'required' || (parMode === 'auto' && serverRequiresPar))
        ) {
          throw new PushedAuthorizationRequestError(
            PushedAuthorizationRequestErrorCode.ENDPOINT_UNAVAILABLE,
            'Pushed Authorization Requests are required, but the authorization server metadata does not provide a pushed_authorization_request_endpoint.',
          );
        }

        const pushedAuthorizationRequest =
          parMode !== 'disabled' && pushedAuthorizationRequestEndpoint
            ? {
                endpoint: pushedAuthorizationRequestEndpoint,
                fetch: getFetch(),
                timeoutMs: configuration.par_request_timeout,
              }
            : undefined;

        await performAuthorizationRequestAsync(storage, oidcLocation)(
          oidcServerConfiguration.authorizationEndpoint,
          extraInternal,
          pushedAuthorizationRequest,
        );
      } catch (exception) {
        const error = isNetworkErrorCause(exception)
          ? createNetworkError(exception, 'login')
          : exception;
        publishEvent(eventNames.loginAsync_error, error);
        throw error;
      }
    };
    return loginLocalAsync();
  };

export const loginCallbackAsync =
  (oidc: Oidc) =>
  async (isSilentSignin = false, resource?: string) => {
    try {
      oidc.publishEvent(eventNames.loginCallbackAsync_begin, {});
      const configuration = oidc.configuration;
      const contextName = resourceContextName(oidc.configurationName, resource);
      const clientId = configuration.client_id;
      const redirectUri = isSilentSignin
        ? configuration.silent_redirect_uri
        : configuration.redirect_uri;
      const authority = configuration.authority;
      const tokenRequestTimeout = configuration.token_request_timeout;
      const oidcServerConfiguration = await oidc.initAsync(
        authority,
        configuration.authority_configuration,
      );
      const href = oidc.location.getCurrentHref();
      const queryParams = getParseQueryStringFromLocation(href);
      const sessionState = queryParams.session_state;
      const serviceWorker = await initWorkerAsync(configuration, contextName);
      let storage;
      let nonceData;
      let getLoginParams;
      let state;
      if (serviceWorker) {
        await serviceWorker.initAsync(oidcServerConfiguration, 'loginCallbackAsync', configuration);
        await serviceWorker.setSessionStateAsync(sessionState);
        nonceData = await serviceWorker.getNonceAsync();
        getLoginParams = serviceWorker.getLoginParams();
        state = await serviceWorker.getStateAsync();
        serviceWorker.startKeepAliveServiceWorker();
        storage = serviceWorker;
      } else {
        const session = initSession(
          contextName,
          configuration.storage ?? sessionStorage,
          configuration.login_state_storage ?? configuration.storage ?? sessionStorage,
        );
        await session.setSessionStateAsync(sessionState);
        nonceData = await session.getNonceAsync();
        getLoginParams = session.getLoginParams();
        state = await session.getStateAsync();
        storage = session;
      }

      if (queryParams.error || queryParams.error_description) {
        throw createOAuthError(
          queryParams.error,
          queryParams.error_description,
          `Error from OIDC server: ${queryParams.error} - ${queryParams.error_description}`,
          isSilentSignin ? 'refresh' : 'callback',
        );
      }

      if (queryParams.iss && queryParams.iss !== oidcServerConfiguration.issuer) {
        console.error();
        throw new Error(
          `Issuer not valid (expected: ${oidcServerConfiguration.issuer}, received: ${queryParams.iss})`,
        );
      }
      // Surface missing / mismatched login state as a typed, identifiable error
      // rather than a generic TypeError when later dereferencing nonceData.nonce.
      // See https://github.com/AxaFrance/oidc-client/issues/1678
      if (queryParams.state) {
        if (!state) {
          throw new OidcStateError(
            OidcStateErrorCode.STATE_MISSING,
            'OIDC state is missing from storage. The login state may have been cleared between the authorization redirect and the callback (e.g., private browsing, storage cleared, or browser eviction).',
            isSilentSignin ? 'refresh' : 'callback',
          );
        }
        if (queryParams.state !== state) {
          throw new OidcStateError(
            OidcStateErrorCode.STATE_MISMATCH,
            `OIDC state does not match the stored one (expected: ${state}, received: ${queryParams.state}).`,
            isSilentSignin ? 'refresh' : 'callback',
          );
        }
      }
      if (!nonceData || !nonceData.nonce) {
        throw new OidcStateError(
          OidcStateErrorCode.NONCE_MISSING,
          'OIDC nonce is missing from storage. The login state may have been cleared between the authorization redirect and the callback (e.g., private browsing, storage cleared, or browser eviction).',
          isSilentSignin ? 'refresh' : 'callback',
        );
      }

      const data = applyResourceParameters(
        {
          code: queryParams.code,
          grant_type: 'authorization_code',
          client_id: configuration.client_id,
          redirect_uri: redirectUri,
        },
        configuration,
        resource,
      );

      const extras = {};
      // @ts-ignore
      if (configuration.token_request_extras) {
        for (const [key, value] of Object.entries(configuration.token_request_extras)) {
          extras[key] = value;
        }
      }
      if (getLoginParams?.extras) {
        for (const [key, value] of Object.entries(getLoginParams.extras)) {
          if (key.endsWith(':token_request')) {
            extras[key.replace(':token_request', '')] = value;
          }
        }
      }

      const url = oidcServerConfiguration.tokenEndpoint;
      const headersExtras = {};
      let demonstratingProofOfPossessionJwk;
      if (configuration.demonstrating_proof_of_possession) {
        if (serviceWorker) {
          headersExtras['DPoP'] = `DPOP_SECURED_BY_OIDC_SERVICE_WORKER_${contextName}`;
        } else {
          demonstratingProofOfPossessionJwk =
            resource === undefined
              ? await generateJwkAsync(window)(
                  configuration.demonstrating_proof_of_possession_configuration
                    .generateKeyAlgorithm,
                )
              : await initSession(
                  oidc.configurationName,
                  configuration.storage,
                ).getDemonstratingProofOfPossessionJwkAsync();
          if (!demonstratingProofOfPossessionJwk) {
            throw new OidcError(
              OidcErrorCode.RESOURCE_TOKEN_UNAVAILABLE,
              'The original OIDC DPoP key is unavailable.',
              { phase: 'callback', retryable: false },
            );
          }
          const session = initSession(
            contextName,
            configuration.storage,
            configuration.login_state_storage ?? configuration.storage,
          );
          await session.setDemonstratingProofOfPossessionJwkAsync(
            demonstratingProofOfPossessionJwk,
          );
          headersExtras['DPoP'] = await generateJwtDemonstratingProofOfPossessionAsync(window)(
            configuration.demonstrating_proof_of_possession_configuration,
          )(demonstratingProofOfPossessionJwk, 'POST', url);
        }
      }

      const tokenParameters = applyResourceParameters(
        { ...data, ...extras },
        configuration,
        resource,
      );
      let tokenResponse = await performFirstTokenRequestAsync(storage)(
        url,
        tokenParameters,
        headersExtras,
        oidc.configuration.token_renew_mode,
        tokenRequestTimeout,
        configuration.demonstrating_proof_of_possession,
      );

      if (
        !tokenResponse.success &&
        tokenResponse.oauthError === 'use_dpop_nonce' &&
        tokenResponse.demonstratingProofOfPossessionNonce &&
        configuration.demonstrating_proof_of_possession
      ) {
        await storage.setDemonstratingProofOfPossessionNonce(
          tokenResponse.demonstratingProofOfPossessionNonce,
        );
        if (!serviceWorker) {
          headersExtras['DPoP'] = await generateJwtDemonstratingProofOfPossessionAsync(window)(
            configuration.demonstrating_proof_of_possession_configuration,
          )(demonstratingProofOfPossessionJwk, 'POST', url, {
            nonce: tokenResponse.demonstratingProofOfPossessionNonce,
          });
        }
        tokenResponse = await performFirstTokenRequestAsync(storage)(
          url,
          tokenParameters,
          headersExtras,
          oidc.configuration.token_renew_mode,
          tokenRequestTimeout,
        );
      } else if (!tokenResponse.success && configuration.demonstrating_proof_of_possession) {
        await Promise.all([storage.setCodeVerifierAsync(null), storage.setStateAsync(null)]);
      }

      if (!tokenResponse.success) {
        const code =
          tokenResponse.oauthError === 'use_dpop_nonce'
            ? OidcErrorCode.DPOP_NONCE_REQUIRED
            : OidcErrorCode.TOKEN_REQUEST_FAILED;
        throw new OidcError(code, 'Token request failed', {
          phase: isSilentSignin ? 'refresh' : 'callback',
          retryable:
            code === OidcErrorCode.DPOP_NONCE_REQUIRED ||
            isRetryableHttpStatus(tokenResponse.status),
          status: tokenResponse.status,
          oauthError: tokenResponse.oauthError,
          oauthErrorDescription: tokenResponse.oauthErrorDescription,
        });
      }

      let loginParams;
      const formattedTokens = tokenResponse.data.tokens;
      if (configuration.resources?.length)
        formattedTokens.scope ??= getLoginParams?.scope ?? configuration.scope;
      const demonstratingProofOfPossessionNonce =
        tokenResponse.data.demonstratingProofOfPossessionNonce;

      // @ts-ignore
      if (tokenResponse.data.state !== extras.state) {
        throw new OidcError(OidcErrorCode.INVALID_STATE, 'state is not valid', {
          phase: isSilentSignin ? 'refresh' : 'callback',
          retryable: false,
        });
      }
      if (resource !== undefined && formattedTokens.idTokenPayload?.nonce !== nonceData.nonce) {
        throw new OidcError(
          OidcErrorCode.INVALID_NONCE,
          'Resource authorization requires the transaction nonce in a fresh ID token.',
          {
            phase: isSilentSignin ? 'refresh' : 'callback',
            retryable: false,
          },
        );
      }
      const { isValid, reason } = isTokensOidcValid(
        formattedTokens,
        nonceData.nonce,
        oidcServerConfiguration,
      );
      if (!isValid) {
        const message = `Tokens are not OpenID valid, reason: ${reason}`;
        if (reason.startsWith('Nonce does not match')) {
          throw new OidcError(OidcErrorCode.INVALID_NONCE, message, {
            phase: isSilentSignin ? 'refresh' : 'callback',
            retryable: false,
          });
        }
        throw new Error(message);
      }

      if (serviceWorker) {
        if (
          formattedTokens.refreshToken &&
          !formattedTokens.refreshToken.includes('SECURED_BY_OIDC_SERVICE_WORKER')
        ) {
          throw new Error('Refresh token should be hidden by service worker');
        }

        if (
          demonstratingProofOfPossessionNonce &&
          formattedTokens?.accessToken.includes('SECURED_BY_OIDC_SERVICE_WORKER')
        ) {
          throw new Error(
            'Demonstration of proof of possession require Access token not hidden by service worker',
          );
        }
      }

      if (serviceWorker) {
        await serviceWorker.initAsync(oidcServerConfiguration, 'syncTokensAsync', configuration);
        loginParams = serviceWorker.getLoginParams();
        if (demonstratingProofOfPossessionNonce) {
          await serviceWorker.setDemonstratingProofOfPossessionNonce(
            demonstratingProofOfPossessionNonce,
          );
        }
      } else {
        const session = initSession(
          contextName,
          configuration.storage,
          configuration.login_state_storage ?? configuration.storage,
        );
        loginParams = session.getLoginParams();
        if (demonstratingProofOfPossessionNonce) {
          await session.setDemonstratingProofOfPossessionNonce(demonstratingProofOfPossessionNonce);
        }
      }

      // The new session can belong to another user than the cached user info.
      if (resource === undefined) clearUserInfoCache(oidc);

      if (resource === undefined)
        await oidc.startCheckSessionAsync(
          oidcServerConfiguration.checkSessionIframe,
          clientId,
          sessionState,
          isSilentSignin,
        );
      oidc.publishEvent(eventNames.loginCallbackAsync_end, {});
      return {
        resource,
        tokens: formattedTokens,
        state: 'request.state',
        callbackPath: loginParams.callbackPath,
        scope: queryParams.scope,
        extras: loginParams.extras,
      };
    } catch (exception) {
      const error =
        !isOidcError(exception) && isNetworkErrorCause(exception)
          ? createNetworkError(exception, isSilentSignin ? 'refresh' : 'callback')
          : exception;
      console.error(error);
      oidc.publishEvent(eventNames.loginCallbackAsync_error, error);
      throw error;
    }
  };
