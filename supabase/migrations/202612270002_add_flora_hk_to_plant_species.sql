-- ============================================================
-- Migration: 202612270002_add_flora_hk_to_plant_species.sql
-- Description: 為 plant_species 表新增香港植物誌 (flora_hk) 欄位（支援 HTML 格式）
-- ============================================================

ALTER TABLE public.plant_species
ADD COLUMN IF NOT EXISTS flora_hk text;

COMMENT ON COLUMN public.plant_species.flora_hk IS '植物志_香港植物誌（支援 HTML 格式）';
