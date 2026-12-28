-- ============================================================
-- Migration: 202612280001_bilingual_plant_morphology_and_ecology_columns.sql
-- Description: 將 plant_species 的形態特徵 (16 組) 與生態習性 (5 組) 欄位
--              改為雙語欄位 (*_chi / *_eng)，原欄位平滑更名為 *_chi 並新增 *_eng
-- ============================================================

-- 1. 若舊的無後綴欄位存在，先更名為 *_chi（保留既有資料）
DO $$
DECLARE
  col_name text;
  cols text[] := ARRAY[
    'life_form',
    'habit',
    'branch',
    'leaf',
    'flower',
    'fruit',
    'seed',
    'root',
    'stem',
    'sporangium',
    'morphology',
    'diagnostic_features',
    'microspore',
    'male_cone',
    'megaspore',
    'female_cone',
    'origin_area',
    'altitude',
    'phenology',
    'endemic',
    'cultivation'
  ];
BEGIN
  FOREACH col_name IN ARRAY cols LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'plant_species'
        AND column_name = col_name
    ) AND NOT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'plant_species'
        AND column_name = col_name || '_chi'
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.plant_species RENAME COLUMN %I TO %I',
        col_name,
        col_name || '_chi'
      );
    END IF;
  END LOOP;
END
$$;

-- 2. 確保所有 *_chi 與 *_eng 欄位皆存在
ALTER TABLE public.plant_species
-- 形態特徵（中／英）
ADD COLUMN IF NOT EXISTS life_form_chi text,
ADD COLUMN IF NOT EXISTS life_form_eng text,
ADD COLUMN IF NOT EXISTS habit_chi text,
ADD COLUMN IF NOT EXISTS habit_eng text,
ADD COLUMN IF NOT EXISTS branch_chi text,
ADD COLUMN IF NOT EXISTS branch_eng text,
ADD COLUMN IF NOT EXISTS leaf_chi text,
ADD COLUMN IF NOT EXISTS leaf_eng text,
ADD COLUMN IF NOT EXISTS flower_chi text,
ADD COLUMN IF NOT EXISTS flower_eng text,
ADD COLUMN IF NOT EXISTS fruit_chi text,
ADD COLUMN IF NOT EXISTS fruit_eng text,
ADD COLUMN IF NOT EXISTS seed_chi text,
ADD COLUMN IF NOT EXISTS seed_eng text,
ADD COLUMN IF NOT EXISTS root_chi text,
ADD COLUMN IF NOT EXISTS root_eng text,
ADD COLUMN IF NOT EXISTS stem_chi text,
ADD COLUMN IF NOT EXISTS stem_eng text,
ADD COLUMN IF NOT EXISTS sporangium_chi text,
ADD COLUMN IF NOT EXISTS sporangium_eng text,
ADD COLUMN IF NOT EXISTS morphology_chi text,
ADD COLUMN IF NOT EXISTS morphology_eng text,
ADD COLUMN IF NOT EXISTS diagnostic_features_chi text,
ADD COLUMN IF NOT EXISTS diagnostic_features_eng text,
ADD COLUMN IF NOT EXISTS microspore_chi text,
ADD COLUMN IF NOT EXISTS microspore_eng text,
ADD COLUMN IF NOT EXISTS male_cone_chi text,
ADD COLUMN IF NOT EXISTS male_cone_eng text,
ADD COLUMN IF NOT EXISTS megaspore_chi text,
ADD COLUMN IF NOT EXISTS megaspore_eng text,
ADD COLUMN IF NOT EXISTS female_cone_chi text,
ADD COLUMN IF NOT EXISTS female_cone_eng text,
-- 生態習性（中／英）
ADD COLUMN IF NOT EXISTS origin_area_chi text,
ADD COLUMN IF NOT EXISTS origin_area_eng text,
ADD COLUMN IF NOT EXISTS altitude_chi text,
ADD COLUMN IF NOT EXISTS altitude_eng text,
ADD COLUMN IF NOT EXISTS phenology_chi text,
ADD COLUMN IF NOT EXISTS phenology_eng text,
ADD COLUMN IF NOT EXISTS endemic_chi text,
ADD COLUMN IF NOT EXISTS endemic_eng text,
ADD COLUMN IF NOT EXISTS cultivation_chi text,
ADD COLUMN IF NOT EXISTS cultivation_eng text;

