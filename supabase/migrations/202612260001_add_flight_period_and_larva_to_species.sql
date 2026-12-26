-- ============================================================
-- Migration: 202612260001_add_flight_period_and_larva_to_species.sql
-- Description: 為 species 表新增飛行期月份陣列 (flight_period: integer[], 1-12)
--              與幼蟲描述中英文欄位 (larva_chi, larva_eng)
-- ============================================================

-- 1. 新增欄位
ALTER TABLE public.species
ADD COLUMN IF NOT EXISTS flight_period integer[],
ADD COLUMN IF NOT EXISTS larva_chi text,
ADD COLUMN IF NOT EXISTS larva_eng text;

-- 2. 約束 flight_period 僅允許 1 至 12 的月份整數（允許 NULL）
DO $$
BEGIN
    ALTER TABLE public.species
        DROP CONSTRAINT IF EXISTS species_flight_period_months_check;

    ALTER TABLE public.species
        ADD CONSTRAINT species_flight_period_months_check
        CHECK (
            flight_period IS NULL
            OR flight_period <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]::integer[]
        );
END
$$;

-- 3. 為 flight_period 建立 GIN 索引，方便未來依月份陣列篩選
CREATE INDEX IF NOT EXISTS idx_species_flight_period
    ON public.species USING GIN (flight_period);
