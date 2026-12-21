# 香港天文台公開 API 與 GIS 地圖視覺化指南

> 用途：交給 AI agent / 開發者寫程式前閱讀。  
> 查核日期：2026-12-12（Asia/Hong_Kong）  
> 官方 API 文件版本：香港天文台《開放數據應用程式介面說明書》v1.13，2025 年 9 月  
> 語言：繁體中文；endpoint、欄位名保留英文原文。

---

## 0. 給 AI Agent 的結論先行（TL;DR）

1. **不要把所有天文台資料都當成「有座標的 API」。** 官方 Open Data API 大部分只回傳站名、地區名或全港文字，**沒有 lat/lon**。要上 GIS 地圖，必須另外做一層「站點主檔（station master）」把站名／站碼 join 到座標。
2. **真正原生適合 GIS 的來源只有幾類：**
   - CSDI 空間數據服務：OGC WFS / WMS、ArcGIS REST，可直接出 GeoJSON / 地圖影像，是最正規的 GIS 路徑。
   - 香港網格點降雨臨近預報：官方 CSV 網格數據；ARWF 網站另有公開 GeoJSON（`ncrf.geojson`），可直接做 polygon 圖層，但屬網站產品，穩定性低於正式文件 API。
   - 熱帶氣旋路徑 XML、最佳路徑 CSV：有經緯度，可做 point + line。
   - 地震 API：有 `lat` / `lon`，可直接做 point。
   - 智慧燈柱 API：位置檔有 WGS84 經緯度及 HK1980 格網座標，可直接做 point，但要逐支燈柱查詢。
   - 分區天氣 CSV / 即時讀數：站點型資料，join 座標後做 point / label / heatmap / IDW 插值。
   - 雷達圖 JPG / KML：可做影像疊加（image overlay），但不是數值型 raster API；不要嘗試從 JPG 反推精確雨量作分析。
3. **建議架構：後端 proxy + 快取 + 正規化，不要讓前端直接打所有上游。** 原因：CSV 欄位隨語言變、空值表示法不一致、部分 endpoint 無 CORS 保證、網站產品 URL 可能改、需要控制 polling 頻率。
4. **座標系統：** Web 地圖用 EPSG:4326（WGS84 經緯度）儲存、EPSG:3857 顯示；香港本地 GIS / CSDI 亦支援 EPSG:2326（HK1980 Grid）。入庫時保留原始 CRS，輸出 GeoJSON 一律 EPSG:4326，座標次序 `[lon, lat]`。
5. **時間一律以香港時間理解，入庫轉 UTC ISO 8601，同時保留原始時間字串。** 天文台 JSON 多為 `YYYY-MM-DDTHH:mm:ss+08:00`；CSV 有時只有日期或 `HHMM`，必須結合資料集定義補齊。
6. **「所有公開 API」要分三層理解，穩定性不同（見 §1）。** 寫 production 程式時優先 A 層，其次 B 層，C 層必須加 fallback 與監控。

---

## 1. 範圍定義：什麼叫「所有公開 API」

本文件涵蓋以下三層。查核時天文台開放數據頁列出 **57 個數據集**；但「數據集」不等於「API endpoint」：同一個 endpoint 可用 `dataType` 切換多個數據集，同一數據集亦可能同時有 JSON、CSV、RSS、CSDI 空間服務等多種資源。

| 層級 | 來源 | 穩定性 | 說明 |
|---|---|---|---|
| A. 正式文件 API | `data.weather.gov.hk/weatherAPI/opendata/*.php`、智慧燈柱 API | 高 | 有官方說明書／data dictionary，無需 API key，GET 回 JSON 或 CSV |
| B. 官方開放數據集 | DATA.GOV.HK 資源檔（CSV/JSON/RSS/XML）+ CSDI 空間服務（WFS/WMS/ArcGIS REST） | 高至中 | 數據集正式公開；個別資源 URL 要由目錄探索，不要憑空猜測 |
| C. 公開網站產品 | ARWF GeoJSON、雷達 JPG/KML、衛星圖、閃電位置圖、地球天氣等 | 中至低 | 公眾可存取、適合視覺化，但未必有 API 合約；URL、欄位、更新節奏可隨網站改版而變 |

**不在本文件範圍：** 需申請／收費的氣候資料服務、航空氣象專用產品、MyObservatory app 私有介面（未公開文件者）、第三方轉載 API。不要逆向 app 私有 endpoint 作 production 依賴。

### 1.1 共通規則（A 層）

- 認證：無需 API key / 註冊（智慧燈柱文件亦明示 no authentication）。
- 方法：全部 HTTP GET。
- 語言：`lang=en|tc|sc`，預設 `en`。**GIS join 建議用 `en` 或站碼做 key，不要用中文站名做主鍵**；顯示層再對照繁體中文名。
- 格式：`weather.php`、`earthquake.php`、`hourlyRainfall.php`、`lunardate.php`、`hsww.php` 回 JSON；`opendata.php` 預設 CSV，加 `rformat=json` 回 JSON。
- 空值陷阱（必須處理）：
  - 欄位可能**直接缺失**（null / 不適用時不回傳）。
  - `rhrread.warningMessage` 無警告時是空字串 `""`，有警告時是 array。
  - `rhrread.uvindex` 無數據時是空字串 `""`，有數據時是 object。
  - `hourlyRainfall` 維護／無數據時 `value="M"`；數值本身是**字串**，要自行轉 number。
  - CSV 可能有 UTF-8 BOM、標題行多於一行、尾部空白行與說明行（氣候 CSV 尤其明顯）。
- 錯誤處理：不要只看 HTTP status。參數錯誤時可能仍回 200 加純文字錯誤訊息；必須驗證 content-type 與 JSON schema，失敗時保留上一份成功快取並標示 stale。
- Polling：官方文件未公布 rate limit。按數據集更新頻率 polling 即可（見各表），加 jitter、ETag/Last-Modified（如有）、指數退避；不要每秒打。
- 授權與標示：DATA.GOV.HK 條款容許商用與非商用重用，但須標示來源為香港特別行政區政府／香港天文台／DATA.GOV.HK。地圖 attribution 至少寫：`資料來源：香港天文台`，並保留數據時間。
- CORS：不要假設所有 endpoint 都容許瀏覽器直連。Production 一律經自己後端 proxy；前端只打自己的 `/api/...`。

---

## 2. GIS 適用性總排名

評級：★★★★★ 原生空間數據，可直接入 GIS；★★★★ join 座標後很好用；★★★ 可做全港圖層／標籤／側欄；★★ 主要文字資訊；★ 非空間。

