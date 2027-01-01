import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTaxonomicTree,
  computeDatasetRankTotals,
  computeInitialExpandedIds,
  computeRanksBelow,
  filterTreeByQuery,
  getNodeAncestors,
} from './taxonomicTree';
import {
  filterFaunaFungiRows,
  filterPlantRows,
  type FaunaFungiFacetRow,
  type PlantFacetRow,
} from './speciesFacets';

const mockGetChi = (rank: string, _taxaType: string, nameEng: string): string => {
  const dict: Record<string, string> = {
    'phylum:Chordata': '脊索動物門',
    'class:Aves': '鳥綱',
    'order:Accipitriformes': '鷹形目',
    'family:Accipitridae': '鷹科',
    'genus:Milvus': '鳶屬',
    'genus:Icthyophaga': '漁鵰屬',
    'phylum:Arthropoda': '節肢動物門',
    'class:Insecta': '昆蟲綱',
    'order:Lepidoptera': '鱗翅目',
    'family:Lycaenidae': '灰蝶科',
    'genus:Neopithecops': '一點灰蝶屬',
    'category:Angiosperms': '被子植物',
    'family:Chloranthaceae': '金粟蘭科',
    'genus:Chloranthus': '金粟蘭屬',
  };
  return dict[`${rank}:${nameEng}`] ?? nameEng;
};

const sampleFaunaRows: FaunaFungiFacetRow[] = [
  {
    taxa_id: 'FAU0001',
    phylum_eng: 'Chordata',
    class_eng: 'Aves',
    order_eng: 'Accipitriformes',
    family_eng: 'Accipitridae',
    genus_eng: 'Icthyophaga',
    informal_group_eng: 'Raptor',
    taxa_group: 'Bird',
    iucn: 'LC',
    native_status: 'Native',
    cap170: 'Y',
    cap586: 'Y',
    scientific_name: 'Icthyophaga leucogaster',
    common_name_chi: '白腹海鵰',
    common_name_eng: 'White-bellied Sea Eagle',
  },
  {
    taxa_id: 'FAU0002',
    phylum_eng: 'Chordata',
    class_eng: 'Aves',
    order_eng: 'Accipitriformes',
    family_eng: 'Accipitridae',
    genus_eng: 'Milvus',
    informal_group_eng: 'Raptor',
    taxa_group: 'Bird',
    iucn: 'LC',
    native_status: 'Native',
    cap170: 'Y',
    cap586: 'N',
    scientific_name: 'Milvus migrans',
    common_name_chi: '黑鳶',
    common_name_eng: 'Black Kite',
  },
  {
    taxa_id: 'FAU0003',
    phylum_eng: 'Arthropoda',
    class_eng: 'Insecta',
    order_eng: 'Lepidoptera',
    family_eng: 'Lycaenidae',
    genus_eng: 'Neopithecops',
    informal_group_eng: 'Butterfly',
    taxa_group: 'Butterfly',
    iucn: 'NE',
    native_status: 'Native',
    cap170: 'N',
    cap586: 'N',
    scientific_name: 'Neopithecops zalmora',
    common_name_chi: '一點灰蝶',
    common_name_eng: 'Quaker',
  },
];

const samplePlantRows: PlantFacetRow[] = [
  {
    taxa_id: 'FLO0001',
    category_eng: 'Angiosperms',
    family_eng: 'Chloranthaceae',
    genus_eng: 'Chloranthus',
    origin: 'Native',
    is_cap96: 'N',
    is_cap586: 'N',
    hk_rare_precious_note: 'No',
    china_red_data_book_note: '沒有列入',
    flowering_months: [3, 4],
    fruiting_months: [6],
    scientific_name: 'Chloranthus spicatus',
    common_name_chi: '金粟蘭',
    common_name_eng: 'Pearl Orchid',
  },
  {
    taxa_id: 'FLO0002',
    category_eng: 'Angiosperms',
    family_eng: 'Chloranthaceae',
    genus_eng: 'Chloranthus',
    origin: 'Native',
    is_cap96: 'N',
    is_cap586: 'N',
    hk_rare_precious_note: 'Rare',
    china_red_data_book_note: '沒有列入',
    flowering_months: [4, 5],
    fruiting_months: [7],
    scientific_name: 'Chloranthus serratus',
    common_name_chi: '及己',
    common_name_eng: 'Serrate Chloranthus',
  },
];

