# `public.plant_species` 資料表欄位與用法說明

本文件說明 Supabase PostgreSQL 中 `public.plant_species` 資料表的完整欄位結構（含雙語形態特徵與生態習性欄位）、資料格式、約束條件，以及在前端（包含 `SpeciesFloatingPanel` 與資料庫搜尋頁）的基本用法。

---

## 1. 識別與系統欄位

| 欄位名稱 | 型別 | 格式／範例 | 說明與基本用法 |
| :--- | :--- | :--- | :--- |
| `id` | `integer` / `bigint` (PK) | `1024` | 內部主鍵，供後台更新、草稿審核 (`species_drafts`) 與系統內部關聯使用。 |
| `taxa_id` | `text` (Unique) | `flora_0001` | 全站統一物種識別碼，前綴固定為 `flora_`。用於網址參數 (`?species=flora_0001`)、浮動面板分頁 (`SpeciesFloatingPanel`)、留言與解剖圖關聯。 |
| `inat_id` | `integer` | `123456` | iNaturalist Taxon ID，用於自動抓取相簿照片、分布點地圖與觀測趨勢圖。 |
| `oid` | `integer` (Unique) | `4567` | 香港植物標本室（Hong Kong Herbarium）物種編號。當值為正整數時，`SpeciesContent` 會自動顯示「香港植物標本室」分頁並載入標本室資料。 |
| `created_at` | `timestamptz` | `2026-04-23T...Z` | 資料建立時間。 |
| `updated_at` | `timestamptz` | `2026-12-27T...Z` | 資料最後更新時間。 |

---

## 2. 分類學與名稱欄位

> [!NOTE]
> `category_chi`、`family_chi`、`genus_chi` 等分類中文名稱已改由前端 `TaxonomyContext` 透過英文分類名稱統一對照顯示，資料庫以 `*_eng` 為主。

| 欄位名稱 | 型別 | 格式／範例 | 說明與基本用法 |
| :--- | :--- | :--- | :--- |
| `category_eng` | `text` | `Angiosperms`、`Ferns` | 植物大類英文名稱，用於資料庫分類篩選與統計。 |
| `family_eng` | `text` | `Fagaceae` | 科名（英文／拉丁名），用於分類麵包屑、同科篩選與側邊欄統計。 |
| `genus_eng` | `text` | `Quercus` | 屬名，用於同屬物種探索 (`CongenericExplorer`) 與篩選。 |
| `scientific_name` | `text` | `Bauhinia blakeana` | 標準學名，供搜尋、GBIF 分布圖與前端斜體格式化 (`formatScientificName`) 使用。 |
| `author` | `text` | `Dunn` | 命名者，顯示於物種標題學名後方。 |
| `common_name_chi` | `text` | `洋紫荊` | 主要中文俗名。 |
| `common_name_eng` | `text` | `Hong Kong Orchid Tree` | 主要英文俗名。 |
| `alias_scientific_name` | `text` | 多個以逗號／分號分隔 | 異名／別名學名，納入全文搜尋比對。 |
| `alias_common_name_chi` | `text` | 多個以逗號／分號分隔 | 中文別名，納入搜尋比對並於 Tab Tooltip 顯示（`AKA: ...`）。 |
| `alias_common_name_eng` | `text` | 多個以逗號／分號分隔 | 英文別名，納入搜尋比對。 |

---

## 3. 原生狀態、保育與花果期篩選欄位

| 欄位名稱 | 型別 | 格式／範例 | 說明與基本用法 |
| :--- | :--- | :--- | :--- |
| `origin` | `text` | `Native`、`Exotic` | **香港原生／外來狀態**（系統篩選用）。請勿將中國植物志的長篇產地文字寫入此欄，產地文字請存於 `origin_area`。 |
| `is_cap96` | `text` / `boolean` | `'Y'` / `'N'` | 是否受香港法例第 96 章《林區及郊區條例》保護，用於保育篩選與狀態卡片。 |
| `is_cap586` | `text` / `boolean` | `'Y'` / `'N'` | 是否受香港法例第 586 章《保護瀕危動植物物種條例》保護。 |
| `hk_rare_precious_note` | `text` | `'No'` 或保護等級文字 | 香港稀有及珍貴植物註記（非 `'No'` 且非空即視為稀有）。 |
| `china_red_data_book_note` | `text` | `'沒有列入'` 或等級文字 | 中國植物紅皮書收錄註記。 |
| `flowering_period` | `text` | `3-5月` | 花期文字描述。 |
| `fruiting_period` | `text` | `7-10月` | 果期文字描述。 |
| `flowering_months` | `integer[]` | `{3,4,5}` | 花期月份陣列（`1`–`12`），供資料庫月份交集篩選 (`get_plant_stats`)。 |
| `fruiting_months` | `integer[]` | `{7,8,9,10}` | 果期月份陣列（`1`–`12`），供資料庫月份交集篩選。 |