| 優先 | 資料 | 原生幾何 | GIS 圖層 | 需要的加工 | 評級 |
|---|---|---|---|---|---|
| 1 | CSDI 空間服務（各天文台數據集的 Spatial Data Format） | Point 等（視數據集） | WFS→GeoJSON vector；WMS→影像；ArcGIS Feature Layer | 由 CSDI 目錄取 service URL；處理分頁 `count/startIndex` | ★★★★★ |
| 2 | 香港網格點降雨臨近預報 CSV | 網格點 | Point grid / raster / polygon（格網面） | 解析網格座標與時間步；轉 raster 或格網 polygon | ★★★★★ |
| 3 | ARWF 降雨臨近預報 GeoJSON（C 層） | Polygon | 時間動畫 polygon | 按時間步過濾；注意 level 不是 mm | ★★★★★（穩定性扣分） |
| 4 | 熱帶氣旋路徑資訊 XML | Point（經緯度） | Point + LineString + 預報路徑 | XML→GeoJSON；分過去／預測 | ★★★★★ |
| 5 | 熱帶氣旋最佳路徑 CSV | Point | 歷史 point/line | 按風暴 ID 分組連線 | ★★★★★ |
| 6 | 地震速報 / 本地有感地震 | Point（lat/lon） | Point，大小按震級 | 直接轉 GeoJSON | ★★★★★ |
| 7 | 智慧燈柱氣象數據 | Point（位置檔） | Point | 先載入位置檔，再逐支查詢／快取 | ★★★★☆ |
| 8 | 分區天氣即時 CSV（溫、濕、風、壓、能見度、太陽輻射、草溫等） | 無（站名） | Point label / 符號 / 插值面 | Join 站點主檔 | ★★★★☆ |
| 9 | 自動氣象站過去一小時雨量 | 無（站名+ID） | Point，圓大小／顏色按 mm | Join 雨量站座標；`M`→null | ★★★★☆ |
| 10 | 本港地區天氣報告 `rhrread` | 無（地區／站名） | Point 或 18 區 choropleth（雨量） | 溫度 join 站點；雨量 join 區界 | ★★★★ |
| 11 | 最新潮汐資料 CSV / 潮汐預報 HHOT·HLT | 無（潮汐站碼） | 沿岸 point + 時間序列圖 | Join 潮汐站座標 | ★★★★ |
| 12 | 雷達圖 JPG / KML | 影像（有地理參照的 KML 版本） | Image overlay / 動畫 | 校準四角座標；不要作定量分析 | ★★★★（視覺） |
| 13 | 閃電次數 LHL / 閃電位置圖 | 區域統計／影像 | 區域 choropleth 或影像疊加 | LHL 只有分區次數，無逐次落點 API | ★★★ |
| 14 | 天氣警告 warnsum / warningInfo / swt / hsww | 無（全港） | 全港 polygon 填色／橫幅／圖示 | 警告→顏色與圖示映射 | ★★★ |
| 15 | 九天預報 fnd / 本地預報 flw / 華南海域報告 | 無 | 地圖側欄、時間軸 | 文字正規化 | ★★ |
| 16 | 氣候日值 CSV（每月更新） | 無（站碼） | 歷史 point 時間序列、氣候地圖 | Join 站點；處理完整性旗標 | ★★★（歷史分析） |
| 17 | 日出日落 SRS / 月出月落 MRS / 農曆 | 無 | 地圖資訊欄、日照圖層（自行計算） | 非空間，僅輔助 | ★ |
| 18 | 天氣及輻射 RYES / 伽馬輻射 | 無（站名） | Point | Join 站點 | ★★★ |

### 2.1 推薦的最小可用 GIS 產品（MVP）

若目標是「一張會動的香港天氣地圖」，建議只做這五層，其餘後加：

1. **底圖**：OSM / CSDI 底圖（注意各自授權與 attribution）。
2. **降雨臨近預報 polygon**：ARWF `ncrf.geojson`（C 層）或官方網格 CSV 轉格網面（B 層，較正規）。
3. **站點即時讀數 point**：分區天氣 CSV（溫度／風）+ 過去一小時雨量，join 站點主檔。
4. **警告橫幅 + 全港狀態色**：`warnsum` + `hsww`。
5. **熱帶氣旋路徑 point/line**（有風暴時）+ **地震 point**。

雷達影像疊加可作第六層，但要先解決地理配準（見 §7.2）。

---

## 3. A 層：正式文件 API 完整清單

Base：`https://data.weather.gov.hk/weatherAPI/opendata/`

### 3.1 天氣資訊 `weather.php`

`GET https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType={type}&lang={en|tc|sc}`

| dataType | 數據集 | 更新（約） | 主要欄位 | GIS 用法 |
|---|---|---|---|---|
| `flw` | 本港地區天氣預報 | 每小時及有更新時 | `generalSituation`, `tcInfo`, `fireDangerWarning`, `forecastPeriod`, `forecastDesc`, `outlook`, `updateTime` | 側欄文字；無幾何 |
| `fnd` | 九天天氣預報 | 每日兩次及有更新時 | `weatherForecast[]`：`forecastDate`, `week`, `forecastWind`, `forecastWeather`, `forecastMaxtemp/Mintemp`, `forecastMaxrh/Minrh`, `ForecastIcon`, `PSR`；另 `soilTemp`, `seaTemp`, `generalSituation`, `updateTime` | 時間軸／側欄；`PSR` 是顯著降雨概率分級（高／中高／中／中低／低），不是百分比數值 |
| `rhrread` | 本港地區天氣報告 | 每小時及有更新時（站點讀數本身更頻密） | `temperature.data[] {place,value,unit}`, `humidity.data[]`, `rainfall.data[] {place,max,min,main}` + `startTime/endTime`, `uvindex`, `icon[]`, `warningMessage`, `specialWxTips`, `tcmessage`, `lightning`, `updateTime` | 溫度／濕度 join 站點 point；雨量是**分區**最高／最低，可 join 18 區界做 choropleth，但注意不是站點值 |
| `warnsum` | 天氣警告一覽 | 有更新時 | 以警告代號為 key 的 object：`name`, `code`, `type?`, `actionCode`, `issueTime`, `expireTime?`, `updateTime` | 全港狀態層；`actionCode=CANCEL` 不可當生效 |
| `warningInfo` | 詳細天氣警告資訊 | 有更新時 | `details[] {contents[], warningStatementCode, subtype?, updateTime}` | 點擊警告後顯示全文 |
| `swt` | 特別天氣提示 | 有更新時 | `swt[] {desc, updateTime}` | 橫幅／提示列表 |

