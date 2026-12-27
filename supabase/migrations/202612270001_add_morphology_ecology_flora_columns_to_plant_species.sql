-- ============================================================
-- Migration: 202612270001_add_morphology_ecology_flora_columns_to_plant_species.sql
-- Description: 為 plant_species 表新增形態特徵、生態習性與植物志相關欄位
-- ============================================================

ALTER TABLE public.plant_species
-- 形態特徵
ADD COLUMN IF NOT EXISTS life_form text,
ADD COLUMN IF NOT EXISTS habit text,
ADD COLUMN IF NOT EXISTS branch text,
ADD COLUMN IF NOT EXISTS leaf text,
ADD COLUMN IF NOT EXISTS flower text,
ADD COLUMN IF NOT EXISTS fruit text,
ADD COLUMN IF NOT EXISTS seed text,
ADD COLUMN IF NOT EXISTS root text,
ADD COLUMN IF NOT EXISTS stem text,
ADD COLUMN IF NOT EXISTS sporangium text,
ADD COLUMN IF NOT EXISTS morphology text,
ADD COLUMN IF NOT EXISTS diagnostic_features text,
ADD COLUMN IF NOT EXISTS microspore text,
ADD COLUMN IF NOT EXISTS male_cone text,
ADD COLUMN IF NOT EXISTS megaspore text,
ADD COLUMN IF NOT EXISTS female_cone text,
-- 生態習性
-- 注意：origin 欄位在 plant_species 中已存在（原用於原生/外來狀態篩選），此處使用 IF NOT EXISTS 保留不報錯
ADD COLUMN IF NOT EXISTS origin text,
ADD COLUMN IF NOT EXISTS altitude text,
ADD COLUMN IF NOT EXISTS phenology text,
ADD COLUMN IF NOT EXISTS endemic text,
ADD COLUMN IF NOT EXISTS cultivation text,
-- 植物志
ADD COLUMN IF NOT EXISTS flora_frps text,
ADD COLUMN IF NOT EXISTS flora_foc_en text,
ADD COLUMN IF NOT EXISTS flora_foc_zh text,
ADD COLUMN IF NOT EXISTS flora_hpc text,
ADD COLUMN IF NOT EXISTS flora_isc text;

-- 欄位中文說明（方便於 Supabase / PostgreSQL 檢視）
COMMENT ON COLUMN public.plant_species.life_form IS '形態特徵_生活型（喬木、灌木、草本等）';
COMMENT ON COLUMN public.plant_species.habit IS '形態特徵_株（植株整體特徵）';
COMMENT ON COLUMN public.plant_species.branch IS '形態特徵_枝（枝條特徵）';
COMMENT ON COLUMN public.plant_species.leaf IS '形態特徵_葉（葉片特徵）';
COMMENT ON COLUMN public.plant_species.flower IS '形態特徵_花（花朵特徵）';
COMMENT ON COLUMN public.plant_species.fruit IS '形態特徵_果（果實特徵）';
COMMENT ON COLUMN public.plant_species.seed IS '形態特徵_種子（種子特徵）';
COMMENT ON COLUMN public.plant_species.root IS '形態特徵_根（根部特徵）';
COMMENT ON COLUMN public.plant_species.stem IS '形態特徵_莖（莖部特徵）';
COMMENT ON COLUMN public.plant_species.sporangium IS '形態特徵_孢子囊（蕨類／孢子植物）';
COMMENT ON COLUMN public.plant_species.morphology IS '形態特徵_形態特徵（綜合形態描述）';
COMMENT ON COLUMN public.plant_species.diagnostic_features IS '形態特徵_識別要點（關鍵辨識特徵）';
COMMENT ON COLUMN public.plant_species.microspore IS '形態特徵_小孢子';
COMMENT ON COLUMN public.plant_species.male_cone IS '形態特徵_雄球花（裸子植物雄球花）';
COMMENT ON COLUMN public.plant_species.megaspore IS '形態特徵_大孢子';
COMMENT ON COLUMN public.plant_species.female_cone IS '形態特徵_雌球花（裸子植物雌球花）';
COMMENT ON COLUMN public.plant_species.altitude IS '生態習性_海拔';
COMMENT ON COLUMN public.plant_species.phenology IS '生態習性_物候（花期、果期等）';
COMMENT ON COLUMN public.plant_species.endemic IS '生態習性_特有（是否為特有種）';
COMMENT ON COLUMN public.plant_species.cultivation IS '生態習性_栽培（栽培資訊）';
COMMENT ON COLUMN public.plant_species.flora_frps IS '植物志_中國植物志(FRPS)';
COMMENT ON COLUMN public.plant_species.flora_foc_en IS '植物志_Flora_of_China英文版(FOC)';
COMMENT ON COLUMN public.plant_species.flora_foc_zh IS '植物志_Flora_of_China中文版(FOCN)';
COMMENT ON COLUMN public.plant_species.flora_hpc IS '植物志_中國高等植物(HPC)';
COMMENT ON COLUMN public.plant_species.flora_isc IS '植物志_中國高等植物圖鑑(ISC)';
