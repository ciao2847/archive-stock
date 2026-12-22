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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      bundle_fulfillment_items: {
        Row: { bundle_order_id: number; product_id: string; quantity: number; unit_price: number }
        Insert: { bundle_order_id: number; product_id: string; quantity: number; unit_price: number }
        Update: { bundle_order_id?: number; product_id?: string; quantity?: number; unit_price?: number }
        Relationships: [
          { foreignKeyName: "bundle_fulfillment_items_bundle_order_id_fkey"; columns: ["bundle_order_id"]; isOneToOne: false; referencedRelation: "bundle_claim_orders"; referencedColumns: ["id"] },
          { foreignKeyName: "bundle_fulfillment_items_product_id_fkey"; columns: ["product_id"]; isOneToOne: false; referencedRelation: "products"; referencedColumns: ["id"] }
        ]
      }

      bundle_claim_campaigns: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          enabled: boolean
          id: number
          owner_id: string
          public_token: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string
          enabled?: boolean
          id?: never
          owner_id: string
          public_token?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string
          enabled?: boolean
          id?: never
          owner_id?: string
          public_token?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bundle_claim_campaigns_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bundle_claim_campaigns_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "inventory_databases"
            referencedColumns: ["id"]
          },
        ]
      }
      bundle_claim_order_images: {
        Row: {
          byte_size: number
          created_at: string
          id: number
          media_type: string
          order_id: number
          original_filename: string
          product_amount: number | null
          product_name: string | null
          received_product_id: string | null
          sort_order: number
          storage_path: string
        }
        Insert: {
          byte_size: number
          created_at?: string
          id?: never
          media_type: string
          order_id: number
          original_filename: string
          product_amount?: number | null
          product_name?: string | null
          received_product_id?: string | null
          sort_order?: number
          storage_path: string
        }
        Update: {
          byte_size?: number
          created_at?: string
          id?: never
          media_type?: string
          order_id?: number
          original_filename?: string
          product_amount?: number | null
          product_name?: string | null
          received_product_id?: string | null
          sort_order?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "bundle_claim_order_images_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "bundle_claim_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bundle_claim_order_images_received_product_id_fkey"
            columns: ["received_product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      bundle_claim_orders: {
        Row: {
          campaign_id: number | null
          confirmation_code: string
          confirmation_request_id: string | null
          confirmed_at: string | null
          created_at: string
          created_by: string | null
          customer_hint: string | null
          customer_nickname: string | null
          customer_notes: string | null
          customer_phone: string | null
          customer_phone_normalized: string | null
          description: string | null
          expires_at: string | null
          id: number
          outbound_checked_at: string | null
          outbound_checked_by: string | null
          owner_id: string
          public_token: string
          receiving_checked_at: string | null
          receiving_checked_by: string | null
          status: string
          title: string
          total_amount: number
          updated_at: string
        }
        Insert: {
          campaign_id?: number | null
          confirmation_code?: string
          confirmation_request_id?: string | null
          confirmed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_hint?: string | null
          customer_nickname?: string | null
          customer_notes?: string | null
          customer_phone?: string | null
          customer_phone_normalized?: string | null
          description?: string | null
          expires_at?: string | null
          id?: never
          outbound_checked_at?: string | null
          outbound_checked_by?: string | null
          owner_id: string
          public_token?: string
          receiving_checked_at?: string | null
          receiving_checked_by?: string | null
          status?: string
          title?: string
          total_amount: number
          updated_at?: string
        }
        Update: {
          campaign_id?: number | null
          confirmation_code?: string
          confirmation_request_id?: string | null
          confirmed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_hint?: string | null
          customer_nickname?: string | null
          customer_notes?: string | null
          customer_phone?: string | null
          customer_phone_normalized?: string | null
          description?: string | null
          expires_at?: string | null
          id?: never
          outbound_checked_at?: string | null
          outbound_checked_by?: string | null
          owner_id?: string
          public_token?: string
          receiving_checked_at?: string | null
          receiving_checked_by?: string | null
          status?: string
          title?: string
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bundle_claim_orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bundle_claim_orders_outbound_checked_by_fkey"
            columns: ["outbound_checked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bundle_claim_orders_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "inventory_databases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bundle_claim_orders_receiving_checked_by_fkey"
            columns: ["receiving_checked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bundle_orders_campaign_owner_fk"
            columns: ["campaign_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "bundle_claim_campaigns"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      bundle_claim_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: number
          note: string | null
          order_id: number
          payer_account_last_five: string | null
          transferred_at: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: never
          note?: string | null
          order_id: number
          payer_account_last_five?: string | null
          transferred_at: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: never
          note?: string | null
          order_id?: number
          payer_account_last_five?: string | null
          transferred_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bundle_claim_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bundle_claim_payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "bundle_claim_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      claim_form_products: {
        Row: {
          display_name: string
          form_id: number
          is_enabled: boolean
          legacy_display_name: string | null
          max_quantity_per_customer: number
          product_id: string
          published_at: string
          sort_order: number
          unit_price: number
        }
        Insert: {
          display_name: string
          form_id: number
          is_enabled?: boolean
          legacy_display_name?: string | null
          max_quantity_per_customer?: number
          product_id: string
          published_at?: string
          sort_order?: number
          unit_price: number
        }
        Update: {
          display_name?: string
          form_id?: number
          is_enabled?: boolean
          legacy_display_name?: string | null
          max_quantity_per_customer?: number
          product_id?: string
          published_at?: string
          sort_order?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "claim_form_products_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "claim_forms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claim_form_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      claim_forms: {
        Row: {
          banner_image_path: string | null
          banner_position_x: number
          banner_position_y: number
          closes_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: number
          is_open: boolean
          owner_id: string
          public_token: string
          theme_background_color: string
          theme_header_text_color: string
          theme_primary_color: string
          theme_surface_color: string
          title: string
          updated_at: string
        }
        Insert: {
          banner_image_path?: string | null
          banner_position_x?: number
          banner_position_y?: number
          closes_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: never
          is_open?: boolean
          owner_id: string
          public_token?: string
          theme_background_color?: string
          theme_header_text_color?: string
          theme_primary_color?: string
          theme_surface_color?: string
          title: string
          updated_at?: string
        }
        Update: {
          banner_image_path?: string | null
          banner_position_x?: number
          banner_position_y?: number
          closes_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: never
          is_open?: boolean
          owner_id?: string
          public_token?: string
          theme_background_color?: string
          theme_header_text_color?: string
          theme_primary_color?: string
          theme_surface_color?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "claim_forms_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claim_forms_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "inventory_databases"
            referencedColumns: ["id"]
          },
        ]
      }
      claim_submission_items: {
        Row: {
          created_at: string
          id: number
          product_id: string | null
          product_name: string
          product_sku: string
          quantity: number
          submission_id: number
          unit_price: number
        }
        Insert: {
          created_at?: string
          id?: never
          product_id?: string | null
          product_name: string
          product_sku: string
          quantity: number
          submission_id: number
          unit_price: number
        }
        Update: {
          created_at?: string
          id?: never
          product_id?: string | null
          product_name?: string
          product_sku?: string
          quantity?: number
          submission_id?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "claim_submission_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claim_submission_items_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "claim_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      claim_submission_payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          id: number
          note: string | null
          payer_account_last_five: string | null
          submission_id: number
          transferred_at: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          id?: never
          note?: string | null
          payer_account_last_five?: string | null
          submission_id: number
          transferred_at: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: never
          note?: string | null
          payer_account_last_five?: string | null
          submission_id?: number
          transferred_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "claim_submission_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claim_submission_payments_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "claim_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      claim_submissions: {
        Row: {
          confirmation_code: string
          created_at: string
          form_id: number
          id: number
          nickname: string
          notes: string | null
          payment_status: string
          phone: string
          phone_normalized: string
          request_id: string
        }
        Insert: {
          confirmation_code?: string
          created_at?: string
          form_id: number
          id?: never
          nickname: string
          notes?: string | null
          payment_status?: string
          phone: string
          phone_normalized: string
          request_id: string
        }
        Update: {
          confirmation_code?: string
          created_at?: string
          form_id?: number
          id?: never
          nickname?: string
          notes?: string | null
          payment_status?: string
          phone?: string
          phone_normalized?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "claim_submissions_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "claim_forms"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          contact: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          nickname: string | null
          notes: string | null
          owner_id: string
        }
        Insert: {
          contact?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          nickname?: string | null
          notes?: string | null
          owner_id?: string
        }
        Update: {
          contact?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          nickname?: string | null
          notes?: string | null
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_database_members: {
        Row: {
          created_at: string
          inventory_id: string
          is_owner: boolean
          user_id: string
        }
        Insert: {
          created_at?: string
          inventory_id: string
          is_owner?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          inventory_id?: string
          is_owner?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_database_members_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory_databases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_database_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_cost_batches: {
        Row: { id: string; owner_id: string; product_id: string; quantity: number; written_off: number; unit_cost: number | null; total_cost: number | null; written_off_cost: number | null; fifo_position: number; fifo_path: number[]; received_at: string; notes: string; revision: number; updated_at: string }
        Insert: { id?: string; owner_id: string; product_id: string; quantity: number; written_off?: number; unit_cost?: number | null; total_cost?: number | null; written_off_cost?: number | null; received_at?: string; notes?: string; revision?: number; updated_at?: string }
        Update: { unit_cost?: number | null; total_cost?: number | null; notes?: string; revision?: number; written_off?: number }
        Relationships: []
      }
      inventory_cost_allocations: {
        Row: { batch_id: string; order_item_id: string; quantity: number; cost_amount: number | null }
        Insert: { batch_id: string; order_item_id: string; quantity: number; cost_amount?: number | null }
        Update: { quantity?: number; cost_amount?: number | null }
        Relationships: []
      }
      inventory_databases: {
        Row: {
          accounting_mode: "period_total" | "product_fifo"
          bundle_menu_enabled: boolean
          bundle_menu_token: string
          claim_bank_account: string | null
          claim_bank_account_name: string | null
          claim_bank_branch: string | null
          claim_bank_code: string | null
          claim_bank_name: string | null
          claim_banner_image_path: string | null
          claim_banner_position_x: number
          claim_banner_position_y: number
          claim_completion_message: string | null
          claim_theme_background_color: string
          claim_theme_header_text_color: string
          claim_theme_primary_color: string
          claim_theme_surface_color: string
          claim_transfer_enabled: boolean
          created_at: string
          created_by: string
          id: string
          name: string
          official_line_id: string | null
          qr_destination_url: string | null
          qr_other_destination_url: string | null
          qr_shopee_destination_url: string | null
          updated_at: string
        }
        Insert: {
          accounting_mode?: "period_total" | "product_fifo"
          bundle_menu_enabled?: boolean
          bundle_menu_token?: string
          claim_bank_account?: string | null
          claim_bank_account_name?: string | null
          claim_bank_branch?: string | null
          claim_bank_code?: string | null
          claim_bank_name?: string | null
          claim_banner_image_path?: string | null
          claim_banner_position_x?: number
          claim_banner_position_y?: number
          claim_completion_message?: string | null
          claim_theme_background_color?: string
          claim_theme_header_text_color?: string
          claim_theme_primary_color?: string
          claim_theme_surface_color?: string
          claim_transfer_enabled?: boolean
          created_at?: string
          created_by: string
          id: string
          name: string
          official_line_id?: string | null
          qr_destination_url?: string | null
          qr_other_destination_url?: string | null
          qr_shopee_destination_url?: string | null
          updated_at?: string
        }
        Update: {
          accounting_mode?: "period_total" | "product_fifo"
          bundle_menu_enabled?: boolean
          bundle_menu_token?: string
          claim_bank_account?: string | null
          claim_bank_account_name?: string | null
          claim_bank_branch?: string | null
          claim_bank_code?: string | null
          claim_bank_name?: string | null
          claim_banner_image_path?: string | null
          claim_banner_position_x?: number
          claim_banner_position_y?: number
          claim_completion_message?: string | null
          claim_theme_background_color?: string
          claim_theme_header_text_color?: string
          claim_theme_primary_color?: string
          claim_theme_surface_color?: string
          claim_transfer_enabled?: boolean
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          official_line_id?: string | null
          qr_destination_url?: string | null
          qr_other_destination_url?: string | null
          qr_shopee_destination_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_databases_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_databases_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      location_movements: {
        Row: {
          from_location_id: string | null
          id: string
          moved_at: string
          moved_by: string | null
          product_id: string
          to_location_id: string
        }
        Insert: {
          from_location_id?: string | null
          id?: string
          moved_at?: string
          moved_by?: string | null
          product_id: string
          to_location_id: string
        }
        Update: {
          from_location_id?: string | null
          id?: string
          moved_at?: string
          moved_by?: string | null
          product_id?: string
          to_location_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_movements_from_location_id_fkey"
            columns: ["from_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_movements_moved_by_fkey"
            columns: ["moved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_movements_to_location_id_fkey"
            columns: ["to_location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          bin: number | null
          cabinet: string | null
          code: string
          created_at: string
          description: string | null
          id: string
          owner_id: string
          shelf: number | null
        }
        Insert: {
          bin?: number | null
          cabinet?: string | null
          code: string
          created_at?: string
          description?: string | null
          id?: string
          owner_id?: string
          shelf?: number | null
        }
        Update: {
          bin?: number | null
          cabinet?: string | null
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          owner_id?: string
          shelf?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "locations_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          id: string
          order_id: string
          packed_quantity: number
          product_id: string
          quantity: number
          scanned_quantity: number
          unit_price: number
        }
        Insert: {
          id?: string
          order_id: string
          packed_quantity?: number
          product_id: string
          quantity?: number
          scanned_quantity?: number
          unit_price?: number
        }
        Update: {
          id?: string
          order_id?: string
          packed_quantity?: number
          product_id?: string
          quantity?: number
          scanned_quantity?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          claim_submission_id: number | null
          bundle_claim_order_id: number | null
          created_at: string
          created_by: string | null
          customer_id: string | null
          deleted_at: string | null
          deleted_by: string | null
          stall_payment_method: string
          discount: number
          id: string
          notes: string | null
          stall_revision: number
          stall_note: string
          order_no: string
          owner_id: string
          packed_at: string | null
          packed_by: string | null
          payment_status: string
          platform_fee: number
          sales_channel: string
          seller_shipping_cost: number
          shipped_at: string | null
          shipping_income: number
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
        }
        Insert: {
          claim_submission_id?: number | null
          bundle_claim_order_id?: number | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          stall_payment_method?: string
          discount?: number
          id?: string
          notes?: string | null
          stall_revision?: number
          stall_note?: string
          order_no?: string
          owner_id?: string
          packed_at?: string | null
          packed_by?: string | null
          payment_status?: string
          platform_fee?: number
          sales_channel?: string
          seller_shipping_cost?: number
          shipped_at?: string | null
          shipping_income?: number
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
        }
        Update: {
          claim_submission_id?: number | null
          bundle_claim_order_id?: number | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          stall_payment_method?: string
          discount?: number
          id?: string
          notes?: string | null
          stall_revision?: number
          stall_note?: string
          order_no?: string
          owner_id?: string
          packed_at?: string | null
          packed_by?: string | null
          payment_status?: string
          platform_fee?: number
          sales_channel?: string
          seller_shipping_cost?: number
          shipped_at?: string | null
          shipping_income?: number
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_deleted_by_fkey"
            columns: ["deleted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_packed_by_fkey"
            columns: ["packed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      packing_package_items: {
        Row: {
          created_at: string
          id: string
          order_id: string
          order_item_id: string
          package_id: string
          product_id: string
          quantity: number
        }
        Insert: {
          created_at?: string
          id?: string
          order_id: string
          order_item_id: string
          package_id: string
          product_id: string
          quantity: number
        }
        Update: {
          created_at?: string
          id?: string
          order_id?: string
          order_item_id?: string
          package_id?: string
          product_id?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "packing_package_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packing_package_items_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packing_package_items_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packing_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packing_package_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      packing_packages: {
        Row: {
          created_at: string
          created_by: string
          customer_key: string
          customer_name: string
          id: string
          owner_id: string
          package_no: string
          packed_at: string | null
          packed_by: string | null
          shipped_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          customer_key: string
          customer_name: string
          id?: string
          owner_id: string
          package_no?: string
          packed_at?: string | null
          packed_by?: string | null
          shipped_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          customer_key?: string
          customer_name?: string
          id?: string
          owner_id?: string
          package_no?: string
          packed_at?: string | null
          packed_by?: string | null
          shipped_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "packing_packages_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packing_packages_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packing_packages_packed_by_fkey"
            columns: ["packed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      packing_scans: {
        Row: {
          id: string
          is_valid: boolean
          order_id: string
          order_item_id: string | null
          package_id: string | null
          product_id: string
          scan_method: string
          scanned_at: string
          scanned_by: string
        }
        Insert: {
          id?: string
          is_valid: boolean
          order_id: string
          order_item_id?: string | null
          package_id?: string | null
          product_id: string
          scan_method?: string
          scanned_at?: string
          scanned_by: string
        }
        Update: {
          id?: string
          is_valid?: boolean
          order_id?: string
          order_item_id?: string | null
          package_id?: string | null
          product_id?: string
          scan_method?: string
          scanned_at?: string
          scanned_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "packing_scans_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packing_scans_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packing_scans_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packing_packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packing_scans_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packing_scans_scanned_by_fkey"
            columns: ["scanned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      product_qr_labels: {
        Row: {
          batch_code: string | null
          created_at: string
          id: string
          printed_at: string | null
          printed_by: string | null
          product_id: string
          status: string
          token: string
          used_at: string | null
          used_by: string | null
          used_order_id: string | null
        }
        Insert: {
          batch_code?: string | null
          created_at?: string
          id?: string
          printed_at?: string | null
          printed_by?: string | null
          product_id: string
          status?: string
          token?: string
          used_at?: string | null
          used_by?: string | null
          used_order_id?: string | null
        }
        Update: {
          batch_code?: string | null
          created_at?: string
          id?: string
          printed_at?: string | null
          printed_by?: string | null
          product_id?: string
          status?: string
          token?: string
          used_at?: string | null
          used_by?: string | null
          used_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_qr_labels_printed_by_fkey"
            columns: ["printed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_qr_labels_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_qr_labels_used_by_fkey"
            columns: ["used_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_qr_labels_used_order_id_fkey"
            columns: ["used_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          purchase_unit_cost: number | null
          category: string
          cinema: string | null
          cost: number | null
          country: string | null
          created_at: string
          created_by: string | null
          description: string | null
          edition: string | null
          id: string
          identifying_features: string | null
          image_paths: string[] | null
          is_art_set: boolean | null
          merged_into_product_id: string | null
          merged_at: string | null
          merged_by: string | null
          location_id: string | null
          name: string
          preorder_item_name: string | null
          notes: string | null
          owner_id: string
          poster_crafts: string[] | null
          poster_format: string | null
          poster_size: string | null
          price: number | null
          release_date: string | null
          sku: string
          source: string | null
          status: Database["public"]["Enums"]["product_status"]
          stock: number
          style_name: string | null
          updated_at: string
          work_id: string | null
        }
        Insert: {
          purchase_unit_cost?: number | null
          category: string
          cinema?: string | null
          cost?: number | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          edition?: string | null
          id?: string
          identifying_features?: string | null
          image_paths?: string[] | null
          is_art_set?: boolean | null
          merged_into_product_id?: string | null
          merged_at?: string | null
          merged_by?: string | null
          location_id?: string | null
          name: string
          preorder_item_name?: string | null
          notes?: string | null
          owner_id?: string
          poster_crafts?: string[] | null
          poster_format?: string | null
          poster_size?: string | null
          price?: number | null
          release_date?: string | null
          sku?: string
          source?: string | null
          status?: Database["public"]["Enums"]["product_status"]
          stock?: number
          style_name?: string | null
          updated_at?: string
          work_id?: string | null
        }
        Update: {
          purchase_unit_cost?: number | null
          category?: string
          cinema?: string | null
          cost?: number | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          edition?: string | null
          id?: string
          identifying_features?: string | null
          image_paths?: string[] | null
          is_art_set?: boolean | null
          merged_into_product_id?: string | null
          merged_at?: string | null
          merged_by?: string | null
          location_id?: string | null
          name?: string
          preorder_item_name?: string | null
          notes?: string | null
          owner_id?: string
          poster_crafts?: string[] | null
          poster_format?: string | null
          poster_size?: string | null
          price?: number | null
          release_date?: string | null
          sku?: string
          source?: string | null
          status?: Database["public"]["Enums"]["product_status"]
          stock?: number
          style_name?: string | null
          updated_at?: string
          work_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_merged_into_product_id_fkey"
            columns: ["merged_into_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_merged_by_fkey"
            columns: ["merged_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_work_id_fkey"
            columns: ["work_id"]
            isOneToOne: false
            referencedRelation: "works"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
          inventory_owner_id: string
          role: Database["public"]["Enums"]["user_role"]
        }
        Insert: {
          created_at?: string
          display_name: string
          id: string
          inventory_owner_id: string
          role?: Database["public"]["Enums"]["user_role"]
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          inventory_owner_id?: string
          role?: Database["public"]["Enums"]["user_role"]
        }
        Relationships: [
          {
            foreignKeyName: "profiles_inventory_owner_id_fkey"
            columns: ["inventory_owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      settlement_orders: {
        Row: {
          order_id: string
          revenue: number
          settlement_id: string
        }
        Insert: {
          order_id: string
          revenue: number
          settlement_id: string
        }
        Update: {
          order_id?: string
          revenue?: number
          settlement_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "settlement_orders_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlement_orders_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "settlements"
            referencedColumns: ["id"]
          },
        ]
      }
      settlement_products: {
        Row: {
          cost: number
          product_id: string
          settlement_id: string
        }
        Insert: {
          cost: number
          product_id: string
          settlement_id: string
        }
        Update: {
          cost?: number
          product_id?: string
          settlement_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "settlement_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlement_products_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "settlements"
            referencedColumns: ["id"]
          },
        ]
      }
      settlements: {
        Row: {
          accounting_mode: string
          product_cost: number
          product_cost_details: Json
          cost: number
          cost_source: string
          created_at: string
          created_by: string
          id: string
          owner_id: string
          period_end: string | null
          period_start: string | null
          profit: number | null
          revenue: number
          settlement_no: string
        }
        Insert: {
          accounting_mode?: string
          product_cost?: number
          product_cost_details?: Json
          cost?: number
          cost_source?: string
          created_at?: string
          created_by: string
          id?: string
          owner_id?: string
          period_end?: string | null
          period_start?: string | null
          profit?: number | null
          revenue?: number
          settlement_no?: string
        }
        Update: {
          accounting_mode?: string
          product_cost?: number
          product_cost_details?: Json
          cost?: number
          cost_source?: string
          created_at?: string
          created_by?: string
          id?: string
          owner_id?: string
          period_end?: string | null
          period_start?: string | null
          profit?: number | null
          revenue?: number
          settlement_no?: string
        }
        Relationships: [
          {
            foreignKeyName: "settlements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlements_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_period_costs: {
        Row: { cost_entries: Json; share_rules: Json; id: string; owner_id: string; period_start: string; period_end: string; amount: number; calculator_path: string | null; evidence_paths: string[]; notes: string; revision: number; created_by: string; updated_by: string; created_at: string; updated_at: string }
        Insert: { cost_entries?: Json; share_rules?: Json; id?: string; owner_id: string; period_start: string; period_end: string; amount: number; calculator_path?: string | null; evidence_paths?: string[]; notes?: string; revision?: number; created_by: string; updated_by: string; created_at?: string; updated_at?: string }
        Update: { cost_entries?: Json; share_rules?: Json; amount?: number; calculator_path?: string | null; evidence_paths?: string[]; notes?: string; updated_by?: string }
        Relationships: []
      }
      financial_period_cost_revisions: {
        Row: { cost_entries: Json; share_rules: Json; cost_id: string; revision: number; owner_id: string; amount: number; calculator_path: string | null; evidence_paths: string[]; notes: string; changed_by: string; changed_at: string }
        Insert: { cost_entries?: Json; share_rules?: Json; cost_id: string; revision: number; owner_id: string; amount: number; calculator_path?: string | null; evidence_paths: string[]; notes: string; changed_by: string; changed_at?: string }
        Update: { cost_entries?: Json; share_rules?: Json; notes?: string }
        Relationships: []
      }
      works: {
        Row: {
          code: string
          created_at: string
          id: string
          image_path: string | null
          release_year: number | null
          title_en: string | null
          title_ja: string | null
          title_ko: string | null
          title_zh: string
        }
        Insert: {
          code?: string
          created_at?: string
          id?: string
          image_path?: string | null
          release_year?: number | null
          title_en?: string | null
          title_ja?: string | null
          title_ko?: string | null
          title_zh: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          image_path?: string | null
          release_year?: number | null
          title_en?: string | null
          title_ja?: string | null
          title_ko?: string | null
          title_zh?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      search_poster_inventory: {
        Args: { target: string; filters: Json; keywords: string[]; intent: string }
        Returns: Json
      }
      poster_search_allowed: {
        Args: {
          expected_role?: Database["public"]["Enums"]["user_role"]
          target: string
        }
        Returns: undefined
      }
      rag_search: {
        Args: { target: string; tokens: string[]; revision: string | null; q: string | null }
        Returns: { kind: string; original_id: string; sku: string | null; title: string; body: string; semantic: boolean }[]
      }
      save_inventory_product_batches: { Args: {p_input: Json; p_owner_id?: string; p_product_id?: string}; Returns: string }
      save_inventory_batch_total: { Args: {p_batch_id: string; p_total: number | null; p_notes: string; p_expected_revision: number}; Returns: undefined }
      save_inventory_product_with_cost: { Args: {p_input: Json; p_owner_id?: string; p_product_id?: string}; Returns: string }
      get_manual_financial_period_preview: { Args: { p_owner_id: string; p_start: string; p_end: string }; Returns: Json }
      get_inventory_product_costs: { Args: { p_product_id: string }; Returns: Json }
      get_financial_product_costs: { Args: { p_owner_id: string; p_start: string; p_end: string }; Returns: Json }
      save_inventory_batch_cost: { Args: { p_batch_id: string; p_unit_cost: number; p_notes: string; p_expected_revision: number }; Returns: undefined }
      set_inventory_accounting_mode: { Args: { p_owner_id: string; p_mode: string }; Returns: undefined }
      merge_preorder_product: {
        Args: {
          p_owner_id: string
          p_source_id: string
          p_target_id: string
          p_apply?: boolean
          p_expected_token?: string
        }
        Returns: Json
      }
      map_bundle_fulfillment: {
        Args: { p_owner_id: string; p_order_id: number; p_items: Json }
        Returns: string
      }

      find_stall_orders: {
        Args: { p_owner_id: string; p_query?: string; p_start?: string; p_end?: string; p_status?: string; p_page?: number }
        Returns: Json
      }
      manage_stall_order: {
        Args: { p_owner_id: string; p_order_id: string; p_expected_revision: number; p_action: string; p_items?: Json; p_note?: string; p_discount?: number; p_payment_method?: string }
        Returns: Json
      }

      update_order_customer_name: {
        Args: { p_owner_id: string; p_source: string; p_record_id: string; p_expected_name: string; p_name: string }
        Returns: boolean
      }
      checkout_stall_labels: {
        Args: { p_owner_id: string; p_tokens: string[]; p_expected_total: number; p_discount?: number; p_payment_method?: string }
        Returns: Json
      }
      add_bundle_claim_order_image: {
        Args: {
          p_byte_size: number
          p_media_type: string
          p_order_id: number
          p_original_filename: string
          p_owner_id: string
          p_storage_path: string
        }
        Returns: {
          image_id: number
          sort_order: number
        }[]
      }
      adjust_product_stock: {
        Args: { p_new_stock: number; p_product_id: string }
        Returns: number
      }
      archive_order: { Args: { p_order_id: string }; Returns: boolean }
      complete_order_packing: { Args: { p_order_id: string }; Returns: boolean }
      complete_packing_package: {
        Args: { p_package_id: string }
        Returns: Json
      }
      configure_claim_form:
        | {
            Args: {
              p_closes_at: string
              p_description: string
              p_form_id: number
              p_is_open: boolean
              p_owner_id: string
              p_products: Json
              p_title: string
            }
            Returns: {
              form_id: number
              public_token: string
            }[]
          }
        | {
            Args: {
              p_banner_image_path: string
              p_banner_position_x: number
              p_banner_position_y: number
              p_closes_at: string
              p_description: string
              p_form_id: number
              p_is_open: boolean
              p_owner_id: string
              p_products: Json
              p_theme_background_color: string
              p_theme_header_text_color: string
              p_theme_primary_color: string
              p_theme_surface_color: string
              p_title: string
            }
            Returns: {
              form_id: number
              public_token: string
            }[]
          }
        | {
            Args: {
              p_banner_image_path: string
              p_closes_at: string
              p_description: string
              p_form_id: number
              p_is_open: boolean
              p_owner_id: string
              p_products: Json
              p_theme_background_color: string
              p_theme_primary_color: string
              p_theme_surface_color: string
              p_title: string
            }
            Returns: {
              form_id: number
              public_token: string
            }[]
          }
        | {
            Args: {
              p_closes_at: string
              p_description: string
              p_is_open: boolean
              p_owner_id: string
              p_product_ids: string[]
              p_title: string
            }
            Returns: {
              form_id: number
              public_token: string
            }[]
          }
        | {
            Args: {
              p_closes_at: string
              p_description: string
              p_is_open: boolean
              p_owner_id: string
              p_products: Json
              p_title: string
            }
            Returns: {
              form_id: number
              public_token: string
            }[]
          }
      confirm_bundle_claim_order: {
        Args: {
          p_nickname: string
          p_notes: string
          p_phone: string
          p_request_id: string
          p_token: string
        }
        Returns: {
          confirmation_code: string
          order_id: number
          submitted_at: string
        }[]
      }
      confirm_bundle_menu_order: {
        Args: {
          p_menu_token: string
          p_nickname: string
          p_notes: string
          p_order_id: number
          p_phone: string
          p_request_id: string
        }
        Returns: {
          confirmation_code: string
          order_id: number
          submitted_at: string
        }[]
      }
      consume_product_for_package: {
        Args: {
          p_label_id?: string
          p_package_id: string
          p_product_id: string
          p_scan_method: string
        }
        Returns: {
          order_id: string
          order_item_id: string
          order_no: string
          product_id: string
          reason: string
          sku: string
          valid: boolean
        }[]
      }
      consume_product_package_qr: {
        Args: { p_package_id: string; p_token: string }
        Returns: {
          order_id: string
          order_item_id: string
          order_no: string
          product_id: string
          reason: string
          sku: string
          valid: boolean
        }[]
      }
      consume_product_package_sku: {
        Args: { p_package_id: string; p_sku: string }
        Returns: {
          order_id: string
          order_item_id: string
          order_no: string
          product_id: string
          reason: string
          sku: string
          valid: boolean
        }[]
      }
      consume_product_qr: {
        Args: { p_order_id: string; p_token: string }
        Returns: {
          product_id: string
          reason: string
          sku: string
          valid: boolean
        }[]
      }
      consume_product_sku: {
        Args: { p_order_id: string; p_sku: string }
        Returns: {
          product_id: string
          reason: string
          sku: string
          valid: boolean
        }[]
      }
      create_bundle_claim_order: {
        Args: {
          p_customer_hint: string
          p_description: string
          p_expires_at: string
          p_owner_id: string
          p_title: string
          p_total_amount: number
        }
        Returns: {
          order_id: number
          public_token: string
        }[]
      }
      create_campaign_bundle_claim_order: {
        Args: {
          p_campaign_id: number
          p_customer_hint: string
          p_description: string
          p_expires_at: string
          p_owner_id: string
          p_title: string
          p_total_amount: number
        }
        Returns: {
          order_id: number
          public_token: string
        }[]
      }
      save_financial_period_details: {
        Args: { p_owner_id: string; p_start: string; p_end: string; p_entries: Json; p_shares: Json; p_notes: string; p_expected_revision: number }
        Returns: Database["public"]["Tables"]["financial_period_costs"]["Row"]
      }
      get_financial_report_periods: {
        Args: { p_owner_id: string }
        Returns: Json
      }
      get_financial_period_report: {
        Args: { p_owner_id: string; p_start: string; p_end: string }
        Returns: Json
      }
      confirm_financial_period_cost: {
        Args: { p_owner_id: string; p_start: string; p_end: string; p_amount: number; p_calculator_path: string; p_evidence_paths: string[]; p_notes: string; p_expected_revision: number }
        Returns: Database["public"]["Tables"]["financial_period_costs"]["Row"]
      }
      get_financial_period_preview: {
        Args: { p_owner_id: string; p_start: string; p_end: string }
        Returns: Json
      }
      create_financial_settlement: {
        Args: { p_end?: string; p_owner_id: string; p_start?: string }
        Returns: {
          cost: number
          cost_source: string
          created_at: string
          created_by: string
          id: string
          owner_id: string
          period_end: string | null
          period_start: string | null
          profit: number | null
          revenue: number
          settlement_no: string
        }
        SetofOptions: {
          from: "*"
          to: "settlements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_preorder_product_batch: {
        Args: {p_owner_id: string; p_batch_id: string; p_items: Json}
        Returns: string[]
      }
      create_shared_image_product_batch: {
        Args: {p_owner_id: string; p_batch_id: string; p_items: Json; p_image_paths: string[]}
        Returns: string[]
      }
      save_named_inventory_product: {
        Args: {p_input: Json; p_owner_id?: string; p_product_id?: string}
        Returns: string
      }
      create_inventory_product: {
        Args: {
          p_category: string
          p_cost: number
          p_country: string
          p_description?: string
          p_identifying_features: string
          p_image_paths: string[]
          p_location: string
          p_name: string
          p_owner_id: string
          p_poster_crafts: string[]
          p_poster_format: string
          p_poster_size: string
          p_price: number
          p_source: string
          p_stock: number
          p_work: string
        }
        Returns: string
      }
      create_order_with_items: {
        Args: {
          p_customer_contact: string
          p_customer_name: string
          p_customer_nickname: string
          p_discount: number
          p_items: Json
          p_notes: string
          p_payment_status: string
          p_platform_fee: number
          p_sales_channel: string
          p_seller_shipping_cost: number
          p_shipping_income: number
        }
        Returns: string
      }
      create_packing_package: {
        Args: { p_customer_key: string; p_owner_id: string }
        Returns: string
      }
      customer_identity_key: {
        Args: { p_contact: string; p_name: string; p_nickname: string }
        Returns: string
      }
      delete_bundle_claim_order: {
        Args: { p_owner_id: string; p_order_id: number; p_expected_updated_at?: string };
        Returns: string[];
      };
      delete_bundle_claim_order_draft: {
        Args: { p_order_id: number; p_owner_id: string }
        Returns: boolean
      }
      delete_bundle_claim_order_image: {
        Args: { p_image_id: number; p_order_id: number; p_owner_id: string }
        Returns: string
      }
      delete_bundle_claim_payment: {
        Args: { p_order_id: number; p_owner_id: string }
        Returns: number
      }
      delete_claim_form: {
        Args: { p_form_id: number; p_owner_id: string }
        Returns: boolean
      }
      delete_claim_submission: {
        Args: { p_form_id: number; p_owner_id: string; p_submission_id: number }
        Returns: boolean
      }
      delete_claim_submission_payment: {
        Args: { p_owner_id: string; p_payment_id: number }
        Returns: {
          outstanding_amount: number
          payment_status: string
          submission_id: number
          total_paid: number
        }[]
      }
      delete_inventory_products: {
        Args: {p_product_ids: string[]}
        Returns: Json
      }
      delete_inventory_product: {
        Args: { p_product_id: string }
        Returns: string[]
      }
      force_delete_order: { Args: { p_order_id: string }; Returns: boolean }
      get_admin_product_costs: {
        Args: never
        Returns: {
          cost: number
          product_id: string
        }[]
      }
      get_claim_form_summary:
        | { Args: { p_form_id: number }; Returns: Json }
        | { Args: { p_owner_id: string }; Returns: Json }
      get_claim_transfer_account_for_submission: {
        Args: { p_request_id: string; p_token: string }
        Returns: {
          bank_account: string
          bank_account_name: string
          bank_branch: string
          bank_code: string
          bank_name: string
          enabled: boolean
        }[]
      }
      get_packing_package_progress: {
        Args: { p_package_id: string }
        Returns: Json
      }
      get_public_claim_form: {
        Args: { p_token: string }
        Returns: {
          banner_image_path: string
          banner_position_x: number
          banner_position_y: number
          closes_at: string
          completion_message: string
          description: string
          is_open: boolean
          official_line_id: string
          products: Json
          store_name: string
          theme_background_color: string
          theme_header_text_color: string
          theme_primary_color: string
          theme_surface_color: string
          title: string
        }[]
      }
      get_public_qr_landing: {
        Args: { p_channel?: string; p_token: string }
        Returns: {
          order_no: string
          order_status: string
          purchase_url: string
          qr_status: string
          recommendations: Json
          sales_channel: string
        }[]
      }
      mark_product_qr_labels_printed: {
        Args: { p_label_ids: string[] }
        Returns: boolean
      }
      my_role: {
        Args: never
        Returns: Database["public"]["Enums"]["user_role"]
      }
      open_bundle_claim_order: {
        Args: { p_order_id: number; p_owner_id: string }
        Returns: boolean
      }
      query_customer_claims_summary: {
        Args: { p_inventory_id: string; p_phone: string }
        Returns: Json
      }
      record_bundle_claim_payment: {
        Args: {
          p_amount: number
          p_note: string
          p_order_id: number
          p_owner_id: string
          p_payer_account_last_five: string
          p_transferred_at: string
        }
        Returns: {
          paid_amount: number
          payment_id: number
        }[]
      }
      record_claim_submission_payment: {
        Args: {
          p_amount: number
          p_note: string
          p_owner_id: string
          p_payer_account_last_five: string
          p_submission_id: number
          p_transferred_at: string
        }
        Returns: {
          outstanding_amount: number
          payment_id: number
          payment_status: string
          total_paid: number
        }[]
      }
      reorder_bundle_claim_order_images: {
        Args: { p_image_ids: number[]; p_order_id: number; p_owner_id: string }
        Returns: boolean
      }
      revoke_bundle_claim_order: {
        Args: { p_order_id: number; p_owner_id: string }
        Returns: boolean
      }
      save_bundle_claim_campaign: {
        Args: {
          p_campaign_id: number
          p_description: string
          p_enabled: boolean
          p_owner_id: string
          p_title: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          description: string
          enabled: boolean
          id: number
          owner_id: string
          public_token: string
          title: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "bundle_claim_campaigns"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      set_admin_product_cost: {
        Args: { p_cost: number; p_product_id: string }
        Returns: undefined
      }
      set_bundle_claim_outbound_check: {
        Args: { p_checked: boolean; p_order_id: number; p_owner_id: string }
        Returns: boolean
      }
      set_bundle_claim_products: {
        Args: { p_order_id: number; p_owner_id: string; p_products: Json }
        Returns: number
      }
      set_bundle_claim_receiving_check: {
        Args: { p_checked: boolean; p_order_id: number; p_owner_id: string }
        Returns: boolean
      }
      submit_public_claim: {
        Args: {
          p_items: Json
          p_nickname: string
          p_notes: string
          p_phone: string
          p_request_id: string
          p_token: string
        }
        Returns: {
          confirmation_code: string
          submitted_at: string
        }[]
      }
      update_bundle_claim_order_draft: {
        Args: {
          p_customer_hint: string
          p_description: string
          p_expires_at: string
          p_order_id: number
          p_owner_id: string
          p_title: string
          p_total_amount: number
        }
        Returns: boolean
      }
      update_campaign_bundle_claim_order_draft: {
        Args: {
          p_campaign_id: number
          p_customer_hint: string
          p_description: string
          p_expires_at: string
          p_order_id: number
          p_owner_id: string
          p_title: string
          p_total_amount: number
        }
        Returns: boolean
      }
      update_inventory_claim_checkout_settings: {
        Args: {
          p_completion_message: string
          p_inventory_id: string
          p_official_line_id: string
        }
        Returns: string
      }
      update_inventory_claim_payment_settings: {
        Args: {
          p_bank_account: string
          p_bank_account_name: string
          p_bank_branch: string
          p_bank_code: string
          p_bank_name: string
          p_completion_message: string
          p_inventory_id: string
          p_official_line_id: string
          p_transfer_enabled: boolean
        }
        Returns: string
      }
      update_inventory_database_access: {
        Args: {
          p_inventory_id: string
          p_name: string
          p_owner_ids: string[]
          p_qr_destination_url?: string
        }
        Returns: string
      }
      update_inventory_official_line_id: {
        Args: { p_inventory_id: string; p_official_line_id: string }
        Returns: string
      }
      update_inventory_product: {
        Args: {
          p_category: string
          p_cost: number
          p_country: string
          p_description?: string
          p_identifying_features: string
          p_image_paths?: string[]
          p_location: string
          p_name: string
          p_poster_crafts?: string[]
          p_poster_format: string
          p_poster_size: string
          p_price: number
          p_product_id: string
          p_source: string
          p_stock: number
          p_work?: string
        }
        Returns: boolean
      }
      update_inventory_qr_destinations: {
        Args: {
          p_inventory_id: string
          p_other_destination_url: string
          p_shopee_destination_url: string
        }
        Returns: string
      }
      update_order_details: {
        Args: {
          p_customer_contact: string
          p_customer_name: string
          p_customer_nickname: string
          p_discount: number
          p_items: Json
          p_notes: string
          p_order_id: string
          p_payment_status: string
          p_platform_fee: number
          p_sales_channel: string
          p_seller_shipping_cost: number
          p_shipping_income: number
        }
        Returns: boolean
      }
      update_order_financials: {
        Args: {
          p_discount: number
          p_items: Json
          p_order_id: string
          p_platform_fee: number
          p_sales_channel: string
          p_seller_shipping_cost: number
          p_shipping_income: number
        }
        Returns: boolean
      }
    }
    Enums: {
      order_status: "pending" | "packing" | "packed" | "shipped" | "cancelled"
      product_status: "in_stock" | "reserved" | "packing" | "packed" | "shipped"
      user_role: "admin" | "staff" | "disabled"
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
    Enums: {
      order_status: ["pending", "packing", "packed", "shipped", "cancelled"],
      product_status: ["in_stock", "reserved", "packing", "packed", "shipped"],
      user_role: ["admin", "staff", "disabled"],
    },
  },
} as const