---

## 4. 傳統雙語描述與分布欄位

這組欄位為早期通用雙語欄位，顯示於 `SpeciesContent` 的「詳細資料 → HKBC」分頁上方（無內容時自動隱藏）：

| 欄位名稱 | 型別 | 對應語言／用途 |
| :--- | :--- | :--- |
| `description_chi` / `description_eng` | `text` | 形態特徵描述（中／英，純文字支援 `\n` 換行） |
| `habitat_chi` / `habitat_eng` | `text` | 棲息地描述（中／英） |
| `local_distribution_chi` / `local_distribution_eng` | `text` | 香港本地分布（中／英；前端映射為 `hk_distribution_*`） |
| `global_distribution_chi` / `global_distribution_eng` | `text` | 全球分布（中／英） |
| `usage_chi` / `usage_eng` | `text` | 用途說明（中／英） |
| `remark_chi` / `remark_eng` | `text` | 備註（中／英；前端映射為 `remarks_*`） |

---

## 5. 形態特徵欄位（結構化、雙語）

顯示於 `SpeciesFloatingPanel`（透過 `PlantStructuredDetails`）的「**形態特徵**」區塊，依網站語系自動讀取 `*_chi` 或 `*_eng`。皆為 `text`（純文字，支援 `\n` 換行），空白或 `NULL` 時自動隱藏。

| 欄位名稱（中／英） | 型別 | 對應中文欄位 | 排版與說明 |
| :--- | :--- | :--- | :--- |
| `life_form_chi` / `life_form_eng` | `text` | 形態特徵\_生活型 | 喬木、灌木、藤本、草本等。 |
| `diagnostic_features_chi` / `diagnostic_features_eng` | `text` | 形態特徵\_識別要點 | 關鍵辨識特徵（前端跨兩欄寬版顯示）。 |
| `morphology_chi` / `morphology_eng` | `text` | 形態特徵\_形態特徵 | 綜合形態描述（前端跨兩欄寬版顯示）。 |
| `habit_chi` / `habit_eng` | `text` | 形態特徵\_株 | 植株整體高度、樹形等特徵。 |
| `root_chi` / `root_eng` | `text` | 形態特徵\_根 | 根部特徵。 |
| `stem_chi` / `stem_eng` | `text` | 形態特徵\_莖 | 莖部特徵。 |
| `branch_chi` / `branch_eng` | `text` | 形態特徵\_枝 | 枝條特徵。 |
| `leaf_chi` / `leaf_eng` | `text` | 形態特徵\_葉 | 葉片特徵。 |
| `flower_chi` / `flower_eng` | `text` | 形態特徵\_花 | 花朵、花序特徵。 |
| `fruit_chi` / `fruit_eng` | `text` | 形態特徵\_果 | 果實特徵。 |
| `seed_chi` / `seed_eng` | `text` | 形態特徵\_種子 | 種子特徵。 |
| `sporangium_chi` / `sporangium_eng` | `text` | 形態特徵\_孢子囊 | 蕨類／孢子植物孢子囊特徵。 |
| `microspore_chi` / `microspore_eng` | `text` | 形態特徵\_小孢子 | 小孢子特徵。 |
| `male_cone_chi` / `male_cone_eng` | `text` | 形態特徵\_雄球花 | 裸子植物雄球花特徵。 |
| `megaspore_chi` / `megaspore_eng` | `text` | 形態特徵\_大孢子 | 大孢子特徵。 |
| `female_cone_chi` / `female_cone_eng` | `text` | 形態特徵\_雌球花 | 裸子植物雌球花特徵。 |

---

## 6. 生態習性欄位（結構化、雙語）

顯示於 `SpeciesFloatingPanel` 的「**生態習性**」區塊，依網站語系自動讀取 `*_chi` 或 `*_eng`。皆為 `text`，空白或 `NULL` 時自動隱藏。

| 欄位名稱（中／英） | 型別 | 對應中文欄位 | 說明 |
| :--- | :--- | :--- | :--- |
| `origin_area_chi` / `origin_area_eng` | `text` | 生態習性\_產地 | 原產地／產地文字描述（前端跨兩欄顯示；獨立於篩選用的 `origin` 欄位）。 |
| `altitude_chi` / `altitude_eng` | `text` | 生態習性\_海拔 | 海拔分布文字或區間（例如 `100-800m`、`低海拔山谷`）。 |
| `phenology_chi` / `phenology_eng` | `text` | 生態習性\_物候 | 花期、果期等物候文字描述。 |
| `endemic_chi` / `endemic_eng` | `text` | 生態習性\_特有 | 是否為特有種之**文字描述**（例如 `中國特有`、`香港特有`）。 |
| `cultivation_chi` / `cultivation_eng` | `text` | 生態習性\_栽培 | 栽培資訊與園藝條件。 |

---

## 7. 植物志文獻欄位（支援 HTML 格式）

