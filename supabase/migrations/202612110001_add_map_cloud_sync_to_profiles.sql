-- 為使用者個人檔案新增地圖雲端同步開關欄位（預設關閉）
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS map_cloud_sync_enabled BOOLEAN NOT NULL DEFAULT FALSE;
