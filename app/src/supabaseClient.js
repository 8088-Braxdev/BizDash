import { createClient } from '@supabase/supabase-js'

// Public browser config. The anon key is safe to ship (RLS protects all data).
// Hosting env vars override these values when they are set.
const DEFAULT_SUPABASE_URL = 'https://jkymsgtbqwinystowmlh.supabase.co'
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpreW1zZ3RicXdpbnlzdG93bWxoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIzOTA4MzMsImV4cCI6MjA4Nzk2NjgzM30.X82v6V0TBsJVnp73zUCG90JFjxS1yBjoDCJygiWa32Q'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