顯示於 `SpeciesFloatingPanel` 的「**植物志資料**」區塊；當同一物種有多本植物志有內容時，自動以分頁標籤切換顯示。

| 欄位名稱 | 型別 | 對應植物志 |
| :--- | :--- | :--- |
| `flora_hk` | `text` | 香港植物誌（Flora of Hong Kong） |
| `flora_frps` | `text` | 中國植物志（FRPS） |
| `flora_foc_zh` | `text` | Flora of China 中文版（FOCN） |
| `flora_foc_en` | `text` | Flora of China 英文版（FOC） |
| `flora_hpc` | `text` | 中國高等植物（HPC） |
| `flora_isc` | `text` | 中國高等植物圖鑑（ISC） |

### HTML 格式與安全規範

- **支援純文字與 HTML**：
  - 若內容不含 HTML 標籤，會保留 `\n` 自動換行顯示。
  - 若內容含 HTML 標籤，前端會先以白名單淨化再渲染。
- **允許的 HTML 標籤**：`p`, `br`, `div`, `span`, `b`, `strong`, `i`, `em`, `u`, `sub`, `sup`, `ul`, `ol`, `li`, `h1`–`h6`, `blockquote`, `hr`, `table`, `thead`, `tbody`, `tr`, `th`, `td`, `a`, `small`。
- **安全過濾**：會自動移除 `<script>`, `<style>`, `<iframe>`, `<svg>` 等危險標籤，以及 `on*` 事件屬性與含 `javascript:` / `url(` 的樣式；`<a>` 連結僅允許 `http://`、`https://`、`/` 或 `#` 開頭，並自動加上 `target="_blank" rel="noopener noreferrer"`。
- **範例**：
  ```html
  <p>常綠喬木，高可達 15 米。<br>樹皮灰褐色，平滑。</p>
  <p><strong>花期：</strong>4–6 月；<strong>果期：</strong>9–11 月。</p>
  ```

---

## 8. 圖片、媒體與參考文獻欄位

| 欄位名稱 | 型別 | 預設值／約束 | 說明與基本用法 |
| :--- | :--- | :--- | :--- |
| `profile_picture` | `text` | `NULL` | 舊版單一代表圖 URL，作為相簿圖片的備用來源。 |
| `gallery_images` | `jsonb` | `'[]'::jsonb`；需符合 `is_valid_species_gallery_images`（最多 10 張非空字串 URL 陣列） | 優先顯示的精選相簿圖片 URL 陣列，例如 `["https://.../1.webp"]`。 |
| `gallery_image_credits` | `jsonb` | `'{}'::jsonb` | 對應每張圖片 URL 的攝影師／來源署名 Map，例如 `{"https://.../1.webp": "Photographer Name"}`。 |
| `gallery_image_metadata` | `jsonb` | `'{}'::jsonb` | 對應每張圖片 URL 的額外中繼資料（如拍攝部位、註解等）。 |
| `reference_codes` | `text` | `NULL` | 逗號分隔的參考文獻代碼（例如 `ref_1, ref_3`），對應 `public.references.code`，顯示於頁面底部參考文獻區。 |

---

## 9. 常用 SQL 範例

### 查詢單一植物完整資料
```sql
SELECT *
FROM public.plant_species
WHERE taxa_id = 'flora_0001';
```

### 更新形態特徵與 HTML 植物志
```sql
UPDATE public.plant_species
SET
  life_form_chi = '常綠喬木',
  life_form_eng = 'Evergreen tree',
  leaf_chi = '葉革質，卵狀披針形，長 6–12 厘米。',
  origin_area_chi = '廣東、廣西、福建及香港。',
  endemic_chi = '華南常見種',
  flora_hk = '<p>常綠喬木，高達 12 米。</p><p>花期 5–6 月；果期 10–11 月。</p>'
WHERE scientific_name = 'Machilus chekiangensis';
```

### 檢查尚缺植物志資料的物種數量
```sql
SELECT
  count(*) AS total,
  count(flora_hk) AS has_flora_hk,
  count(flora_frps) AS has_flora_frps,
  count(flora_foc_zh) AS has_flora_foc_zh
FROM public.plant_species;
```

---

## 10. 相關程式與 Migration 位置

- TypeScript 型別定義：`src/types/plants.ts`
- 物種浮動面板資料載入：`src/components/species/SpeciesFloatingPanel.tsx`
- 物種內容頁整合：`src/components/species/SpeciesContent.tsx`
- 植物形態／生態／植物志渲染元件：`src/components/species/PlantStructuredDetails.tsx`
- 近期結構化欄位 Migration：
  - `supabase/migrations/202612270001_add_morphology_ecology_flora_columns_to_plant_species.sql`
  - `supabase/migrations/202612270002_add_flora_hk_to_plant_species.sql`
  - `supabase/migrations/202612280001_bilingual_plant_morphology_and_ecology_columns.sql`
