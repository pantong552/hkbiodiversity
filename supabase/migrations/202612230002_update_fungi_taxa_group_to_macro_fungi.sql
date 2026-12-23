-- ============================================================
-- Migration: 202612230002_update_fungi_taxa_group_to_macro_fungi.sql
-- Description: 將整個 fungi_species 資料表的 taxa_group 更新為 'Macro fungi'，
--              設定預設值並加入 taxonomy_mappings 對照資料
-- ============================================================

-- 1. 更新現有所有 fungi_species 資料
UPDATE public.fungi_species
SET taxa_group = 'Macro fungi';

-- 2. 修改欄位預設值
ALTER TABLE public.fungi_species
    ALTER COLUMN taxa_group SET DEFAULT 'Macro fungi';

-- 3. 在 taxonomy_mappings 加入 fungi taxa_group 預設對照（若不存在）
INSERT INTO public.taxonomy_mappings (rank, taxa_type, name_eng, name_chi)
SELECT 'taxa_group', 'fungi', 'Macro fungi', '大型真菌'
WHERE NOT EXISTS (
    SELECT 1
    FROM public.taxonomy_mappings
    WHERE lower(taxa_type) = 'fungi'
      AND lower(rank) = 'taxa_group'
      AND lower(btrim(name_eng)) = 'macro fungi'
);
