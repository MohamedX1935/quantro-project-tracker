export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      app_users: {
        Row: {
          created_at: string
          created_by: string | null
          email: string | null
          first_name: string | null
          id: string
          last_name: string | null
          organization_id: string | null
          role: string
          specialty: string | null
          username: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_name?: string | null
          id: string
          last_name?: string | null
          organization_id?: string | null
          role: string
          specialty?: string | null
          username: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          organization_id?: string | null
          role?: string
          specialty?: string | null
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_users_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_users_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      extension_requests: {
        Row: {
          admin_response: string | null
          created_at: string
          employee_id: string | null
          id: string
          organization_id?: string
          reason: string
          requested_extension: string | null
          status: string
          task_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_response?: string | null
          created_at?: string
          employee_id?: string | null
          id?: string
          organization_id?: string
          reason: string
          requested_extension?: string | null
          status?: string
          task_id: string
          updated_at?: string
        }
        Update: {
          admin_response?: string | null
          created_at?: string
          employee_id?: string | null
          id?: string
          organization_id?: string
          reason?: string
          requested_extension?: string | null
          status?: string
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "extension_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extension_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "extension_requests_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "project_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          address: string | null
          brand_color: string
          contact_email: string | null
          created_at: string
          footer_note: string | null
          ice: string | null
          id: string
          is_active: boolean
          legal_name: string | null
          logo_path: string | null
          max_users: number
          name: string
          patente: string | null
          phone: string | null
          plan: string
          reception_mode: string
          rc: string | null
          slug: string | null
          tax_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          brand_color?: string
          contact_email?: string | null
          created_at?: string
          footer_note?: string | null
          ice?: string | null
          id?: string
          is_active?: boolean
          legal_name?: string | null
          logo_path?: string | null
          max_users?: number
          name: string
          patente?: string | null
          phone?: string | null
          plan?: string
          reception_mode?: string
          rc?: string | null
          slug?: string | null
          tax_id?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          brand_color?: string
          contact_email?: string | null
          created_at?: string
          footer_note?: string | null
          ice?: string | null
          id?: string
          is_active?: boolean
          legal_name?: string | null
          logo_path?: string | null
          max_users?: number
          name?: string
          patente?: string | null
          phone?: string | null
          plan?: string
          reception_mode?: string
          rc?: string | null
          slug?: string | null
          tax_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      project_assignments: {
        Row: {
          assigned_at: string
          employee_id: string
          id: string
          organization_id?: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          employee_id: string
          id?: string
          organization_id?: string
          project_id: string
        }
        Update: {
          assigned_at?: string
          employee_id?: string
          id?: string
          organization_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_assignments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_tasks: {
        Row: {
          assigned_by: string | null
          assignee_id: string | null
          closed_by_admin: boolean | null
          created_at: string
          deadline: string | null
          description: string | null
          id: string
          organization_id: string
          priority: string
          project_id: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          assignee_id?: string | null
          closed_by_admin?: boolean | null
          created_at?: string
          deadline?: string | null
          description?: string | null
          id?: string
          organization_id?: string
          priority?: string
          project_id: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assigned_by?: string | null
          assignee_id?: string | null
          closed_by_admin?: boolean | null
          created_at?: string
          deadline?: string | null
          description?: string | null
          id?: string
          organization_id?: string
          priority?: string
          project_id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_tasks_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_tasks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          client_contact_email: string | null
          client_contact_name: string | null
          client_contact_phone: string | null
          client_ice: string | null
          client_name: string | null
          created_at: string
          created_by: string | null
          deadline: string
          description: string
          id: string
          location: string | null
          name: string
          organization_id: string
          po_number: string | null
          priority: string
          sector_pack: string | null
        }
        ComputedFields: never
        Insert: {
          client_contact_email?: string | null
          client_contact_name?: string | null
          client_contact_phone?: string | null
          client_ice?: string | null
          client_name?: string | null
          created_at?: string
          created_by?: string | null
          deadline: string
          description: string
          id?: string
          location?: string | null
          name: string
          organization_id?: string
          po_number?: string | null
          priority?: string
          sector_pack?: string | null
        }
        Update: {
          client_contact_email?: string | null
          client_contact_name?: string | null
          client_contact_phone?: string | null
          client_ice?: string | null
          client_name?: string | null
          created_at?: string
          created_by?: string | null
          deadline?: string
          description?: string
          id?: string
          location?: string | null
          name?: string
          organization_id?: string
          po_number?: string | null
          priority?: string
          sector_pack?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      reception_tokens: {
        Row: {
          id: string
          report_id: string
          organization_id: string | null
          purpose: string
          token_hash: string
          recipient_email: string | null
          created_by: string | null
          created_at: string
          expires_at: string
          used_at: string | null
          revoked_at: string | null
        }
        Insert: never
        Update: {
          revoked_at?: string | null
        }
        Relationships: []
      }
      client_receptions: {
        Row: {
          id: string
          token_id: string
          report_id: string
          organization_id: string | null
          purpose: string
          decision: string
          signer_name: string
          signer_role: string | null
          signer_email: string | null
          comment: string | null
          signature_data_url: string | null
          stamped_scan_data_url: string | null
          stamped_scan_name: string | null
          reception_channel: string
          report_integrity_sha256: string | null
          received_at: string
          user_agent: string | null
          ip_address: string | null
        }
        Insert: never
        Update: never
        Relationships: []
      }
      task_reports: {
        Row: {
          arrival_time: string | null
          attachments: Json | null
          checklist: NonNullable<Json>
          client_consent_accepted: boolean
          client_signature_path: string | null
          client_signed_at: string | null
          client_signer_email: string | null
          client_signer_name: string | null
          client_signer_role: string | null
          created_at: string
          delivery_status: string
          departure_time: string | null
          difficulties: string | null
          employee_id: string | null
          generated_report: string | null
          id: string
          integrity_sha256: string | null
          integrity_schema: string | null
          client_signature_sha256: string | null
          signature_captured_offline: boolean
          stamped_pv_sha256: string | null
          reserve_lift_attachment_sha256: string | null
          location: string | null
          organization_id: string
          quality_rating: string | null
          recommendations: string | null
          reference_code: string | null
          reserve_lift_attachment_name: string | null
          reserve_lift_attachment_path: string | null
          reserve_lift_note: string | null
          reserve_lifted_at: string | null
          reserve_lifted_by: string | null
          review_status: string
          reviewed_at: string | null
          reviewed_by: string | null
          reviewer_comment: string | null
          sealed_at: string | null
          signed_accuracy_m: number | null
          signed_latitude: number | null
          signed_longitude: number | null
          solutions: string | null
          stamped_pv_name: string | null
          stamped_pv_path: string | null
          stamped_pv_uploaded_at: string | null
          summary: string
          task_id: string
          technical_readings: Json
          time_spent: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          arrival_time?: string | null
          attachments?: Json | null
          checklist?: NonNullable<Json>
          client_consent_accepted?: boolean
          client_signature_path?: string | null
          client_signed_at?: string | null
          client_signer_email?: string | null
          client_signer_name?: string | null
          client_signer_role?: string | null
          created_at?: string
          delivery_status?: string
          departure_time?: string | null
          difficulties?: string | null
          employee_id?: string | null
          generated_report?: string | null
          id?: string
          integrity_sha256?: string | null
          integrity_schema?: string | null
          client_signature_sha256?: string | null
          signature_captured_offline?: boolean
          stamped_pv_sha256?: string | null
          reserve_lift_attachment_sha256?: string | null
          location?: string | null
          organization_id?: string
          quality_rating?: string | null
          recommendations?: string | null
          reference_code?: string | null
          reserve_lift_attachment_name?: string | null
          reserve_lift_attachment_path?: string | null
          reserve_lift_note?: string | null
          reserve_lifted_at?: string | null
          reserve_lifted_by?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_comment?: string | null
          sealed_at?: string | null
          signed_accuracy_m?: number | null
          signed_latitude?: number | null
          signed_longitude?: number | null
          solutions?: string | null
          stamped_pv_name?: string | null
          stamped_pv_path?: string | null
          stamped_pv_uploaded_at?: string | null
          summary: string
          task_id: string
          technical_readings?: Json
          time_spent?: number | null
          updated_at?: string
        }
        Update: {
          arrival_time?: string | null
          attachments?: Json | null
          checklist?: NonNullable<Json>
          client_consent_accepted?: boolean
          client_signature_path?: string | null
          client_signed_at?: string | null
          client_signer_email?: string | null
          client_signer_name?: string | null
          client_signer_role?: string | null
          created_at?: string
          delivery_status?: string
          departure_time?: string | null
          difficulties?: string | null
          employee_id?: string | null
          generated_report?: string | null
          id?: string
          integrity_sha256?: string | null
          integrity_schema?: string | null
          client_signature_sha256?: string | null
          signature_captured_offline?: boolean
          stamped_pv_sha256?: string | null
          reserve_lift_attachment_sha256?: string | null
          location?: string | null
          organization_id?: string
          quality_rating?: string | null
          recommendations?: string | null
          reference_code?: string | null
          reserve_lift_attachment_name?: string | null
          reserve_lift_attachment_path?: string | null
          reserve_lift_note?: string | null
          reserve_lifted_at?: string | null
          reserve_lifted_by?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_comment?: string | null
          sealed_at?: string | null
          signed_accuracy_m?: number | null
          signed_latitude?: number | null
          signed_longitude?: number | null
          solutions?: string | null
          stamped_pv_name?: string | null
          stamped_pv_path?: string | null
          stamped_pv_uploaded_at?: string | null
          summary?: string
          task_id?: string
          technical_readings?: Json
          time_spent?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_reports_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_reports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_reports_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "app_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_reports_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "project_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      verify_report_integrity: {
        Args: { p_report_id: string }
        Returns: {
          integrity_schema: string | null
          stored_sha256: string | null
          recomputed_sha256: string | null
          is_intact: boolean | null
        }[]
      }
      review_task_report: {
        Args: {
          p_report_id: string
          p_status: string
          p_comment?: string | null
          p_close_task?: boolean
        }
        Returns: Database["public"]["Tables"]["task_reports"]["Row"]
      }
      decide_extension_request: {
        Args: {
          p_request_id: string
          p_status: string
          p_admin_response?: string | null
        }
        Returns: Database["public"]["Tables"]["extension_requests"]["Row"]
      }
      create_reception_link: {
        Args: {
          p_report_id: string
          p_purpose: string
          p_valid_days?: number
          p_recipient_email?: string | null
        }
        Returns: { token: string; token_id: string; expires_at: string }[]
      }
      get_reception: {
        Args: { p_token: string }
        Returns: Json
      }
      submit_reception: {
        Args: {
          p_token: string
          p_decision: string
          p_signer_name: string
          p_signer_role?: string | null
          p_signer_email?: string | null
          p_comment?: string | null
          p_consent?: boolean
        }
        Returns: Json
      }
      submit_reception_v2: {
        Args: {
          p_token: string
          p_decision: string
          p_signer_name: string
          p_signer_role?: string | null
          p_signer_email?: string | null
          p_comment?: string | null
          p_consent?: boolean
          p_signature_data_url?: string | null
          p_stamped_scan_data_url?: string | null
          p_stamped_scan_name?: string | null
          p_channel?: string
        }
        Returns: Json
      }
      get_my_account_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          role: string
          organization_active: boolean
          organization_name: string | null
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

