import assert from 'node:assert/strict';
import test from 'node:test';
import type { SuggestionItem } from '../app/api/species/suggest/route';
import type { InatObservation } from './inaturalist';
import {
  aggregateDistributionGrid,
  aggregateDistributionGridWithDetails,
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
