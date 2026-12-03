import { fetchBgisSpeciesList } from './bgis';
import { fetchEbirdGridSummary } from './ebird';
import { fetchAllInatObservations } from './inaturalist';
import {
  aggregateDistributionGridWithDetails,
  isSensitiveSpecies,
  parseDistributionGrid,
  type GridSpeciesSelection,
} from './speciesDistributionGrid';

export async function loadSpeciesDistributionGrid(
  species: GridSpeciesSelection,
  signal?: AbortSignal,
) {
  if (isSensitiveSpecies(species.iucn)) {
    throw new Error('Sensitive species grids must not be loaded');
  }

  const taxonId = Number(species.inat_id);
  const [observations, bgisRecords, ebirdSummary, gridResponse] = await Promise.all([
    Number.isInteger(taxonId) && taxonId > 0
      ? fetchAllInatObservations(taxonId)
      : Promise.resolve([]),
    fetchBgisSpeciesList(
      species.hkbih_scientific_name?.trim() || species.scientific_name,
      species.common_name_chi,
    ),
    species.major_group?.trim().toLowerCase() === 'bird' && species.ebird_species_code
      ? fetchEbirdGridSummary(species.ebird_species_code)
      : Promise.resolve(null),
    fetch('/data/Common_1km_grid.geojson', { signal }),
  ]);
  if (signal?.aborted) throw new DOMException('Grid request aborted', 'AbortError');
  if (!gridResponse.ok) {
    throw new Error(`Distribution grid request failed (${gridResponse.status})`);
  }

  return aggregateDistributionGridWithDetails(
    parseDistributionGrid(await gridResponse.json() as unknown),
    observations,
    bgisRecords,
    ebirdSummary?.grid_json,
  );
}