警告代號（`warnsum` key / `warningStatementCode`）：

`WFIRE` 火災危險（`WFIREY` 黃／`WFIRER` 紅）、`WFROST` 霜凍、`WHOT` 酷熱、`WCOLD` 寒冷、`WMSGNL` 強烈季候風、`WRAIN` 暴雨（`WRAINA` 黃／`WRAINR` 紅／`WRAINB` 黑）、`WFNTSA` 新界北部水浸特別報告、`WL` 山泥傾瀉、`WTCSGNL` 熱帶氣旋（`TC1/TC3/TC8NE/TC8SE/TC8SW/TC8NW/TC9/TC10/CANCEL`）、`WTMW` 海嘯、`WTS` 雷暴；`warningInfo` 另有 `WTCPRE8` 預警八號風球特別報告。

`actionCode`：`ISSUE`、`REISSUE`（WCOLD/WHOT/WFNTSA）、`CANCEL`、`EXTEND`（WTS）、`UPDATE`（WTS）。

GIS 注意：

- 警告本身**沒有影響範圍 polygon**。不要自行把「新界北部」等文字範圍畫成精確邊界；最多用全港填色或預先定義的粗略區域並標明示意。
- `rhrread.rainfall.data[].main` 是字串 `"TRUE"/"FALSE"`，表示分區站是否維修中，不是數值。
- 天氣圖示 `icon` / `ForecastIcon` 只是代號，映射表在天文台圖示說明頁；不要用數值大小推斷晴雨。

### 3.2 地震 `earthquake.php`

`GET https://data.weather.gov.hk/weatherAPI/opendata/earthquake.php?dataType={qem|feltearthquake}&lang={en|tc|sc}`

| dataType | 數據集 | 欄位 | GIS 用法 |
|---|---|---|---|
| `qem` | 地震速報（全球 ≥6.0 級） | `lat`, `lon`, `mag`, `region`, `ptime`, `updateTime` | 直接 point；注意只回最新一宗，不是歷史列表 |
| `feltearthquake` | 本地有感地震報告 | `lat`, `lon`, `mag`, `region`, `intensity`, `details`, `ptime`, `updateTime` | 直接 point；同樣是最新一宗 |

要做歷史地震圖層，必須自己定時 polling 並存檔去重（以 `ptime+lat+lon+mag` 為鍵），官方 API 不提供歷史查詢。

### 3.3 氣象及天氣資訊 `opendata.php`

`GET https://data.weather.gov.hk/weatherAPI/opendata/opendata.php?dataType={type}&...&rformat={csv|json}`

預設 CSV；`rformat=json` 時多數回 `{fields:[...], data:[[...],...]}`，氣候溫度另有 `type` 與 `legend`。**所有值在 JSON 亦可能是字串**，要按欄位轉型。

| dataType | 數據集 | 參數 | GIS 用法 |
|---|---|---|---|
| `HHOT` | 每小時天文潮汐高度（預測） | `station`（潮汐站碼）, `year`, `month?`, `day?`, `hour?`（逐層相依） | 沿岸 point + 潮汐曲線 |
| `HLT` | 天文漲潮／退潮時間和高度（預測） | 同上 | 同上；標示高／低潮事件 |
| `SRS` | 日出、日中天、日落時間 | `year`, `month?`, `day?` | 資訊欄；如要日照陰影須自行用太陽位置算法 |
| `MRS` | 月出、月中天、月落時間 | `year`, `month?`, `day?` | 資訊欄 |
| `LHL` | 最近一小時雲對地及雲間閃電次數 | `lang` | 分區統計，可 join 區域界；**不是逐次閃電落點** |
| `LTMV` | 最新十分鐘平均能見度 | `lang` | 能見度站 point join |
| `CLMTEMP` | 日平均氣溫（氣候） | `station`, `year?`, `month?` | 歷史站點時間序列 |
| `CLMMAXT` | 日最高氣溫（氣候） | 同上 | 同上 |
| `CLMMINT` | 日最低氣溫（氣候） | 同上 | 同上 |
| `RYES` | 天氣及輻射水平資料（昨日） | `date=YYYYMMDD`, `lang`, `station?` | 站點 point；資料於翌日 01:30 HKT 後提供 |

年份範圍警告：說明書 v1.13 內潮汐／日月表寫的年份範圍（例如 2022–2024、2018–2024）明顯滯後於文件版本，**不要硬編碼上限**；實作時以當年請求實測為準，失敗時向用戶顯示「該年份未提供」，不要靜默改用其他年份。氣候溫度每站起始年份不同（HKO 自 1884 年，不含 1940–1946），不傳 `year` 預設回所有年份，檔案可很大，必須分年抓取。

潮汐站碼：`CCH` 長洲、`CLK` 赤鱲角、`CMW` 芝麻灣、`KCT` 葵涌、`KLW` 高流灣、`LOP` 樂安排、`MWC` 馬灣、`QUB` 鰂魚涌、`SPW` 石壁、`TAO` 大澳、`TBT` 尖鼻咀、`TMW` 大廟灣、`TPK` 大埔滘、`WAG` 橫瀾島。

氣候溫度站碼（節錄，完整以說明書為準）：`CCH` 長洲、`CWB` 清水灣、`HKA` 香港國際機場、`HKO` 香港天文台、`HKP` 香港公園、`HKS` 黃竹坑、`HPV` 跑馬地、`JKB` 將軍澳、`KLT` 九龍城、`KP` 京士柏、`KSC` 滘西洲、`KTG` 觀塘、`LFS` 流浮山、`NGP` 昂坪、`PEN` 坪洲、`PLC` 大美督、`SE1` 啟德跑道公園、`SEK` 石崗、`SHA` 沙田、`SKG` 西貢、`SKW` 筲箕灣、`SSH` 上水、`SSP` 深水埗、`STY` 赤柱、`TC` 大老山、`TKL` 打鼓嶺、`TMS` 大帽山、`TPO` 大埔、`TU1` 屯門兒童及青少年院、`TW` 荃灣城門谷、`TWN` 荃灣、`TY1` 新青衣站、`TYW` 北潭涌、`VP1` 山頂、`WGL` 橫瀾島、`WLP` 濕地公園、`WTS` 黃大仙、`YCT` 大埔元洲仔公園、`YLP` 元朗公園。