test('buildTaxonomicTree builds fauna hierarchy sorted by species count and computes ranks below', () => {
  const built = buildTaxonomicTree('fauna', sampleFaunaRows, mockGetChi);

  assert.equal(built.totalSpecies, 3);
  assert.equal(built.root.nameEng, 'Animalia');
  assert.equal(built.root.children.length, 2);

  // Chordata 有 2 個物種，排在 Arthropoda (1 個物種) 前面
  const chordata = built.root.children[0];
  assert.equal(chordata.nameEng, 'Chordata');
  assert.equal(chordata.nameChi, '脊索動物門');
  assert.equal(chordata.speciesCount, 2);
  assert.equal(chordata.filterLevel, 'phylum_eng');

  const ranksBelowRoot = computeRanksBelow(built.root, built.totalRankCounts);
  assert.deepEqual(
    ranksBelowRoot.map((r) => [r.rank, r.count]),
    [
      ['phylum', 2],
      ['class', 2],
      ['order', 2],
      ['family', 2],
      ['genus', 3],
      ['species', 3],
    ],
  );

  // 驗證麵包屑祖先路徑
  const accipitridae = chordata.children[0].children[0].children[0];
  const ancestors = getNodeAncestors(accipitridae.id, built.nodeMap);
  assert.deepEqual(
    ancestors.map((a) => a.nameEng),
    ['Animalia', 'Chordata', 'Aves', 'Accipitriformes', 'Accipitridae'],
  );
});

test('filterFaunaFungiRows and filterPlantRows reflect sidebar filter options before building tree', () => {
  const filteredFauna = filterFaunaFungiRows(
    sampleFaunaRows,
    {
      taxonomy: {
        phylum_eng: [],
        class_eng: [],
        order_eng: [],
        family_eng: [],
        genus_eng: [],
        informal_group_eng: [],
      },
      majorGroup: ['Bird'],
      iucn: [],
      isCap586: true,
    },
    '',
    false,
  );
  assert.equal(filteredFauna.length, 1);
  assert.equal(filteredFauna[0].scientific_name, 'Icthyophaga leucogaster');

  const filteredPlants = filterPlantRows(
    samplePlantRows,
    {
      searchQuery: '',
      categories: ['Angiosperms'],
      families: [],
      genuses: [],
      origins: ['Native'],
      floweringMonths: [],
      fruitingMonths: [],
      isCap96: null,
      isCap586: null,
      isRare: true,
      isInChinaRedBook: null,
    },
    '',
  );
  assert.equal(filteredPlants.length, 1);
  assert.equal(filteredPlants[0].scientific_name, 'Chloranthus serratus');

  const builtPlant = buildTaxonomicTree('flora', filteredPlants, mockGetChi);
  assert.equal(builtPlant.totalSpecies, 1);
  assert.equal(builtPlant.root.children[0].rank, 'group');
  assert.equal(builtPlant.root.children[0].nameChi, '被子植物');
});

test('filterTreeByQuery narrows branches and auto-expands matching ancestors', () => {
  const built = buildTaxonomicTree('fauna', sampleFaunaRows, mockGetChi);
  const { filteredRoot, autoExpandedIds, matchedIds } = filterTreeByQuery(built.root, '黑鳶');

  assert.equal(filteredRoot.children.length, 1);
  assert.equal(filteredRoot.children[0].nameEng, 'Chordata');
  assert.equal(matchedIds.size, 1);
  assert.ok(autoExpandedIds.has(built.root.id));
  assert.ok(autoExpandedIds.has(filteredRoot.children[0].id));
});

test('computeInitialExpandedIds expands small trees automatically', () => {
  const built = buildTaxonomicTree('flora', samplePlantRows, mockGetChi);
  const expanded = computeInitialExpandedIds(built.root);
  assert.ok(expanded.has(built.root.id));
  assert.ok(expanded.has(built.root.children[0].id));
});

test('computeDatasetRankTotals provides unfiltered denominator ratios for filtered trees', () => {
  const datasetTotals = computeDatasetRankTotals('fauna', sampleFaunaRows);
  assert.equal(datasetTotals.family, 2);
  assert.equal(datasetTotals.genus, 3);
  assert.equal(datasetTotals.species, 3);

  // 只篩選出 1 種鳥類時，其下屬比例分母仍為整個動物區系的總數
  const filtered = sampleFaunaRows.slice(0, 1);
  const builtFiltered = buildTaxonomicTree('fauna', filtered, mockGetChi);
  const ranksBelow = computeRanksBelow(builtFiltered.root, datasetTotals);

  const familyStat = ranksBelow.find((r) => r.rank === 'family');
  const speciesStat = ranksBelow.find((r) => r.rank === 'species');
  assert.equal(familyStat?.ratio, 1 / 2);
  assert.equal(speciesStat?.ratio, 1 / 3);
});
