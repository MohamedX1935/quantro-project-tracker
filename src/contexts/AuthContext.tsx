import React, { createContext, useContext, useMemo, useState, useEffect, ReactNode } from 'react';
import { useSupabaseAuth } from '@/hooks/useSupabaseAuth';
import { QuantroMark } from '@/components/QuantroMark';

export interface User {
  id: string;
  username: string;
  role: 'root' | 'admin' | 'employee';
  email?: string;
  firstName?: string;
  lastName?: string;
  specialty?: string;
  organizationId?: string;
  createdAt: string;
}

const ROOT_ACTIVE_ORG_STORAGE_KEY = 'quantro_root_active_org_id';

interface AuthContextType {
  user: User | null;
  users: User[];
  allUsers: User[];
  activeOrgId: string | null;
  setActiveOrgId: (orgId: string) => void;
  login: (identifier: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  createUser: (userData: {
    username: string;
    password?: string;
    role: 'admin' | 'employee';
    email?: string;
    firstName?: string;
    lastName?: string;
    specialty?: string;
    organizationId?: string;
  }) => Promise<boolean>;
  createUserDetailed: (userData: {
    username: string;
    password?: string;
    role: 'admin' | 'employee';
    email?: string;
    firstName?: string;
    lastName?: string;
    specialty?: string;
    organizationId?: string;
  }) => Promise<{ success: boolean; error?: string; temporaryPassword?: string | null }>;
  deleteUser: (
    userId: string,
    transferToUserId?: string
  ) => Promise<{ success: boolean; error?: string }>;
  resetUserPassword: (
    userId: string
  ) => Promise<{ success: boolean; error?: string; temporaryPassword?: string }>;
  completePasswordChange: (newPassword: string) => Promise<{ success: boolean; error?: string }>;
  mustChangePassword: boolean;
  refreshUsers: () => Promise<void>;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const {
    user,
    allUsers,
    isLoading,
    loginUser,
    logoutUser,
    createUser,
    createUserDetailed,
    deleteUser,
    resetUserPassword,
    completePasswordChange,
    mustChangePassword,
    refreshUsers,
  } = useSupabaseAuth();

  const [rootSelectedOrgId, setRootSelectedOrgId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(ROOT_ACTIVE_ORG_STORAGE_KEY);
  });

  useEffect(() => {
    if (user?.role === 'root' && !rootSelectedOrgId && user.organizationId) {
      setRootSelectedOrgId(user.organizationId);
    }
  }, [user, rootSelectedOrgId]);

  const activeOrgId =
    user?.role === 'root'
      ? rootSelectedOrgId || user.organizationId || null
      : user?.organizationId || null;

  const setActiveOrgId = (orgId: string) => {
    setRootSelectedOrgId(orgId);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ROOT_ACTIVE_ORG_STORAGE_KEY, orgId);
    }
  };

  // Isoler automatiquement la liste `users` sur l'entreprise active (même pour root lorsqu'il inspecte une PME)
  const scopedUsers = useMemo(() => {
    if (!activeOrgId) return allUsers;
    return allUsers.filter((u) => u.organizationId === activeOrgId || u.role === 'root');
  }, [allUsers, activeOrgId]);

  const scopedCreateUserDetailed = async (userData: {
    username: string;
    password?: string;
    role: 'admin' | 'employee';
    email?: string;
    firstName?: string;
    lastName?: string;
    specialty?: string;
    organizationId?: string;
  }) => {
    return createUserDetailed({
      ...userData,
      organizationId: userData.organizationId || activeOrgId || undefined,
    });
  };

  const scopedCreateUser = async (userData: {
    username: string;
    password?: string;
    role: 'admin' | 'employee';
    email?: string;
    firstName?: string;
    lastName?: string;
    specialty?: string;
    organizationId?: string;
  }) => {
    const res = await scopedCreateUserDetailed(userData);
    return res.success;
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F4EF]">
        <div className="flex flex-col items-center gap-3 text-center">
          <QuantroMark size={36} variant="light" />
          <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#6E6963]">
            Chargement de l’espace...
          </div>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        users: scopedUsers,
        allUsers,
        activeOrgId,
        setActiveOrgId,
        login: loginUser,
        logout: async () => {
          if (typeof window !== 'undefined') {
            window.localStorage.removeItem(ROOT_ACTIVE_ORG_STORAGE_KEY);
          }
          setRootSelectedOrgId(null);
          await logoutUser();
        },
        createUser: scopedCreateUser,
        createUserDetailed: scopedCreateUserDetailed,
        deleteUser,
        resetUserPassword,
        completePasswordChange,
        mustChangePassword,
        refreshUsers,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
