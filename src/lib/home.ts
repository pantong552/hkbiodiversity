import { supabase } from './supabase';
import { unstable_cache } from 'next/cache';

export interface HomeTaxaGroupStat {
  group: string;
  taxaType: 'fauna' | 'flora' | 'fungi' | 'algae';
  count: number;
  labelChi?: string | null;
}

export interface HomeStats {
  faunaCount: number;
  floraCount: number;
  fungiCount: number;
  algaeCount: number;
  totalCount: number;
  taxaStats: HomeTaxaGroupStat[];
}

export interface LeaderboardUser {
  user_id: string;
  username: string;
  avatar_url: string;
  comment_count: number;
  photo_count: number;
  total_contribution: number;
}

export interface LatestComment {
  id: string;
  content: string;
  created_at: string;
  taxa_id: string;
  profiles: {
    username: string;
    avatar_url: string;
  };
}

/**
 * 獲取首頁統計數據（內部實作）
 * 動態從資料庫讀取所有 Fauna taxa_group、Flora (plant_species) 與 Fungi (fungi_species)
 */
async function fetchHomeStats(): Promise<HomeStats> {
  const [
    { count: faunaCount },
    { count: floraCount },
    { count: fungiCount },
    { count: algaeCount },
    { data: filterStats },
    { data: taxaMappings },
  ] = await Promise.all([
    supabase.from('species').select('*', { count: 'exact', head: true }),
    supabase.from('plant_species').select('*', { count: 'exact', head: true }),
    supabase.from('fungi_species').select('*', { count: 'exact', head: true }),
    supabase.from('algae_species').select('*', { count: 'exact', head: true }),
    supabase.rpc('get_species_filter_stats'),
    supabase
      .from('taxonomy_mappings')
      .select('taxa_type, name_eng, name_chi')
      .eq('rank', 'taxa_group'),
  ]);

  // 建立資料庫 taxa_group 中文對照表
  const chiMap = new Map<string, string>();
  (taxaMappings || []).forEach(
    (m: { taxa_type?: string | null; name_eng?: string | null; name_chi?: string | null }) => {
      if (m.name_eng && m.name_chi) {
        chiMap.set(`${(m.taxa_type || 'fauna').toLowerCase()}:${m.name_eng.trim().toLowerCase()}`, m.name_chi.trim());
      }
    }
  );

  // 1. 動態取得資料庫中所有動物類群 (taxa_group)
  const rawFaunaGroups = (filterStats as { taxa_group?: { name: string; count: number }[] } | null)?.taxa_group || [];
  const faunaStats: HomeTaxaGroupStat[] = rawFaunaGroups
    .filter((item) => Boolean(item?.name) && Number(item.count) > 0)
    .map((item) => {
      const groupName = item.name.trim();
      return {
        group: groupName,
        taxaType: 'fauna' as const,
        count: Number(item.count) || 0,
        labelChi: chiMap.get(`fauna:${groupName.toLowerCase()}`) || null,
      };
    });

  // 2. 加入 Flora（植物）與 Fungi（真菌）
  const taxaStats: HomeTaxaGroupStat[] = [...faunaStats];

  if ((floraCount || 0) > 0) {
    taxaStats.push({
      group: 'Flora',
      taxaType: 'flora',
      count: floraCount || 0,
      labelChi: '植物',
    });
  }

  if ((fungiCount || 0) > 0) {
    taxaStats.push({
      group: 'Fungi',
      taxaType: 'fungi',
      count: fungiCount || 0,
      labelChi: '真菌',
    });
  }

  if ((algaeCount || 0) > 0) {
    taxaStats.push({
      group: 'Algae',
      taxaType: 'algae',
      count: algaeCount || 0,
      labelChi: '藻類',
    });
  }

  const safeFauna = faunaCount || 0;
  const safeFlora = floraCount || 0;
  const safeFungi = fungiCount || 0;
  const safeAlgae = algaeCount || 0;

  return {
    faunaCount: safeFauna,
    floraCount: safeFlora,
    fungiCount: safeFungi,
    algaeCount: safeAlgae,
    totalCount: safeFauna + safeFlora + safeFungi + safeAlgae,
    taxaStats,
  };
}

/**
 * 獲取排行榜（內部實作）
 * 限制只拉取最新 200 筆留言及照片計算統計，避免大數據庫全表掃描
 */