注意：同一站碼在不同數據集可能代表不同站網（例如 `WTS` 在氣候溫度是黃大仙，在警告代號是雷暴警告，毫不相干）。站點主檔主鍵必須是 `(dataset_family, station_code)`，不能只用站碼。

### 3.4 農曆 `lunardate.php`

`GET https://data.weather.gov.hk/weatherAPI/opendata/lunardate.php?date=YYYY-MM-DD`

回 `{LunarYear, LunarDate}`。日期範圍約 2023-01-01 至（本年+2）-12-31。非空間，僅日曆輔助。

### 3.5 自動氣象站過去一小時雨量 `hourlyRainfall.php`

`GET https://data.weather.gov.hk/weatherAPI/opendata/hourlyRainfall.php?lang={en|tc|sc}`

回 `{obsTime, hourlyRainfall:[{automaticWeatherStation, automaticWeatherStationID, value, unit}]}`，每 15 分鐘更新。`value` 是整數 mm 的**字串**，`"M"` 表示維護／暫無數據。

GIS 注意：

- 這是雨量站網（ID 如 `RF001`… 及部分 `N12/K02/H17` 等），與 `rhrread` 分區雨量、氣候雨量是**不同來源**，官方明示不可混為官方紀錄；圖例要標「臨時數據」。
- 站名 join 座標時用 `automaticWeatherStationID` 做鍵，站名只作顯示。

### 3.6 工作暑熱警告 `hsww.php`（獨立 data dictionary）

`GET https://data.weather.gov.hk/weatherAPI/opendata/hsww.php?lang={en|tc|sc}`

生效中或取消後 60 分鐘內回 `{hsww:{desc, warningLevel: AMBER|RED|BLACK, actionCode: ISSUE|CANCEL, effectiveTime, issueTime}}`（鍵名以 data dictionary 為準，實作時容錯讀取）；其餘時間回空 object `{}`。GIS 用法：全港狀態色／橫幅，與 `warnsum` 分開處理，不要假設它會出現在 `warnsum` 內。

### 3.7 華南海域天氣報告（獨立 data dictionary）

數據集經 DATA.GOV.HK 發布，JSON 內容包括 `updateTime`, `warnings`, `generalSituation`, `tcInfo`, `weatherForecast.data[]`（`locationName`, 風、 海況、天氣描述）、`weatherReport.data[]`（含能見度）等，每日 7 次及有更新時。GIS 用法：華南沿岸地點 point（需自行建地點座標表）或側欄；地點名不是站碼，join 前要正規化。

### 3.8 智慧燈柱實時試驗性氣象數據

靜態檔（先載入，再查詢）：

- 位置：`https://www.hko.gov.hk/common/hko_data/smart-lamppost/files/smart_lamppost_met_device_location.json`
- 裝置類型：`https://www.hko.gov.hk/common/hko_data/smart-lamppost/files/smart_lamppost_met_device_type.json`
- 數據元素：`https://www.hko.gov.hk/common/hko_data/smart-lamppost/files/smart_lamppost_met_device_element.json`

查詢：`GET https://data.weather.gov.hk/weatherAPI/smart-lamppost/smartlamppost.php?pi={lamppost_id}&di={device_id}`

- 內容：氣溫、相對濕度、十分鐘平均風向／風速，10 分鐘間隔，經品質檢查的試驗性數據。
- 位置檔欄位含 `LP_NUM`, `LP_LATITUDE`, `LP_LONGITUDE`（WGS84）、`LP_NORTH`, `LP_EAST`（HK1980 格網）等，是少數原生帶座標的官方來源。
- 限制：**逐支燈柱逐個裝置查詢**，無「一次取全部」endpoint。地圖上若要顯示全部，後端必須排程批次抓取 + 快取 + 限流，不要在用戶開地圖時即時 fan-out 幾百個請求。
- 注意 URL 路徑寫法：data dictionary 內位置檔路徑有 `smartlamppost` 與 `smart-lamppost` 兩種寫法出現；以 DATA.GOV.HK 資源頁的實際 URL 為準，程式要容許改路徑（目錄探索，不要硬編碼單一寫法後就假設永遠有效）。

---

## 4. B 層：官方開放數據集全表（57 個）與 GIS 分類

來源：天文台「開放數據集」頁（查核日列出 57 項）。每項在 DATA.GOV.HK 有數據集頁，資源可能是 CSV / JSON / RSS / XML，許多同時有 CSDI「空間數據格式」資源（見 §5）。**資源 URL 不要猜**：由數據集頁或目錄 API 探索（見 §6）。

GIS 分類代碼：`PT` 站點 point（join 座標）、`GRID` 網格／格網面、`LINE` 路徑線、`AREA` 區域填色、`IMG` 影像、`TXT` 文字側欄、`TS` 時間序列（可掛在 point 上）、`—` 非空間。

### 4.1 即時／近即時（分鐘級）— 地圖主圖層候選

| 數據集 | 更新 | GIS | 備註 |
|---|---|---|---|
| 香港暑熱指數 | 每 10 分鐘 | PT/TS | 最近十組十分鐘平均；臨時數據 |
| 濕球黑球溫度（WBGT） | 每 10 分鐘 | PT/TS | 最近十組六十分鐘平均；臨時數據 |
| 自動氣象站過去一小時雨量 | 每 15 分鐘 | PT | 見 §3.5 |
| 香港網格點降雨臨近預報 | 每 12 分鐘 | GRID | 未來兩小時、每半小時網格；見 §7.1 |
| 香港分區天氣–過去 24 小時氣溫差別 | 每 10 分鐘 | PT | 臨時數據 |
| 香港分區天氣–最新十分鐘平均能見度 | 每 10 分鐘 | PT | 亦可經 `LTMV` 取得 |
| 香港分區天氣–午夜至現時最高／最低氣溫 | 每 10 分鐘 | PT | 一分鐘平均氣溫為基礎 |
| 香港分區天氣–最新一分鐘平均氣溫 | 每 10 分鐘 | PT | CSV 檔名例：`latest_1min_temperature[_uc\|_sc].csv`（以資源頁為準） |
| 香港分區天氣–最新一分鐘平均相對濕度 | 每 10 分鐘 | PT | 同上模式 |
| 香港分區天氣–最新十分鐘平均風向、風速、最高陣風 | 每 10 分鐘 | PT | 風向是文字方位／度數視資源定義；做風羽／箭頭前先確認編碼 |
| 香港分區天氣–最新一分鐘平均海平面氣壓 | 每 10 分鐘 | PT | 可做等壓線插值，但站點疏，僅示意 |
| 香港分區天氣–最新一分鐘太陽總／直接／漫射輻射量 | 每 10 分鐘 | PT | 日間才有意義 |
| 香港分區天氣–最新一分鐘平均草溫 | 17:00–翌日 08:00，每 10 分鐘 | PT | 日間不顯示（太陽直射失真） |
| 智慧燈柱實時試驗性氣象數據（經品質檢查） | 每 10 分鐘 | PT | 見 §3.8 |
| 最新潮汐資料 | 每 5 分鐘 | PT/TS | 鰂魚涌、石壁、尖鼻咀、大廟灣、大埔滘、橫瀾島、大澳等站；CSV 例：`.../hko_data/tide/ALL_tc.csv` |
| 最新十五分鐘平均紫外線指數 | 07:00–18:00，每 15 分鐘 | PT/TS | 夜間無數據是正常狀態 |
| 每小時香港環境伽馬輻射水平 | 每小時 | PT/TS | 臨時數據 |
| 最近一小時香港境內閃電次數 | 每小時 | AREA/TS | 雲對地＋雲間分區次數；亦可經 `LHL` |

