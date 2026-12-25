import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';

// Kept for compatibility. Screens now read profile data from AppDataContext.
export function useProfile() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function fetchProfile() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          setLoading(false);
          return;
        }

        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .limit(1)
          .maybeSingle();

        if (error) {
          console.error(error);
          setError(error);
        } else {
          setProfile(data);
        }
      } catch (fetchError) {
        console.error(fetchError);
        setError(fetchError);
      } finally {
        setLoading(false);
      }
    }

    fetchProfile();
  }, []);

  return { profile, loading, error };
}
