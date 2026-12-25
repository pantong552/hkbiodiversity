-- ============================================================
-- Migration: 202612250001_add_diet_migration_reproduction_to_species.sql
-- Description: 為 species 表新增食性 (diet)、遷徙 (migration) 與繁殖 (reproduction) 中英文欄位
-- ============================================================

ALTER TABLE public.species
ADD COLUMN IF NOT EXISTS diet_chi text,
ADD COLUMN IF NOT EXISTS diet_eng text,
ADD COLUMN IF NOT EXISTS migration_chi text,
ADD COLUMN IF NOT EXISTS migration_eng text,
ADD COLUMN IF NOT EXISTS reproduction_chi text,
ADD COLUMN IF NOT EXISTS reproduction_eng text;
