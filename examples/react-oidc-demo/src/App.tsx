import { OidcProvider, withOidcSecure } from '@axa-fr/react-oidc';
import React, { useReducer } from 'react';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';

import { basePath } from '../../shared/demoUrls';
import CodeExecutor from './CodeExecutor';
import { configurationIdentityServer, demoEnvironment } from './configurations.js';
import { FetchUserHoc, FetchUserHook } from './FetchUser.js';
import { Home } from './Home.js';
import { MultiAuthContainer } from './MultiAuth.js';
import { Profile, SecureProfile } from './Profile.js';
import { ResourcePlayground } from './ResourcePlayground';

const OidcSecureHoc = withOidcSecure(Profile);

const getRandomInt = max => {
  return Math.floor(Math.random() * max);
};

function reducer(state, action) {
  switch (action.type) {
    case 'event': {
      const id = getRandomInt(9999999999999).toString();
      return [{ ...action.data, id, date: Date.now() }, ...state];
    }
    default:
      throw new Error();
  }
}

function App() {
  const [show, setShow] = React.useState(false);
  const [events, dispatch] = useReducer(reducer, []);

  const onEvent = (configurationName, eventName, data) => {
    // console.log(`oidc:${configurationName}:${eventName}`, data);
    dispatch({ type: 'event', data: { name: `oidc:${configurationName}:${eventName}`, data } });
  };
  return (
    <>
      <OidcProvider configuration={configurationIdentityServer} onEvent={onEvent}>
        <BrowserRouter basename={basePath}>
          <p className="container mt-2" data-testid="demo-mode">
            Provider:{' '}
            {demoEnvironment.provider === 'openiddict' ? 'OpenIddict (local)' : 'Duende (online)'} |
            Storage: {demoEnvironment.isWorker ? 'Service Worker' : 'Browser'} | Proof:{' '}
            {demoEnvironment.isDpop ? 'DPoP' : 'Bearer'}
          </p>
          <nav className="navbar navbar-expand-lg navbar-dark bg-primary">
            <a className="navbar-brand" href={basePath}>
              @axa-fr/react-oidc
            </a>
            <button
              className="navbar-toggler"
              type="button"
              onClick={() => setShow(!show)}
              data-toggle="collapse"
              data-target="#navbarNav"
              aria-controls="navbarNav"
              aria-expanded="false"
              aria-label="Toggle navigation"
            >
              <span className="navbar-toggler-icon" />
            </button>
            <div
              style={show ? { display: 'block' } : { display: 'none' }}
              className="collapse navbar-collapse"
              id="navbarNav"
            >
              <ul className="navbar-nav">
                <li className="nav-item">
                  <NavLink className="nav-link" to="/resources">
                    RFC 8707 resources
                  </NavLink>
                </li>
                <li className="nav-item">
                  <NavLink className="nav-link" to="/">
                    Home
                  </NavLink>
                </li>
                <li className="nav-item">
                  <NavLink className="nav-link" to="/profile">
                    Profile
                  </NavLink>
                </li>
                <li className="nav-item">
                  <NavLink className="nav-link" to="/profile-secure-component">
                    Secure Profile Component
                  </NavLink>
                </li>
                <li className="nav-item">
                  <NavLink className="nav-link" to="/profile-secure-hoc">
                    Secure Profile Hoc
                  </NavLink>
                </li>
                <li className="nav-item">
                  <NavLink className="nav-link" to="/user-fetch-secure-hoc">
                    Secure User Fetch Hoc
                  </NavLink>
                </li>
                <li className="nav-item">
                  <NavLink className="nav-link" to="/user-fetch-secure-hook">
                    Secure User Fetch Hook
                  </NavLink>
                </li>
                <li className="nav-item">
                  <NavLink className="nav-link" to="/multi-auth">
                    Multi Auth
                  </NavLink>
                </li>
              </ul>
            </div>
          </nav>

          <div>
            <Routes>
              <Route path="/" element={<Home></Home>} />
              <Route path="/profile" element={<Profile></Profile>} />
              <Route path="/profile-secure-component" element={<SecureProfile></SecureProfile>} />
              <Route path="/profile-secure-hoc" element={<OidcSecureHoc></OidcSecureHoc>} />
              <Route path="/user-fetch-secure-hoc" element={<FetchUserHoc></FetchUserHoc>} />
              <Route path="/user-fetch-secure-hook" element={<FetchUserHook></FetchUserHook>} />
              <Route path="/multi-auth/*" element={<MultiAuthContainer></MultiAuthContainer>} />
              <Route path="/resources" element={<ResourcePlayground />} />
            </Routes>
          </div>
        </BrowserRouter>
      </OidcProvider>

      <div className="container-fluid mt-3">
        <div className="card">
          <div className="card-body">
            <h5 className="card-title">Default configuration Events</h5>
            <div
              data-sensitive
              style={{ overflowX: 'hidden', overflowY: 'scroll', maxHeight: '400px' }}
            >
              {events.map(e => {
                const date = new Date(e.date);
                const dateFormated = `${date.getHours()}:${date.getMinutes()}:${date.getSeconds()}`;
                return (
                  <p key={e.id}>
                    {dateFormated} {e.name}: {JSON.stringify(e.data)}
                  </p>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      <CodeExecutor />
    </>
  );
}

export default App;
