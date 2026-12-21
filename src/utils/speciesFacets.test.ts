import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeFaunaFungiFacets,
  computePlantFacets,
  splitAliasNames,
  type FaunaFungiFacetRow,
  type PlantFacetRow,
} from './speciesFacets';

const emptyTaxonomy = {
  phylum_eng: [],
  class_eng: [],
  order_eng: [],
  family_eng: [],
  genus_eng: [],
  informal_group_eng: [],
};

test('splitAliasNames splits mixed Chinese and English delimiters and deduplicates', () => {
  assert.deepEqual(
    splitAliasNames('白腹海鵰、海鵰, White-bellied Sea-Eagle; White-bellied Fish-Eagle / 海鵰'),
    ['白腹海鵰', '海鵰', 'White-bellied Sea-Eagle', 'White-bellied Fish-Eagle'],
  );
  assert.deepEqual(splitAliasNames(null), []);
});

test('computeFaunaFungiFacets cross-filters taxonomy, IUCN, and species names with aliases', () => {
  const rows: FaunaFungiFacetRow[] = [
    {
      phylum_eng: 'Chordata',
      class_eng: 'Aves',
      order_eng: 'Accipitriformes',
      family_eng: 'Accipitridae',
      genus_eng: 'Icthyophaga',
      informal_group_eng: 'Raptor',
      taxa_group: 'Bird',
      iucn: 'LC',
      cap170: 'Y',
      cap586: 'Y',
      scientific_name: 'Icthyophaga leucogaster',
      common_name_chi: '白腹海鵰',
      common_name_eng: 'White-bellied Sea Eagle',
      alias_scientific_name: 'Haliaeetus leucogaster',
      alias_common_name_chi: '白腹海雕、海鵰',
      alias_common_name_eng: 'White-breasted Sea Eagle',
    },
    {
      phylum_eng: 'Chordata',
      class_eng: 'Aves',
      order_eng: 'Accipitriformes',
      family_eng: 'Accipitridae',
      genus_eng: 'Milvus',
      informal_group_eng: 'Raptor',
      taxa_group: 'Bird',
      iucn: 'LC',
      cap170: 'Y',
      cap586: 'N',
      scientific_name: 'Milvus migrans',
      common_name_chi: '黑鳶',
      common_name_eng: 'Black Kite',
      alias_common_name_chi: '麻鷹',
      alias_common_name_eng: 'Pariah Kite',
    },
    {
      phylum_eng: 'Arthropoda',
      class_eng: 'Insecta',
      order_eng: 'Lepidoptera',
      family_eng: 'Lycaenidae',
      genus_eng: 'Neopithecops',
      informal_group_eng: 'Butterfly',
      taxa_group: 'Butterfly',
      iucn: 'NE',
      cap170: 'N',
      cap586: 'N',
      scientific_name: 'Neopithecops zalmora',
      common_name_chi: '一點灰蝶',
      common_name_eng: 'Quaker',
      alias_common_name_chi: '黑點灰蝶',
      alias_common_name_eng: 'Common Quaker',
    },
  ];

  // 選取中文俗名「白腹海鵰」時：
  // - 學名與英文俗名只剩白腹海鵰
  // - 門/綱/目/科/屬與 IUCN 皆只剩白腹海鵰對應的 1 筆
  // - 中文俗名本身排除自身條件，仍顯示全部 3 個中文俗名且保留別名
  const byChiName = computeFaunaFungiFacets(
    rows,
    {
      taxonomy: emptyTaxonomy,
      majorGroup: [],
      scientificNames: [],
      commonNamesChi: ['白腹海鵰'],
      commonNamesEng: [],
      iucn: [],
    },
    '',
    false,
  );

  assert.deepEqual(byChiName.taxonomy.phylum_eng, [{ name: 'Chordata', count: 1 }]);
  assert.deepEqual(byChiName.taxonomy.genus_eng, [{ name: 'Icthyophaga', count: 1 }]);
  assert.deepEqual(byChiName.majorGroup, [{ name: 'Bird', count: 1 }]);
  assert.deepEqual(byChiName.iucn, { LC: 1 });
  assert.deepEqual(
    byChiName.scientificNames.map(({ name, count }) => ({ name, count })),
    [{ name: 'Icthyophaga leucogaster', count: 1 }],
  );
  assert.deepEqual(byChiName.scientificNames[0].searchAliases, ['Haliaeetus leucogaster']);
  assert.deepEqual(
    byChiName.commonNamesEng.map(({ name, count, searchAliases }) => ({ name, count, searchAliases })),
    [{ name: 'White-bellied Sea Eagle', count: 1, searchAliases: ['White-breasted Sea Eagle'] }],
  );
  assert.equal(byChiName.commonNamesChi.length, 3);
  const eagleChi = byChiName.commonNamesChi.find((item) => item.name === '白腹海鵰');
  assert.deepEqual(eagleChi?.searchAliases, ['白腹海雕', '海鵰']);

  // 選取分類「Accipitridae」時，三個名稱清單皆只剩 2 種猛禽
  const byFamily = computeFaunaFungiFacets(
    rows,
    {
      taxonomy: { ...emptyTaxonomy, family_eng: ['Accipitridae'] },
      majorGroup: [],
      scientificNames: [],
      commonNamesChi: [],
      commonNamesEng: [],
      iucn: [],
    },
    '',
    false,
  );
  assert.equal(byFamily.scientificNames.length, 2);
  assert.equal(byFamily.commonNamesChi.length, 2);
  assert.equal(byFamily.commonNamesEng.length, 2);
});

