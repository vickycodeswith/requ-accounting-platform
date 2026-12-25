
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Permission, Role } from '@requ/shared';
import { api, session } from './api';

export type Branch = {
  id: string;
  code: string;
  name: string;
  isHeadOffice: boolean;
};

type Me = {
  user: {
    id: string;
    email: string;
    fullName: string;
    avatarUrl: string | null;
  };
  organization: {
    id: string;
    name: string;
    slug: string;
    baseCurrency: string;
    isVatRegistered: boolean;
  };
  branches: Branch[];
  role: Role;
  permissions: Permission[];
};

type RegistrationData = {
  fullName: string;
  businessName: string;
  email: string;
  password: string;
  countryCode: 'IN' | 'PH' | 'US' | 'GB';
};

type AuthState = {
  me: Me | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (data: RegistrationData) => Promise<void>;
  signOut: () => void;
  can: (permission: Permission) => boolean;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session.read()) {
      setLoading(false);
      return;
    }

    api<Me>('/auth/me')
      .then(setMe)
      .catch(() => session.clear())
      .finally(() => setLoading(false));
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      me,
      loading,

      async signIn(email, password) {
        const result = await api<{
          accessToken: string;
          refreshToken: string;
        }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
          skipAuth: true,
        });

        session.write(result);
        setMe(await api<Me>('/auth/me'));
      },

      async signUp(data) {
        const result = await api<{
          accessToken: string;
          refreshToken: string;
        }>('/auth/register', {
          method: 'POST',
          body: JSON.stringify(data),
          skipAuth: true,
        });

        session.write(result);
        setMe(await api<Me>('/auth/me'));
      },

      signOut() {
        session.clear();
        setMe(null);
      },

      can: (permission) => me?.permissions.includes(permission) ?? false,
    }),
    [me, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }

  return context;
}
