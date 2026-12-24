import { OidcClient, type OidcUserInfo } from '@axa-fr/oidc-client';
import { useEffect, useRef, useState } from 'react';

import { warnMissingConfigurationOnce } from './warnMissingConfiguration.js';

export enum OidcUserStatus {
  Unauthenticated = 'Unauthenticated',
  Loading = 'Loading user',
  Loaded = 'User loaded',
  LoadingError = 'Error loading user',
}

export type OidcUser<T extends OidcUserInfo = OidcUserInfo> = {
  user: T | null;
  status: OidcUserStatus;
};

export const useOidcUser = <T extends OidcUserInfo = OidcUserInfo>(
  configurationName = 'default',
  demonstrating_proof_of_possession = false,
) => {
  const oidc = OidcClient.get(configurationName);
  // When the hook is used outside of an <OidcProvider> (issue #1679),
  // `OidcClient.get` returns null instead of throwing.
  const user = oidc ? oidc.userInfo<T>() : null;
  const [oidcUser, setOidcUser] = useState<OidcUser<T>>({
    user: user,
    status: user ? OidcUserStatus.Loaded : OidcUserStatus.Unauthenticated,
  });
  const [oidcUserId, setOidcUserId] = useState<number>(user ? 1 : 0);
  const oidcPreviousUserIdRef = useRef<number>(user ? 1 : 0);

  useEffect(() => {
    const oidc = OidcClient.get(configurationName);
    let isMounted = true;
    if (!oidc) {
      warnMissingConfigurationOnce(configurationName);
      return undefined;
    }
    if (oidc.tokens) {
      const isCache = oidcUserId === oidcPreviousUserIdRef.current;
      // Even when the cached user can be used as is, the subscription below is
      // still needed to reset the user on logout.
      if (!isCache || !oidc.userInfo<T>()) {
        oidcPreviousUserIdRef.current = oidcUserId;
        // Use queueMicrotask to defer setState to avoid synchronous call in effect
        queueMicrotask(() => {
          if (isMounted) {
            setOidcUser({ ...oidcUser, status: OidcUserStatus.Loading });
          }
        });
        oidc
          .userInfoAsync(!isCache, demonstrating_proof_of_possession)
          .then(info => {
            if (isMounted) {
              // @ts-ignore
              setOidcUser({ user: info, status: OidcUserStatus.Loaded });
            }
          })
          .catch(() => setOidcUser({ ...oidcUser, status: OidcUserStatus.LoadingError }));
      }
    } else {
      queueMicrotask(() => {
        if (isMounted) {
          setOidcUser({ user: null, status: OidcUserStatus.Unauthenticated });
        }
      });
    }
    const newSubscriptionId = oidc.subscribeEvents((name: string) => {
      if (
        name === OidcClient.eventNames.logout_from_another_tab ||
        name === OidcClient.eventNames.logout_from_same_tab
      ) {
        if (isMounted) {
          setOidcUser({ user: null, status: OidcUserStatus.Unauthenticated });
        }
      }
    });
    return () => {
      isMounted = false;
      oidc.removeEventSubscription(newSubscriptionId);
    };
  }, [oidcUserId, configurationName, demonstrating_proof_of_possession]);

  const reloadOidcUser = () => {
    setOidcUserId(oidcUserId + 1);
  };

  return { oidcUser: oidcUser.user, oidcUserLoadingState: oidcUser.status, reloadOidcUser };
};
