import { useEffect, useState } from 'react';
import type { AppState } from '../../common/api';
import { api, unwrap } from '../lib/api';
import { Login } from './screens/Login';
import { NotConfigured } from './screens/NotConfigured';
import { useTheme } from './theme';
import { SignedIn } from './SignedIn';

/** Top-level gate: not configured, signed out, or signed in. */
export function Root() {
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.app
      .getState()
      .then((r) => setState(unwrap(r)))
      .catch((e: Error) => setError(e.message));
    return api.app.onEvent((event) => {
      setState((s) => {
        if (!s) return s;
        if (event.type === 'auth') return { ...s, auth: event.state };
        if (event.type === 'connectivity') return { ...s, connectivity: event.status };
        if (event.type === 'settings') return { ...s, settings: event.settings };
        return s;
      });
    });
  }, []);

  useTheme(state?.settings.theme ?? 'system');

  if (error) return <div className="p-6 text-sm text-red-600">PrintNex could not start: {error}</div>;
  if (!state) return <div className="h-full" />;
  if (state.cloud === 'not_configured') return <NotConfigured state={state} />;
  if (state.auth.status === 'signed_out') return <Login state={state} onSignedIn={(auth) => setState({ ...state, auth })} />;
  return <SignedIn state={state} setState={setState} />;
}
