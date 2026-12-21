-- 為使用者路線軌跡資料表新增顏色分類欄位
ALTER TABLE public.user_tracks
ADD COLUMN IF NOT EXISTS color TEXT NOT NULL DEFAULT '#059669';
