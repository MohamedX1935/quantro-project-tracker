import { errorMessage } from '@/lib/dbErrors';
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  ReactNode,
} from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { notifyStatsChanged } from '@/hooks/useAdminStats';

export type OrganizationPlan = 'starter' | 'pro' | 'enterprise';

export interface Organization {
  id: string;
  name: string;
  legal_name: string | null;
  slug: string | null;
  plan: OrganizationPlan;
  max_users: number;
  is_active: boolean;
  logo_path: string | null;
  brand_color: string;
  ice: string | null;
  rc: string | null;
  tax_id: string | null;
  patente: string | null;
  address: string | null;
  phone: string | null;
  contact_email: string | null;
  footer_note: string | null;
  /** souple : réserves levées par le chef de projet ; strict : visa du client requis via le lien de réception */
  reception_mode?: 'souple' | 'strict';
  /** Option d'abonnement « hors ligne complet » (Lot 9), activée par le root uniquement */
  offline_enabled?: boolean;
  created_at: string;
  updated_at: string;
}

export interface WhiteLabelBranding {
  organizationName: string;
  legalName?: string | null;
  brandColor: string;
  logoPath?: string | null;
  ice?: string | null;
  rc?: string | null;
  taxId?: string | null;
  patente?: string | null;
  address?: string | null;
  phone?: string | null;
  contactEmail?: string | null;
  footerNote?: string | null;
}

interface OrganizationContextType {
  organization: Organization | null;
  organizations: Organization[];
  logoUrl: string | null;
  branding: WhiteLabelBranding;
  isLoading: boolean;
  updateOrganization: (
    orgId: string,
    updates: Partial<Omit<Organization, 'id' | 'created_at' | 'updated_at'>>
  ) => Promise<boolean>;
  uploadOrganizationLogo: (orgId: string, file: File) => Promise<string | null>;
  provisionOrganization: (payload: {
    org: {
      name: string;
      legalName?: string;
      plan: OrganizationPlan;
      maxUsers: number;
      brandColor?: string;
      ice?: string;
      rc?: string;
      taxId?: string;
      patente?: string;
      address?: string;
      phone?: string;
      contactEmail?: string;
    };
    firstAdmin?: {
      username: string;
      password?: string;
      email?: string;
      firstName?: string;
      lastName?: string;
    };
  }) => Promise<{
    success: boolean;
    organization?: Organization;
    temporaryPassword?: string | null;
    error?: string;
  }>;
  refreshOrganizations: () => Promise<void>;
}

const DEFAULT_BRANDING: WhiteLabelBranding = {
  organizationName: 'Quantro',
  brandColor: '#C84B31',
};

const OrganizationContext = createContext<OrganizationContextType | undefined>(undefined);

export const OrganizationProvider = ({ children }: { children: ReactNode }) => {
  const { user, activeOrgId, setActiveOrgId, refreshUsers } = useAuth();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const fetchOrganizations = useCallback(async () => {
    if (!user) {
      setOrganizations([]);
      return;
    }
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('organizations')
        .select('*')
        .order('created_at', { ascending: true });

      if (error) {
        console.error('Error fetching organizations:', error);
        return;
      }

      const list = (data ?? []) as Organization[];
      setOrganizations(list);

      if (
        user.role === 'root' &&
        list.length > 0 &&
        (!activeOrgId || !list.some((o) => o.id === activeOrgId))
      ) {
        setActiveOrgId(list[0].id);
      }
    } finally {
      setIsLoading(false);
    }
  }, [user, activeOrgId, setActiveOrgId]);

  useEffect(() => {
    fetchOrganizations();
  }, [fetchOrganizations]);

  const organization = useMemo(() => {
    if (organizations.length === 0) return null;
    if (activeOrgId) {
      return organizations.find((o) => o.id === activeOrgId) ?? organizations[0];
    }
    return organizations[0];
  }, [organizations, activeOrgId]);

  // Charger l'URL signée du logo de l'entreprise active
  useEffect(() => {
    let cancelled = false;
    const loadLogo = async () => {
      if (!organization?.logo_path) {
        setLogoUrl(null);
        return;
      }
      const { data, error } = await supabase.storage
        .from('org-assets')
        .createSignedUrl(organization.logo_path, 3600);

      if (!cancelled) {
        setLogoUrl(!error && data?.signedUrl ? data.signedUrl : null);
      }
    };

    loadLogo();
    return () => {
      cancelled = true;
    };
  }, [organization?.id, organization?.logo_path]);

  const updateOrganization = async (
    orgId: string,
    updates: Partial<Omit<Organization, 'id' | 'created_at' | 'updated_at'>>
  ): Promise<boolean> => {
    const { data, error } = await supabase
      .from('organizations')
      .update(updates)
      .eq('id', orgId)
      .select()
      .single();

    if (error || !data) {
      console.error('Error updating organization:', error);
      return false;
    }

    setOrganizations((prev) =>
      prev.map((o) => (o.id === orgId ? (data as Organization) : o))
    );
    return true;
  };

  const uploadOrganizationLogo = async (
    orgId: string,
    file: File
  ): Promise<string | null> => {
    const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${orgId}/logo-${Date.now()}.${ext || 'png'}`;

    const { error: uploadError } = await supabase.storage
      .from('org-assets')
      .upload(path, file, { upsert: true, contentType: file.type || undefined });

    if (uploadError) {
      console.error('Error uploading logo:', uploadError);
      return null;
    }

    const ok = await updateOrganization(orgId, { logo_path: path });
    return ok ? path : null;
  };

  const provisionOrganization: OrganizationContextType['provisionOrganization'] = async (
    payload
  ) => {
    try {
      const { data, error } = await supabase.functions.invoke('admin-users', {
        body: {
          action: 'provision_organization',
          org: payload.org,
          firstAdmin: payload.firstAdmin,
        },
      });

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
        return {
          success: false,
          error: message || errorMessage(error, 'Erreur lors de la création de l’entreprise'),
        };
      }

      await fetchOrganizations();
      await refreshUsers();
      notifyStatsChanged();

      return {
        success: true,
        organization: data?.organization as Organization | undefined,
        temporaryPassword: data?.temporaryPassword ?? null,
      };
    } catch (err) {
      return { success: false, error: errorMessage(err, 'Erreur réseau') };
    }
  };

  const branding: WhiteLabelBranding = useMemo(() => {
    if (!organization) return DEFAULT_BRANDING;
    return {
      organizationName: organization.name,
      legalName: organization.legal_name,
      brandColor: organization.brand_color || '#C84B31',
      logoPath: organization.logo_path,
      ice: organization.ice,
      rc: organization.rc,
      taxId: organization.tax_id,
      patente: organization.patente,
      address: organization.address,
      phone: organization.phone,
      contactEmail: organization.contact_email,
      footerNote: organization.footer_note,
    };
  }, [organization]);

  return (
    <OrganizationContext.Provider
      value={{
        organization,
        organizations,
        logoUrl,
        branding,
        isLoading,
        updateOrganization,
        uploadOrganizationLogo,
        provisionOrganization,
        refreshOrganizations: fetchOrganizations,
      }}
    >
      {children}
    </OrganizationContext.Provider>
  );
};

export const useOrganization = () => {
  const ctx = useContext(OrganizationContext);
  if (!ctx) {
    throw new Error('useOrganization must be used within an OrganizationProvider');
  }
  return ctx;
};
