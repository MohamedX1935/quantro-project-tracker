import React, { createContext, useContext, ReactNode } from 'react';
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
  createdAt: string;
}

interface AuthContextType {
  user: User | null;
  users: User[];
  login: (identifier: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  createUser: (userData: {
    username: string;
    password: string;
    role: 'admin' | 'employee';
    email?: string;
    firstName?: string;
    lastName?: string;
    specialty?: string;
  }) => Promise<boolean>;
  deleteUser: (userId: string) => Promise<boolean>;
  refreshUsers: () => Promise<void>;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const {
    user,
    users,
    isLoading,
    loginUser,
    logoutUser,
    createUser,
    deleteUser,
    refreshUsers,
  } = useSupabaseAuth();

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
        users,
        login: loginUser,
        logout: logoutUser,
        createUser,
        deleteUser,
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