分區天氣 CSV 通則：三語各一份檔（英文無後綴、繁體 `_uc`、簡體 `_sc` 的模式常見但不保證），欄名隨語言變、可能帶 BOM、站名是唯一 join 鍵時要用英文檔做 ETL、繁體檔只作顯示名對照。**優先考慮同一數據集的 CSDI 空間格式**，因為它直接帶幾何（見 §5）。

### 4.2 預報／警告／事件 — 狀態層與側欄

| 數據集 | 更新 | GIS | 備註 |
|---|---|---|---|
| 九天天氣預報 | 每日兩次及有更新時 | TXT/TS | `fnd` |
| 本港地區天氣報告 | 每小時及有更新時 | PT/AREA | `rhrread` |
| 本港地區天氣預報 | 每小時及有更新時 | TXT | `flw` |
| 詳細天氣警告資訊 | 有更新時 | AREA/TXT | `warningInfo`；另有 RSS |
| 天氣警告一覽 | 有更新時 | AREA | `warnsum` |
| 特別天氣提示 | 有更新時 | AREA/TXT | `swt` |
| 華南海域天氣報告 | 每日 7 次及有更新時 | PT/TXT | 見 §3.7 |
| 地震速報 | 有更新時 | PT | `qem`；另有 RSS |
| 本地有感地震報告 | 有更新時 | PT | `feltearthquake`；另有 RSS |
| 熱帶氣旋路徑資訊 | 有更新時 | PT+LINE | XML，含過去及預測位置、強度、中心最高持續風速；見 §7.3 |
| 香港天文台資源中心 | 有更新時 | PT | 設施位置類空間數據（CSDI） |
| 香港氣象站網絡 | 有更新時 | PT | **站點主檔的官方起點**；CSDI 空間格式，見 §8 |

### 4.3 每日／每月氣候與歷史 — 分析圖層

以下多為每月更新的每日值 CSV，按站分檔（每站一份「全部年份」及「本年」檔），或經 CSDI 空間格式取得。GIS 用法統一：join 站點 point 做歷史時間序列、月／年平均地圖、極端值地圖。注意數據完整性旗標（例如 `C` 完整、`#` 不完整之類，依 data dictionary）與缺測編碼，不可直接當 0。

| 數據集 | 更新 | GIS |
|---|---|---|
| 每日最高／平均／最低氣溫 | 每月 | PT/TS（亦可經 CLMTEMP/CLMMAXT/CLMMINT） |
| 每日總降雨量 | 每月 | PT/TS |
| 每日平均相對濕度 | 每月 | PT/TS |
| 每日平均露點溫度 | 每月 | PT/TS |
| 每日平均濕球溫度 | 每月 | PT/TS |
| 每日最高及平均香港暑熱指數 | 每月 | PT/TS |
| 每日平均雲量 | 每月 | PT/TS |
| 每日平均氣壓 | 每月 | PT/TS |
| 每日總蒸發量 | 每月 | PT/TS |
| 每月總可能蒸散量 | 每月 | PT/TS |
| 每日最低草溫 | 每月 | PT/TS |
| 每日平均海面溫度 | 每月 | PT/TS |
| 每日低能見度總時數 | 每月 | PT/TS |
| 每日太陽總輻射 | 每月 | PT/TS |
| 每日最高及平均紫外線指數 | 每月 | PT/TS |
| 每日總日照（小時） | 每月 | PT/TS |
| 每日盛行風向 | 每月 | PT/TS |
| 每日平均風速 | 每月 | PT/TS |
| 每日香港境內雲間閃電總次數 | 每月 | AREA/TS |
| 每日香港境內雲對地閃電總次數 | 每月 | AREA/TS |
| 天氣及輻射水平資料 | 每日 | PT/TS（`RYES`） |
| 熱帶氣旋最佳路徑數據（事後分析） | 每年 | PT+LINE（CSV 按年分檔，例 `HKO2024BST.csv`） |

氣候 CSV 檔名模式（僅作識別，不要硬編碼生成全部 URL）：`.../cis/csvfile/{STATION}/ALL/daily_{STATION}_{ELEMENT}_ALL.csv` 之類；實際路徑以 DATA.GOV.HK 資源頁為準。大量歷史檔應在 ETL 階段一次性下載入庫，不要在地圖請求時即時抓。

### 4.4 天文／曆法 — 輔助資訊

| 數據集 | 更新 | GIS |
|---|---|---|
| 日出、日中天、日落時間 | 每年 | —（`SRS`） |
| 月出、月中天、月落時間 | 每年 | —（`MRS`） |
| 預測潮汐資料（每小時天文潮汐高度） | 每年 | PT/TS（`HHOT`） |
| 預測潮汐資料（漲退潮時間和高度） | 每年 | PT/TS（`HLT`） |
| 公曆與農曆對照表 | 每年 | —（`lunardate.php`） |

---

## 5. CSDI 空間數據服務（GIS 最正規路徑）

天文台多個數據集在 DATA.GOV.HK 除了 CSV/JSON 資源，還有一個「（空間數據格式）」資源，指向共通空間數據基礎設施（CSDI）平台 `portal.csdi.gov.hk`。CSDI 對每個空間數據集提供：

