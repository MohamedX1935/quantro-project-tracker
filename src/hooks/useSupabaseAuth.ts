import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { User } from '@/contexts/AuthContext';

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

export const useSupabaseAuth = () => {
  const [user, setUser] = useState<User | null>(null);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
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

      try {
        const { data, error } = await supabase
          .from('app_users')
          .select('id, username, role, email, first_name, last_name, specialty, organization_id, created_at')
          .eq('id', userId)
          .single();

        if (error || !data) {
          console.error('Profile not found for authenticated user:', error);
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

        loadedUserIdRef.current = data.id;
        setUser(mapAppUser(data));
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

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      loadSessionProfile(session?.user?.id ?? null);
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
    loadedUserIdRef.current = null;
    await supabase.auth.signOut();
    setUser(null);
    setAllUsers([]);
  };

  const createUserDetailed = async (userData: {
    username: string;
    password: string;
    role: 'admin' | 'employee';
    email?: string;
    firstName?: string;
    lastName?: string;
    specialty?: string;
    organizationId?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    try {
      const { data, error } = await supabase.functions.invoke('admin-users', {
        body: {
          action: 'create',
          username: userData.username.trim(),
          password: userData.password,
          role: userData.role,
          email: userData.email?.trim() || undefined,
          firstName: userData.firstName?.trim() || undefined,
          lastName: userData.lastName?.trim() || undefined,
          specialty: userData.specialty?.trim() || undefined,
          organizationId: userData.organizationId || undefined,
        },
      });

      if (error || data?.error) {
        const msg = data?.error || error?.message || 'Impossible de créer cet utilisateur';
        console.error('Error creating user:', msg);
        return { success: false, error: msg };
      }

      await fetchUsers();
      return { success: true };
    } catch (err: any) {
      console.error('Error creating user:', err);
      return { success: false, error: err?.message || 'Erreur réseau' };
    }
  };

  const createUser = async (userData: {
    username: string;
    password: string;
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
    try {
      const { data, error } = await supabase.functions.invoke('admin-users', {
        body: {
          action: 'delete',
          userId,
          ...(transferToUserId ? { transferToUserId } : {}),
        },
      });

      if (error || data?.error) {
        let message: string | undefined = data?.error;
        // Les réponses non 2xx arrivent dans error.context (FunctionsHttpError)
        const ctx = (error as { context?: Response } | null)?.context;
        if (!message && ctx && typeof ctx.json === 'function') {
          try {
            message = (await ctx.json())?.error;
          } catch {
            /* corps illisible */
          }
        }
        console.error('Error deleting user:', message ?? error);
        return { success: false, error: message };
      }

      await fetchUsers();
      return { success: true };
    } catch (err) {
      console.error('Error deleting user:', err);
      return { success: false };
    }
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
    refreshUsers: fetchUsers,
  };
};
