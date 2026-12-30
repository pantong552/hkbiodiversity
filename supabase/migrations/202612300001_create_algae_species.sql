-- ============================================================
-- Migration: 202612300001_create_algae_species.sql
-- Description: 建立藻類 (Algae) 物種資料表 (格式先與 species 表完全相同)、
--              獨立主鍵序號、RLS 權限、解剖圖約束更新，以及統計與表格篩選 RPC
-- ============================================================

-- 1. 建立 algae_species 資料表（完整複製現有 species 表之欄位、預設值、約束、索引與 Identity）
CREATE TABLE IF NOT EXISTS public.algae_species (
    LIKE public.species
    INCLUDING DEFAULTS
    INCLUDING CONSTRAINTS
    INCLUDING INDEXES
    INCLUDING GENERATED
    INCLUDING IDENTITY
);

-- 2. 若 species.id 採用 serial (nextval) 而非 GENERATED AS IDENTITY，為 algae_species 建立獨立 sequence
DO $$
DECLARE
    col_default text;
    col_identity text;
BEGIN
    SELECT column_default, is_identity
    INTO col_default, col_identity
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'algae_species'
      AND column_name = 'id';

    IF col_identity = 'NO' AND col_default IS NOT NULL AND col_default LIKE 'nextval(%' THEN
        CREATE SEQUENCE IF NOT EXISTS public.algae_species_id_seq;
        ALTER TABLE public.algae_species
            ALTER COLUMN id SET DEFAULT nextval('public.algae_species_id_seq'::regclass);
        ALTER SEQUENCE public.algae_species_id_seq OWNED BY public.algae_species.id;
        PERFORM setval(
            'public.algae_species_id_seq',
            COALESCE((SELECT MAX(id) FROM public.algae_species), 1),
            (SELECT COUNT(*) > 0 FROM public.algae_species)
        );
    END IF;
END $$;

-- 3. 補充常用查詢索引（若 LIKE 未包含則補建）
CREATE INDEX IF NOT EXISTS idx_algae_species_taxa_id ON public.algae_species(taxa_id);
CREATE INDEX IF NOT EXISTS idx_algae_species_inat_id ON public.algae_species(inat_id);
CREATE INDEX IF NOT EXISTS idx_algae_species_taxa_group ON public.algae_species(taxa_group);
CREATE INDEX IF NOT EXISTS idx_algae_species_scientific_name ON public.algae_species(scientific_name);
CREATE INDEX IF NOT EXISTS idx_algae_species_common_name_chi ON public.algae_species(common_name_chi);
CREATE INDEX IF NOT EXISTS idx_algae_species_common_name_eng ON public.algae_species(common_name_eng);
CREATE INDEX IF NOT EXISTS idx_algae_species_phylum_eng ON public.algae_species(phylum_eng);
CREATE INDEX IF NOT EXISTS idx_algae_species_class_eng ON public.algae_species(class_eng);
CREATE INDEX IF NOT EXISTS idx_algae_species_order_eng ON public.algae_species(order_eng);
CREATE INDEX IF NOT EXISTS idx_algae_species_family_eng ON public.algae_species(family_eng);
CREATE INDEX IF NOT EXISTS idx_algae_species_genus_eng ON public.algae_species(genus_eng);
CREATE INDEX IF NOT EXISTS idx_algae_species_informal_group_eng ON public.algae_species(informal_group_eng);
CREATE INDEX IF NOT EXISTS idx_algae_species_iucn ON public.algae_species(iucn);
CREATE INDEX IF NOT EXISTS idx_algae_species_native_status ON public.algae_species(native_status);

-- 4. 設定 Row Level Security (RLS)
ALTER TABLE public.algae_species ENABLE ROW LEVEL SECURITY;

-- 允許所有人（包含未登入之匿名使用者）讀取藻類資料
DROP POLICY IF EXISTS "Public read access for algae_species" ON public.algae_species;
CREATE POLICY "Public read access for algae_species"
ON public.algae_species FOR SELECT
TO public
USING (true);

-- 允許已登入使用者/協作者管理資料（比照 fungi_species）
DROP POLICY IF EXISTS "Authenticated users can manage algae_species" ON public.algae_species;
CREATE POLICY "Authenticated users can manage algae_species"
ON public.algae_species FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 明確允許管理員 (admin) 新增資料至 algae_species（比照 202612160001_allow_admin_insert_species_tables.sql）
DROP POLICY IF EXISTS "Admins can insert algae_species" ON public.algae_species;
CREATE POLICY "Admins can insert algae_species"
ON public.algae_species
FOR INSERT
TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
    )
);

-- 5. 更新 species_anatomy_illustrations 的 table_name 約束與刪除連動 Trigger（若資料表存在）
DO $$
DECLARE
    constraint_name text;
