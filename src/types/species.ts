export interface SpeciesGalleryPhotoMetadata {
  id: string | number;
  url: string;
  small_url: string;
  medium_url: string;
  large_url: string;
  original_url: string;
  attribution: string;
  licenseCode: string | null;
  nativePageUrl: string | null;
  observationUrl: string | null;
  observedOn: string | null;
  isCommunityPhoto?: boolean;
  uploaderUserId?: string;
}

export interface Species {
  id: number;
  taxa_id?: string;
  inat_id: number;
  col_usage_id?: string;
  ebird_species_code?: string;
  taxa_group: string;
  
  // Names
  common_name_chi: string; // 中文名
  common_name_eng: string; // 英文名
  scientific_name: string;
  hkbih_scientific_name?: string;
  alias_scientific_name?: string;
  alias_common_name_chi?: string;
  alias_common_name_eng?: string;
  author: string;
  
  // Taxonomy (Eng / Chi) - _chi 欄位已從資料庫移除，請使用 TaxonomyContext 獲取中文名稱
  phylum_eng: string;
  phylum_chi?: string;
  class_eng: string;
  class_chi?: string;
  order_eng: string;
  order_chi?: string;
  family_eng: string;
  family_chi?: string;
  genus_eng: string;
  genus_chi?: string;
  species_eng: string;
  sub_species_eng?: string;
  informal_group_eng: string;
  informal_group_chi?: string;

  // Status & Conservation
  afcd?: string;
  hkbws_cat?: string;
  cites?: string;
  endemic?: string;
  cap170?: string;
  cap586?: string;
  iucn: string;
  iucn_year?: number | null;
  native_status?: string;
  china_vertebrates_red_list?: string;
  
  // Descriptions & Info (Eng / Chi)
  description_eng?: string;
  description_chi?: string;
  habitat_eng?: string;
  habitat_chi?: string;
  host_plants_eng?: string;
  host_plants_chi?: string;
  remarks_eng?: string;
  remarks_chi?: string;
  hk_distribution_eng?: string;
  hk_distribution_chi?: string;
  global_distribution_eng?: string;
  global_distribution_chi?: string;
  reference_codes?: string;
  references_codes?: string;
  references_eng?: string;
  references_chi?: string;
  profile_picture?: string;
  gallery_images?: string[];
  gallery_image_credits?: Record<string, string>;
  gallery_image_metadata?: Record<string, SpeciesGalleryPhotoMetadata>;
  introduction_chi?: string;
  introduction_eng?: string;
  microhabitat_chi?: string;
  microhabitat_eng?: string;
  diet_chi?: string;
  diet_eng?: string;
  migration_chi?: string;
  migration_eng?: string;
  reproduction_chi?: string;
  reproduction_eng?: string;
  flight_period?: number[] | null;
  larva_chi?: string;
  larva_eng?: string;
  similar_species?: string;
}

export type TaxonomyLevel = 'phylum_eng' | 'class_eng' | 'order_eng' | 'family_eng' | 'genus_eng' | 'informal_group_eng';

export type FungiSpecies = Omit<
  Species,
  'hkbws_cat' | 'afcd' | 'china_vertebrates_red_list' | 'cites' | 'ebird_species_code' | 'cap170' | 'cap586' | 'diet_chi' | 'diet_eng' | 'migration_chi' | 'migration_eng' | 'reproduction_chi' | 'reproduction_eng' | 'flight_period' | 'larva_chi' | 'larva_eng' | 'description_chi' | 'description_eng'
> & {
  life_mode_chi?: string;
  life_mode_eng?: string;
  usage_chi?: string;
  usage_eng?: string;
  fruiting_season_chi?: string;
  fruiting_season_eng?: string;
  substrate_chi?: string;
  substrate_eng?: string;
  growth_habit_chi?: string;
  growth_habit_eng?: string;
  spore_print_color_chi?: string;
  spore_print_color_eng?: string;
  diagnostic_features_chi?: string;
  diagnostic_features_eng?: string;
  hk_abundance_chi?: string;
  hk_abundance_eng?: string;
  fruiting_body_chi?: string;
  fruiting_body_eng?: string;
  cap_chi?: string;
  cap_eng?: string;
  hymenophore_chi?: string;
  hymenophore_eng?: string;
  stipe_chi?: string;
  stipe_eng?: string;
  flesh_chi?: string;
  flesh_eng?: string;
  spores_chi?: string;
  spores_eng?: string;
};

export type AlgaeSpecies = Species;
