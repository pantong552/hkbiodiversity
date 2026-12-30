import * as turf from '@turf/turf';
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from 'geojson';
import type { BgisGridRecord } from './bgis';
import type { InatObservation } from './inaturalist';

export interface GridSpeciesSelection {
  taxa_id: string;
  scientific_name: string;
  taxa_group: 'FAUNA' | 'FLORA' | 'FUNGI' | 'ALGAE';
  inat_id?: number | null;
  iucn?: string | null;
  hkbih_scientific_name?: string | null;
  common_name_chi?: string;
  major_group?: string | null;
  ebird_species_code?: string | null;
}

export interface DistributionGridProperties {
  grid_id: string;
  grid_no: string;
  inatCount: number;
  bgisCount: number;
  ebirdCount: number;
  totalCount: number;
}

export type DistributionGridSourceKey = 'inat' | 'bgis' | 'ebird';

export interface DistributionGridSourceVisibility {
  inat: boolean;
  bgis: boolean;
  ebird: boolean;
}

export const DEFAULT_DISTRIBUTION_GRID_SOURCE_VISIBILITY: DistributionGridSourceVisibility = {
  inat: true,
  bgis: true,
  ebird: true,
};

export interface DistributionGridSourceCounts {
  inat: number;
  bgis: number;
  ebird: number;
}

export interface DistributionGridDetails {
  observations: InatObservation[];
  bgisDataset: { datasetID: number; count: number }[];
}

export interface DistributionGridAggregation {
  data: DistributionGridCollection;
  detailsByGrid: Record<string, DistributionGridDetails>;
}

type GridGeometry = Polygon | MultiPolygon;
type DistributionGridFeature = Feature<GridGeometry, DistributionGridProperties>;
export type DistributionGridCollection = FeatureCollection<GridGeometry, DistributionGridProperties>;
type SourceGridFeature = Feature<GridGeometry, { grid_id?: string | number; grid_no?: string | number }>;

export type SpeciesDistributionGridState =
  | { status: 'idle' }
  | { status: 'loading'; speciesKey: string }
  | {
    status: 'ready';
    speciesKey: string;
    data: DistributionGridCollection;
    detailsByGrid: Record<string, DistributionGridDetails>;
  }
  | { status: 'sensitive'; speciesKey: string }
  | { status: 'error'; speciesKey: string; message: string };

type InatPoint = Feature<Point, InatObservation>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isCoordinateArray(value: unknown): value is number[][][] | number[][][][] {
  return Array.isArray(value)
    && value.length > 0
    && value.every((polygon) => Array.isArray(polygon) && polygon.length > 0);
}

function isSourceGridFeature(value: unknown): value is SourceGridFeature {
  if (!isRecord(value) || value.type !== 'Feature' || !isRecord(value.geometry)) return false;
  if (value.geometry.type !== 'Polygon' && value.geometry.type !== 'MultiPolygon') return false;
  if (!isCoordinateArray(value.geometry.coordinates)) return false;
  return value.properties === null || isRecord(value.properties);
}

export function parseDistributionGrid(value: unknown): FeatureCollection<GridGeometry, SourceGridFeature['properties']> {
  if (!isRecord(value) || value.type !== 'FeatureCollection' || !Array.isArray(value.features)) {
    throw new Error('Invalid distribution grid GeoJSON');
  }
  if (!value.features.every(isSourceGridFeature)) {
    throw new Error('Distribution grid GeoJSON contains an invalid feature');
  }
  return {
    type: 'FeatureCollection',
    features: value.features,
  };
}

export function normalizeGridId(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const numeric = Number(raw);
  return Number.isFinite(numeric) ? String(numeric) : raw;
}

export function isSensitiveSpecies(iucn: string | null | undefined): boolean {
  const status = String(iucn || '').trim().toUpperCase();
  return status === 'EN'
    || status === 'CR'
    || status === 'ENDANGERED'
    || status === 'CRITICALLY ENDANGERED';
}

export function isInatThreatened(observation: InatObservation): boolean {
  return String(observation.taxon?.threatened ?? observation.threatened).toLowerCase() === 'true';
}

export function isInatObscured(observation: InatObservation): boolean {
  return observation.obscured === true
    || observation.geoprivacy?.toLowerCase() === 'obscured'
    || observation.taxon_geoprivacy?.toLowerCase() === 'obscured';
}

export function getSpeciesDistributionKey(species: GridSpeciesSelection): string {
  return [
    species.taxa_group,
    species.taxa_id,
    species.inat_id ?? '',
    species.scientific_name,
  ].join('|');
}

export function isDistributionGridReadyForSpecies(
  species: GridSpeciesSelection,
  state: SpeciesDistributionGridState,
): state is Extract<SpeciesDistributionGridState, { status: 'ready' }> {
  return !isSensitiveSpecies(species.iucn)
    && state.status === 'ready'
    && state.speciesKey === getSpeciesDistributionKey(species);
}

function getInatPoint(observation: InatObservation): InatPoint | null {
  if (isInatObscured(observation)
    || isInatThreatened(observation)
    || Number(observation.positional_accuracy) > 1000
    || !observation.location) return null;

  const [latitude, longitude] = observation.location.split(',').map(Number);
  if (
    !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || latitude < -90
    || latitude > 90
    || longitude < -180
    || longitude > 180
  ) return null;

  return turf.point([longitude, latitude], observation) as InatPoint;
}

