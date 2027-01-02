-- ============================================================
-- Migration: 202701020002_add_fungi_morphology_and_ecology_columns.sql
-- Description: 為 fungi_species 資料表新增 13 組（共 26 個）中英文形態、生態與用途相關 text 欄位
-- ============================================================

ALTER TABLE public.fungi_species
-- 用途、生態習性與鑑定特徵（中／英）
ADD COLUMN IF NOT EXISTS usage_chi text,
ADD COLUMN IF NOT EXISTS usage_eng text,
ADD COLUMN IF NOT EXISTS fruiting_season_chi text,
ADD COLUMN IF NOT EXISTS fruiting_season_eng text,
ADD COLUMN IF NOT EXISTS substrate_chi text,
ADD COLUMN IF NOT EXISTS substrate_eng text,
ADD COLUMN IF NOT EXISTS growth_habit_chi text,
ADD COLUMN IF NOT EXISTS growth_habit_eng text,
ADD COLUMN IF NOT EXISTS spore_print_color_chi text,
ADD COLUMN IF NOT EXISTS spore_print_color_eng text,
ADD COLUMN IF NOT EXISTS diagnostic_features_chi text,
ADD COLUMN IF NOT EXISTS diagnostic_features_eng text,
ADD COLUMN IF NOT EXISTS hk_abundance_chi text,
ADD COLUMN IF NOT EXISTS hk_abundance_eng text,
-- 子實體與顯微形態特徵（中／英）
ADD COLUMN IF NOT EXISTS fruiting_body_chi text,
ADD COLUMN IF NOT EXISTS fruiting_body_eng text,
ADD COLUMN IF NOT EXISTS cap_chi text,
ADD COLUMN IF NOT EXISTS cap_eng text,
ADD COLUMN IF NOT EXISTS hymenophore_chi text,
ADD COLUMN IF NOT EXISTS hymenophore_eng text,
ADD COLUMN IF NOT EXISTS stipe_chi text,
ADD COLUMN IF NOT EXISTS stipe_eng text,
ADD COLUMN IF NOT EXISTS flesh_chi text,
ADD COLUMN IF NOT EXISTS flesh_eng text,
ADD COLUMN IF NOT EXISTS spores_chi text,
ADD COLUMN IF NOT EXISTS spores_eng text;

-- 欄位說明（方便於 Supabase / PostgreSQL 檢視）
COMMENT ON COLUMN public.fungi_species.usage_chi IS '用途（中）';
COMMENT ON COLUMN public.fungi_species.usage_eng IS '用途（英）';
COMMENT ON COLUMN public.fungi_species.fruiting_season_chi IS '子實體出現季節（中）';
COMMENT ON COLUMN public.fungi_species.fruiting_season_eng IS '子實體出現季節（英）';
COMMENT ON COLUMN public.fungi_species.substrate_chi IS '生長基質：腐木、枯枝、地面、糞、昆蟲寄主等（中）';
COMMENT ON COLUMN public.fungi_species.substrate_eng IS '生長基質：腐木、枯枝、地面、糞、昆蟲寄主等（英）';
COMMENT ON COLUMN public.fungi_species.growth_habit_chi IS '生長習性：單生、散生、群生、叢生、疊生（中）';
COMMENT ON COLUMN public.fungi_species.growth_habit_eng IS '生長習性：單生、散生、群生、叢生、疊生（英）';
COMMENT ON COLUMN public.fungi_species.spore_print_color_chi IS '孢子印顏色，鑑定關鍵特徵（中）';
COMMENT ON COLUMN public.fungi_species.spore_print_color_eng IS '孢子印顏色，鑑定關鍵特徵（英）';
COMMENT ON COLUMN public.fungi_species.diagnostic_features_chi IS '鑑定要點（中）';
COMMENT ON COLUMN public.fungi_species.diagnostic_features_eng IS '鑑定要點（英）';
COMMENT ON COLUMN public.fungi_species.hk_abundance_chi IS '香港常見程度（常見／偶見／罕見等）（中）';
COMMENT ON COLUMN public.fungi_species.hk_abundance_eng IS '香港常見程度（常見／偶見／罕見等）（英）';
COMMENT ON COLUMN public.fungi_species.fruiting_body_chi IS '子實體整體大小、形狀、質地（中）';
COMMENT ON COLUMN public.fungi_species.fruiting_body_eng IS '子實體整體大小、形狀、質地（英）';
COMMENT ON COLUMN public.fungi_species.cap_chi IS '菌蓋（中）';
COMMENT ON COLUMN public.fungi_species.cap_eng IS '菌蓋（英）';
COMMENT ON COLUMN public.fungi_species.hymenophore_chi IS '菌褶／菌管／菌孔／菌齒（中）';
COMMENT ON COLUMN public.fungi_species.hymenophore_eng IS '菌褶／菌管／菌孔／菌齒（英）';
COMMENT ON COLUMN public.fungi_species.stipe_chi IS '菌柄，連菌環、菌托（中）';
COMMENT ON COLUMN public.fungi_species.stipe_eng IS '菌柄，連菌環、菌托（英）';
COMMENT ON COLUMN public.fungi_species.flesh_chi IS '菌肉顏色、變色反應、氣味、味道（中）';
COMMENT ON COLUMN public.fungi_species.flesh_eng IS '菌肉顏色、變色反應、氣味、味道（英）';
COMMENT ON COLUMN public.fungi_species.spores_chi IS '孢子形狀、大小、紋飾（中）';
COMMENT ON COLUMN public.fungi_species.spores_eng IS '孢子形狀、大小、紋飾（英）';
