-- ============================================================
-- Migration: 202701020005_backfill_cf_sp_spp_taxonomy.sql
-- Description: 以 SQL 同屬匹配補齊 species（44 筆）與 algae_species（12 筆）中
--              因 cf. / sp. / spp. 等未定種導致缺漏的 phylum/class/order/family/genus 欄位
-- ============================================================

-- 1. species：先以同表內已有完整分類的同屬物種自動匹配補齊（39 筆）
WITH ref_genus AS (
  SELECT DISTINCT ON (LOWER(TRIM(genus_eng)))
    TRIM(genus_eng) AS genus_eng,
    phylum_eng,
    class_eng,
    order_eng,
    family_eng
  FROM public.species
  WHERE NULLIF(TRIM(genus_eng), '') IS NOT NULL
    AND NULLIF(TRIM(family_eng), '') IS NOT NULL
    AND NULLIF(TRIM(order_eng), '') IS NOT NULL
    AND NULLIF(TRIM(class_eng), '') IS NOT NULL
    AND NULLIF(TRIM(phylum_eng), '') IS NOT NULL
  ORDER BY LOWER(TRIM(genus_eng)), id
)
UPDATE public.species s
SET
  phylum_eng = COALESCE(NULLIF(TRIM(s.phylum_eng), ''), r.phylum_eng),
  class_eng  = COALESCE(NULLIF(TRIM(s.class_eng), ''),  r.class_eng),
  order_eng  = COALESCE(NULLIF(TRIM(s.order_eng), ''),  r.order_eng),
  family_eng = COALESCE(NULLIF(TRIM(s.family_eng), ''), r.family_eng),
  genus_eng  = COALESCE(NULLIF(TRIM(s.genus_eng), ''),  r.genus_eng)
FROM ref_genus r
WHERE LOWER(COALESCE(NULLIF(TRIM(s.genus_eng), ''), split_part(TRIM(s.scientific_name), ' ', 1))) = LOWER(r.genus_eng)
  AND (
    NULLIF(TRIM(s.genus_eng), '') IS NULL
    OR NULLIF(TRIM(s.family_eng), '') IS NULL
    OR NULLIF(TRIM(s.order_eng), '') IS NULL
    OR NULLIF(TRIM(s.class_eng), '') IS NULL
    OR NULLIF(TRIM(s.phylum_eng), '') IS NULL
  );

-- 2. species：補齊同表無同屬物種的 5 筆 Reef Fish（含 1 筆科級未定種 Hemiramphidae spp.）
UPDATE public.species s
SET
  phylum_eng = COALESCE(NULLIF(TRIM(s.phylum_eng), ''), v.phylum_eng),
  class_eng  = COALESCE(NULLIF(TRIM(s.class_eng), ''),  v.class_eng),
  order_eng  = COALESCE(NULLIF(TRIM(s.order_eng), ''),  v.order_eng),
  family_eng = COALESCE(NULLIF(TRIM(s.family_eng), ''), v.family_eng),
  genus_eng  = COALESCE(NULLIF(TRIM(s.genus_eng), ''),  v.genus_eng)
FROM (
  VALUES
    ('fauna_3388', 'Chordata', 'Teleostei', 'Gobiiformes',      'Gobiidae',      'Bryaninops'),
    ('fauna_3397', 'Chordata', 'Teleostei', 'Gobiiformes',      'Oxudercidae',   'Gnatholepis'),
    ('fauna_3411', 'Chordata', 'Teleostei', 'Beloniformes',     'Hemiramphidae', NULL),
    ('fauna_3374', 'Chordata', 'Teleostei', 'Blenniiformes',    'Chaenopsidae',  'Neoclinus'),
    ('fauna_3447', 'Chordata', 'Teleostei', 'Acropomatiformes', 'Pempheridae',   'Parapriacanthus')
) AS v(taxa_id, phylum_eng, class_eng, order_eng, family_eng, genus_eng)
WHERE s.taxa_id = v.taxa_id;

-- 3. algae_species：以同表內已有完整分類的同屬物種自動匹配補齊（7 筆）
WITH ref_genus AS (
  SELECT DISTINCT ON (LOWER(TRIM(genus_eng)))
    TRIM(genus_eng) AS genus_eng,
    phylum_eng,
    class_eng,
    order_eng,
    family_eng
  FROM public.algae_species
  WHERE NULLIF(TRIM(genus_eng), '') IS NOT NULL
    AND NULLIF(TRIM(family_eng), '') IS NOT NULL
    AND NULLIF(TRIM(order_eng), '') IS NOT NULL
    AND NULLIF(TRIM(class_eng), '') IS NOT NULL
    AND NULLIF(TRIM(phylum_eng), '') IS NOT NULL
  ORDER BY LOWER(TRIM(genus_eng)), id
)
UPDATE public.algae_species a
SET
  phylum_eng = COALESCE(NULLIF(TRIM(a.phylum_eng), ''), r.phylum_eng),
  class_eng  = COALESCE(NULLIF(TRIM(a.class_eng), ''),  r.class_eng),
  order_eng  = COALESCE(NULLIF(TRIM(a.order_eng), ''),  r.order_eng),
  family_eng = COALESCE(NULLIF(TRIM(a.family_eng), ''), r.family_eng),
  genus_eng  = COALESCE(NULLIF(TRIM(a.genus_eng), ''),  r.genus_eng)
FROM ref_genus r
WHERE LOWER(COALESCE(NULLIF(TRIM(a.genus_eng), ''), split_part(TRIM(a.scientific_name), ' ', 1))) = LOWER(r.genus_eng)
  AND (
    NULLIF(TRIM(a.genus_eng), '') IS NULL
    OR NULLIF(TRIM(a.family_eng), '') IS NULL
    OR NULLIF(TRIM(a.order_eng), '') IS NULL
    OR NULLIF(TRIM(a.class_eng), '') IS NULL
    OR NULLIF(TRIM(a.phylum_eng), '') IS NULL
  );

-- 4. algae_species：補齊同表無同屬物種的 5 筆海藻
UPDATE public.algae_species a
SET
  phylum_eng = COALESCE(NULLIF(TRIM(a.phylum_eng), ''), v.phylum_eng),
  class_eng  = COALESCE(NULLIF(TRIM(a.class_eng), ''),  v.class_eng),
  order_eng  = COALESCE(NULLIF(TRIM(a.order_eng), ''),  v.order_eng),
  family_eng = COALESCE(NULLIF(TRIM(a.family_eng), ''), v.family_eng),
  genus_eng  = COALESCE(NULLIF(TRIM(a.genus_eng), ''),  v.genus_eng)
FROM (
  VALUES
    ('algae_135', 'Rhodophyta', 'Compsopogonophyceae', 'Erythropeltales', 'Erythrotrichiaceae', 'Erythrotrichia'),
    ('algae_183', 'Rhodophyta', 'Florideophyceae',     'Hapalidiales',    'Hapalidiaceae',      'Lithothamnion'),
    ('algae_196', 'Rhodophyta', 'Florideophyceae',     'Gigartinales',    'Phyllophoraceae',    'Petrocelis'),
    ('algae_213', 'Rhodophyta', 'Florideophyceae',     'Nemaliales',      'Scinaiaceae',        'Scinaia'),
    ('algae_73',  'Ochrophyta', 'Phaeophyceae',        'Dictyotales',     'Dictyotaceae',       'Spatoglossum')
) AS v(taxa_id, phylum_eng, class_eng, order_eng, family_eng, genus_eng)
WHERE a.taxa_id = v.taxa_id;