- **OGC WFS**（Web Feature Service）：取 vector 要素，可查詢、過濾、輸出 GeoJSON / GML / CSV。適合程式整合。
- **OGC WMS**（Web Map Service）：取地圖影像。適合直接疊加顯示，不適合取數值。
- **ArcGIS REST API**：Esri Feature Service 形式，適合 ArcGIS / Leaflet Esri 外掛生態。
- 檔案下載：GeoJSON、GeoPackage、FGDB、GML 等（視數據集）。

WFS 請求骨架（service URL 必須由該數據集的 CSDI 詳情頁「GeoSpatial Service」取得，不要猜）：

```text
GET {WFS_URL}?service=WFS&version=2.0.0&request=GetFeature
    &typeNames={layer_name}
    &outputFormat=GeoJSON
    &srsName=EPSG:4326
    &bbox={minx},{miny},{maxx},{maxy}
    &count=1000&startIndex=0
```

要點：

- `typeNames` 由 `request=GetCapabilities` 取得；`count` 上限 10,000，用 `startIndex` 分頁。
- 支援 `EPSG:4326` 與 `EPSG:2326`。Web 地圖用 4326；與香港本地圖資疊加分析可用 2326。
- CSDI 亦有 CSW 目錄服務 `https://portal.csdi.gov.hk/geoportal/csw`（`GetCapabilities` / `GetRecords` / `GetRecordById`，version 2.0.2），可用關鍵字探索天文台數據集與其 identifier（形如 `hko_rcd_...`）。
- 注意：CSDI 空間圖層的屬性有時只含站名與 `Data_url` 之類欄位，**即時數值仍要回 CSV/API 取**；即空間圖層解決「座標」，數值來源解決「讀數」，兩者 join 才是完整圖層。實作前先看該圖層的欄位表，不要假設 WFS 回傳已含最新讀數。
- 「香港氣象站網絡」與「香港天文台資源中心」是純 CSDI 數據集，是建站點主檔的首選。

QGIS / ArcGIS Pro 用法：以 WFS/WMS 連線加入圖層即可；Web 用 MapLibre/Leaflet 時，WFS GeoJSON 作 vector source，WMS 作 raster source。

---

## 6. DATA.GOV.HK 目錄與歷史檔案 API（探索資源 URL）

寫 ETL 前先用目錄 API 確認每個數據集現時的資源 URL，不要把搜尋引擎看到的舊 URL 硬編碼。

- 數據集目錄：DATA.GOV.HK 網站以提供者 `hk-hko`（Hong Kong Observatory）篩選；分類 `climate-and-weather`。
- 資料過濾 API：`GET https://api.data.gov.hk/v2/filter?q={URL-encoded JSON}`，JSON 含 `resource`（資源 URL）、`section?`、`filters?`、`sorts?`、`format: csv|json|xml`。適合對 CSV 資源做伺服器端過濾，但欄位以序號（第幾欄）引用，脆弱；一般建議直接下載原檔自行解析。
- 歷史檔案清單：`GET https://app.data.gov.hk/v1/historical-archive/list-files?start=YYYYMMDD&end=YYYYMMDD&provider=hk-hko&category=climate-and-weather&format=csv`
- 歷史版本清單：`GET https://app.data.gov.hk/v1/historical-archive/list-file-versions?url={resource_url}&start=YYYYMMDD&end=YYYYMMDD`
- 歷史檔案下載：`GET https://app.data.gov.hk/v1/historical-archive/get-file?url={resource_url}&time=YYYYMMDD`（302 轉址至檔案）
- Schema / data dictionary 歷史版：`.../historical-archive/get-schema`、`.../get-data-dictionary`（參數 `url`, `date`）

歷史檔案 API 的價值：即時 CSV 只保留最新一份，要補歷史時間序列（例如過去一小時雨量、分區溫度）可用歷史版本逐日回補。注意官方說明最新歷史數據為昨日，時間以 GMT+8 計。

RSS 資源：多個數據集（天氣報告、九天預報、警告、地震等）另有三語 RSS XML。JSON 已足夠，RSS 只作備援或訂閱用途，不要以 RSS 為主要解析來源。

---

## 7. C 層：公開網站產品（視覺化強，但非正式 API）

以下產品公眾可存取、畫面效果好，但**沒有 API 合約**。使用原則：後端抓取、快取、schema 驗證、失敗時降級（顯示上一份或隱藏圖層並提示），並在程式碼註明來源與查核日期。

### 7.1 ARWF 自動分區天氣預報與降雨／閃電臨近預報

網站：`https://maps.weather.gov.hk/ocf/`（香港及珠江三角洲自動分區天氣預報）

產品內容：

- 未來九日逐小時氣溫、相對濕度、風向風速預報（香港站點 + 珠三角約 240 個約 10km×10km 格網），每日約中午及午夜更新兩次，多模式共識、無人手修訂。
- 未來兩小時降雨臨近預報（SWIRLS 系統）：格網水平解像度 2km，覆蓋約 21.328–23.487°N、112.956–115.291°E（香港約 120km 範圍），跟隨雷達掃描每 6 分鐘更新（00/06/12/…/54 分），由掃描到上網約需 20 分鐘。
- 未來一小時閃電臨近預報（beta）：格網約 700m。

已知公開 GeoJSON（降雨）：

```text
GET https://maps.weather.gov.hk/ocf/dat/nc/ncrf.geojson?v={YYYYMMDDHHMM}
```

實測結構（2026-12-11）：48 個 features、16 個時間步（每 6 分鐘一格，約未來 90 分鐘至兩小時）、每步 `level` 1/2/3 三層 polygon，顏色在檔案屬性內。**檔案沒有 mm 雨量，`level` 只是分級代碼，不可當毫米數標示。** `v` 參數是 cache-busting 時間戳（香港時間），不帶或帶舊值可能取得舊檔；後端應以當前香港時間生成並驗證檔案內時間步是否新鮮。

GIS 用法：GeoJSON polygon 圖層 + 時間滑桿／播放；refresh 時只換 GeoJSON source data，不要重建底圖（避免閃爍與鏡頭重置）。

正規替代：官方「香港網格點降雨臨近預報」CSV（B 層，每 12 分鐘，未來兩小時每半小時）有 data dictionary，數值意義明確；要做定量分析或長期產品，優先 CSV 轉格網，GeoJSON 只作快速視覺化。兩者時間步與解像度不同，不要混為同一產品。

閃電臨近預報的網站資料檔未在本文件確認到穩定公開 URL；需要時由 ARWF 頁面網絡請求實地查核，並按 C 層原則處理，不要憑命名規律猜 URL 上線。

### 7.2 雷達圖像（JPG / KML）

