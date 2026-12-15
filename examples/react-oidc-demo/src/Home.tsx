import { useOidc } from '@axa-fr/react-oidc';
import React from 'react';
import { useNavigate } from 'react-router-dom';

import { basePath } from '../../shared/demoUrls';

const profilePath = basePath + 'profile';

export const Home = () => {
  const { login, logout, renewTokens, isAuthenticated } = useOidc();
  const navigate = useNavigate();

  const navigateProfile = () => {
    navigate('/profile');
  };

  return (
    <div className="container-fluid mt-3">
      <div className="card">
        <div className="card-body">
          <h5 className="card-title">Home</h5>
          <p className="card-text">
            React Demo Application protected by OpenId Connect. More info on about oidc on{' '}
            <a href="https://github.com/AXAFrance/oidc-client">GitHub @axa-fr/react-oidc</a>
          </p>
          {!isAuthenticated && (
            <p>
              <button type="button" className="btn btn-primary" onClick={() => login(profilePath)}>
                Login
              </button>
            </p>
          )}
          {isAuthenticated && (
            <p>
              <button type="button" className="btn btn-primary" onClick={() => logout(profilePath)}>
                logout /profile
              </button>
            </p>
          )}
          {isAuthenticated && (
            <p>
              <button type="button" className="btn btn-primary" onClick={() => logout()}>
                logout
              </button>
            </p>
          )}
          {isAuthenticated && (
            <p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => logout(null, { 'no_reload:oidc': 'true' })}
              >
                logout no reload
              </button>
            </p>
          )}
          {isAuthenticated && (
            <p>
              <button type="button" className="btn btn-primary" onClick={() => logout(null)}>
                logout whithout callbackredirect
              </button>
            </p>
          )}
          {isAuthenticated && (
            <p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => console.log('renewTokens result', await renewTokens())}
              >
                renew tokens
              </button>
            </p>
          )}
          <p>
            <button type="button" className="btn btn-primary" onClick={navigateProfile}>
              Navigate to profile
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};
