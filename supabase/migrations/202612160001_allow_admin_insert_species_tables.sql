-- ============================================================
-- Migration: 202612160001_allow_admin_insert_species_tables.sql
-- Description: 允許管理員 (admin) 新增物種至 species、plant_species 與 fungi_species，
--              並同步三張表之 id sequence 以避免主鍵序號衝突
-- ============================================================

-- 1. species (動物) 允許 Admin INSERT
DROP POLICY IF EXISTS "Admins can insert species" ON public.species;
CREATE POLICY "Admins can insert species"
ON public.species
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
  )
);

-- 2. plant_species (植物) 允許 Admin INSERT
DROP POLICY IF EXISTS "Admins can insert plant_species" ON public.plant_species;
CREATE POLICY "Admins can insert plant_species"
ON public.plant_species
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
  )
);

-- 3. fungi_species (真菌) 允許 Admin INSERT
DROP POLICY IF EXISTS "Admins can insert fungi_species" ON public.fungi_species;
CREATE POLICY "Admins can insert fungi_species"
ON public.fungi_species
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
  )
);

-- 4. 同步三張表的 id sequence（避免匯入舊資料後新增時發生主鍵重複）
DO $$
DECLARE
  seq_name text;
BEGIN
  seq_name := pg_get_serial_sequence('public.species', 'id');
  IF seq_name IS NOT NULL THEN
    EXECUTE format('SELECT setval(%L, COALESCE((SELECT MAX(id) FROM public.species), 1), true)', seq_name);
  END IF;

  seq_name := pg_get_serial_sequence('public.plant_species', 'id');
  IF seq_name IS NOT NULL THEN
    EXECUTE format('SELECT setval(%L, COALESCE((SELECT MAX(id) FROM public.plant_species), 1), true)', seq_name);
  END IF;

  seq_name := pg_get_serial_sequence('public.fungi_species', 'id');
  IF seq_name IS NOT NULL THEN
    EXECUTE format('SELECT setval(%L, COALESCE((SELECT MAX(id) FROM public.fungi_species), 1), true)', seq_name);
  END IF;
END $$;
