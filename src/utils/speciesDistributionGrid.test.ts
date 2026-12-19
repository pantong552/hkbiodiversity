import assert from 'node:assert/strict';
import test from 'node:test';
import type { SuggestionItem } from '../app/api/species/suggest/route';
import type { InatObservation } from './inaturalist';
import {
  aggregateDistributionGrid,
  aggregateDistributionGridWithDetails,
  countDistributionGridsBySource,
  filterDistributionGridBySources,
  getSpeciesDistributionKey,
  isDistributionGridReadyForSpecies,
  isSensitiveSpecies,
} from './speciesDistributionGrid';

function observation(
  id: number,
  location: string,
  overrides: Partial<InatObservation> = {},
): InatObservation {
  return {
    id,
    uri: `https://www.inaturalist.org/observations/${id}`,
    observed_on_details: { date: '2026-01-01', hour: 12, minute: 0 },
    time_observed_at: '2026-01-01T12:00:00Z',
    place_guess: 'Hong Kong',
    location,
    photos: [],
    user: { login: 'observer' },
    quality_grade: 'research',
    ...overrides,
  };
}

const grid = {
  type: 'FeatureCollection' as const,
  features: [{
    type: 'Feature' as const,
    properties: { grid_no: '42.000000' },
    geometry: {
      type: 'Polygon' as const,
      coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
    },
  }],
};

test('aggregates only public, accurate, non-threatened observations with normalized source counts', () => {
  const species: SuggestionItem = {
    taxa_id: 'fauna-1',
    scientific_name: 'Testus species',
    taxa_group: 'FAUNA',
    iucn: 'LC',
  };
  const result = aggregateDistributionGrid(
    grid,
    [
      observation(1, '0.5,0.5'),
      observation(2, '0.5,0.5', { obscured: true }),
      observation(3, '0.5,0.5', { taxon: { threatened: true } }),
      observation(4, '0.5,0.5', { positional_accuracy: 1001 }),
      observation(5, '2,2'),
    ],
    [{ no: 42, count: 3, dataset: [] }],
    { '42.0': 2 },
  );

  assert.equal(result.features.length, 1);
  assert.deepEqual(result.features[0].properties, {
    grid_id: '42',
    grid_no: '42',
    inatCount: 1,
    bgisCount: 3,
    ebirdCount: 2,
    totalCount: 6,
  });
  assert.equal(isDistributionGridReadyForSpecies(species, {
    status: 'ready',
    speciesKey: getSpeciesDistributionKey(species),
    data: result,
    detailsByGrid: {},
  }), true);

  const detailedResult = aggregateDistributionGridWithDetails(
    grid,
    [observation(1, '0.5,0.5'), observation(2, '0.5,0.5', { obscured: true })],
    [{
      no: 42,
      count: 3,
      dataset: [{ datasetID: 62, count: 3, refs: {}, datapoints: [] }],
    }],
    {},
  );
  assert.deepEqual(detailedResult.detailsByGrid['42'], {
    observations: [observation(1, '0.5,0.5')],
    bgisDataset: [{ datasetID: 62, count: 3 }],
  });
});

test('does not expose a ready grid for a sensitive or different selected species', () => {
  const sensitive: SuggestionItem = {
    taxa_id: 'fauna-2',
    scientific_name: 'Sensitive species',
    taxa_group: 'FAUNA',
    iucn: 'CR',
  };
  const otherSpecies: SuggestionItem = {
    taxa_id: 'fauna-3',
    scientific_name: 'Different species',
    taxa_group: 'FAUNA',
    iucn: 'LC',
  };
  const differentSpecies: SuggestionItem = {
    taxa_id: 'fauna-4',
    scientific_name: 'Another species',
    taxa_group: 'FAUNA',
    iucn: 'LC',
  };
  const readyState = {
    status: 'ready' as const,
    speciesKey: getSpeciesDistributionKey(otherSpecies),
    data: aggregateDistributionGrid(grid, [], [], {}),
    detailsByGrid: {},
  };

  assert.equal(isSensitiveSpecies(sensitive.iucn), true);
  assert.equal(isDistributionGridReadyForSpecies(sensitive, readyState), false);
  assert.equal(isDistributionGridReadyForSpecies(otherSpecies, readyState), true);
  assert.equal(isDistributionGridReadyForSpecies(differentSpecies, readyState), false);
  assert.equal(isDistributionGridReadyForSpecies(sensitive, {
    ...readyState,
    speciesKey: getSpeciesDistributionKey(sensitive),
  }), false);
});

test('counts and filters distribution grids by individual data sources', () => {
  const multiGrid = {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: { grid_no: '1' },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
        },
      },
      {
        type: 'Feature' as const,
        properties: { grid_no: '2' },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [[[1, 0], [2, 0], [2, 1], [1, 1], [1, 0]]],
        },
      },
      {
        type: 'Feature' as const,
        properties: { grid_no: '3' },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [[[2, 0], [3, 0], [3, 1], [2, 1], [2, 0]]],
        },
      },
    ],
  };

  const aggregated = aggregateDistributionGrid(
    multiGrid,
    [observation(1, '0.5,0.5'), observation(2, '0.5,1.5')],
    [{ no: 1, count: 4, dataset: [] }],
    { '2': 3, '3': 5 },
  );

  assert.deepEqual(countDistributionGridsBySource(aggregated), {
    inat: 2,
    bgis: 1,
    ebird: 2,
  });

  // 隱藏 iNaturalist 後，網格 1 剩 BGIS、網格 2 剩 eBird、網格 3 剩 eBird
  const withoutInat = filterDistributionGridBySources(aggregated, {
    inat: false,
    bgis: true,
    ebird: true,
  });
  assert.equal(withoutInat.features.length, 3);
  assert.deepEqual(withoutInat.features[0].properties, {
    grid_id: '1',
    grid_no: '1',
    inatCount: 0,
    bgisCount: 4,
    ebirdCount: 0,
    totalCount: 4,
  });
  assert.deepEqual(withoutInat.features[1].properties, {
    grid_id: '2',
    grid_no: '2',
    inatCount: 0,
    bgisCount: 0,
    ebirdCount: 3,
    totalCount: 3,
  });

  // 只顯示 BGIS 時，僅保留網格 1
  const onlyBgis = filterDistributionGridBySources(aggregated, {
    inat: false,
    bgis: true,
    ebird: false,
  });
  assert.equal(onlyBgis.features.length, 1);
  assert.equal(onlyBgis.features[0].properties.grid_id, '1');
  assert.equal(onlyBgis.features[0].properties.totalCount, 4);

  // 全部隱藏時回傳空集合
  const noneVisible = filterDistributionGridBySources(aggregated, {
    inat: false,
    bgis: false,
    ebird: false,
  });
  assert.equal(noneVisible.features.length, 0);
});