- 產品：64km（2km 高／3km 高）、128km、256km 範圍，每 6 分鐘更新，顯示該高度降雨率估算（經驗公式換算，與地面雨量不同）。
- 圖片 URL 規律（2026-12-10 查核，香港時間、每 6 分鐘一格）：

```text
https://www.hko.gov.hk/wxinfo/radars/rad_064_png/2d064iradar_{YYYYMMDDHHMM}.jpg        # 64km, 3km 高
https://www.hko.gov.hk/wxinfo/radars/rad_2km_064_png/2d064_2km_iradar_{YYYYMMDDHHMM}.jpg # 64km, 2km 高
https://www.hko.gov.hk/wxinfo/radars/rad_128_png/2d128iradar_{YYYYMMDDHHMM}.jpg        # 128km
https://www.hko.gov.hk/wxinfo/radars/rad_256_png/2d256iradar_{YYYYMMDDHHMM}.jpg        # 256km
```

- 無官方 JSON API、無固定「最新」URL：程式要以香港時間向下取整至最近 6 分鐘生成檔名，404 時逐格回退（最多回退數格），並處理掃描完成時間與發布延遲。
- GIS 疊加：JPG 本身含地形、標籤、色板等製圖元素，**不是乾淨的地理配準 raster**。天文台另提供含地理資訊的 KML 版本（供 Google Earth 等 GIS 軟件），做地圖疊加應優先取 KML 內的影像與範圍；若只能用 JPG，必須自行校準四角座標、裁走邊框／色板，並接受配準誤差，圖例標明「示意疊加」。
- 不要由 JPG 顏色反推雨量作定量分析；定量用雨量站 + 網格臨近預報。

### 7.3 熱帶氣旋路徑（XML，B 層）與最佳路徑（CSV，B 層）

- 路徑資訊 XML：含過去及預測位置（經緯度）、強度級別、中心最高持續風速；data dictionary 在天文台網站（`HKO_TCTrackInfo_DataDictionary`）。資源 URL 由 DATA.GOV.HK 數據集頁取得。
- 最佳路徑 CSV：事後分析的西北太平洋及南海熱帶氣旋位置與強度，按年分檔。
- GIS：point（每時刻一筆，屬性含強度／風速）+ LineString（按風暴分組、按時間排序）；預測段用虛線、過去段用實線；強度用顏色分級。預測路徑有誤差且隨時效增大，介面要顯示發布時間，不要畫成確定路線。

### 7.4 衛星圖像、閃電位置圖、地球天氣等

- 衛星圖像：向日葵等地球同步／極軌衛星產品（真彩、紅外、SO₂、海面溫度、氣溶膠等），更新頻率由每日數次至更頻密不等；屬影像產品，無數值 API。GIS 疊加同雷達的配準問題，且部分影像版權屬來源機構（日本氣象廳、NOAA、中國氣象局等），再發布前查清授權。
- 閃電位置資訊服務網頁：過去半小時閃電位置圖，每 5 分鐘更新；公開的是圖像／網頁，**逐次落點座標不是開放數據集**（詳細歷史閃電數據屬收費服務）。地圖上只能做影像疊加或用 LHL 分區次數，不要承諾逐點閃電圖層。
- 「地球天氣」等互動 GIS 網頁：是展示產品，不是數據 API；不要抓其內部 tile／JSON 作依賴，除非接受 C 層風險並做監控。

---

## 8. 站點主檔（Station Master）：GIS 整合的關鍵

除 CSDI 空間圖層、智慧燈柱、地震、風暴路徑外，絕大多數天文台資料都**不帶座標**。任何 GIS 產品的第一步是建一份可維護的站點主檔：

```text
station_master
  station_key      -- 自訂穩定主鍵，例 hko:temp:SHA / hko:rain:RF020 / hko:tide:QUB
  family           -- temp | rain | tide | visibility | radiation | lamppost | ...
  code             -- 官方站碼或 ID（如有）
  name_en, name_tc, name_sc
  aliases[]        -- 各數據集出現過的名稱寫法（ETL join 用）
  lon, lat         -- EPSG:4326
  elevation_m?     -- 如有
  district?        -- 18 區（如需分區統計）
  source           -- 座標來源（CSDI 圖層名／官方站網頁／人工校準）
  valid_from, valid_to?  -- 站點遷移／停用時保留歷史
```

建置順序：

1. 先取 CSDI「香港氣象站網絡」空間圖層作骨幹。
2. 再對每個數據集的站名／站碼清單做對照，補上雨量站（RFxxx）、潮汐站、能見度站、輻射站等不同站網；**不同站網同名站不一定同位置**（例如雨量站與溫度站可能相距一段距離），不可只按名稱合併座標。
3. 無法由官方空間數據確認座標的站，標記 `coord_quality=approx` 並在介面適當提示；不要把猜測座標寫成精確值。
4. ETL join 失敗（新站、改名）要出報告並保留原始記錄，不要靜默丟棄。

分區雨量（`rhrread`）join 的是 18 區行政界（需另取地政總署／CSDI 區界圖層），與站點 point 是兩種圖層，不要混用。

---

## 9. 建議系統架構與程式規格

### 9.1 架構

```text
上游（A/B/C 層）
  -> 排程抓取器（按更新頻率，含重試、schema 驗證、原始檔存檔）
  -> 正規化（轉型、空值處理、時間轉 UTC、join 站點主檔）
  -> 儲存（PostGIS 或 SQLite+GeoJSON 檔；原始回應另存以便重播）
  -> 自家 API（GeoJSON / JSON，含 data_time, fetched_at, stale 旗標）
  -> 地圖前端（MapLibre GL / Leaflet / OpenLayers / QGIS / ArcGIS）
```

小產品可簡化為：後端定時抓取 → 產生靜態 GeoJSON → CDN；但警告與臨近預報要保證新鮮度，必須在檔案內含時間並由前端檢查過期。

### 9.2 自家 GeoJSON 約定（建議）

```json
{
  "type": "FeatureCollection",
  "metadata": {
    "source": "Hong Kong Observatory",
    "dataset": "hourly_rainfall",
    "data_time": "2026-12-12T01:00:00Z",
    "fetched_at": "2026-12-12T01:03:22Z",
    "stale": false,
    "attribution": "資料來源：香港天文台"
  },
  "features": [
    {
      "type": "Feature",
      "geometry": { "type": "Point", "coordinates": [114.17, 22.32] },
      "properties": {
        "station_key": "hko:rain:RF023",
        "name_tc": "香港天文台",
        "value": 2,
        "unit": "mm",
        "quality": "provisional"
      }
    }
  ]
}
```

