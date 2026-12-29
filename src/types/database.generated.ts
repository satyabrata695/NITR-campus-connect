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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      campus_zones: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      catalog_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          shop_id: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          shop_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          shop_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_categories_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_availability_history: {
        Row: {
          catalog_item_id: string
          change_source: string
          changed_by: string | null
          created_at: string
          id: string
          new_expected_restock_at: string | null
          new_message: string | null
          new_status: Database["public"]["Enums"]["availability_status"]
          previous_expected_restock_at: string | null
          previous_message: string | null
          previous_status:
            | Database["public"]["Enums"]["availability_status"]
            | null
          shop_id: string
        }
        ComputedFields: never
        Insert: {
          catalog_item_id: string
          change_source?: string
          changed_by?: string | null
          created_at?: string
          id?: string
          new_expected_restock_at?: string | null
          new_message?: string | null
          new_status: Database["public"]["Enums"]["availability_status"]
          previous_expected_restock_at?: string | null
          previous_message?: string | null
          previous_status?:
            | Database["public"]["Enums"]["availability_status"]
            | null
          shop_id: string
        }
        Update: {
          catalog_item_id?: string
          change_source?: string
          changed_by?: string | null
          created_at?: string
          id?: string
          new_expected_restock_at?: string | null
          new_message?: string | null
          new_status?: Database["public"]["Enums"]["availability_status"]
          previous_expected_restock_at?: string | null
          previous_message?: string | null
          previous_status?:
            | Database["public"]["Enums"]["availability_status"]
            | null
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_availability_history_catalog_item_id_fkey"
            columns: ["catalog_item_id"]
            isOneToOne: false
            referencedRelation: "catalog_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_availability_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_availability_history_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_items: {
        Row: {
          availability_message: string | null
          availability_status: Database["public"]["Enums"]["availability_status"]
          availability_updated_at: string | null
          availability_updated_by: string | null
          catalog_category_id: string
          created_at: string
          currency: string
          description: string | null
          dietary_type: Database["public"]["Enums"]["dietary_type"] | null
          expected_restock_at: string | null
          id: string
          is_active: boolean
          is_archived: boolean
          is_featured: boolean
          item_type: Database["public"]["Enums"]["catalog_item_type"]
          name: string
          original_price: number | null
          price: number | null
          price_updated_at: string | null
          shop_id: string
          sort_order: number
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          availability_message?: string | null
          availability_status?: Database["public"]["Enums"]["availability_status"]
          availability_updated_at?: string | null
          availability_updated_by?: string | null
          catalog_category_id: string
          created_at?: string
          currency?: string
          description?: string | null
          dietary_type?: Database["public"]["Enums"]["dietary_type"] | null
          expected_restock_at?: string | null
          id?: string
          is_active?: boolean
          is_archived?: boolean
          is_featured?: boolean
          item_type: Database["public"]["Enums"]["catalog_item_type"]
          name: string
          original_price?: number | null
          price?: number | null
          price_updated_at?: string | null
          shop_id: string
          sort_order?: number
          unit?: string | null
          updated_at?: string
        }
        Update: {
          availability_message?: string | null
          availability_status?: Database["public"]["Enums"]["availability_status"]
          availability_updated_at?: string | null
          availability_updated_by?: string | null
          catalog_category_id?: string
          created_at?: string
          currency?: string
          description?: string | null
          dietary_type?: Database["public"]["Enums"]["dietary_type"] | null
          expected_restock_at?: string | null
          id?: string
          is_active?: boolean
          is_archived?: boolean
          is_featured?: boolean
          item_type?: Database["public"]["Enums"]["catalog_item_type"]
          name?: string
          original_price?: number | null
          price?: number | null
          price_updated_at?: string | null
          shop_id?: string
          sort_order?: number
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_items_category_fk"
            columns: ["shop_id", "catalog_category_id"]
            isOneToOne: false
            referencedRelation: "catalog_categories"
            referencedColumns: ["shop_id", "id"]
          },
          {
            foreignKeyName: "catalog_items_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_price_history: {
        Row: {
          catalog_item_id: string
          change_source: string
          changed_by: string | null
          created_at: string
          currency: string
          id: string
          new_discounted_price: number | null
          new_price: number | null
          new_regular_price: number | null
          new_unit: string | null
          previous_discounted_price: number | null
          previous_price: number | null
          previous_regular_price: number | null
          previous_unit: string | null
          reason: string | null
          shop_id: string
        }
        ComputedFields: never
        Insert: {
          catalog_item_id: string
          change_source?: string
          changed_by?: string | null
          created_at?: string
          currency?: string
          id?: string
          new_discounted_price?: number | null
          new_price?: number | null
          new_regular_price?: number | null
          new_unit?: string | null
          previous_discounted_price?: number | null
          previous_price?: number | null
          previous_regular_price?: number | null
          previous_unit?: string | null
          reason?: string | null
          shop_id: string
        }
        Update: {
          catalog_item_id?: string
          change_source?: string
          changed_by?: string | null
          created_at?: string
          currency?: string
          id?: string
          new_discounted_price?: number | null
          new_price?: number | null
          new_regular_price?: number | null
          new_unit?: string | null
          previous_discounted_price?: number | null
          previous_price?: number | null
          previous_regular_price?: number | null
          previous_unit?: string | null
          reason?: string | null
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_price_history_catalog_item_id_fkey"
            columns: ["catalog_item_id"]
            isOneToOne: false
            referencedRelation: "catalog_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_price_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_price_history_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_status: Database["public"]["Enums"]["account_status"]
          avatar_storage_path: string | null
          avatar_url: string | null
          created_at: string
          full_name: string | null
          id: string
          role: Database["public"]["Enums"]["profile_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_status?: Database["public"]["Enums"]["account_status"]
          avatar_storage_path?: string | null
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          role?: Database["public"]["Enums"]["profile_role"]
          updated_at?: string
        }
        Update: {
          account_status?: Database["public"]["Enums"]["account_status"]
          avatar_storage_path?: string | null
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          role?: Database["public"]["Enums"]["profile_role"]
          updated_at?: string
        }
        Relationships: []
      }
      shop_admin_events: {
        Row: {
          actor_id: string
          created_at: string
          event_type: string
          id: string
          metadata: NonNullable<Json>
          new_publication_status:
            | Database["public"]["Enums"]["publication_status"]
            | null
          new_verification_status:
            | Database["public"]["Enums"]["verification_status"]
            | null
          note: string | null
          previous_publication_status:
            | Database["public"]["Enums"]["publication_status"]
            | null
          previous_verification_status:
            | Database["public"]["Enums"]["verification_status"]
            | null
          shop_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          event_type: string
          id?: string
          metadata?: NonNullable<Json>
          new_publication_status?:
            | Database["public"]["Enums"]["publication_status"]
            | null
          new_verification_status?:
            | Database["public"]["Enums"]["verification_status"]
            | null
          note?: string | null
          previous_publication_status?:
            | Database["public"]["Enums"]["publication_status"]
            | null
          previous_verification_status?:
            | Database["public"]["Enums"]["verification_status"]
            | null
          shop_id: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          new_publication_status?:
            | Database["public"]["Enums"]["publication_status"]
            | null
          new_verification_status?:
            | Database["public"]["Enums"]["verification_status"]
            | null
          note?: string | null
          previous_publication_status?:
            | Database["public"]["Enums"]["publication_status"]
            | null
          previous_verification_status?:
            | Database["public"]["Enums"]["verification_status"]
            | null
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_admin_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_admin_events_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_announcement_items: {
        Row: {
          announcement_id: string
          catalog_item_id: string
          created_at: string
          id: string
          promo_price: number | null
          shop_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          catalog_item_id: string
          created_at?: string
          id?: string
          promo_price?: number | null
          shop_id: string
        }
        Update: {
          announcement_id?: string
          catalog_item_id?: string
          created_at?: string
          id?: string
          promo_price?: number | null
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_announcement_items_announcement_same_shop_fk"
            columns: ["shop_id", "announcement_id"]
            isOneToOne: false
            referencedRelation: "shop_announcements"
            referencedColumns: ["shop_id", "id"]
          },
          {
            foreignKeyName: "shop_announcement_items_item_same_shop_fk"
            columns: ["shop_id", "catalog_item_id"]
            isOneToOne: false
            referencedRelation: "catalog_items"
            referencedColumns: ["shop_id", "id"]
          },
          {
            foreignKeyName: "shop_announcement_items_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_announcements: {
        Row: {
          announcement_type: Database["public"]["Enums"]["announcement_type"]
          category: string
          content: string
          created_at: string
          created_by: string | null
          discount_type: string | null
          discount_value: number | null
          expires_at: string | null
          id: string
          image_alt_text: string | null
          image_storage_path: string | null
          is_pinned: boolean
          moderated_at: string | null
          moderated_by: string | null
          moderation_note: string | null
          promo_badge: string | null
          publication_status: Database["public"]["Enums"]["publication_status"]
          published_at: string | null
          shop_id: string
          show_upcoming_publicly: boolean
          starts_at: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          announcement_type?: Database["public"]["Enums"]["announcement_type"]
          category?: string
          content: string
          created_at?: string
          created_by?: string | null
          discount_type?: string | null
          discount_value?: number | null
          expires_at?: string | null
          id?: string
          image_alt_text?: string | null
          image_storage_path?: string | null
          is_pinned?: boolean
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_note?: string | null
          promo_badge?: string | null
          publication_status?: Database["public"]["Enums"]["publication_status"]
          published_at?: string | null
          shop_id: string
          show_upcoming_publicly?: boolean
          starts_at?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          announcement_type?: Database["public"]["Enums"]["announcement_type"]
          category?: string
          content?: string
          created_at?: string
          created_by?: string | null
          discount_type?: string | null
          discount_value?: number | null
          expires_at?: string | null
          id?: string
          image_alt_text?: string | null
          image_storage_path?: string | null
          is_pinned?: boolean
          moderated_at?: string | null
          moderated_by?: string | null
          moderation_note?: string | null
          promo_badge?: string | null
          publication_status?: Database["public"]["Enums"]["publication_status"]
          published_at?: string | null
          shop_id?: string
          show_upcoming_publicly?: boolean
          starts_at?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shop_announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_announcements_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_business_hours: {
        Row: {
          closes_at: string | null
          closes_next_day: boolean
          created_at: string
          day_of_week: number
          id: string
          is_closed: boolean
          note: string | null
          occupied_week: unknown
          opens_at: string | null
          shop_id: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          closes_at?: string | null
          closes_next_day?: boolean
          created_at?: string
          day_of_week: number
          id?: string
          is_closed?: boolean
          note?: string | null
          occupied_week?: never
          opens_at?: string | null
          shop_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          closes_at?: string | null
          closes_next_day?: boolean
          created_at?: string
          day_of_week?: number
          id?: string
          is_closed?: boolean
          note?: string | null
          occupied_week?: never
          opens_at?: string | null
          shop_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_business_hours_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_categories: {
        Row: {
          created_at: string
          description: string | null
          icon_key: string | null
          id: string
          is_active: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          icon_key?: string | null
          id?: string
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          icon_key?: string | null
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      shop_category_assignments: {
        Row: {
          category_id: string
          created_at: string
          is_primary: boolean
          shop_id: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          created_at?: string
          is_primary?: boolean
          shop_id: string
        }
        Update: {
          category_id?: string
          created_at?: string
          is_primary?: boolean
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_category_assignments_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "shop_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_category_assignments_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_hours_exceptions: {
        Row: {
          closes_at: string | null
          closes_next_day: boolean
          created_at: string
          exception_date: string
          id: string
          is_closed: boolean
          occupied_dates: unknown
          opens_at: string | null
          reason: string | null
          shop_id: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          closes_at?: string | null
          closes_next_day?: boolean
          created_at?: string
          exception_date: string
          id?: string
          is_closed?: boolean
          occupied_dates?: never
          opens_at?: string | null
          reason?: string | null
          shop_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          closes_at?: string | null
          closes_next_day?: boolean
          created_at?: string
          exception_date?: string
          id?: string
          is_closed?: boolean
          occupied_dates?: never
          opens_at?: string | null
          reason?: string | null
          shop_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_hours_exceptions_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_live_status: {
        Row: {
          created_at: string
          expires_at: string | null
          shop_id: string
          status: Database["public"]["Enums"]["operational_status"]
          status_message: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string | null
          shop_id: string
          status?: Database["public"]["Enums"]["operational_status"]
          status_message?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          shop_id?: string
          status?: Database["public"]["Enums"]["operational_status"]
          status_message?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shop_live_status_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: true
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_live_status_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_media: {
        Row: {
          alt_text: string
          catalog_item_id: string | null
          created_at: string
          id: string
          is_cover: boolean
          media_type: Database["public"]["Enums"]["media_type"]
          shop_id: string
          sort_order: number
          storage_bucket: string
          storage_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alt_text: string
          catalog_item_id?: string | null
          created_at?: string
          id?: string
          is_cover?: boolean
          media_type?: Database["public"]["Enums"]["media_type"]
          shop_id: string
          sort_order?: number
          storage_bucket: string
          storage_path: string
          updated_at?: string
        }
        Update: {
          alt_text?: string
          catalog_item_id?: string | null
          created_at?: string
          id?: string
          is_cover?: boolean
          media_type?: Database["public"]["Enums"]["media_type"]
          shop_id?: string
          sort_order?: number
          storage_bucket?: string
          storage_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_media_item_same_shop_fk"
            columns: ["shop_id", "catalog_item_id"]
            isOneToOne: false
            referencedRelation: "catalog_items"
            referencedColumns: ["shop_id", "id"]
          },
          {
            foreignKeyName: "shop_media_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_status_history: {
        Row: {
          changed_by: string | null
          change_source: string
          created_at: string
          id: string
          is_reset_to_auto: boolean
          new_expires_at: string | null
          new_message: string | null
          new_status: Database["public"]["Enums"]["operational_status"]
          previous_expires_at: string | null
          previous_message: string | null
          previous_status: Database["public"]["Enums"]["operational_status"] | null
          shop_id: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          change_source?: string
          created_at?: string
          id?: string
          is_reset_to_auto?: boolean
          new_expires_at?: string | null
          new_message?: string | null
          new_status: Database["public"]["Enums"]["operational_status"]
          previous_expires_at?: string | null
          previous_message?: string | null
          previous_status?: Database["public"]["Enums"]["operational_status"] | null
          shop_id: string
        }
        Update: {
          changed_by?: string | null
          change_source?: string
          created_at?: string
          id?: string
          is_reset_to_auto?: boolean
          new_expires_at?: string | null
          new_message?: string | null
          new_status?: Database["public"]["Enums"]["operational_status"]
          previous_expires_at?: string | null
          previous_message?: string | null
          previous_status?: Database["public"]["Enums"]["operational_status"] | null
          shop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_status_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_status_history_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shopkeeper_access_requests: {
        Row: {
          created_at: string
          id: string
          message: string | null
          proposed_shop_name: string | null
          rejection_reason: string | null
          request_status: Database["public"]["Enums"]["request_status"]
          requester_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          shop_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message?: string | null
          proposed_shop_name?: string | null
          rejection_reason?: string | null
          request_status?: Database["public"]["Enums"]["request_status"]
          requester_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          shop_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string | null
          proposed_shop_name?: string | null
          rejection_reason?: string | null
          request_status?: Database["public"]["Enums"]["request_status"]
          requester_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          shop_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shopkeeper_access_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopkeeper_access_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopkeeper_access_requests_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
        ]
      }
      shopkeeper_admin_events: {
        Row: {
          actor_id: string
          assignment_id: string | null
          assignment_role: Database["public"]["Enums"]["assignment_role"] | null
          created_at: string
          event_type: string
          id: string
          invitation_id: string | null
          request_id: string | null
          shop_id: string | null
          target_user_id: string
          verification_note: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          assignment_id?: string | null
          assignment_role?:
            | Database["public"]["Enums"]["assignment_role"]
            | null
          created_at?: string
          event_type: string
          id?: string
          invitation_id?: string | null
          request_id?: string | null
          shop_id?: string | null
          target_user_id: string
          verification_note?: string | null
        }
        Update: {
          actor_id?: string
          assignment_id?: string | null
          assignment_role?:
            | Database["public"]["Enums"]["assignment_role"]
            | null
          created_at?: string
          event_type?: string
          id?: string
          invitation_id?: string | null
          request_id?: string | null
          shop_id?: string | null
          target_user_id?: string
          verification_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shopkeeper_admin_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopkeeper_admin_events_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "shopkeeper_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopkeeper_admin_events_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "shopkeeper_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopkeeper_admin_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "shopkeeper_access_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopkeeper_admin_events_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopkeeper_admin_events_target_user_id_fkey"
            columns: ["target_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      shopkeeper_assignments: {
        Row: {
          assigned_by: string | null
          assignment_role: Database["public"]["Enums"]["assignment_role"]
          assignment_status: Database["public"]["Enums"]["assignment_status"]
          created_at: string
          id: string
          shop_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          assignment_role?: Database["public"]["Enums"]["assignment_role"]
          assignment_status?: Database["public"]["Enums"]["assignment_status"]
          created_at?: string
          id?: string
          shop_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_by?: string | null
          assignment_role?: Database["public"]["Enums"]["assignment_role"]
          assignment_status?: Database["public"]["Enums"]["assignment_status"]
          created_at?: string
          id?: string
          shop_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shopkeeper_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopkeeper_assignments_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopkeeper_assignments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      shopkeeper_invitations: {
        Row: {
          activated_at: string | null
          auth_user_id: string | null
          consent_confirmed: boolean
          created_at: string
          expires_at: string | null
          failure_code: string | null
          id: string
          invited_by: string
          onboarding_note: string | null
          recipient_email: string
          recipient_name: string
          sent_at: string | null
          status: Database["public"]["Enums"]["invitation_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          auth_user_id?: string | null
          consent_confirmed?: boolean
          created_at?: string
          expires_at?: string | null
          failure_code?: string | null
          id?: string
          invited_by: string
          onboarding_note?: string | null
          recipient_email: string
          recipient_name: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["invitation_status"]
          updated_at?: string
        }
        Update: {
          activated_at?: string | null
          auth_user_id?: string | null
          consent_confirmed?: boolean
          created_at?: string
          expires_at?: string | null
          failure_code?: string | null
          id?: string
          invited_by?: string
          onboarding_note?: string | null
          recipient_email?: string
          recipient_name?: string
          sent_at?: string | null
          status?: Database["public"]["Enums"]["invitation_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shopkeeper_invitations_auth_user_id_fkey"
            columns: ["auth_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopkeeper_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      shops: {
        Row: {
          campus_zone_id: string | null
          catalog_mode: Database["public"]["Enums"]["catalog_mode"]
          contact_email: string | null
          contact_note: string | null
          contact_phone: string | null
          created_at: string
          description: string | null
          id: string
          is_featured: boolean
          latitude: number | null
          location_description: string | null
          longitude: number | null
          name: string
          nearby_landmark: string | null
          price_range: Database["public"]["Enums"]["price_range"] | null
          publication_status: Database["public"]["Enums"]["publication_status"]
          schedule_updated_at: string | null
          shop_type: Database["public"]["Enums"]["shop_type"]
          short_description: string | null
          slug: string
          updated_at: string
          verification_status: Database["public"]["Enums"]["verification_status"]
        }
        ComputedFields: never
        Insert: {
          campus_zone_id?: string | null
          catalog_mode?: Database["public"]["Enums"]["catalog_mode"]
          contact_email?: string | null
          contact_note?: string | null
          contact_phone?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_featured?: boolean
          latitude?: number | null
          location_description?: string | null
          longitude?: number | null
          name: string
          nearby_landmark?: string | null
          price_range?: Database["public"]["Enums"]["price_range"] | null
          publication_status?: Database["public"]["Enums"]["publication_status"]
          schedule_updated_at?: string | null
          shop_type: Database["public"]["Enums"]["shop_type"]
          short_description?: string | null
          slug: string
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["verification_status"]
        }
        Update: {
          campus_zone_id?: string | null
          catalog_mode?: Database["public"]["Enums"]["catalog_mode"]
          contact_email?: string | null
          contact_note?: string | null
          contact_phone?: string | null
          created_at?: string
          description?: string | null
          id?: string
          is_featured?: boolean
          latitude?: number | null
          location_description?: string | null
          longitude?: number | null
          name?: string
          nearby_landmark?: string | null
          price_range?: Database["public"]["Enums"]["price_range"] | null
          publication_status?: Database["public"]["Enums"]["publication_status"]
          schedule_updated_at?: string | null
          shop_type?: Database["public"]["Enums"]["shop_type"]
          short_description?: string | null
          slug?: string
          updated_at?: string
          verification_status?: Database["public"]["Enums"]["verification_status"]
        }
        Relationships: [
          {
            foreignKeyName: "shops_campus_zone_id_fkey"
            columns: ["campus_zone_id"]
            isOneToOne: false
            referencedRelation: "campus_zones"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_approve_shopkeeper_request: {
        Args: {
          assign_shop_id?: string
          assigned_role?: Database["public"]["Enums"]["assignment_role"]
          create_draft_catalog_mode?: Database["public"]["Enums"]["catalog_mode"]
          create_draft_name?: string
          create_draft_slug?: string
          create_draft_type?: Database["public"]["Enums"]["shop_type"]
          target_request: string
          verification_confirmed?: boolean
          verification_note?: string
        }
        Returns: Json
      }
      admin_assign_shopkeeper: {
        Args: {
          assigned_role?: Database["public"]["Enums"]["assignment_role"]
          source_invitation?: string
          target_shop: string
          target_user: string
          verification_confirmed?: boolean
          verification_note?: string
        }
        Returns: Json
      }
      admin_create_shop: {
        Args: {
          p_audit_note?: string
          p_campus_zone_id?: string
          p_catalog_mode?: Database["public"]["Enums"]["catalog_mode"]
          p_category_ids?: string[]
          p_contact_email?: string
          p_contact_note?: string
          p_contact_phone?: string
          p_description?: string
          p_initial_publication?: Database["public"]["Enums"]["publication_status"]
          p_initial_verification?: Database["public"]["Enums"]["verification_status"]
          p_is_featured?: boolean
          p_location_description?: string
          p_name: string
          p_nearby_landmark?: string
          p_price_range?: Database["public"]["Enums"]["price_range"]
          p_shop_type: Database["public"]["Enums"]["shop_type"]
          p_short_description?: string
          p_slug?: string
        }
        Returns: Json
      }
      admin_get_user_auth_summary: {
        Args: { target_user: string }
        Returns: Json
      }
      admin_reject_shopkeeper_request: {
        Args: { reason: string; target_request: string }
        Returns: boolean
      }
      admin_review_shopkeeper_request: {
        Args: {
          decision: Database["public"]["Enums"]["request_status"]
          reason?: string
          target: string
        }
        Returns: boolean
      }
      admin_revoke_shopkeeper_assignment: {
        Args: { revocation_note?: string; target_assignment: string }
        Returns: Json
      }
      admin_set_account_status: {
        Args: {
          new_status: Database["public"]["Enums"]["account_status"]
          target: string
        }
        Returns: boolean
      }
      admin_set_announcement_state: {
        Args: {
          new_publication: Database["public"]["Enums"]["publication_status"]
          target: string
        }
        Returns: boolean
      }
      admin_set_shop_state: {
        Args: {
          new_publication: Database["public"]["Enums"]["publication_status"]
          new_verification: Database["public"]["Enums"]["verification_status"]
          target: string
        }
        Returns: boolean
      }
      admin_transition_shop_lifecycle: {
        Args: {
          action_note?: string
          lifecycle_action: string
          target_shop: string
        }
        Returns: Json
      }
      admin_update_shop: {
        Args: {
          p_audit_note?: string
          p_campus_zone_id?: string
          p_catalog_mode: Database["public"]["Enums"]["catalog_mode"]
          p_category_ids?: string[]
          p_contact_email?: string
          p_contact_note?: string
          p_contact_phone?: string
          p_description?: string
          p_is_featured?: boolean
          p_location_description?: string
          p_name: string
          p_nearby_landmark?: string
          p_price_range?: Database["public"]["Enums"]["price_range"]
          p_shop_id: string
          p_shop_type: Database["public"]["Enums"]["shop_type"]
          p_short_description?: string
          p_slug: string
        }
        Returns: Json
      }
      bulk_update_catalog_availability: {
        Args: {
          change_source?: string
          new_expected_restock_at?: string | null
          new_message?: string | null
          new_status: Database["public"]["Enums"]["availability_status"]
          target_items: Json
          target_shop: string
        }
        Returns: Json
      }
      bulk_update_catalog_prices: {
        Args: {
          amount: number
          change_reason?: string | null
          operation: string
          target_items: Json
          target_shop: string
        }
        Returns: Json
      }
      clear_shop_live_status: {
        Args: {
          change_source?: string
          check_concurrency?: boolean
          expected_updated_at?: string | null
          target_shop: string
        }
        Returns: Json
      }
      current_authorization: { Args: Record<PropertyKey, never>; Returns: Json }
      delete_shop_hours_exception_date: {
        Args: {
          check_concurrency?: boolean
          expected_schedule_updated_at?: string | null
          target_date: string
          target_shop: string
        }
        Returns: Json
      }
      has_active_shopkeeper_invitation: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      mark_own_shopkeeper_invitation_activated: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      replace_shop_weekly_hours: {
        Args: {
          check_concurrency?: boolean
          entries: Json
          expected_schedule_updated_at?: string | null
          target_shop: string
        }
        Returns: Json
      }
      save_shop_announcement: {
        Args: {
          announcement_id?: string | null
          check_concurrency?: boolean
          expected_updated_at?: string | null
          p_announcement_type?: Database["public"]["Enums"]["announcement_type"]
          p_category?: string
          p_content?: string | null
          p_discount_type?: string | null
          p_discount_value?: number | null
          p_expires_at?: string | null
          p_is_pinned?: boolean
          p_linked_items?: Json
          p_promo_badge?: string | null
          p_publication_status?: Database["public"]["Enums"]["publication_status"]
          p_show_upcoming_publicly?: boolean
          p_starts_at?: string | null
          p_title?: string | null
          target_shop: string
        }
        Returns: Json
      }
      set_shop_announcement_image: {
        Args: {
          announcement_id: string
          new_alt_text?: string | null
          new_storage_path?: string | null
          target_shop: string
        }
        Returns: Json
      }
      set_shop_cover_image: {
        Args: { target_media: string; target_shop: string }
        Returns: boolean
      }
      set_shop_live_status: {
        Args: {
          change_source?: string
          check_concurrency?: boolean
          expected_updated_at?: string | null
          new_expires_at?: string | null
          new_message?: string | null
          new_status: Database["public"]["Enums"]["operational_status"]
          target_shop: string
        }
        Returns: Json
      }
      transition_shop_announcement: {
        Args: {
          announcement_id: string
          check_concurrency?: boolean
          expected_updated_at?: string | null
          moderation_note?: string | null
          new_expires_at?: string | null
          target_shop: string
          transition_action: string
        }
        Returns: Json
      }
      update_catalog_item_availability: {
        Args: {
          change_source?: string
          check_concurrency?: boolean
          expected_updated_at?: string | null
          new_expected_restock_at?: string | null
          new_message?: string | null
          new_status: Database["public"]["Enums"]["availability_status"]
          target_item: string
          target_shop: string
        }
        Returns: Json
      }
      update_catalog_item_price: {
        Args: {
          change_reason?: string | null
          expected_updated_at?: string | null
          new_discounted_price?: number | null
          new_regular_price: number | null
          new_unit?: string | null
          target_item: string
          target_shop: string
        }
        Returns: Json
      }
      upsert_shop_hours_exception_range: {
        Args: {
          check_concurrency?: boolean
          end_date: string
          expected_schedule_updated_at?: string | null
          is_closed?: boolean
          reason?: string | null
          replace_existing?: boolean
          sessions?: Json
          start_date: string
          target_shop: string
        }
        Returns: Json
      }
    }
    Enums: {
      account_status: "active" | "suspended" | "disabled"
      announcement_type: "notice" | "offer"
      assignment_role: "manager" | "editor"
      assignment_status: "pending" | "active" | "revoked"
      availability_status:
        | "available"
        | "low_stock"
        | "out_of_stock"
        | "temporarily_unavailable"
        | "unknown"
      catalog_item_type: "food" | "product" | "service"
      catalog_mode: "menu" | "products" | "services"
      dietary_type: "veg" | "non-veg" | "egg" | "vegan"
      invitation_status:
        | "requested"
        | "sent"
        | "failed"
        | "activated"
        | "existing_account"
        | "expired"
        | "revoked"
      media_type: "image"
      operational_status:
        | "open"
        | "closed"
        | "busy"
        | "temporarily_closed"
        | "unknown"
      price_range: "budget" | "moderate" | "higher"
      profile_role: "student" | "shopkeeper" | "admin" | "contributor"
      publication_status: "draft" | "published" | "archived"
      request_status: "pending" | "approved" | "rejected" | "withdrawn"
      shop_type:
        | "restaurant"
        | "cafe-canteen"
        | "retail-store"
        | "print-stationery"
        | "repair-service"
      verification_status: "unverified" | "pending" | "verified" | "rejected"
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
      account_status: ["active", "suspended", "disabled"],
      announcement_type: ["notice", "offer"],
      assignment_role: ["manager", "editor"],
      assignment_status: ["pending", "active", "revoked"],
      availability_status: [
        "available",
        "low_stock",
        "out_of_stock",
        "temporarily_unavailable",
        "unknown",
      ],
      catalog_item_type: ["food", "product", "service"],
      catalog_mode: ["menu", "products", "services"],
      dietary_type: ["veg", "non-veg", "egg", "vegan"],
      invitation_status: [
        "requested",
        "sent",
        "failed",
        "activated",
        "existing_account",
        "expired",
        "revoked",
      ],
      media_type: ["image"],
      operational_status: [
        "open",
        "closed",
        "busy",
        "temporarily_closed",
        "unknown",
      ],
      price_range: ["budget", "moderate", "higher"],
      profile_role: ["student", "shopkeeper", "admin", "contributor"],
      publication_status: ["draft", "published", "archived"],
      request_status: ["pending", "approved", "rejected", "withdrawn"],
      shop_type: [
        "restaurant",
        "cafe-canteen",
        "retail-store",
        "print-stationery",
        "repair-service",
      ],
      verification_status: ["unverified", "pending", "verified", "rejected"],
    },
  },
} as const