async function fetchLeaderboard(): Promise<LeaderboardUser[]> {
  const { data: commentStats } = await supabase
    .from('comments')
    .select('user_id, profiles(username, avatar_url)')
    .order('created_at', { ascending: false })
    .limit(200);

  const { data: photoStats } = await supabase
    .from('species_community_photos')
    .select('user_id, profiles:user_id(username, avatar_url)')
    .eq('media_type', 'photo')
    .order('created_at', { ascending: false })
    .limit(200);

  const userMap: Record<string, LeaderboardUser> = {};

  commentStats?.forEach((c: { user_id: string | null; profiles: { username: string | null; avatar_url: string | null } | null }) => {
    if (!c.user_id) return;
    if (!userMap[c.user_id]) {
      userMap[c.user_id] = {
        user_id: c.user_id,
        username: c.profiles?.username || 'Member',
        avatar_url: c.profiles?.avatar_url || '',
        comment_count: 0,
        photo_count: 0,
        total_contribution: 0
      };
    }
    userMap[c.user_id].comment_count++;
  });

  photoStats?.forEach((p: { user_id: string | null; profiles: { username: string | null; avatar_url: string | null } | null }) => {
    if (!p.user_id) return;
    if (!userMap[p.user_id]) {
      userMap[p.user_id] = {
        user_id: p.user_id,
        username: p.profiles?.username || 'Member',
        avatar_url: p.profiles?.avatar_url || '',
        comment_count: 0,
        photo_count: 0,
        total_contribution: 0
      };
    }
    userMap[p.user_id].photo_count++;
  });

  const leaderboard = Object.values(userMap).map(u => ({
    ...u,
    total_contribution: u.comment_count + u.photo_count * 2 // 圖片權重較高
  })).sort((a, b) => b.total_contribution - a.total_contribution).slice(0, 5);

  return leaderboard;
}

/**
 * 獲取最新留言（內部實作）
 */
async function fetchLatestComments(): Promise<LatestComment[]> {
  const { data } = await supabase
    .from('comments')
    .select('id, content, created_at, taxa_id, profiles(username, avatar_url)')
    .order('created_at', { ascending: false })
    .limit(5);

  return (data || []) as unknown as LatestComment[];
}

/**
 * 獲取最新物種（內部實作）
 */
async function fetchLatestSpecies() {
  const { data: fauna } = await supabase
    .from('species')
    .select('id, taxa_id, common_name_chi, common_name_eng, scientific_name, created_at')
    .order('id', { ascending: false }) // 假設 ID 越大越新
    .limit(3);

  const { data: flora } = await supabase
    .from('plant_species')
    .select('id, taxa_id, common_name_chi, common_name_eng, scientific_name, created_at')
    .order('id', { ascending: false })
    .limit(3);

  const combined = [
    ...(fauna || []).map((s: { id: number; taxa_id: string | null; common_name_chi: string | null; common_name_eng: string | null; scientific_name: string | null; created_at: string | null }) => ({ ...s, type: 'fauna' })),
    ...(flora || []).map((s: { id: number; taxa_id: string | null; common_name_chi: string | null; common_name_eng: string | null; scientific_name: string | null; created_at: string | null }) => ({ ...s, type: 'flora' }))
  ];

  return combined.sort((a, b) => (Number(b.id) - Number(a.id))).slice(0, 5);
}

/**
 * 獲取最新公告（內部實作）
 */
async function fetchLatestNews() {
  const { data } = await supabase
    .from('site_news')
    .select('*')
    .order('published_at', { ascending: false })
    .limit(5);

  return data || [];
}

// 匯出附帶 Next.js unstable_cache 快取的對外函數，減少對資料庫的頻繁請求
export const getHomeStats = unstable_cache(fetchHomeStats, ['home-stats'], { revalidate: 60 });
export const getLeaderboard = unstable_cache(fetchLeaderboard, ['home-leaderboard'], { revalidate: 600 });
export const getLatestComments = unstable_cache(fetchLatestComments, ['home-latest-comments'], { revalidate: 60 });
export const getLatestSpecies = unstable_cache(fetchLatestSpecies, ['home-latest-species'], { revalidate: 300 });
export const getLatestNews = unstable_cache(fetchLatestNews, ['home-latest-news'], { revalidate: 300 });

/**
 * 獲取所有公告
 */
export async function getAllNews() {
  const { data } = await supabase
    .from('site_news')
    .select('*')
    .order('published_at', { ascending: false });

  return data || [];
}

/**
 * 根據 ID 獲取公告詳情
 */
export async function getNewsById(id: string) {
  // 檢查是否為有效的 UUID 格式 (8-4-4-4-12)
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(id)) {
    console.warn(`Invalid UUID format for news id: ${id}`);
    return null;
  }

  const { data, error } = await supabase
    .from('site_news')
    .select('*')
    .eq('id', id)
    .single();

  if (error) {
    // 如果是 406 (Not Acceptable) 或 PGRST116 (No rows found)，這是正常的 "未找到"
    if (error.code === 'PGRST116') {
      return null;
    }
    console.error('Supabase error in getNewsById:', error.message, error.details, error.hint);
    return null;
  }

  return data;
}
