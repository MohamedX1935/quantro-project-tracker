import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { User } from '@/contexts/AuthContext';
import {
  clearOfflineProfile,
  isNetworkFailure,
  loadOfflineProfile,
  readStoredSessionUserId,
  saveOfflineProfile,
} from '@/lib/offline/profileCache';
import { clearOfflineData, setOfflineOwner } from '@/lib/offline/readCache';

const INTERNAL_EMAIL_DOMAIN = 'quantro.local';

export class AccountSuspendedError extends Error {
  constructor() {
    super('ACCOUNT_SUSPENDED');
    this.name = 'AccountSuspendedError';
  }
}

export const normalizeLoginEmail = (identifier: string): string => {
  const trimmed = identifier.trim().toLowerCase();
  return trimmed.includes('@') ? trimmed : `${trimmed}@${INTERNAL_EMAIL_DOMAIN}`;
};

const mapAppUser = (row: {
  id: string;
  username: string;
  role: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  specialty?: string | null;
  organization_id?: string | null;
  created_at: string;
}): User => ({
  id: row.id,
  username: row.username,
  role: row.role as 'root' | 'admin' | 'employee',
  email: row.email ?? undefined,
  firstName: row.first_name ?? undefined,
  lastName: row.last_name ?? undefined,
  specialty: row.specialty ?? undefined,
  organizationId: row.organization_id ?? undefined,
  createdAt: row.created_at,
});

type AdminResponse = { error?: string; temporaryPassword?: string | null; success?: boolean };

