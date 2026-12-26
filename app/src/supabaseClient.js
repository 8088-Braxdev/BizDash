import { createClient } from '@supabase/supabase-js'

// Public browser config. The publishable (anon) key is safe to ship (RLS
// protects all data). Hosting env vars override these values when set.
const DEFAULT_SUPABASE_URL = 'https://jkymsgtbqwinystowmlh.supabase.co'
const DEFAULT_SUPABASE_ANON_KEY =
  'sb_publishable_WNYvHL2Yic-OrBqGdhY_Eg_IHapgEWT'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
