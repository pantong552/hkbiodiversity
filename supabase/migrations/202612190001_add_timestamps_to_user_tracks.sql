-- 為 user_tracks 新增 timestamps 欄位，儲存 Delta-VLQ 編碼後的各軌跡點相對時間偏移（秒）
-- 與 elevations 欄位採用相同壓縮格式，供跨裝置同步真實時間軸與商業級 GPX 匯出使用
ALTER TABLE public.user_tracks
ADD COLUMN IF NOT EXISTS timestamps text;
