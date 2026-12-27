export interface PlantSpecies {
  id: number;
  taxa_id?: string;
  inat_id: number;
  oid: number;
  // Taxonomy (Eng) - 中文名稱透過 TaxonomyContext 依英文分類名稱對照取得
  category_eng: string;
  family_eng: string;
  genus_eng: string;
  scientific_name: string;
  author: string;
  common_name_chi: string;
  common_name_eng: string;
  origin: string;
  is_cap96: string | boolean;
  is_cap586: string | boolean;
  hk_rare_precious_note: string;
  china_red_data_book_note: string;
  flowering_period: string;
  fruiting_period: string;
  flowering_months: number[];
  fruiting_months: number[];
  description_eng: string;
  local_distribution_eng: string;
  global_distribution_eng: string;
  habitat_eng: string;
  usage_eng: string;
  remark_eng: string;
  description_chi: string;
  local_distribution_chi: string;
  global_distribution_chi: string;
  habitat_chi: string;
  usage_chi: string;
  remark_chi: string;

  // 形態特徵
  life_form?: string | null;
  habit?: string | null;
  branch?: string | null;
  leaf?: string | null;
  flower?: string | null;
  fruit?: string | null;
  seed?: string | null;
  root?: string | null;
  stem?: string | null;
  sporangium?: string | null;
  morphology?: string | null;
  diagnostic_features?: string | null;
  microspore?: string | null;
  male_cone?: string | null;
  megaspore?: string | null;
  female_cone?: string | null;

  // 生態習性
  origin_area?: string | null;
  altitude?: string | null;
  phenology?: string | null;
  endemic?: string | null;
  cultivation?: string | null;

  // 植物志（支援 HTML 格式）
  flora_hk?: string | null;
  flora_frps?: string | null;
  flora_foc_en?: string | null;
  flora_foc_zh?: string | null;
  flora_hpc?: string | null;
  flora_isc?: string | null;

  created_at: string;
  updated_at: string;
  profile_picture?: string;
  gallery_images?: string[];
  gallery_image_credits?: Record<string, string>;
  gallery_image_metadata?: Record<string, import('./species').SpeciesGalleryPhotoMetadata>;
}

export interface PlantFilterState {
  searchQuery: string;
  categories: string[];
  families: string[];
  genuses: string[];
  scientificNames?: string[];
  commonNamesChi?: string[];
  commonNamesEng?: string[];
  origins: string[];
  floweringMonths: number[];
  fruitingMonths: number[];
  isCap96: boolean | null;
  isCap586: boolean | null;
  isRare: boolean | null;
  isInChinaRedBook: boolean | null;
}