test('computePlantFacets cross-filters plant categories, families, genuses, and species names', () => {
  const rows: PlantFacetRow[] = [
    {
      category_eng: 'Tree',
      family_eng: 'Moraceae',
      genus_eng: 'Ficus',
      origin: 'Native',
      is_cap96: 'N',
      is_cap586: 'N',
      hk_rare_precious_note: 'No',
      china_red_data_book_note: '沒有列入',
      flowering_months: [5, 6],
      fruiting_months: [7, 8],
      scientific_name: 'Ficus microcarpa',
      common_name_chi: '細葉榕',
      common_name_eng: 'Chinese Banyan',
      alias_common_name_chi: '榕樹',
      alias_common_name_eng: 'Curtain Fig',
    },
    {
      category_eng: 'Shrub',
      family_eng: 'Theaceae',
      genus_eng: 'Camellia',
      origin: 'Native',
      is_cap96: 'Y',
      is_cap586: 'N',
      hk_rare_precious_note: 'Rare',
      china_red_data_book_note: '沒有列入',
      flowering_months: [1, 2],
      fruiting_months: [9, 10],
      scientific_name: 'Camellia granthamiana',
      common_name_chi: '大苞山茶',
      common_name_eng: 'Grantham’s Camellia',
      alias_common_name_chi: '葛量洪茶',
      alias_common_name_eng: 'Hong Kong Camellia',
    },
  ];

  const result = computePlantFacets(
    rows,
    {
      searchQuery: '',
      categories: [],
      families: [],
      genuses: [],
      scientificNames: ['Camellia granthamiana'],
      commonNamesChi: [],
      commonNamesEng: [],
      origins: [],
      floweringMonths: [],
      fruitingMonths: [],
      isCap96: null,
      isCap586: null,
      isRare: null,
      isInChinaRedBook: null,
    },
    '',
  );

  assert.deepEqual(result.categories, [{ name: 'Shrub', count: 1 }]);
  assert.deepEqual(result.families, [{ name: 'Theaceae', count: 1 }]);
  assert.deepEqual(result.genuses, [{ name: 'Camellia', count: 1 }]);
  assert.equal(result.scientificNames.length, 2);
  assert.deepEqual(result.commonNamesChi[0].searchAliases, ['葛量洪茶']);
  assert.deepEqual(result.commonNamesEng[0].searchAliases, ['Hong Kong Camellia']);
});
