-- ============================================================
-- Migration: 202612280003_drop_description_and_morphology_from_plant_species.sql
-- Description: 自 plant_species 表移除 description_chi、description_eng、
--              morphology_chi 與 morphology_eng 欄位
-- ============================================================

ALTER TABLE public.plant_species
DROP COLUMN IF EXISTS description_chi,
DROP COLUMN IF EXISTS description_eng,
DROP COLUMN IF EXISTS morphology_chi,
DROP COLUMN IF EXISTS morphology_eng;
