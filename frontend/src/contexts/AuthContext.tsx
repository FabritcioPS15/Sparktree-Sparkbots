import React, { createContext, useContext, useState, useEffect } from 'react';
import { getCurrentSession, logout as logoutRequest, selectOrganization as selectOrganizationRequest } from '../services/api';
import { queryClient } from '../services/queryClient';

interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
  organization_id: string | null;
}

interface Profile {
  id: string;
  name: string;
  avatar?: string;
}

interface SessionPayload {
  user: User;
  organizationId: string;
  primaryOrganizationId?: string | null;
  access?: { role: string; permissions: string[] };
}

interface AuthContextType {
  user: User | null;
  organizationId: string | null;
  primaryOrganizationId: string | null;
  permissions: string[];
  activeProfile: Profile | null;
  loading: boolean;
  login: (user: User, organizationId: string, permissions?: string[], primaryOrganizationId?: string | null) => Promise<void>;
  logout: () => void;
  selectProfile: (profile: Profile) => void;
  clearProfile: () => void;
  switchOrganization: (organizationId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const readSavedSession = () => {
  const saved = localStorage.getItem('sparkbot_session');
  if (!saved) return null;
  try {
    return JSON.parse(saved);
  } catch {
    localStorage.removeItem('sparkbot_session');
    return null;
  }
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const [primaryOrganizationId, setPrimaryOrganizationId] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [activeProfile, setActiveProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const restoreSession = async () => {
      try {
        const session = await getCurrentSession() as SessionPayload;
        if (cancelled) return;
        if (!session.user?.id || !session.organizationId) throw new Error('Sesión incompleta');

        const savedProfile = readSavedSession()?.activeProfile || null;
        const nextPrimaryOrganizationId = session.primaryOrganizationId || session.user.organization_id || null;
        setUser(session.user);
        setOrganizationId(session.organizationId);
        setPrimaryOrganizationId(nextPrimaryOrganizationId);
        setPermissions(session.access?.permissions || []);
        setActiveProfile(savedProfile);
        localStorage.setItem('sparkbot_session', JSON.stringify({
          user: session.user,
          organizationId: session.organizationId,
          primaryOrganizationId: nextPrimaryOrganizationId,
          activeProfile: savedProfile,
        }));
      } catch {
        localStorage.removeItem('sparkbot_session');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void restoreSession();
    return () => { cancelled = true; };
  }, []);

  const login = async (nextUser: User, nextOrganizationId: string, nextPermissions: string[] = [], nextPrimaryOrganizationId: string | null = nextUser.organization_id) => {
    setUser(nextUser);
    setOrganizationId(nextOrganizationId);
    setPrimaryOrganizationId(nextPrimaryOrganizationId);
    setPermissions(nextPermissions);
    setActiveProfile(null);
    queryClient.clear();

    localStorage.setItem('sparkbot_session', JSON.stringify({
      user: nextUser,
      organizationId: nextOrganizationId,
      primaryOrganizationId: nextPrimaryOrganizationId,
      activeProfile: null,
    }));
  };

  const logout = () => {
    setUser(null);
    setOrganizationId(null);
    setPrimaryOrganizationId(null);
    setPermissions([]);
    setActiveProfile(null);
    localStorage.removeItem('sparkbot_session');
    queryClient.clear();

    // Esperar a que el backend invalide la cookie de sesión antes de
    // redirigir; si tarda demasiado, redirigir igual (la sesión local
    // ya está limpia y /auth/me fallará si la cookie no se borró).
    void (async () => {
      try {
        await Promise.race([
          logoutRequest(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('logout timeout')), 3000)),
        ]);
      } catch (error) {
        console.warn('No se pudo notificar el cierre de sesión al backend', error);
      }
      window.location.replace('/login');
    })();
  };

  const selectProfile = (profile: Profile) => {
    setActiveProfile(profile);
    const savedSession = readSavedSession();
    if (savedSession) {
      localStorage.setItem('sparkbot_session', JSON.stringify({ ...savedSession, activeProfile: profile }));
    }
  };

  const clearProfile = () => {
    setActiveProfile(null);
    const savedSession = readSavedSession();
    if (savedSession) {
      localStorage.setItem('sparkbot_session', JSON.stringify({ ...savedSession, activeProfile: null }));
    }
  };

  const switchOrganization = async (orgId: string) => {
    if (orgId === organizationId) return;
    const previousSession = readSavedSession();

    localStorage.setItem('sparkbot_session', JSON.stringify({
      ...(previousSession || {}),
      organizationId: orgId,
    }));

    try {
      const session = await selectOrganizationRequest(orgId) as SessionPayload;
      if (!session.user?.id || !session.organizationId) throw new Error('Sesión incompleta');
      setUser(session.user);
      setOrganizationId(session.organizationId);
      setPrimaryOrganizationId(session.primaryOrganizationId || session.user.organization_id || null);
      setPermissions(session.access?.permissions || []);
      setActiveProfile(null);
      // Las query keys ya incluyen el tenant, pero limpiar la caché evita
      // mostrar datos de la organización anterior y respuestas tardías.
      queryClient.clear();
      localStorage.setItem('sparkbot_session', JSON.stringify({
        user: session.user,
        organizationId: session.organizationId,
        primaryOrganizationId: session.primaryOrganizationId || session.user.organization_id || null,
        activeProfile: null,
      }));
    } catch (error) {
      if (previousSession) localStorage.setItem('sparkbot_session', JSON.stringify(previousSession));
      else localStorage.removeItem('sparkbot_session');
      throw error;
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      organizationId,
      primaryOrganizationId,
      permissions,
      activeProfile,
      loading,
      login,
      logout,
      selectProfile,
      clearProfile,
      switchOrganization,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};