export const useSupabaseAuth = () => {
  const [user, setUser] = useState<User | null>(null);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const loadedUserIdRef = useRef<string | null>(null);

  const fetchUsers = useCallback(async () => {
    const { data, error } = await supabase
      .from('app_users')
      .select('id, username, role, email, first_name, last_name, specialty, organization_id, created_at')
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error fetching users:', error);
      return;
    }

    setAllUsers((data ?? []).map(mapAppUser));
  }, []);

  const loadSessionProfile = useCallback(
    async (userId: string | null, force = false) => {
      if (!userId) {
        setOfflineOwner(null);
        loadedUserIdRef.current = null;
        setUser(null);
        setAllUsers([]);
        setIsLoading(false);
        return;
      }

      if (!force && loadedUserIdRef.current === userId) {
        setIsLoading(false);
        return;
      }

      // Données de ce compte gardées sur l'appareil (cache de lecture et saisies hors ligne).
      setOfflineOwner(userId);

      try {
        const { data, error } = await supabase
          .from('app_users')
          .select('id, username, role, email, first_name, last_name, specialty, organization_id, created_at')
          .eq('id', userId)
          .single();

        if (error && isNetworkFailure(error)) {
          // Sans réseau : profil gardé sur l'appareil lors de la dernière connexion.
          const cached = loadOfflineProfile(userId);
          if (cached) {
            loadedUserIdRef.current = cached.id;
            setUser(cached);
            return;
          }
        }

        if (error || !data) {
          console.error('Profile not found for authenticated user:', error);
          setOfflineOwner(null);
          loadedUserIdRef.current = null;
          setUser(null);
          setAllUsers([]);
          return;
        }

        if (data.role !== 'root') {
          const { data: status } = await supabase.rpc('get_my_account_status');
          const row = Array.isArray(status) ? status[0] : status;
          if (row && row.organization_active === false) {
            // Abonnement suspendu : la base refuse déjà toute donnée, on ferme la session proprement.
            loadedUserIdRef.current = null;
            await supabase.auth.signOut();
            setUser(null);
            setAllUsers([]);
            throw new AccountSuspendedError();
          }
        }

        const { data: sessionData } = await supabase.auth.getSession();
        setMustChangePassword(
          sessionData.session?.user?.app_metadata?.must_change_password === true
        );
        loadedUserIdRef.current = data.id;
        const profile = mapAppUser(data);
        if (profile.role !== 'root') {
          saveOfflineProfile(profile);
        } else {
          // Console multi-entreprises : rien n'est gardé sur l'appareil.
          setOfflineOwner(null);
          void clearOfflineData(profile.id);
        }
        setUser(profile);
        await fetchUsers();
      } catch (err) {
        if (err instanceof AccountSuspendedError) {
          if (force) throw err;
          return;
        }
        console.error('Error loading session profile:', err);
        loadedUserIdRef.current = null;
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    },
    [fetchUsers]
  );

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (!mounted) return;
      // Jeton expiré et pas de réseau : on reprend l'utilisateur stocké (profil gardé sur l'appareil).
      const offlineUserId = !session && isNetworkFailure(error) ? readStoredSessionUserId() : null;
      loadSessionProfile(session?.user?.id ?? offlineUserId);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'TOKEN_REFRESHED') return;
      const nextUserId = session?.user?.id ?? null;
      if (nextUserId && nextUserId === loadedUserIdRef.current) return;

      setTimeout(() => {
        if (mounted) {
          loadSessionProfile(nextUserId);
        }
      }, 0);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadSessionProfile]);

  const loginUser = async (identifier: string, password: string): Promise<boolean> => {
    const email = normalizeLoginEmail(identifier);
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.user) {
      console.error('Login error:', error?.message);
      return false;
    }

    await loadSessionProfile(data.user.id, true);
    return true;
  };

  const logoutUser = async (): Promise<void> => {
    if (loadedUserIdRef.current) {
      clearOfflineProfile(loadedUserIdRef.current);
      await clearOfflineData(loadedUserIdRef.current);
    }
    setOfflineOwner(null);
    loadedUserIdRef.current = null;
    await supabase.auth.signOut();
    setUser(null);
    setAllUsers([]);
    setMustChangePassword(false);
  };

  /** Appelle la fonction admin-users et remonte un message lisible, y compris pour les réponses non 2xx. */
  const invokeAdmin = async (
    body: Record<string, unknown>
  ): Promise<{ data: AdminResponse | null; error?: string }> => {
    try {
      const { data, error } = await supabase.functions.invoke<AdminResponse>('admin-users', { body });
      if (error || data?.error) {
        let message: string | undefined = data?.error;
        const ctx = (error as { context?: Response } | null)?.context;
        if (!message && ctx && typeof ctx.json === 'function') {
          try {
            message = (await ctx.json())?.error;
          } catch {
            /* corps illisible */
          }
        }
        return { data: null, error: message || error?.message || 'Action impossible' };
      }
      return { data };
    } catch (err) {
      return { data: null, error: err instanceof Error ? err.message : 'Erreur réseau' };
    }
  };

  const createUserDetailed = async (userData: {
    username: string;
    password?: string;
    role: 'admin' | 'employee';
    email?: string;
    firstName?: string;
    lastName?: string;
    specialty?: string;
    organizationId?: string;
  }): Promise<{ success: boolean; error?: string; temporaryPassword?: string | null }> => {
    const { data, error } = await invokeAdmin({
      action: 'create',
      username: userData.username.trim(),
      password: userData.password || undefined,
      role: userData.role,
      email: userData.email?.trim() || undefined,
      firstName: userData.firstName?.trim() || undefined,
      lastName: userData.lastName?.trim() || undefined,
      specialty: userData.specialty?.trim() || undefined,
      organizationId: userData.organizationId || undefined,
    });
    if (error) {
      console.error('Error creating user:', error);
      return { success: false, error };
    }
    await fetchUsers();
    return { success: true, temporaryPassword: data?.temporaryPassword ?? null };
  };

  const resetUserPassword = async (
    userId: string
  ): Promise<{ success: boolean; error?: string; temporaryPassword?: string }> => {
    const { data, error } = await invokeAdmin({ action: 'reset_password', userId });
    if (error) return { success: false, error };
    return { success: true, temporaryPassword: data?.temporaryPassword ?? undefined };
  };

  /** Changement de mot de passe imposé après un mot de passe temporaire. */
  const completePasswordChange = async (
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> => {
    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
    if (updateError) return { success: false, error: updateError.message };
    const { error } = await invokeAdmin({ action: 'password_changed' });
    if (error) return { success: false, error };
    await supabase.auth.refreshSession();
    setMustChangePassword(false);
    return { success: true };
  };

  const createUser = async (userData: {
    username: string;
    password?: string;
    role: 'admin' | 'employee';
    email?: string;
    firstName?: string;
    lastName?: string;
    specialty?: string;
    organizationId?: string;
  }): Promise<boolean> => {
    const res = await createUserDetailed(userData);
    return res.success;
  };

  const deleteUser = async (
    userId: string,
    transferToUserId?: string
  ): Promise<{ success: boolean; error?: string }> => {
    const { error } = await invokeAdmin({
      action: 'delete',
      userId,
      ...(transferToUserId ? { transferToUserId } : {}),
    });
    if (error) {
      console.error('Error deleting user:', error);
      return { success: false, error };
    }
    await fetchUsers();
    return { success: true };
  };

  return {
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
    refreshUsers: fetchUsers,
  };
};
