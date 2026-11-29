-- Fix RLS policies for public.collection_resources
-- Run in Supabase SQL Editor

-- 1) Enable RLS
ALTER TABLE IF EXISTS public.collection_resources ENABLE ROW LEVEL SECURITY;

-- 2) Remove old policies if they exist
DROP POLICY IF EXISTS select_collection_resources ON public.collection_resources;
DROP POLICY IF EXISTS insert_collection_resources ON public.collection_resources;
DROP POLICY IF EXISTS update_collection_resources ON public.collection_resources;
DROP POLICY IF EXISTS delete_collection_resources ON public.collection_resources;
DROP POLICY IF EXISTS "Authenticated users can read collection resources" ON public.collection_resources;

-- Resource content is shared, but personal notes belong in user_module_meta.
REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE public.collection_resources
  FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, module_id, type, url, content, created_at)
  ON TABLE public.collection_resources TO anon, authenticated;

-- 3) Allow public reads of shared resource content
CREATE POLICY select_collection_resources
ON public.collection_resources
FOR SELECT
TO anon, authenticated
USING (true);
