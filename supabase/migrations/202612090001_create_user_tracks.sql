-- 建立使用者路線軌跡資料表 (User Map Tracks)
-- 採用 Encoded Polyline (1e5) + Delta-VLQ 高程編碼儲存，體積比 GPX 縮小 90% 以上，前端毫秒級即讀即用
CREATE TABLE IF NOT EXISTS public.user_tracks (
    id TEXT NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT '',
    profile TEXT NOT NULL DEFAULT 'foot' CHECK (profile IN ('foot', 'bike')),
    allow_private_roads BOOLEAN NOT NULL DEFAULT FALSE,
    polyline TEXT NOT NULL,
    elevations TEXT,
    anchors_polyline TEXT NOT NULL DEFAULT '',
    distance_m INTEGER NOT NULL DEFAULT 0,
    elevation_gain_m INTEGER,
    point_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now()),

    PRIMARY KEY (user_id, id)
);

-- 啟用 Row Level Security (RLS)
ALTER TABLE public.user_tracks ENABLE ROW LEVEL SECURITY;

-- 先刪除可能存在的舊政策以避免重複執行錯誤
DROP POLICY IF EXISTS "Users can view their own tracks" ON public.user_tracks;
DROP POLICY IF EXISTS "Users can insert their own tracks" ON public.user_tracks;
DROP POLICY IF EXISTS "Users can update their own tracks" ON public.user_tracks;
DROP POLICY IF EXISTS "Users can delete their own tracks" ON public.user_tracks;

-- 政策：使用者只能查看自己的路線軌跡
CREATE POLICY "Users can view their own tracks"
ON public.user_tracks
FOR SELECT
USING (auth.uid() = user_id);

-- 政策：使用者只能新增自己的路線軌跡
CREATE POLICY "Users can insert their own tracks"
ON public.user_tracks
FOR INSERT
WITH CHECK (auth.uid() = user_id);

-- 政策：使用者只能更新自己的路線軌跡
CREATE POLICY "Users can update their own tracks"
ON public.user_tracks
FOR UPDATE
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- 政策：使用者只能刪除自己的路線軌跡
CREATE POLICY "Users can delete their own tracks"
ON public.user_tracks
FOR DELETE
USING (auth.uid() = user_id);

-- 建立查詢索引（依使用者與建立時間排序）
CREATE INDEX IF NOT EXISTS idx_user_tracks_user_created_at
ON public.user_tracks (user_id, created_at DESC);
