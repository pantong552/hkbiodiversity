-- ============================================================
-- Migration: 202701020003_drop_description_from_fungi_species.sql
-- Description: 自 fungi_species 資料表移除 description_chi 與 description_eng 欄位
-- ============================================================

ALTER TABLE public.fungi_species
DROP COLUMN IF EXISTS description_chi,
DROP COLUMN IF EXISTS description_eng;
