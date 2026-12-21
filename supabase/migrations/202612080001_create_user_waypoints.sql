-- 建立使用者地圖標記點資料表 (User Map Waypoints)
CREATE TABLE IF NOT EXISTS public.user_waypoints (
    id TEXT NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    longitude DOUBLE PRECISION NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    color TEXT NOT NULL DEFAULT '#059669',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now()),

    PRIMARY KEY (user_id, id)
);

-- 啟用 Row Level Security (RLS)
ALTER TABLE public.user_waypoints ENABLE ROW LEVEL SECURITY;

-- 先刪除可能存在的舊政策以避免重複執行錯誤
DROP POLICY IF EXISTS "Users can view their own waypoints" ON public.user_waypoints;
DROP POLICY IF EXISTS "Users can insert their own waypoints" ON public.user_waypoints;
DROP POLICY IF EXISTS "Users can update their own waypoints" ON public.user_waypoints;
DROP POLICY IF EXISTS "Users can delete their own waypoints" ON public.user_waypoints;

-- 政策：使用者只能查看自己的標記點
CREATE POLICY "Users can view their own waypoints"
ON public.user_waypoints
FOR SELECT
USING (auth.uid() = user_id);

-- 政策：使用者只能新增自己的標記點
CREATE POLICY "Users can insert their own waypoints"
ON public.user_waypoints
FOR INSERT
WITH CHECK (auth.uid() = user_id);

-- 政策：使用者只能更新自己的標記點
CREATE POLICY "Users can update their own waypoints"
ON public.user_waypoints
FOR UPDATE
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- 政策：使用者只能刪除自己的標記點
CREATE POLICY "Users can delete their own waypoints"
ON public.user_waypoints
FOR DELETE
USING (auth.uid() = user_id);

-- 建立查詢索引（依使用者與建立時間排序）
CREATE INDEX IF NOT EXISTS idx_user_waypoints_user_created_at
ON public.user_waypoints (user_id, created_at DESC);