BEGIN
    IF to_regclass('public.species_anatomy_illustrations') IS NOT NULL THEN
        SELECT con.conname
        INTO constraint_name
        FROM pg_constraint con
        JOIN pg_class rel ON rel.oid = con.conrelid
        JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
        WHERE nsp.nspname = 'public'
          AND rel.relname = 'species_anatomy_illustrations'
          AND con.contype = 'c'
          AND pg_get_constraintdef(con.oid) LIKE '%table_name%'
        LIMIT 1;

        IF constraint_name IS NOT NULL THEN
            EXECUTE format('ALTER TABLE public.species_anatomy_illustrations DROP CONSTRAINT %I', constraint_name);
        END IF;

        ALTER TABLE public.species_anatomy_illustrations
            ADD CONSTRAINT species_anatomy_illustrations_table_name_check
            CHECK (table_name IN ('species', 'plant_species', 'fungi_species', 'algae_species'));
    END IF;
END $$;

DO $$
BEGIN
    IF to_regprocedure('public.delete_species_anatomy_illustration()') IS NOT NULL THEN
        DROP TRIGGER IF EXISTS algae_species_delete_anatomy_illustration ON public.algae_species;
        CREATE TRIGGER algae_species_delete_anatomy_illustration
            AFTER DELETE ON public.algae_species
            FOR EACH ROW EXECUTE FUNCTION public.delete_species_anatomy_illustration();
    END IF;
END $$;

-- 6. 建立側邊欄過濾統計 RPC 函數: get_algae_species_stats
CREATE OR REPLACE FUNCTION public.get_algae_species_stats(
    p_phylum_eng text[] DEFAULT '{}'::text[],
    p_class_eng text[] DEFAULT '{}'::text[],
    p_order_eng text[] DEFAULT '{}'::text[],
    p_family_eng text[] DEFAULT '{}'::text[],
    p_genus_eng text[] DEFAULT '{}'::text[],
    p_informal_group_eng text[] DEFAULT '{}'::text[],
    p_iucn text[] DEFAULT '{}'::text[],
    p_is_cap170 boolean DEFAULT NULL,
    p_is_cap586 boolean DEFAULT NULL,
    p_search text DEFAULT ''::text,
    p_taxa_group text[] DEFAULT '{}'::text[]
)
RETURNS json
LANGUAGE sql
STABLE
AS $$
    WITH filtered_algae AS (
        SELECT *
        FROM public.algae_species
        WHERE
            (cardinality(p_phylum_eng) = 0 OR phylum_eng = ANY(p_phylum_eng)) AND
            (cardinality(p_class_eng) = 0 OR class_eng = ANY(p_class_eng)) AND
            (cardinality(p_order_eng) = 0 OR order_eng = ANY(p_order_eng)) AND
            (cardinality(p_family_eng) = 0 OR family_eng = ANY(p_family_eng)) AND
            (cardinality(p_genus_eng) = 0 OR genus_eng = ANY(p_genus_eng)) AND
            (cardinality(p_informal_group_eng) = 0 OR informal_group_eng = ANY(p_informal_group_eng)) AND
            (cardinality(p_taxa_group) = 0 OR taxa_group = ANY(p_taxa_group)) AND
            (cardinality(p_iucn) = 0 OR iucn = ANY(p_iucn)) AND
            (p_is_cap170 IS DISTINCT FROM TRUE OR cap170 = 'Y') AND
            (p_is_cap586 IS DISTINCT FROM TRUE OR cap586 = 'Y') AND
            (
                p_search = '' OR
                scientific_name ILIKE '%' || p_search || '%' OR
                common_name_chi ILIKE '%' || p_search || '%' OR
                common_name_eng ILIKE '%' || p_search || '%' OR
                alias_scientific_name ILIKE '%' || p_search || '%' OR
                alias_common_name_chi ILIKE '%' || p_search || '%' OR
                alias_common_name_eng ILIKE '%' || p_search || '%'
            )
    )
    SELECT json_build_object(
        'phylum_eng', (SELECT json_agg(t) FROM (SELECT phylum_eng AS name, count(*)::int AS count FROM filtered_algae WHERE phylum_eng IS NOT NULL GROUP BY phylum_eng ORDER BY count(*) DESC) t),
        'class_eng', (SELECT json_agg(t) FROM (SELECT class_eng AS name, count(*)::int AS count FROM filtered_algae WHERE class_eng IS NOT NULL GROUP BY class_eng ORDER BY count(*) DESC) t),
        'order_eng', (SELECT json_agg(t) FROM (SELECT order_eng AS name, count(*)::int AS count FROM filtered_algae WHERE order_eng IS NOT NULL GROUP BY order_eng ORDER BY count(*) DESC) t),
        'family_eng', (SELECT json_agg(t) FROM (SELECT family_eng AS name, count(*)::int AS count FROM filtered_algae WHERE family_eng IS NOT NULL GROUP BY family_eng ORDER BY count(*) DESC) t),
        'genus_eng', (SELECT json_agg(t) FROM (SELECT genus_eng AS name, count(*)::int AS count FROM filtered_algae WHERE genus_eng IS NOT NULL GROUP BY genus_eng ORDER BY count(*) DESC) t),
        'informal_group_eng', (SELECT json_agg(t) FROM (SELECT informal_group_eng AS name, count(*)::int AS count FROM filtered_algae WHERE informal_group_eng IS NOT NULL GROUP BY informal_group_eng ORDER BY count(*) DESC) t),
        'taxa_group', (SELECT json_agg(t) FROM (SELECT taxa_group AS name, count(*)::int AS count FROM filtered_algae WHERE taxa_group IS NOT NULL GROUP BY taxa_group ORDER BY count(*) DESC) t),
        'iucn', (SELECT json_object_agg(iucn, count) FROM (SELECT iucn, count(*)::int AS count FROM filtered_algae WHERE iucn IS NOT NULL GROUP BY iucn) t)
    );
