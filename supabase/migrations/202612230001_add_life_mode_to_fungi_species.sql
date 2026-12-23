-- ============================================================
-- Migration: 202612230001_add_life_mode_to_fungi_species.sql
-- Description: 為 fungi_species 新增 life_mode_eng 與 life_mode_chi 欄位（支援單選與多選），
--              建立 taxonomy_mappings 對照資料與自動同步翻譯 Trigger
-- ============================================================

-- 1. 新增生活型態中英文欄位
ALTER TABLE public.fungi_species
    ADD COLUMN IF NOT EXISTS life_mode_eng text,
    ADD COLUMN IF NOT EXISTS life_mode_chi text;

-- 2. 工具函式：依常見分隔符（, 、 ， ; ；）切分並清理空白
CREATE OR REPLACE FUNCTION public.split_fungi_life_modes(raw text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT COALESCE(
        array_agg(DISTINCT token ORDER BY token) FILTER (WHERE token <> ''),
        ARRAY[]::text[]
    )
    FROM (
        SELECT btrim(part) AS token
        FROM regexp_split_to_table(COALESCE(raw, ''), '[,，、;；]') AS part
    ) s;
$$;

-- 3. 限制只允許指定的 6 種類型（允許 NULL，支援單值或逗號/頓號分隔的多值）
DO $$
BEGIN
    ALTER TABLE public.fungi_species
        DROP CONSTRAINT IF EXISTS fungi_species_life_mode_eng_check;
    ALTER TABLE public.fungi_species
        DROP CONSTRAINT IF EXISTS fungi_species_life_mode_chi_check;

    ALTER TABLE public.fungi_species
        ADD CONSTRAINT fungi_species_life_mode_eng_check
        CHECK (
            life_mode_eng IS NULL
            OR btrim(life_mode_eng) = ''
            OR (
                cardinality(public.split_fungi_life_modes(life_mode_eng)) > 0
                AND public.split_fungi_life_modes(life_mode_eng) <@ ARRAY[
                    'Endophytic',
                    'Lichens',
                    'Mycorrhizal',
                    'Pathogenic',
                    'Saprobic',
                    'Symbiotic'
                ]::text[]
            )
        );

    ALTER TABLE public.fungi_species
        ADD CONSTRAINT fungi_species_life_mode_chi_check
        CHECK (
            life_mode_chi IS NULL
            OR btrim(life_mode_chi) = ''
            OR (
                cardinality(public.split_fungi_life_modes(life_mode_chi)) > 0
                AND public.split_fungi_life_modes(life_mode_chi) <@ ARRAY[
                    '內生菌',
                    '地衣',
                    '菌根菌',
                    '病原菌',
                    '腐生菌',
                    '共生菌'
                ]::text[]
            )
        );
END
$$;

-- 4. 建立索引以最佳化篩選效能
CREATE INDEX IF NOT EXISTS idx_fungi_species_life_mode_eng
    ON public.fungi_species(life_mode_eng);

-- 5. 插入 6 組生活型態中英文對照至 taxonomy_mappings 表 (taxa_type = 'fungi', rank = 'life_mode')
INSERT INTO public.taxonomy_mappings (taxa_type, rank, name_eng, name_chi) VALUES
    ('fungi', 'life_mode', 'Endophytic', '內生菌'),
    ('fungi', 'life_mode', 'Lichens', '地衣'),
    ('fungi', 'life_mode', 'Mycorrhizal', '菌根菌'),
    ('fungi', 'life_mode', 'Pathogenic', '病原菌'),
    ('fungi', 'life_mode', 'Saprobic', '腐生菌'),
    ('fungi', 'life_mode', 'Symbiotic', '共生菌')
ON CONFLICT DO NOTHING;

-- 6. 建立 Trigger：寫入或更新 life_mode_eng 時（單值或多值），
--    自動從 taxonomy_mappings 逐一翻譯並以「、」串接寫入 life_mode_chi，
--    同時將 life_mode_eng 正規化為「, 」分隔（保留原始順序並去除重複）
CREATE OR REPLACE FUNCTION public.sync_fungi_life_mode_chi()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    tokens text[];
    norm_eng_parts text[] := ARRAY[]::text[];
    chi_parts text[] := ARRAY[]::text[];
    raw_token text;
    clean_token text;
    mapped_eng text;
    mapped_chi text;
BEGIN
    IF NEW.life_mode_eng IS NULL OR btrim(NEW.life_mode_eng) = '' THEN
        NEW.life_mode_eng := NULL;
        NEW.life_mode_chi := NULL;
        RETURN NEW;
    END IF;

    SELECT array_agg(btrim(part) ORDER BY ord)
    INTO tokens
    FROM regexp_split_to_table(NEW.life_mode_eng, '[,，、;；]') WITH ORDINALITY AS t(part, ord)
    WHERE btrim(part) <> '';

    IF tokens IS NULL OR cardinality(tokens) = 0 THEN
        NEW.life_mode_eng := NULL;
        NEW.life_mode_chi := NULL;
        RETURN NEW;
    END IF;

    FOREACH raw_token IN ARRAY tokens LOOP
        clean_token := btrim(raw_token);
        mapped_eng := NULL;
        mapped_chi := NULL;

        SELECT name_eng, name_chi
        INTO mapped_eng, mapped_chi
        FROM public.taxonomy_mappings
        WHERE lower(taxa_type) = 'fungi'
          AND lower(rank) = 'life_mode'
          AND lower(btrim(name_eng)) = lower(clean_token)
        LIMIT 1;

        IF mapped_eng IS NULL THEN
            mapped_eng := clean_token;
        END IF;

        IF NOT (mapped_eng = ANY(norm_eng_parts)) THEN
            norm_eng_parts := array_append(norm_eng_parts, mapped_eng);
        END IF;

        IF mapped_chi IS NOT NULL AND NOT (mapped_chi = ANY(chi_parts)) THEN
            chi_parts := array_append(chi_parts, mapped_chi);
        END IF;
    END LOOP;

    NEW.life_mode_eng := NULLIF(array_to_string(norm_eng_parts, ', '), '');
    NEW.life_mode_chi := NULLIF(array_to_string(chi_parts, '、'), '');

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_fungi_life_mode_chi ON public.fungi_species;
CREATE TRIGGER trg_sync_fungi_life_mode_chi
    BEFORE INSERT OR UPDATE OF life_mode_eng ON public.fungi_species
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_fungi_life_mode_chi();
