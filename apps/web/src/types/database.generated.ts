export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      audit_events: {
        Row: {
          actor_membership_id: string | null;
          actor_user_id: string | null;
          audience: Database['public']['Enums']['audit_audience'];
          command_name: string;
          event_type: string;
          from_state: string | null;
          id: string;
          idempotency_key: string | null;
          metadata: Json;
          occurred_at: string;
          resource_id: string;
          resource_type: string;
          state_version: number | null;
          tenant_id: string;
          to_state: string | null;
        };
        Insert: {
          actor_membership_id?: string | null;
          actor_user_id?: string | null;
          audience: Database['public']['Enums']['audit_audience'];
          command_name: string;
          event_type: string;
          from_state?: string | null;
          id?: string;
          idempotency_key?: string | null;
          metadata?: Json;
          occurred_at?: string;
          resource_id: string;
          resource_type: string;
          state_version?: number | null;
          tenant_id: string;
          to_state?: string | null;
        };
        Update: {
          actor_membership_id?: string | null;
          actor_user_id?: string | null;
          audience?: Database['public']['Enums']['audit_audience'];
          command_name?: string;
          event_type?: string;
          from_state?: string | null;
          id?: string;
          idempotency_key?: string | null;
          metadata?: Json;
          occurred_at?: string;
          resource_id?: string;
          resource_type?: string;
          state_version?: number | null;
          tenant_id?: string;
          to_state?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'audit_events_actor_membership_fk';
            columns: ['tenant_id', 'actor_membership_id'];
            isOneToOne: false;
            referencedRelation: 'tenant_memberships';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'audit_events_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      case_messages: {
        Row: {
          author_membership_id: string;
          body: string;
          case_id: string;
          created_at: string;
          id: string;
          kind: Database['public']['Enums']['case_message_kind'];
          tenant_id: string;
          visibility: Database['public']['Enums']['message_visibility'];
        };
        Insert: {
          author_membership_id: string;
          body: string;
          case_id: string;
          created_at?: string;
          id?: string;
          kind: Database['public']['Enums']['case_message_kind'];
          tenant_id: string;
          visibility: Database['public']['Enums']['message_visibility'];
        };
        Update: {
          author_membership_id?: string;
          body?: string;
          case_id?: string;
          created_at?: string;
          id?: string;
          kind?: Database['public']['Enums']['case_message_kind'];
          tenant_id?: string;
          visibility?: Database['public']['Enums']['message_visibility'];
        };
        Relationships: [
          {
            foreignKeyName: 'case_messages_author_fk';
            columns: ['tenant_id', 'author_membership_id'];
            isOneToOne: false;
            referencedRelation: 'tenant_memberships';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'case_messages_case_fk';
            columns: ['tenant_id', 'case_id'];
            isOneToOne: false;
            referencedRelation: 'support_cases';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'case_messages_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      command_keys: {
        Row: {
          actor_membership_id: string;
          actor_user_id: string;
          command_name: string;
          completed_at: string | null;
          created_at: string;
          id: string;
          idempotency_key: string;
          resource_id: string | null;
          response: Json | null;
          tenant_id: string;
        };
        Insert: {
          actor_membership_id: string;
          actor_user_id: string;
          command_name: string;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key: string;
          resource_id?: string | null;
          response?: Json | null;
          tenant_id: string;
        };
        Update: {
          actor_membership_id?: string;
          actor_user_id?: string;
          command_name?: string;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          idempotency_key?: string;
          resource_id?: string | null;
          response?: Json | null;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'command_keys_actor_membership_fk';
            columns: ['tenant_id', 'actor_membership_id'];
            isOneToOne: false;
            referencedRelation: 'tenant_memberships';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'command_keys_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      customer_accounts: {
        Row: {
          created_at: string;
          display_name: string;
          id: string;
          is_active: boolean;
          reference_code: string;
          tenant_id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          display_name: string;
          id?: string;
          is_active?: boolean;
          reference_code: string;
          tenant_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          id?: string;
          is_active?: boolean;
          reference_code?: string;
          tenant_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'customer_accounts_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      information_requests: {
        Row: {
          cancelled_at: string | null;
          case_id: string;
          due_at: string;
          id: string;
          provided_at: string | null;
          request_text: string;
          requested_at: string;
          requested_by_membership_id: string;
          status: Database['public']['Enums']['information_request_status'];
          tenant_id: string;
        };
        Insert: {
          cancelled_at?: string | null;
          case_id: string;
          due_at: string;
          id?: string;
          provided_at?: string | null;
          request_text: string;
          requested_at?: string;
          requested_by_membership_id: string;
          status?: Database['public']['Enums']['information_request_status'];
          tenant_id: string;
        };
        Update: {
          cancelled_at?: string | null;
          case_id?: string;
          due_at?: string;
          id?: string;
          provided_at?: string | null;
          request_text?: string;
          requested_at?: string;
          requested_by_membership_id?: string;
          status?: Database['public']['Enums']['information_request_status'];
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'information_requests_case_fk';
            columns: ['tenant_id', 'case_id'];
            isOneToOne: false;
            referencedRelation: 'support_cases';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'information_requests_requester_fk';
            columns: ['tenant_id', 'requested_by_membership_id'];
            isOneToOne: false;
            referencedRelation: 'tenant_memberships';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'information_requests_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          display_name: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      rate_limit_records: {
        Row: {
          action_name: string;
          created_at: string;
          principal_key: string;
          request_count: number;
          tenant_id: string;
          updated_at: string;
          window_start: string;
        };
        Insert: {
          action_name: string;
          created_at?: string;
          principal_key: string;
          request_count: number;
          tenant_id: string;
          updated_at?: string;
          window_start: string;
        };
        Update: {
          action_name?: string;
          created_at?: string;
          principal_key?: string;
          request_count?: number;
          tenant_id?: string;
          updated_at?: string;
          window_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'rate_limit_records_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      support_cases: {
        Row: {
          ai_condition: string;
          assigned_membership_id: string | null;
          cancelled_at: string | null;
          case_number: string;
          created_at: string;
          created_by_membership_id: string;
          customer_account_id: string;
          customer_user_id: string;
          description: string;
          id: string;
          order_reference: string | null;
          reported_category: Database['public']['Enums']['reported_case_category'];
          resolution_code: string | null;
          resolution_summary: string | null;
          resolved_at: string | null;
          state_version: number;
          status: Database['public']['Enums']['case_status'];
          subject: string;
          submitted_at: string | null;
          tenant_id: string;
          updated_at: string;
          workflow_type: Database['public']['Enums']['case_workflow_type'];
        };
        Insert: {
          ai_condition?: string;
          assigned_membership_id?: string | null;
          cancelled_at?: string | null;
          case_number: string;
          created_at?: string;
          created_by_membership_id: string;
          customer_account_id: string;
          customer_user_id: string;
          description: string;
          id?: string;
          order_reference?: string | null;
          reported_category: Database['public']['Enums']['reported_case_category'];
          resolution_code?: string | null;
          resolution_summary?: string | null;
          resolved_at?: string | null;
          state_version?: number;
          status?: Database['public']['Enums']['case_status'];
          subject: string;
          submitted_at?: string | null;
          tenant_id: string;
          updated_at?: string;
          workflow_type?: Database['public']['Enums']['case_workflow_type'];
        };
        Update: {
          ai_condition?: string;
          assigned_membership_id?: string | null;
          cancelled_at?: string | null;
          case_number?: string;
          created_at?: string;
          created_by_membership_id?: string;
          customer_account_id?: string;
          customer_user_id?: string;
          description?: string;
          id?: string;
          order_reference?: string | null;
          reported_category?: Database['public']['Enums']['reported_case_category'];
          resolution_code?: string | null;
          resolution_summary?: string | null;
          resolved_at?: string | null;
          state_version?: number;
          status?: Database['public']['Enums']['case_status'];
          subject?: string;
          submitted_at?: string | null;
          tenant_id?: string;
          updated_at?: string;
          workflow_type?: Database['public']['Enums']['case_workflow_type'];
        };
        Relationships: [
          {
            foreignKeyName: 'support_cases_assignee_fk';
            columns: ['tenant_id', 'assigned_membership_id'];
            isOneToOne: false;
            referencedRelation: 'tenant_memberships';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'support_cases_creator_fk';
            columns: ['tenant_id', 'created_by_membership_id'];
            isOneToOne: false;
            referencedRelation: 'tenant_memberships';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'support_cases_customer_account_fk';
            columns: ['tenant_id', 'customer_account_id'];
            isOneToOne: false;
            referencedRelation: 'customer_accounts';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'support_cases_customer_tenant_fk';
            columns: ['tenant_id', 'customer_user_id'];
            isOneToOne: false;
            referencedRelation: 'customer_accounts';
            referencedColumns: ['tenant_id', 'user_id'];
          },
          {
            foreignKeyName: 'support_cases_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      tenant_memberships: {
        Row: {
          activated_at: string | null;
          created_at: string;
          disabled_at: string | null;
          disabled_by_membership_id: string | null;
          id: string;
          invited_at: string;
          invited_by_membership_id: string | null;
          role: Database['public']['Enums']['membership_role'];
          status: Database['public']['Enums']['membership_status'];
          tenant_id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          activated_at?: string | null;
          created_at?: string;
          disabled_at?: string | null;
          disabled_by_membership_id?: string | null;
          id?: string;
          invited_at?: string;
          invited_by_membership_id?: string | null;
          role: Database['public']['Enums']['membership_role'];
          status?: Database['public']['Enums']['membership_status'];
          tenant_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          activated_at?: string | null;
          created_at?: string;
          disabled_at?: string | null;
          disabled_by_membership_id?: string | null;
          id?: string;
          invited_at?: string;
          invited_by_membership_id?: string | null;
          role?: Database['public']['Enums']['membership_role'];
          status?: Database['public']['Enums']['membership_status'];
          tenant_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'tenant_memberships_disabler_fk';
            columns: ['tenant_id', 'disabled_by_membership_id'];
            isOneToOne: false;
            referencedRelation: 'tenant_memberships';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'tenant_memberships_inviter_fk';
            columns: ['tenant_id', 'invited_by_membership_id'];
            isOneToOne: false;
            referencedRelation: 'tenant_memberships';
            referencedColumns: ['tenant_id', 'id'];
          },
          {
            foreignKeyName: 'tenant_memberships_tenant_id_fkey';
            columns: ['tenant_id'];
            isOneToOne: false;
            referencedRelation: 'tenants';
            referencedColumns: ['id'];
          },
        ];
      };
      tenants: {
        Row: {
          case_prefix: string;
          created_at: string;
          id: string;
          name: string;
          slug: string;
          status: Database['public']['Enums']['tenant_status'];
          timezone: string;
          updated_at: string;
        };
        Insert: {
          case_prefix: string;
          created_at?: string;
          id?: string;
          name: string;
          slug: string;
          status?: Database['public']['Enums']['tenant_status'];
          timezone: string;
          updated_at?: string;
        };
        Update: {
          case_prefix?: string;
          created_at?: string;
          id?: string;
          name?: string;
          slug?: string;
          status?: Database['public']['Enums']['tenant_status'];
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      app_activate_own_invited_memberships: {
        Args: { p_idempotency_key: string };
        Returns: Json;
      };
      app_add_case_message: {
        Args: {
          p_body: string;
          p_case_id: string;
          p_expected_state_version: number;
          p_idempotency_key: string;
          p_internal: boolean;
        };
        Returns: Json;
      };
      app_cancel_case: {
        Args: {
          p_case_id: string;
          p_expected_state_version: number;
          p_idempotency_key: string;
        };
        Returns: Json;
      };
      app_claim_case: {
        Args: {
          p_case_id: string;
          p_expected_state_version: number;
          p_idempotency_key: string;
        };
        Returns: Json;
      };
      app_close_case_without_action: {
        Args: {
          p_case_id: string;
          p_expected_state_version: number;
          p_idempotency_key: string;
          p_resolution_code: string;
          p_resolution_summary: string;
        };
        Returns: Json;
      };
      app_create_case: {
        Args: {
          p_description: string;
          p_idempotency_key: string;
          p_order_reference: string;
          p_reported_category: Database['public']['Enums']['reported_case_category'];
          p_subject: string;
          p_submit: boolean;
          p_tenant_slug: string;
        };
        Returns: Json;
      };
      app_current_session_active: { Args: never; Returns: boolean };
      app_disable_membership: {
        Args: { p_idempotency_key: string; p_membership_id: string };
        Returns: Json;
      };
      app_edit_case_draft: {
        Args: {
          p_case_id: string;
          p_description: string;
          p_expected_state_version: number;
          p_idempotency_key: string;
          p_order_reference: string;
          p_reported_category: Database['public']['Enums']['reported_case_category'];
          p_subject: string;
        };
        Returns: Json;
      };
      app_membership_invite_result: {
        Args: { p_idempotency_key: string; p_tenant_slug: string };
        Returns: Json;
      };
      app_provide_case_information: {
        Args: {
          p_case_id: string;
          p_expected_state_version: number;
          p_idempotency_key: string;
          p_response_text: string;
        };
        Returns: Json;
      };
      app_record_membership_invite: {
        Args: {
          p_customer_reference: string;
          p_display_name: string;
          p_idempotency_key: string;
          p_invited_user_id: string;
          p_role: Database['public']['Enums']['membership_role'];
          p_tenant_slug: string;
        };
        Returns: Json;
      };
      app_request_case_information: {
        Args: {
          p_case_id: string;
          p_expected_state_version: number;
          p_idempotency_key: string;
          p_request_text: string;
        };
        Returns: Json;
      };
      app_submit_case: {
        Args: {
          p_case_id: string;
          p_expected_state_version: number;
          p_idempotency_key: string;
        };
        Returns: Json;
      };
    };
    Enums: {
      audit_audience: 'CUSTOMER' | 'STAFF' | 'ADMIN';
      case_message_kind:
        | 'MESSAGE'
        | 'INTERNAL_NOTE'
        | 'INFORMATION_REQUEST'
        | 'INFORMATION_RESPONSE'
        | 'SYSTEM_STATUS';
      case_status:
        | 'DRAFT'
        | 'SUBMITTED'
        | 'NEEDS_INFO'
        | 'IN_REVIEW'
        | 'PENDING_APPROVAL'
        | 'ESCALATED'
        | 'ACTION_IN_PROGRESS'
        | 'RESOLVED'
        | 'CANCELLED';
      case_workflow_type: 'UNCLASSIFIED' | 'REFUND';
      information_request_status: 'OPEN' | 'PROVIDED' | 'CANCELLED';
      membership_role: 'customer' | 'agent' | 'approver' | 'administrator';
      membership_status: 'INVITED' | 'ACTIVE' | 'INACTIVE';
      message_visibility: 'CUSTOMER' | 'INTERNAL';
      reported_case_category:
        | 'REFUND_REQUEST'
        | 'BILLING_CLARIFICATION'
        | 'DELIVERY_OR_ORDER_ISSUE'
        | 'ACCOUNT_ACCESS_OR_SECURITY'
        | 'BUG_REPORT'
        | 'FEATURE_REQUEST'
        | 'OTHER';
      tenant_status: 'ACTIVE' | 'SUSPENDED';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      audit_audience: ['CUSTOMER', 'STAFF', 'ADMIN'],
      case_message_kind: [
        'MESSAGE',
        'INTERNAL_NOTE',
        'INFORMATION_REQUEST',
        'INFORMATION_RESPONSE',
        'SYSTEM_STATUS',
      ],
      case_status: [
        'DRAFT',
        'SUBMITTED',
        'NEEDS_INFO',
        'IN_REVIEW',
        'PENDING_APPROVAL',
        'ESCALATED',
        'ACTION_IN_PROGRESS',
        'RESOLVED',
        'CANCELLED',
      ],
      case_workflow_type: ['UNCLASSIFIED', 'REFUND'],
      information_request_status: ['OPEN', 'PROVIDED', 'CANCELLED'],
      membership_role: ['customer', 'agent', 'approver', 'administrator'],
      membership_status: ['INVITED', 'ACTIVE', 'INACTIVE'],
      message_visibility: ['CUSTOMER', 'INTERNAL'],
      reported_case_category: [
        'REFUND_REQUEST',
        'BILLING_CLARIFICATION',
        'DELIVERY_OR_ORDER_ISSUE',
        'ACCOUNT_ACCESS_OR_SECURITY',
        'BUG_REPORT',
        'FEATURE_REQUEST',
        'OTHER',
      ],
      tenant_status: ['ACTIVE', 'SUSPENDED'],
    },
  },
} as const;
