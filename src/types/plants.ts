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

  // 形態特徵（雙語）
  life_form_chi?: string | null;
  life_form_eng?: string | null;
  habit_chi?: string | null;
  habit_eng?: string | null;
  branch_chi?: string | null;
  branch_eng?: string | null;
  leaf_chi?: string | null;
  leaf_eng?: string | null;
  flower_chi?: string | null;
  flower_eng?: string | null;
  fruit_chi?: string | null;
  fruit_eng?: string | null;
  seed_chi?: string | null;
  seed_eng?: string | null;
  root_chi?: string | null;
  root_eng?: string | null;
  stem_chi?: string | null;
  stem_eng?: string | null;
  sporangium_chi?: string | null;
  sporangium_eng?: string | null;
  morphology_chi?: string | null;
  morphology_eng?: string | null;
  diagnostic_features_chi?: string | null;
  diagnostic_features_eng?: string | null;
  microspore_chi?: string | null;
  microspore_eng?: string | null;
  male_cone_chi?: string | null;
  male_cone_eng?: string | null;
  megaspore_chi?: string | null;
  megaspore_eng?: string | null;
  female_cone_chi?: string | null;
  female_cone_eng?: string | null;

  // 生態習性（雙語）
  origin_area_chi?: string | null;
  origin_area_eng?: string | null;
  altitude_chi?: string | null;
  altitude_eng?: string | null;
  phenology_chi?: string | null;
  phenology_eng?: string | null;
  endemic_chi?: string | null;
  endemic_eng?: string | null;
  cultivation_chi?: string | null;
  cultivation_eng?: string | null;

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