-- 3. 欄位說明
COMMENT ON COLUMN public.plant_species.life_form_chi IS '形態特徵_生活型（中）';
COMMENT ON COLUMN public.plant_species.life_form_eng IS '形態特徵_生活型（英）';
COMMENT ON COLUMN public.plant_species.habit_chi IS '形態特徵_株（中）';
COMMENT ON COLUMN public.plant_species.habit_eng IS '形態特徵_株（英）';
COMMENT ON COLUMN public.plant_species.branch_chi IS '形態特徵_枝（中）';
COMMENT ON COLUMN public.plant_species.branch_eng IS '形態特徵_枝（英）';
COMMENT ON COLUMN public.plant_species.leaf_chi IS '形態特徵_葉（中）';
COMMENT ON COLUMN public.plant_species.leaf_eng IS '形態特徵_葉（英）';
COMMENT ON COLUMN public.plant_species.flower_chi IS '形態特徵_花（中）';
COMMENT ON COLUMN public.plant_species.flower_eng IS '形態特徵_花（英）';
COMMENT ON COLUMN public.plant_species.fruit_chi IS '形態特徵_果（中）';
COMMENT ON COLUMN public.plant_species.fruit_eng IS '形態特徵_果（英）';
COMMENT ON COLUMN public.plant_species.seed_chi IS '形態特徵_種子（中）';
COMMENT ON COLUMN public.plant_species.seed_eng IS '形態特徵_種子（英）';
COMMENT ON COLUMN public.plant_species.root_chi IS '形態特徵_根（中）';
COMMENT ON COLUMN public.plant_species.root_eng IS '形態特徵_根（英）';
COMMENT ON COLUMN public.plant_species.stem_chi IS '形態特徵_莖（中）';
COMMENT ON COLUMN public.plant_species.stem_eng IS '形態特徵_莖（英）';
COMMENT ON COLUMN public.plant_species.sporangium_chi IS '形態特徵_孢子囊（中）';
COMMENT ON COLUMN public.plant_species.sporangium_eng IS '形態特徵_孢子囊（英）';
COMMENT ON COLUMN public.plant_species.morphology_chi IS '形態特徵_形態特徵（中）';
COMMENT ON COLUMN public.plant_species.morphology_eng IS '形態特徵_形態特徵（英）';
COMMENT ON COLUMN public.plant_species.diagnostic_features_chi IS '形態特徵_識別要點（中）';
COMMENT ON COLUMN public.plant_species.diagnostic_features_eng IS '形態特徵_識別要點（英）';
COMMENT ON COLUMN public.plant_species.microspore_chi IS '形態特徵_小孢子（中）';
COMMENT ON COLUMN public.plant_species.microspore_eng IS '形態特徵_小孢子（英）';
COMMENT ON COLUMN public.plant_species.male_cone_chi IS '形態特徵_雄球花（中）';
COMMENT ON COLUMN public.plant_species.male_cone_eng IS '形態特徵_雄球花（英）';
COMMENT ON COLUMN public.plant_species.megaspore_chi IS '形態特徵_大孢子（中）';
COMMENT ON COLUMN public.plant_species.megaspore_eng IS '形態特徵_大孢子（英）';
COMMENT ON COLUMN public.plant_species.female_cone_chi IS '形態特徵_雌球花（中）';
COMMENT ON COLUMN public.plant_species.female_cone_eng IS '形態特徵_雌球花（英）';
COMMENT ON COLUMN public.plant_species.origin_area_chi IS '生態習性_產地（中）';
COMMENT ON COLUMN public.plant_species.origin_area_eng IS '生態習性_產地（英）';
COMMENT ON COLUMN public.plant_species.altitude_chi IS '生態習性_海拔（中）';
COMMENT ON COLUMN public.plant_species.altitude_eng IS '生態習性_海拔（英）';
COMMENT ON COLUMN public.plant_species.phenology_chi IS '生態習性_物候（中）';
COMMENT ON COLUMN public.plant_species.phenology_eng IS '生態習性_物候（英）';
COMMENT ON COLUMN public.plant_species.endemic_chi IS '生態習性_特有（中，文字描述）';
COMMENT ON COLUMN public.plant_species.endemic_eng IS '生態習性_特有（英，文字描述）';
COMMENT ON COLUMN public.plant_species.cultivation_chi IS '生態習性_栽培（中）';
COMMENT ON COLUMN public.plant_species.cultivation_eng IS '生態習性_栽培（英）';