function getEbirdGridCounts(value: Record<string, number> | string | null | undefined): Record<string, number> {
  if (!value) return {};
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value) as unknown;
    } catch (error) {
      console.error('Unable to parse eBird grid counts:', error);
      return {};
    }
  }
  if (!isRecord(parsed)) return {};

  const counts: Record<string, number> = {};
  for (const [gridId, rawCount] of Object.entries(parsed)) {
    const normalizedId = normalizeGridId(gridId);
    const count = Number(rawCount);
    if (normalizedId && Number.isFinite(count) && count > 0) {
      counts[normalizedId] = (counts[normalizedId] || 0) + count;
    }
  }
  return counts;
}

export function aggregateDistributionGridWithDetails(
  grid: FeatureCollection<GridGeometry, SourceGridFeature['properties']>,
  observations: InatObservation[],
  bgisRecords: BgisGridRecord[],
  ebirdGridJson: Record<string, number> | string | null | undefined,
): DistributionGridAggregation {
  const inatPoints = observations.flatMap((observation) => {
    const point = getInatPoint(observation);
    return point ? [point] : [];
  });
  const bgisByGrid = new Map<string, BgisGridRecord>();
  for (const record of bgisRecords) {
    const gridId = normalizeGridId(record.no);
    if (gridId && Number.isFinite(record.count) && record.count > 0) {
      const current = bgisByGrid.get(gridId);
      if (current) {
        current.count += record.count;
        current.dataset.push(...record.dataset);
      } else {
        bgisByGrid.set(gridId, { ...record, dataset: [...record.dataset] });
      }
    }
  }
  const ebirdCounts = getEbirdGridCounts(ebirdGridJson);
  const features: DistributionGridFeature[] = [];
  const detailsByGrid: Record<string, DistributionGridDetails> = {};

  grid.features.forEach((sourceFeature, index) => {
    const sourceProperties = sourceFeature.properties || {};
    const gridId = normalizeGridId(sourceProperties.grid_no ?? sourceProperties.grid_id)
      || String(index + 1);
    const pointsInGrid = inatPoints.filter((point) => turf.booleanPointInPolygon(point, sourceFeature));
    const inatCount = pointsInGrid.length;
    const bgisRecord = bgisByGrid.get(gridId);
    const bgisCount = bgisRecord?.count || 0;
    const ebirdCount = ebirdCounts[gridId] || 0;
    const totalCount = inatCount + bgisCount + ebirdCount;

    if (totalCount === 0) return;
    features.push({
      type: 'Feature',
      geometry: sourceFeature.geometry,
      properties: {
        grid_id: gridId,
        grid_no: gridId,
        inatCount,
        bgisCount,
        ebirdCount,
        totalCount,
      },
    });
    detailsByGrid[gridId] = {
      observations: pointsInGrid.map((point) => point.properties),
      bgisDataset: bgisRecord?.dataset.map(({ datasetID, count }) => ({ datasetID, count })) || [],
    };
  });

  return {
    data: { type: 'FeatureCollection', features },
    detailsByGrid,
  };
}

export function aggregateDistributionGrid(
  grid: FeatureCollection<GridGeometry, SourceGridFeature['properties']>,
  observations: InatObservation[],
  bgisRecords: BgisGridRecord[],
  ebirdGridJson: Record<string, number> | string | null | undefined,
): DistributionGridCollection {
  return aggregateDistributionGridWithDetails(grid, observations, bgisRecords, ebirdGridJson).data;
}

// 統計各資料來源（iNaturalist、BGIS、eBird）各自涵蓋的網格數量
export function countDistributionGridsBySource(
  data: DistributionGridCollection,
): DistributionGridSourceCounts {
  let inat = 0;
  let bgis = 0;
  let ebird = 0;

  for (const feature of data.features) {
    if (feature.properties.inatCount > 0) inat += 1;
    if (feature.properties.bgisCount > 0) bgis += 1;
    if (feature.properties.ebirdCount > 0) ebird += 1;
  }

  return { inat, bgis, ebird };
}

// 依啟用的資料來源過濾網格，並重新計算各來源與總紀錄數
export function filterDistributionGridBySources(
  data: DistributionGridCollection,
  sources: DistributionGridSourceVisibility,
): DistributionGridCollection {
  if (sources.inat && sources.bgis && sources.ebird) {
    return data;
  }

  const features: DistributionGridFeature[] = [];
  for (const feature of data.features) {
    const inatCount = sources.inat ? feature.properties.inatCount : 0;
    const bgisCount = sources.bgis ? feature.properties.bgisCount : 0;
    const ebirdCount = sources.ebird ? feature.properties.ebirdCount : 0;
    const totalCount = inatCount + bgisCount + ebirdCount;
    if (totalCount === 0) continue;

    features.push({
      ...feature,
      properties: {
        ...feature.properties,
        inatCount,
        bgisCount,
        ebirdCount,
        totalCount,
      },
    });
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}