$$;

-- 7. 建立表格篩選中繼資料 RPC 函數: get_algae_table_metadata
CREATE OR REPLACE FUNCTION public.get_algae_table_metadata(
    p_search text DEFAULT ''::text,
    p_phylum text[] DEFAULT '{}'::text[],
    p_class text[] DEFAULT '{}'::text[],
    p_order text[] DEFAULT '{}'::text[],
    p_family text[] DEFAULT '{}'::text[],
    p_genus text[] DEFAULT '{}'::text[],
    p_informal_group text[] DEFAULT '{}'::text[],
    p_scientific_name text[] DEFAULT '{}'::text[],
    p_common_name text[] DEFAULT '{}'::text[],
    p_iucn text[] DEFAULT '{}'::text[],
    p_native_status text[] DEFAULT '{}'::text[],
    p_is_cap170 boolean DEFAULT false,
    p_is_cap586 boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    result jsonb;
BEGIN
    WITH filtered_data AS (
        SELECT * FROM public.algae_species
        WHERE (p_search = '' OR
               common_name_chi ILIKE '%'||p_search||'%' OR
               common_name_eng ILIKE '%'||p_search||'%' OR
               scientific_name ILIKE '%'||p_search||'%' OR
               alias_common_name_chi ILIKE '%'||p_search||'%' OR
               alias_common_name_eng ILIKE '%'||p_search||'%' OR
               alias_scientific_name ILIKE '%'||p_search||'%')
          AND (cardinality(p_phylum) = 0 OR phylum_eng = ANY(p_phylum))
          AND (cardinality(p_class) = 0 OR class_eng = ANY(p_class))
          AND (cardinality(p_order) = 0 OR order_eng = ANY(p_order))
          AND (cardinality(p_family) = 0 OR family_eng = ANY(p_family))
          AND (cardinality(p_genus) = 0 OR genus_eng = ANY(p_genus))
          AND (cardinality(p_informal_group) = 0 OR informal_group_eng = ANY(p_informal_group))
          AND (cardinality(p_scientific_name) = 0 OR scientific_name = ANY(p_scientific_name))
          AND (cardinality(p_common_name) = 0 OR common_name_chi = ANY(p_common_name))
          AND (cardinality(p_iucn) = 0 OR iucn = ANY(p_iucn))
          AND (cardinality(p_native_status) = 0 OR native_status = ANY(p_native_status))
          AND (NOT COALESCE(p_is_cap170, false) OR cap170 = 'Y')
          AND (NOT COALESCE(p_is_cap586, false) OR cap586 = 'Y')
    )
    SELECT jsonb_build_object(
        'order', (SELECT jsonb_agg(t) FROM (SELECT order_eng as name, order_eng as en, count(*)::int as count FROM filtered_data WHERE order_eng IS NOT NULL GROUP BY order_eng ORDER BY count DESC) t),
        'family', (SELECT jsonb_agg(t) FROM (SELECT family_eng as name, family_eng as en, count(*)::int as count FROM filtered_data WHERE family_eng IS NOT NULL GROUP BY family_eng ORDER BY count DESC) t),
        'genus', (SELECT jsonb_agg(t) FROM (SELECT genus_eng as name, genus_eng as en, count(*)::int as count FROM filtered_data WHERE genus_eng IS NOT NULL GROUP BY genus_eng ORDER BY count DESC) t),
        'scientific_name', (SELECT jsonb_agg(t) FROM (SELECT scientific_name as name, scientific_name as display, count(*)::int as count FROM filtered_data GROUP BY scientific_name ORDER BY count DESC) t),
        'common_name', (SELECT jsonb_agg(t) FROM (SELECT common_name_chi as name, common_name_chi as display, common_name_eng as en, count(*)::int as count FROM filtered_data WHERE common_name_chi IS NOT NULL GROUP BY common_name_chi, common_name_eng ORDER BY count DESC) t),
        'iucn', (SELECT jsonb_agg(t) FROM (SELECT iucn as name, iucn as display, count(*)::int as count FROM filtered_data WHERE iucn IS NOT NULL GROUP BY iucn ORDER BY count DESC) t),
        'native_status', (SELECT jsonb_agg(t) FROM (SELECT native_status as name, native_status as display, count(*)::int as count FROM filtered_data WHERE native_status IS NOT NULL GROUP BY native_status ORDER BY count DESC) t)
    ) INTO result;

    RETURN result;
END;
$$;
