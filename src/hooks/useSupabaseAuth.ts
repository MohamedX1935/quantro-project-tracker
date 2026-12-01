import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { User } from '@/contexts/AuthContext';

const INTERNAL_EMAIL_DOMAIN = 'quantro.local';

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
  created_at: string;
}): User => ({
  id: row.id,
  username: row.username,
  role: row.role as 'root' | 'admin' | 'employee',
  email: row.email ?? undefined,
  firstName: row.first_name ?? undefined,
  lastName: row.last_name ?? undefined,
  specialty: row.specialty ?? undefined,
  createdAt: row.created_at,
});

export const useSupabaseAuth = () => {
  const [user, setUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const loadedUserIdRef = useRef<string | null>(null);

  const fetchUsers = useCallback(async () => {
    const { data, error } = await supabase
      .from('app_users')
      .select('id, username, role, email, first_name, last_name, specialty, created_at')
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error fetching users:', error);
      return;
    }

    setUsers((data ?? []).map(mapAppUser));
  }, []);

  const loadSessionProfile = useCallback(
    async (userId: string | null, force = false) => {
      if (!userId) {
        loadedUserIdRef.current = null;
        setUser(null);
        setUsers([]);
        setIsLoading(false);
        return;
      }

      // Éviter de recharger le profil (et de provoquer un re-render global)
      // lorsque Supabase réémet SIGNED_IN / TOKEN_REFRESHED au retour sur l'onglet
      if (!force && loadedUserIdRef.current === userId) {
        setIsLoading(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from('app_users')
          .select('id, username, role, email, first_name, last_name, specialty, created_at')
          .eq('id', userId)
          .single();

        if (error || !data) {
          console.error('Profile not found for authenticated user:', error);
          loadedUserIdRef.current = null;
          setUser(null);
          setUsers([]);
          return;
        }

        loadedUserIdRef.current = data.id;
        setUser(mapAppUser(data));
        await fetchUsers();
      } catch (err) {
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
    setUsers([]);
  };

  const createUser = async (userData: {
    username: string;
    password: string;
    role: 'admin' | 'employee';
    email?: string;
    firstName?: string;
    lastName?: string;
    specialty?: string;
  }): Promise<boolean> => {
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
        },
      });

      if (error || data?.error) {
        console.error('Error creating user:', error ?? data?.error);
        return false;
      }

      await fetchUsers();
      return true;
    } catch (err) {
      console.error('Error creating user:', err);
      return false;
    }
  };

  const deleteUser = async (userId: string): Promise<boolean> => {
    try {
      const { data, error } = await supabase.functions.invoke('admin-users', {
        body: {
          action: 'delete',
          userId,
        },
      });

      if (error || data?.error) {
        console.error('Error deleting user:', error ?? data?.error);
        return false;
      }

      await fetchUsers();
      return true;
    } catch (err) {
      console.error('Error deleting user:', err);
      return false;
    }
  };

  return {
    user,
    users,
    isLoading,
    loginUser,
    logoutUser,
    createUser,
    deleteUser,
    refreshUsers: fetchUsers,
  };
};
