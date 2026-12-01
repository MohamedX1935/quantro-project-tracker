import { useState, useEffect, useCallback } from 'react';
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
  created_at: string;
}): User => ({
  id: row.id,
  username: row.username,
  role: row.role as 'root' | 'admin' | 'employee',
  email: row.email ?? undefined,
  firstName: row.first_name ?? undefined,
  lastName: row.last_name ?? undefined,
  createdAt: row.created_at,
});

export const useSupabaseAuth = () => {
  const [user, setUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchUsers = useCallback(async () => {
    const { data, error } = await supabase
      .from('app_users')
      .select('id, username, role, email, first_name, last_name, created_at')
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error fetching users:', error);
      return;
    }

    setUsers((data ?? []).map(mapAppUser));
  }, []);

  const loadSessionProfile = useCallback(
    async (userId: string | null) => {
      if (!userId) {
        setUser(null);
        setUsers([]);
        setIsLoading(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from('app_users')
          .select('id, username, role, email, first_name, last_name, created_at')
          .eq('id', userId)
          .single();

        if (error || !data) {
          console.error('Profile not found for authenticated user:', error);
          setUser(null);
          setUsers([]);
          return;
        }

        setUser(mapAppUser(data));
        await fetchUsers();
      } catch (err) {
        console.error('Error loading session profile:', err);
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
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      // Avoid calling Supabase synchronously inside onAuthStateChange callback
      setTimeout(() => {
        if (mounted) {
          loadSessionProfile(session?.user?.id ?? null);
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

    await loadSessionProfile(data.user.id);
    return true;
  };

  const logoutUser = async (): Promise<void> => {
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
