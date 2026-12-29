import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as authApi from '../api/auth';

// Holds both sessions. They are independent: the same browser can be signed in to the user
// portal and the admin portal at the same time (separate cookies on the server).
// The tokens themselves are httpOnly cookies that JavaScript can't read; this state only
// keeps the account details returned by the API.
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [admin, setAdmin] = useState(null);
  const [ready, setReady] = useState(false); // false until the first session check finishes

  const refresh = useCallback(async () => {
    // /me returns null (not an error) when signed out. If the server can't be reached,
    // treat it as signed out; the pages show their own "cannot reach the server" errors.
    const [u, a] = await Promise.all([
      authApi.getCurrentUser().catch(() => null),
      authApi.getCurrentAdmin().catch(() => null),
    ]);
    setUser(u);
    setAdmin(a);
    setReady(true);
  }, []);

  useEffect(() => {
    refresh();
    // Fired by the API client on any 401 (e.g. the session expired while the page was open).
    window.addEventListener('patrigamini:unauthorized', refresh);
    return () => window.removeEventListener('patrigamini:unauthorized', refresh);
  }, [refresh]);

  const value = useMemo(
    () => ({
      ready,
      user,
      admin,
      register: async (data) => setUser(await authApi.register(data)),
      loginUser: async (data) => setUser(await authApi.loginUser(data)),
      logoutUser: async () => {
        await authApi.logoutUser().catch(() => {});
        setUser(null);
      },
      loginAdmin: async (data) => setAdmin(await authApi.loginAdmin(data)),
      registerAdmin: async (data) => setAdmin(await authApi.registerAdmin(data)),
      acceptAdminInvite: async (data) => setAdmin(await authApi.acceptAdminInvite(data)),
      logoutAdmin: async () => {
        await authApi.logoutAdmin().catch(() => {});
        setAdmin(null);
      },
    }),
    [ready, user, admin]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
};