規則：座標 `[lon, lat]`；數值一律 number 或 null（不要 `"M"`、`""`、`"N/A"`）；缺測 feature 可保留 geometry 但 `value=null`，前端以灰色顯示；每個圖層回應必含 `data_time` 與 `stale`。

### 9.3 Polling 建議

| 資料 | 建議抓取間隔 | 說明 |
|---|---|---|
| warnsum / warningInfo / swt / hsww | 1–2 分鐘 | 警告時效敏感；無變化時靠快取 |
| ARWF 降雨 GeoJSON / 雷達圖 | 3–6 分鐘 | 跟隨 6 分鐘節奏；驗證檔案時間步 |
| 網格降雨 CSV | 6–12 分鐘 | 官方每 12 分鐘更新 |
| 分區天氣 CSV / 暑熱 / WBGT / 燈柱 | 5–10 分鐘 | 官方每 10 分鐘更新 |
| 過去一小時雨量 / UV | 5–15 分鐘 | 官方每 15 分鐘更新 |
| 最新潮汐 | 5 分鐘 | 官方每 5 分鐘更新 |
| rhrread / flw | 10–30 分鐘 | 報告每小時更新，但站點值可能較新 |
| fnd / 華南海域 | 1–6 小時 | 每日數次更新 |
| 地震 qem / feltearthquake | 5–15 分鐘 | 只回最新一宗，要存檔去重 |
| 氣候 CSV / 最佳路徑 | 每月／每年 | ETL 批次，不要即時抓 |

### 9.4 前端地圖要點

- 圖層開關、圖例（單位、色階、數據時間、臨時數據標示）、attribution 缺一不可。
- 時間動畫（臨近預報、雷達）：預載全部時間步，播放時只換 source data；refresh 不重建底圖、不重置鏡頭。
- 站點標籤做碰撞處理（MapLibre symbol layer / Leaflet declutter），縮放小時只顯示符號。
- 風向箭頭：先確認來源是「風從何來」方位文字還是度數，箭頭指向與氣象慣例一致並在圖例說明。
- 插值面（IDW/kriging 溫度、雨量）：必須標明「插值示意，非官方格網」；香港地形複雜、站點疏，插值誤差大，不要用作警告判斷。
- 色階：雨量、溫度、UV、暑熱指數用有物理意義的分級並固定色階，不要每次按數據 min/max 自動拉伸（會令顏色不可比較）。

### 9.5 測試清單（交給 agent 的驗收條件）

- [ ] 每個 endpoint 有 fixture（正常、空警告、夜間無 UV、`value="M"`、欄位缺失、CSV BOM）並有解析測試。
- [ ] Join 覆蓋率報告：未對照站名清單為空或已人工確認。
- [ ] 時間處理：香港時間／UTC 轉換、跨午夜、潮汐 `hour=24` 之類邊界有測試。
- [ ] 上游失敗（timeout、404、HTML 錯誤頁、schema 改變）時顯示 stale 狀態，不顯示假數據、不崩潰。
- [ ] 地圖在無警告、無風暴、無雨（臨近預報全空）時狀態正確。
- [ ] Attribution、數據時間、臨時數據標示在介面可見。
- [ ] Polling 頻率不超過 §9.3，失敗有退避。

---

## 10. 常見誤解（不要犯）

1. 「天文台 API 有雷達數據」— 沒有。雷達是圖片／KML 產品，無數值 API。
2. 「`level` 是雨量 mm」— ARWF GeoJSON 的 level 是分級代碼；定量雨量用網格 CSV 或雨量站。
3. 「分區雨量是站點雨量」— `rhrread` 雨量是分區最高／最低；站點雨量用 `hourlyRainfall`，兩者來源不同。
4. 「閃電 API 有落點座標」— 開放數據只有分區次數（LHL）；逐次落點不是開放數據集。
5. 「警告有影響範圍 polygon」— 沒有。只有全港／文字描述範圍。
6. 「站碼全域唯一」— 不同站網／數據集站碼可重名或同名不同站，主鍵要帶 family。
7. 「CSV 欄名穩定」— 欄名隨語言變，ETL 用英文檔 + 位置／映射表，並做 schema 驗證。
8. 「文件寫的年份範圍可信」— 潮汐／日月表年份在 v1.13 仍寫舊範圍，實測為準、不要硬編碼。
9. 「CSDI WFS 已含即時讀數」— 未必；可能只有站點幾何 + 數據 URL，讀數要另取。
10. 「抓網站內部 JSON 等於用 API」— C 層產品隨時改版，必須快取、驗證、降級。

---

## 11. 官方來源連結

- 天文台開放數據集目錄：https://www.hko.gov.hk/tc/abouthko/opendata_intro.htm
- 開放數據 API 說明書 v1.13（繁）：https://data.weather.gov.hk/weatherAPI/doc/HKO_Open_Data_API_Documentation_tc.pdf
- 工作暑熱警告 API data dictionary：https://data.weather.gov.hk/weatherAPI/doc/HSWW_API_Documentation.pdf
- 華南海域天氣報告 data dictionary：https://data.weather.gov.hk/weatherAPI/doc/HKO_SCCW_Open_Data_Documentation.pdf
- 智慧燈柱數據規格：https://www.hko.gov.hk/common/hko_data/smart-lamppost/files/smart_lamppost_data_spec.pdf
- 網格降雨臨近預報說明：https://data.weather.gov.hk/weatherAPI/hko_data/F3/HKO_gridded_rainfall_nowcast_documentation.pdf
- ARWF 網站與說明：https://maps.weather.gov.hk/ocf/ 及 https://maps.weather.gov.hk/ocf/classic_help_e.html
- 雷達圖像頁：https://www.hko.gov.hk/wxinfo/radars/radar_range1.htm
- DATA.GOV.HK API 規格：https://data.gov.hk/en/help/api-spec
- CSDI 空間服務說明：https://tools.csdi.gov.hk/csdi-webpage/doc/GeoSpatialServices
- CSDI 平台：https://portal.csdi.gov.hk/geoportal/

> 維護提示：天文台約每年新增數個數據集（2023–2026 年每年均有新增，最新包括香港暑熱指數、濕球黑球溫度、每小時伽馬輻射等）。重用本文件寫程式前，先到開放數據集目錄頁核對有無新增／改名，並以 DATA.GOV.HK 資源頁的現時 URL 為準。
