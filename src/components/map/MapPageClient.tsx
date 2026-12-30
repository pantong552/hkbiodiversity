'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import Map, {
  type MapRef,
  Layer,
  NavigationControl,
  Popup,
  ScaleControl,
  Source,
  useControl,
} from 'react-map-gl/maplibre';
import {
  addProtocol,
  AttributionControl,
  type Map as MapLibreMap,
  Marker as MapLibreMarkerConstructor,
  type GeoJSONSource,
  type Marker as MapLibreMarker,
  type MapMouseEvent,
  type CalculateTileZoomFunction,
  type MapSourceDataEvent,
  type Source as MapLibreSource,
  type StyleSpecification,
} from 'maplibre-gl';
import type { FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson';
import mlcontour from 'maplibre-contour';
import proj4 from 'proj4';
import {
  AnimatePresence,
  motion,
  useDragControls,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { HexColorInput, HexColorPicker } from 'react-colorful';
import Image from 'next/image';
import Link from 'next/link';
import CustomDropdown from '@/components/ui/CustomDropdown';
import useOfflineRouting from '@/hooks/useOfflineRouting';
import { useWaypointSync } from '@/hooks/useWaypointSync';
import { useTrackSync } from '@/hooks/useTrackSync';
import { trailPointsToCoordinates, useTrailRecorder } from '@/hooks/useTrailRecorder';
import TrailRecorderCard from '@/components/map/TrailRecorderCard';
import LiveHeadingCompass, { formatCardinalDirection } from '@/components/map/LiveHeadingCompass';
import {
  buildCommercialGpx,
  buildPlaybackTimeline,
  deleteTrackSamples,
  getDefaultEstimatedSpeedConfig,
  interpolatePlaybackAtTime,
  loadEstimatedSpeedConfig,
  loadTrackSamples,
  sanitizeGpxFilename,
  saveEstimatedSpeedConfig,
  saveTrackSamples,
  type EstimatedSpeedConfig,
  type PlaybackFrame,
  type PlaybackTimeline,
  type TrackSamplePoint,
} from '@/utils/gpx';
import { sampleDemElevationsForCoordinates } from '@/utils/demElevation';
import { isMobileBackPopState } from '@/hooks/useMobileBackHandler';
import { Bug, Building2, Calendar, Camera, Check, ChevronDown, ChevronLeft, ChevronUp, CircleAlert, Eye, EyeOff, ExternalLink, Filter, Footprints, Info, Layers, Leaf, LoaderCircle, Lock, Map as MapIcon, MapPin, Mountain, Pause, Play, Plus, RefreshCw, RotateCcw, Route as RouteIcon, Search, Settings, Download, Sparkles, Square, Trash2, X } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useSpeciesPanel } from '@/context/SpeciesPanelContext';
import { BASEMAP_CATEGORIES, BASEMAPS } from '@/constants/basemaps';
import MapPageSidebar from '@/components/map/MapPageSidebar';
import MapNavRail, { type MapSidebarPanelId } from '@/components/map/MapNavRail';
import WaypointsSidebarPanel from '@/components/map/WaypointsSidebarPanel';
import TracksSidebarPanel from '@/components/map/TracksSidebarPanel';
import WeatherSidebarPanel, { type WeatherPanelTab } from '@/components/map/WeatherSidebarPanel';
import {
  WEATHER_INTERACTIVE_LAYER_IDS,
  WeatherMapLayers,
  WeatherStationMobileDrawer,
  WeatherTimelineFloatingDock,
} from '@/components/map/WeatherMapOverlay';
import { useHongKongWeather } from '@/hooks/useHongKongWeather';
import { useOfflineBasemap } from '@/hooks/useOfflineBasemap';
import { OfflineBasemapControl } from '@/components/map/OfflineBasemapControl';
import {
  ensurePmtilesProtocol,
  syncPmtilesSource,
} from '@/utils/offlineBasemapStore';
import { buildOfflineOsmBrightStyle } from '@/utils/offlineOsmBrightStyle';
import type { SelectedWeatherFeature } from '@/types/weather';
import CustomWaypointMarker, {
  type CustomWaypoint,
  WAYPOINT_COLOR_PRESETS,
} from '@/components/map/CustomWaypointMarker';
import WaypointActionMenu from '@/components/map/WaypointActionMenu';
import type { SuggestionItem } from '@/app/api/species/suggest/route';
import { useInaturalistPhoto } from '@/hooks/useInaturalistPhoto';
import {
  countDistributionGridsBySource,
  DEFAULT_DISTRIBUTION_GRID_SOURCE_VISIBILITY,
  type DistributionGridDetails,
  type DistributionGridSourceKey,
  type DistributionGridSourceVisibility,
  filterDistributionGridBySources,
  getSpeciesDistributionKey,
  isDistributionGridReadyForSpecies,
  isSensitiveSpecies,
  type SpeciesDistributionGridState,
} from '@/utils/speciesDistributionGrid';
import { loadSpeciesDistributionGrid } from '@/utils/speciesDistributionGridLoader';
import { BGIS_DATASETS } from '@/utils/bgis';
import { HABITAT_MIN_ZOOM, HABITAT_TYPES, type HabitatTypeId } from '@/constants/habitats';
import {
  getProtectedAreaName,
  PROTECTED_AREA_LAYERS,
  type ProtectedAreaLayerId,
} from '@/constants/protected-areas';
import 'maplibre-gl/dist/maplibre-gl.css';

const HONG_KONG_SEARCH_BOUNDS = {
  west: 113.75,
  south: 22.15,
  east: 114.52,
  north: 22.58,
};
const HONG_KONG_VIEW_INSET_KM = 10;
const HONG_KONG_KM_PER_LATITUDE_DEGREE = 111.32;
const HONG_KONG_VIEW_CENTER_LATITUDE = (
  (HONG_KONG_SEARCH_BOUNDS.south + HONG_KONG_SEARCH_BOUNDS.north) / 2
) * Math.PI / 180;
const HONG_KONG_VIEW_LONGITUDE_INSET = HONG_KONG_VIEW_INSET_KM
  / (HONG_KONG_KM_PER_LATITUDE_DEGREE * Math.cos(HONG_KONG_VIEW_CENTER_LATITUDE));
const HONG_KONG_VIEW_LATITUDE_INSET = HONG_KONG_VIEW_INSET_KM
  / HONG_KONG_KM_PER_LATITUDE_DEGREE;
const INITIAL_HONG_KONG_VIEW_BOUNDS = {
  west: HONG_KONG_SEARCH_BOUNDS.west + HONG_KONG_VIEW_LONGITUDE_INSET,
  south: HONG_KONG_SEARCH_BOUNDS.south + HONG_KONG_VIEW_LATITUDE_INSET,
  east: HONG_KONG_SEARCH_BOUNDS.east - HONG_KONG_VIEW_LONGITUDE_INSET,
  north: HONG_KONG_SEARCH_BOUNDS.north - HONG_KONG_VIEW_LATITUDE_INSET,
};
const INITIAL_VIEW_STATE = {
  bounds: [
    [INITIAL_HONG_KONG_VIEW_BOUNDS.west, INITIAL_HONG_KONG_VIEW_BOUNDS.south],
    [INITIAL_HONG_KONG_VIEW_BOUNDS.east, INITIAL_HONG_KONG_VIEW_BOUNDS.north],
  ] as [[number, number], [number, number]],
  fitBoundsOptions: { padding: 48 },
};
type SpeciesGridColorSeries = [string, string, string, string, string];

interface SelectedSpeciesGrid {
  species: SuggestionItem;
  speciesKey: string;
  colorIndex: number;
  color: string;
  visible: boolean;
  sources: DistributionGridSourceVisibility;
}

interface HoveredSpeciesGridSpecies {
  speciesKey: string;
  scientificName: string;
  color: string;
  inatCount: number;
  bgisCount: number;
  ebirdCount: number;
}

interface HoveredSpeciesGrid {
  gridId: string;
  species: HoveredSpeciesGridSpecies[];
  coordinates: RoutePoint;
}

function SpeciesLegendPhoto({ species, language }: { species: SuggestionItem; language: 'zh' | 'en' }) {
  const { imageUrl, isLoading } = useInaturalistPhoto(
    species.inat_id || undefined,
    'square',
    true,
    {
      scientificName: species.hkbih_scientific_name?.trim() || species.scientific_name,
      chineseName: species.common_name_chi,
      enabled: species.taxa_group === 'FAUNA',
    }
  );
  const [imgError, setImgError] = useState(false);

  if (imageUrl && !imgError) {
    return (
      <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-slate-100 bg-slate-100 shadow-sm">
        <Image
          src={imageUrl}
          alt={language === 'zh'
            ? `${species.common_name_chi || species.scientific_name} 照片`
            : `Photo of ${species.scientific_name}`}
          fill
          sizes="36px"
          unoptimized
          onError={() => setImgError(true)}
          className="object-cover"
        />
      </div>
    );
  }

  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-100 bg-emerald-50 text-emerald-600">
      {isLoading ? (
        <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : species.taxa_group === 'FLORA' ? (
        <Leaf className="h-4 w-4" aria-hidden="true" />
      ) : species.taxa_group === 'FUNGI' ? (
        <Sparkles className="h-4 w-4" aria-hidden="true" />
      ) : species.taxa_group === 'ALGAE' ? (
        <Leaf className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Bug className="h-4 w-4" aria-hidden="true" />
      )}
    </div>
  );
}

const SPECIES_GRID_COLOR_PRESETS = [
  '#10B981', '#0D9488', '#06B6D4', '#3B82F6', '#6366F1', '#8B5CF6',
  '#D946EF', '#EC4899', '#EF4444', '#F97316', '#F59E0B', '#84CC16',
];

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const normalizedSaturation = saturation / 100;
  const normalizedLightness = lightness / 100;
  const chroma = (1 - Math.abs(2 * normalizedLightness - 1)) * normalizedSaturation;
  const hueSegment = hue / 60;
  const secondary = chroma * (1 - Math.abs((hueSegment % 2) - 1));
  const match = normalizedLightness - chroma / 2;
  const [red, green, blue] = hueSegment < 1
    ? [chroma, secondary, 0]
    : hueSegment < 2
      ? [secondary, chroma, 0]
      : hueSegment < 3
        ? [0, chroma, secondary]
        : hueSegment < 4
          ? [0, secondary, chroma]
          : hueSegment < 5
            ? [secondary, 0, chroma]
            : [chroma, 0, secondary];
  const toHex = (channel: number) => Math.round((channel + match) * 255).toString(16).padStart(2, '0');
  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`;
}

function hexToHsl(hex: string): [number, number, number] {
  const red = Number.parseInt(hex.slice(1, 3), 16) / 255;
  const green = Number.parseInt(hex.slice(3, 5), 16) / 255;
  const blue = Number.parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  const lightness = (max + min) / 2;
  let hue = 0;

  if (delta !== 0) {
    if (max === red) hue = 60 * (((green - blue) / delta) % 6);
    else if (max === green) hue = 60 * ((blue - red) / delta + 2);
    else hue = 60 * ((red - green) / delta + 4);
  }
  if (hue < 0) hue += 360;

  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  return [hue, saturation * 100, lightness * 100];
}

function getSpeciesGridDefaultColor(colorIndex: number): string {
  const hue = (300 + colorIndex * 137.508) % 360;
  return hslToHex(hue, 65, 58);
}

function getSpeciesGridColorSeries(color: string): SpeciesGridColorSeries {
  const [hue, saturation, lightness] = hexToHsl(color);
  return [
    hslToHex(hue, saturation, lightness + (100 - lightness) * 0.45),
    hslToHex(hue, saturation, lightness + (100 - lightness) * 0.22),
    color,
    hslToHex(hue, saturation, lightness * 0.78),
    hslToHex(hue, saturation, lightness * 0.55),
  ];
}
// EPSG:2326 Hong Kong 1980 Grid System, including its WGS 84 datum shift.
const WGS84_PROJECTION = '+proj=longlat +datum=WGS84 +no_defs +type=crs';
const HK1980_PROJECTION = '+proj=tmerc +lat_0=22.3121333333333 +lon_0=114.178555555556 +k=1 +x_0=836694.05 +y_0=819069.8 +ellps=intl +towgs84=-162.619,-276.959,-161.764,-0.067753,2.243648,1.158828,-1.094246 +units=m +no_defs +type=crs';
const ROUTE_DIRECTION_IMAGE_ID = 'route-direction-arrow';
function getInatPhotoUrl(url: string): string {
  const squareUrl = url
    .replace('/medium.', '/square.')
    .replace('/large.', '/square.')
    .replace('/small.', '/square.');
  if (squareUrl.includes('inaturalist-open-data.s3.amazonaws.com/')) {
    return squareUrl.replace('https://inaturalist-open-data.s3.amazonaws.com/', '/inat-s3/');
  }
  if (squareUrl.includes('static.inaturalist.org/')) {
    return squareUrl.replace('https://static.inaturalist.org/', '/inat-static/');
  }
  if (squareUrl.includes('uploads.inaturalist.org/')) {
    return squareUrl.replace('https://uploads.inaturalist.org/', '/inat-uploads/');
  }
  return squareUrl;
}
const habitatFeatureKeyCache = new WeakMap<object, string>();
const PROTECTED_AREA_CORNER_RADIUS_METERS = 60;
const PROTECTED_AREA_CORNER_MAX_EDGE_RATIO = 0.35;
const PROTECTED_AREA_CORNER_MIN_TURN_RADIANS = Math.PI / 18;
const PROTECTED_AREA_CORNER_CURVE_SEGMENTS = 6;
type ProtectedAreaGeometry = Polygon | MultiPolygon;
type ProtectedAreaCollection = FeatureCollection<ProtectedAreaGeometry>;

function projectToHk1980(longitude: number, latitude: number) {
  const [easting, northing] = proj4(WGS84_PROJECTION, HK1980_PROJECTION, [longitude, latitude]);
  return { easting, northing };
}

function formatMapCoordinates(
  longitude: number,
  latitude: number,
  coordinateSystem: 'wgs84' | 'hk1980',
) {
  if (coordinateSystem === 'hk1980') {
    const { easting, northing } = projectToHk1980(longitude, latitude);
    return `E ${Math.round(easting).toLocaleString('en-US')}, N ${Math.round(northing).toLocaleString('en-US')}`;
  }

  return `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
}

function formatLiveCoordinates(
  coordinates: { longitude: number; latitude: number; accuracy: number } | null,
  coordinateSystem: 'wgs84' | 'hk1980',
) {
  if (!coordinates) return '--';

  return formatMapCoordinates(coordinates.longitude, coordinates.latitude, coordinateSystem);
}

function CursorCoordinatesControl({
  language,
  coordinateSystem,
  onCoordinateSystemChange,
  mapRef,
  mapReady,
}: {
  language: 'zh' | 'en';
  coordinateSystem: 'wgs84' | 'hk1980';
  onCoordinateSystemChange: (coordinateSystem: 'wgs84' | 'hk1980') => void;
  mapRef: { current: MapRef | null };
  mapReady: boolean;
}) {
  const [cursorCoordinates, setCursorCoordinates] = useState<{ longitude: number; latitude: number } | null>(null);
  const [controlContainer, setControlContainer] = useState<HTMLDivElement | null>(null);
  useControl(() => {
    let container: HTMLDivElement;
    return {
      onAdd() {
        container = document.createElement('div');
        container.className = 'maplibregl-ctrl maplibregl-ctrl-cursor-coordinates';
        setControlContainer(container);
        return container;
      },
      onRemove() {
        container.remove();
        setControlContainer(null);
      },
    };
  }, { position: 'bottom-left' });

  useEffect(() => {
    const map = mapReady ? mapRef.current?.getMap() : null;
    if (!map) return;

    const updateCoordinates = (event: MapMouseEvent) => {
      setCursorCoordinates({ longitude: event.lngLat.lng, latitude: event.lngLat.lat });
    };
    const clearCoordinates = () => setCursorCoordinates(null);
    map.on('mousemove', updateCoordinates);
    map.on('mouseleave', clearCoordinates);
    return () => {
      map.off('mousemove', updateCoordinates);
      map.off('mouseleave', clearCoordinates);
    };
  }, [mapReady, mapRef]);

  useEffect(() => {
    const controlGroup = controlContainer?.parentElement;
    const scaleControl = controlGroup?.querySelector<HTMLElement>('.maplibregl-ctrl-scale');
    if (!controlContainer || !controlGroup || !scaleControl) return;

    controlGroup.insertBefore(controlContainer, scaleControl);
  }, [controlContainer]);

  return controlContainer ? createPortal(
    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white/95 px-2 py-1 text-slate-700 shadow-lg backdrop-blur">
      <div
        role="group"
        aria-label={language === 'zh' ? '座標系統' : 'Coordinate system'}
        className="flex shrink-0 items-center rounded-md bg-slate-100 p-0.5"
      >
        {(['wgs84', 'hk1980'] as const).map((system) => (
          <button
            key={system}
            type="button"
            aria-pressed={coordinateSystem === system}
            onClick={() => onCoordinateSystemChange(system)}
            className={`rounded px-1.5 py-0.5 text-[9px] font-bold leading-none transition ${coordinateSystem === system ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'
              }`}
          >
            {system === 'wgs84' ? 'WGS84' : 'HK1980'}
          </button>
        ))}
      </div>
      <span className="whitespace-nowrap text-[10px] leading-4 text-slate-800">
        {cursorCoordinates
          ? formatMapCoordinates(cursorCoordinates.longitude, cursorCoordinates.latitude, coordinateSystem)
          : '--'}
      </span>
    </div>,
    controlContainer,
  ) : null;
}

function getHabitatFeatureKey(feature: FeatureCollection['features'][number]) {
  const cachedKey = habitatFeatureKeyCache.get(feature);
  if (cachedKey) return cachedKey;

  let key: string;
  if (feature.id !== undefined) {
    key = `id:${feature.id}`;
  } else {
    const properties = feature.properties;
    const idProperty = ['OBJECTID', 'FID', 'fid', 'id', 'ID'].find((propertyName) => {
      const value = properties?.[propertyName];
      return typeof value === 'string' || typeof value === 'number';
    });
    const idValue = idProperty ? properties?.[idProperty] : undefined;
    key = idProperty
      ? `property:${idProperty}:${idValue}`
      : `feature:${JSON.stringify([feature.geometry, properties])}`;
  }

  habitatFeatureKeyCache.set(feature, key);
  return key;
}

function isProtectedAreaFeatureCollection(value: unknown): value is ProtectedAreaCollection {
  return typeof value === 'object'
    && value !== null
    && 'type' in value
    && value.type === 'FeatureCollection'
    && 'features' in value
    && Array.isArray(value.features)
    && value.features.every((feature) => (
      typeof feature === 'object'
      && feature !== null
      && 'type' in feature
      && feature.type === 'Feature'
      && 'geometry' in feature
      && typeof feature.geometry === 'object'
      && feature.geometry !== null
      && 'type' in feature.geometry
      && (feature.geometry.type === 'Polygon' || feature.geometry.type === 'MultiPolygon')
    ));
}

function interpolatePosition(start: Position, end: Position, fraction: number): Position {
  return start.map((coordinate, index) => (
    coordinate + ((end[index] ?? coordinate) - coordinate) * fraction
  ));
}

function getQuadraticCurvePosition(
  start: Position,
  corner: Position,
  end: Position,
  fraction: number,
): Position {
  const startWeight = (1 - fraction) ** 2;
  const cornerWeight = 2 * (1 - fraction) * fraction;
  const endWeight = fraction ** 2;
  return start.map((coordinate, index) => (
    coordinate * startWeight
    + (corner[index] ?? coordinate) * cornerWeight
    + (end[index] ?? coordinate) * endWeight
  ));
}

function smoothProtectedAreaRing(coordinates: Position[]): Position[] {
  const firstPosition = coordinates[0];
  const lastPosition = coordinates.at(-1);
  const isClosed = firstPosition !== undefined
    && lastPosition !== undefined
    && firstPosition[0] === lastPosition[0]
    && firstPosition[1] === lastPosition[1];
  const ring = isClosed ? coordinates.slice(0, -1) : coordinates;
  if (ring.length < 3) return coordinates;

  const projectedRing = ring.map((position) => projectToHk1980(position[0], position[1]));
  const smoothedRing: Position[] = [];
  for (let index = 0; index < ring.length; index += 1) {
    const previousIndex = (index + ring.length - 1) % ring.length;
    const nextIndex = (index + 1) % ring.length;
    const previous = ring[previousIndex];
    const corner = ring[index];
    const next = ring[nextIndex];
    const previousProjected = projectedRing[previousIndex];
    const cornerProjected = projectedRing[index];
    const nextProjected = projectedRing[nextIndex];
    const incomingX = cornerProjected.easting - previousProjected.easting;
    const incomingY = cornerProjected.northing - previousProjected.northing;
    const outgoingX = nextProjected.easting - cornerProjected.easting;
    const outgoingY = nextProjected.northing - cornerProjected.northing;
    const incomingLength = Math.hypot(incomingX, incomingY);
    const outgoingLength = Math.hypot(outgoingX, outgoingY);
    if (incomingLength === 0 || outgoingLength === 0) {
      smoothedRing.push(corner);
      continue;
    }

    const cosine = (
      incomingX * outgoingX + incomingY * outgoingY
    ) / (incomingLength * outgoingLength);
    const turnAngle = Math.acos(Math.max(-1, Math.min(1, cosine)));
    if (
      turnAngle < PROTECTED_AREA_CORNER_MIN_TURN_RADIANS
      || turnAngle > Math.PI - PROTECTED_AREA_CORNER_MIN_TURN_RADIANS
    ) {
      smoothedRing.push(corner);
      continue;
    }

    const cornerCut = Math.min(
      PROTECTED_AREA_CORNER_RADIUS_METERS,
      incomingLength * PROTECTED_AREA_CORNER_MAX_EDGE_RATIO,
      outgoingLength * PROTECTED_AREA_CORNER_MAX_EDGE_RATIO,
    );
    if (cornerCut < 0.1) {
      smoothedRing.push(corner);
      continue;
    }

    const curveStart = interpolatePosition(corner, previous, cornerCut / incomingLength);
    const curveEnd = interpolatePosition(corner, next, cornerCut / outgoingLength);
    for (let segment = 0; segment <= PROTECTED_AREA_CORNER_CURVE_SEGMENTS; segment += 1) {
      smoothedRing.push(getQuadraticCurvePosition(
        curveStart,
        corner,
        curveEnd,
        segment / PROTECTED_AREA_CORNER_CURVE_SEGMENTS,
      ));
    }
  }

  if (smoothedRing.length < 3) return coordinates;
  return [...smoothedRing, [...smoothedRing[0]]];
}

function smoothProtectedAreaCollection(
  collection: ProtectedAreaCollection,
): ProtectedAreaCollection {
  return {
    ...collection,
    features: collection.features.map((feature, index) => {
      const { geometry } = feature;
      const properties = {
        ...(feature.properties ?? {}),
        __featureIndex: index,
      };
      if (geometry.type === 'Polygon') {
        return {
          ...feature,
          properties,
          geometry: {
            ...geometry,
            coordinates: geometry.coordinates.map(smoothProtectedAreaRing),
          },
        };
      }

      return {
        ...feature,
        properties,
        geometry: {
          ...geometry,
          coordinates: geometry.coordinates.map((polygon) => (
            polygon.map(smoothProtectedAreaRing)
          )),
        },
      };
    }),
  };
}

function ensureRouteDirectionImage(map: MapLibreMap) {
  if (map.hasImage(ROUTE_DIRECTION_IMAGE_ID)) return;

  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 24;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create route direction arrow image');

  context.beginPath();
  context.moveTo(11, 10);
  context.lineTo(19, 10);
  context.lineTo(19, 5);
  context.lineTo(30, 12);
  context.lineTo(19, 19);
  context.lineTo(19, 14);
  context.lineTo(11, 14);
  context.closePath();
  context.lineJoin = 'round';
  context.strokeStyle = 'rgba(15, 23, 42, 0.65)';
  context.lineWidth = 2;
  context.stroke();
  context.fillStyle = '#ffffff';
  context.fill();

  map.addImage(
    ROUTE_DIRECTION_IMAGE_ID,
    context.getImageData(0, 0, canvas.width, canvas.height),
    { pixelRatio: 2 },
  );
}

/**
 * 依路線顏色與編號動態產生「圓點／膠囊 + 數字」合為一體的 2x Retina sprite。
 * 直接繪製在同一張圖片上可避免 MapLibre symbol layer 先畫全部 icon 再畫全部 text 所造成的數字穿透疊字問題。
 */
function getRouteWaypointBadgeImageId(color: string, label: string): string {
  const safeColor = color.replace(/[^a-zA-Z0-9]/g, '');
  return `route-wp-num-${safeColor}-${label}`;
}

function ensureRouteWaypointNumberImages(map: MapLibreMap, color: string, count: number) {
  if (count <= 0) return;
  const pixelRatio = 2;
  const pad = 2;
  const safeColor = color.replace(/[^a-zA-Z0-9]/g, '');

  for (let i = 1; i <= count; i += 1) {
    const label = String(i);
    const id = `route-wp-num-${safeColor}-${label}`;
    if (map.hasImage(id)) continue;

    const widthCss = label.length >= 4 ? 30 : label.length === 3 ? 25 : 20;
    const heightCss = 20;
    const canvasW = (widthCss + pad * 2) * pixelRatio;
    const canvasH = (heightCss + pad * 2) * pixelRatio;
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    const strokeW = 1.5 * pixelRatio;
    const x = pad * pixelRatio + strokeW / 2;
    const y = pad * pixelRatio + strokeW / 2;
    const w = widthCss * pixelRatio - strokeW;
    const h = heightCss * pixelRatio - strokeW;
    const r = h / 2;

    // 柔和陰影
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.45)';
    ctx.shadowBlur = 2.5 * pixelRatio;
    ctx.shadowOffsetY = 0.8 * pixelRatio;

    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();

    // 白色外框 + 微細深色環邊（還原 border-[1.5px] border-white ring-1 ring-slate-900/20）
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.lineWidth = strokeW;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.beginPath();
    ctx.roundRect(
      x - strokeW * 0.5,
      y - strokeW * 0.5,
      w + strokeW,
      h + strokeW,
      (h + strokeW) / 2,
    );
    ctx.lineWidth = 0.75 * pixelRatio;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.stroke();

    // 清晰置中編號文字（與底圖同一層繪製，確保重疊時遮擋順序正確、絕不疊字）
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${9 * pixelRatio}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, canvasW / 2, canvasH / 2 + 0.5 * pixelRatio);

    map.addImage(id, ctx.getImageData(0, 0, canvasW, canvasH), { pixelRatio });
  }
}
const DEFAULT_BASEMAP_ID = 'openmaptiles-bright';
const BASEMAP_PREVIEW_TILE_ZOOM = 13;
const BASEMAP_PREVIEW_TILE_X = 6694;
const BASEMAP_PREVIEW_TILE_Y = 3574;
const BASEMAP_PREVIEW_TILE_COUNT = 2 ** BASEMAP_PREVIEW_TILE_ZOOM;
const BASEMAP_PREVIEW_CENTER: [number, number] = [
  ((BASEMAP_PREVIEW_TILE_X + 0.5) / BASEMAP_PREVIEW_TILE_COUNT) * 360 - 180,
  Math.atan(Math.sinh(Math.PI * (1 - 2 * (BASEMAP_PREVIEW_TILE_Y + 0.5) / BASEMAP_PREVIEW_TILE_COUNT)))
  * 180 / Math.PI,
];

function getBasemapPreviewZoom(width: number) {
  return Math.log2(width * BASEMAP_PREVIEW_TILE_COUNT / 512);
}

const CONTOUR_THRESHOLDS: Record<number, [number, number]> = {
  10: [100, 500],
  11: [100, 500],
  12: [50, 200],
  13: [50, 200],
  14: [20, 100],
  15: [10, 50],
};
const MAP_ICON_BUTTON_CLASS = 'pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/80 bg-white text-slate-700 shadow-lg transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500';

function ZoomRequirementNotice({
  id,
  language,
  message,
  ariaLabel,
  icon = 'warning',
  wide = false,
}: {
  id: string;
  language: 'zh' | 'en';
  message: string;
  ariaLabel?: string;
  icon?: 'info' | 'warning';
  wide?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const isTooltipVisible = isOpen || isHovered || isFocused;

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setIsHovered(false);
    }, 120);
  }, [cancelClose]);

  const closeTooltip = useCallback(() => {
    cancelClose();
    setIsOpen(false);
    setIsHovered(false);
    setIsFocused(false);
  }, [cancelClose]);

  useEffect(() => {
    if (!isTooltipVisible) return;

    const updatePosition = () => {
      const bounds = triggerRef.current?.getBoundingClientRect();
      if (!bounds) return;
      const noticeWidth = wide ? 320 : 224;
      const noticeHeight = wide ? 240 : 80;
      setPosition({
        left: Math.max(8, Math.min(bounds.left, window.innerWidth - noticeWidth - 8)),
        top: Math.max(8, Math.min(bounds.bottom, window.innerHeight - noticeHeight - 8)),
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isTooltipVisible, wide]);

  // 點擊按鈕與 tooltip 以外的其他元素，或按下 Escape 時自動關閉 tooltip
  useEffect(() => {
    if (!isTooltipVisible) return;

    const handlePointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || tooltipRef.current?.contains(target)) {
        return;
      }
      closeTooltip();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeTooltip();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isTooltipVisible, closeTooltip]);

  useEffect(() => () => {
    cancelClose();
  }, [cancelClose]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel ?? (language === 'zh' ? '縮放提示' : 'Zoom requirement')}
        aria-expanded={isTooltipVisible}
        aria-controls={id}
        aria-describedby={isTooltipVisible ? id : undefined}
        onClick={() => {
          if (isOpen) {
            closeTooltip();
          } else {
            cancelClose();
            setIsOpen(true);
          }
        }}
        onPointerEnter={() => {
          cancelClose();
          setIsHovered(true);
        }}
        onPointerLeave={scheduleClose}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') closeTooltip();
        }}
        className={`inline-flex shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${icon === 'info' ? 'h-5 w-5' : 'h-4 w-4'
          }`}
      >
        {icon === 'info'
          ? <Info aria-hidden="true" className="h-3.5 w-3.5" />
          : <CircleAlert aria-hidden="true" className="h-4 w-4" />}
      </button>
      {position && createPortal(
        <AnimatePresence>
          {isTooltipVisible && (
            <motion.span
              ref={tooltipRef}
              id={id}
              role="tooltip"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.96 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.96 }}
              transition={{ duration: prefersReducedMotion ? 0.08 : 0.16, ease: 'easeOut' }}
              onPointerEnter={() => {
                cancelClose();
                setIsHovered(true);
              }}
              onPointerLeave={scheduleClose}
              style={{
                position: 'fixed',
                left: position.left,
                top: position.top,
                zIndex: 10000,
                transformOrigin: 'top left',
                maxHeight: wide ? 'calc(100dvh - 1rem)' : undefined,
                overflowY: wide ? 'auto' : undefined,
              }}
              className={`${wide ? 'w-80 leading-relaxed' : 'w-56'} max-w-[calc(100vw-1rem)] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 shadow-lg`}
            >
              {message}
            </motion.span>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}

const DEM_SOURCES = {
  mapterhorn: {
    name: { zh: 'Mapterhorn', en: 'Mapterhorn' },
    url: 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',
    maxzoom: 12,
    tileSize: 512,
    attribution: 'Elevation data © Mapterhorn',
  },
  awsTerrain: {
    name: { zh: 'Mapzen', en: 'Mapzen' },
    url: '/api/map/dem/aws/{z}/{x}/{y}.png',
    maxzoom: 15,
    tileSize: 256,
    attribution: '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">AWS Terrain Tiles (Mapzen)</a> | SRTM and GMTED2010 data courtesy of USGS | <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Data source attributions</a>',
  },
} as const;
type DemSourceId = keyof typeof DEM_SOURCES;
const HK_DEM_PMTILES_URL =
  process.env.NEXT_PUBLIC_HK_DEM_PMTILES_URL || 'https://tiles.hkbiodiversity.org/hk_dem_2020.pmtiles';
const HK_CONTOURS_PMTILES_URL =
  process.env.NEXT_PUBLIC_HK_CONTOURS_PMTILES_URL || 'https://tiles.hkbiodiversity.org/hk_contours_2020.pmtiles';
const HILLSHADE_SOURCES = {
  ...DEM_SOURCES,
  arcgisWorldHillshade: {
    name: { zh: 'ArcGIS World Hillshade', en: 'ArcGIS World Hillshade' },
    url: 'https://services.arcgisonline.com/arcgis/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}',
    maxzoom: 16,
    attribution: '<a href="https://www.esri.com/" target="_blank" rel="noopener">© Esri</a> | Sources: Esri, Vantor, Airbus DS, USGS, NGA, NASA, CGIAR, N Robinson, NCEAS, NLS, OS, NMA, Geodatastyrelsen, Rijkswaterstaat, GSA, Geoland, FEMA, Intermap, and the GIS user community',
  },
  ceddLidar2020: {
    name: { zh: 'CEDD LiDAR 2020 (香港)', en: 'CEDD LiDAR 2020 (HK)' },
    pmtilesPath: HK_DEM_PMTILES_URL,
    maxzoom: 15,
    tileSize: 512,
    attribution: '© CEDD (HKSAR) 2020 LiDAR DTM',
  },
} as const;
type HillshadeSourceId = keyof typeof HILLSHADE_SOURCES;
const PMTILES_CONTOUR_SOURCES = {
  ceddLidar2020Contour10m: {
    name: { zh: 'CEDD LiDAR 2020 · 10m', en: 'CEDD LiDAR 2020 · 10m' },
    pmtilesPath: HK_CONTOURS_PMTILES_URL,
    maxzoom: 14,
    attribution: '© CEDD (HKSAR) 2020 LiDAR DTM',
  },
} as const;
type PmtilesContourSourceId = keyof typeof PMTILES_CONTOUR_SOURCES;
const CONTOUR_SOURCES = {
  ...DEM_SOURCES,
  ...PMTILES_CONTOUR_SOURCES,
} as const;
type ContourSourceId = keyof typeof CONTOUR_SOURCES;
const THREE_D_TERRAIN_SOURCES = {
  ...DEM_SOURCES,
  ceddLidar2020: HILLSHADE_SOURCES.ceddLidar2020,
} as const;
type ThreeDTerrainSourceId = keyof typeof THREE_D_TERRAIN_SOURCES;
const ELEVATION_DEM_MODELS = {
  ceddLidar2020: {
    name: { zh: 'CEDD LiDAR', en: 'CEDD LiDAR' },
    pmtilesUrl: HK_DEM_PMTILES_URL,
    maxzoom: 15,
    tileSize: 512,
  },
  ...DEM_SOURCES,
} as const;
type ElevationDemModelId = keyof typeof ELEVATION_DEM_MODELS;
function toPmtilesProtocolUrl(pathOrUrl: string) {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return `pmtiles://${pathOrUrl}`;
  }
  if (typeof window !== 'undefined') {
    return `pmtiles://${window.location.origin}${pathOrUrl}`;
  }
  return `pmtiles://${pathOrUrl}`;
}
const ARCGIS_HILLSHADE_PROTOCOL = 'arcgis-hillshade';
const ARCGIS_HILLSHADE_TILE_URL = HILLSHADE_SOURCES.arcgisWorldHillshade.url;
const LIBERTY_BUILDING_SOURCE_ID = 'liberty-buildings';
type RoutePoint = [number, number];
type RouteCoordinate = [number, number] | [number, number, number];
type LocationSearchResult = {
  id: string;
  name: string;
  address: string;
  coordinates: RoutePoint;
};
type WaypointMenuState =
  | { type: 'waypoint'; index: number; x: number; y: number }
  | { type: 'location'; id: string; x: number; y: number };
type PlannedRoute = {
  id: string;
  name: string;
  color: string;
  enabled: boolean;
  allowPrivateRoads: boolean;
  profile: 'foot' | 'bike';
  anchors: RoutePoint[];
  routedAnchors: RoutePoint[];
  coordinates: RouteCoordinate[];
  busy: boolean;
  error: string | null;
  useOfflineRouting: boolean;
  createdAt: number;
};
const CUSTOM_WAYPOINTS_STORAGE_KEY = 'hk-biodiversity-map-waypoints-v1';
const ROUTE_COLORS = WAYPOINT_COLOR_PRESETS.map((preset) => preset.hex);
const LOT_LAYER_MIN_ZOOM = 16;
const GLA_LAYER_MIN_ZOOM = 16;
function getStringProperty(properties: Record<string, unknown>, key: string) {
  const value = properties[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isHongKongLabel(value: string | null) {
  return value !== null && (value.includes('Hong Kong') || value.includes('香港'));
}

function parseLocationSearchResults(data: unknown): LocationSearchResult[] {
  if (!isRecord(data) || !Array.isArray(data.features)) {
    throw new Error('Invalid location search response');
  }

  const results: LocationSearchResult[] = [];
  const seenIds = new Set<string>();

  data.features.forEach((feature) => {
    if (!isRecord(feature) || !isRecord(feature.geometry) || !Array.isArray(feature.geometry.coordinates)) return;
    if (!isRecord(feature.properties)) return;

    const [longitude, latitude] = feature.geometry.coordinates;
    if (
      typeof longitude !== 'number'
      || typeof latitude !== 'number'
      || longitude < HONG_KONG_SEARCH_BOUNDS.west
      || longitude > HONG_KONG_SEARCH_BOUNDS.east
      || latitude < HONG_KONG_SEARCH_BOUNDS.south
      || latitude > HONG_KONG_SEARCH_BOUNDS.north
    ) return;

    const properties = feature.properties;
    const countryCode = getStringProperty(properties, 'countrycode')?.toUpperCase();
    const country = getStringProperty(properties, 'country');
    const city = getStringProperty(properties, 'city');
    const state = getStringProperty(properties, 'state');
    const isHongKong = countryCode === 'HK'
      || isHongKongLabel(country)
      || isHongKongLabel(city)
      || isHongKongLabel(state);
    if (!isHongKong) return;

    const name = getStringProperty(properties, 'name')
      ?? getStringProperty(properties, 'street')
      ?? getStringProperty(properties, 'locality');
    if (!name) return;

    const address = [
      getStringProperty(properties, 'street'),
      getStringProperty(properties, 'district'),
      getStringProperty(properties, 'city'),
      getStringProperty(properties, 'county'),
      getStringProperty(properties, 'state'),
      country === 'China' ? null : country,
    ].filter((part, index, parts): part is string => Boolean(part) && part !== name && parts.indexOf(part) === index)
      .join(' · ');
    const osmType = getStringProperty(properties, 'osm_type') ?? 'location';
    const osmId = properties.osm_id;
    const id = osmId !== undefined && osmId !== null
      ? `${osmType}-${String(osmId)}`
      : `${name}-${longitude}-${latitude}`;
    if (seenIds.has(id)) return;
    seenIds.add(id);

    results.push({ id, name, address, coordinates: [longitude, latitude] });
  });

  return results;
}

function getRouteColor(route: Pick<PlannedRoute, 'color'>, index: number) {
  return route.color || ROUTE_COLORS[index % ROUTE_COLORS.length];
}

function getRouteErrorMessage(error: string, language: 'zh' | 'en') {
  if (language === 'en') return error;

  const normalizedError = error.toLowerCase();
  if (
    normalizedError.includes('no offline route connects these waypoints')
    || normalizedError.includes('connection between locations not found')
    || normalizedError.includes('connectionnotfoundexception')
  ) {
    return '找不到途經點之間可通行的路線。';
  }
  return '路線計算失敗，請檢查途經點或稍後再試。';
}

function closestRouteSegment(
  point: RoutePoint,
  route: RouteCoordinate[],
): { point: RoutePoint; segmentIndex: number } {
  if (route.length === 0) return { point, segmentIndex: 0 };
  const latitudeScale = Math.cos((point[1] * Math.PI) / 180);
  if (route.length === 1) return { point: [route[0][0], route[0][1]], segmentIndex: 0 };
  let closest: RoutePoint = [route[0][0], route[0][1]];
  let closestSegmentIndex = 0;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < route.length - 1; index++) {
    const start = route[index];
    const end = route[index + 1];
    const startX = (start[0] - point[0]) * latitudeScale;
    const startY = start[1] - point[1];
    const segmentX = (end[0] - start[0]) * latitudeScale;
    const segmentY = end[1] - start[1];
    const segmentLengthSquared = segmentX * segmentX + segmentY * segmentY;
    const fraction = segmentLengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, -(startX * segmentX + startY * segmentY) / segmentLengthSquared));
    const candidate: RoutePoint = [
      start[0] + (end[0] - start[0]) * fraction,
      start[1] + (end[1] - start[1]) * fraction,
    ];
    const dx = (candidate[0] - point[0]) * latitudeScale;
    const dy = candidate[1] - point[1];
    const distance = dx * dx + dy * dy;
    if (distance < closestDistance) {
      closest = candidate;
      closestSegmentIndex = index;
      closestDistance = distance;
    }
  }
  return { point: closest, segmentIndex: closestSegmentIndex };
}

function closestRoutePoint(point: RoutePoint, route: RouteCoordinate[]): RoutePoint {
  return closestRouteSegment(point, route).point;
}

function haveSameRoutePoints(first: RoutePoint[], second: RoutePoint[]): boolean {
  return first.length === second.length
    && first.every((point, index) => {
      const other = second[index];
      return other !== undefined && point[0] === other[0] && point[1] === other[1];
    });
}

function closestRouteIndex(point: RoutePoint, route: ReadonlyArray<ReadonlyArray<number>>): number {
  let closestIndex = 0;
  let closestDistance = Number.POSITIVE_INFINITY;
  const latitudeScale = Math.cos((point[1] * Math.PI) / 180);
  route.forEach((candidate, index) => {
    const dx = (candidate[0] - point[0]) * latitudeScale;
    const dy = candidate[1] - point[1];
    const distance = dx * dx + dy * dy;
    if (distance < closestDistance) {
      closestDistance = distance;
      closestIndex = index;
    }
  });
  return closestIndex;
}

function getRouteInsertionIndex(
  point: RoutePoint,
  anchors: RoutePoint[],
  coordinates: RouteCoordinate[],
  knownSegmentIndex?: number,
) {
  if (coordinates.length === anchors.length && knownSegmentIndex !== undefined) {
    return Math.min(anchors.length, Math.max(1, knownSegmentIndex + 1));
  }
  const routeSegmentIndex = knownSegmentIndex !== undefined
    ? knownSegmentIndex
    : closestRouteSegment(point, coordinates).segmentIndex;
  // 若為原始 1:1 點列，直接依最近線段索引回傳，避免平行／折返路段誤吸到較近的頂點
  if (coordinates.length === anchors.length) {
    return Math.min(anchors.length, Math.max(1, routeSegmentIndex + 1));
  }
  // 尋路折線情況：依序（單調遞增）找每個 anchor 對應的座標索引
  const anchorRouteIndices: number[] = [];
  let searchFrom = 0;
  for (let i = 0; i < anchors.length; i++) {
    const anchor = anchors[i];
    const latScale = Math.cos((anchor[1] * Math.PI) / 180);
    let bestIdx = searchFrom;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let j = searchFrom; j < coordinates.length; j++) {
      const dx = (coordinates[j][0] - anchor[0]) * latScale;
      const dy = coordinates[j][1] - anchor[1];
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = j;
      }
    }
    anchorRouteIndices.push(bestIdx);
    searchFrom = bestIdx;
  }
  for (let index = 0; index < anchorRouteIndices.length - 1; index++) {
    const startIndex = anchorRouteIndices[index];
    const endIndex = anchorRouteIndices[index + 1];
    if (routeSegmentIndex >= startIndex && routeSegmentIndex < endIndex) return index + 1;
  }
  return anchors.length;
}

function getSegmentDistanceMeters(start: RoutePoint, end: RoutePoint) {
  const radians = Math.PI / 180;
  const lat1 = start[1] * radians;
  const lat2 = end[1] * radians;
  const deltaLat = (end[1] - start[1]) * radians;
  const deltaLon = (end[0] - start[0]) * radians;
  const a = Math.sin(deltaLat / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return 6371008.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function interpolateRouteElevation(coordinates: number[][], segmentEndIndex: number, fraction: number) {
  const previous = coordinates[Math.max(0, segmentEndIndex - 2)][2] ?? 0;
  const start = coordinates[segmentEndIndex - 1][2] ?? 0;
  const end = coordinates[segmentEndIndex][2] ?? 0;
  const next = coordinates[Math.min(coordinates.length - 1, segmentEndIndex + 1)][2] ?? 0;
  const fractionSquared = fraction * fraction;
  const fractionCubed = fractionSquared * fraction;
  const elevation = 0.5 * (
    2 * start
    + (-previous + end) * fraction
    + (2 * previous - 5 * start + 4 * end - next) * fractionSquared
    + (-previous + 3 * start - 3 * end + next) * fractionCubed
  );
  return Math.max(Math.min(start, end), Math.min(Math.max(start, end), elevation));
}

function AnimatedMetric({
  value,
  format,
  className,
}: {
  value: number;
  format: (value: number) => string;
  className: string;
}) {
  const spring = useSpring(value, { stiffness: 110, damping: 24, mass: 0.7 });
  const display = useTransform(spring, format);
  useEffect(() => spring.set(value), [spring, value]);
  return <motion.span className={className}>{display}</motion.span>;
}

function RouteTabs({
  tabs,
  activeRouteId,
  language,
  onSelect,
}: {
  tabs: { id: string; name: string; color: string }[];
  activeRouteId: string;
  language: 'zh' | 'en';
  onSelect: (id: string) => void;
}) {
  return (
    <div role="tablist" aria-label={language === 'zh' ? '路線' : 'Routes'} className="flex min-w-0 items-center gap-1.5 overflow-x-auto overscroll-y-none touch-pan-x">
      {tabs.map((tab) => <div key={tab.id} style={{ backgroundColor: activeRouteId === tab.id ? tab.color : `${tab.color}18`, color: activeRouteId === tab.id ? '#fff' : tab.color, borderColor: `${tab.color}55` }} className={`group inline-flex shrink-0 items-center rounded-lg border transition ${activeRouteId === tab.id ? 'shadow-sm' : 'hover:brightness-95'}`}>
        <button type="button" role="tab" aria-selected={activeRouteId === tab.id} onClick={() => onSelect(tab.id)} className="inline-flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs font-bold">
          {tab.name}
        </button>
      </div>)}
    </div>
  );
}

const ELEVATION_PLAYBACK_SPEED_STEPS = [1, 2, 5, 10, 20, 30, 60, 120] as const;

function formatPlaybackClock(timestampMs: number): string {
  const date = new Date(timestampMs);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
}

function formatPlaybackDuration(ms: number): string {
  const totalSec = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function RouteElevationPanel({
  coordinates,
  anchors,
  hideWaypoints = false,
  activeWaypointIndex = null,
  isEditing = false,
  onApplyDemElevations,
  language,
  tabs,
  activeRouteId,
  onSelectRoute,
  onClose,
  onHoverRoutePoint,
  mapRef,
  mapReady,
  isMobileViewport,
  isLocationTracking,
  isMapSidebarCollapsed,
  activeRouteProfile,
  activeEstimatedSpeedConfig,
  followCamera,
  onToggleFollowCamera,
  onEstimatedSpeedConfigChange,
  onStartPlayback,
  playback,
}: {
  coordinates: number[][];
  anchors: RoutePoint[];
  hideWaypoints?: boolean;
  activeWaypointIndex?: number | null;
  isEditing?: boolean;
  onApplyDemElevations?: (elevations: number[]) => void;
  language: 'zh' | 'en';
  tabs: { id: string; name: string; color: string }[];
  activeRouteId: string;
  onSelectRoute: (id: string) => void;
  onClose: () => void;
  onHoverRoutePoint: (point: { coordinate: RoutePoint; distance: number; elevation: number } | null) => void;
  mapRef: { current: MapRef | null };
  mapReady: boolean;
  isMobileViewport: boolean;
  isLocationTracking: boolean;
  isMapSidebarCollapsed: boolean;
  activeRouteProfile: 'foot' | 'bike';
  activeEstimatedSpeedConfig: EstimatedSpeedConfig;
  followCamera: boolean;
  onToggleFollowCamera: () => void;
  onEstimatedSpeedConfigChange: (config: EstimatedSpeedConfig) => void;
  onStartPlayback: () => void;
  playback?: {
    trackId: string;
    trackName: string;
    profile: 'foot' | 'bike';
    timeline: PlaybackTimeline;
    estimatedSpeedConfig: EstimatedSpeedConfig;
    followCamera: boolean;
    onToggleFollowCamera: () => void;
    onEstimatedSpeedConfigChange: (config: EstimatedSpeedConfig) => void;
    onFrameChange: (frame: PlaybackFrame) => void;
    onClose: () => void;
  } | null;
}) {
  const hasChart = coordinates.length > 1;
  const isZh = language === 'zh';
  const chartContainerRef = useRef<SVGSVGElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const panelContentRef = useRef<HTMLDivElement>(null);
  const [chartSize, setChartSize] = useState({ width: 0, height: 0 });
  const [chartHover, setChartHover] = useState<{
    x: number;
    y: number;
    distance: number;
    elevation: number;
    demElevation?: number | null;
    demY?: number | null;
  } | null>(null);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const handlePointerStartRef = useRef<{ y: number; contentHeight: number; startHeight: number } | null>(null);
  const suppressHandleClickRef = useRef(false);
  const [handleDragHeight, setHandleDragHeight] = useState<number | null>(null);
  const [panelContentHeight, setPanelContentHeight] = useState(0);
  const [isDraggingHandle, setIsDraggingHandle] = useState(false);

  // 整合式軌跡播放器狀態（60FPS 原生 SVG Playhead 與地圖同步，HUD 文字節流至 120ms）
  const [isPlaying, setIsPlaying] = useState(true);
  const [speedIndex, setSpeedIndex] = useState<number>(3); // 預設 10x
  const [hudElapsedMs, setHudElapsedMs] = useState(0);
  const [isSpeedSettingsOpen, setIsSpeedSettingsOpen] = useState(false);
  const [isDemPanelOpen, setIsDemPanelOpen] = useState(false);
  const [selectedDemModel, setSelectedDemModel] = useState<ElevationDemModelId>('ceddLidar2020');
  const [demPreviewElevations, setDemPreviewElevations] = useState<number[] | null>(null);
  const [demLoading, setDemLoading] = useState(false);
  const [demError, setDemError] = useState<string | null>(null);
  const demAbortRef = useRef<AbortController | null>(null);
  const [draftSpeedConfig, setDraftSpeedConfig] = useState<EstimatedSpeedConfig>(
    () => playback?.estimatedSpeedConfig ?? getDefaultEstimatedSpeedConfig(playback?.profile ?? 'foot'),
  );
  const playbackSpeed = ELEVATION_PLAYBACK_SPEED_STEPS[speedIndex];
  const elapsedMsRef = useRef(0);
  const lastRafTimeRef = useRef<number | null>(null);
  const lastHudUpdateRef = useRef(0);
  const onFrameChangeRef = useRef(playback?.onFrameChange);
  const playbackClipRectRef = useRef<SVGRectElement | null>(null);
  const playbackLineRef = useRef<SVGLineElement | null>(null);
  const playbackDotRef = useRef<SVGCircleElement | null>(null);
  const playbackMarkerGroupRef = useRef<SVGGElement | null>(null);
  const playbackTimePillRef = useRef<HTMLDivElement | null>(null);
  const playbackElevationPillRef = useRef<HTMLDivElement | null>(null);
  const playbackDistancePillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onFrameChangeRef.current = playback?.onFrameChange;
  }, [playback?.onFrameChange]);

  const activePlayback = playback && playback.trackId === activeRouteId ? playback : null;
  const playbackFrame = useMemo(
    () => (activePlayback ? interpolatePlaybackAtTime(activePlayback.timeline, hudElapsedMs) : null),
    [activePlayback, hudElapsedMs],
  );

  // 掛載與內容高度變化時預先量測像素高度，僅用於收合動畫；展開靜態時改用 auto 避免子面板關閉後殘留空白
  useLayoutEffect(() => {
    const contentEl = panelContentRef.current;
    if (!contentEl) return;
    if (isCollapsed || handleDragHeight !== null) return;
    const measured = contentEl.getBoundingClientRect().height;
    if (measured > 0) setPanelContentHeight(measured);
  }, [hasChart, isMobileViewport, Boolean(activePlayback), isCollapsed, handleDragHeight]);
  useEffect(() => {
    const element = chartContainerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setChartSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasChart]);
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    const map = mapReady ? mapRef.current?.getMap() : null;
    const controls = map
      ? map.getContainer().querySelectorAll<HTMLElement>(
        '.maplibregl-ctrl-bottom-left, .maplibregl-ctrl-bottom-right',
      )
      : [];

    const updateOffsets = () => {
      const panelHeight = panel.offsetHeight;
      const offset = `${panelHeight}px`;
      controls.forEach((control) => {
        control.style.bottom = offset;
      });
      // 依目標位置計算（底部導覽列 48px + 定位座標列 56px = 104px），避免 CSS transition 期間讀到舊的 bottom 值
      const targetBottom = isMobileViewport
        ? (isLocationTracking ? 104 : 48)
        : 0;
      const parentRect = panel.offsetParent instanceof HTMLElement
        ? panel.offsetParent.getBoundingClientRect()
        : null;
      const parentBottomGap = parentRect ? Math.max(0, window.innerHeight - parentRect.bottom) : 0;
      const topOffset = Math.max(0, parentBottomGap + targetBottom + panelHeight);
      document.documentElement.style.setProperty('--route-elevation-panel-top', `${topOffset}px`);
    };

    const handleTransitionEnd = (event: TransitionEvent) => {
      if (event.propertyName === 'bottom' || event.propertyName === 'grid-template-rows') {
        updateOffsets();
      }
    };

    updateOffsets();
    const observer = new ResizeObserver(updateOffsets);
    observer.observe(panel);
    panel.addEventListener('transitionend', handleTransitionEnd);
    window.addEventListener('resize', updateOffsets);
    return () => {
      observer.disconnect();
      panel.removeEventListener('transitionend', handleTransitionEnd);
      window.removeEventListener('resize', updateOffsets);
      controls.forEach((control) => control.style.removeProperty('bottom'));
      document.documentElement.style.removeProperty('--route-elevation-panel-top');
    };
  }, [mapReady, mapRef, isLocationTracking, isMobileViewport]);

  const activeDemPreview = isEditing && isDemPanelOpen && demPreviewElevations && demPreviewElevations.length === coordinates.length
    ? demPreviewElevations
    : null;

  const stats = useMemo(() => {
    const cumulativeDistances = [0];
    let ascent = 0;
    let descent = 0;
    let demAscent = 0;
    let demDescent = 0;
    for (let index = 1; index < coordinates.length; index++) {
      const previous = coordinates[index - 1];
      const current = coordinates[index];
      cumulativeDistances.push(cumulativeDistances[index - 1] + getSegmentDistanceMeters(
        [previous[0], previous[1]],
        [current[0], current[1]],
      ));
      const elevationChange = (current[2] ?? 0) - (previous[2] ?? 0);
      if (elevationChange > 0) ascent += elevationChange;
      else descent -= elevationChange;
      if (activeDemPreview) {
        const demChange = activeDemPreview[index] - activeDemPreview[index - 1];
        if (demChange > 0) demAscent += demChange;
        else demDescent -= demChange;
      }
    }

    const elevations = coordinates.map((point) => point[2] ?? 0);
    const allElevations = activeDemPreview ? [...elevations, ...activeDemPreview] : elevations;
    const { minElevation, maxElevation } = allElevations.reduce(
      (range, elevation) => ({
        minElevation: Math.min(range.minElevation, elevation),
        maxElevation: Math.max(range.maxElevation, elevation),
      }),
      { minElevation: Number.POSITIVE_INFINITY, maxElevation: Number.NEGATIVE_INFINITY },
    );
    const elevationRange = Math.max(maxElevation - minElevation, 1);
    const chartWidth = 1000;
    const totalDist = Math.max(cumulativeDistances.at(-1) ?? 1, 1);
    const chartSamples = coordinates.flatMap((point, index) => {
      if (index === 0) return [{ distance: cumulativeDistances[index], elevation: point[2] ?? 0 }];
      const segmentDistance = cumulativeDistances[index] - cumulativeDistances[index - 1];
      return Array.from({ length: 4 }, (_, sampleIndex) => {
        const fraction = (sampleIndex + 1) / 4;
        return {
          distance: cumulativeDistances[index - 1] + segmentDistance * fraction,
          elevation: interpolateRouteElevation(coordinates, index, fraction),
        };
      });
    });
    const points = chartSamples.map((sample) => ({
      x: (sample.distance / totalDist) * chartWidth,
      y: 88 - ((sample.elevation - minElevation) / elevationRange) * 70,
    }));
    const linePath = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ');
    const areaPath = `${linePath} L ${chartWidth} 94 L 0 94 Z`;

    let demLinePath: string | null = null;
    let demAreaPath: string | null = null;
    if (activeDemPreview) {
      const demCoords = coordinates.map((point, index) => [point[0], point[1], activeDemPreview[index]]);
      const demSamples = demCoords.flatMap((point, index) => {
        if (index === 0) return [{ distance: cumulativeDistances[index], elevation: point[2] }];
        const segmentDistance = cumulativeDistances[index] - cumulativeDistances[index - 1];
        return Array.from({ length: 4 }, (_, sampleIndex) => {
          const fraction = (sampleIndex + 1) / 4;
          return {
            distance: cumulativeDistances[index - 1] + segmentDistance * fraction,
            elevation: interpolateRouteElevation(demCoords, index, fraction),
          };
        });
      });
      const demPoints = demSamples.map((sample) => ({
        x: (sample.distance / totalDist) * chartWidth,
        y: 88 - ((sample.elevation - minElevation) / elevationRange) * 70,
      }));
      demLinePath = demPoints.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ');
      demAreaPath = `${demLinePath} L ${chartWidth} 94 L 0 94 Z`;
    }

    const waypointMarks = anchors.map((anchor, index) => {
      const routeIndex = closestRouteIndex(anchor, coordinates);
      return { index, distance: cumulativeDistances[routeIndex], ...points[routeIndex * 4] };
    });

    return {
      distance: cumulativeDistances.at(-1) ?? 0,
      cumulativeDistances,
      ascent,
      descent,
      demAscent,
      demDescent,
      minElevation,
      maxElevation,
      linePath,
      areaPath,
      demLinePath,
      demAreaPath,
      waypointMarks,
    };
  }, [activeDemPreview, anchors, coordinates]);

  // 離開編輯模式或切換路線時，自動關閉 DEM 面板並清除預覽
  useEffect(() => {
    if (!isEditing) {
      demAbortRef.current?.abort();
      demAbortRef.current = null;
      setIsDemPanelOpen(false);
      setDemPreviewElevations(null);
      setDemLoading(false);
      setDemError(null);
    }
  }, [isEditing, activeRouteId]);

  // 使用穩定的座標簽名作為 DEM 採樣依賴，避免 hover 觸發父層重繪產生新陣列參考而重複計算 DEM
  const coordinatesRef = useRef(coordinates);
  useEffect(() => {
    coordinatesRef.current = coordinates;
  }, [coordinates]);
  const demCoordinatesKey = useMemo(() => {
    if (coordinates.length === 0) return '';
    const first = coordinates[0];
    const mid = coordinates[Math.floor(coordinates.length / 2)];
    const last = coordinates[coordinates.length - 1];
    return `${coordinates.length}:${first[0].toFixed(6)},${first[1].toFixed(6)}:${mid[0].toFixed(6)},${mid[1].toFixed(6)}:${last[0].toFixed(6)},${last[1].toFixed(6)}`;
  }, [coordinates]);

  // 展開 DEM 面板或切換 DEM 模型時，自動採樣並於高度圖顯示預覽曲線
  useEffect(() => {
    if (!isEditing || !isDemPanelOpen || !hasChart || !demCoordinatesKey) {
      demAbortRef.current?.abort();
      return;
    }
    const targetCoordinates = coordinatesRef.current;
    demAbortRef.current?.abort();
    const controller = new AbortController();
    demAbortRef.current = controller;
    setDemLoading(true);
    setDemError(null);
    setDemPreviewElevations(null);

    void sampleDemElevationsForCoordinates(
      targetCoordinates,
      ELEVATION_DEM_MODELS[selectedDemModel],
      controller.signal,
    ).then((sampled) => {
      if (controller.signal.aborted) return;
      const resolved: number[] = [];
      let lastValid = targetCoordinates.find((pt) => pt[2] !== undefined && Number.isFinite(pt[2]))?.[2] ?? 0;
      for (let i = 0; i < sampled.length; i++) {
        const val = sampled[i];
        if (val !== null && Number.isFinite(val)) {
          lastValid = val;
          resolved.push(val);
        } else {
          const orig = targetCoordinates[i]?.[2];
          resolved.push(orig !== undefined && Number.isFinite(orig) ? orig : lastValid);
        }
      }
      setDemPreviewElevations(resolved);
    }).catch((error: unknown) => {
      if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) return;
      setDemError(
        language === 'zh'
          ? '載入 DEM 高度失敗，請改選其他模型'
          : 'Failed to load DEM data. Try another model.',
      );
    }).finally(() => {
      if (!controller.signal.aborted) setDemLoading(false);
    });

    return () => {
      controller.abort();
    };
  }, [demCoordinatesKey, hasChart, isDemPanelOpen, isEditing, language, selectedDemModel]);

  // GPX 匯入／錄製軌跡預設隱藏高度圖上的途經點；編輯時僅在使用者點選或編輯某點才顯示該點
  const visibleWaypointMarks = useMemo(() => {
    if (!hideWaypoints) return stats.waypointMarks;
    if (activeWaypointIndex === null || activeWaypointIndex === undefined) return [];
    return stats.waypointMarks.filter((mark) => mark.index === activeWaypointIndex);
  }, [activeWaypointIndex, hideWaypoints, stats.waypointMarks]);

  const formatDistance = (meters: number) => meters >= 1000
    ? `${(meters / 1000).toFixed(2)} km`
    : `${Math.round(meters)} m`;
  const labels = language === 'zh'
    ? { distance: '全長距離', ascent: '總爬升', descent: '總下降' }
    : { distance: 'Distance', ascent: 'Total ascent', descent: 'Total descent' };

  const updatePlaybackSvgOverlay = useCallback((frame: PlaybackFrame | null) => {
    if (!frame || !hasChart || stats.distance <= 0) return;
    const fraction = Math.max(0, Math.min(1, frame.distanceMeters / stats.distance));
    const x = fraction * 1000;
    const ele = frame.alt ?? stats.minElevation;
    const elevationRange = Math.max(stats.maxElevation - stats.minElevation, 1);
    const y = 88 - ((ele - stats.minElevation) / elevationRange) * 70;
    const accent = '#10b981';

    if (playbackClipRectRef.current) {
      playbackClipRectRef.current.setAttribute('width', x.toFixed(2));
    }
    if (playbackLineRef.current) {
      playbackLineRef.current.setAttribute('x1', x.toFixed(2));
      playbackLineRef.current.setAttribute('x2', x.toFixed(2));
      playbackLineRef.current.setAttribute('stroke', accent);
    }
    if (playbackDotRef.current) {
      playbackDotRef.current.setAttribute('cx', x.toFixed(2));
      playbackDotRef.current.setAttribute('cy', y.toFixed(2));
      playbackDotRef.current.setAttribute('stroke', accent);
    }
    if (playbackMarkerGroupRef.current) {
      const sx = chartSize.width > 0 ? (chartSize.height / chartSize.width) * (1000 / 100) : 1;
      playbackMarkerGroupRef.current.setAttribute('transform', `translate(${x.toFixed(2)} 0) scale(${sx} 1) translate(${(-x).toFixed(2)} 0)`);
    }
    if (playbackTimePillRef.current) {
      const pill = playbackTimePillRef.current;
      const clampedPct = Math.max(0, Math.min(100, fraction * 100));
      pill.style.left = `${clampedPct.toFixed(2)}%`;
      // 靠左／靠右邊界時平滑對齊，並貼齊容器頂部避免被 overflow-hidden 裁切
      const tx = clampedPct < 6 ? 0 : clampedPct > 94 ? -100 : -50;
      pill.style.transform = `translate(${tx}%, 0)`;
      pill.textContent = formatPlaybackClock(frame.currentTimeMs);
      pill.style.color = '#047857';
      pill.style.borderColor = '#6ee7b7';
      pill.style.backgroundColor = 'rgba(236, 253, 245, 0.96)';
    }
    const clampedPct = Math.max(0, Math.min(100, fraction * 100));
    const edgeTx = clampedPct < 7 ? 0 : clampedPct > 93 ? -100 : -50;
    if (playbackElevationPillRef.current) {
      const elevPill = playbackElevationPillRef.current;
      elevPill.style.left = `${clampedPct.toFixed(2)}%`;
      elevPill.style.top = `${y.toFixed(2)}%`;
      // 若圓點太靠近頂部，改顯示於圓點下方避免與時間標籤重疊
      elevPill.style.transform = y < 34
        ? `translate(${edgeTx}%, 10px)`
        : `translate(${edgeTx}%, calc(-100% - 10px))`;
      elevPill.textContent = `${Math.round(ele)} m`;
    }
    if (playbackDistancePillRef.current) {
      const distPill = playbackDistancePillRef.current;
      distPill.style.left = `${clampedPct.toFixed(2)}%`;
      distPill.style.transform = `translate(${edgeTx}%, 0)`;
      distPill.textContent = formatDistance(frame.distanceMeters);
    }
  }, [chartSize.height, chartSize.width, hasChart, stats.distance, stats.maxElevation, stats.minElevation]);

  const commitPlaybackElapsed = useCallback((nextElapsed: number, forceHud: boolean, nowMs?: number) => {
    if (!activePlayback) return;
    const clamped = Math.max(0, Math.min(nextElapsed, activePlayback.timeline.totalDurationMs));
    elapsedMsRef.current = clamped;
    const frame = interpolatePlaybackAtTime(activePlayback.timeline, clamped);
    onFrameChangeRef.current?.(frame);
    updatePlaybackSvgOverlay(frame);

    const now = nowMs ?? performance.now();
    if (forceHud || now - lastHudUpdateRef.current >= 120) {
      lastHudUpdateRef.current = now;
      setHudElapsedMs(clamped);
    }
  }, [activePlayback, updatePlaybackSvgOverlay]);

  // 切換播放路線時自動展開高度圖、重置進度；若跟隨模式開啟，先等 fitBounds 動畫完成再開始移動
  useEffect(() => {
    if (!activePlayback) {
      setIsSpeedSettingsOpen(false);
      return;
    }
    setIsCollapsed(false);
    setChartHover(null);
    onHoverRoutePoint(null);
    elapsedMsRef.current = 0;
    lastRafTimeRef.current = null;
    lastHudUpdateRef.current = 0;
    setHudElapsedMs(0);
    const frame = interpolatePlaybackAtTime(activePlayback.timeline, 0);
    updatePlaybackSvgOverlay(frame);

    if (activePlayback.followCamera) {
      // 先暫停播放，讓高度圖掛載並完成 zoom to fit track 動畫後再自動開始播放
      setIsPlaying(false);
      const startTimer = window.setTimeout(() => {
        onFrameChangeRef.current?.(frame);
        setIsPlaying(true);
      }, 820);
      return () => window.clearTimeout(startTimer);
    }

    onFrameChangeRef.current?.(frame);
    setIsPlaying(true);
    // 僅於切換路線／時間軸時重置
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePlayback?.trackId, activePlayback?.timeline]);

  // 60FPS requestAnimationFrame 驅動原生 MapLibre 游標 + 高度圖進度條
  useEffect(() => {
    if (!activePlayback || !isPlaying) {
      lastRafTimeRef.current = null;
      return;
    }
    let rafId = 0;
    const step = (now: number) => {
      if (lastRafTimeRef.current === null) {
        lastRafTimeRef.current = now;
      }
      const deltaRealMs = Math.max(0, now - lastRafTimeRef.current);
      lastRafTimeRef.current = now;
      const next = elapsedMsRef.current + deltaRealMs * playbackSpeed;
      if (next >= activePlayback.timeline.totalDurationMs) {
        commitPlaybackElapsed(activePlayback.timeline.totalDurationMs, true, now);
        setIsPlaying(false);
        return;
      }
      commitPlaybackElapsed(next, false, now);
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [activePlayback, commitPlaybackElapsed, isPlaying, playbackSpeed]);

  // 視窗寬度／圖表尺寸改變時（含暫停狀態），同步重算綠色播放游標的等比縮放，避免變成橢圓
  useEffect(() => {
    if (!activePlayback) return;
    const currentFrame = interpolatePlaybackAtTime(activePlayback.timeline, elapsedMsRef.current);
    updatePlaybackSvgOverlay(currentFrame);
  }, [activePlayback, chartSize.width, chartSize.height, updatePlaybackSvgOverlay]);

  const handleChartPointerMove = (event: PointerEvent<SVGSVGElement>, isPressOrDrag = false) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    const targetDistance = fraction * stats.distance;

    // 若正在播放該路線：按住拖曳／點擊直接 scrub 進度條，單純 hover 不顯示橘線與橘色 marker
    if (activePlayback) {
      if (isPressOrDrag) {
        const { cumulativeDistances, samples, startTimeMs } = activePlayback.timeline;
        let idx = cumulativeDistances.findIndex((d, i) => i > 0 && d >= targetDistance);
        if (idx < 0) idx = cumulativeDistances.length - 1;
        const prevIdx = Math.max(0, idx - 1);
        const d0 = cumulativeDistances[prevIdx];
        const d1 = cumulativeDistances[idx];
        const segFrac = d1 === d0 ? 0 : (targetDistance - d0) / (d1 - d0);
        const targetTimeMs = samples[prevIdx].timestamp + (samples[idx].timestamp - samples[prevIdx].timestamp) * segFrac;
        commitPlaybackElapsed(targetTimeMs - startTimeMs, true);
      }
      return;
    }
    let segmentIndex = stats.cumulativeDistances.findIndex((distance, index) => (
      index > 0 && distance >= targetDistance
    ));
    if (segmentIndex < 0) segmentIndex = coordinates.length - 1;
    const startIndex = Math.max(0, segmentIndex - 1);
    const startDistance = stats.cumulativeDistances[startIndex];
    const endDistance = stats.cumulativeDistances[segmentIndex];
    const segmentFraction = endDistance === startDistance
      ? 0
      : (targetDistance - startDistance) / (endDistance - startDistance);
    const start = coordinates[startIndex];
    const end = coordinates[segmentIndex];
    const elevation = interpolateRouteElevation(coordinates, segmentIndex, segmentFraction);
    const elevationRange = Math.max(stats.maxElevation - stats.minElevation, 1);
    const y = 88 - ((elevation - stats.minElevation) / elevationRange) * 70;
    let demElevation: number | null = null;
    let demY: number | null = null;
    if (activeDemPreview) {
      const demCoords = coordinates.map((point, idx) => [point[0], point[1], activeDemPreview[idx]]);
      demElevation = interpolateRouteElevation(demCoords, segmentIndex, segmentFraction);
      demY = 88 - ((demElevation - stats.minElevation) / elevationRange) * 70;
    }
    setChartHover({ x: fraction * 1000, y, distance: targetDistance, elevation, demElevation, demY });
    onHoverRoutePoint({
      coordinate: [
        start[0] + (end[0] - start[0]) * segmentFraction,
        start[1] + (end[1] - start[1]) * segmentFraction,
      ],
      distance: targetDistance,
      elevation,
    });
  };
  const setPanelCollapsed = (collapsed: boolean) => {
    setPanelContentHeight(panelContentRef.current?.scrollHeight ?? panelContentHeight);
    setIsCollapsed(collapsed);
    setChartHover(null);
    onHoverRoutePoint(null);
  };

  return (
    <motion.section
      ref={panelRef}
      data-route-elevation-panel="true"
      aria-label={language === 'zh' ? '路線高度資料' : 'Route elevation profile'}
      initial={{ y: '100%', opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: '100%', opacity: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={`absolute left-0 right-0 ${isMapSidebarCollapsed ? 'min-[1101px]:left-14' : 'min-[1101px]:left-[396px]'
        } ${isMobileViewport && isLocationTracking ? 'bottom-[6.5rem] min-[1101px]:bottom-14' : 'bottom-12 min-[1101px]:bottom-0'} z-20 rounded-t-2xl border-t border-white/70 bg-white transition-[bottom,left] duration-300 ease-in-out ${isMobileViewport ? 'touch-pan-x overscroll-y-contain' : ''}`}
    >
      <div className={`mx-auto max-w-screen-2xl px-3 pb-2 pt-0.5 sm:px-3 sm:pb-0 sm:pt-1 ${isCollapsed ? 'sm:pb-2' : ''}`}>
        <div className="flex flex-col items-center sm:flex-row sm:gap-1.5">
          <button
            type="button"
            aria-label={language === 'zh'
              ? (isCollapsed ? '展開路線高度圖' : '收合路線高度圖')
              : (isCollapsed ? 'Expand route elevation profile' : 'Collapse route elevation profile')}
            aria-expanded={!isCollapsed}
            title={language === 'zh'
              ? (isCollapsed ? '展開高度圖' : '收合高度圖')
              : (isCollapsed ? 'Expand elevation profile' : 'Collapse elevation profile')}
            className="order-1 flex h-3 w-full touch-none select-none items-center justify-center sm:order-2 sm:h-7 sm:w-8 sm:shrink-0 sm:rounded-lg sm:text-slate-500 sm:hover:bg-slate-100 sm:hover:text-slate-800"
            onPointerDown={(event) => {
              if (event.pointerType === 'touch') {
                const contentHeight = panelContentRef.current?.scrollHeight ?? 0;
                const startHeight = isCollapsed ? 0 : contentHeight;
                handlePointerStartRef.current = { y: event.clientY, contentHeight, startHeight };
                setPanelContentHeight(contentHeight);
                setHandleDragHeight(startHeight);
                setIsDraggingHandle(true);
                event.currentTarget.setPointerCapture(event.pointerId);
              }
            }}
            onPointerMove={(event) => {
              const start = handlePointerStartRef.current;
              if (!start || event.pointerType !== 'touch') return;
              const deltaY = event.clientY - start.y;
              const nextHeight = start.startHeight - deltaY;
              setHandleDragHeight(Math.max(0, Math.min(start.contentHeight, nextHeight)));
            }}
            onPointerUp={(event) => {
              const start = handlePointerStartRef.current;
              handlePointerStartRef.current = null;
              setIsDraggingHandle(false);
              if (!start || event.pointerType !== 'touch') return;
              const deltaY = event.clientY - start.y;
              if (Math.abs(deltaY) >= 5) {
                const nextHeight = Math.max(0, Math.min(start.contentHeight, start.startHeight - deltaY));
                setPanelCollapsed(nextHeight < start.contentHeight / 2);
                suppressHandleClickRef.current = true;
              }
              setHandleDragHeight(null);
            }}
            onPointerCancel={() => {
              handlePointerStartRef.current = null;
              setIsDraggingHandle(false);
              setHandleDragHeight(null);
            }}
            onClick={() => {
              if (suppressHandleClickRef.current) {
                suppressHandleClickRef.current = false;
                return;
              }
              setPanelCollapsed(!isCollapsed);
            }}
          >
            <span className="h-1 w-10 rounded-full bg-slate-300 sm:hidden" />
            <span className="hidden sm:inline-flex">
              {isCollapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </span>
          </button>
          <div className="order-2 mt-0.5 flex w-full min-w-0 items-center gap-1.5 sm:contents">
            <div className="min-w-0 flex-1 sm:order-1">
              <RouteTabs tabs={tabs} activeRouteId={activeRouteId} language={language} onSelect={onSelectRoute} />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={language === 'zh' ? '關閉高度圖' : 'Close elevation profile'}
              title={language === 'zh' ? '關閉高度圖' : 'Close elevation profile'}
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 sm:order-3"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      <div
        className="grid transition-[grid-template-rows] duration-300 ease-in-out"
        style={{
          gridTemplateRows: handleDragHeight !== null
            ? `${handleDragHeight}px`
            : isCollapsed
              ? '0px'
              : (isDraggingHandle && panelContentHeight > 0 ? `${panelContentHeight}px` : '1fr'),
          transitionDuration: isDraggingHandle ? '0ms' : undefined,
        }}
      >
        <div ref={panelContentRef} className="min-h-0 overflow-hidden">
          {(() => {
            const currentProfile = activePlayback?.profile ?? activeRouteProfile;
            const currentSpeedConfig = activePlayback?.estimatedSpeedConfig ?? activeEstimatedSpeedConfig;
            const currentFollowCamera = activePlayback ? activePlayback.followCamera : followCamera;
            const handleToggleFollow = activePlayback ? activePlayback.onToggleFollowCamera : onToggleFollowCamera;
            const handleSaveSpeedConfig = (config: EstimatedSpeedConfig) => {
              if (activePlayback) {
                activePlayback.onEstimatedSpeedConfigChange(config);
              } else {
                onEstimatedSpeedConfigChange(config);
              }
            };

            const canCustomizeEstimatedSpeed = activePlayback
              ? !activePlayback.timeline.hasRealTimestamps
              : false;

            const speedSettingsToggle = canCustomizeEstimatedSpeed && (
              <button
                type="button"
                onClick={() => {
                  setIsSpeedSettingsOpen((open) => {
                    const nextOpen = !open;
                    if (nextOpen) {
                      setIsDemPanelOpen(false);
                      // 打開設定時以目前生效參數初始化草稿，按「完成」才正式套用
                      setDraftSpeedConfig({ ...currentSpeedConfig });
                    }
                    return nextOpen;
                  });
                }}
                title={isZh ? '自訂估算速度與上下坡係數' : 'Customize speed & slope factors'}
                aria-label={isZh ? '自訂估算速度與上下坡係數' : 'Customize speed & slope factors'}
                aria-expanded={isSpeedSettingsOpen}
                className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition ${isSpeedSettingsOpen
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                  }`}
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            );

            const canEditDem = Boolean(isEditing && onApplyDemElevations && hasChart);
            const demPanelToggle = canEditDem && (
              <button
                type="button"
                onClick={() => {
                  setIsDemPanelOpen((open) => {
                    const nextOpen = !open;
                    if (nextOpen) {
                      setIsSpeedSettingsOpen(false);
                    } else {
                      setDemPreviewElevations(null);
                      setDemError(null);
                    }
                    return nextOpen;
                  });
                }}
                title={isZh ? '依 DEM 補齊／取代高度' : 'Fill/replace elevations from DEM'}
                aria-label={isZh ? '依 DEM 補齊／取代高度' : 'Fill/replace elevations from DEM'}
                aria-expanded={isDemPanelOpen}
                className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition ${isDemPanelOpen
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                  }`}
              >
                <Mountain className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            );

            const playbackButtons = (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={!hasChart}
                  onClick={() => {
                    if (!activePlayback) {
                      onStartPlayback();
                      return;
                    }
                    if (!isPlaying && elapsedMsRef.current >= activePlayback.timeline.totalDurationMs) {
                      commitPlaybackElapsed(0, true);
                    }
                    setIsPlaying((playing) => !playing);
                  }}
                  aria-label={activePlayback && isPlaying ? (isZh ? '暫停' : 'Pause') : (isZh ? '播放' : 'Play')}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-emerald-600 text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:hover:bg-slate-300"
                >
                  {activePlayback && isPlaying ? (
                    <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="ml-0.5 h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  )}
                </button>
                <AnimatePresence initial={false}>
                  {activePlayback && (
                    <motion.button
                      key="playback-stop-btn"
                      type="button"
                      initial={{ opacity: 0, scale: 0.7, width: 0 }}
                      animate={{ opacity: 1, scale: 1, width: 28 }}
                      exit={{ opacity: 0, scale: 0.7, width: 0 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      onClick={() => {
                        setIsPlaying(false);
                        elapsedMsRef.current = 0;
                        setHudElapsedMs(0);
                        activePlayback.onClose();
                      }}
                      title={isZh ? '停止播放' : 'Stop playback'}
                      aria-label={isZh ? '停止播放' : 'Stop playback'}
                      className="flex h-7 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-rose-50 text-rose-600 ring-1 ring-rose-200 transition-colors hover:bg-rose-100 hover:text-rose-700"
                    >
                      <Square className="h-3 w-3 shrink-0 fill-current" aria-hidden="true" />
                    </motion.button>
                  )}
                </AnimatePresence>
                <button
                  type="button"
                  disabled={!activePlayback}
                  onClick={() => {
                    commitPlaybackElapsed(0, true);
                    setIsPlaying(true);
                  }}
                  title={isZh ? '重新播放' : 'Restart'}
                  aria-label={isZh ? '重新播放' : 'Restart'}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleFollow}
                  title={isZh ? '鏡頭跟隨游標' : 'Follow marker'}
                  aria-label={isZh ? '鏡頭跟隨游標' : 'Follow marker'}
                  aria-pressed={currentFollowCamera}
                  className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition ${currentFollowCamera
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                    }`}
                >
                  <Footprints className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {demPanelToggle}
                {speedSettingsToggle}
                {activePlayback && !activePlayback.timeline.hasRealTimestamps && (
                  <span className="ml-0.5 hidden rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 min-[1101px]:inline-flex">
                    {isZh ? '估算時間' : 'Est.'}
                  </span>
                )}
              </div>
            );

            const speedSlider = (
              <div className="flex items-center gap-1.5">
                <span className="shrink-0 text-[10px] font-semibold text-slate-400">{isZh ? '倍速' : 'Speed'}</span>
                <input
                  type="range"
                  min={0}
                  max={ELEVATION_PLAYBACK_SPEED_STEPS.length - 1}
                  step={1}
                  value={speedIndex}
                  aria-label={isZh ? '播放倍速' : 'Playback speed'}
                  onChange={(e) => setSpeedIndex(Number(e.target.value))}
                  className="h-1.5 w-16 flex-1 cursor-pointer appearance-none rounded-full bg-slate-200 accent-slate-900 sm:w-24"
                  style={{
                    background: `linear-gradient(to right, #0f172a ${(speedIndex / (ELEVATION_PLAYBACK_SPEED_STEPS.length - 1)) * 100}%, #e2e8f0 ${(speedIndex / (ELEVATION_PLAYBACK_SPEED_STEPS.length - 1)) * 100}%)`,
                  }}
                />
                <span className="w-7 shrink-0 text-right font-mono text-[10px] font-bold tabular-nums text-slate-900 sm:w-8 sm:text-[11px]">
                  {playbackSpeed}x
                </span>
              </div>
            );

            const unifiedMetricsCard = (
              <div className="relative mt-1 flex h-[46px] flex-col justify-center overflow-hidden rounded-xl border border-slate-100 bg-slate-50/90 px-2.5 py-1 font-mono text-[11px] tabular-nums min-[1101px]:mt-1.5 min-[1101px]:h-[96px] min-[1101px]:py-1.5">
                <AnimatePresence mode="wait" initial={false}>
                  {canEditDem && isDemPanelOpen ? (
                    <motion.div
                      key="dem-elevation-settings"
                      initial={{ opacity: 0, y: 6, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.985 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="font-sans"
                    >
                      {/* Desktop：標題 + DEM 模型切換 + 新舊爬升比較 + 套用/取消 */}
                      <div className="hidden min-[1101px]:flex min-[1101px]:flex-col min-[1101px]:gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold text-slate-700">
                            {isZh ? 'DEM 高度補齊' : 'DEM Elevation'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setIsDemPanelOpen(false);
                                setDemPreviewElevations(null);
                                setDemError(null);
                              }}
                              className="cursor-pointer rounded-md px-1.5 py-0.5 text-[10px] font-bold text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700"
                            >
                              {isZh ? '取消' : 'Cancel'}
                            </button>
                            <button
                              type="button"
                              disabled={!activeDemPreview || demLoading}
                              onClick={() => {
                                if (!activeDemPreview || !onApplyDemElevations) return;
                                onApplyDemElevations(activeDemPreview);
                                setIsDemPanelOpen(false);
                                setDemPreviewElevations(null);
                                setDemError(null);
                              }}
                              className="cursor-pointer rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              {isZh ? '套用' : 'Apply'}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-0.5">
                          {(Object.keys(ELEVATION_DEM_MODELS) as ElevationDemModelId[]).map((modelId) => (
                            <button
                              key={modelId}
                              type="button"
                              aria-pressed={selectedDemModel === modelId}
                              onClick={() => setSelectedDemModel(modelId)}
                              className={`cursor-pointer truncate rounded-md px-1.5 py-1 text-[10px] font-bold transition ${selectedDemModel === modelId
                                ? 'bg-white text-emerald-700 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                              {ELEVATION_DEM_MODELS[modelId].name[language]}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[9.5px] font-semibold">
                          {demLoading ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <LoaderCircle className="h-3 w-3 animate-spin" aria-hidden="true" />
                              {isZh ? '正在計算 DEM 預覽…' : 'Sampling DEM elevations…'}
                            </span>
                          ) : demError ? (
                            <span className="truncate text-red-600">{demError}</span>
                          ) : activeDemPreview ? (
                            <span className="truncate font-mono text-slate-600">
                              {isZh
                                ? `預覽 ↑${Math.round(stats.demAscent)}m ↓${Math.round(stats.demDescent)}m（按套用覆蓋原高度）`
                                : `Preview ↑${Math.round(stats.demAscent)}m ↓${Math.round(stats.demDescent)}m`}
                            </span>
                          ) : (
                            <span className="text-slate-400">
                              {isZh ? '選擇模型以預覽高度' : 'Select a model to preview'}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Mobile：精簡單行（模型下拉 + 狀態 + 取消/套用） */}
                      <div className="flex items-center gap-1.5 min-[1101px]:hidden">
                        <select
                          aria-label={isZh ? '選擇 DEM 模型' : 'Select DEM model'}
                          value={selectedDemModel}
                          onChange={(e) => setSelectedDemModel(e.target.value as ElevationDemModelId)}
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-800 outline-none focus:border-emerald-500"
                        >
                          {(Object.keys(ELEVATION_DEM_MODELS) as ElevationDemModelId[]).map((modelId) => (
                            <option key={modelId} value={modelId}>
                              {ELEVATION_DEM_MODELS[modelId].name[language]}
                            </option>
                          ))}
                        </select>
                        {demLoading && (
                          <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-600" aria-hidden="true" />
                        )}
                        <button
                          type="button"
                          aria-label={isZh ? '取消 DEM 預覽' : 'Cancel DEM preview'}
                          onClick={() => {
                            setIsDemPanelOpen(false);
                            setDemPreviewElevations(null);
                            setDemError(null);
                          }}
                          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={!activeDemPreview || demLoading}
                          onClick={() => {
                            if (!activeDemPreview || !onApplyDemElevations) return;
                            onApplyDemElevations(activeDemPreview);
                            setIsDemPanelOpen(false);
                            setDemPreviewElevations(null);
                            setDemError(null);
                          }}
                          className="shrink-0 cursor-pointer rounded-lg bg-emerald-600 px-2.5 py-1 text-[10.5px] font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          {isZh ? '套用' : 'Apply'}
                        </button>
                      </div>
                    </motion.div>
                  ) : canCustomizeEstimatedSpeed && isSpeedSettingsOpen ? (
                    <motion.div
                      key="playback-speed-settings"
                      initial={{ opacity: 0, y: 6, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.985 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="font-sans"
                    >
                      {/* Mobile：標籤與輸入框同一 row；Desktop：上方標題 + 三欄垂直輸入 */}
                      <div className="flex items-center justify-between gap-2 min-[1101px]:mb-1.5">
                        <span className="hidden text-[10px] font-bold text-slate-700 min-[1101px]:inline">
                          {isZh ? '估算速度參數' : 'Estimated Speed Factors'}
                        </span>
                        <div className="hidden items-center gap-2 min-[1101px]:flex">
                          <button
                            type="button"
                            onClick={() => setDraftSpeedConfig(getDefaultEstimatedSpeedConfig(currentProfile))}
                            className="cursor-pointer text-[10px] font-bold text-emerald-700 hover:underline"
                          >
                            {isZh ? '重設' : 'Reset'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleSaveSpeedConfig(draftSpeedConfig);
                              setIsSpeedSettingsOpen(false);
                            }}
                            className="cursor-pointer rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white transition hover:bg-emerald-700"
                          >
                            {isZh ? '完成' : 'Done'}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 min-[1101px]:grid min-[1101px]:grid-cols-3 min-[1101px]:gap-2">
                        <label className="flex min-w-0 flex-1 items-center gap-1 min-[1101px]:flex-col min-[1101px]:items-stretch min-[1101px]:gap-1">
                          <span className="shrink-0 text-[9.5px] font-semibold text-slate-500 min-[1101px]:text-[9px] min-[1101px]:font-medium">
                            {isZh ? '平地速度' : 'Flat'}
                          </span>
                          <input
                            type="number"
                            min={0.5}
                            max={60}
                            step={0.5}
                            value={draftSpeedConfig.baseSpeedKmh}
                            onChange={(e) => {
                              const val = Number.parseFloat(e.target.value);
                              if (Number.isFinite(val) && val > 0.2) {
                                setDraftSpeedConfig((prev) => ({ ...prev, baseSpeedKmh: val }));
                              }
                            }}
                            className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px] font-bold text-slate-900 outline-none focus:border-emerald-500 min-[1101px]:px-2 min-[1101px]:py-1.5 min-[1101px]:text-xs"
                          />
                        </label>
                        <label className="flex min-w-0 flex-1 items-center gap-1 min-[1101px]:flex-col min-[1101px]:items-stretch min-[1101px]:gap-1">
                          <span className="shrink-0 text-[9.5px] font-semibold text-slate-500 min-[1101px]:text-[9px] min-[1101px]:font-medium">
                            {isZh ? '上坡系數' : 'Uphill'}
                          </span>
                          <input
                            type="number"
                            min={0.1}
                            max={2}
                            step={0.05}
                            value={draftSpeedConfig.uphillFactor}
                            onChange={(e) => {
                              const val = Number.parseFloat(e.target.value);
                              if (Number.isFinite(val) && val >= 0.1 && val <= 3) {
                                setDraftSpeedConfig((prev) => ({ ...prev, uphillFactor: val }));
                              }
                            }}
                            className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px] font-bold text-slate-900 outline-none focus:border-emerald-500 min-[1101px]:px-2 min-[1101px]:py-1.5 min-[1101px]:text-xs"
                          />
                        </label>
                        <label className="flex min-w-0 flex-1 items-center gap-1 min-[1101px]:flex-col min-[1101px]:items-stretch min-[1101px]:gap-1">
                          <span className="shrink-0 text-[9.5px] font-semibold text-slate-500 min-[1101px]:text-[9px] min-[1101px]:font-medium">
                            {isZh ? '下坡系數' : 'Downhill'}
                          </span>
                          <input
                            type="number"
                            min={0.1}
                            max={2.5}
                            step={0.05}
                            value={draftSpeedConfig.downhillFactor}
                            onChange={(e) => {
                              const val = Number.parseFloat(e.target.value);
                              if (Number.isFinite(val) && val >= 0.1 && val <= 3) {
                                setDraftSpeedConfig((prev) => ({ ...prev, downhillFactor: val }));
                              }
                            }}
                            className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-1.5 py-1 font-mono text-[11px] font-bold text-slate-900 outline-none focus:border-emerald-500 min-[1101px]:px-2 min-[1101px]:py-1.5 min-[1101px]:text-xs"
                          />
                        </label>
                        {/* Mobile 右側重設圖示鈕與完成按鈕（與輸入框同一 row） */}
                        <div className="flex shrink-0 items-center gap-1 min-[1101px]:hidden">
                          <button
                            type="button"
                            onClick={() => setDraftSpeedConfig(getDefaultEstimatedSpeedConfig(currentProfile))}
                            title={isZh ? '重設預設' : 'Reset'}
                            aria-label={isZh ? '重設預設' : 'Reset'}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              handleSaveSpeedConfig(draftSpeedConfig);
                              setIsSpeedSettingsOpen(false);
                            }}
                            className="cursor-pointer rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white transition hover:bg-emerald-700"
                          >
                            {isZh ? '完成' : 'Done'}
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="unified-metrics-view"
                      initial={{ opacity: 0, y: 6, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.985 }}
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    >
                      {/* Mobile 常駐單行 5 欄顯示（隱藏全長距離，避免 h-[46px] 裁切） */}
                      <div className="grid grid-cols-5 items-center gap-1 text-center text-[11px] min-[1101px]:hidden">
                        <div className="min-w-0">
                          <p className="font-sans text-[9.5px] font-semibold text-slate-400">{labels.ascent}</p>
                          <p className="truncate font-bold text-emerald-700">
                            {hasChart ? `↗${Math.round(stats.ascent)}m` : '--'}
                          </p>
                        </div>
                        <div className="min-w-0 border-l border-slate-200/70 pl-1">
                          <p className="font-sans text-[9.5px] font-semibold text-slate-400">{labels.descent}</p>
                          <p className="truncate font-bold text-sky-700">
                            {hasChart ? `↘${Math.round(stats.descent)}m` : '--'}
                          </p>
                        </div>
                        <div className="min-w-0 border-l border-slate-200/70 pl-1">
                          <p className="font-sans text-[9.5px] font-semibold text-slate-400">{isZh ? '時間' : 'Time'}</p>
                          <p className="truncate font-bold text-slate-900">
                            {activePlayback && playbackFrame ? formatPlaybackDuration(hudElapsedMs) : '--:--'}
                          </p>
                        </div>
                        <div className="min-w-0 border-l border-slate-200/70 pl-1">
                          <p className="font-sans text-[9.5px] font-semibold text-slate-400">{isZh ? '距離' : 'Dist'}</p>
                          <p className="truncate font-bold text-emerald-700">
                            {activePlayback && playbackFrame
                              ? `${(playbackFrame.distanceMeters / 1000).toFixed(2)}k`
                              : (hasChart ? '0.00k' : '--')}
                          </p>
                        </div>
                        <div className="min-w-0 border-l border-slate-200/70 pl-1">
                          <p className="font-sans text-[9.5px] font-semibold text-slate-400">{isZh ? '速度' : 'Speed'}</p>
                          <p className="truncate font-bold text-sky-700">
                            {activePlayback && playbackFrame
                              ? playbackFrame.speedKmh.toFixed(1)
                              : (hasChart ? '0.0' : '--')}
                          </p>
                        </div>
                      </div>

                      {/* Desktop 常駐兩排等寬 6 欄數據 */}
                      <div className="hidden min-[1101px]:block">
                        {/* 第一排：路線總覽數據 */}
                        <div className="grid grid-cols-3 gap-2">
                          <div className="min-w-0">
                            <p className="font-sans text-[9px] font-semibold text-slate-400">{labels.distance}</p>
                            {hasChart ? (
                              <AnimatedMetric value={stats.distance} format={formatDistance} className="truncate font-bold text-slate-900" />
                            ) : (
                              <p className="font-bold text-slate-300">--</p>
                            )}
                          </div>
                          <div className="min-w-0 border-l border-slate-200/70 pl-2">
                            <p className="font-sans text-[9px] font-semibold text-slate-400">{labels.ascent}</p>
                            {hasChart ? (
                              <p className="truncate font-bold text-emerald-700">
                                ↗ <AnimatedMetric value={stats.ascent} format={(value) => `${Math.round(value)} m`} className="inline-block" />
                              </p>
                            ) : (
                              <p className="font-bold text-slate-300">↗ --</p>
                            )}
                          </div>
                          <div className="min-w-0 border-l border-slate-200/70 pl-2">
                            <p className="font-sans text-[9px] font-semibold text-slate-400">{labels.descent}</p>
                            {hasChart ? (
                              <p className="truncate font-bold text-sky-700">
                                ↘ <AnimatedMetric value={stats.descent} format={(value) => `${Math.round(value)} m`} className="inline-block" />
                              </p>
                            ) : (
                              <p className="font-bold text-slate-300">↘ --</p>
                            )}
                          </div>
                        </div>

                        {/* 第二排：播放即時數據（常駐顯示，與第一排等寬三欄對齊） */}
                        <div className="mt-1.5 grid grid-cols-3 gap-2 border-t border-slate-200/70 pt-1.5">
                          <div className="min-w-0">
                            <p className="font-sans text-[9px] font-semibold text-slate-400">{isZh ? '時間' : 'Time'}</p>
                            <p className="truncate font-bold text-slate-900">
                              {activePlayback && playbackFrame
                                ? `${formatPlaybackDuration(hudElapsedMs)} / ${formatPlaybackDuration(activePlayback.timeline.totalDurationMs)}`
                                : '--:--'}
                            </p>
                          </div>
                          <div className="min-w-0 border-l border-slate-200/70 pl-2">
                            <p className="font-sans text-[9px] font-semibold text-slate-400">{isZh ? '距離' : 'Dist'}</p>
                            <p className="truncate font-bold text-emerald-700">
                              {activePlayback && playbackFrame
                                ? `${(playbackFrame.distanceMeters / 1000).toFixed(2)} km`
                                : (hasChart ? '0.00 km' : '--')}
                            </p>
                          </div>
                          <div className="min-w-0 border-l border-slate-200/70 pl-2">
                            <p className="font-sans text-[9px] font-semibold text-slate-400">{isZh ? '速度' : 'Speed'}</p>
                            <p className="truncate font-bold text-sky-700">
                              {activePlayback && playbackFrame
                                ? playbackFrame.speedKmh.toFixed(1)
                                : (hasChart ? '0.0' : '--')} <span className="text-[9px] font-medium text-sky-600/80">km/h</span>
                            </p>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );

            return (
              <>
                <div className="mx-auto grid max-w-screen-2xl grid-cols-1 gap-3 px-3 pb-3 sm:px-3 sm:pb-2.5 min-[1101px]:grid-cols-[300px_minmax(0,1fr)] min-[1101px]:items-stretch min-[1101px]:gap-4">
                  {/* 左欄：統一風格數據卡 +（Desktop 常駐播放控制列） */}
                  <div className="flex flex-col justify-between gap-2 min-[1101px]:border-r min-[1101px]:border-slate-100 min-[1101px]:pr-4">
                    {unifiedMetricsCard}

                    {/* Desktop 專屬：左側播放控制（常駐顯示，與高度圖整合為同一 module） */}
                    <div className="hidden flex-col gap-2 min-[1101px]:flex">
                      <div className="flex items-center justify-between gap-2">
                        {playbackButtons}
                      </div>
                      {speedSlider}
                    </div>
                  </div>

                  {/* 右欄：充分利用高度空間的互動高度圖表 */}
                  <div className="flex min-w-0 flex-col">
                    <div className="flex flex-1 items-stretch">
                      <div aria-hidden="true" className="relative mr-1 min-h-[7rem] w-9 shrink-0 sm:min-h-[9rem]">
                        <span className={`absolute left-0 top-1/2 -translate-y-1/2 whitespace-nowrap text-[9px] font-semibold text-slate-500 [writing-mode:vertical-rl] ${language === 'zh' ? '' : 'rotate-180'}`}>
                          {language === 'zh' ? '海拔（米）' : 'Altitude (m)'}
                        </span>
                        <div className="absolute inset-y-0 left-3 right-0 text-right text-[9px] leading-none text-slate-500">
                          <span className="absolute right-0 top-[17%] -translate-y-1/2">{hasChart ? Math.round(stats.maxElevation) : '--'}</span>
                          <span className="absolute right-0 top-1/2 -translate-y-1/2">{hasChart ? Math.round((stats.minElevation + stats.maxElevation) / 2) : '--'}</span>
                          <span className="absolute right-0 top-[83%] -translate-y-1/2">{hasChart ? Math.round(stats.minElevation) : '--'}</span>
                        </div>
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="relative flex flex-1 flex-col">
                          <svg ref={chartContainerRef} viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label={language === 'zh' ? '海拔對距離圖表，包含途經點位置' : 'Altitude by distance chart with waypoint positions'} className={`min-h-[7rem] w-full flex-1 touch-none select-none overflow-visible sm:min-h-[9rem] ${activePlayback ? 'cursor-pointer' : ''}`} onPointerDown={(event) => {
                            if (!hasChart) return;
                            event.currentTarget.setPointerCapture(event.pointerId);
                            handleChartPointerMove(event, true);
                          }} onPointerMove={(event) => {
                            if (!hasChart) return;
                            handleChartPointerMove(event, event.buttons === 1);
                          }} onPointerUp={(event) => {
                            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                              event.currentTarget.releasePointerCapture(event.pointerId);
                            }
                          }} onPointerCancel={() => { setChartHover(null); onHoverRoutePoint(null); }} onPointerLeave={() => { setChartHover(null); onHoverRoutePoint(null); }}>
                            <defs>
                              <linearGradient id="route-elevation-fill" x1="0" x2="0" y1="0" y2="1">
                                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.34" />
                                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.04" />
                              </linearGradient>
                              <linearGradient id="route-elevation-played-fill" x1="0" x2="0" y1="0" y2="1">
                                <stop offset="0%" stopColor="#10b981" stopOpacity="0.42" />
                                <stop offset="100%" stopColor="#10b981" stopOpacity="0.08" />
                              </linearGradient>
                              <linearGradient id="route-elevation-dem-preview-fill" x1="0" x2="0" y1="0" y2="1">
                                <stop offset="0%" stopColor="#9333ea" stopOpacity="0.2" />
                                <stop offset="100%" stopColor="#9333ea" stopOpacity="0.02" />
                              </linearGradient>
                              <clipPath id="route-elevation-played-clip">
                                <rect ref={playbackClipRectRef} x="0" y="0" width="0" height="100" />
                              </clipPath>
                            </defs>
                            {[18, 53, 88].map((y) => <line key={y} x1="0" x2="1000" y1={y} y2={y} stroke="#cbd5e1" strokeDasharray="3 5" strokeWidth="1" />)}
                            {hasChart && (
                              <AnimatePresence initial={false} mode="sync">
                                <motion.g
                                  key={stats.linePath}
                                  initial={{ opacity: 0 }}
                                  animate={{ opacity: 1 }}
                                  exit={{ opacity: 0 }}
                                  transition={{ duration: 0.35, ease: 'easeInOut' }}
                                >
                                  <path d={stats.areaPath} fill="url(#route-elevation-fill)" />
                                  <path d={stats.linePath} fill="none" stroke="#0284c7" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" vectorEffect="non-scaling-stroke" />
                                  <AnimatePresence initial={false}>
                                    {stats.demLinePath && stats.demAreaPath && (
                                      <motion.g
                                        key={`dem-preview-${selectedDemModel}`}
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        transition={{ duration: 0.25, ease: 'easeOut' }}
                                      >
                                        <path d={stats.demAreaPath} fill="url(#route-elevation-dem-preview-fill)" />
                                        <path d={stats.demLinePath} fill="none" stroke="#9333ea" strokeDasharray="6 4" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
                                      </motion.g>
                                    )}
                                  </AnimatePresence>
                                  <AnimatePresence initial={false}>
                                    {activePlayback && (
                                      <motion.g
                                        key="route-elevation-played-overlay"
                                        clipPath="url(#route-elevation-played-clip)"
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        transition={{ duration: 0.22, ease: 'easeOut' }}
                                      >
                                        <path d={stats.areaPath} fill="url(#route-elevation-played-fill)" />
                                        <path d={stats.linePath} fill="none" stroke="#059669" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.5" vectorEffect="non-scaling-stroke" />
                                      </motion.g>
                                    )}
                                  </AnimatePresence>
                                  {visibleWaypointMarks.map((mark) => <g key={mark.index}>
                                    <g transform={`translate(${mark.x} 0) scale(${chartSize.width > 0 ? (chartSize.height / chartSize.width) * (1000 / 100) : 1} 1) translate(${-mark.x} 0)`}>
                                      <line x1={mark.x} x2={mark.x} y1="12" y2="94" stroke="#64748b" strokeDasharray="3 4" strokeOpacity="0.65" vectorEffect="non-scaling-stroke" />
                                      <circle cx={mark.x} cy={mark.y} r="5" fill="#fff" stroke="#1d4ed8" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                                      <text x={mark.x} y="10" textAnchor="middle" fill="#1e3a8a" fontSize="10" fontWeight="700">{mark.index + 1}</text>
                                    </g>
                                  </g>)}
                                </motion.g>
                              </AnimatePresence>
                            )}
                            <AnimatePresence initial={false}>
                              {hasChart && activePlayback && (
                                <motion.g
                                  key="route-elevation-playback-marker"
                                  pointerEvents="none"
                                  initial={{ opacity: 0 }}
                                  animate={{ opacity: 1 }}
                                  exit={{ opacity: 0 }}
                                  transition={{ duration: 0.22, ease: 'easeOut' }}
                                >
                                  <g ref={playbackMarkerGroupRef}>
                                    <line ref={playbackLineRef} x1="0" x2="0" y1="16" y2="94" stroke="#10b981" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                                    <circle ref={playbackDotRef} cx="0" cy="88" r="5.5" fill="#fff" stroke="#10b981" strokeWidth="3" vectorEffect="non-scaling-stroke" />
                                  </g>
                                </motion.g>
                              )}
                            </AnimatePresence>
                            {hasChart && !activePlayback && chartHover && (() => {
                              const hasDemHover = chartHover.demElevation !== null
                                && chartHover.demElevation !== undefined
                                && chartHover.demY !== null
                                && chartHover.demY !== undefined;
                              const isOverlapping = hasDemHover && Math.abs(chartHover.y - chartHover.demY!) < 16;
                              const origLabelY = hasDemHover && isOverlapping
                                ? (chartHover.y <= chartHover.demY! ? Math.max(10, chartHover.y - 8) : Math.min(92, chartHover.y + 13))
                                : Math.max(10, chartHover.y - 8);
                              const demLabelY = hasDemHover
                                ? (isOverlapping
                                  ? (chartHover.demY! < chartHover.y ? Math.max(10, chartHover.demY! - 8) : Math.min(92, chartHover.demY! + 13))
                                  : Math.max(10, chartHover.demY! - 8))
                                : 0;
                              const textAnchor = chartHover.x < 60 ? 'start' : chartHover.x > 940 ? 'end' : 'middle';
                              return (
                                <g pointerEvents="none">
                                  <g transform={`translate(${chartHover.x} 0) scale(${chartSize.width > 0 ? (chartSize.height / chartSize.width) * (1000 / 100) : 1} 1) translate(${-chartHover.x} 0)`}>
                                    <line x1={chartHover.x} x2={chartHover.x} y1="12" y2="94" stroke="#f59e0b" strokeDasharray="3 3" strokeOpacity="0.8" vectorEffect="non-scaling-stroke" />
                                    <circle cx={chartHover.x} cy={chartHover.y} r="5" fill="#fff" stroke={hasDemHover ? '#0284c7' : '#f59e0b'} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
                                    <text x={chartHover.x} y={origLabelY} textAnchor={textAnchor} fill={hasDemHover ? '#0369a1' : '#b45309'} fontSize="10" fontWeight="700">{Math.round(chartHover.elevation)} m</text>
                                    {hasDemHover && (
                                      <>
                                        <circle cx={chartHover.x} cy={chartHover.demY!} r="4.5" fill="#fff" stroke="#9333ea" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
                                        <text x={chartHover.x} y={demLabelY} textAnchor={textAnchor} fill="#7e22ce" fontSize="10" fontWeight="700">{Math.round(chartHover.demElevation!)} m</text>
                                      </>
                                    )}
                                    <text x={chartHover.x} y="104" textAnchor={textAnchor} fill="#b45309" fontSize="10" fontWeight="700">{formatDistance(chartHover.distance)}</text>
                                  </g>
                                </g>
                              );
                            })()}
                          </svg>
                          <AnimatePresence initial={false}>
                            {hasChart && activePlayback && activePlayback.timeline.hasRealTimestamps && (
                              <motion.div
                                key="route-elevation-playback-time-pill"
                                ref={playbackTimePillRef}
                                aria-hidden="true"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.2, ease: 'easeOut' }}
                                className="pointer-events-none absolute top-0 z-10 hidden whitespace-nowrap rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums shadow-xs backdrop-blur-xs min-[1101px]:block"
                                style={{ left: '0%', transform: 'translate(0%, 0)' }}
                              >
                                {playbackFrame ? formatPlaybackClock(playbackFrame.currentTimeMs) : '--:--:--'}
                              </motion.div>
                            )}
                            {hasChart && activePlayback && (
                              <motion.div
                                key="route-elevation-playback-elev-pill"
                                ref={playbackElevationPillRef}
                                aria-hidden="true"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.2, ease: 'easeOut' }}
                                className="pointer-events-none absolute z-10 whitespace-nowrap rounded-full border border-emerald-300 bg-white/95 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums text-emerald-700 shadow-xs backdrop-blur-xs"
                                style={{ left: '0%', top: '88%', transform: 'translate(0%, calc(-100% - 10px))' }}
                              >
                                {playbackFrame ? `${Math.round(playbackFrame.alt ?? stats.minElevation)} m` : '-- m'}
                              </motion.div>
                            )}
                          </AnimatePresence>
                          {!hasChart && (
                            <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-3">
                              <span className="rounded-full border border-slate-200/80 bg-white/90 px-3 py-1 text-center text-[11px] font-semibold text-slate-500 shadow-xs backdrop-blur-sm">
                                {language === 'zh'
                                  ? '在地圖上點擊至少 2 個途經點以顯示高度圖'
                                  : 'Click at least 2 points on the map to show elevation profile'}
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="relative h-3 text-[10px] font-medium text-slate-400">
                          <span className="absolute left-0 top-0">0 km</span>
                          {hasChart && visibleWaypointMarks
                            .filter((mark) => mark.index > 0 && mark.index < anchors.length - 1)
                            .map((mark) => (
                              <span
                                key={mark.index}
                                className="absolute top-0 -translate-x-1/2 whitespace-nowrap"
                                style={{ left: `${(mark.x / 1000) * 100}%` }}
                              >
                                {formatDistance(mark.distance)}
                              </span>
                            ))}
                          <span className="absolute right-0 top-0">{hasChart ? formatDistance(stats.distance) : '--'}</span>
                          <AnimatePresence initial={false}>
                            {hasChart && activePlayback && (
                              <motion.div
                                key="route-elevation-playback-dist-pill"
                                ref={playbackDistancePillRef}
                                aria-hidden="true"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.2, ease: 'easeOut' }}
                                className="pointer-events-none absolute -top-0.5 z-10 whitespace-nowrap rounded-full border border-emerald-300 bg-emerald-50/95 px-1.5 py-0.5 font-mono text-[9.5px] font-bold leading-none tabular-nums text-emerald-700 shadow-xs"
                                style={{ left: '0%', transform: 'translate(0%, 0)' }}
                              >
                                {playbackFrame ? formatDistance(playbackFrame.distanceMeters) : '0.00 km'}
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Mobile / Tablet 專屬：單行緊湊播放控制列（常駐顯示，倍速拉條與 Play 同排靠右） */}
                <div className="mx-auto max-w-screen-2xl border-t border-slate-100 px-3 pb-2 pt-1.5 min-[1101px]:hidden">
                  <div className="flex flex-nowrap items-center justify-between gap-2">
                    {playbackButtons}
                    <div className="min-w-[116px] max-w-[180px] flex-1">
                      {speedSlider}
                    </div>
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      </div>
    </motion.section>
  );
}

function downloadRouteGpx(
  points: RouteCoordinate[],
  name = 'HK Biodiversity route',
  createdAt?: number,
  trackId?: string,
  profile: 'foot' | 'bike' = 'foot',
) {
  if (points.length === 0) return;
  const storedSamples = trackId ? loadTrackSamples(trackId) : null;
  const xml = buildCommercialGpx({
    name,
    coordinates: points,
    samples: storedSamples ?? undefined,
    createdAt,
    profile,
  });
  const url = URL.createObjectURL(new Blob([xml], { type: 'application/gpx+xml;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = sanitizeGpxFilename(name, createdAt);
  link.click();
  URL.revokeObjectURL(url);
}
const LIBERTY_BUILDING_LAYER_ID = 'liberty-buildings-3d';
const THREE_D_TERRAIN_SOURCE_ID = 'terrain-dem-3d';
const THREE_D_DEM_SOURCE_ID: DemSourceId = 'mapterhorn';
const THREE_D_TERRAIN_EXAGGERATION = 1.25;
const THREE_D_TRANSITION_DURATION_MS = 500;
const originalTileZoomFunctions = new WeakMap<
  MapLibreSource,
  CalculateTileZoomFunction | undefined
>();
const fixedTileZoomFunction: CalculateTileZoomFunction = (requestedCenterZoom) => requestedCenterZoom;

type ContourDemSource = InstanceType<typeof mlcontour.DemSource>;
const contourDemSources: Partial<Record<DemSourceId, ContourDemSource>> = {};

function getContourDemSource(id: DemSourceId) {
  if (!contourDemSources[id]) {
    const config = DEM_SOURCES[id];
    contourDemSources[id] = new mlcontour.DemSource({
      id: `terrain-${id}`,
      url: config.url.startsWith('/')
        ? `${window.location.origin}${config.url}`
        : config.url,
      encoding: 'terrarium',
      maxzoom: config.maxzoom,
      worker: true,
      cacheSize: 100,
    });
    contourDemSources[id].setupMaplibre({ addProtocol });
  }
  return contourDemSources[id]!;
}

function initializeContourDemSources() {
  (Object.keys(DEM_SOURCES) as DemSourceId[]).forEach(getContourDemSource);
}

function initializeArcgisHillshadeProtocol() {
  addProtocol(ARCGIS_HILLSHADE_PROTOCOL, async (request, abortController) => {
    const tileUrl = request.url.replace(
      `${ARCGIS_HILLSHADE_PROTOCOL}://`,
      'https://',
    );
    const response = await fetch(tileUrl, { signal: abortController.signal });
    if (!response.ok) {
      throw new Error(`ArcGIS hillshade tile request failed (${response.status}): ${tileUrl}`);
    }

    const bitmap = await createImageBitmap(await response.blob());
    try {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('Unable to create a canvas context for ArcGIS hillshade tiles');
      }

      context.drawImage(bitmap, 0, 0);
      const image = context.getImageData(0, 0, bitmap.width, bitmap.height);
      // Use darkness as alpha to reproduce ArcGIS's Multiply blend on grayscale tiles.
      for (let index = 0; index < image.data.length; index += 4) {
        const luminance = 0.2126 * image.data[index]
          + 0.7152 * image.data[index + 1]
          + 0.0722 * image.data[index + 2];
        image.data[index] = 0;
        image.data[index + 1] = 0;
        image.data[index + 2] = 0;
        image.data[index + 3] = Math.round(image.data[index + 3] * (1 - luminance / 255));
      }
      context.putImageData(image, 0, 0);

      const transparentTile = await canvas.convertToBlob({ type: 'image/png' });
      return { data: await transparentTile.arrayBuffer() };
    } finally {
      bitmap.close();
    }
  });
}

initializeArcgisHillshadeProtocol();
ensurePmtilesProtocol(addProtocol);

function updateTileZoomForAllSources(map: MapLibreMap, enabled: boolean) {
  const { sources } = map.getStyle();
  let sourcesUpdated = false;
  for (const sourceId of Object.keys(sources)) {
    const mapSource = map.getSource(sourceId);
    if (!mapSource) continue;

    if (enabled) {
      if (!originalTileZoomFunctions.has(mapSource)) {
        originalTileZoomFunctions.set(mapSource, mapSource.calculateTileZoom);
      }
      if (mapSource.calculateTileZoom !== fixedTileZoomFunction) {
        mapSource.calculateTileZoom = fixedTileZoomFunction;
        sourcesUpdated = true;
      }
    } else if (originalTileZoomFunctions.has(mapSource)) {
      const originalFunction = originalTileZoomFunctions.get(mapSource);
      if (mapSource.calculateTileZoom !== originalFunction) {
        mapSource.calculateTileZoom = originalFunction;
        sourcesUpdated = true;
      }
      originalTileZoomFunctions.delete(mapSource);
    }
  }

  if (sourcesUpdated) map._update();
}

function getLocalizedStyleUrl(url: string, language: 'zh' | 'en') {
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}language=${language}`;
}

function getBasemapStyle(
  basemap: (typeof BASEMAPS)[number],
  language: 'zh' | 'en',
  useOfflineOsm = false,
): string | StyleSpecification {
  if (basemap.styleUrl) {
    const localizedUrl = getLocalizedStyleUrl(basemap.styleUrl, language);
    if (basemap.id === 'openmaptiles-bright' && useOfflineOsm) {
      return `${localizedUrl}&source=offline`;
    }
    return localizedUrl;
  }
  if (!basemap.style) {
    throw new Error(`Basemap ${basemap.id} does not have a style`);
  }
  return {
    ...basemap.style,
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  };
}

function getFirstWaterLayerId(layers: StyleSpecification['layers']): string | undefined {
  return layers.find((layer) => {
    if (layer.type === 'symbol') return false;
    const sourceLayer = 'source-layer' in layer && typeof layer['source-layer'] === 'string'
      ? layer['source-layer']
      : '';
    return /water|hydro|river|stream|canal|reservoir|lake|pond|sea/i.test(`${layer.id} ${sourceLayer}`);
  })?.id;
}

function getHillshadeBeforeLayerId(
  style: StyleSpecification | undefined,
  styleId?: string,
): string | undefined {
  if (!style) return undefined;
  const metadata = isRecord(style.metadata) ? style.metadata : undefined;
  const metadataBeforeId = typeof metadata?.hillshadeBeforeLayerId === 'string'
    ? metadata.hillshadeBeforeLayerId
    : undefined;
  if (metadataBeforeId && style.layers.some((layer) => layer.id === metadataBeforeId)) {
    return metadataBeforeId;
  }
  const isOpenMapTiles = styleId === 'openmaptiles-bright' || 'openmaptiles' in style.sources;
  return isOpenMapTiles ? getFirstWaterLayerId(style.layers) : undefined;
}

function preserveTerrainLayers(
  previousStyle: StyleSpecification | undefined,
  nextStyle: StyleSpecification,
): StyleSpecification {
  if (!previousStyle) return nextStyle;

  const terrainSources = Object.fromEntries(
    Object.entries(previousStyle.sources).filter(([id]) => (
      id.startsWith('terrain-dem-')
      || id.startsWith('terrain-hillshade-source-')
      || id.startsWith('terrain-contours-')
      || id === LIBERTY_BUILDING_SOURCE_ID
    )),
  );
  const existingLayerIds = new Set(nextStyle.layers.map((layer) => layer.id));
  const terrainLayers = previousStyle.layers
    .filter((layer) => (
      layer.id.startsWith('terrain-hillshade-')
      || layer.id.startsWith('terrain-contour-')
      || layer.id === LIBERTY_BUILDING_LAYER_ID
    ))
    .filter((layer) => !existingLayerIds.has(layer.id));
  const hillshadeLayers = terrainLayers.filter((layer) => layer.id.startsWith('terrain-hillshade-'));
  const otherTerrainLayers = terrainLayers.filter((layer) => !layer.id.startsWith('terrain-hillshade-'));
  const layers = [...nextStyle.layers];
  const hillshadeBeforeId = getHillshadeBeforeLayerId(nextStyle);
  const hillshadeInsertIndex = hillshadeBeforeId
    ? layers.findIndex((layer) => layer.id === hillshadeBeforeId)
    : -1;
  if (hillshadeLayers.length > 0 && hillshadeInsertIndex !== -1) {
    layers.splice(hillshadeInsertIndex, 0, ...hillshadeLayers);
  } else if (hillshadeLayers.length > 0) {
    otherTerrainLayers.unshift(...hillshadeLayers);
  }
  const firstLandsdLabelLayerIndex = layers.findIndex((layer) => (
    'source' in layer
    && typeof layer.source === 'string'
    && layer.source.startsWith('landsd-label-')
  ));
  const firstSymbolLayerIndex = layers.findIndex((layer) => layer.type === 'symbol');
  layers.splice(
    firstLandsdLabelLayerIndex !== -1
      ? firstLandsdLabelLayerIndex
      : firstSymbolLayerIndex === -1 ? layers.length : firstSymbolLayerIndex,
    0,
    ...otherTerrainLayers,
  );

  return {
    ...nextStyle,
    sources: { ...nextStyle.sources, ...terrainSources },
    layers,
  };
}

async function updateBrightLabelLanguage(
  map: ReturnType<MapRef['getMap']>,
  language: 'zh' | 'en',
) {
  const response = await fetch(`/api/map/osm-bright?language=${language}`);
  if (!response.ok) {
    throw new Error(`Unable to load localized OSM Bright labels: ${response.status}`);
  }

  const style: unknown = await response.json();
  if (!isRecord(style) || !Array.isArray(style.layers)) {
    throw new Error('Invalid localized OSM Bright style response');
  }

  for (const layer of style.layers) {
    if (
      isRecord(layer)
      && typeof layer.id === 'string'
      && layer.source === 'openmaptiles'
      && isRecord(layer.layout)
      && Object.hasOwn(layer.layout, 'text-field')
      && map.getLayer(layer.id)
    ) {
      map.setLayoutProperty(layer.id, 'text-field', layer.layout['text-field']);
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFeatureCollection(value: unknown): value is FeatureCollection {
  return isRecord(value)
    && value.type === 'FeatureCollection'
    && Array.isArray(value.features)
    && value.features.every((feature) => (
      isRecord(feature)
      && feature.type === 'Feature'
      && isRecord(feature.geometry)
      && isRecord(feature.properties)
    ));
}

type LiveLocationControlProps = {
  language: 'zh' | 'en';
  isMobileViewport: boolean;
  onTrackingChange: (isTracking: boolean) => void;
  onSearchActionReady: (stopFollowing: (() => void) | null) => void;
  onStopTrackingReady?: (stopTracking: (() => void) | null) => void;
  onRequestStopTracking?: () => boolean;
  onError: (code: number) => void;
  onLocationUpdate: (longitude: number, latitude: number, accuracy: number) => void;
  onHeadingUpdate: (heading: number | null) => void;
};

function LiveLocationControl({
  language,
  isMobileViewport,
  onTrackingChange,
  onSearchActionReady,
  onStopTrackingReady,
  onRequestStopTracking,
  onError,
  onLocationUpdate,
  onHeadingUpdate,
}: LiveLocationControlProps) {
  const propsRef = useRef({
    language,
    isMobileViewport,
    onTrackingChange,
    onSearchActionReady,
    onStopTrackingReady,
    onRequestStopTracking,
    onError,
    onLocationUpdate,
    onHeadingUpdate,
  });
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const control = useControl(({ mapLib }) => {
    let map: MapLibreMap | null = null;
    let watchId: number | null = null;
    let isTracking = false;
    let shouldFollowLocation = false;
    let locationMarker: MapLibreMarker | null = null;
    let directionMarker: MapLibreMarker | null = null;
    let accuracyMarker: MapLibreMarker | null = null;
    let accuracyElement: HTMLDivElement | null = null;
    let locationAnimationFrame: number | null = null;
    let orientationListener: ((event: DeviceOrientationEvent) => void) | null = null;
    let absoluteOrientationListener: ((event: DeviceOrientationEvent) => void) | null = null;
    let lastReportedHeading: number | null = null;
    let locationAccuracy = 0;
    let button: HTMLButtonElement;

    const updateButtonLabel = () => {
      const currentLanguage = propsRef.current.language;
      const isSupported = window.isSecureContext && 'geolocation' in navigator;
      const label = !isSupported
        ? (currentLanguage === 'zh' ? '定位服務不可用' : 'Location unavailable')
        : !isTracking
          ? (currentLanguage === 'zh' ? '實時定位' : 'Live location')
          : shouldFollowLocation
            ? (currentLanguage === 'zh' ? '停止即時定位' : 'Stop live location')
            : (currentLanguage === 'zh' ? '重新跟隨即時定位' : 'Resume live location');
      button.setAttribute('aria-label', label);
      button.title = label;
      button.dataset.following = String(isTracking && shouldFollowLocation);
    };

    const stopFollowingLocationOnUserInteraction = (event: { originalEvent: Event | undefined }) => {
      if (isTracking && shouldFollowLocation && event.originalEvent) {
        shouldFollowLocation = false;
        updateButtonLabel();
      }
    };

    const setMarkerLocation = (center: [number, number]) => {
      locationMarker?.setLngLat(center);
      directionMarker?.setLngLat(center);
      accuracyMarker?.setLngLat(center);
      updateAccuracyCircle();
    };

    const animateMarkerLocation = (center: [number, number]) => {
      if (!locationMarker) return;
      if (locationAnimationFrame !== null) {
        cancelAnimationFrame(locationAnimationFrame);
      }

      const start = locationMarker.getLngLat();
      const startLongitude = start.lng;
      const longitudeDelta = ((center[0] - startLongitude + 540) % 360) - 180;
      const startLatitude = start.lat;
      const startedAt = performance.now();
      const duration = 500;
      const animate = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / duration);
        const easedProgress = 1 - (1 - progress) ** 3;
        setMarkerLocation([
          startLongitude + longitudeDelta * easedProgress,
          startLatitude + (center[1] - startLatitude) * easedProgress,
        ]);
        if (progress < 1) {
          locationAnimationFrame = requestAnimationFrame(animate);
        } else {
          locationAnimationFrame = null;
        }
      };

      locationAnimationFrame = requestAnimationFrame(animate);
    };

    const stopOrientationTracking = () => {
      if (orientationListener) {
        window.removeEventListener('deviceorientation', orientationListener);
        orientationListener = null;
      }
      if (absoluteOrientationListener) {
        window.removeEventListener('deviceorientationabsolute', absoluteOrientationListener as EventListener);
        absoluteOrientationListener = null;
      }
      lastReportedHeading = null;
    };

    const updateOrientation = (event: DeviceOrientationEvent, isAbsoluteEvent = false) => {
      if (!isTracking || !locationMarker) return;

      const compassEvent = event as DeviceOrientationEvent & { webkitCompassHeading?: number };
      let heading = compassEvent.webkitCompassHeading;
      if (typeof heading !== 'number' && (event.absolute || isAbsoluteEvent) && typeof event.alpha === 'number') {
        heading = 360 - event.alpha + (screen.orientation?.angle ?? 0);
      }
      if (typeof heading !== 'number' || !Number.isFinite(heading)) return;

      const normalizedHeading = ((heading % 360) + 360) % 360;
      directionMarker?.setRotation(normalizedHeading);
      const roundedHeading = Math.round(normalizedHeading) % 360;
      if (lastReportedHeading !== roundedHeading) {
        lastReportedHeading = roundedHeading;
        propsRef.current.onHeadingUpdate(roundedHeading);
      }
    };

    const startOrientationTracking = () => {
      if (!propsRef.current.isMobileViewport || orientationListener || typeof DeviceOrientationEvent === 'undefined') {
        return;
      }

      orientationListener = (event) => updateOrientation(event);
      absoluteOrientationListener = (event) => updateOrientation(event, true);
      window.addEventListener('deviceorientation', orientationListener, { passive: true });
      window.addEventListener(
        'deviceorientationabsolute',
        absoluteOrientationListener as EventListener,
        { passive: true },
      );
    };

    const requestOrientationPermission = () => {
      if (!propsRef.current.isMobileViewport || typeof DeviceOrientationEvent === 'undefined') return;

      const orientationEvent = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (!orientationEvent.requestPermission) {
        startOrientationTracking();
        return;
      }

      try {
        void orientationEvent.requestPermission().then((permission) => {
          if (permission === 'granted' && isTracking) startOrientationTracking();
        }).catch((error: unknown) => {
          console.warn('Unable to access device orientation.', error);
        });
      } catch (error: unknown) {
        console.warn('Unable to access device orientation.', error);
      }
    };

    const updateAccuracyCircle = () => {
      if (!map || !locationMarker || !accuracyElement || locationAccuracy <= 0) return;

      const location = locationMarker.getLngLat();
      const point = map.project(location);
      const metersPerPixel = map.unproject([point.x + 100, point.y]).distanceTo(location) / 100;
      if (metersPerPixel <= 0) return;

      const diameter = (2 * locationAccuracy) / metersPerPixel;
      accuracyElement.style.width = `${diameter}px`;
      accuracyElement.style.height = `${diameter}px`;
    };

    const setLocationStale = (stale: boolean) => {
      locationMarker?.getElement().classList.toggle('maplibregl-user-location-dot-stale', stale);
      accuracyElement?.classList.toggle('maplibregl-user-location-accuracy-circle-stale', stale);
    };

    const stopTracking = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      isTracking = false;
      shouldFollowLocation = false;
      if (locationAnimationFrame !== null) {
        cancelAnimationFrame(locationAnimationFrame);
        locationAnimationFrame = null;
      }
      stopOrientationTracking();
      locationMarker?.remove();
      directionMarker?.remove();
      accuracyMarker?.remove();
      locationMarker = null;
      directionMarker = null;
      accuracyMarker = null;
      accuracyElement = null;
      locationAccuracy = 0;
      button?.classList.remove(
        'maplibregl-ctrl-geolocate-active',
        'maplibregl-ctrl-geolocate-waiting',
      );
      button?.setAttribute('aria-pressed', 'false');
      updateButtonLabel();
      propsRef.current.onTrackingChange(false);
      propsRef.current.onHeadingUpdate(null);
    };

    const reportError = (error: GeolocationPositionError) => {
      if (error.code === error.PERMISSION_DENIED) {
        stopTracking();
      } else {
        setLocationStale(true);
      }
      propsRef.current.onError(error.code);
    };

    const updateLocation = (position: GeolocationPosition) => {
      if (!map || !isTracking) return;

      setLocationStale(false);
      const { longitude, latitude, accuracy } = position.coords;
      const center: [number, number] = [longitude, latitude];
      locationAccuracy = accuracy;
      const isFirstLocation = !locationMarker;
      if (isFirstLocation) {
        const dot = document.createElement('div');
        dot.className = 'maplibregl-user-location-dot';
        dot.style.zIndex = '3';
        locationMarker = new mapLib.Marker({
          element: dot,
          anchor: 'center',
          pitchAlignment: 'viewport',
        })
          .setLngLat(center)
          .addTo(map);

        accuracyElement = document.createElement('div');
        accuracyElement.className = 'maplibregl-user-location-accuracy-circle';
        accuracyElement.style.zIndex = '1';
        accuracyMarker = new mapLib.Marker({
          element: accuracyElement,
          anchor: 'center',
          pitchAlignment: 'map',
        })
          .setLngLat(center)
          .addTo(map);

        if (propsRef.current.isMobileViewport) {
          const directionMarkerElement = document.createElement('div');
          directionMarkerElement.className = 'maplibregl-user-location-direction-marker';
          directionMarkerElement.style.zIndex = '2';
          const direction = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          direction.setAttribute('viewBox', '0 0 96 96');
          direction.setAttribute('aria-hidden', 'true');
          direction.classList.add('maplibregl-user-location-direction');
          const definitions = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
          const gradient = document.createElementNS('http://www.w3.org/2000/svg', 'radialGradient');
          gradient.setAttribute('id', 'maplibregl-user-location-direction-gradient');
          gradient.setAttribute('gradientUnits', 'userSpaceOnUse');
          gradient.setAttribute('cx', '48');
          gradient.setAttribute('cy', '48');
          gradient.setAttribute('r', '64');
          [
            { offset: '0%', opacity: '0.32' },
            { offset: '55%', opacity: '0.16' },
            { offset: '100%', opacity: '0' },
          ].forEach(({ offset, opacity }) => {
            const stop = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
            stop.setAttribute('offset', offset);
            stop.setAttribute('stop-color', '#2563eb');
            stop.setAttribute('stop-opacity', opacity);
            gradient.append(stop);
          });
          definitions.append(gradient);
          direction.append(definitions);
          const fieldOfView = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          fieldOfView.setAttribute('d', 'M48 48 4 25 A57 57 0 0 1 92 25 Z');
          fieldOfView.setAttribute('fill', 'url(#maplibregl-user-location-direction-gradient)');
          direction.append(fieldOfView);
          directionMarkerElement.append(direction);
          directionMarker = new mapLib.Marker({
            element: directionMarkerElement,
            anchor: 'center',
            rotationAlignment: 'map',
            pitchAlignment: 'map',
          })
            .setLngLat(center)
            .addTo(map);
        }
      } else {
        animateMarkerLocation(center);
      }

      if (isFirstLocation) updateAccuracyCircle();

      if (shouldFollowLocation) {
        map.easeTo({
          center,
          zoom: Math.max(map.getZoom(), Math.min(16, map.getMaxZoom())),
          duration: isFirstLocation ? 800 : 500,
        });
      }
      button.classList.remove('maplibregl-ctrl-geolocate-waiting');
      propsRef.current.onLocationUpdate(longitude, latitude, accuracy);
    };

    return {
      onAdd(nextMap) {
        map = nextMap;
        propsRef.current.onSearchActionReady(() => {
          if (isTracking && shouldFollowLocation) {
            shouldFollowLocation = false;
            updateButtonLabel();
          }
        });
        propsRef.current.onStopTrackingReady?.(stopTracking);
        map.on('zoom', updateAccuracyCircle);
        map.on('move', updateAccuracyCircle);
        map.on('rotate', updateAccuracyCircle);
        map.on('pitch', updateAccuracyCircle);
        map.on('dragstart', stopFollowingLocationOnUserInteraction);
        map.on('zoomstart', stopFollowingLocationOnUserInteraction);
        map.on('boxzoomstart', stopFollowingLocationOnUserInteraction);
        map.getContainer()
          .querySelectorAll<HTMLButtonElement>('.maplibregl-ctrl-geolocate')
          .forEach((existingButton) => {
            existingButton.closest('.maplibregl-ctrl-group')?.remove();
          });
        const container = document.createElement('div');
        container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
        button = document.createElement('button');
        buttonRef.current = button;
        button.type = 'button';
        button.className = 'maplibregl-ctrl-geolocate';
        button.setAttribute('aria-pressed', 'false');
        const icon = document.createElement('span');
        icon.className = 'maplibregl-ctrl-icon';
        icon.setAttribute('aria-hidden', 'true');
        button.append(icon);
        container.append(button);

        const isSupported = window.isSecureContext && 'geolocation' in navigator;
        updateButtonLabel();
        button.disabled = !isSupported;
        button.addEventListener('click', () => {
          if (isTracking) {
            if (shouldFollowLocation) {
              if (propsRef.current.onRequestStopTracking?.()) {
                return;
              }
              stopTracking();
              return;
            }

            shouldFollowLocation = true;
            updateButtonLabel();
            if (map && locationMarker) {
              const { lng, lat } = locationMarker.getLngLat();
              map.flyTo({
                center: [lng, lat],
                zoom: Math.max(map.getZoom(), Math.min(16, map.getMaxZoom())),
                duration: 1000,
              });
            }
            return;
          }
          if (!map || !isSupported) return;

          isTracking = true;
          shouldFollowLocation = true;
          button.classList.add(
            'maplibregl-ctrl-geolocate-active',
            'maplibregl-ctrl-geolocate-waiting',
          );
          button.setAttribute('aria-pressed', 'true');
          updateButtonLabel();
          propsRef.current.onTrackingChange(true);
          requestOrientationPermission();

          navigator.geolocation.getCurrentPosition(
            updateLocation,
            (error) => {
              if (error.code === error.PERMISSION_DENIED) reportError(error);
            },
            { enableHighAccuracy: false, maximumAge: 30000, timeout: 10000 },
          );
          watchId = navigator.geolocation.watchPosition(
            updateLocation,
            reportError,
            { enableHighAccuracy: true, maximumAge: 0, timeout: 60000 },
          );
        });

        return container;
      },
      onRemove() {
        stopTracking();
        propsRef.current.onSearchActionReady(null);
        propsRef.current.onStopTrackingReady?.(null);
        map?.off('zoom', updateAccuracyCircle);
        map?.off('move', updateAccuracyCircle);
        map?.off('rotate', updateAccuracyCircle);
        map?.off('pitch', updateAccuracyCircle);
        map?.off('dragstart', stopFollowingLocationOnUserInteraction);
        map?.off('zoomstart', stopFollowingLocationOnUserInteraction);
        map?.off('boxzoomstart', stopFollowingLocationOnUserInteraction);
        buttonRef.current = null;
        map = null;
      },
    };
  }, { position: 'bottom-right' });

  useEffect(() => {
    propsRef.current = {
      language,
      isMobileViewport,
      onTrackingChange,
      onSearchActionReady,
      onStopTrackingReady,
      onRequestStopTracking,
      onError,
      onLocationUpdate,
      onHeadingUpdate,
    };
    const button = buttonRef.current;
    if (!button) return;
    const isSupported = window.isSecureContext && 'geolocation' in navigator;
    const isTracking = button.getAttribute('aria-pressed') === 'true';
    const isFollowing = button.dataset.following === 'true';
    const label = !isSupported
      ? (language === 'zh' ? '定位服務不可用' : 'Location unavailable')
      : isTracking
        ? isFollowing
          ? (language === 'zh' ? '停止即時定位' : 'Stop live location')
          : (language === 'zh' ? '重新跟隨即時定位' : 'Resume live location')
        : (language === 'zh' ? '實時定位' : 'Live location');
    button.setAttribute('aria-label', label);
    button.title = label;
  }, [control, isMobileViewport, language, onError, onHeadingUpdate, onLocationUpdate, onRequestStopTracking, onSearchActionReady, onStopTrackingReady, onTrackingChange]);

  return null;
}

type ThreeDModeControlProps = {
  language: 'zh' | 'en';
  isEnabled: boolean;
  onToggle: () => void;
};

function ThreeDModeControl({ language, isEnabled, onToggle }: ThreeDModeControlProps) {
  const propsRef = useRef({ language, isEnabled, onToggle });
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const control = useControl(() => ({
    onAdd(map) {
      map.getContainer().querySelectorAll('.maplibregl-ctrl-fullscreen').forEach((existingButton) => {
        if (existingButton.textContent?.trim() === '3D') {
          existingButton.closest('.maplibregl-ctrl-group')?.remove();
        }
      });
      const container = document.createElement('div');
      container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'maplibregl-ctrl-fullscreen';
      button.setAttribute('aria-pressed', 'false');
      button.textContent = '3D';
      button.style.display = 'flex';
      button.style.alignItems = 'center';
      button.style.justifyContent = 'center';
      button.style.fontSize = '10px';
      button.style.fontWeight = '700';
      button.addEventListener('click', () => propsRef.current.onToggle());
      buttonRef.current = button;
      container.append(button);
      return container;
    },
    onRemove() {
      buttonRef.current = null;
    },
  }), { position: 'bottom-right' });

  useEffect(() => {
    propsRef.current = { language, isEnabled, onToggle };
    const button = buttonRef.current;
    if (!button) return;

    button.closest('.maplibregl-map')
      ?.querySelectorAll('.maplibregl-ctrl-fullscreen')
      .forEach((existingButton) => {
        if (existingButton !== button && existingButton.textContent?.trim() === '3D') {
          existingButton.closest('.maplibregl-ctrl-group')?.remove();
        }
      });

    const label = language === 'zh'
      ? (isEnabled ? '退出 3D 模式' : '進入 3D 模式')
      : (isEnabled ? 'Exit 3D mode' : 'Enter 3D mode');
    button.setAttribute('aria-label', label);
    button.title = label;
    button.setAttribute('aria-pressed', String(isEnabled));
    button.style.backgroundColor = isEnabled ? '#059669' : '';
    button.style.color = isEnabled ? '#ffffff' : '';
  }, [control, isEnabled, language, onToggle]);

  return null;
}

export default function MapPageClient() {
  const { language } = useLanguage();
  const { user, isAuthorized, isLoading: isAuthLoading, openAuthReminder, profile } = useAuth();
  const isCloudSyncEnabled = Boolean(profile?.map_cloud_sync_enabled);
  const { isAccountOpen, setIsAccountOpen } = useSpeciesPanel();
  const prefersReducedMotion = useReducedMotion();
  const offlineRouting = useOfflineRouting();
  const offlineBasemap = useOfflineBasemap();
  const hasAutoSwitchedOfflineBasemapRef = useRef(false);

  // 離線底圖啟用時，確保同步切換至支援離線 PMTiles 的 OpenMapTiles 底圖（不依賴 navigator.onLine）
  useEffect(() => {
    if (
      offlineBasemap.isEnabled
      && !hasAutoSwitchedOfflineBasemapRef.current
    ) {
      hasAutoSwitchedOfflineBasemapRef.current = true;
      setCurrentStyleId('openmaptiles-bright');
    }
  }, [offlineBasemap.isEnabled]);
  const calculateOfflineRoute = offlineRouting.calculateRoute;
  const [selectedSpeciesGrids, setSelectedSpeciesGrids] = useState<SelectedSpeciesGrid[]>([]);
  const [speciesGridStates, setSpeciesGridStates] = useState<
    Record<string, SpeciesDistributionGridState>
  >({});
  const speciesGridPanelBoundsRef = useRef<HTMLDivElement>(null);
  const speciesGridPanelDragControls = useDragControls();
  const [selectedSpeciesGrid, setSelectedSpeciesGrid] = useState<{
    gridId: string;
    speciesKeys: string[];
    activeSpeciesKey: string;
  } | null>(null);
  const [hoveredSpeciesGrid, setHoveredSpeciesGrid] = useState<HoveredSpeciesGrid | null>(null);
  const [isSpeciesGridLegendOpen, setIsSpeciesGridLegendOpen] = useState(true);
  const [speciesColorPicker, setSpeciesColorPicker] = useState<{
    speciesKey: string;
    anchor: HTMLButtonElement;
    left: number;
    top: number;
  } | null>(null);
  const speciesColorPickerRef = useRef<HTMLDivElement>(null);
  const [speciesSourceFilter, setSpeciesSourceFilter] = useState<{
    speciesKey: string;
    anchor: HTMLButtonElement;
    left: number;
    top: number;
  } | null>(null);
  const speciesSourceFilterRef = useRef<HTMLDivElement>(null);
  const [activeSidebarPanel, setActiveSidebarPanel] = useState<MapSidebarPanelId | null>('species');
  const [weatherPanelTab, setWeatherPanelTab] = useState<WeatherPanelTab>('overview');
  const isMapSidebarCollapsed = activeSidebarPanel === null;
  const toggleSidebarPanel = useCallback((panel: MapSidebarPanelId) => {
    setActiveSidebarPanel((current) => (current === panel ? null : panel));
  }, []);

  const weather = useHongKongWeather({
    language,
    isWeatherPanelOpen: activeSidebarPanel === 'weather',
  });

  const handleFocusWeatherStation = useCallback((feature: SelectedWeatherFeature) => {
    const map = mapRef.current?.getMap();
    if (map) {
      map.flyTo({
        center: feature.coordinates,
        zoom: Math.max(map.getZoom(), 12.2),
        duration: 700,
      });
    }
    weather.setSelectedFeature(feature);
    if (window.innerWidth <= 1100) {
      setActiveSidebarPanel(null);
    }
  }, [weather]);

  useEffect(() => {
    if (window.innerWidth <= 1100) {
      setActiveSidebarPanel(null);
    }
  }, []);
  const speciesGridRequestsRef = useRef(new globalThis.Map<string, AbortController>());
  const [currentStyleId, setCurrentStyleId] = useState(DEFAULT_BASEMAP_ID);
  const [isBasemapPickerOpen, setIsBasemapPickerOpen] = useState(false);
  const [hasOpenedBasemapPicker, setHasOpenedBasemapPicker] = useState(false);
  const [isTerrainPickerOpen, setIsTerrainPickerOpen] = useState(false);
  const [isHabitatPickerOpen, setIsHabitatPickerOpen] = useState(false);
  const [isElevationPanelVisible, setIsElevationPanelVisible] = useState(false);
  const [isHillshadeEnabled, setIsHillshadeEnabled] = useState(false);
  const [is3DModeEnabled, setIs3DModeEnabled] = useState(false);
  const [are3DBuildingsEnabled, setAre3DBuildingsEnabled] = useState(false);
  const hillshadeBefore3DRef = useRef<boolean | null>(null);
  const buildingHeightScaleRef = useRef(0);
  const speciesColorPickerAnchor = speciesColorPicker?.anchor;
  const speciesColorPickerSpeciesKey = speciesColorPicker?.speciesKey;
  const speciesSourceFilterAnchor = speciesSourceFilter?.anchor;
  const speciesSourceFilterSpeciesKey = speciesSourceFilter?.speciesKey;

  useEffect(() => {
    if (!speciesColorPickerAnchor || !speciesColorPickerSpeciesKey) return;
    if (!window.matchMedia('(max-width: 639px), (pointer: coarse)').matches) {
      speciesColorPickerRef.current?.querySelector('input')?.focus();
    }

    const handlePointerDown = (event: globalThis.PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (
        speciesColorPickerAnchor.contains(event.target)
        || speciesColorPickerRef.current?.contains(event.target)
      ) return;
      setSpeciesColorPicker(null);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setSpeciesColorPicker(null);
      speciesColorPickerAnchor.focus();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [speciesColorPickerAnchor, speciesColorPickerSpeciesKey]);

  useLayoutEffect(() => {
    if (!speciesColorPicker) return;

    const keepPickerInViewport = () => {
      const picker = speciesColorPickerRef.current;
      if (!picker) return;

      const { width, height } = picker.getBoundingClientRect();
      const anchorBounds = speciesColorPicker.anchor.getBoundingClientRect();
      const margin = 12;
      const maxLeft = Math.max(margin, window.innerWidth - width - margin);
      const maxTop = Math.max(margin, window.innerHeight - height - margin);
      const left = Math.min(Math.max(anchorBounds.left, margin), maxLeft);
      const preferredTop = anchorBounds.bottom + height + margin <= window.innerHeight - margin
        ? anchorBounds.bottom + margin
        : anchorBounds.top - height - margin;
      const top = Math.min(Math.max(preferredTop, margin), maxTop);

      setSpeciesColorPicker((current) => {
        if (!current || current.speciesKey !== speciesColorPicker.speciesKey) return current;
        if (current.left === left && current.top === top) return current;
        return { ...current, left, top };
      });
    };

    keepPickerInViewport();
    window.addEventListener('resize', keepPickerInViewport);
    window.visualViewport?.addEventListener('resize', keepPickerInViewport);
    return () => {
      window.removeEventListener('resize', keepPickerInViewport);
      window.visualViewport?.removeEventListener('resize', keepPickerInViewport);
    };
  }, [speciesColorPicker]);

  useEffect(() => {
    if (!speciesSourceFilterAnchor || !speciesSourceFilterSpeciesKey) return;

    const handlePointerDown = (event: globalThis.PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (
        speciesSourceFilterAnchor.contains(event.target)
        || speciesSourceFilterRef.current?.contains(event.target)
      ) return;
      setSpeciesSourceFilter(null);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setSpeciesSourceFilter(null);
      speciesSourceFilterAnchor.focus();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [speciesSourceFilterAnchor, speciesSourceFilterSpeciesKey]);

  useLayoutEffect(() => {
    if (!speciesSourceFilter) return;

    const keepFilterInViewport = () => {
      const popover = speciesSourceFilterRef.current;
      if (!popover) return;

      const width = popover.offsetWidth;
      const height = popover.offsetHeight;
      const anchorBounds = speciesSourceFilter.anchor.getBoundingClientRect();
      const margin = 12;
      const maxLeft = Math.max(margin, window.innerWidth - width - margin);
      const maxTop = Math.max(margin, window.innerHeight - height - margin);
      const left = Math.min(Math.max(anchorBounds.left, margin), maxLeft);
      const preferredTop = anchorBounds.bottom + height + margin <= window.innerHeight - margin
        ? anchorBounds.bottom + margin
        : anchorBounds.top - height - margin;
      const top = Math.min(Math.max(preferredTop, margin), maxTop);

      setSpeciesSourceFilter((current) => {
        if (!current || current.speciesKey !== speciesSourceFilter.speciesKey) return current;
        if (current.left === left && current.top === top) return current;
        return { ...current, left, top };
      });
    };

    keepFilterInViewport();
    window.addEventListener('resize', keepFilterInViewport);
    window.visualViewport?.addEventListener('resize', keepFilterInViewport);
    return () => {
      window.removeEventListener('resize', keepFilterInViewport);
      window.visualViewport?.removeEventListener('resize', keepFilterInViewport);
    };
  }, [speciesSourceFilter]);
  const [areContoursEnabled, setAreContoursEnabled] = useState(false);
  const [areHabitatsEnabled, setAreHabitatsEnabled] = useState(false);
  const [protectedAreaSelection, setProtectedAreaSelection] = useState<Set<ProtectedAreaLayerId>>(
    () => new Set(),
  );
  const protectedAreaSelectionRef = useRef(protectedAreaSelection);
  const previousProtectedAreaSelectionRef = useRef(new Set<ProtectedAreaLayerId>());
  const [protectedAreaData, setProtectedAreaData] = useState<
    Partial<Record<ProtectedAreaLayerId, FeatureCollection>>
  >({});
  const protectedAreaDataRef = useRef(protectedAreaData);
  const protectedAreaFullDataRef = useRef<
    Partial<Record<ProtectedAreaLayerId, FeatureCollection>>
  >({});
  const protectedAreaRequestControllersRef = useRef<
    Partial<Record<ProtectedAreaLayerId, AbortController>>
  >({});
  const protectedAreaRequestKeysRef = useRef<
    Partial<Record<ProtectedAreaLayerId, string>>
  >({});
  const [protectedAreaHover, setProtectedAreaHover] = useState<{
    layerId: ProtectedAreaLayerId;
    name: string;
    coordinates: [number, number];
  } | null>(null);
  const [protectedAreaLoading, setProtectedAreaLoading] = useState<Set<ProtectedAreaLayerId>>(
    () => new Set(),
  );
  const [protectedAreaErrors, setProtectedAreaErrors] = useState<
    Partial<Record<ProtectedAreaLayerId, boolean>>
  >({});
  const [areLotsEnabled, setAreLotsEnabled] = useState(false);
  const [areGlaEnabled, setAreGlaEnabled] = useState(false);
  const [areWaypointsVisible, setAreWaypointsVisible] = useState(true);
  const [areTracksVisible, setAreTracksVisible] = useState(true);
  const [mapZoom, setMapZoom] = useState(0);
  const [glaData, setGlaData] = useState<FeatureCollection>({
    type: 'FeatureCollection',
    features: [],
  });
  const [isGlaLoading, setIsGlaLoading] = useState(false);
  const [glaLoadError, setGlaLoadError] = useState<string | null>(null);
  const [habitatFetchSelection, setHabitatFetchSelection] = useState<Set<HabitatTypeId>>(
    () => new Set(HABITAT_TYPES.map(({ id }) => id)),
  );
  const [habitatDisplaySelection, setHabitatDisplaySelection] = useState<Set<HabitatTypeId>>(
    () => new Set(HABITAT_TYPES.map(({ id }) => id)),
  );
  const [habitatData, setHabitatData] = useState<
    Partial<Record<HabitatTypeId, FeatureCollection>>
  >({});
  const habitatDataRef = useRef(habitatData);
  const habitatSourceUpdateStartedAtRef = useRef<Partial<Record<HabitatTypeId, number>>>({});
  const habitatLoadedTypesRef = useRef<{
    bounds: [number, number, number, number] | null;
    loaded: Set<HabitatTypeId>;
  }>({ bounds: null, loaded: new Set() });
  const [habitatHover, setHabitatHover] = useState<{
    type: HabitatTypeId;
    coordinates: RoutePoint;
  } | null>(null);
  const [selectedPolygonHighlight, setSelectedPolygonHighlight] = useState<
    | {
      kind: 'protected-area';
      layerId: ProtectedAreaLayerId;
      color: string;
      feature: FeatureCollection['features'][number];
      selectionId: number;
    }
    | {
      kind: 'habitat';
      habitatId: HabitatTypeId;
      color: string;
      feature: FeatureCollection['features'][number];
      selectionId: number;
    }
    | null
  >(null);
  const polygonSelectionCounterRef = useRef(0);
  const [renderedPolygonHighlight, setRenderedPolygonHighlight] = useState<{
    color: string;
    collection: FeatureCollection;
  }>(() => ({
    color: '#10B981',
    collection: { type: 'FeatureCollection', features: [] },
  }));
  const [isPolygonHighlightVisible, setIsPolygonHighlightVisible] = useState(false);
  const polygonHighlightClearTimerRef = useRef<number | null>(null);
  const clearSelectedPolygon = useCallback(() => {
    setSelectedPolygonHighlight(null);
    setProtectedAreaHover(null);
    setHabitatHover(null);
  }, []);
  const [isHabitatLoading, setIsHabitatLoading] = useState(false);
  const [loadingHabitatType, setLoadingHabitatType] = useState<HabitatTypeId | null>(null);
  const [habitatProgressCount, setHabitatProgressCount] = useState(0);
  const [hasHabitatError, setHasHabitatError] = useState(false);
  const isHabitatTooltipVisible = habitatHover !== null;
  const isSpeciesGridTooltipVisible = hoveredSpeciesGrid !== null;
  const [isHabitatZoomedIn, setIsHabitatZoomedIn] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const isLotZoomedIn = mapZoom >= LOT_LAYER_MIN_ZOOM;
  const isGlaZoomedIn = mapZoom >= GLA_LAYER_MIN_ZOOM;
  const loadProtectedArea = useCallback((
    layer: (typeof PROTECTED_AREA_LAYERS)[number],
  ) => {
    const requestKey = 'local';
    const activeController = protectedAreaRequestControllersRef.current[layer.id];
    if (
      activeController
      && !activeController.signal.aborted
      && protectedAreaRequestKeysRef.current[layer.id] === requestKey
    ) return;
    activeController?.abort();

    const updateLayerData = (collection: FeatureCollection) => {
      const nextData = { ...protectedAreaDataRef.current, [layer.id]: collection };
      protectedAreaDataRef.current = nextData;
      setProtectedAreaData(nextData);
    };
    const fullData = protectedAreaFullDataRef.current[layer.id];
    if (fullData) {
      updateLayerData(fullData);
      return;
    }

    const controller = new AbortController();
    protectedAreaRequestControllersRef.current[layer.id] = controller;
    protectedAreaRequestKeysRef.current[layer.id] = requestKey;
    setProtectedAreaErrors((current) => {
      const next = { ...current };
      delete next[layer.id];
      return next;
    });
    setProtectedAreaLoading((current) => new Set(current).add(layer.id));

    void (async () => {
      try {
        const response = await fetch(
          `/data/conservation-layers/simplified-5m/compressed/${layer.id}.geojson.br`,
          {
            signal: controller.signal,
          },
        );
        if (!response.ok) {
          throw new Error(`Local protected-area GeoJSON request failed (${response.status})`);
        }
        const collection: unknown = await response.json();
        if (!isProtectedAreaFeatureCollection(collection)) {
          throw new Error(`Invalid local protected-area GeoJSON for ${layer.id}`);
        }

        if (
          controller.signal.aborted
          || protectedAreaRequestControllersRef.current[layer.id] !== controller
        ) return;

        const smoothedCollection = smoothProtectedAreaCollection(collection);
        protectedAreaFullDataRef.current[layer.id] = smoothedCollection;
        updateLayerData(smoothedCollection);
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error(`Failed to load ${layer.id} protected-area features:`, error);
          setProtectedAreaErrors((current) => ({ ...current, [layer.id]: true }));
        }
      } finally {
        if (protectedAreaRequestControllersRef.current[layer.id] === controller) {
          delete protectedAreaRequestControllersRef.current[layer.id];
          delete protectedAreaRequestKeysRef.current[layer.id];
          setProtectedAreaLoading((current) => {
            const next = new Set(current);
            next.delete(layer.id);
            return next;
          });
        }
      }
    })();
  }, []);
  useEffect(() => {
    protectedAreaSelectionRef.current = protectedAreaSelection;
  }, [protectedAreaSelection]);

  useEffect(() => {
    const requestControllers = protectedAreaRequestControllersRef.current;
    if (mapReady) {
      for (const layer of PROTECTED_AREA_LAYERS) {
        if (protectedAreaSelectionRef.current.has(layer.id)) {
          loadProtectedArea(layer);
        }
      }
    }

    return () => {
      for (const layer of PROTECTED_AREA_LAYERS) {
        requestControllers[layer.id]?.abort();
      }
    };
  }, [loadProtectedArea, mapReady]);

  useEffect(() => {
    const previousSelection = previousProtectedAreaSelectionRef.current;
    const newlySelectedLayers = PROTECTED_AREA_LAYERS.filter(({ id }) => (
      protectedAreaSelection.has(id) && !previousSelection.has(id)
    ));
    previousProtectedAreaSelectionRef.current = protectedAreaSelection;

    for (const layer of PROTECTED_AREA_LAYERS) {
      if (!protectedAreaSelection.has(layer.id)) {
        protectedAreaRequestControllersRef.current[layer.id]?.abort();
      }
    }

    if (!mapReady) return;

    for (const layer of newlySelectedLayers) {
      loadProtectedArea(layer);
    }
  }, [loadProtectedArea, mapReady, protectedAreaSelection]);
  const [hillshadeSourceId, setHillshadeSourceId] = useState<HillshadeSourceId>('arcgisWorldHillshade');
  const [contourDemSourceId, setContourDemSourceId] = useState<ContourSourceId>('mapterhorn');
  const [terrainDemSourceId, setTerrainDemSourceId] = useState<ThreeDTerrainSourceId>(THREE_D_DEM_SOURCE_ID);
  const [terrainReady, setTerrainReady] = useState(false);
  const [routeDirectionImageStyleId, setRouteDirectionImageStyleId] = useState<string | null>(null);
  const [hillshadeBeforeId, setHillshadeBeforeId] = useState<string | undefined>(undefined);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationSearchQuery, setLocationSearchQuery] = useState('');
  const [isLocationSearchExpanded, setIsLocationSearchExpanded] = useState(false);
  const [locationSuggestions, setLocationSuggestions] = useState<LocationSearchResult[]>([]);
  const [selectedLocationResults, setSelectedLocationResults] = useState<LocationSearchResult[]>([]);
  const [isLocationSearchLoading, setIsLocationSearchLoading] = useState(false);
  const [locationSearchError, setLocationSearchError] = useState<string | null>(null);
  const [areLocationSuggestionsOpen, setAreLocationSuggestionsOpen] = useState(false);
  const [isLocationTracking, setIsLocationTracking] = useState(false);
  const [routeFailurePopup, setRouteFailurePopup] = useState<{ error: string; privateRoadsAllowed: boolean } | null>(null);
  const [incompleteTrackPopup, setIncompleteTrackPopup] = useState<{ routeId: string } | null>(null);
  const [deleteTrackConfirm, setDeleteTrackConfirm] = useState<{ routeId: string; routeName: string } | null>(null);
  const [stopLocationTrackingConfirmOpen, setStopLocationTrackingConfirmOpen] = useState(false);
  const [exitMapConfirmIntent, setExitMapConfirmIntent] = useState<'back' | 'home' | null>(null);

  const isAccountOpenRef = useRef(isAccountOpen);
  const activeSidebarPanelRef = useRef(activeSidebarPanel);
  const exitMapConfirmIntentRef = useRef(exitMapConfirmIntent);
  const isAllowingExitRef = useRef(false);
  const isGuardReadyRef = useRef(false);
  const ignoreOwnPopCountRef = useRef(0);
  const closingByPopStateRef = useRef(false);
  const prevSidebarOpenRef = useRef(false);
  const prevAccountOpenRef = useRef(false);

  const pushGuardLayer = useCallback((layer: 'base' | 'sidebar' | 'account') => {
    const currentState = (typeof window.history.state === 'object' && window.history.state !== null)
      ? window.history.state as Record<string, unknown>
      : {};
    window.history.pushState({ ...currentState, hkMapGuardLayer: layer }, '', window.location.href);
  }, []);

  useEffect(() => {
    isAccountOpenRef.current = isAccountOpen;
  }, [isAccountOpen]);
  useEffect(() => {
    activeSidebarPanelRef.current = activeSidebarPanel;
  }, [activeSidebarPanel]);
  useEffect(() => {
    exitMapConfirmIntentRef.current = exitMapConfirmIntent;
  }, [exitMapConfirmIntent]);

  // 1. 延遲至 Next.js 路由完成穩定後，才推入基底返回哨兵（避免從主頁切入 /gis 時誤觸發 popstate）
  useEffect(() => {
    if (!isAuthorized) return;
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      const currentLayer = (window.history.state as { hkMapGuardLayer?: string } | null)?.hkMapGuardLayer;
      if (!currentLayer) {
        pushGuardLayer('base');
      }
      isGuardReadyRef.current = true;
    }, 250);

    const handlePopState = (event: PopStateEvent) => {
      if (isAllowingExitRef.current) return;
      if (isMobileBackPopState(event)) return;
      if (ignoreOwnPopCountRef.current > 0) {
        ignoreOwnPopCountRef.current -= 1;
        return;
      }
      if (!isGuardReadyRef.current) return;

      if (window.innerWidth <= 1100) {
        if (isAccountOpenRef.current) {
          closingByPopStateRef.current = true;
          setIsAccountOpen(false);
          window.setTimeout(() => { closingByPopStateRef.current = false; }, 0);
          return;
        }

        if (activeSidebarPanelRef.current !== null) {
          closingByPopStateRef.current = true;
          setActiveSidebarPanel(null);
          window.setTimeout(() => { closingByPopStateRef.current = false; }, 0);
          return;
        }
      }

      if (exitMapConfirmIntentRef.current === null) {
        setExitMapConfirmIntent('back');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isAuthorized, pushGuardLayer, setIsAccountOpen]);

  // 2. 行動版開啟側欄時於真實使用者點擊下推入 'sidebar' 層；手動按 X 關閉時同步彈出該層
  useEffect(() => {
    const isSidebarOpenNow = activeSidebarPanel !== null;
    const wasSidebarOpen = prevSidebarOpenRef.current;
    prevSidebarOpenRef.current = isSidebarOpenNow;

    if (!isGuardReadyRef.current || window.innerWidth > 1100) return;

    if (isSidebarOpenNow && !wasSidebarOpen) {
      const currentLayer = (window.history.state as { hkMapGuardLayer?: string } | null)?.hkMapGuardLayer;
      if (currentLayer !== 'sidebar' && currentLayer !== 'account') {
        pushGuardLayer('sidebar');
      }
    } else if (!isSidebarOpenNow && wasSidebarOpen && !closingByPopStateRef.current) {
      const currentLayer = (window.history.state as { hkMapGuardLayer?: string } | null)?.hkMapGuardLayer;
      if (currentLayer === 'sidebar') {
        ignoreOwnPopCountRef.current += 1;
        window.history.back();
      }
    }
  }, [activeSidebarPanel, pushGuardLayer]);

  // 3. 行動版開啟帳戶面板時於真實使用者點擊下推入 'account' 層；手動按 X 關閉時同步彈出該層
  useEffect(() => {
    const wasAccountOpen = prevAccountOpenRef.current;
    prevAccountOpenRef.current = isAccountOpen;

    if (!isGuardReadyRef.current || window.innerWidth > 1100) return;

    if (isAccountOpen && !wasAccountOpen) {
      const currentLayer = (window.history.state as { hkMapGuardLayer?: string } | null)?.hkMapGuardLayer;
      if (currentLayer !== 'account') {
        pushGuardLayer('account');
      }
    } else if (!isAccountOpen && wasAccountOpen && !closingByPopStateRef.current) {
      const currentLayer = (window.history.state as { hkMapGuardLayer?: string } | null)?.hkMapGuardLayer;
      if (currentLayer === 'account') {
        ignoreOwnPopCountRef.current += 1;
        window.history.back();
      }
    }
  }, [isAccountOpen, pushGuardLayer]);
  const [liveLocationCoordinates, setLiveLocationCoordinates] = useState<{
    longitude: number;
    latitude: number;
    accuracy: number;
  } | null>(null);
  const [coordinateSystem, setCoordinateSystem] = useState<'wgs84' | 'hk1980'>('wgs84');
  const [deviceHeading, setDeviceHeading] = useState<number | null>(null);
  const closeMapPanels = () => {
    setIsBasemapPickerOpen(false);
    setIsTerrainPickerOpen(false);
    setIsHabitatPickerOpen(false);
    setIsLocationSearchExpanded(false);
    setAreLocationSuggestionsOpen(false);
    setActiveWaypointMenu(null);
    setWaypointMenu(null);
  };
  const [routes, setRoutes] = useState<PlannedRoute[]>(() => [{
    id: 'route-1', name: 'Route 1', color: ROUTE_COLORS[0], enabled: false, allowPrivateRoads: false,
    profile: 'foot', anchors: [], routedAnchors: [], coordinates: [], busy: false, error: null,
    useOfflineRouting: false, createdAt: Date.now(),
  }]);
  const [activeRouteId, setActiveRouteId] = useState('route-1');
  const {
    syncStatus: trackSyncStatus,
    syncError: trackSyncError,
    trackSyncStates,
    syncNow: syncTracksNow,
    flushSync: flushTrackSync,
  } = useTrackSync({
    userId: user?.id ?? null,
    enabled: isCloudSyncEnabled,
    routes,
    setRoutes,
    setActiveRouteId,
  });
  const {
    snapshot: trailRecorder,
    startRecording: startTrailRecording,
    pauseRecording: pauseTrailRecording,
    resumeRecording: resumeTrailRecording,
    stopRecording: stopTrailRecording,
    requestBackgroundPermission: requestTrailBackgroundPermission,
    openBatterySettings: openTrailBatterySettings,
  } = useTrailRecorder(language);
  const [playbackState, setPlaybackState] = useState<{
    trackId: string;
    trackName: string;
    profile: 'foot' | 'bike';
    coordinates: RouteCoordinate[];
    createdAt: number;
    storedSamples: TrackSamplePoint[] | null;
    estimatedSpeedConfig: EstimatedSpeedConfig;
    timeline: PlaybackTimeline;
  } | null>(null);
  const [isTrailPanelOpen, setIsTrailPanelOpen] = useState(false);
  const [followPlaybackCamera, setFollowPlaybackCamera] = useState(true);
  const followPlaybackCameraRef = useRef(followPlaybackCamera);
  useEffect(() => {
    followPlaybackCameraRef.current = followPlaybackCamera;
    // 在播放軌跡且開啟跟隨模式時，自動關閉實時定位跟隨，避免兩個鏡頭跟隨模式互搶
    if (playbackState && followPlaybackCamera) {
      stopFollowingLiveLocationRef.current?.();
    }

    // 播放 + 跟隨模式開啟時，鎖定手動縮放地圖；關閉跟隨模式或停止播放時恢復手動縮放
    const mapInstance = mapRef.current?.getMap();
    if (!mapInstance) return;
    const shouldLockZoom = Boolean(playbackState && followPlaybackCamera);
    if (shouldLockZoom) {
      mapInstance.scrollZoom.disable();
      mapInstance.doubleClickZoom.disable();
      mapInstance.touchZoomRotate.disable();
      mapInstance.boxZoom.disable();
    } else {
      mapInstance.scrollZoom.enable();
      mapInstance.doubleClickZoom.enable();
      mapInstance.touchZoomRotate.enable();
      mapInstance.boxZoom.enable();
      // 關閉播放跟隨模式時同步清除殘留 padding，避免後續手動定位／實時定位偏移
      mapInstance.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
    }
  }, [followPlaybackCamera, playbackState]);

  // 關閉高度圖時同步清除殘留的 MapLibre 相機 padding，確保實時定位與其他鏡頭移動皆精準置中
  useEffect(() => {
    if (isElevationPanelVisible) return;
    const mapInstance = mapRef.current?.getMap();
    if (!mapInstance) return;
    mapInstance.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
  }, [isElevationPanelVisible]);

  useEffect(() => () => {
    const mapInstance = mapRef.current?.getMap();
    if (!mapInstance) return;
    mapInstance.scrollZoom.enable();
    mapInstance.doubleClickZoom.enable();
    mapInstance.touchZoomRotate.enable();
    mapInstance.boxZoom.enable();
  }, []);

  const playbackMarkerRef = useRef<MapLibreMarker | null>(null);
  const playbackMarkerDotRef = useRef<HTMLDivElement | null>(null);
  const playbackMarkerPingRef = useRef<HTMLSpanElement | null>(null);
  const lastPlaybackSourceUpdateRef = useRef(0);
  const lastPlaybackPaddingBottomRef = useRef<number | null>(null);
  const playbackZoomTransitionUntilRef = useRef(0);

  const clearPlaybackOverlay = useCallback(() => {
    lastPlaybackPaddingBottomRef.current = null;
    playbackZoomTransitionUntilRef.current = 0;
    if (playbackMarkerRef.current) {
      playbackMarkerRef.current.remove();
      playbackMarkerRef.current = null;
      playbackMarkerDotRef.current = null;
      playbackMarkerPingRef.current = null;
    }
    const mapInstance = mapRef.current?.getMap();
    if (mapInstance) {
      const source = mapInstance.getSource('track-playback-progress-source') as GeoJSONSource | undefined;
      if (source) {
        source.setData({ type: 'FeatureCollection', features: [] });
      }
      // 清除播放跟隨或 fitBounds 遺留的底部 padding，避免實時定位／其他功能偏離畫面中央
      mapInstance.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
    }
  }, []);

  // 關閉播放或卸載時移除原生游標與清空進度線
  useEffect(() => {
    if (!playbackState) {
      clearPlaybackOverlay();
    }
  }, [clearPlaybackOverlay, playbackState]);

  useEffect(() => () => {
    clearPlaybackOverlay();
  }, [clearPlaybackOverlay]);

  // 60FPS 原生 MapLibre API 更新：不呼叫任何 React setState，讓地圖與游標絲滑跟隨
  const handlePlaybackFrameChange = useCallback((frame: PlaybackFrame) => {
    const mapInstance = mapRef.current?.getMap();
    if (!mapInstance) return;

    // 1. 絲滑鏡頭跟隨（進場縮放動畫期間暫不呼叫 jumpTo，避免中斷 transition）
    if (followPlaybackCameraRef.current) {
      const elevationPanel = document.querySelector<HTMLElement>('[data-route-elevation-panel="true"]');
      const mapRect = mapInstance.getContainer().getBoundingClientRect();
      const panelRect = elevationPanel?.getBoundingClientRect();
      const coveredBottomPx = panelRect
        ? Math.max(0, Math.round(mapRect.bottom - panelRect.top))
        : 0;
      if (lastPlaybackPaddingBottomRef.current !== coveredBottomPx) {
        lastPlaybackPaddingBottomRef.current = coveredBottomPx;
        mapInstance.setPadding({
          top: 0,
          left: 0,
          right: 0,
          bottom: coveredBottomPx,
        });
      }
      if (performance.now() >= playbackZoomTransitionUntilRef.current) {
        mapInstance.jumpTo({
          center: [frame.lng, frame.lat],
        });
      }
    } else {
      lastPlaybackPaddingBottomRef.current = null;
    }

    // 2. 原生 Marker 逐幀定位（外層保留給 MapLibre 定位，開啟 subpixelPositioning 消除整數像素抖動）
    if (!playbackMarkerRef.current) {
      const wrapper = document.createElement('div');
      wrapper.className = 'pointer-events-none';
      const container = document.createElement('div');
      container.className = 'relative flex h-5 w-5 items-center justify-center rounded-full border-2 border-white shadow-lg bg-emerald-500';
      const ping = document.createElement('span');
      ping.className = 'absolute inline-flex h-full w-full animate-ping rounded-full opacity-50 bg-emerald-400';
      const inner = document.createElement('span');
      inner.className = 'h-2 w-2 rounded-full bg-white';
      container.appendChild(ping);
      container.appendChild(inner);
      wrapper.appendChild(container);

      playbackMarkerDotRef.current = container;
      playbackMarkerPingRef.current = ping;
      playbackMarkerRef.current = new MapLibreMarkerConstructor({
        element: wrapper,
        anchor: 'center',
        subpixelPositioning: true,
      })
        .setLngLat([frame.lng, frame.lat])
        .addTo(mapInstance);
    } else {
      playbackMarkerRef.current.setLngLat([frame.lng, frame.lat]);
    }

    // 移動中綠點／原地停留轉琥珀色（直接操作 style 零 React re-render）
    if (playbackMarkerDotRef.current && playbackMarkerPingRef.current) {
      playbackMarkerDotRef.current.style.backgroundColor = '#10b981';
      playbackMarkerPingRef.current.style.backgroundColor = '#34d399';
    }

    // 3. 已完成路段高亮線（節流 80ms，使用原生 setData 避免每幀重建 GeoJSON）
    const now = performance.now();
    if (now - lastPlaybackSourceUpdateRef.current >= 80 && frame.progressCoordinates.length > 1) {
      lastPlaybackSourceUpdateRef.current = now;
      const source = mapInstance.getSource('track-playback-progress-source') as GeoJSONSource | undefined;
      if (source) {
        source.setData({
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: frame.progressCoordinates.map(([lon, lat, ele]) => (
              ele === undefined ? [lon, lat] : [lon, lat, ele]
            )),
          },
        });
      }
    }
  }, []);
  const lastRoutedConfigByRouteRef = useRef<globalThis.Map<string, string>>(new globalThis.Map());
  // 記錄進入編輯前的路線快照（null 表示該路線為本次新建尚未儲存）
  const trackEditSnapshotsRef = useRef<globalThis.Map<string, PlannedRoute | null>>(new globalThis.Map());
  const activeRouteIndex = Math.max(0, routes.findIndex((route) => route.id === activeRouteId));
  const activeRoute = routes[activeRouteIndex] ?? routes[0];
  const activeRouteColor = getRouteColor(activeRoute, activeRouteIndex);
  const isRouting = activeRoute.enabled;
  const allowPrivateRoads = activeRoute.allowPrivateRoads;
  const routeProfile = activeRoute.profile;
  const routeAnchors = activeRoute.anchors;
  const routedAnchors = activeRoute.routedAnchors;
  const routeCoordinates = activeRoute.coordinates;
  const routeBusy = activeRoute.busy;
  const routeError = activeRoute.error;
  const updateActiveRoute = useCallback((update: (route: PlannedRoute) => PlannedRoute) => {
    setRoutes((currentRoutes) => currentRoutes.map((route) => (
      route.id === activeRouteId ? update(route) : route
    )));
  }, [activeRouteId]);
  const setIsRouting = useCallback((value: boolean | ((current: boolean) => boolean)) => updateActiveRoute((route) => ({
    ...route, enabled: typeof value === 'function' ? value(route.enabled) : value,
  })), [updateActiveRoute]);
  const setAllowPrivateRoads = useCallback((value: boolean | ((current: boolean) => boolean)) => updateActiveRoute((route) => ({
    ...route, allowPrivateRoads: typeof value === 'function' ? value(route.allowPrivateRoads) : value,
  })), [updateActiveRoute]);
  const setRouteProfile = useCallback((profile: 'foot' | 'bike') => updateActiveRoute((route) => ({ ...route, profile })), [updateActiveRoute]);
  const setRouteAnchors = useCallback((value: RoutePoint[] | ((current: RoutePoint[]) => RoutePoint[])) => updateActiveRoute((route) => ({
    ...route, anchors: typeof value === 'function' ? value(route.anchors) : value,
  })), [updateActiveRoute]);
  const setRoutedAnchors = useCallback((routed: RoutePoint[]) => updateActiveRoute((route) => ({ ...route, routedAnchors: routed })), [updateActiveRoute]);
  const setRouteCoordinates = useCallback((coordinates: RouteCoordinate[]) => updateActiveRoute((route) => ({ ...route, coordinates })), [updateActiveRoute]);
  const setRouteBusy = useCallback((busy: boolean) => updateActiveRoute((route) => ({ ...route, busy })), [updateActiveRoute]);
  const setRouteError = useCallback((error: string | null) => updateActiveRoute((route) => ({ ...route, error })), [updateActiveRoute]);
  const setRouteOfflineMode = useCallback((enabled: boolean) => updateActiveRoute((route) => ({
    ...route,
    useOfflineRouting: enabled,
  })), [updateActiveRoute]);
  const [routeInsertPreview, setRouteInsertPreview] = useState<{ point: RoutePoint; index: number } | null>(null);
  const [routeProfileHover, setRouteProfileHover] = useState<{ coordinate: RoutePoint; distance: number; elevation: number } | null>(null);
  const [waypointMenu, setWaypointMenu] = useState<WaypointMenuState | null>(null);
  const [selectedRouteWaypointIndex, setSelectedRouteWaypointIndex] = useState<number | null>(null);
  const [hoveredRouteWaypointIndex, setHoveredRouteWaypointIndex] = useState<number | null>(null);
  const [isWaypointDetailZoom, setIsWaypointDetailZoom] = useState(false);
  const recordedTrackIdsRef = useRef<Set<string>>(new Set());
  const waypointMenuRef = useRef<HTMLDivElement>(null);

  // 判斷目前路線是否來自 GPX 匯入或即時軌跡錄製
  const isActiveRouteRecordedOrGpx = useMemo(() => {
    if (recordedTrackIdsRef.current.has(activeRoute.id)) return true;
    if (activeRoute.anchors.length === 0 && activeRoute.coordinates.length >= 2) return true;
    const samples = loadTrackSamples(activeRoute.id);
    return Boolean(samples && samples.length >= 2);
  }, [activeRoute.id, activeRoute.anchors.length, activeRoute.coordinates.length]);

  useEffect(() => {
    if (!waypointMenu) return;
    const handlePointerDown = (event: globalThis.PointerEvent) => {
      if (
        waypointMenuRef.current
        && event.target instanceof Node
        && waypointMenuRef.current.contains(event.target)
      ) {
        return;
      }
      setWaypointMenu(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setWaypointMenu(null);
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [waypointMenu]);
  const {
    waypoints: customWaypoints,
    setWaypoints: setCustomWaypoints,
    syncStatus: waypointSyncStatus,
    syncError: waypointSyncError,
    syncNow: syncWaypointsNow,
  } = useWaypointSync({
    userId: user?.id ?? null,
    enabled: isCloudSyncEnabled,
    storageKey: CUSTOM_WAYPOINTS_STORAGE_KEY,
  });
  const [activeWaypointMenu, setActiveWaypointMenu] = useState<{
    waypointId: string;
    anchorRect: DOMRect;
  } | null>(null);
  const [isWaypointAddMode, setIsWaypointAddMode] = useState(false);
  const pendingWaypointClickTimerRef = useRef<number | null>(null);

  const cancelPendingWaypointClick = useCallback(() => {
    if (pendingWaypointClickTimerRef.current !== null) {
      window.clearTimeout(pendingWaypointClickTimerRef.current);
      pendingWaypointClickTimerRef.current = null;
    }
  }, []);

  // 進入路線編輯模式時自動退出新增航點模式，避免點擊行為衝突
  useEffect(() => {
    if (isRouting) {
      cancelPendingWaypointClick();
      setIsWaypointAddMode(false);
      clearSelectedPolygon();
    }
  }, [isRouting, cancelPendingWaypointClick, clearSelectedPolygon]);

  // 控制被點擊多邊形的高亮淡入／淡出過渡動畫
  useEffect(() => {
    if (polygonHighlightClearTimerRef.current !== null) {
      window.clearTimeout(polygonHighlightClearTimerRef.current);
      polygonHighlightClearTimerRef.current = null;
    }

    if (selectedPolygonHighlight) {
      setRenderedPolygonHighlight({
        color: selectedPolygonHighlight.color,
        collection: {
          type: 'FeatureCollection',
          features: [selectedPolygonHighlight.feature],
        },
      });
      setIsPolygonHighlightVisible(false);
      let secondFrameId = 0;
      const firstFrameId = window.requestAnimationFrame(() => {
        secondFrameId = window.requestAnimationFrame(() => {
          setIsPolygonHighlightVisible(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(firstFrameId);
        if (secondFrameId) window.cancelAnimationFrame(secondFrameId);
      };
    }

    setIsPolygonHighlightVisible(false);
    polygonHighlightClearTimerRef.current = window.setTimeout(() => {
      polygonHighlightClearTimerRef.current = null;
      setRenderedPolygonHighlight((current) => ({
        ...current,
        collection: { type: 'FeatureCollection', features: [] },
      }));
    }, 300);
    return () => {
      if (polygonHighlightClearTimerRef.current !== null) {
        window.clearTimeout(polygonHighlightClearTimerRef.current);
        polygonHighlightClearTimerRef.current = null;
      }
    };
  }, [selectedPolygonHighlight]);

  // 點擊地圖畫布以外的任何其他元素，或按下 Escape 時自動回復多邊形高亮並關閉 tooltip
  const hasSelectedPolygon = selectedPolygonHighlight !== null
    || protectedAreaHover !== null
    || habitatHover !== null;
  useEffect(() => {
    if (!hasSelectedPolygon) return;

    const handlePointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target;
      const mapCanvas = mapRef.current?.getMap().getCanvas();
      if (target === mapCanvas) return;
      if (target instanceof Element && target.closest('.habitat-tooltip-popup')) return;
      clearSelectedPolygon();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        clearSelectedPolygon();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [hasSelectedPolygon, clearSelectedPolygon]);

  // 若目前高亮的多邊形所屬圖層被關閉或隱藏，自動清除高亮與 tooltip
  useEffect(() => {
    if (!selectedPolygonHighlight) return;
    if (selectedPolygonHighlight.kind === 'protected-area') {
      if (!protectedAreaSelection.has(selectedPolygonHighlight.layerId)) {
        clearSelectedPolygon();
      }
    } else if (
      !areHabitatsEnabled
      || !isHabitatZoomedIn
      || !habitatDisplaySelection.has(selectedPolygonHighlight.habitatId)
    ) {
      clearSelectedPolygon();
    }
  }, [
    areHabitatsEnabled,
    clearSelectedPolygon,
    habitatDisplaySelection,
    isHabitatZoomedIn,
    protectedAreaSelection,
    selectedPolygonHighlight,
  ]);

  // 切換新增航點模式時清理計時器與游標狀態
  useEffect(() => {
    if (!isWaypointAddMode) {
      cancelPendingWaypointClick();
      mapRef.current?.getMap().getCanvas().style.removeProperty('cursor');
    }
    return () => {
      cancelPendingWaypointClick();
    };
  }, [isWaypointAddMode, cancelPendingWaypointClick]);

  const createCustomWaypoint = useCallback((coordinates: [number, number]) => {
    setCustomWaypoints((current) => {
      const newWaypoint: CustomWaypoint = {
        id: `wp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: '',
        note: '',
        coordinates,
        color: WAYPOINT_COLOR_PRESETS[0].hex,
        createdAt: Date.now(),
      };
      return [...current, newWaypoint];
    });
  }, []);

  const updateCustomWaypoint = useCallback((
    id: string,
    patch: Partial<Pick<CustomWaypoint, 'name' | 'note' | 'color'>>,
  ) => {
    setCustomWaypoints((current) => current.map((waypoint) => (
      waypoint.id === id ? { ...waypoint, ...patch } : waypoint
    )));
  }, []);

  const moveCustomWaypoint = useCallback((id: string, coordinates: [number, number]) => {
    setCustomWaypoints((current) => current.map((waypoint) => (
      waypoint.id === id ? { ...waypoint, coordinates } : waypoint
    )));
    setActiveWaypointMenu((current) => (current?.waypointId === id ? null : current));
  }, []);

  const deleteCustomWaypoint = useCallback((id: string) => {
    setCustomWaypoints((current) => current.filter((waypoint) => waypoint.id !== id));
    setActiveWaypointMenu((current) => (current?.waypointId === id ? null : current));
  }, []);

  const clearAllCustomWaypoints = useCallback(() => {
    setCustomWaypoints([]);
    setActiveWaypointMenu(null);
  }, []);

  const addWaypointToRoute = useCallback((coordinates: [number, number]) => {
    setIsRouting(true);
    setRouteAnchors((points) => [...points, coordinates]);
  }, [setIsRouting, setRouteAnchors]);

  const zoomToWaypoint = useCallback((coordinates: [number, number]) => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    stopFollowingLiveLocationRef.current?.();
    const currentZoom = map.getZoom();
    const targetZoom = Math.min(map.getMaxZoom(), Math.max(currentZoom + 1.5, 16.5));
    map.stop();
    map.flyTo({
      center: coordinates,
      zoom: targetZoom,
      duration: 1100,
      curve: 1.42,
      easing: (t) => 1 - (1 - t) ** 3,
      essential: true,
    });
  }, []);

  const renameRoute = useCallback((routeId: string, name: string) => {
    setRoutes((currentRoutes) => currentRoutes.map((route) => (
      route.id === routeId ? { ...route, name } : route
    )));
  }, []);

  const updateRouteColor = useCallback((routeId: string, color: string) => {
    setRoutes((currentRoutes) => currentRoutes.map((route) => (
      route.id === routeId ? { ...route, color } : route
    )));
  }, []);

  const deriveEditableAnchors = (coords: RouteCoordinate[]): RoutePoint[] => {
    if (coords.length === 0) return [];
    if (coords.length === 1) return [[coords[0][0], coords[0][1]]];
    // 保留每個原始 GPS 點作為可編輯 marker（僅去除連續相同座標的原地停留點，避免 marker 重疊）
    const unique: RoutePoint[] = [];
    for (const pt of coords) {
      const last = unique[unique.length - 1];
      if (!last || Math.abs(last[0] - pt[0]) > 1e-6 || Math.abs(last[1] - pt[1]) > 1e-6) {
        unique.push([pt[0], pt[1]]);
      }
    }
    if (unique.length >= 2) return unique;
    return [[coords[0][0], coords[0][1]], [coords[coords.length - 1][0], coords[coords.length - 1][1]]];
  };

  const toggleTrackRouting = useCallback((routeId: string) => {
    if (routeId === activeRouteId) {
      const wasEnabled = isRouting;
      if (wasEnabled) {
        if (activeRoute.coordinates.length < 2 && activeRoute.anchors.length < 2) {
          setIncompleteTrackPopup({ routeId });
          return;
        }
        trackEditSnapshotsRef.current.delete(routeId);
        setIsRouting(false);
        // 儲存時立即將已完成的路線同步至 Supabase
        window.setTimeout(() => {
          void flushTrackSync();
        }, 0);
        return;
      }
      // 開始編輯現有路線前保存快照，供取消時完整還原
      trackEditSnapshotsRef.current.set(routeId, {
        ...activeRoute,
        anchors: activeRoute.anchors.map(([lng, lat]) => [lng, lat]),
        routedAnchors: activeRoute.routedAnchors.map(([lng, lat]) => [lng, lat]),
        coordinates: activeRoute.coordinates.map((pt) => (
          pt.length === 3 ? [pt[0], pt[1], pt[2]] : [pt[0], pt[1]]
        )),
      });
      // 若為錄製／匯入的 GPX 路線（anchors 為空），自動從軌跡抽樣建立可編輯錨點，
      // 並同步設定 routedAnchors 避免一按編輯就覆蓋掉原本真實記錄的軌跡
      if (activeRoute.anchors.length === 0 && activeRoute.coordinates.length >= 2) {
        recordedTrackIdsRef.current.add(routeId);
        const seedAnchors = deriveEditableAnchors(activeRoute.coordinates);
        setRoutes((currentRoutes) => currentRoutes.map((route) => (
          route.id === routeId
            ? {
              ...route,
              enabled: true,
              anchors: seedAnchors,
              routedAnchors: seedAnchors.map(([lng, lat]) => [lng, lat]),
            }
            : route
        )));
      } else {
        setIsRouting(true);
      }
      if (window.innerWidth <= 1100) {
        setActiveSidebarPanel(null);
      }
      return;
    }
    const targetRoute = routes.find((route) => route.id === routeId);
    if (targetRoute && !targetRoute.enabled) {
      trackEditSnapshotsRef.current.set(routeId, {
        ...targetRoute,
        anchors: targetRoute.anchors.map(([lng, lat]) => [lng, lat]),
        routedAnchors: targetRoute.routedAnchors.map(([lng, lat]) => [lng, lat]),
        coordinates: targetRoute.coordinates.map((pt) => (
          pt.length === 3 ? [pt[0], pt[1], pt[2]] : [pt[0], pt[1]]
        )),
      });
    }
    setActiveRouteId(routeId);
    setRoutes((currentRoutes) => currentRoutes.map((route) => {
      if (route.id !== routeId) return route;
      if (route.anchors.length === 0 && route.coordinates.length >= 2) {
        recordedTrackIdsRef.current.add(routeId);
        const seedAnchors = deriveEditableAnchors(route.coordinates);
        return {
          ...route,
          enabled: true,
          anchors: seedAnchors,
          routedAnchors: seedAnchors.map(([lng, lat]) => [lng, lat]),
        };
      }
      return { ...route, enabled: true };
    }));
    setRouteInsertPreview(null);
    setRouteProfileHover(null);
    setWaypointMenu(null);
    if (window.innerWidth <= 1100) {
      setActiveSidebarPanel(null);
    }
  }, [activeRoute, activeRouteId, flushTrackSync, isRouting, routes, setIsRouting]);

  const cancelTrackEdit = useCallback((routeId: string) => {
    const hasSnapshot = trackEditSnapshotsRef.current.has(routeId);
    const snapshot = trackEditSnapshotsRef.current.get(routeId);
    trackEditSnapshotsRef.current.delete(routeId);
    setRouteInsertPreview(null);
    setRouteProfileHover(null);
    setWaypointMenu(null);

    if (hasSnapshot && snapshot === null) {
      // 本次新建但尚未儲存的路線：直接放棄並移除
      if (routes.length === 1) {
        setRoutes((currentRoutes) => currentRoutes.map((route) => (
          route.id === routeId
            ? {
              ...route,
              enabled: false,
              anchors: [],
              routedAnchors: [],
              coordinates: [],
              busy: false,
              error: null,
              createdAt: Date.now(),
            }
            : route
        )));
      } else {
        const removedIndex = routes.findIndex((route) => route.id === routeId);
        const remainingRoutes = routes.filter((route) => route.id !== routeId);
        setRoutes(remainingRoutes);
        if (activeRouteId === routeId && remainingRoutes.length > 0) {
          setActiveRouteId(remainingRoutes[Math.min(removedIndex, remainingRoutes.length - 1)].id);
        }
      }
      return;
    }

    if (snapshot) {
      // 還原至開始編輯前的快照狀態並關閉編輯模式
      setRoutes((currentRoutes) => currentRoutes.map((route) => (
        route.id === routeId
          ? {
            ...snapshot,
            enabled: false,
            busy: false,
            error: null,
          }
          : route
      )));
      return;
    }

    // 無快照時直接關閉編輯模式
    setRoutes((currentRoutes) => currentRoutes.map((route) => (
      route.id === routeId ? { ...route, enabled: false } : route
    )));
  }, [activeRouteId, routes]);

  const focusTrackBounds = useCallback((coordinates: RouteCoordinate[], expectElevationPanel = false) => {
    const map = mapRef.current?.getMap();
    if (!map || coordinates.length === 0) return;
    stopFollowingLiveLocationRef.current?.();
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const [lng, lat] of coordinates) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    if (!Number.isFinite(minLng) || !Number.isFinite(minLat)) return;
    const basePadding = 48;
    const mapRect = map.getContainer().getBoundingClientRect();
    const elevationPanel = document.querySelector<HTMLElement>('[data-route-elevation-panel="true"]');
    const panelRect = elevationPanel?.getBoundingClientRect();
    const measuredCoveredBottom = panelRect
      ? Math.max(0, Math.round(mapRect.bottom - panelRect.top))
      : 0;
    const isNarrow = window.innerWidth <= 1100;
    // 若面板正在掛載尚未量測到實際遮擋高度，以對應裝置的合理高度保底
    const coveredBottomPx = measuredCoveredBottom > 40
      ? measuredCoveredBottom
      : (expectElevationPanel ? (isNarrow ? 300 : 220) : 0);
    const maxBottomPadding = Math.max(basePadding, Math.floor(mapRect.height * 0.65));
    const bottomPadding = Math.min(basePadding + coveredBottomPx, maxBottomPadding);
    map.stop();
    map.fitBounds(
      [[minLng, minLat], [maxLng, maxLat]],
      {
        padding: {
          top: basePadding,
          right: basePadding,
          bottom: bottomPadding,
          left: basePadding,
        },
        duration: 950,
        essential: true,
      },
    );
  }, []);

  // 按下播放鍵時直接放大至清晰層級並將 play marker 置於扣除底部高度圖後的可視中央，避免與 fitBounds 動畫互打
  const focusPlaybackStart = useCallback((startCoordinate: RouteCoordinate) => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    stopFollowingLiveLocationRef.current?.();
    const elevationPanel = document.querySelector<HTMLElement>('[data-route-elevation-panel="true"]');
    const mapRect = map.getContainer().getBoundingClientRect();
    const panelRect = elevationPanel?.getBoundingClientRect();
    const measuredCoveredBottom = panelRect
      ? Math.max(0, Math.round(mapRect.bottom - panelRect.top))
      : 0;
    const isNarrow = window.innerWidth <= 1100;
    const coveredBottomPx = measuredCoveredBottom > 40
      ? measuredCoveredBottom
      : (isNarrow ? 300 : 220);
    lastPlaybackPaddingBottomRef.current = coveredBottomPx;
    map.stop();
    map.setPadding({
      top: 0,
      left: 0,
      right: 0,
      bottom: coveredBottomPx,
    });
    const targetZoom = Math.min(map.getMaxZoom(), Math.max(map.getZoom(), 16));
    const transitionDurationMs = 750;
    playbackZoomTransitionUntilRef.current = performance.now() + transitionDurationMs;
    map.easeTo({
      center: [startCoordinate[0], startCoordinate[1]],
      zoom: targetZoom,
      duration: transitionDurationMs,
      essential: true,
    });
  }, []);

  const importGpxTrack = useCallback((
    name: string,
    coordinates: RouteCoordinate[],
    createdAt?: number,
    samples?: TrackSamplePoint[],
  ) => {
    const newId = `track-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    recordedTrackIdsRef.current.add(newId);
    if (samples && samples.length >= 2) {
      saveTrackSamples(newId, samples);
    }
    setRoutes((currentRoutes) => {
      const onlyEmptyPlaceholder = currentRoutes.length === 1
        && !currentRoutes[0].enabled
        && currentRoutes[0].anchors.length === 0
        && currentRoutes[0].coordinates.length <= 1;
      const colorIndex = onlyEmptyPlaceholder ? 0 : currentRoutes.length;
      const importedRoute: PlannedRoute = {
        id: newId,
        name,
        color: ROUTE_COLORS[colorIndex % ROUTE_COLORS.length],
        enabled: false,
        allowPrivateRoads: false,
        profile: 'foot',
        useOfflineRouting: false,
        anchors: [],
        routedAnchors: [],
        coordinates,
        busy: false,
        error: null,
        createdAt: createdAt && createdAt > 0 ? createdAt : Date.now(),
      };
      return onlyEmptyPlaceholder ? [importedRoute] : [...currentRoutes, importedRoute];
    });
    setActiveRouteId(newId);
    setRouteInsertPreview(null);
    setRouteProfileHover(null);
    setWaypointMenu(null);
    focusTrackBounds(coordinates);
  }, [focusTrackBounds]);

  const activeCustomWaypoint = useMemo(() => (
    activeWaypointMenu
      ? customWaypoints.find((waypoint) => waypoint.id === activeWaypointMenu.waypointId) ?? null
      : null
  ), [activeWaypointMenu, customWaypoints]);
  const routeRequestId = useRef(0);
  const snappedRouteAnchorsRef = useRef<{ routeId: string; anchors: RoutePoint[] } | null>(null);
  const ignoreNextRouteMapClickRef = useRef(false);
  const isDraggingRouteWaypointRef = useRef(false);
  const ignoreNextRouteMapClickTimerRef = useRef<number | null>(null);
  const suppressWaypointContextMenuRef = useRef<{ index: number; createdAt: number } | null>(null);
  const routeMarkersRef = useRef<MapLibreMarker[]>([]);
  const locationMarkersRef = useRef<MapLibreMarker[]>([]);
  const stopFollowingLiveLocationRef = useRef<(() => void) | null>(null);
  const stopLiveLocationTrackingRef = useRef<(() => void) | null>(null);
  const routeProfileHoverMarkerRef = useRef<MapLibreMarker | null>(null);
  const mapRef = useRef<MapRef>(null);
  const locationSearchInputRef = useRef<HTMLInputElement>(null);
  const isStyleReadyRef = useRef(false);
  const [initialStyle] = useState(() => getBasemapStyle(
    BASEMAPS.find((basemap) => basemap.id === DEFAULT_BASEMAP_ID) || BASEMAPS[0],
    language,
  ));
  const appliedBasemapId = useRef(DEFAULT_BASEMAP_ID);
  const appliedLocalizedBasemapLanguage = useRef(language);
  const appliedOfflineOsmMode = useRef(false);

  useEffect(() => {
    const requests = speciesGridRequestsRef.current;
    return () => {
      requests.forEach((controller) => controller.abort());
      requests.clear();
    };
  }, []);

  const loadSelectedSpeciesGrid = useCallback((species: SuggestionItem, retry = false) => {
    const speciesKey = getSpeciesDistributionKey(species);
    const activeController = speciesGridRequestsRef.current.get(speciesKey);
    if (activeController && !retry) return;
    activeController?.abort();

    if (isSensitiveSpecies(species.iucn)) {
      speciesGridRequestsRef.current.delete(speciesKey);
      setSpeciesGridStates((current) => ({
        ...current,
        [speciesKey]: { status: 'sensitive', speciesKey },
      }));
      return;
    }

    const controller = new AbortController();
    speciesGridRequestsRef.current.set(speciesKey, controller);
    setSpeciesGridStates((current) => ({
      ...current,
      [speciesKey]: { status: 'loading', speciesKey },
    }));

    void loadSpeciesDistributionGrid(species, controller.signal)
      .then(({ data, detailsByGrid }) => {
        if (controller.signal.aborted || speciesGridRequestsRef.current.get(speciesKey) !== controller) return;
        speciesGridRequestsRef.current.delete(speciesKey);
        setSpeciesGridStates((current) => ({
          ...current,
          [speciesKey]: { status: 'ready', speciesKey, data, detailsByGrid },
        }));
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || speciesGridRequestsRef.current.get(speciesKey) !== controller) return;
        speciesGridRequestsRef.current.delete(speciesKey);
        console.error(`Failed to load species distribution grid for ${species.scientific_name}:`, error);
        setSpeciesGridStates((current) => ({
          ...current,
          [speciesKey]: {
            status: 'error',
            speciesKey,
            message: error instanceof Error ? error.message : 'Unknown distribution data error',
          },
        }));
      });
  }, []);

  const handleSpeciesSelect = useCallback((species: SuggestionItem) => {
    const speciesKey = getSpeciesDistributionKey(species);
    if (selectedSpeciesGrids.some((selection) => selection.speciesKey === speciesKey)) return;

    setSelectedSpeciesGrid(null);
    setHoveredSpeciesGrid(null);
    setSelectedSpeciesGrids((current) => {
      if (current.some((selection) => selection.speciesKey === speciesKey)) return current;
      const usedColorIndices = new Set(current.map(({ colorIndex }) => colorIndex));
      let colorIndex = 0;
      while (usedColorIndices.has(colorIndex)) colorIndex += 1;
      return [...current, {
        species,
        speciesKey,
        colorIndex,
        color: getSpeciesGridDefaultColor(colorIndex),
        visible: true,
        sources: { ...DEFAULT_DISTRIBUTION_GRID_SOURCE_VISIBILITY },
      }];
    });
    loadSelectedSpeciesGrid(species);
  }, [loadSelectedSpeciesGrid, selectedSpeciesGrids]);

  const removeSelectedSpecies = useCallback((speciesKey: string) => {
    speciesGridRequestsRef.current.get(speciesKey)?.abort();
    speciesGridRequestsRef.current.delete(speciesKey);
    setSelectedSpeciesGrids((current) => current.filter((selection) => selection.speciesKey !== speciesKey));
    setSpeciesGridStates((current) => {
      const next = { ...current };
      delete next[speciesKey];
      return next;
    });
    setSelectedSpeciesGrid((current) => {
      if (!current || !current.speciesKeys.includes(speciesKey)) return current;
      const speciesKeys = current.speciesKeys.filter((key) => key !== speciesKey);
      if (speciesKeys.length === 0) return null;
      return {
        ...current,
        speciesKeys,
        activeSpeciesKey: speciesKeys.includes(current.activeSpeciesKey)
          ? current.activeSpeciesKey
          : speciesKeys[0],
      };
    });
    setHoveredSpeciesGrid((current) => {
      if (!current) return null;
      const species = current.species.filter((item) => item.speciesKey !== speciesKey);
      return species.length > 0 ? { ...current, species } : null;
    });
    setSpeciesColorPicker((current) => current?.speciesKey === speciesKey ? null : current);
    setSpeciesSourceFilter((current) => current?.speciesKey === speciesKey ? null : current);
  }, []);

  const updateSpeciesGridColor = useCallback((speciesKey: string, color: string) => {
    if (!/^#[0-9a-f]{6}$/i.test(color)) return;
    setSelectedSpeciesGrids((current) => current.map((selection) => (
      selection.speciesKey === speciesKey ? { ...selection, color } : selection
    )));
  }, []);

  const toggleSpeciesGridVisibility = useCallback((speciesKey: string) => {
    const selection = selectedSpeciesGrids.find((item) => item.speciesKey === speciesKey);
    if (selection?.visible) {
      setSelectedSpeciesGrid((current) => {
        if (!current || !current.speciesKeys.includes(speciesKey)) return current;
        const speciesKeys = current.speciesKeys.filter((key) => key !== speciesKey);
        if (speciesKeys.length === 0) return null;
        return {
          ...current,
          speciesKeys,
          activeSpeciesKey: speciesKeys.includes(current.activeSpeciesKey)
            ? current.activeSpeciesKey
            : speciesKeys[0],
        };
      });
      setHoveredSpeciesGrid((current) => {
        if (!current) return null;
        const species = current.species.filter((item) => item.speciesKey !== speciesKey);
        return species.length > 0 ? { ...current, species } : null;
      });
    }
    setSelectedSpeciesGrids((current) => current.map((item) => (
      item.speciesKey === speciesKey ? { ...item, visible: !item.visible } : item
    )));
  }, [selectedSpeciesGrids]);

  const retrySpeciesGrid = useCallback((species: SuggestionItem) => {
    loadSelectedSpeciesGrid(species, true);
  }, [loadSelectedSpeciesGrid]);

  // 切換單一物種的資料來源顯示狀態（iNaturalist / BGIS / eBird）
  const toggleSpeciesGridSource = useCallback((
    speciesKey: string,
    sourceKey: DistributionGridSourceKey,
  ) => {
    const selection = selectedSpeciesGrids.find((item) => item.speciesKey === speciesKey);
    if (!selection) return;
    const nextSources: DistributionGridSourceVisibility = {
      ...selection.sources,
      [sourceKey]: !selection.sources[sourceKey],
    };

    setSelectedSpeciesGrids((current) => current.map((item) => (
      item.speciesKey === speciesKey ? { ...item, sources: nextSources } : item
    )));

    const gridState = speciesGridStates[speciesKey];
    if (gridState && isDistributionGridReadyForSpecies(selection.species, gridState)) {
      const nextData = filterDistributionGridBySources(gridState.data, nextSources);
      setSelectedSpeciesGrid((current) => {
        if (!current || !current.speciesKeys.includes(speciesKey)) return current;
        const stillHasGrid = nextData.features.some(
          ({ properties }) => properties.grid_id === current.gridId,
        );
        if (stillHasGrid) return current;
        const speciesKeys = current.speciesKeys.filter((key) => key !== speciesKey);
        if (speciesKeys.length === 0) return null;
        return {
          ...current,
          speciesKeys,
          activeSpeciesKey: speciesKeys.includes(current.activeSpeciesKey)
            ? current.activeSpeciesKey
            : speciesKeys[0],
        };
      });
    }

    setHoveredSpeciesGrid((current) => {
      if (!current) return null;
      const nextSpecies = current.species.flatMap((entry) => {
        if (entry.speciesKey !== speciesKey) return [entry];
        const nextEntry = {
          ...entry,
          inatCount: nextSources.inat ? entry.inatCount : 0,
          bgisCount: nextSources.bgis ? entry.bgisCount : 0,
          ebirdCount: nextSources.ebird ? entry.ebirdCount : 0,
        };
        const total = nextEntry.inatCount + nextEntry.bgisCount + nextEntry.ebirdCount;
        return total > 0 ? [nextEntry] : [];
      });
      return nextSpecies.length > 0 ? { ...current, species: nextSpecies } : null;
    });
  }, [selectedSpeciesGrids, speciesGridStates]);

  // 重設單一物種為顯示全部資料來源
  const resetSpeciesGridSources = useCallback((speciesKey: string) => {
    setSelectedSpeciesGrids((current) => current.map((item) => (
      item.speciesKey === speciesKey
        ? { ...item, sources: { ...DEFAULT_DISTRIBUTION_GRID_SOURCE_VISIBILITY } }
        : item
    )));
  }, []);

  const speciesGridLayers = selectedSpeciesGrids.map((selection) => {
    const gridState = speciesGridStates[selection.speciesKey]
      ?? { status: 'loading' as const, speciesKey: selection.speciesKey };
    const rawData = isDistributionGridReadyForSpecies(selection.species, gridState)
      ? gridState.data
      : null;
    const sourceGridCounts = rawData ? countDistributionGridsBySource(rawData) : null;
    const data = rawData ? filterDistributionGridBySources(rawData, selection.sources) : null;
    const hasActiveSourceFilter = !selection.sources.inat
      || !selection.sources.bgis
      || !selection.sources.ebird;
    return {
      ...selection,
      gridState,
      rawData,
      sourceGridCounts,
      hasActiveSourceFilter,
      data,
      colors: getSpeciesGridColorSeries(selection.color),
      sourceId: `species-distribution-grid-${selection.colorIndex}`,
      layerId: `species-distribution-grid-fill-${selection.colorIndex}`,
    };
  });
  const visibleSpeciesGridLayers = speciesGridLayers.filter(
    (layer) => layer.visible && layer.data?.features.length,
  );
  const visibleSpeciesGridLayerIds = new Set(visibleSpeciesGridLayers.map(({ layerId }) => layerId));
  const activeSpeciesColorPickerLayer = speciesColorPicker
    ? speciesGridLayers.find(({ speciesKey }) => speciesKey === speciesColorPicker.speciesKey)
    : undefined;
  const activeSpeciesSourceFilterLayer = speciesSourceFilter
    ? speciesGridLayers.find(({ speciesKey }) => speciesKey === speciesSourceFilter.speciesKey)
    : undefined;
  const selectedGrid = selectedSpeciesGrid;
  const selectedSpeciesGridTabs = selectedGrid
    ? selectedGrid.speciesKeys.flatMap((speciesKey) => {
      const layer = speciesGridLayers.find((item) => item.speciesKey === speciesKey);
      const feature = layer?.data?.features.find(
        ({ properties }) => properties.grid_id === selectedGrid.gridId,
      );
      return layer && feature ? [{ layer, feature }] : [];
    })
    : [];
  const activeSelectedGridTab = selectedSpeciesGridTabs.find(
    ({ layer }) => layer.speciesKey === selectedGrid?.activeSpeciesKey,
  ) ?? selectedSpeciesGridTabs[0];
  const activeGridSelection = activeSelectedGridTab?.layer;
  const selectedSpeciesGridFeature = activeSelectedGridTab?.feature;
  const selectedSpeciesGridDetails: DistributionGridDetails | undefined = (
    selectedGrid
    && activeGridSelection?.gridState.status === 'ready'
  )
    ? activeGridSelection.gridState.detailsByGrid[selectedGrid.gridId]
    : undefined;
  const hasMultipleSpeciesInSelectedGrid = selectedSpeciesGridTabs.length > 1;
  const isSpeciesGridLoading = speciesGridLayers.some(({ gridState }) => gridState.status === 'loading');
  const registerStopFollowingLiveLocation = useCallback((stopFollowing: (() => void) | null) => {
    stopFollowingLiveLocationRef.current = stopFollowing;
  }, []);
  const registerStopLiveLocationTracking = useCallback((stopTracking: (() => void) | null) => {
    stopLiveLocationTrackingRef.current = stopTracking;
  }, []);
  const showLocationResults = useCallback((results: LocationSearchResult[]) => {
    if (results.length === 0) return;

    stopFollowingLiveLocationRef.current?.();
    setSelectedLocationResults(results);
    setWaypointMenu(null);
    setAreLocationSuggestionsOpen(false);

    const map = mapRef.current?.getMap();
    if (!map) return;
    if (results.length === 1) {
      map.flyTo({ center: results[0].coordinates, zoom: 15, duration: 900 });
      return;
    }

    const longitudes = results.map((result) => result.coordinates[0]);
    const latitudes = results.map((result) => result.coordinates[1]);
    const bounds: [[number, number], [number, number]] = [
      [Math.min(...longitudes), Math.min(...latitudes)],
      [Math.max(...longitudes), Math.max(...latitudes)],
    ];
    if (bounds[0][0] === bounds[1][0] && bounds[0][1] === bounds[1][1]) {
      map.flyTo({ center: bounds[0], zoom: 15, duration: 900 });
      return;
    }
    map.fitBounds(bounds, {
      padding: { top: 100, bottom: 80, left: 50, right: 50 },
      maxZoom: 14,
      duration: 900,
    });
  }, []);

  useEffect(() => {
    if (isLocationSearchExpanded) locationSearchInputRef.current?.focus();
  }, [isLocationSearchExpanded]);

  useEffect(() => {
    const query = locationSearchQuery.trim();
    if (query.length < 2) return;

    const controller = new AbortController();
    const bounds = HONG_KONG_SEARCH_BOUNDS;
    const withoutHongKongPrefix = query.replace(/^(?:香港\s+|Hong Kong\s+)/i, '').trim();
    const geocoderQuery = withoutHongKongPrefix.length >= 2 ? withoutHongKongPrefix : query;
    const params = new URLSearchParams({
      q: geocoderQuery,
      limit: '20',
      lang: language === 'zh' ? 'default' : 'en',
      bbox: `${bounds.west},${bounds.south},${bounds.east},${bounds.north}`,
    });

    const timeoutId = window.setTimeout(() => {
      setLocationSuggestions([]);
      setIsLocationSearchLoading(true);
      setLocationSearchError(null);
      fetch(`https://photon.komoot.io/api/?${params.toString()}`, { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) {
            throw new Error(`Location search failed (${response.status})`);
          }
          return parseLocationSearchResults(await response.json());
        })
        .then((results) => setLocationSuggestions(results))
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setLocationSearchError(error instanceof Error
            ? error.message
            : (language === 'zh' ? '搜尋地點時發生錯誤。' : 'Unable to search locations.'));
        })
        .finally(() => {
          if (!controller.signal.aborted) setIsLocationSearchLoading(false);
        });
    }, 350);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [language, locationSearchQuery]);

  useEffect(() => {
    if (!areHabitatsEnabled) {
      habitatDataRef.current = {};
      setHabitatData({});
      habitatLoadedTypesRef.current = { bounds: null, loaded: new Set() };
      habitatSourceUpdateStartedAtRef.current = {};
      setHabitatHover(null);
      setIsHabitatLoading(false);
      setLoadingHabitatType(null);
      setHabitatProgressCount(0);
      setHasHabitatError(false);
      return;
    }

    const map = mapRef.current?.getMap();
    if (!mapReady || !map) return;

    const selectedHabitats = HABITAT_TYPES.filter(({ id }) => habitatFetchSelection.has(id));
    let active = true;
    let requestController: AbortController | null = null;
    let moveEndTimeout: number | null = null;
    const updateHabitatFeatures = async () => {
      const zoom = map.getZoom();
      const canLoad = zoom >= HABITAT_MIN_ZOOM;
      setIsHabitatZoomedIn(canLoad);

      if (!canLoad) {
        requestController?.abort();
        requestController = null;
        setHabitatHover(null);
        setIsHabitatLoading(false);
        setLoadingHabitatType(null);
        setHabitatProgressCount(0);
        setHasHabitatError(false);
        return;
      }

      if (selectedHabitats.length === 0) {
        requestController?.abort();
        requestController = null;
        setIsHabitatLoading(false);
        setLoadingHabitatType(null);
        setHabitatProgressCount(0);
        setHasHabitatError(false);
        return;
      }

      const bounds = map.getBounds();
      const bbox: [number, number, number, number] = [
        bounds.getWest(),
        bounds.getSouth(),
        bounds.getEast(),
        bounds.getNorth(),
      ];
      const cachedBounds = habitatLoadedTypesRef.current.bounds;
      const isWithinCachedBounds = cachedBounds !== null
        && bbox[0] >= cachedBounds[0]
        && bbox[1] >= cachedBounds[1]
        && bbox[2] <= cachedBounds[2]
        && bbox[3] <= cachedBounds[3];
      if (
        isWithinCachedBounds
        && requestController
        && !requestController.signal.aborted
      ) return;

      requestController?.abort();
      requestController = null;
      if (!isWithinCachedBounds) {
        habitatLoadedTypesRef.current = { bounds: bbox, loaded: new Set() };
      }
      const requestBbox = habitatLoadedTypesRef.current.bounds ?? bbox;
      const habitatsToFetch = selectedHabitats.filter(
        ({ id }) => !habitatLoadedTypesRef.current.loaded.has(id),
      );
      const loadedSelectedCount = selectedHabitats.length - habitatsToFetch.length;
      setHabitatProgressCount(loadedSelectedCount);
      setHasHabitatError(false);
      if (habitatsToFetch.length === 0) {
        setIsHabitatLoading(false);
        setLoadingHabitatType(null);
        return;
      }

      const controller = new AbortController();
      requestController = controller;
      setHabitatHover(null);
      setIsHabitatLoading(true);
      setLoadingHabitatType(null);

      const loadHabitats = async () => {
        for (const [index, habitat] of habitatsToFetch.entries()) {
          if (!active || controller.signal.aborted) return;
          setLoadingHabitatType(habitat.id);
          try {
            let collection: FeatureCollection | null = null;
            for (let attempt = 0; attempt < 3; attempt += 1) {
              const requestStartedAt = performance.now();
              const response = await fetch('/api/map/habitats', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type: habitat.id, bbox: requestBbox, zoom }),
                signal: controller.signal,
              });
              const responseHeadersMs = performance.now() - requestStartedAt;
              if (
                (response.status === 429 || response.status === 503)
                && attempt < 2
              ) {
                const retryAfterSeconds = Number(response.headers.get('Retry-After'));
                const retryDelay = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
                  ? Math.min(retryAfterSeconds * 1000, 10000)
                  : 1000 * (attempt + 1);
                await new Promise((resolve) => window.setTimeout(resolve, retryDelay));
                continue;
              }
              if (!response.ok) {
                throw new Error(`Habitat data request failed for ${habitat.id} (${response.status})`);
              }

              const bodyReadStartedAt = performance.now();
              const responseBody = await response.text();
              const bodyReadMs = performance.now() - bodyReadStartedAt;
              const jsonParseStartedAt = performance.now();
              const result = JSON.parse(responseBody) as FeatureCollection | null;
              const jsonParseMs = performance.now() - jsonParseStartedAt;
              if (
                !result
                || result.type !== 'FeatureCollection'
                || !Array.isArray(result.features)
              ) {
                throw new Error(`Invalid GeoJSON returned for ${habitat.id}`);
              }
              console.info('[habitat-performance]', {
                stage: 'client-response',
                type: habitat.id,
                attempt: attempt + 1,
                responseHeadersMs: Math.round(responseHeadersMs),
                bodyReadMs: Math.round(bodyReadMs),
                jsonParseMs: Math.round(jsonParseMs),
                contentLength: response.headers.get('content-length'),
                featureCount: result.features.length,
              });
              collection = result;
              break;
            }
            if (collection && active && !controller.signal.aborted) {
              const loadedCollection = collection;
              habitatLoadedTypesRef.current.loaded.add(habitat.id);
              const mergeStartedAt = performance.now();
              const currentData = habitatDataRef.current;
              const existingCollection = currentData[habitat.id];
              const features = existingCollection ? [...existingCollection.features] : [];
              const seenFeatures = new Set(features.map(getHabitatFeatureKey));
              let duplicateCount = 0;
              let fallbackGeometryKeyCount = 0;

              for (const feature of loadedCollection.features) {
                const key = getHabitatFeatureKey(feature);
                if (key.startsWith('feature:')) fallbackGeometryKeyCount += 1;
                if (seenFeatures.has(key)) {
                  duplicateCount += 1;
                  continue;
                }
                seenFeatures.add(key);
                features.push({
                  ...feature,
                  properties: {
                    ...(feature.properties ?? {}),
                    __featureIndex: features.length,
                  },
                });
              }

              const nextData = {
                ...currentData,
                [habitat.id]: { ...loadedCollection, features },
              };
              habitatDataRef.current = nextData;
              if (features.length > 0) {
                habitatSourceUpdateStartedAtRef.current[habitat.id] = performance.now();
              }
              setHabitatData(nextData);
              console.info('[habitat-performance]', {
                stage: 'merge',
                type: habitat.id,
                incomingFeatureCount: loadedCollection.features.length,
                existingFeatureCount: existingCollection?.features.length ?? 0,
                duplicateCount,
                fallbackGeometryKeyCount,
                mergedFeatureCount: features.length,
                durationMs: Math.round(performance.now() - mergeStartedAt),
              });
            }
          } catch (error) {
            if (active && !controller.signal.aborted) {
              console.error(`Failed to load ${habitat.id} habitat features:`, error);
              setHasHabitatError(true);
            }
          }

          if (active && !controller.signal.aborted) {
            setHabitatProgressCount(
              selectedHabitats.filter(({ id }) => habitatLoadedTypesRef.current.loaded.has(id)).length,
            );
          }

          if (index < habitatsToFetch.length - 1 && active && !controller.signal.aborted) {
            await new Promise((resolve) => window.setTimeout(resolve, 100));
          }
        }
      };

      try {
        await loadHabitats();
      } finally {
        if (requestController === controller) requestController = null;
        if (active && !controller.signal.aborted) {
          setIsHabitatLoading(false);
          setLoadingHabitatType(null);
        }
      }
    };
    const scheduleHabitatUpdate = () => {
      if (moveEndTimeout !== null) window.clearTimeout(moveEndTimeout);
      moveEndTimeout = window.setTimeout(() => {
        moveEndTimeout = null;
        void updateHabitatFeatures();
      }, 200);
    };
    const onHabitatSourceData = (event: MapSourceDataEvent) => {
      if (!event.isSourceLoaded || event.sourceDataType !== 'content') return;
      const habitat = HABITAT_TYPES.find(({ id }) => event.sourceId === `habitat-map-${id}`);
      if (!habitat) return;
      const startedAt = habitatSourceUpdateStartedAtRef.current[habitat.id];
      if (startedAt === undefined) return;
      console.info('[habitat-performance]', {
        stage: 'maplibre-source',
        type: habitat.id,
        sourceReadyMs: Math.round(performance.now() - startedAt),
      });
      delete habitatSourceUpdateStartedAtRef.current[habitat.id];
    };

    map.on('moveend', scheduleHabitatUpdate);
    map.on('sourcedata', onHabitatSourceData);
    void updateHabitatFeatures();
    return () => {
      active = false;
      map.off('moveend', scheduleHabitatUpdate);
      map.off('sourcedata', onHabitatSourceData);
      if (moveEndTimeout !== null) window.clearTimeout(moveEndTimeout);
      requestController?.abort();
    };
  }, [areHabitatsEnabled, habitatFetchSelection, mapReady]);

  useEffect(() => {
    if (!areGlaEnabled) {
      setGlaData({ type: 'FeatureCollection', features: [] });
      setIsGlaLoading(false);
      setGlaLoadError(null);
      return;
    }

    const map = mapRef.current?.getMap();
    if (!mapReady || !map) return;

    let active = true;
    let requestController: AbortController | null = null;
    let moveEndTimeout: number | null = null;
    let loadedRequest: { bbox: [number, number, number, number]; tier: number } | null = null;
    let requestedTier: number | null = null;
    const updateGlaFeatures = async () => {
      const zoom = map.getZoom();
      if (zoom < GLA_LAYER_MIN_ZOOM) {
        requestController?.abort();
        requestController = null;
        requestedTier = null;
        loadedRequest = null;
        setGlaData({ type: 'FeatureCollection', features: [] });
        setIsGlaLoading(false);
        setGlaLoadError(null);
        return;
      }

      const bounds = map.getBounds();
      const bbox: [number, number, number, number] = [
        bounds.getWest(),
        bounds.getSouth(),
        bounds.getEast(),
        bounds.getNorth(),
      ];
      const latitude = (bbox[1] + bbox[3]) / 2;
      const scale = 591657550.5 * Math.cos(latitude * Math.PI / 180) / 2 ** (zoom + 1);
      const tier = scale > 20000 ? 0 : scale > 4500 ? 1 : 2;
      if (loadedRequest && loadedRequest.tier !== tier) {
        loadedRequest = null;
        setGlaData({ type: 'FeatureCollection', features: [] });
      }
      const coversCurrentView = loadedRequest !== null
        && loadedRequest.tier === tier
        && bbox[0] >= loadedRequest.bbox[0]
        && bbox[1] >= loadedRequest.bbox[1]
        && bbox[2] <= loadedRequest.bbox[2]
        && bbox[3] <= loadedRequest.bbox[3];
      if (coversCurrentView) return;

      requestController?.abort();
      const controller = new AbortController();
      requestController = controller;
      requestedTier = tier;
      const width = bbox[2] - bbox[0];
      const height = bbox[3] - bbox[1];
      const requestBbox: [number, number, number, number] = [
        bbox[0] - width * 0.25,
        bbox[1] - height * 0.25,
        bbox[2] + width * 0.25,
        bbox[3] + height * 0.25,
      ];
      setIsGlaLoading(true);
      setGlaLoadError(null);

      try {
        const params = new URLSearchParams({
          type: 'gla',
          bbox: requestBbox.map((coordinate) => coordinate.toFixed(6)).join(','),
          zoom: zoom.toFixed(2),
        });
        const response = await fetch(`/api/map/land-layers?${params}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`GLA data request failed (${response.status})`);
        }

        const collection: unknown = await response.json();
        if (!isFeatureCollection(collection)) {
          throw new Error('Invalid GeoJSON returned for GLA');
        }
        if (active && !controller.signal.aborted) {
          loadedRequest = { bbox: requestBbox, tier };
          setGlaData(collection);
        }
      } catch (error) {
        if (active && !controller.signal.aborted) {
          console.error('Failed to load GLA features:', error);
          setGlaLoadError(error instanceof Error ? error.message : 'Unable to load GLA data');
        }
      } finally {
        if (requestController === controller) {
          requestController = null;
          requestedTier = null;
        }
        if (active && !controller.signal.aborted) setIsGlaLoading(false);
      }
    };
    const clearStaleGlaTier = () => {
      const zoom = map.getZoom();
      if (zoom < GLA_LAYER_MIN_ZOOM) {
        if (loadedRequest || requestedTier !== null) {
          requestController?.abort();
          requestController = null;
          requestedTier = null;
          loadedRequest = null;
          setGlaData({ type: 'FeatureCollection', features: [] });
          setIsGlaLoading(false);
        }
        return;
      }

      const bounds = map.getBounds();
      const latitude = (bounds.getSouth() + bounds.getNorth()) / 2;
      const scale = 591657550.5 * Math.cos(latitude * Math.PI / 180) / 2 ** (zoom + 1);
      const tier = scale > 20000 ? 0 : scale > 4500 ? 1 : 2;
      if (loadedRequest && loadedRequest.tier !== tier) {
        loadedRequest = null;
        setGlaData({ type: 'FeatureCollection', features: [] });
      }
      if (requestedTier !== null && requestedTier !== tier) {
        requestController?.abort();
        requestController = null;
        requestedTier = null;
        setIsGlaLoading(false);
      }
    };
    const scheduleGlaUpdate = () => {
      if (moveEndTimeout !== null) window.clearTimeout(moveEndTimeout);
      moveEndTimeout = window.setTimeout(() => {
        moveEndTimeout = null;
        void updateGlaFeatures();
      }, 200);
    };

    map.on('zoom', clearStaleGlaTier);
    map.on('moveend', scheduleGlaUpdate);
    void updateGlaFeatures();
    return () => {
      active = false;
      map.off('zoom', clearStaleGlaTier);
      map.off('moveend', scheduleGlaUpdate);
      if (moveEndTimeout !== null) window.clearTimeout(moveEndTimeout);
      requestController?.abort();
    };
  }, [areGlaEnabled, mapReady]);

  useEffect(() => {
    if (!isHabitatTooltipVisible && !isSpeciesGridTooltipVisible) return;

    const hideTooltipOverInterface = (event: globalThis.PointerEvent) => {
      if (
        !(event.target instanceof Element)
        || !event.target.closest('.maplibregl-canvas-container')
      ) {
        setHabitatHover(null);
        setHoveredSpeciesGrid(null);
      }
    };
    document.addEventListener('pointermove', hideTooltipOverInterface);
    return () => document.removeEventListener('pointermove', hideTooltipOverInterface);
  }, [isHabitatTooltipVisible, isSpeciesGridTooltipVisible]);

  useEffect(() => {
    if (!mapReady) return;

    const map = mapRef.current?.getMap();
    if (!map) return;

    const updateMapZoom = () => {
      const zoom = map.getZoom();
      setMapZoom(zoom);
      setIsHabitatZoomedIn(zoom >= HABITAT_MIN_ZOOM);
    };

    updateMapZoom();
    map.on('zoomend', updateMapZoom);
    return () => {
      map.off('zoomend', updateMapZoom);
    };
  }, [mapReady]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!mapReady || !map || selectedLocationResults.length === 0) return;

    locationMarkersRef.current = selectedLocationResults.map((location) => {
      const marker = new MapLibreMarkerConstructor({ color: '#dc2626', scale: 1.1 })
        .setLngLat(location.coordinates)
        .addTo(map);
      const markerElement = marker.getElement();
      markerElement.setAttribute('aria-label', location.name);
      markerElement.setAttribute('title', location.name);
      markerElement.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        event.stopPropagation();
        setWaypointMenu({
          type: 'location',
          id: location.id,
          x: event.clientX,
          y: event.clientY,
        });
      });
      return marker;
    });

    return () => {
      locationMarkersRef.current.forEach((marker) => marker.remove());
      locationMarkersRef.current = [];
    };
  }, [mapReady, selectedLocationResults]);

  const addRoute = () => {
    const onlyEmptyPlaceholder = routes.length === 1
      && !routes[0].enabled
      && routes[0].anchors.length === 0
      && routes[0].coordinates.length <= 1;
    if (onlyEmptyPlaceholder) {
      const activatedId = routes[0].id;
      trackEditSnapshotsRef.current.set(activatedId, null);
      setRoutes((currentRoutes) => currentRoutes.map((route) => (
        route.id === activatedId
          ? {
            ...route,
            name: language === 'zh' ? '路線 1' : 'Route 1',
            enabled: true,
            createdAt: Date.now(),
          }
          : route
      )));
      setActiveRouteId(activatedId);
      setRouteInsertPreview(null);
      setRouteProfileHover(null);
      return;
    }
    const nextRouteNumber = routes.length + 1;
    const newRoute: PlannedRoute = {
      id: `route-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: language === 'zh' ? `路線 ${nextRouteNumber}` : `Route ${nextRouteNumber}`,
      color: ROUTE_COLORS[routes.length % ROUTE_COLORS.length],
      enabled: true,
      allowPrivateRoads: false,
      profile: 'foot',
      useOfflineRouting: false,
      anchors: [],
      routedAnchors: [],
      coordinates: [],
      busy: false,
      error: null,
      createdAt: Date.now(),
    };
    trackEditSnapshotsRef.current.set(newRoute.id, null);
    setRoutes((currentRoutes) => [...currentRoutes, newRoute]);
    setActiveRouteId(newRoute.id);
    setRouteInsertPreview(null);
    setRouteProfileHover(null);
  };
  const removeRoute = (routeId: string) => {
    deleteTrackSamples(routeId);
    if (playbackState?.trackId === routeId) {
      clearPlaybackOverlay();
      setPlaybackState(null);
    }
    if (routes.length === 1) {
      setRoutes((currentRoutes) => currentRoutes.map((route) => route.id === routeId ? {
        ...route,
        enabled: false,
        anchors: [],
        routedAnchors: [],
        coordinates: [],
        busy: false,
        error: null,
        createdAt: Date.now(),
      } : route));
      setRouteInsertPreview(null);
      setRouteProfileHover(null);
      setWaypointMenu(null);
      return;
    }
    const removedIndex = routes.findIndex((route) => route.id === routeId);
    const remainingRoutes = routes.filter((route) => route.id !== routeId);
    setRoutes(remainingRoutes);
    if (activeRouteId === routeId) {
      setActiveRouteId(remainingRoutes[Math.min(removedIndex, remainingRoutes.length - 1)].id);
    }
    setRouteInsertPreview(null);
    setRouteProfileHover(null);
    setWaypointMenu(null);
  };

  useEffect(() => {
    const snappedUpdate = snappedRouteAnchorsRef.current;
    if (snappedUpdate) {
      snappedRouteAnchorsRef.current = null;
      if (
        snappedUpdate.routeId === activeRouteId
        && haveSameRoutePoints(routeAnchors, snappedUpdate.anchors)
      ) {
        return;
      }
    }

    const requestId = ++routeRequestId.current;
    if (!isRouting) {
      queueMicrotask(() => {
        if (routeRequestId.current === requestId) setRouteBusy(false);
      });
      return;
    }
    if (routeAnchors.length < 2) {
      queueMicrotask(() => {
        if (routeRequestId.current === requestId) {
          if (routedAnchors.length > 0 || routeAnchors.length > 0) {
            setRoutedAnchors([]);
            setRouteCoordinates([]);
          }
          setRouteBusy(false);
          setRouteError(null);
        }
      });
      return;
    }
    // 錄製／匯入的 GPX 軌跡（id 以 track- 開頭）：停用自動道路規劃，
    // 未修改節點前保留原始軌跡；移動／刪除／新增 marker 後直接以直線連接
    if (activeRouteId.startsWith('track-')) {
      if (routeCoordinates.length > 1 && haveSameRoutePoints(routeAnchors, routedAnchors)) {
        queueMicrotask(() => {
          if (routeRequestId.current === requestId) {
            setRouteBusy(false);
            setRouteError(null);
          }
        });
        return;
      }
      const existingElevationMap = new globalThis.Map<string, number>();
      for (const pt of routeCoordinates) {
        if (pt[2] !== undefined && Number.isFinite(pt[2])) {
          existingElevationMap.set(`${pt[0].toFixed(6)},${pt[1].toFixed(6)}`, pt[2]);
        }
      }
      const storedSamples = loadTrackSamples(activeRouteId);
      if (storedSamples) {
        for (const sample of storedSamples) {
          if (sample.alt !== undefined && Number.isFinite(sample.alt)) {
            const key = `${sample.lng.toFixed(6)},${sample.lat.toFixed(6)}`;
            if (!existingElevationMap.has(key)) {
              existingElevationMap.set(key, sample.alt);
            }
          }
        }
      }
      const straightCoords: RouteCoordinate[] = routeAnchors.map(([lng, lat]) => {
        const ele = existingElevationMap.get(`${lng.toFixed(6)},${lat.toFixed(6)}`);
        return ele !== undefined ? [lng, lat, ele] : [lng, lat];
      });
      queueMicrotask(() => {
        if (routeRequestId.current === requestId) {
          setRoutedAnchors(routeAnchors);
          setRouteCoordinates(straightCoords);
          setRouteBusy(false);
          setRouteError(null);
        }
      });
      return;
    }

    const routingConfigKey = `${routeProfile}:${allowPrivateRoads}:${activeRoute.useOfflineRouting}`;
    const lastConfigKey = lastRoutedConfigByRouteRef.current.get(activeRouteId);
    if (
      routeCoordinates.length > 1
      && haveSameRoutePoints(routeAnchors, routedAnchors)
      && (lastConfigKey === undefined || lastConfigKey === routingConfigKey)
    ) {
      // 已具備對應途經點的完整軌跡（例如從 Supabase 載入），即讀即用不重打尋路服務
      lastRoutedConfigByRouteRef.current.set(activeRouteId, routingConfigKey);
      queueMicrotask(() => {
        if (routeRequestId.current === requestId) setRouteBusy(false);
      });
      return;
    }
    lastRoutedConfigByRouteRef.current.set(activeRouteId, routingConfigKey);
    const activeRequestId = routeRequestId.current;
    queueMicrotask(() => {
      if (routeRequestId.current === activeRequestId) {
        setRouteBusy(true);
        setRouteError(null);
      }
    });
    const routePromise = activeRoute.useOfflineRouting
      ? calculateOfflineRoute(routeAnchors, routeProfile, allowPrivateRoads)
      : fetch('/api/map/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          points: routeAnchors,
          profile: routeProfile,
          elevation: true,
          points_encoded: false,
          details: ['road_class', 'surface', 'hike_rating', 'mtb_rating'],
          allowPrivateRoads,
        }),
      }).then(async (response) => {
        if (!response.ok) {
          const message = await response.text();
          throw new Error(message || `Route service error (${response.status})`);
        }
        const data = await response.json();
        const coordinates = data?.paths?.[0]?.points?.coordinates;
        if (!Array.isArray(coordinates)) throw new Error('No route found');
        return coordinates as RouteCoordinate[];
      });

    routePromise.then((coordinates) => {
      if (routeRequestId.current === requestId) {
        const snappedAnchors = routeAnchors.map((anchor) => closestRoutePoint(anchor, coordinates));
        setRoutedAnchors(snappedAnchors);
        setRouteCoordinates(coordinates);
        if (!haveSameRoutePoints(routeAnchors, snappedAnchors)) {
          snappedRouteAnchorsRef.current = { routeId: activeRouteId, anchors: snappedAnchors };
          setRouteAnchors(snappedAnchors);
        }
      }
    }).catch((error: unknown) => {
      if (routeRequestId.current === requestId) {
        const message = error instanceof Error ? error.message : 'Unable to calculate route';
        setRouteError(message);
        setRouteFailurePopup({ error: message, privateRoadsAllowed: allowPrivateRoads });
      }
    }).finally(() => {
      if (routeRequestId.current === requestId) setRouteBusy(false);
    });
    return () => {
      if (routeRequestId.current === activeRequestId) routeRequestId.current++;
    };
  }, [activeRoute.useOfflineRouting, activeRouteId, allowPrivateRoads, calculateOfflineRoute, isRouting, routeAnchors, routeProfile, setRouteAnchors, setRouteBusy, setRouteCoordinates, setRouteError, setRoutedAnchors]);

  useEffect(() => {
    if (!isRouting) {
      setWaypointMenu((current) => (current?.type === 'waypoint' ? null : current));
      setSelectedRouteWaypointIndex(null);
      setHoveredRouteWaypointIndex(null);
    }
  }, [isRouting]);

  useEffect(() => {
    setSelectedRouteWaypointIndex(null);
  }, [activeRouteId]);

  const shouldShowRouteWaypoints = areTracksVisible
    && isRouting
    && routeAnchors.length > 0;

  const routeWaypointsGeoJson = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => {
    if (!shouldShowRouteWaypoints) {
      return { type: 'FeatureCollection', features: [] };
    }
    const useSnapped = haveSameRoutePoints(routeAnchors, routedAnchors) && routeCoordinates.length > 1;
    const lastIndex = routeAnchors.length - 1;
    return {
      type: 'FeatureCollection',
      features: routeAnchors.map((anchor, index) => {
        const position = useSnapped
          ? closestRoutePoint(anchor, routeCoordinates)
          : anchor;
        const label = String(index + 1);
        // 起點與終點優先顯示，其餘依索引排序
        const sortKey = index === 0 ? 0 : index === lastIndex ? 1 : index + 2;
        return {
          type: 'Feature',
          id: index,
          properties: {
            index,
            label,
            badgeImageId: getRouteWaypointBadgeImageId(activeRouteColor, label),
            sortKey,
          },
          geometry: {
            type: 'Point',
            coordinates: position,
          },
        };
      }),
    };
  }, [activeRouteColor, routeAnchors, routeCoordinates, routedAnchors, shouldShowRouteWaypoints]);

  // 確保目前路線顏色的途經點「圓點 + 數字」sprite 已註冊至 MapLibre（包含切換底圖後重建）
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!mapReady || !map || !shouldShowRouteWaypoints) return;
    ensureRouteWaypointNumberImages(map, activeRouteColor, routeAnchors.length);
  }, [activeRouteColor, currentStyleId, mapReady, routeAnchors.length, shouldShowRouteWaypoints]);

  // 僅於跨過縮放門檻時更新狀態：zoom < 18 自動避讓，zoom >= 19 強制顯示所有途經點（18~19 保留遲滯避免閃爍）
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!mapReady || !map || !shouldShowRouteWaypoints) return;
    const syncDetailZoom = () => {
      const z = map.getZoom();
      setIsWaypointDetailZoom((prev) => {
        if (z >= 19) return true;
        if (z < 18) return false;
        return prev;
      });
    };
    syncDetailZoom();
    map.on('zoomend', syncDetailZoom);
    return () => {
      map.off('zoomend', syncDetailZoom);
    };
  }, [mapReady, shouldShowRouteWaypoints]);

  // 確保所有路線外框、線條與方向箭頭圖層永遠位於途經點編號 icon 下方，避免新產生的路線遮住數字
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!mapReady || !map || !shouldShowRouteWaypoints) return;
    if (!map.getLayer('route-waypoints-symbol')) return;
    for (const route of routes) {
      const layerIds = [
        `planned-route-casing-${route.id}`,
        `planned-route-line-${route.id}`,
        `planned-route-arrows-${route.id}`,
      ];
      for (const layerId of layerIds) {
        if (map.getLayer(layerId)) {
          try {
            map.moveLayer(layerId, 'route-waypoints-symbol');
          } catch {
            // ignore if style is reloading
          }
        }
      }
    }
  }, [currentStyleId, mapReady, routeDirectionImageStyleId, routes, shouldShowRouteWaypoints]);

  const allowAllWaypointsOverlap = routeAnchors.length <= 30 || isWaypointDetailZoom;

  // 方案 1（進階）：全程零 DOM Marker。
  // 直接透過 MapLibre pointer 事件支援「一按即拖」，拖曳期間直接呼叫 GeoJSON source.setData
  // 即時更新途經點與相連的 track line（繞過 React re-render 維持 60fps），放開後才寫回 React state。
  useEffect(() => {
    const map = mapRef.current?.getMap();
    const canvasContainer = map?.getCanvasContainer();
    if (!mapReady || !map || !canvasContainer) return;
    routeMarkersRef.current.forEach((marker) => marker.remove());
    routeMarkersRef.current = [];
    if (!shouldShowRouteWaypoints || !isRouting) return;

    let draggingIndex: number | null = null;
    let dragStartClient: { x: number; y: number } | null = null;
    let hasMoved = false;
    let latestLngLat: [number, number] | null = null;
    let longPressTimer: number | null = null;
    let touchStartClient: { x: number; y: number } | null = null;
    let draftAnchors: RoutePoint[] | null = null;
    let draftWaypointFeatures: GeoJSON.Feature<GeoJSON.Point>[] | null = null;

    const clearLongPress = () => {
      if (longPressTimer !== null) window.clearTimeout(longPressTimer);
      longPressTimer = null;
      touchStartClient = null;
    };

    const getHitWaypointIndex = (clientX: number, clientY: number): number | null => {
      if (!map.getLayer('route-waypoints-symbol')) return null;
      const bounds = canvasContainer.getBoundingClientRect();
      const mapPoint: [number, number] = [
        clientX - bounds.left,
        clientY - bounds.top,
      ];
      const hit = map.queryRenderedFeatures(mapPoint, { layers: ['route-waypoints-symbol'] })[0];
      if (!hit) return null;
      const rawIndex = hit.properties?.index;
      const idx = typeof rawIndex === 'number' ? rawIndex : Number(rawIndex);
      return Number.isInteger(idx) && idx >= 0 && idx < routeAnchors.length ? idx : null;
    };

    const applyLivePreview = (index: number, lngLat: [number, number]) => {
      if (!draftAnchors) {
        draftAnchors = routeAnchors.map((pt) => [pt[0], pt[1]] as RoutePoint);
      }
      draftAnchors[index] = lngLat;

      if (!draftWaypointFeatures) {
        draftWaypointFeatures = routeWaypointsGeoJson.features.map((f) => ({
          ...f,
          geometry: { type: 'Point', coordinates: [...f.geometry.coordinates] },
        }));
      }
      const targetFeature = draftWaypointFeatures[index];
      if (targetFeature) {
        targetFeature.geometry = { type: 'Point', coordinates: lngLat };
      }

      const wpSource = map.getSource('route-waypoints') as GeoJSONSource | undefined;
      if (wpSource && typeof wpSource.setData === 'function') {
        wpSource.setData({
          type: 'FeatureCollection',
          features: draftWaypointFeatures,
        });
      }

      // 即時更新連接的 track line（繞過 React re-render 直接更新 WebGL line source）
      if (draftAnchors.length >= 2) {
        const routeSource = map.getSource(`planned-route-${activeRoute.id}`) as GeoJSONSource | undefined;
        if (routeSource && typeof routeSource.setData === 'function') {
          routeSource.setData({
            type: 'Feature',
            properties: { routeId: activeRoute.id },
            geometry: {
              type: 'LineString',
              coordinates: draftAnchors.map(([lng, lat]) => [lng, lat]),
            },
          });
        }
      }

      if (targetFeature) {
        const activeSource = map.getSource('route-waypoints-active') as GeoJSONSource | undefined;
        if (activeSource && typeof activeSource.setData === 'function') {
          activeSource.setData({
            type: 'FeatureCollection',
            features: [targetFeature],
          });
        }
      }
    };

    const startDrag = (index: number, clientX: number, clientY: number) => {
      draggingIndex = index;
      isDraggingRouteWaypointRef.current = true;
      dragStartClient = { x: clientX, y: clientY };
      hasMoved = false;
      latestLngLat = null;
      draftAnchors = null;
      draftWaypointFeatures = null;
      setWaypointMenu(null);
      setRouteInsertPreview(null);
      setSelectedRouteWaypointIndex(index);
      setHoveredRouteWaypointIndex(index);
      const initialActiveFeature = routeWaypointsGeoJson.features[index];
      if (initialActiveFeature) {
        const activeSource = map.getSource('route-waypoints-active') as GeoJSONSource | undefined;
        if (activeSource && typeof activeSource.setData === 'function') {
          activeSource.setData({
            type: 'FeatureCollection',
            features: [initialActiveFeature],
          });
        }
      }
      map.dragPan.disable();
      map.getCanvas().style.setProperty('cursor', 'grab');
    };

    const moveDrag = (clientX: number, clientY: number) => {
      if (draggingIndex === null || !dragStartClient) return;
      if (!hasMoved && Math.hypot(clientX - dragStartClient.x, clientY - dragStartClient.y) > 3) {
        hasMoved = true;
        clearLongPress();
      }
      if (!hasMoved) return;
      const bounds = canvasContainer.getBoundingClientRect();
      const { lng, lat } = map.unproject([clientX - bounds.left, clientY - bounds.top]);
      latestLngLat = [lng, lat];
      applyLivePreview(draggingIndex, latestLngLat);
    };

    const finishDrag = () => {
      clearLongPress();
      isDraggingRouteWaypointRef.current = false;
      if (draggingIndex === null) return;
      const finalIndex = draggingIndex;
      const finalLngLat = latestLngLat;
      const didMove = hasMoved;
      draggingIndex = null;
      dragStartClient = null;
      hasMoved = false;
      latestLngLat = null;
      draftAnchors = null;
      draftWaypointFeatures = null;
      map.dragPan.enable();
      map.getCanvas().style.removeProperty('cursor');

      if (didMove && finalLngLat) {
        // 抑制拖曳結束瞬間觸發的地圖 click，避免誤新增額外途經點
        ignoreNextRouteMapClickRef.current = true;
        if (ignoreNextRouteMapClickTimerRef.current !== null) {
          window.clearTimeout(ignoreNextRouteMapClickTimerRef.current);
        }
        ignoreNextRouteMapClickTimerRef.current = window.setTimeout(() => {
          ignoreNextRouteMapClickRef.current = false;
          ignoreNextRouteMapClickTimerRef.current = null;
        }, 250);
        setRouteAnchors((points) => points.map((point, pointIndex) => (
          pointIndex === finalIndex ? finalLngLat : point
        )));
      }
    };

    const onMouseDown = (event: MouseEvent) => {
      if (event.button !== 0) return;
      const hitIndex = getHitWaypointIndex(event.clientX, event.clientY);
      if (hitIndex === null) return;
      event.preventDefault();
      event.stopPropagation();
      startDrag(hitIndex, event.clientX, event.clientY);
    };

    const onMouseMove = (event: MouseEvent) => {
      if (draggingIndex === null) return;
      event.preventDefault();
      moveDrag(event.clientX, event.clientY);
    };

    const onMouseUp = () => {
      finishDrag();
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        finishDrag();
        return;
      }
      const touch = event.touches[0];
      const hitIndex = getHitWaypointIndex(touch.clientX, touch.clientY);
      if (hitIndex === null) return;
      clearLongPress();
      touchStartClient = { x: touch.clientX, y: touch.clientY };
      startDrag(hitIndex, touch.clientX, touch.clientY);

      if (isMobileViewport) {
        longPressTimer = window.setTimeout(() => {
          longPressTimer = null;
          if (!touchStartClient || hasMoved) return;
          const menuPos = touchStartClient;
          finishDrag();
          ignoreNextRouteMapClickRef.current = true;
          if (ignoreNextRouteMapClickTimerRef.current !== null) {
            window.clearTimeout(ignoreNextRouteMapClickTimerRef.current);
          }
          ignoreNextRouteMapClickTimerRef.current = window.setTimeout(() => {
            ignoreNextRouteMapClickRef.current = false;
            ignoreNextRouteMapClickTimerRef.current = null;
          }, 1200);
          setWaypointMenu({
            type: 'waypoint',
            index: hitIndex,
            x: menuPos.x,
            y: menuPos.y,
          });
        }, 550);
      }
    };

    const onTouchMove = (event: TouchEvent) => {
      if (draggingIndex === null || event.touches.length !== 1) {
        finishDrag();
        return;
      }
      const touch = event.touches[0];
      if (touchStartClient && Math.hypot(touch.clientX - touchStartClient.x, touch.clientY - touchStartClient.y) > 8) {
        clearLongPress();
      }
      event.preventDefault();
      moveDrag(touch.clientX, touch.clientY);
    };

    const onTouchEnd = () => {
      finishDrag();
    };

    canvasContainer.addEventListener('mousedown', onMouseDown, { capture: true });
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', onMouseUp);
    canvasContainer.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);

    return () => {
      finishDrag();
      canvasContainer.removeEventListener('mousedown', onMouseDown, { capture: true });
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', onMouseUp);
      canvasContainer.removeEventListener('touchstart', onTouchStart, { capture: true });
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [activeRoute.id, isMobileViewport, isRouting, mapReady, routeAnchors, routeWaypointsGeoJson, setRouteAnchors, shouldShowRouteWaypoints]);

  // 桌面版右鍵點擊 WebGL 途經點圓點時直接選取並開啟選項選單
  useEffect(() => {
    const map = mapRef.current?.getMap();
    const canvasContainer = map?.getCanvasContainer();
    if (!mapReady || !map || !canvasContainer || !shouldShowRouteWaypoints || !isRouting) return;

    const onContextMenu = (event: MouseEvent) => {
      const bounds = canvasContainer.getBoundingClientRect();
      const mapPoint: [number, number] = [
        event.clientX - bounds.left,
        event.clientY - bounds.top,
      ];
      if (!map.getLayer('route-waypoints-symbol')) return;
      const hit = map.queryRenderedFeatures(mapPoint, { layers: ['route-waypoints-symbol'] })[0];
      const rawIndex = hit?.properties?.index;
      const index = typeof rawIndex === 'number' ? rawIndex : Number(rawIndex);
      if (!Number.isInteger(index) || index < 0 || index >= routeAnchors.length) return;
      event.preventDefault();
      event.stopPropagation();
      const suppressedMenu = suppressWaypointContextMenuRef.current;
      if (
        suppressedMenu?.index === index
        && Date.now() - suppressedMenu.createdAt < 1500
      ) {
        suppressWaypointContextMenuRef.current = null;
        return;
      }
      setSelectedRouteWaypointIndex(index);
      setWaypointMenu({ type: 'waypoint', index, x: event.clientX, y: event.clientY });
    };

    canvasContainer.addEventListener('contextmenu', onContextMenu);
    return () => {
      canvasContainer.removeEventListener('contextmenu', onContextMenu);
    };
  }, [isRouting, mapReady, routeAnchors.length, shouldShowRouteWaypoints]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    const canvasContainer = map?.getCanvasContainer();
    if (
      !mapReady
      || !map
      || !canvasContainer
      || !areTracksVisible
      || !isMobileViewport
      || !isRouting
      || !activeRoute.useOfflineRouting
      || routeAnchors.length < 2
      || routeCoordinates.length < 2
    ) return;

    let longPressTimer: number | null = null;
    let startPoint: { x: number; y: number } | null = null;
    const clearLongPress = () => {
      if (longPressTimer !== null) window.clearTimeout(longPressTimer);
      longPressTimer = null;
      startPoint = null;
    };
    const onTouchStart = (event: TouchEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-route-waypoint-marker="true"]')) return;
      if (event.touches.length !== 1) {
        clearLongPress();
        return;
      }
      const touch = event.touches[0];
      startPoint = { x: touch.clientX, y: touch.clientY };
      longPressTimer = window.setTimeout(() => {
        longPressTimer = null;
        if (!startPoint) return;
        const bounds = canvasContainer.getBoundingClientRect();
        const mapPoint: [number, number] = [
          startPoint.x - bounds.left,
          startPoint.y - bounds.top,
        ];
        const routeLayerId = `planned-route-line-${activeRoute.id}`;
        if (!map.queryRenderedFeatures(mapPoint, { layers: [routeLayerId] }).length) return;

        const { lng, lat } = map.unproject(mapPoint);
        const { point, segmentIndex } = closestRouteSegment([lng, lat], routeCoordinates);
        const insertionIndex = getRouteInsertionIndex(point, routeAnchors, routeCoordinates, segmentIndex);
        suppressWaypointContextMenuRef.current = { index: insertionIndex, createdAt: Date.now() };
        ignoreNextRouteMapClickRef.current = true;
        if (ignoreNextRouteMapClickTimerRef.current !== null) {
          window.clearTimeout(ignoreNextRouteMapClickTimerRef.current);
        }
        ignoreNextRouteMapClickTimerRef.current = window.setTimeout(() => {
          ignoreNextRouteMapClickRef.current = false;
          ignoreNextRouteMapClickTimerRef.current = null;
        }, 1200);
        setRouteAnchors((points) => [
          ...points.slice(0, insertionIndex),
          point,
          ...points.slice(insertionIndex),
        ]);
        setRouteInsertPreview(null);
      }, 550);
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!startPoint || event.touches.length !== 1) {
        clearLongPress();
        return;
      }
      const touch = event.touches[0];
      if (Math.hypot(touch.clientX - startPoint.x, touch.clientY - startPoint.y) > 12) {
        clearLongPress();
      }
    };
    const onTouchEnd = () => clearLongPress();
    const onContextMenu = (event: MouseEvent) => {
      const bounds = canvasContainer.getBoundingClientRect();
      const mapPoint: [number, number] = [
        event.clientX - bounds.left,
        event.clientY - bounds.top,
      ];
      if (map.queryRenderedFeatures(mapPoint, { layers: [`planned-route-line-${activeRoute.id}`] }).length) {
        event.preventDefault();
      }
    };

    canvasContainer.addEventListener('touchstart', onTouchStart, { passive: true });
    canvasContainer.addEventListener('touchmove', onTouchMove, { passive: true });
    canvasContainer.addEventListener('touchend', onTouchEnd);
    canvasContainer.addEventListener('touchcancel', onTouchEnd);
    canvasContainer.addEventListener('contextmenu', onContextMenu);
    return () => {
      clearLongPress();
      canvasContainer.removeEventListener('touchstart', onTouchStart);
      canvasContainer.removeEventListener('touchmove', onTouchMove);
      canvasContainer.removeEventListener('touchend', onTouchEnd);
      canvasContainer.removeEventListener('touchcancel', onTouchEnd);
      canvasContainer.removeEventListener('contextmenu', onContextMenu);
    };
  }, [activeRoute.id, activeRoute.useOfflineRouting, areTracksVisible, isMobileViewport, isRouting, mapReady, routeAnchors, routeCoordinates, setRouteAnchors]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (
      !mapReady
      || !map
      || !areTracksVisible
      || routeCoordinates.length < 2
      || !routeProfileHover
      || !Number.isFinite(routeProfileHover.coordinate[0])
      || !Number.isFinite(routeProfileHover.coordinate[1])
    ) {
      routeProfileHoverMarkerRef.current?.remove();
      routeProfileHoverMarkerRef.current = null;
      return;
    }
    if (!routeProfileHoverMarkerRef.current) {
      const element = document.createElement('div');
      element.className = 'h-4 w-4 rounded-full border-[3px] border-white bg-amber-500 shadow-[0_1px_7px_rgba(15,23,42,0.55)] ring-2 ring-amber-600/70';
      element.style.pointerEvents = 'none';
      element.setAttribute('aria-label', language === 'zh' ? '圖表游標位置' : 'Chart cursor position');
      routeProfileHoverMarkerRef.current = new MapLibreMarkerConstructor({
        element,
        anchor: 'center',
        subpixelPositioning: true,
      })
        .setOpacity(1, 1)
        .setLngLat(routeProfileHover.coordinate)
        .addTo(map);
    }
    routeProfileHoverMarkerRef.current.setLngLat(routeProfileHover.coordinate);
  }, [areTracksVisible, language, mapReady, routeCoordinates.length, routeProfileHover]);

  useEffect(() => {
    const mobileViewport = window.matchMedia('(max-width: 639px)');
    const updateViewport = () => setIsMobileViewport(mobileViewport.matches);
    updateViewport();
    mobileViewport.addEventListener('change', updateViewport);
    return () => mobileViewport.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!mapReady || !map) return;

    const attributionControl = new AttributionControl({ compact: isMobileViewport });
    map.addControl(attributionControl, 'bottom-right');

    const attribution = map.getContainer().querySelector<HTMLElement>('details.maplibregl-ctrl-attrib');
    const attributionInner = attribution?.querySelector<HTMLElement>('.maplibregl-ctrl-attrib-inner');
    const bottomRightControls = map.getContainer().querySelector('.maplibregl-ctrl-bottom-right');
    if (attribution && bottomRightControls) {
      bottomRightControls.append(attribution);
    }

    if (isMobileViewport) {
      let isMobileAttribOpen = false;
      let isDraggingScroll = false;
      let dragStartX = 0;
      let dragStartScrollLeft = 0;
      let didDragScroll = false;

      const toggleButton = attribution?.querySelector<HTMLElement>('summary.maplibregl-ctrl-attrib-button');

      const syncMobileAttributionState = () => {
        if (!attribution) return;
        // 保持 <details open>，讓 CSS transition 可以在開關雙向平滑執行
        attribution.setAttribute('open', '');
        attribution.classList.remove('maplibregl-compact-show', 'maplibregl-attrib-expanded', 'maplibregl-attrib-truncated');
        attribution.classList.toggle('maplibregl-mobile-attrib-open', isMobileAttribOpen);
        toggleButton?.setAttribute('aria-expanded', String(isMobileAttribOpen));
      };

      const onToggleClick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        isMobileAttribOpen = !isMobileAttribOpen;
        syncMobileAttributionState();
        if (!isMobileAttribOpen && attributionInner) {
          attributionInner.scrollLeft = 0;
        }
      };

      const onDocumentPointerDown = (event: globalThis.PointerEvent) => {
        if (!isMobileAttribOpen || !attribution) return;
        if (event.target instanceof Node && attribution.contains(event.target)) return;
        isMobileAttribOpen = false;
        syncMobileAttributionState();
      };

      // 防止觸控拖拉 credit 時連帶拖動底層地圖
      const stopTouchPropagation = (event: TouchEvent) => {
        event.stopPropagation();
      };

      // 支援滑鼠按住拖拉水平捲動（方便在 Mobile mode 模擬器或混合裝置操作）
      const onInnerPointerDown = (event: globalThis.PointerEvent) => {
        event.stopPropagation();
        if (!attributionInner || event.pointerType === 'touch') return;
        isDraggingScroll = true;
        didDragScroll = false;
        dragStartX = event.clientX;
        dragStartScrollLeft = attributionInner.scrollLeft;
        attributionInner.classList.add('is-dragging');
        try {
          attributionInner.setPointerCapture(event.pointerId);
        } catch {
          // ignore
        }
      };

      const onInnerPointerMove = (event: globalThis.PointerEvent) => {
        if (!isDraggingScroll || !attributionInner) return;
        const deltaX = event.clientX - dragStartX;
        if (Math.abs(deltaX) > 4) {
          didDragScroll = true;
        }
        attributionInner.scrollLeft = dragStartScrollLeft - deltaX;
      };

      const endInnerDrag = (event: globalThis.PointerEvent) => {
        if (!isDraggingScroll || !attributionInner) return;
        isDraggingScroll = false;
        attributionInner.classList.remove('is-dragging');
        try {
          if (attributionInner.hasPointerCapture(event.pointerId)) {
            attributionInner.releasePointerCapture(event.pointerId);
          }
        } catch {
          // ignore
        }
      };

      const onInnerClickCapture = (event: MouseEvent) => {
        if (didDragScroll) {
          event.preventDefault();
          event.stopPropagation();
          didDragScroll = false;
        }
      };

      const onInnerWheel = (event: WheelEvent) => {
        if (!attributionInner) return;
        event.stopPropagation();
        if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
          attributionInner.scrollLeft += event.deltaY;
        }
      };

      toggleButton?.addEventListener('click', onToggleClick);
      document.addEventListener('pointerdown', onDocumentPointerDown);
      attributionInner?.addEventListener('touchstart', stopTouchPropagation, { passive: true });
      attributionInner?.addEventListener('touchmove', stopTouchPropagation, { passive: true });
      attributionInner?.addEventListener('pointerdown', onInnerPointerDown);
      attributionInner?.addEventListener('pointermove', onInnerPointerMove);
      attributionInner?.addEventListener('pointerup', endInnerDrag);
      attributionInner?.addEventListener('pointercancel', endInnerDrag);
      attributionInner?.addEventListener('click', onInnerClickCapture, true);
      attributionInner?.addEventListener('wheel', onInnerWheel, { passive: true });

      syncMobileAttributionState();
      const rafId = window.requestAnimationFrame(syncMobileAttributionState);
      map.on('styledata', syncMobileAttributionState);
      map.on('sourcedata', syncMobileAttributionState);

      return () => {
        window.cancelAnimationFrame(rafId);
        toggleButton?.removeEventListener('click', onToggleClick);
        document.removeEventListener('pointerdown', onDocumentPointerDown);
        attributionInner?.removeEventListener('touchstart', stopTouchPropagation);
        attributionInner?.removeEventListener('touchmove', stopTouchPropagation);
        attributionInner?.removeEventListener('pointerdown', onInnerPointerDown);
        attributionInner?.removeEventListener('pointermove', onInnerPointerMove);
        attributionInner?.removeEventListener('pointerup', endInnerDrag);
        attributionInner?.removeEventListener('pointercancel', endInnerDrag);
        attributionInner?.removeEventListener('click', onInnerClickCapture, true);
        attributionInner?.removeEventListener('wheel', onInnerWheel);
        map.off('styledata', syncMobileAttributionState);
        map.off('sourcedata', syncMobileAttributionState);
        map.removeControl(attributionControl);
      };
    }

    const applyCollapsedStyles = () => {
      if (!attribution || !attributionInner) return;
      attribution.style.maxWidth = 'min(17.5rem, 32vw)';
      attributionInner.style.display = 'block';
      attributionInner.style.overflow = 'hidden';
      attributionInner.style.textOverflow = 'ellipsis';
      attributionInner.style.whiteSpace = 'nowrap';
      attributionInner.style.textAlign = '';
    };

    const applyExpandedStyles = () => {
      if (!attribution || !attributionInner) return;
      attribution.style.maxWidth = 'min(36rem, calc(100vw - 3rem))';
      attributionInner.style.display = 'block';
      attributionInner.style.overflow = 'visible';
      attributionInner.style.textOverflow = 'clip';
      attributionInner.style.whiteSpace = 'normal';
      attributionInner.style.textAlign = 'right';
      attributionInner.style.cursor = '';
    };

    const syncAttributionTruncation = () => {
      if (!attribution || !attributionInner) return;
      if (attribution.classList.contains('maplibregl-attrib-expanded')) {
        attribution.classList.remove('maplibregl-attrib-truncated');
        applyExpandedStyles();
        return;
      }
      applyCollapsedStyles();
      const isTruncated = attributionInner.scrollWidth > attributionInner.clientWidth + 1;
      attribution.classList.toggle('maplibregl-attrib-truncated', isTruncated);
      attributionInner.style.cursor = isTruncated ? 'pointer' : '';
    };

    const onAttributionClick = (event: MouseEvent) => {
      if (!attribution) return;
      if (attribution.classList.contains('maplibregl-attrib-truncated')) {
        event.preventDefault();
        event.stopPropagation();
        attribution.classList.add('maplibregl-attrib-expanded');
        attribution.classList.remove('maplibregl-attrib-truncated');
        applyExpandedStyles();
        return;
      }
      if (
        attribution.classList.contains('maplibregl-attrib-expanded')
        && !(event.target instanceof Element && event.target.closest('a'))
      ) {
        attribution.classList.remove('maplibregl-attrib-expanded');
        syncAttributionTruncation();
      }
    };

    const onDocumentPointerDown = (event: globalThis.PointerEvent) => {
      if (!attribution || !attribution.classList.contains('maplibregl-attrib-expanded')) return;
      if (event.target instanceof Node && attribution.contains(event.target)) return;
      attribution.classList.remove('maplibregl-attrib-expanded');
      syncAttributionTruncation();
    };

    syncAttributionTruncation();
    attribution?.addEventListener('click', onAttributionClick);
    document.addEventListener('pointerdown', onDocumentPointerDown);

    const resizeObserver = attributionInner ? new ResizeObserver(syncAttributionTruncation) : null;
    if (attributionInner && resizeObserver) resizeObserver.observe(attributionInner);

    const mutationObserver = attributionInner ? new MutationObserver(syncAttributionTruncation) : null;
    if (attributionInner && mutationObserver) {
      mutationObserver.observe(attributionInner, { childList: true, subtree: true, characterData: true });
    }

    return () => {
      attribution?.removeEventListener('click', onAttributionClick);
      document.removeEventListener('pointerdown', onDocumentPointerDown);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      map.removeControl(attributionControl);
    };
  }, [isMobileViewport, mapReady]);

  const currentBasemap = BASEMAPS.find((basemap) => basemap.id === currentStyleId) || BASEMAPS[0];
  const isSatelliteBasemap = ['esri-sat', 'google-sat', 'google-hybrid', 'hk-imagery'].includes(currentStyleId);
  const hoveredHabitat = habitatHover
    ? HABITAT_TYPES.find(({ id }) => id === habitatHover.type)
    : undefined;
  const isPmtilesContourSource = contourDemSourceId in PMTILES_CONTOUR_SOURCES;
  const contourPmtilesSourceConfig = isPmtilesContourSource
    ? PMTILES_CONTOUR_SOURCES[contourDemSourceId as PmtilesContourSourceId]
    : null;
  const contourDemSourceConfig = !isPmtilesContourSource
    ? DEM_SOURCES[contourDemSourceId as DemSourceId]
    : null;
  const contourDemSource = terrainReady && !isPmtilesContourSource
    ? getContourDemSource(contourDemSourceId as DemSourceId)
    : null;
  const hillshadeDemSourceId: DemSourceId | null = hillshadeSourceId in DEM_SOURCES
    ? (hillshadeSourceId as DemSourceId)
    : null;
  const hillshadeDemSourceConfig = hillshadeDemSourceId
    ? DEM_SOURCES[hillshadeDemSourceId]
    : null;
  const hillshadeDemSource = terrainReady && hillshadeDemSourceId
    ? getContourDemSource(hillshadeDemSourceId)
    : null;
  const hillshadeSourceMapId = `terrain-hillshade-source-${hillshadeSourceId}`;
  const contourTiles = areContoursEnabled && terrainReady && contourDemSource
    ? contourDemSource.contourProtocolUrl({
      multiplier: 1,
      thresholds: CONTOUR_THRESHOLDS,
      elevationKey: 'ele',
      levelKey: 'level',
      contourLayer: 'contours',
      overzoom: 1,
    })
    : undefined;

  const [offlineMapAttachTick, setOfflineMapAttachTick] = useState(0);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    const isOfflineOsmMode = currentStyleId === 'openmaptiles-bright' && offlineBasemap.isEnabled;
    if (!map) {
      if (isOfflineOsmMode) {
        const timer = window.setTimeout(() => {
          setOfflineMapAttachTick((tick) => tick + 1);
        }, 150);
        return () => window.clearTimeout(timer);
      }
      return;
    }
    // 離線開啟時，首次線上 initialStyle 會失敗導致 mapReady 維持 false；
    // 啟用離線底圖時不應被 !mapReady 死鎖，允許直接以離線 style 喚醒地圖。
    if (!mapReady && !isOfflineOsmMode) return;

    let cancelled = false;

    const applyBasemapStyle = async () => {
      const hadReadyStyle = isStyleReadyRef.current;
      isStyleReadyRef.current = false;
      let styleInput: string | StyleSpecification = getBasemapStyle(
        currentBasemap,
        language,
        offlineBasemap.isEnabled,
      );

      if (isOfflineOsmMode) {
        const synced = await syncPmtilesSource();
        if (!synced) {
          offlineBasemap.reportError('無法載入本機 hk.pmtiles 檔案，請重新下載');
        } else {
          offlineBasemap.reportError(null);
        }
        styleInput = buildOfflineOsmBrightStyle(window.location.origin, language);
      }

      if (cancelled) return;

      map.once('style.load', () => {
        if (cancelled) return;
        isStyleReadyRef.current = true;
        setMapReady(true);
      });

      map.setStyle(styleInput, {
        // 切換離線 PMTiles 底圖時關閉 diff，避免遠端 tiles source 與 pmtiles:// source 混用殘留
        diff: !is3DModeEnabled && !isOfflineOsmMode && hadReadyStyle,
        ...(hadReadyStyle
          ? {
            transformStyle: (previousStyle, nextStyle) => {
              if (!previousStyle || !previousStyle.sources) return nextStyle;
              return preserveTerrainLayers(previousStyle, nextStyle);
            },
          }
          : {}),
      });
    };

    if (
      appliedBasemapId.current !== currentStyleId
      || (currentStyleId === 'openmaptiles-bright' && appliedOfflineOsmMode.current !== offlineBasemap.isEnabled)
    ) {
      appliedBasemapId.current = currentStyleId;
      appliedLocalizedBasemapLanguage.current = language;
      appliedOfflineOsmMode.current = offlineBasemap.isEnabled;
      if (is3DModeEnabled && isStyleReadyRef.current && map.getTerrain()) {
        map.setTerrain(null);
      }
      void applyBasemapStyle();
      return () => {
        cancelled = true;
      };
    }

    if (
      (currentStyleId === 'landsd-vector' || currentStyleId === 'arcgis-vector')
      && appliedLocalizedBasemapLanguage.current !== language
    ) {
      appliedLocalizedBasemapLanguage.current = language;
      if (is3DModeEnabled && isStyleReadyRef.current && map.getTerrain()) {
        map.setTerrain(null);
      }
      void applyBasemapStyle();
      return () => {
        cancelled = true;
      };
    }

    if (
      !mapReady
      || currentStyleId !== 'openmaptiles-bright'
      || appliedLocalizedBasemapLanguage.current === language
    ) {
      return () => {
        cancelled = true;
      };
    }

    let active = true;
    const updateLabels = async () => {
      try {
        await updateBrightLabelLanguage(map, language);
        if (active) appliedLocalizedBasemapLanguage.current = language;
      } catch (error) {
        if (active) console.error('Failed to update OpenMapTiles OSM Bright label language:', error);
      }
    };

    if (map.isStyleLoaded()) {
      void updateLabels();
    } else {
      map.once('style.load', updateLabels);
    }

    return () => {
      cancelled = true;
      active = false;
      map.off('style.load', updateLabels);
    };
  }, [currentBasemap, currentStyleId, is3DModeEnabled, language, mapReady, offlineBasemap.isEnabled, offlineMapAttachTick]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!mapReady || !map || !terrainReady) return;

    const isPmtilesTerrain = terrainDemSourceId === 'ceddLidar2020';
    const terrainDemSource = !isPmtilesTerrain
      ? getContourDemSource(terrainDemSourceId as DemSourceId)
      : null;
    const desiredTerrainUrl = isPmtilesTerrain
      ? toPmtilesProtocolUrl(HILLSHADE_SOURCES.ceddLidar2020.pmtilesPath)
      : terrainDemSource!.sharedDemProtocolUrl;
    let transitionFrame: number | null = null;
    let transitionStarted = false;
    let transitionCompleted = false;

    const setBuildingHeightScale = (scale: number) => {
      if (!map.getLayer(LIBERTY_BUILDING_LAYER_ID)) return;
      map.setPaintProperty(LIBERTY_BUILDING_LAYER_ID, 'fill-extrusion-height', [
        '*',
        ['to-number', ['get', 'render_height'], ['to-number', ['get', 'height'], 0]],
        scale,
      ]);
      map.setPaintProperty(LIBERTY_BUILDING_LAYER_ID, 'fill-extrusion-base', [
        '*',
        ['to-number', ['get', 'render_min_height'], ['to-number', ['get', 'min_height'], 0]],
        scale,
      ]);
    };

    const apply3DMode = () => {
      if (!isStyleReadyRef.current || (transitionStarted && !transitionCompleted)) return;

      updateTileZoomForAllSources(map, is3DModeEnabled);

      if (is3DModeEnabled) {
        const terrainSource = map.getStyle().sources[THREE_D_TERRAIN_SOURCE_ID];
        const currentTerrainEndpoint = terrainSource
          ? ('url' in terrainSource && typeof terrainSource.url === 'string'
            ? terrainSource.url
            : 'tiles' in terrainSource
              ? terrainSource.tiles?.[0]
              : undefined)
          : undefined;
        if (
          map.getSource(THREE_D_TERRAIN_SOURCE_ID)
          && currentTerrainEndpoint !== desiredTerrainUrl
        ) {
          if (map.getTerrain()?.source === THREE_D_TERRAIN_SOURCE_ID) {
            map.setTerrain(null);
          }
          map.removeSource(THREE_D_TERRAIN_SOURCE_ID);
        }
        if (!map.getSource(THREE_D_TERRAIN_SOURCE_ID)) {
          if (isPmtilesTerrain) {
            map.addSource(THREE_D_TERRAIN_SOURCE_ID, {
              type: 'raster-dem',
              url: desiredTerrainUrl,
              encoding: 'terrarium',
              tileSize: HILLSHADE_SOURCES.ceddLidar2020.tileSize,
              attribution: HILLSHADE_SOURCES.ceddLidar2020.attribution,
            });
          } else {
            const demConfig = DEM_SOURCES[terrainDemSourceId as DemSourceId];
            map.addSource(THREE_D_TERRAIN_SOURCE_ID, {
              type: 'raster-dem',
              tiles: [desiredTerrainUrl],
              encoding: 'terrarium',
              maxzoom: demConfig.maxzoom,
              tileSize: demConfig.tileSize,
              attribution: demConfig.attribution,
            });
          }
        }

        if (!map.getSource(LIBERTY_BUILDING_SOURCE_ID)) {
          map.addSource(LIBERTY_BUILDING_SOURCE_ID, {
            type: 'vector',
            url: 'https://tiles.openfreemap.org/planet',
            attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> | <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>',
          });
        }

        if (!map.getLayer(LIBERTY_BUILDING_LAYER_ID)) {
          const firstSymbolLayerId = map.getStyle().layers.find(
            (layer) => layer.type === 'symbol',
          )?.id;
          map.addLayer({
            id: LIBERTY_BUILDING_LAYER_ID,
            type: 'fill-extrusion',
            source: LIBERTY_BUILDING_SOURCE_ID,
            'source-layer': 'building',
            minzoom: 13,
            layout: {
              visibility: 'none',
            },
            paint: {
              'fill-extrusion-color': '#a7a7a5',
              'fill-extrusion-height': 0,
              'fill-extrusion-base': 0,
              'fill-extrusion-opacity': 0.85,
              'fill-extrusion-vertical-gradient': true,
            },
          }, firstSymbolLayerId);
          buildingHeightScaleRef.current = 0;
        }
      }

      const targetTerrainExaggeration = is3DModeEnabled ? THREE_D_TERRAIN_EXAGGERATION : 0;
      const targetBuildingHeightScale = is3DModeEnabled && are3DBuildingsEnabled ? 1 : 0;
      const syncToTarget = () => {
        if (map.getLayer(LIBERTY_BUILDING_LAYER_ID)) {
          if (Math.abs(buildingHeightScaleRef.current - targetBuildingHeightScale) >= 0.001) {
            setBuildingHeightScale(targetBuildingHeightScale);
            buildingHeightScaleRef.current = targetBuildingHeightScale;
          }
          const desiredVisibility = targetBuildingHeightScale > 0 ? 'visible' : 'none';
          if (
            map.getLayoutProperty(LIBERTY_BUILDING_LAYER_ID, 'visibility') !== desiredVisibility
          ) {
            map.setLayoutProperty(LIBERTY_BUILDING_LAYER_ID, 'visibility', desiredVisibility);
          }
        }

        if (is3DModeEnabled && map.getSource(THREE_D_TERRAIN_SOURCE_ID)) {
          const terrain = map.getTerrain();
          if (
            terrain?.source !== THREE_D_TERRAIN_SOURCE_ID
            || terrain.exaggeration !== targetTerrainExaggeration
          ) {
            map.setTerrain({
              source: THREE_D_TERRAIN_SOURCE_ID,
              exaggeration: targetTerrainExaggeration,
            });
          }
        } else if (map.getTerrain()?.source === THREE_D_TERRAIN_SOURCE_ID) {
          map.setTerrain(null);
        }
      };

      if (transitionCompleted) {
        syncToTarget();
        return;
      }

      transitionStarted = true;
      let terrain = map.getTerrain();
      if (
        is3DModeEnabled
        && map.getSource(THREE_D_TERRAIN_SOURCE_ID)
        && terrain?.source !== THREE_D_TERRAIN_SOURCE_ID
      ) {
        map.setTerrain({
          source: THREE_D_TERRAIN_SOURCE_ID,
          exaggeration: 0,
        });
        terrain = map.getTerrain();
      }

      const startingTerrainExaggeration = terrain?.source === THREE_D_TERRAIN_SOURCE_ID
        ? terrain.exaggeration ?? 0
        : 0;
      const startingBuildingHeightScale = buildingHeightScaleRef.current;
      if (
        Math.abs(startingTerrainExaggeration - targetTerrainExaggeration) < 0.001
        && Math.abs(startingBuildingHeightScale - targetBuildingHeightScale) < 0.001
      ) {
        transitionCompleted = true;
        syncToTarget();
        return;
      }

      if (
        map.getLayer(LIBERTY_BUILDING_LAYER_ID)
        && (targetBuildingHeightScale > 0 || startingBuildingHeightScale > 0)
      ) {
        map.setLayoutProperty(LIBERTY_BUILDING_LAYER_ID, 'visibility', 'visible');
      }

      const startedAt = performance.now();
      const animateTransition = (now: number) => {
        const progress = Math.min((now - startedAt) / THREE_D_TRANSITION_DURATION_MS, 1);
        const easedProgress = progress * progress * (3 - 2 * progress);
        const terrainExaggeration = startingTerrainExaggeration
          + (targetTerrainExaggeration - startingTerrainExaggeration) * easedProgress;
        if (map.getTerrain()?.source === THREE_D_TERRAIN_SOURCE_ID) {
          map.setTerrain({
            source: THREE_D_TERRAIN_SOURCE_ID,
            exaggeration: terrainExaggeration,
          });
        }

        const buildingHeightScale = startingBuildingHeightScale
          + (targetBuildingHeightScale - startingBuildingHeightScale) * easedProgress;
        setBuildingHeightScale(buildingHeightScale);
        buildingHeightScaleRef.current = buildingHeightScale;

        if (progress < 1) {
          transitionFrame = requestAnimationFrame(animateTransition);
          return;
        }

        transitionFrame = null;
        transitionCompleted = true;
        syncToTarget();
      };

      transitionFrame = requestAnimationFrame(animateTransition);
    };

    const apply3DModeAfterStyleLoad = () => {
      isStyleReadyRef.current = true;
      apply3DMode();
    };
    const apply3DModeAfterStyleData = () => {
      if (!map.isStyleLoaded()) return;
      isStyleReadyRef.current = true;
      apply3DMode();
    };
    map.on('style.load', apply3DModeAfterStyleLoad);
    map.on('styledata', apply3DModeAfterStyleData);
    if (map.isStyleLoaded()) {
      isStyleReadyRef.current = true;
    }
    apply3DMode();

    return () => {
      map.off('style.load', apply3DModeAfterStyleLoad);
      map.off('styledata', apply3DModeAfterStyleData);
      if (transitionFrame !== null) cancelAnimationFrame(transitionFrame);
    };
  }, [are3DBuildingsEnabled, currentStyleId, is3DModeEnabled, mapReady, terrainDemSourceId, terrainReady]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!mapReady || !map) return;
    map.easeTo({
      pitch: is3DModeEnabled ? 55 : 0,
      zoom: is3DModeEnabled ? Math.max(map.getZoom(), 13) : map.getZoom(),
      duration: THREE_D_TRANSITION_DURATION_MS,
      easing: (progress) => progress * progress * (3 - 2 * progress),
    });
  }, [is3DModeEnabled, mapReady]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!mapReady || !map) return;

    const syncHillshadeBeforeId = () => {
      setHillshadeBeforeId(getHillshadeBeforeLayerId(map.getStyle(), currentStyleId));
    };
    const onStyleLoad = () => {
      ensureRouteDirectionImage(map);
      if (shouldShowRouteWaypoints) {
        ensureRouteWaypointNumberImages(map, activeRouteColor, routeAnchors.length);
      }
      setRouteDirectionImageStyleId(currentStyleId);
      syncHillshadeBeforeId();
    };
    syncHillshadeBeforeId();
    map.on('style.load', onStyleLoad);
    return () => {
      map.off('style.load', onStyleLoad);
    };
  }, [currentStyleId, mapReady]);

  if (isAuthLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-xs font-bold uppercase tracking-widest text-slate-400">
        <LoaderCircle className="mr-2 h-4 w-4 animate-spin text-emerald-500" aria-hidden="true" />
        <span>{language === 'zh' ? '載入中...' : 'LOADING...'}</span>
      </div>
    );
  }

  // 權限管制防護：未登入或 user status !== 'active' 時顯示存取限制鎖定頁面
  if (!isAuthorized) {
    return (
      <div className="relative min-h-screen overflow-hidden bg-slate-950 font-sans text-slate-900 selection:bg-emerald-100 selection:text-emerald-900">
        {/* Background Ambience */}
        <div className="pointer-events-none absolute inset-0 z-0">
          <div className="absolute inset-0 z-10 bg-gradient-to-b from-slate-900/90 via-slate-900/95 to-slate-950" />
          <Image
            src="/cloudinary/dpvdoeoc0/image/upload/f_auto,q_auto/v1786118511/hero_bg/photo-1518173946687-a4c8892bbd9f.jpg"
            alt="Nature Background"
            fill
            sizes="100vw"
            unoptimized
            className="h-full w-full scale-105 object-cover opacity-25 blur-md"
          />
        </div>

        <div className="relative z-20 mx-auto flex min-h-[85vh] max-w-4xl items-center justify-center px-6 pb-20 pt-36">
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="relative w-full overflow-hidden rounded-[3rem] border border-white/80 bg-white/95 p-8 text-center shadow-2xl backdrop-blur-2xl sm:p-12"
          >
            <div className="mx-auto mb-6 h-20 w-20 rounded-3xl bg-gradient-to-tr from-emerald-500 to-teal-400 p-0.5 shadow-xl shadow-emerald-500/20">
              <div className="flex h-full w-full items-center justify-center rounded-[1.4rem] bg-white">
                <Lock className="h-10 w-10 text-emerald-600" />
              </div>
            </div>

            <h1 className="mb-3 text-2xl font-black tracking-tight text-slate-900 sm:text-4xl">
              {language === 'zh' ? '生態地圖僅供已啟用會員存取' : 'Map Access Restricted'}
            </h1>

            <p className="mb-6 text-xs font-bold uppercase tracking-widest text-emerald-600">
              {language === 'zh' ? '需要登入與 Active 帳號狀態' : 'Login & Active Account Required'}
            </p>

            <div className="mx-auto mb-8 max-w-md space-y-3 rounded-2xl border border-slate-100 bg-slate-50 p-5 text-left">
              <p className="text-xs font-medium leading-relaxed text-slate-600">
                {language === 'zh'
                  ? '香港自然生態地圖包含物種分布網格、棲地分佈與地理圖層等研究數據。根據權限規範，互動式生態地圖功能僅開放予已登入且帳號狀態為 Active 的正式會員使用。'
                  : 'The interactive biodiversity map, including species distribution grids, habitat layers, and spatial tools, is restricted to signed-in members with an Active account status.'}
              </p>
            </div>

            <div className="mx-auto max-w-xs space-y-3">
              <button
                type="button"
                onClick={() => openAuthReminder(language === 'zh' ? '互動式生態地圖' : 'Interactive Biodiversity Map')}
                className="group flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-slate-900 px-6 py-4 text-sm font-bold text-white shadow-xl transition-all duration-300 hover:bg-emerald-600 hover:shadow-emerald-500/20 active:scale-[0.98]"
              >
                <Sparkles className="h-4 w-4 text-emerald-400" />
                <span>{language === 'zh' ? '登入 / 註冊會員' : 'Sign In / Register'}</span>
              </button>

              <Link
                href="/"
                className="block w-full py-3 text-xs font-bold text-slate-400 transition-colors hover:text-slate-600"
              >
                {language === 'zh' ? '返回網站首頁' : 'Return to Home'}
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  return (
    <div className="map-page relative flex h-dvh w-full flex-col overflow-hidden bg-slate-100 pb-12 min-[1101px]:pb-0">
      {routeFailurePopup && <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-950/40 p-4">
        <section
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="route-failure-title"
          className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
        >
          <h2 id="route-failure-title" className="text-base font-black text-slate-900">
            {language === 'zh' ? '尋路失敗' : 'Route calculation failed'}
          </h2>
          <p className="mt-2 text-sm text-slate-700">{getRouteErrorMessage(routeFailurePopup.error, language)}</p>
          <p className="mt-2 text-sm text-slate-600">
            {routeFailurePopup.privateRoadsAllowed
              ? language === 'zh'
                ? '目前已允許私人道路，請嘗試調整途經點後再試。'
                : 'Private roads are already allowed. Try adjusting the waypoints and calculate again.'
              : language === 'zh'
                ? '請嘗試開啟「允許私人道路」後再試。'
                : 'Try enabling “Allow private roads” and calculate again.'}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRouteFailurePopup(null)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              {language === 'zh' ? '關閉' : 'Close'}
            </button>
            {!routeFailurePopup.privateRoadsAllowed && <button
              type="button"
              onClick={() => {
                setRouteFailurePopup(null);
                setAllowPrivateRoads(true);
              }}
              className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-700"
            >
              {language === 'zh' ? '允許私人道路並重試' : 'Allow and retry'}
            </button>}
          </div>
        </section>
      </div>}
      {stopLocationTrackingConfirmOpen && <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-950/40 p-4">
        <section
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="stop-location-tracking-title"
          className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
        >
          <h2 id="stop-location-tracking-title" className="text-base font-black text-slate-900">
            {language === 'zh' ? '停止實時定位與路線追蹤' : 'Stop live location & tracking'}
          </h2>
          <p className="mt-2 text-sm text-slate-700">
            {language === 'zh'
              ? '目前正在進行路線追蹤，關閉實時定位將會一併停止追蹤。請選擇要儲存或捨棄這段紀錄。'
              : 'Trail recording is currently active. Closing live location will also stop tracking. Choose whether to save or discard this recording.'}
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
            <button
              type="button"
              onClick={() => setStopLocationTrackingConfirmOpen(false)}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              {language === 'zh' ? '取消' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  await stopTrailRecording({ requireMinPoints: false });
                  setIsTrailPanelOpen(false);
                  setStopLocationTrackingConfirmOpen(false);
                  stopLiveLocationTrackingRef.current?.();
                })();
              }}
              className="cursor-pointer rounded-lg bg-red-600 px-3 py-2 text-sm font-bold text-white hover:bg-red-700"
            >
              {language === 'zh' ? '捨棄並關閉' : 'Discard & Close'}
            </button>
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  const recorded = await stopTrailRecording({ requireMinPoints: true });
                  setStopLocationTrackingConfirmOpen(false);
                  if (recorded.saved && recorded.points.length > 1) {
                    setIsTrailPanelOpen(false);
                    importGpxTrack(
                      recorded.name,
                      trailPointsToCoordinates(recorded.points),
                      recorded.startedAt,
                      recorded.points,
                    );
                    stopLiveLocationTrackingRef.current?.();
                  }
                })();
              }}
              className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-700"
            >
              {language === 'zh' ? '儲存並關閉' : 'Save & Close'}
            </button>
          </div>
        </section>
      </div>}
      {deleteTrackConfirm && <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-950/40 p-4">
        <section
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-track-title"
          className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
        >
          <h2 id="delete-track-title" className="text-base font-black text-slate-900">
            {language === 'zh' ? '確認刪除路線' : 'Delete track'}
          </h2>
          <p className="mt-2 text-sm text-slate-700">
            {language === 'zh'
              ? `確定要刪除「${deleteTrackConfirm.routeName}」嗎？刪除後將無法復原。`
              : `Are you sure you want to delete "${deleteTrackConfirm.routeName}"? This action cannot be undone.`}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTrackConfirm(null)}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              {language === 'zh' ? '取消' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={() => {
                removeRoute(deleteTrackConfirm.routeId);
                setDeleteTrackConfirm(null);
              }}
              className="cursor-pointer rounded-lg bg-red-600 px-3 py-2 text-sm font-bold text-white hover:bg-red-700"
            >
              {language === 'zh' ? '確認刪除' : 'Delete'}
            </button>
          </div>
        </section>
      </div>}
      {incompleteTrackPopup && <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-950/40 p-4">
        <section
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="incomplete-track-title"
          className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
        >
          <h2 id="incomplete-track-title" className="text-base font-black text-slate-900">
            {language === 'zh' ? '無法儲存路線' : 'Unable to save track'}
          </h2>
          <p className="mt-2 text-sm text-slate-700">
            {language === 'zh'
              ? '請在地圖上至少加入 2 個途經點以建立路線軌跡，才可進行儲存。'
              : 'Please add at least 2 waypoints on the map to create a track before saving.'}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                removeRoute(incompleteTrackPopup.routeId);
                setIncompleteTrackPopup(null);
              }}
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-600 hover:bg-red-100"
            >
              {language === 'zh' ? '放棄建立' : 'Discard track'}
            </button>
            <button
              type="button"
              onClick={() => setIncompleteTrackPopup(null)}
              className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-700"
            >
              {language === 'zh' ? '繼續編輯' : 'Continue editing'}
            </button>
          </div>
        </section>
      </div>}
      {exitMapConfirmIntent && <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-slate-950/40 p-4">
        <section
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="exit-map-confirm-title"
          className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
        >
          <h2 id="exit-map-confirm-title" className="text-base font-black text-slate-900">
            {language === 'zh' ? '即將離開地圖頁面' : 'Leave Map Page?'}
          </h2>
          <p className="mt-2 text-sm text-slate-700">
            {language === 'zh'
              ? '尚未儲存或同步的路線與資料可能會流失，確定要離開嗎？'
              : 'Any unsaved or unsynced tracks and data may be lost. Are you sure you want to leave?'}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                const intent = exitMapConfirmIntent;
                setExitMapConfirmIntent(null);
                // 若是由系統上一頁觸發，趁本次真實點擊補回基底哨兵層
                if (intent === 'back') {
                  const currentLayer = (window.history.state as { hkMapGuardLayer?: string } | null)?.hkMapGuardLayer;
                  if (!currentLayer) {
                    pushGuardLayer('base');
                  }
                }
              }}
              className="cursor-pointer rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              {language === 'zh' ? '留在地圖' : 'Stay'}
            </button>
            <button
              type="button"
              onClick={() => {
                const intent = exitMapConfirmIntent;
                setExitMapConfirmIntent(null);
                isAllowingExitRef.current = true;
                if (intent === 'home') {
                  window.location.assign('/');
                  return;
                }
                if (window.history.length > 1) {
                  window.history.back();
                } else {
                  window.location.assign('/');
                }
              }}
              className="cursor-pointer rounded-lg bg-red-600 px-3 py-2 text-sm font-bold text-white hover:bg-red-700"
            >
              {language === 'zh' ? '確定離開' : 'Leave'}
            </button>
          </div>
        </section>
      </div>}
      {(routeBusy || isHabitatLoading || isSpeciesGridLoading) && <div className="pointer-events-none fixed inset-x-0 top-0 z-[1000]" role="status" aria-label={language === 'zh'
        ? (isHabitatLoading
          ? `正在載入${HABITAT_TYPES.find(({ id }) => id === loadingHabitatType)?.name.zh ?? '棲地'} (${habitatProgressCount}/${habitatFetchSelection.size})`
          : routeBusy
            ? '正在計算路線'
            : '正在載入物種分佈資料')
        : (isHabitatLoading
          ? `Loading ${HABITAT_TYPES.find(({ id }) => id === loadingHabitatType)?.name.en ?? 'habitat'} (${habitatProgressCount}/${habitatFetchSelection.size})`
          : routeBusy
            ? 'Calculating route'
            : 'Loading species distribution')}>
        <div className="relative h-1 w-full overflow-hidden bg-slate-900/10 shadow-sm">
          <div className="absolute inset-y-0 w-2/5 bg-gradient-to-r from-emerald-400 via-sky-500 to-blue-600 shadow-[0_0_12px_rgba(14,165,233,0.65)]" style={{ animation: 'route-loading 1.25s ease-in-out infinite' }} />
        </div>
      </div>}
      <MapNavRail
        activePanel={activeSidebarPanel}
        language={language}
        waypointsCount={customWaypoints.length}
        tracksCount={routes.filter((route) => route.coordinates.length > 1 || route.anchors.length > 0).length}
        weatherAlertsCount={weather.activeWarningsCount}
        weatherActiveLayersCount={weather.activeLayerCount}
        onTogglePanel={toggleSidebarPanel}
        onRequestBackHome={() => setExitMapConfirmIntent('home')}
      />
      <div ref={speciesGridPanelBoundsRef} className={`relative min-h-0 flex-1 transition-[margin-left] duration-300 ease-in-out ${isMapSidebarCollapsed ? 'min-[1101px]:ml-14' : 'min-[1101px]:ml-[396px]'
        }`}>
        <Map
          ref={mapRef}
          initialViewState={INITIAL_VIEW_STATE}
          mapStyle={initialStyle}
          attributionControl={false}
          maxZoom={
            currentStyleId === 'landsd-vector'
              || currentStyleId === 'openmaptiles-bright'
              || currentStyleId === 'arcgis-vector'
              ? 20
              : 18
          }
          minZoom={3}
          reuseMaps
          interactiveLayerIds={[
            ...(shouldShowRouteWaypoints ? ['route-waypoints-symbol'] : []),
            ...(areTracksVisible
              ? routes
                .filter((route) => route.coordinates.length > 1)
                .map((route) => `planned-route-line-${route.id}`)
              : []),
            ...visibleSpeciesGridLayerIds,
            ...(areHabitatsEnabled
              ? HABITAT_TYPES
                .filter(({ id }) => (
                  habitatDisplaySelection.has(id)
                  && (habitatData[id]?.features.length ?? 0) > 0
                ))
                .map(({ id }) => `habitat-map-fills-${id}`)
              : []),
            ...PROTECTED_AREA_LAYERS
              .filter(({ id }) => (
                protectedAreaSelection.has(id)
                && (protectedAreaData[id]?.features.length ?? 0) > 0
              ))
              .map(({ id }) => `protected-area-fills-${id}`),
            ...(weather.layers.temperature && (weather.overview?.geojson.temperature.features.length ?? 0) > 0
              ? ['weather-temp-circle', 'weather-temp-label']
              : []),
            ...(weather.layers.rainfall && (weather.overview?.geojson.rainfall.features.length ?? 0) > 0
              ? ['weather-rain-circle', 'weather-rain-label']
              : []),
            ...(weather.layers.tideStations && (weather.overview?.geojson.tideStations.features.length ?? 0) > 0
              ? ['weather-tide-circle', 'weather-tide-label']
              : []),
          ]}
          onClick={(event) => {
            const hadOpenOverlay = isBasemapPickerOpen
              || isTerrainPickerOpen
              || isHabitatPickerOpen
              || waypointMenu !== null
              || activeWaypointMenu !== null
              || selectedSpeciesGrid !== null
              || weather.selectedFeature !== null;
            if (ignoreNextRouteMapClickRef.current) {
              ignoreNextRouteMapClickRef.current = false;
              if (ignoreNextRouteMapClickTimerRef.current !== null) {
                window.clearTimeout(ignoreNextRouteMapClickTimerRef.current);
                ignoreNextRouteMapClickTimerRef.current = null;
              }
              return;
            }
            const clickedWeatherFeature = !isRouting
              ? event.features?.find((feature) => (
                (WEATHER_INTERACTIVE_LAYER_IDS as readonly string[]).includes(feature.layer.id)
              ))
              : undefined;
            if (clickedWeatherFeature && clickedWeatherFeature.geometry.type === 'Point') {
              const props = clickedWeatherFeature.properties ?? {};
              const [lng, lat] = clickedWeatherFeature.geometry.coordinates as [number, number];
              const rawValue = props.value;
              const parsedValue = typeof rawValue === 'number'
                ? rawValue
                : typeof rawValue === 'string' && rawValue !== '' && rawValue !== 'null'
                  ? Number(rawValue)
                  : null;
              const parseOptionalNum = (v: unknown) => {
                if (typeof v === 'number' && Number.isFinite(v)) return v;
                if (typeof v === 'string' && v !== '' && v !== 'null') {
                  const n = Number(v);
                  return Number.isFinite(n) ? n : null;
                }
                return null;
              };
              weather.setSelectedFeature({
                layerType: (props.layerType as SelectedWeatherFeature['layerType']) || 'temperature',
                stationKey: String(props.stationKey ?? ''),
                code: String(props.code ?? ''),
                nameTc: String(props.nameTc ?? ''),
                nameEn: String(props.nameEn ?? ''),
                value: parsedValue !== null && Number.isFinite(parsedValue) ? parsedValue : null,
                unit: String(props.unit ?? ''),
                label: String(props.label ?? ''),
                color: String(props.color ?? '#0284C7'),
                quality: props.quality === 'provisional' ? 'provisional' : 'official',
                coordQuality: props.coordQuality === 'approx' ? 'approx' : 'verified',
                extra: typeof props.extra === 'string' && props.extra ? props.extra : undefined,
                obsTime: typeof props.obsTime === 'string' ? props.obsTime : null,
                maxTemp: parseOptionalNum(props.maxTemp),
                minTemp: parseOptionalNum(props.minTemp),
                tempDiff24h: parseOptionalNum(props.tempDiff24h),
                rh: parseOptionalNum(props.rh),
                windSpeed: parseOptionalNum(props.windSpeed),
                windGust: parseOptionalNum(props.windGust),
                pressure: parseOptionalNum(props.pressure),
                coordinates: [lng, lat],
              });
              setWaypointMenu(null);
              setActiveWaypointMenu(null);
              setIsBasemapPickerOpen(false);
              setIsTerrainPickerOpen(false);
              setIsHabitatPickerOpen(false);
              return;
            }
            weather.setSelectedFeature(null);
            setWaypointMenu(null);
            setActiveWaypointMenu(null);
            setIsBasemapPickerOpen(false);
            setIsTerrainPickerOpen(false);
            setIsHabitatPickerOpen(false);
            const clickedSpeciesGrid = !isRouting
              ? event.features?.find((feature) => visibleSpeciesGridLayerIds.has(feature.layer.id))
              : undefined;
            const clickedSpeciesGridId = clickedSpeciesGrid?.properties?.grid_id;
            const clickedGridSpeciesKeys = clickedSpeciesGridId !== undefined && clickedSpeciesGridId !== null
              ? Array.from(new Set((event.features ?? [])
                .filter((feature) => (
                  visibleSpeciesGridLayerIds.has(feature.layer.id)
                  && String(feature.properties?.grid_id) === String(clickedSpeciesGridId)
                ))
                .map((feature) => visibleSpeciesGridLayers.find(
                  ({ layerId }) => layerId === feature.layer.id,
                )?.speciesKey)
                .filter((speciesKey): speciesKey is string => speciesKey !== undefined)))
              : [];
            if (clickedSpeciesGridId !== undefined && clickedSpeciesGridId !== null && clickedGridSpeciesKeys.length > 0) {
              setSelectedSpeciesGrid({
                gridId: String(clickedSpeciesGridId),
                speciesKeys: clickedGridSpeciesKeys,
                activeSpeciesKey: clickedGridSpeciesKeys[0],
              });
            } else {
              setSelectedSpeciesGrid(null);
            }
            setHoveredSpeciesGrid(null);
            if (isWaypointAddMode || isRouting || clickedSpeciesGrid) {
              clearSelectedPolygon();
            }
            if (isRouting) {
              if (isDraggingRouteWaypointRef.current) return;
              const clickedWaypointFeature = event.features?.find(
                (feature) => feature.layer.id === 'route-waypoints-symbol',
              );
              if (clickedWaypointFeature) {
                const rawIndex = clickedWaypointFeature.properties?.index;
                const waypointIndex = typeof rawIndex === 'number' ? rawIndex : Number(rawIndex);
                if (Number.isInteger(waypointIndex) && waypointIndex >= 0 && waypointIndex < routeAnchors.length) {
                  setSelectedRouteWaypointIndex(waypointIndex);
                  setRouteInsertPreview(null);
                  return;
                }
              }
              const clickedRoute = event.features?.some((feature) => feature.layer.id === `planned-route-line-${activeRouteId}`);
              if (clickedRoute && routeInsertPreview) {
                setRouteAnchors((points) => [
                  ...points.slice(0, routeInsertPreview.index),
                  routeInsertPreview.point,
                  ...points.slice(routeInsertPreview.index),
                ]);
              } else {
                setRouteAnchors((points) => [...points, [event.lngLat.lng, event.lngLat.lat]]);
              }
              setRouteInsertPreview(null);
            } else {
              const clickedRouteFeature = event.features?.find(
                (feature) => feature.layer.id.startsWith('planned-route-line-'),
              );
              const clickedRouteId = typeof clickedRouteFeature?.properties?.routeId === 'string'
                ? clickedRouteFeature.properties.routeId
                : clickedRouteFeature?.layer.id.replace(/^planned-route-line-/, '');
              if (clickedRouteId && routes.some((route) => route.id === clickedRouteId)) {
                cancelPendingWaypointClick();
                clearSelectedPolygon();
                setActiveRouteId(clickedRouteId);
                setRouteInsertPreview(null);
                setRouteProfileHover(null);
                setWaypointMenu(null);
              } else if (isWaypointAddMode && !clickedSpeciesGrid && !hadOpenOverlay) {
                // 延遲單擊執行，若於雙擊視窗內再次點擊或觸發 dblclick 縮放則取消新增航點
                const clickDetail = event.originalEvent && 'detail' in event.originalEvent
                  ? event.originalEvent.detail
                  : 1;
                if (pendingWaypointClickTimerRef.current !== null || clickDetail >= 2) {
                  cancelPendingWaypointClick();
                } else {
                  const coordinates: [number, number] = [event.lngLat.lng, event.lngLat.lat];
                  pendingWaypointClickTimerRef.current = window.setTimeout(() => {
                    pendingWaypointClickTimerRef.current = null;
                    createCustomWaypoint(coordinates);
                  }, 300);
                }
              } else if (!isWaypointAddMode && !clickedSpeciesGrid) {
                // 非編輯模式下，點擊多邊形才顯示名稱 tooltip 並高亮該多邊形；點擊空白處則回復
                const clickedProtectedAreaFeature = event.features?.find(
                  (feature) => feature.layer.id.startsWith('protected-area-fills-'),
                );
                const clickedProtectedAreaLayer = clickedProtectedAreaFeature
                  ? PROTECTED_AREA_LAYERS.find(
                    ({ id }) => clickedProtectedAreaFeature.layer.id === `protected-area-fills-${id}`,
                  )
                  : undefined;

                if (clickedProtectedAreaFeature && clickedProtectedAreaLayer) {
                  const rawIndex = clickedProtectedAreaFeature.properties?.__featureIndex;
                  const featureIndex = typeof rawIndex === 'number'
                    ? rawIndex
                    : typeof rawIndex === 'string' && rawIndex !== ''
                      ? Number(rawIndex)
                      : -1;
                  const fullFeature = featureIndex >= 0
                    ? protectedAreaDataRef.current[clickedProtectedAreaLayer.id]?.features[featureIndex]
                    : undefined;
                  const highlightFeature: FeatureCollection['features'][number] = fullFeature ?? {
                    type: 'Feature',
                    properties: clickedProtectedAreaFeature.properties ?? {},
                    geometry: clickedProtectedAreaFeature.geometry,
                  };
                  polygonSelectionCounterRef.current += 1;
                  setSelectedPolygonHighlight({
                    kind: 'protected-area',
                    layerId: clickedProtectedAreaLayer.id,
                    color: clickedProtectedAreaLayer.color,
                    feature: highlightFeature,
                    selectionId: polygonSelectionCounterRef.current,
                  });
                  setProtectedAreaHover({
                    layerId: clickedProtectedAreaLayer.id,
                    name: getProtectedAreaName(
                      clickedProtectedAreaLayer.id,
                      clickedProtectedAreaFeature.properties,
                      language,
                    ),
                    coordinates: [event.lngLat.lng, event.lngLat.lat],
                  });
                  setHabitatHover(null);
                } else {
                  const clickedHabitatFeature = event.features?.find(
                    (feature) => feature.layer.id.startsWith('habitat-map-fills-'),
                  );
                  const clickedHabitat = clickedHabitatFeature
                    ? HABITAT_TYPES.find(
                      ({ id }) => clickedHabitatFeature.layer.id === `habitat-map-fills-${id}`,
                    )
                    : undefined;

                  if (clickedHabitatFeature && clickedHabitat) {
                    const rawIndex = clickedHabitatFeature.properties?.__featureIndex;
                    const featureIndex = typeof rawIndex === 'number'
                      ? rawIndex
                      : typeof rawIndex === 'string' && rawIndex !== ''
                        ? Number(rawIndex)
                        : -1;
                    const fullFeature = featureIndex >= 0
                      ? habitatDataRef.current[clickedHabitat.id]?.features[featureIndex]
                      : undefined;
                    const highlightFeature: FeatureCollection['features'][number] = fullFeature ?? {
                      type: 'Feature',
                      properties: clickedHabitatFeature.properties ?? {},
                      geometry: clickedHabitatFeature.geometry,
                    };
                    polygonSelectionCounterRef.current += 1;
                    setSelectedPolygonHighlight({
                      kind: 'habitat',
                      habitatId: clickedHabitat.id,
                      color: clickedHabitat.color,
                      feature: highlightFeature,
                      selectionId: polygonSelectionCounterRef.current,
                    });
                    setHabitatHover({
                      type: clickedHabitat.id,
                      coordinates: [event.lngLat.lng, event.lngLat.lat],
                    });
                    setProtectedAreaHover(null);
                  } else {
                    clearSelectedPolygon();
                  }
                }
              }
            }
          }}
          onDblClick={() => {
            cancelPendingWaypointClick();
          }}
          onMoveStart={(event) => {
            cancelPendingWaypointClick();
            setHoveredSpeciesGrid(null);
            if (event.originalEvent) {
              setActiveWaypointMenu(null);
              setWaypointMenu(null);
            }
          }}
          onMouseMove={(event) => {
            const speciesGridFeature = !isRouting && !selectedSpeciesGrid
              ? event.features?.find((feature) => visibleSpeciesGridLayerIds.has(feature.layer.id))
              : undefined;
            const speciesGridId = speciesGridFeature?.properties?.grid_id;
            const matchingSpeciesGridFeatures = speciesGridId !== undefined && speciesGridId !== null
              ? (event.features ?? []).filter((feature) => (
                visibleSpeciesGridLayerIds.has(feature.layer.id)
                && String(feature.properties?.grid_id) === String(speciesGridId)
              ))
              : [];
            const hoveredSpecies = matchingSpeciesGridFeatures.flatMap((feature) => {
              const layer = visibleSpeciesGridLayers.find(({ layerId }) => layerId === feature.layer.id);
              if (!layer) return [];
              const properties = feature.properties ?? {};
              return [{
                speciesKey: layer.speciesKey,
                scientificName: layer.species.scientific_name,
                color: layer.color,
                inatCount: Number(properties.inatCount ?? 0),
                bgisCount: Number(properties.bgisCount ?? 0),
                ebirdCount: Number(properties.ebirdCount ?? 0),
              }];
            }).filter((species, index, entries) => (
              entries.findIndex(({ speciesKey }) => speciesKey === species.speciesKey) === index
            ));
            const hoveredWeatherFeature = !isRouting
              ? event.features?.find((feature) => (
                (WEATHER_INTERACTIVE_LAYER_IDS as readonly string[]).includes(feature.layer.id)
              ))
              : undefined;
            const hoveredRouteFeature = event.features?.find(
              (feature) => feature.layer.id.startsWith('planned-route-line-'),
            );
            const hoveredPolygonFeature = !isRouting && !isWaypointAddMode
              ? event.features?.find((feature) => (
                feature.layer.id.startsWith('protected-area-fills-')
                || feature.layer.id.startsWith('habitat-map-fills-')
              ))
              : undefined;
            if (hoveredWeatherFeature) {
              setHoveredSpeciesGrid(null);
              mapRef.current?.getMap().getCanvas().style.setProperty('cursor', 'pointer');
            } else if (speciesGridFeature && speciesGridId !== undefined && speciesGridId !== null && hoveredSpecies.length > 0) {
              setHoveredSpeciesGrid({
                gridId: String(speciesGridId),
                species: hoveredSpecies,
                coordinates: [event.lngLat.lng, event.lngLat.lat],
              });
              mapRef.current?.getMap().getCanvas().style.setProperty('cursor', 'pointer');
            } else {
              setHoveredSpeciesGrid(null);
              if (hoveredRouteFeature || hoveredPolygonFeature) {
                mapRef.current?.getMap().getCanvas().style.setProperty('cursor', 'pointer');
              } else if (isWaypointAddMode) {
                mapRef.current?.getMap().getCanvas().style.setProperty('cursor', 'crosshair');
              } else {
                mapRef.current?.getMap().getCanvas().style.removeProperty('cursor');
              }
            }

            if (isDraggingRouteWaypointRef.current) {
              setRouteInsertPreview(null);
              mapRef.current?.getMap().getCanvas().style.setProperty('cursor', 'grab');
              return;
            }
            const hoveredWaypointFeature = event.features?.find((feature) => feature.layer.id === 'route-waypoints-symbol');
            if (hoveredWaypointFeature) {
              const rawIndex = hoveredWaypointFeature.properties?.index;
              const wpIndex = typeof rawIndex === 'number' ? rawIndex : Number(rawIndex);
              const nextHovered = Number.isInteger(wpIndex) && wpIndex >= 0 ? wpIndex : null;
              setHoveredRouteWaypointIndex((prev) => (prev === nextHovered ? prev : nextHovered));
              mapRef.current?.getMap().getCanvas().style.setProperty('cursor', 'pointer');
              setRouteInsertPreview(null);
              return;
            }
            setHoveredRouteWaypointIndex((prev) => (prev === null ? prev : null));
            const overRoute = event.features?.some((feature) => feature.layer.id === `planned-route-line-${activeRouteId}`);
            if (!isRouting || !overRoute || routeAnchors.length < 2 || routeCoordinates.length < 2) {
              setRouteInsertPreview(null);
              return;
            }
            const { point, segmentIndex } = closestRouteSegment([event.lngLat.lng, event.lngLat.lat], routeCoordinates);
            setRouteInsertPreview({
              point,
              index: getRouteInsertionIndex(point, routeAnchors, routeCoordinates, segmentIndex),
            });
          }}
          onMouseLeave={() => {
            if (isDraggingRouteWaypointRef.current) return;
            setRouteInsertPreview(null);
            setHoveredRouteWaypointIndex(null);
            setHoveredSpeciesGrid(null);
            mapRef.current?.getMap().getCanvas().style.removeProperty('cursor');
          }}
          onError={(event) => {
            const errMessage = event?.error?.message || '';
            // 若線上底圖載入失敗且本機已有離線底圖，自動切換啟用離線底圖
            if (!offlineBasemap.isEnabled && offlineBasemap.isAvailable) {
              offlineBasemap.autoEnableIfAvailable();
              return;
            }
            // 若啟用離線底圖仍出現非字體類錯誤，顯示簡短原因協助除錯
            if (
              offlineBasemap.isEnabled
              && errMessage
              && !errMessage.includes('/api/map/fonts/')
            ) {
              offlineBasemap.reportError(errMessage);
            }
          }}
          onLoad={() => {
            initializeContourDemSources();
            const map = mapRef.current?.getMap();
            if (map) {
              ensureRouteDirectionImage(map);
              setRouteDirectionImageStyleId(currentStyleId);
              if (window.matchMedia('(max-width: 639px)').matches) {
                map.jumpTo({ zoom: Math.min(map.getZoom() + 0.2, map.getMaxZoom()) });
              }
            }
            isStyleReadyRef.current = true;
            if (!window.isSecureContext || !('geolocation' in navigator)) {
              setLocationError(language === 'zh'
                ? '即時定位需要 HTTPS 安全連線及可用的瀏覽器定位服務。'
                : 'Live location requires a secure HTTPS connection and browser location services.');
            }
            setTerrainReady(true);
            setMapReady(true);
          }}
        >
          {speciesGridLayers.map((layer) => layer.data && (
            <Source key={layer.sourceId} id={layer.sourceId} type="geojson" data={layer.data}>
              <Layer
                id={layer.layerId}
                type="fill"
                layout={{ visibility: layer.visible ? 'visible' : 'none' }}
                paint={{
                  'fill-color': [
                    'interpolate',
                    ['linear'],
                    ['get', 'totalCount'],
                    1, layer.colors[0],
                    3, layer.colors[1],
                    6, layer.colors[2],
                    12, layer.colors[3],
                    25, layer.colors[4],
                  ],
                  'fill-opacity': 0.62,
                }}
              />
              <Layer
                id={`${layer.layerId}-outline`}
                type="line"
                layout={{
                  visibility: layer.visible ? 'visible' : 'none',
                  'line-join': 'round',
                  'line-cap': 'round',
                }}
                paint={{
                  'line-color': layer.colors[4],
                  'line-opacity': 0.9,
                  'line-width': is3DModeEnabled ? 1.4 : 1,
                }}
              />
            </Source>
          ))}
          {areLotsEnabled && isLotZoomedIn && (
            <Source
              id="lot-boundary-tiles"
              type="raster"
              tiles={['/api/map/land-layers?type=lot&z={z}&x={x}&y={y}']}
              tileSize={256}
              maxzoom={22}
              attribution="© Lands Department (HKSAR)"
            >
              <Layer
                id="lot-boundaries"
                type="raster"
                minzoom={LOT_LAYER_MIN_ZOOM}
                paint={{ 'raster-opacity': 0.9, 'raster-fade-duration': 0 }}
              />
            </Source>
          )}
          {areGlaEnabled && (
            <Source
              id="gla-map-data"
              type="geojson"
              data={glaData}
              attribution='<a href="https://www.map.gov.hk/gm/map/search/lot" target="_blank" rel="noopener">GeoInfo Map © Lands Department (HKSAR)</a>'
            >
              <Layer
                id="gla-map-fills"
                type="fill"
                minzoom={GLA_LAYER_MIN_ZOOM}
                paint={{
                  'fill-color': '#f59e0b',
                  'fill-opacity': 0.12,
                }}
              />
              <Layer
                id="gla-map-outlines"
                type="line"
                minzoom={GLA_LAYER_MIN_ZOOM}
                paint={{
                  'line-color': '#b45309',
                  'line-opacity': 0.85,
                  'line-width': 1.2,
                }}
              />
              <Layer
                id="gla-map-labels"
                type="symbol"
                minzoom={GLA_LAYER_MIN_ZOOM}
                layout={{
                  'text-field': ['coalesce', ['get', 'label'], ['to-string', ['get', 'glaid']]],
                  'text-font': ['Open Sans Regular', 'Arial Unicode MS Regular'],
                  'text-size': ['interpolate', ['linear'], ['zoom'], GLA_LAYER_MIN_ZOOM, 11, 18, 12],
                  'text-max-width': 10,
                  'text-allow-overlap': false,
                }}
                paint={{
                  'text-color': '#78350f',
                  'text-halo-color': '#fff7ed',
                  'text-halo-width': 1.2,
                }}
              />
            </Source>
          )}
          {PROTECTED_AREA_LAYERS.map((layer) => {
            const collection = protectedAreaData[layer.id];
            if (!protectedAreaSelection.has(layer.id) || !collection) return null;
            return (
              <Source
                key={layer.id}
                id={`protected-area-${layer.id}`}
                type="geojson"
                data={collection}
                attribution='<a href="https://bih.gov.hk/en/bgis/index.html" target="_blank" rel="noopener">HKBIH BGIS</a>'
              >
                <Layer
                  id={`protected-area-fills-${layer.id}`}
                  type="fill"
                  paint={{
                    'fill-color': layer.color,
                    'fill-opacity': 0.16,
                  }}
                />
                <Layer
                  id={`protected-area-outlines-${layer.id}`}
                  type="line"
                  layout={{
                    'line-join': 'round',
                    'line-cap': 'round',
                  }}
                  paint={{
                    'line-color': layer.color,
                    'line-opacity': 0.9,
                    'line-width': 1.5,
                    ...(layer.id === 'coastal-protection-areas' ? { 'line-dasharray': [2, 1] } : {}),
                  }}
                />
              </Source>
            );
          })}
          {areHabitatsEnabled && HABITAT_TYPES.map((habitat) => {
            const collection = habitatData[habitat.id];
            if (
              !habitatDisplaySelection.has(habitat.id)
              || !collection
              || collection.features.length === 0
            ) return null;
            return (
              <Source key={habitat.id} id={`habitat-map-${habitat.id}`} type="geojson" data={collection}>
                <Layer
                  id={`habitat-map-fills-${habitat.id}`}
                  type="fill"
                  minzoom={HABITAT_MIN_ZOOM}
                  paint={{
                    'fill-color': habitat.color,
                    'fill-opacity': [
                      'interpolate',
                      ['linear'],
                      ['zoom'],
                      HABITAT_MIN_ZOOM,
                      0.38,
                      18,
                      0.5,
                    ],
                  }}
                />
                <Layer
                  id={`habitat-map-outlines-${habitat.id}`}
                  type="line"
                  minzoom={HABITAT_MIN_ZOOM}
                  paint={{
                    'line-color': habitat.color,
                    'line-opacity': 0.85,
                    'line-width': 1,
                  }}
                />
              </Source>
            );
          })}
          <Source
            id="selected-polygon-highlight"
            type="geojson"
            data={renderedPolygonHighlight.collection}
          >
            <Layer
              id="selected-polygon-highlight-fill"
              type="fill"
              paint={{
                'fill-color': renderedPolygonHighlight.color,
                'fill-opacity': isPolygonHighlightVisible ? 0.36 : 0,
                'fill-opacity-transition': { duration: 260, delay: 0 },
              }}
            />
            <Layer
              id="selected-polygon-highlight-halo"
              type="line"
              layout={{
                'line-join': 'round',
                'line-cap': 'round',
              }}
              paint={{
                'line-color': '#ffffff',
                'line-opacity': isPolygonHighlightVisible ? 0.9 : 0,
                'line-width': isPolygonHighlightVisible ? 6 : 1,
                'line-opacity-transition': { duration: 260, delay: 0 },
                'line-width-transition': { duration: 260, delay: 0 },
              }}
            />
            <Layer
              id="selected-polygon-highlight-outline"
              type="line"
              layout={{
                'line-join': 'round',
                'line-cap': 'round',
              }}
              paint={{
                'line-color': renderedPolygonHighlight.color,
                'line-opacity': isPolygonHighlightVisible ? 1 : 0,
                'line-width': isPolygonHighlightVisible ? 3 : 1,
                'line-opacity-transition': { duration: 260, delay: 0 },
                'line-width-transition': { duration: 260, delay: 0 },
              }}
            />
          </Source>
          {areTracksVisible && routes.map((route, index) => {
            if (route.coordinates.length <= 1) return null;
            const routeColor = getRouteColor(route, index);
            const isSelectedRoute = route.id === activeRouteId;
            return (
              <Source key={route.id} id={`planned-route-${route.id}`} type="geojson" data={{
                type: 'Feature',
                properties: { routeId: route.id },
                geometry: {
                  type: 'LineString',
                  coordinates: route.coordinates.map(([longitude, latitude, elevation]) => (
                    elevation === undefined
                      ? [longitude, latitude]
                      : [longitude, latitude, elevation]
                  )),
                },
              }}>
                <Layer
                  id={`planned-route-casing-${route.id}`}
                  type="line"
                  paint={{
                    'line-color': '#ffffff',
                    'line-width': 9.5,
                    'line-opacity': isSelectedRoute ? 0.92 : 0,
                  }}
                  layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                />
                <Layer
                  id={`planned-route-line-${route.id}`}
                  type="line"
                  paint={{
                    'line-color': routeColor,
                    'line-width': isSelectedRoute ? 6 : 4,
                    'line-opacity': isSelectedRoute ? 1 : 0.58,
                  }}
                  layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                />
                {routeDirectionImageStyleId === currentStyleId && <Layer
                  id={`planned-route-arrows-${route.id}`}
                  type="symbol"
                  layout={{
                    'symbol-placement': 'line',
                    'symbol-spacing': 120,
                    'icon-image': ROUTE_DIRECTION_IMAGE_ID,
                    'icon-size': 0.75,
                    'icon-rotation-alignment': 'map',
                    'icon-keep-upright': false,
                    'icon-allow-overlap': true,
                    'icon-ignore-placement': true,
                  }}
                />}
              </Source>
            );
          })}
          <Source
            id="track-playback-progress-source"
            type="geojson"
            data={{ type: 'FeatureCollection', features: [] }}
          >
            <Layer
              id="track-playback-progress-casing"
              type="line"
              paint={{
                'line-color': '#ffffff',
                'line-width': 9,
                'line-opacity': 0.92,
              }}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            />
            <Layer
              id="track-playback-progress-line"
              type="line"
              paint={{
                'line-color': '#10b981',
                'line-width': 5.5,
                'line-opacity': 1,
              }}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            />
          </Source>
          {trailRecorder.points.length > 1 && (
            <Source
              id="live-trail-recording-source"
              type="geojson"
              data={{
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: trailPointsToCoordinates(trailRecorder.points),
                },
              }}
            >
              <Layer
                id="live-trail-recording-casing"
                type="line"
                paint={{
                  'line-color': '#ffffff',
                  'line-width': 9,
                  'line-opacity': 0.9,
                }}
                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              />
              <Layer
                id="live-trail-recording-line"
                type="line"
                paint={{
                  'line-color': trailRecorder.state === 'paused' ? '#f59e0b' : '#e11d48',
                  'line-width': 5,
                  'line-opacity': 0.98,
                }}
                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              />
            </Source>
          )}
          {shouldShowRouteWaypoints && (
            <Source id="route-waypoints" type="geojson" data={routeWaypointsGeoJson}>
              <Layer
                id="route-waypoints-symbol"
                type="symbol"
                layout={{
                  'icon-image': ['get', 'badgeImageId'],
                  'icon-anchor': 'center',
                  'icon-size': 1,
                  'icon-allow-overlap': allowAllWaypointsOverlap,
                  'icon-ignore-placement': allowAllWaypointsOverlap,
                  'icon-padding': 0,
                  'symbol-sort-key': ['get', 'sortKey'],
                  'symbol-placement': 'point',
                }}
              />
            </Source>
          )}
          {shouldShowRouteWaypoints && (
            <Source
              id="route-waypoints-active"
              type="geojson"
              data={{
                type: 'FeatureCollection',
                features: hoveredRouteWaypointIndex !== null
                  && routeWaypointsGeoJson.features[hoveredRouteWaypointIndex]
                  ? [routeWaypointsGeoJson.features[hoveredRouteWaypointIndex]]
                  : [],
              }}
            >
              <Layer
                id="route-waypoints-hover-symbol"
                type="symbol"
                layout={{
                  'icon-image': ['get', 'badgeImageId'],
                  'icon-anchor': 'center',
                  'icon-size': 1.24,
                  'icon-allow-overlap': true,
                  'icon-ignore-placement': true,
                  'symbol-placement': 'point',
                }}
              />
            </Source>
          )}
          {areTracksVisible && routeInsertPreview && isRouting && !isMobileViewport && (
            <Source id="route-insert-preview" type="geojson" data={{
              type: 'Feature',
              properties: { label: '+' },
              geometry: { type: 'Point', coordinates: routeInsertPreview.point },
            }}>
              <Layer id="route-insert-preview-circle" type="circle" paint={{ 'circle-radius': 9, 'circle-color': '#ffffff', 'circle-stroke-color': activeRouteColor, 'circle-stroke-width': 2, 'circle-opacity': 0.95 }} />
              <Layer id="route-insert-preview-label" type="symbol" layout={{ 'text-field': '+', 'text-size': 14, 'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'], 'text-allow-overlap': true }} paint={{ 'text-color': activeRouteColor }} />
            </Source>
          )}
          {isHillshadeEnabled && hillshadeSourceId === 'arcgisWorldHillshade' && (
            <Source
              key={hillshadeSourceMapId}
              id={hillshadeSourceMapId}
              type="raster"
              tiles={[ARCGIS_HILLSHADE_TILE_URL.replace(
                /^https:\/\//,
                `${ARCGIS_HILLSHADE_PROTOCOL}://`,
              )]}
              maxzoom={HILLSHADE_SOURCES.arcgisWorldHillshade.maxzoom}
              tileSize={256}
              attribution={HILLSHADE_SOURCES.arcgisWorldHillshade.attribution}
            >
              <Layer
                id={`terrain-hillshade-${hillshadeSourceId}`}
                type="raster"
                source={hillshadeSourceMapId}
                beforeId={hillshadeBeforeId}
                paint={{
                  'raster-opacity': ['interpolate', ['linear'], ['zoom'], 9, 1, 16, 0.4],
                }}
              />
            </Source>
          )}
          {isHillshadeEnabled && hillshadeSourceId === 'ceddLidar2020' && (
            <Source
              key={hillshadeSourceMapId}
              id={hillshadeSourceMapId}
              type="raster-dem"
              url={toPmtilesProtocolUrl(HILLSHADE_SOURCES.ceddLidar2020.pmtilesPath)}
              encoding="terrarium"
              maxzoom={HILLSHADE_SOURCES.ceddLidar2020.maxzoom}
              tileSize={HILLSHADE_SOURCES.ceddLidar2020.tileSize}
              attribution={HILLSHADE_SOURCES.ceddLidar2020.attribution}
            >
              <Layer
                id={`terrain-hillshade-${hillshadeSourceId}`}
                type="hillshade"
                source={hillshadeSourceMapId}
                beforeId={hillshadeBeforeId}
                paint={{
                  'hillshade-method': 'igor',
                  'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 8, 0.38, 15, 0.4, 17.5, 0.25],
                  'hillshade-shadow-color': '#243447',
                  'hillshade-highlight-color': 'rgba(255, 255, 255, 0.4)',
                  'hillshade-illumination-direction': 315,
                }}
              />
            </Source>
          )}
          {isHillshadeEnabled && hillshadeDemSource && hillshadeDemSourceConfig && (
            <Source
              key={hillshadeSourceMapId}
              id={hillshadeSourceMapId}
              type="raster-dem"
              tiles={[hillshadeDemSource.sharedDemProtocolUrl]}
              encoding="terrarium"
              maxzoom={hillshadeDemSourceConfig.maxzoom}
              tileSize={hillshadeDemSourceConfig.tileSize}
              attribution={hillshadeDemSourceConfig.attribution}
            >
              <Layer
                id={`terrain-hillshade-${hillshadeSourceId}`}
                type="hillshade"
                source={hillshadeSourceMapId}
                beforeId={hillshadeBeforeId}
                paint={{ 'hillshade-exaggeration': 0.25 }}
              />
            </Source>
          )}
          {areContoursEnabled && contourPmtilesSourceConfig && (
            <Source
              key={`terrain-contours-${contourDemSourceId}`}
              id={`terrain-contours-${contourDemSourceId}`}
              type="vector"
              url={toPmtilesProtocolUrl(contourPmtilesSourceConfig.pmtilesPath)}
              attribution={contourPmtilesSourceConfig.attribution}
            >
              <Layer
                id={`terrain-contour-lines-${contourDemSourceId}`}
                type="line"
                source={`terrain-contours-${contourDemSourceId}`}
                source-layer="contours"
                filter={['>', ['get', 'ele'], 0]}
                paint={{
                  'line-color': isSatelliteBasemap ? '#ffffff' : 'rgb(126, 124, 121)',
                  'line-opacity': isSatelliteBasemap ? 0.7 : 0.35,
                  'line-width': 0.6,
                }}
                layout={{
                  'line-join': 'round',
                  'line-cap': 'round',
                  visibility: 'visible',
                }}
              />
              <Layer
                id={`terrain-contour-index-lines-${contourDemSourceId}`}
                type="line"
                source={`terrain-contours-${contourDemSourceId}`}
                source-layer="contours"
                filter={['all', ['==', ['%', ['get', 'ele'], 50], 0], ['>', ['get', 'ele'], 0]]}
                paint={{
                  'line-color': isSatelliteBasemap ? '#52525b' : 'rgb(105, 103, 101)',
                  'line-opacity': isSatelliteBasemap ? 0.9 : 0.6,
                  'line-width': 0.9,
                }}
                layout={{
                  'line-join': 'round',
                  'line-cap': 'round',
                  visibility: 'visible',
                }}
              />
              <Layer
                id={`terrain-contour-labels-${contourDemSourceId}`}
                type="symbol"
                source={`terrain-contours-${contourDemSourceId}`}
                source-layer="contours"
                minzoom={11}
                filter={['all', ['==', ['%', ['get', 'ele'], 50], 0], ['>', ['get', 'ele'], 0]]}
                layout={{
                  'symbol-placement': 'line',
                  'text-anchor': 'center',
                  'text-size': ['interpolate', ['linear'], ['zoom'], 11, 6, 18, 10],
                  'text-allow-overlap': false,
                  'symbol-avoid-edges': true,
                  'text-ignore-placement': false,
                  'text-field': ['concat', ['to-string', ['get', 'ele']], 'm'],
                  'text-font': ['Noto Sans Bold'],
                  'text-padding': 0,
                  visibility: 'visible',
                }}
                paint={{
                  'text-color': isSatelliteBasemap ? '#ffffff' : '#5c5c5c',
                  'text-halo-color': isSatelliteBasemap ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.85)',
                  'text-halo-width': 1.25,
                }}
              />
            </Source>
          )}
          {contourTiles && contourDemSourceConfig && (
            <Source
              key={`terrain-contours-${contourDemSourceId}`}
              id={`terrain-contours-${contourDemSourceId}`}
              type="vector"
              tiles={[contourTiles]}
              maxzoom={16}
              attribution={contourDemSourceConfig.attribution}
            >
              <Layer
                id={`terrain-contour-lines-${contourDemSourceId}`}
                type="line"
                source={`terrain-contours-${contourDemSourceId}`}
                source-layer="contours"
                filter={['all', ['>', ['get', 'ele'], 0], ['!=', ['get', 'ele'], 10]]}
                paint={{
                  'line-color': isSatelliteBasemap ? '#ffffff' : 'rgb(126, 124, 121)',
                  'line-opacity': isSatelliteBasemap ? 0.7 : 0.3,
                  'line-width': 0.5,
                }}
                layout={{
                  'line-join': 'round',
                  'line-cap': 'round',
                  visibility: 'visible',
                }}
              />
              <Layer
                id={`terrain-contour-index-lines-${contourDemSourceId}`}
                type="line"
                source={`terrain-contours-${contourDemSourceId}`}
                source-layer="contours"
                filter={['all', ['==', ['%', ['get', 'ele'], 50], 0], ['>', ['get', 'ele'], 0], ['!=', ['get', 'ele'], 10]]}
                paint={{
                  'line-color': isSatelliteBasemap ? '#52525b' : 'rgb(105, 103, 101)',
                  'line-opacity': isSatelliteBasemap ? 0.9 : 0.55,
                  'line-width': 0.5,
                }}
                layout={{
                  'line-join': 'round',
                  'line-cap': 'round',
                  visibility: 'visible',
                }}
              />
              <Layer
                id={`terrain-contour-labels-${contourDemSourceId}`}
                type="symbol"
                source={`terrain-contours-${contourDemSourceId}`}
                source-layer="contours"
                filter={['all', ['>', ['get', 'level'], 0], ['>', ['get', 'ele'], 0], ['!=', ['get', 'ele'], 10]]}
                layout={{
                  'symbol-placement': 'line',
                  'text-anchor': 'center',
                  'text-size': ['interpolate', ['linear'], ['zoom'], 11, 6, 18, 10],
                  'text-allow-overlap': false,
                  'symbol-avoid-edges': true,
                  'text-ignore-placement': false,
                  'text-field': ['concat', ['to-string', ['get', 'ele']], 'm'],
                  'text-font': ['Noto Sans Bold'],
                  'text-padding': 0,
                  visibility: 'visible',
                }}
                paint={{
                  'text-color': isSatelliteBasemap ? '#ffffff' : '#5c5c5c',
                  'text-halo-color': isSatelliteBasemap ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.85)',
                  'text-halo-width': 1.25,
                }}
              />
            </Source>
          )}
          {habitatHover && hoveredHabitat && !isWaypointAddMode && (
            <Popup
              className="habitat-tooltip-popup"
              longitude={habitatHover.coordinates[0]}
              latitude={habitatHover.coordinates[1]}
              offset={14}
              padding={{ top: 16, right: 16, bottom: 16, left: 16 }}
              closeButton={false}
              closeOnClick={false}
            >
              <motion.div
                key={`habitat-${habitatHover.type}-${habitatHover.coordinates[0]}-${habitatHover.coordinates[1]}`}
                role="tooltip"
                initial={{ opacity: 0, scale: 0.96, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="whitespace-nowrap rounded-xl border border-slate-200/90 bg-white/95 px-3 py-2 text-sm font-semibold text-slate-800 shadow-lg shadow-slate-900/10 ring-1 ring-white/70 backdrop-blur-md"
              >
                {hoveredHabitat.name[language]}
              </motion.div>
            </Popup>
          )}
          {protectedAreaHover && !isWaypointAddMode && (
            <Popup
              className="habitat-tooltip-popup"
              longitude={protectedAreaHover.coordinates[0]}
              latitude={protectedAreaHover.coordinates[1]}
              offset={14}
              maxWidth="min(32rem, calc(100vw - 2rem))"
              padding={{ top: 16, right: 16, bottom: 16, left: 16 }}
              closeButton={false}
              closeOnClick={false}
            >
              <motion.div
                key={`protected-${protectedAreaHover.layerId}-${protectedAreaHover.name}-${protectedAreaHover.coordinates[0]}-${protectedAreaHover.coordinates[1]}`}
                role="tooltip"
                initial={{ opacity: 0, scale: 0.96, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="max-w-full whitespace-normal [overflow-wrap:anywhere] rounded-xl border border-slate-200/90 bg-white/95 px-3 py-2 text-sm font-semibold text-slate-800 shadow-lg shadow-slate-900/10 ring-1 ring-white/70 backdrop-blur-md"
              >
                {protectedAreaHover.name}
              </motion.div>
            </Popup>
          )}
          {hoveredSpeciesGrid && !selectedSpeciesGrid && (
            <Popup
              className="habitat-tooltip-popup"
              longitude={hoveredSpeciesGrid.coordinates[0]}
              latitude={hoveredSpeciesGrid.coordinates[1]}
              offset={14}
              padding={{ top: 16, right: 16, bottom: 16, left: 16 }}
              closeButton={false}
              closeOnClick={false}
            >
              <div
                role="tooltip"
                className="max-h-[min(60vh,24rem)] min-w-[180px] max-w-[min(18rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white/95 px-3.5 py-2.5 text-slate-800 shadow-lg shadow-slate-900/10 backdrop-blur-md"
              >
                <div className="space-y-2">
                  {hoveredSpeciesGrid.species.map((species) => (
                    <section key={species.speciesKey} className="border-t border-slate-200 pt-2 first:border-0 first:pt-0">
                      <p className="mb-1 flex min-w-0 items-center gap-1.5 truncate text-[10px] font-medium italic text-slate-700">
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-sm"
                          style={{ backgroundColor: species.color }}
                        />
                        <span className="truncate">{species.scientificName}</span>
                      </p>
                      <div className="space-y-1 text-xs font-semibold">
                        {species.inatCount > 0 && (
                          <p className="flex items-center justify-between gap-4 text-emerald-700">
                            <span>iNat</span>
                            <span>{species.inatCount.toLocaleString()} {language === 'zh' ? '筆' : 'records'}</span>
                          </p>
                        )}
                        {species.bgisCount > 0 && (
                          <p className="flex items-center justify-between gap-4 text-teal-700">
                            <span>BGIS</span>
                            <span>{species.bgisCount.toLocaleString()} {language === 'zh' ? '筆' : 'records'}</span>
                          </p>
                        )}
                        {species.ebirdCount > 0 && (
                          <p className="flex items-center justify-between gap-4 text-sky-700">
                            <span>eBird</span>
                            <span>{species.ebirdCount.toLocaleString()} {language === 'zh' ? '個觀測點' : 'locations'}</span>
                          </p>
                        )}
                      </div>
                    </section>
                  ))}
                </div>
              </div>
            </Popup>
          )}
          {areWaypointsVisible && customWaypoints.map((waypoint, index) => (
            <CustomWaypointMarker
              key={waypoint.id}
              waypoint={waypoint}
              index={index}
              isSelected={activeWaypointMenu?.waypointId === waypoint.id}
              draggable={isWaypointAddMode}
              language={language}
              onSelect={(selectedWaypoint, anchorRect) => {
                closeMapPanels();
                setWaypointMenu(null);
                setActiveWaypointMenu((current) => (
                  current?.waypointId === selectedWaypoint.id
                    ? null
                    : { waypointId: selectedWaypoint.id, anchorRect }
                ));
              }}
              onDragEnd={moveCustomWaypoint}
            />
          ))}
          <NavigationControl position="bottom-right" showCompass showZoom={false} visualizePitch />
          <LiveLocationControl
            language={language}
            isMobileViewport={isMobileViewport}
            onSearchActionReady={registerStopFollowingLiveLocation}
            onStopTrackingReady={registerStopLiveLocationTracking}
            onRequestStopTracking={() => {
              if (trailRecorder.state === 'idle') return false;
              setStopLocationTrackingConfirmOpen(true);
              return true;
            }}
            onTrackingChange={(isTracking) => {
              setIsLocationTracking(isTracking);
              setLiveLocationCoordinates(null);
              setDeviceHeading(null);
              if (isTracking) {
                clearPlaybackOverlay();
                setPlaybackState(null);
              }
            }}
            onError={(code) => {
              setLocationError(
                code === 1
                  ? (language === 'zh'
                    ? '定位權限被拒絕，請在瀏覽器設定中允許此網站使用位置。'
                    : 'Location access was denied. Allow location access in your browser settings.')
                  : code === 2
                    ? (language === 'zh'
                      ? '目前無法取得位置，請確認裝置的定位服務已開啟。'
                      : 'Your location is unavailable. Check that location services are enabled.')
                    : (language === 'zh'
                      ? '定位逾時，正在繼續嘗試取得高精度位置。'
                      : 'Location timed out. Continuing to look for a high-accuracy fix.'),
              );
            }}
            onLocationUpdate={(longitude, latitude, accuracy) => {
              setLiveLocationCoordinates({ longitude, latitude, accuracy });
              setLocationError(null);
            }}
            onHeadingUpdate={setDeviceHeading}
          />
          <ThreeDModeControl
            language={language}
            isEnabled={is3DModeEnabled}
            onToggle={() => {
              if (is3DModeEnabled) {
                const previousHillshadeEnabled = hillshadeBefore3DRef.current;
                if (previousHillshadeEnabled !== null) {
                  setIsHillshadeEnabled(previousHillshadeEnabled);
                }
                hillshadeBefore3DRef.current = null;
                setIs3DModeEnabled(false);
              } else {
                hillshadeBefore3DRef.current = isHillshadeEnabled;
                setIsHillshadeEnabled(true);
                setIs3DModeEnabled(true);
              }
              setIsTerrainPickerOpen(false);
              setIsHabitatPickerOpen(false);
            }}
          />
          {!isMobileViewport && (
            <CursorCoordinatesControl
              language={language}
              coordinateSystem={coordinateSystem}
              onCoordinateSystemChange={setCoordinateSystem}
              mapRef={mapRef}
              mapReady={mapReady}
            />
          )}
          <WeatherMapLayers
            language={language}
            isMobileViewport={isMobileViewport}
            overview={weather.overview}
            nowcast={weather.nowcast}
            nowcastStepIndex={weather.nowcastStepIndex}
            radarData={weather.radarData}
            radarFrameIndex={weather.radarFrameIndex}
            radarOpacity={weather.radarOpacity}
            thunderstormData={weather.thunderstormData}
            showLightning={weather.showLightning}
            showThunderstormWarningArea={weather.showThunderstormWarningArea}
            rainfallMap={weather.rainfallMap}
            tideData={weather.tideData}
            isTideLoading={weather.isTideLoading}
            tempHistory={weather.tempHistory}
            isTempHistoryLoading={weather.isTempHistoryLoading}
            windHistory={weather.windHistory}
            isWindHistoryLoading={weather.isWindHistoryLoading}
            layers={weather.layers}
            selectedFeature={weather.selectedFeature}
            onSelectFeature={weather.setSelectedFeature}
            onClosePopup={() => weather.setSelectedFeature(null)}
            onSelectTideStationFromMap={(stationCode) => {
              weather.setSelectedTideStation(stationCode);
              setWeatherPanelTab('tides');
              setActiveSidebarPanel('weather');
            }}
          />
          <ScaleControl position="bottom-left" />
        </Map>
        <AnimatePresence>
          {selectedSpeciesGridFeature && activeGridSelection && (
            <motion.aside
              aria-label={language === 'zh' ? '網格觀測紀錄' : 'Grid observation details'}
              initial={isMobileViewport ? { y: '100%' } : false}
              animate={isMobileViewport ? { y: 0 } : { opacity: 1, x: 0, scale: 1 }}
              exit={isMobileViewport ? { y: '100%' } : { opacity: 0, x: 20, scale: 0.95 }}
              transition={{ type: 'spring', damping: 25, stiffness: 220 }}
              drag={isMobileViewport ? 'y' : true}
              dragControls={speciesGridPanelDragControls}
              dragListener={false}
              dragConstraints={isMobileViewport ? { top: 0, bottom: 0 } : speciesGridPanelBoundsRef}
              dragMomentum={false}
              dragElastic={isMobileViewport ? { top: 0.05, bottom: 0.8 } : 0.04}
              onDragEnd={(_, info) => {
                if (isMobileViewport && (info.offset.y > 80 || info.velocity.y > 250)) {
                  setSelectedSpeciesGrid(null);
                }
              }}
              onWheel={(event) => event.stopPropagation()}
              className={isMobileViewport
                ? 'pointer-events-auto fixed inset-x-0 bottom-0 z-50 flex max-h-[min(calc(78dvh_+_3rem),calc(100dvh_-_1.5rem))] flex-col rounded-t-[2.5rem] border-t border-slate-200/80 bg-white pb-12 shadow-2xl shadow-slate-950/25'
                : 'pointer-events-auto absolute left-auto right-3 top-4 z-40 flex max-h-[min(80vh,calc(100%_-_32px))] w-[calc(100%_-_24px)] max-w-[28.125rem] flex-col overflow-hidden rounded-3xl border border-white/80 bg-white shadow-2xl shadow-slate-950/25 sm:right-4 min-[1101px]:max-w-[21.875rem]'}
            >
              <header
                onPointerDown={(event) => {
                  if (event.target instanceof Element && event.target.closest('button, a')) return;
                  event.stopPropagation();
                  speciesGridPanelDragControls.start(event);
                }}
                className={`flex shrink-0 touch-none cursor-grab select-none bg-emerald-800 px-4 text-white active:cursor-grabbing ${isMobileViewport
                  ? 'flex-col rounded-t-[2.5rem] pb-4 pt-2'
                  : 'items-center justify-between gap-3 rounded-t-3xl py-4 sm:px-5'
                  }`}
              >
                {isMobileViewport && (
                  <div
                    aria-hidden="true"
                    className="mx-auto mb-2 h-1.5 w-12 shrink-0 rounded-full bg-white/40"
                  />
                )}
                <div className="flex w-full items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-base font-extrabold tracking-tight sm:text-lg">
                      <MapPin className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
                      <span className="min-w-0 truncate">
                        {language === 'zh' ? '網格觀測紀錄' : 'Grid Observations'}
                      </span>
                    </h2>
                    <p className="mt-0.5 truncate text-[11px] italic font-medium text-emerald-200">
                      {activeGridSelection.species.scientific_name}
                    </p>
                    <p className="mt-1 text-[11px] font-medium text-emerald-100 sm:text-xs">
                      {[
                        selectedSpeciesGridFeature.properties.inatCount > 0
                          ? `iNat: ${selectedSpeciesGridFeature.properties.inatCount.toLocaleString()} ${language === 'zh' ? '筆' : 'records'}`
                          : null,
                        selectedSpeciesGridFeature.properties.bgisCount > 0
                          ? `BGIS: ${selectedSpeciesGridFeature.properties.bgisCount.toLocaleString()} ${language === 'zh' ? '筆' : 'records'}`
                          : null,
                        selectedSpeciesGridFeature.properties.ebirdCount > 0
                          ? `eBird: ${selectedSpeciesGridFeature.properties.ebirdCount.toLocaleString()} ${language === 'zh' ? '個觀測點' : 'locations'}`
                          : null,
                      ].filter(Boolean).join(' | ') || (language === 'zh' ? '沒有觀測記錄' : 'No records')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedSpeciesGrid(null)}
                    aria-label={language === 'zh' ? '關閉網格資料' : 'Close grid details'}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </header>

              {hasMultipleSpeciesInSelectedGrid && (
                <div
                  role="tablist"
                  aria-label={language === 'zh' ? '網格內的物種' : 'Species in this grid'}
                  className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/90 px-2 py-2"
                >
                  {selectedSpeciesGridTabs.map(({ layer }, index) => {
                    const isActive = layer.speciesKey === activeGridSelection.speciesKey;
                    const tabId = `species-grid-detail-tab-${layer.colorIndex}`;
                    const commonName = (
                      language === 'zh'
                        ? layer.species.common_name_chi
                        : layer.species.common_name_eng
                    ) || '—';
                    return (
                      <button
                        key={layer.speciesKey}
                        id={tabId}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-controls="species-grid-detail-panel"
                        tabIndex={isActive ? 0 : -1}
                        title={`${layer.species.scientific_name} (${commonName})`}
                        onClick={() => {
                          setSelectedSpeciesGrid((current) => current
                            ? { ...current, activeSpeciesKey: layer.speciesKey }
                            : current);
                        }}
                        onKeyDown={(event) => {
                          const nextOffset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                          if (nextOffset === 0) return;
                          event.preventDefault();
                          const nextIndex = (index + nextOffset + selectedSpeciesGridTabs.length)
                            % selectedSpeciesGridTabs.length;
                          const nextLayer = selectedSpeciesGridTabs[nextIndex]?.layer;
                          if (!nextLayer) return;
                          setSelectedSpeciesGrid((current) => current
                            ? { ...current, activeSpeciesKey: nextLayer.speciesKey }
                            : current);
                          event.currentTarget.parentElement
                            ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]
                            ?.focus();
                        }}
                        className={`flex min-w-0 max-w-[75%] shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 motion-reduce:transition-none ${isActive
                          ? 'bg-white text-emerald-900 shadow-sm ring-1 ring-slate-200'
                          : 'text-slate-500 hover:bg-white/70 hover:text-slate-800'
                          }`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: layer.color }}
                        />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-[11px] font-semibold italic">
                            {layer.species.scientific_name}
                          </span>
                          <span className="truncate text-[10px] font-medium opacity-70">
                            {commonName}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div
                role={hasMultipleSpeciesInSelectedGrid ? 'tabpanel' : undefined}
                id={hasMultipleSpeciesInSelectedGrid ? 'species-grid-detail-panel' : undefined}
                aria-labelledby={hasMultipleSpeciesInSelectedGrid
                  ? `species-grid-detail-tab-${activeGridSelection.colorIndex}`
                  : undefined}
                className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4"
              >
                {selectedSpeciesGridFeature.properties.bgisCount > 0 && (
                  <section className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 shadow-sm">
                    <h3 className="flex items-center gap-2 border-b border-slate-200/80 pb-2 text-xs font-bold text-slate-800">
                      <Building2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      BGIS / HKBIH
                    </h3>
                    <div className="mt-2 space-y-2">
                      {(selectedSpeciesGridDetails?.bgisDataset ?? []).filter(({ count }) => count > 0).length > 0
                        ? (selectedSpeciesGridDetails?.bgisDataset ?? [])
                          .filter(({ count }) => count > 0)
                          .map((dataset) => (
                            <div
                              key={dataset.datasetID}
                              className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-white px-3 py-2.5 text-[11px] text-slate-700 shadow-sm"
                            >
                              <span className="min-w-0 font-semibold text-slate-800">
                                {BGIS_DATASETS[dataset.datasetID]?.[language === 'zh' ? 'zh' : 'en']
                                  ?? `Dataset ${dataset.datasetID}`}
                              </span>
                              <span className="shrink-0 rounded-lg bg-emerald-50 px-2 py-1 font-bold text-emerald-800">
                                {dataset.count.toLocaleString()} {language === 'zh' ? '筆' : 'records'}
                              </span>
                            </div>
                          ))
                        : (
                          <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-white px-3 py-2.5 text-[11px]">
                            <span className="font-semibold text-slate-800">
                              {language === 'zh' ? '香港生物數據庫' : 'Hong Kong Biodiversity Database'}
                            </span>
                            <span className="rounded-lg bg-emerald-50 px-2 py-1 font-bold text-emerald-800">
                              {selectedSpeciesGridFeature.properties.bgisCount.toLocaleString()} {language === 'zh' ? '筆' : 'records'}
                            </span>
                          </div>
                        )}
                    </div>
                  </section>
                )}

                {selectedSpeciesGridFeature.properties.inatCount > 0 && (
                  <section>
                    <h3 className="mb-2 flex items-center gap-2 px-1 text-xs font-bold text-slate-800">
                      <Camera className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      {language === 'zh' ? 'iNaturalist 研究級數據' : 'iNaturalist Research Grade'}
                    </h3>
                    <div className="space-y-2.5">
                      {(selectedSpeciesGridDetails?.observations ?? []).slice(0, 20).map((observation) => {
                        const photoUrl = observation.photos[0]?.url;
                        const observerName = observation.user.name || observation.user.login;
                        return (
                          <article
                            key={observation.id}
                            className="flex gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm"
                          >
                            {photoUrl ? (
                              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200/60 bg-slate-100">
                                <Image
                                  src={getInatPhotoUrl(photoUrl)}
                                  alt={language === 'zh' ? '觀察紀錄照片' : 'Observation photo'}
                                  fill
                                  sizes="64px"
                                  unoptimized
                                  className="object-cover"
                                />
                              </div>
                            ) : (
                              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                                <Camera className="h-5 w-5" aria-hidden="true" />
                              </div>
                            )}
                            <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
                              <p className="truncate text-xs font-bold text-slate-800">
                                {language === 'zh' ? '觀察者' : 'Observer'}: {observerName}
                              </p>
                              <p className="flex items-center gap-1 text-[10px] font-medium text-slate-500">
                                <Calendar className="h-3 w-3" aria-hidden="true" />
                                {observation.observed_on_details.date || (language === 'zh' ? '日期不詳' : 'Date unknown')}
                              </p>
                              <a
                                href={observation.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 hover:text-emerald-900 hover:underline"
                              >
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                {language === 'zh' ? '查看詳情' : 'View details'}
                              </a>
                            </div>
                          </article>
                        );
                      })}
                      {(selectedSpeciesGridDetails?.observations.length ?? 0) > 20 && (
                        <p className="px-1 text-[11px] text-slate-500">
                          {language === 'zh'
                            ? `顯示 20 筆，共 ${selectedSpeciesGridDetails?.observations.length.toLocaleString()} 筆`
                            : `Showing 20 of ${selectedSpeciesGridDetails?.observations.length.toLocaleString()} records`}
                        </p>
                      )}
                    </div>
                  </section>
                )}

                {selectedSpeciesGridFeature.properties.ebirdCount > 0 && (
                  <section className="rounded-2xl border border-sky-100 bg-sky-50/70 p-3.5">
                    <h3 className="text-xs font-bold text-sky-950">
                      eBird {language === 'zh' ? '觀測點' : 'locations'}
                    </h3>
                    <p className="mt-1 text-sm font-bold text-sky-800">
                      {selectedSpeciesGridFeature.properties.ebirdCount.toLocaleString()} {language === 'zh' ? '個觀測點' : 'locations'}
                    </p>
                    {activeGridSelection.species.ebird_species_code && (
                      <a
                        href={`https://ebird.org/species/${activeGridSelection.species.ebird_species_code}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-sky-800 hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        {language === 'zh' ? '查看 eBird 物種頁面' : 'View species on eBird'}
                      </a>
                    )}
                  </section>
                )}
              </div>
              {isMobileViewport && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-full -mt-px h-32 bg-white"
                />
              )}
            </motion.aside>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {selectedSpeciesGrids.length > 0 && (
            <motion.section
              key="species-grid-legend-panel"
              aria-label={language === 'zh' ? '物種分布圖例' : 'Species distribution legend'}
              initial={false}
              animate={{ opacity: 1 }}
              exit={{ width: 0, height: 0, opacity: 0, borderWidth: 0 }}
              transition={{
                width: { duration: prefersReducedMotion ? 0.2 : 0.3, ease: [0.22, 1, 0.36, 1] },
                height: { duration: prefersReducedMotion ? 0.2 : 0.3, ease: [0.22, 1, 0.36, 1] },
                opacity: { duration: prefersReducedMotion ? 0.2 : 0.3 },
                borderWidth: { duration: prefersReducedMotion ? 0.2 : 0.3 },
              }}
              className="pointer-events-auto absolute bottom-12 left-3 z-30 w-fit max-w-[min(23.5rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-lg shadow-slate-900/10 backdrop-blur-md"
            >
              <div className="flex min-h-10 items-center gap-1 px-2">
                <button
                  type="button"
                  aria-expanded={isSpeciesGridLegendOpen}
                  aria-controls="map-species-grid-legend"
                  onClick={() => {
                    setIsSpeciesGridLegendOpen((open) => {
                      if (open) {
                        setSpeciesColorPicker(null);
                        setSpeciesSourceFilter(null);
                      }
                      return !open;
                    });
                  }}
                  className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 px-1 text-xs font-bold text-slate-800 transition-colors hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 motion-reduce:transition-none"
                >
                  <span className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    {language === 'zh' ? '物種網格分布' : 'Species grid'}
                  </span>
                  {isSpeciesGridLegendOpen
                    ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    : <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />}
                </button>
              </div>
              <div
                id="map-species-grid-legend"
                aria-hidden={!isSpeciesGridLegendOpen}
                inert={!isSpeciesGridLegendOpen}
                className="grid min-w-0 overflow-hidden"
                style={{
                  gridTemplateColumns: isSpeciesGridLegendOpen ? 'minmax(0, 1fr)' : 'minmax(0, 0fr)',
                  gridTemplateRows: isSpeciesGridLegendOpen ? 'minmax(0, 1fr)' : 'minmax(0, 0fr)',
                  opacity: isSpeciesGridLegendOpen ? 1 : 0,
                  transitionProperty: 'grid-template-columns, grid-template-rows, opacity',
                  transitionDuration: prefersReducedMotion ? '200ms' : '300ms',
                  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <div className="min-h-0 min-w-0 overflow-hidden">
                  <ul className="max-h-64 min-w-0 space-y-1 overflow-x-hidden overflow-y-auto border-t border-slate-100 px-2 no-scrollbar">
                    <AnimatePresence initial={false}>
                      {speciesGridLayers.map((layer) => {
                        const gridCount = layer.data
                          ? layer.data.features.length
                          : null;
                        const gridCountLabel = gridCount !== null
                          ? gridCount.toLocaleString()
                          : layer.gridState.status === 'loading'
                            ? (language === 'zh' ? '載入中…' : 'Loading…')
                            : layer.gridState.status === 'sensitive'
                              ? (language === 'zh' ? '位置已隱藏' : 'Locations hidden')
                              : layer.gridState.status === 'error'
                                ? (language === 'zh' ? '載入失敗' : 'Load failed')
                                : (language === 'zh' ? '尚無資料' : 'No data');
                        return (
                          <motion.li
                            key={layer.speciesKey}
                            initial={false}
                            exit={{ height: 0, opacity: 0, marginTop: 0, paddingTop: 0, paddingBottom: 0 }}
                            transition={{
                              height: { duration: prefersReducedMotion ? 0.2 : 0.28, ease: [0.22, 1, 0.36, 1] },
                              opacity: { duration: prefersReducedMotion ? 0.16 : 0.2 },
                              marginTop: { duration: prefersReducedMotion ? 0.2 : 0.28 },
                              paddingTop: { duration: prefersReducedMotion ? 0.2 : 0.28 },
                              paddingBottom: { duration: prefersReducedMotion ? 0.2 : 0.28 },
                            }}
                            className="flex items-center gap-2 overflow-hidden rounded-xl px-1.5 py-1 transition-colors hover:bg-slate-50"
                          >
                            <SpeciesLegendPhoto species={layer.species} language={language} />
                            <div className="min-w-0 flex-auto">
                              <p className="truncate text-[11px] font-semibold italic text-slate-800">
                                {layer.species.scientific_name}
                              </p>
                              <p className="truncate text-[10px] font-medium text-slate-500">
                                {(language === 'zh'
                                  ? layer.species.common_name_chi
                                  : layer.species.common_name_eng) || '—'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={(event) => {
                                setSpeciesSourceFilter(null);
                                if (speciesColorPicker?.speciesKey === layer.speciesKey) {
                                  setSpeciesColorPicker(null);
                                  return;
                                }
                                const bounds = event.currentTarget.getBoundingClientRect();
                                const pickerWidth = Math.min(272, window.innerWidth - 24);
                                const pickerHeight = 340;
                                const topBelow = bounds.bottom + 8;
                                setSpeciesColorPicker({
                                  speciesKey: layer.speciesKey,
                                  anchor: event.currentTarget,
                                  left: Math.max(12, Math.min(bounds.left, window.innerWidth - pickerWidth - 12)),
                                  top: topBelow + pickerHeight <= window.innerHeight - 12
                                    ? topBelow
                                    : Math.max(12, bounds.top - pickerHeight - 8),
                                });
                              }}
                              aria-label={language === 'zh'
                                ? `選擇 ${layer.species.scientific_name} 的網格顏色`
                                : `Choose grid color for ${layer.species.scientific_name}`}
                              aria-haspopup="dialog"
                              aria-expanded={speciesColorPicker?.speciesKey === layer.speciesKey}
                              aria-controls={speciesColorPicker?.speciesKey === layer.speciesKey
                                ? `species-grid-color-picker-${layer.colorIndex}`
                                : undefined}
                              title={language === 'zh'
                                ? '點擊以自訂此物種的網格顏色'
                                : 'Click to customize this species’ grid color'}
                              className="ml-[5px] flex h-8 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 motion-reduce:transform-none"
                            >
                              <span
                                aria-hidden="true"
                                className="h-3.5 w-3.5 rounded-sm border border-slate-900/15 shadow-sm"
                                style={{ backgroundColor: layer.color }}
                              />
                            </button>
                            {layer.gridState.status === 'error'
                              ? (
                                <button
                                  type="button"
                                  onClick={() => retrySpeciesGrid(layer.species)}
                                  aria-label={language === 'zh'
                                    ? `重試載入 ${layer.species.scientific_name} 分布資料`
                                    : `Retry loading ${layer.species.scientific_name} distribution`}
                                  title={`${gridCountLabel}: ${layer.gridState.message}`}
                                  className="flex h-8 w-7 shrink-0 items-center justify-center rounded-md text-rose-600 transition-colors hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 motion-reduce:transition-none"
                                >
                                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              )
                              : (
                                <span className="min-w-5 shrink-0 whitespace-nowrap text-right text-[10px] font-medium text-slate-500">
                                  {gridCountLabel}
                                </span>
                              )}
                            <div className="ml-[5px] flex shrink-0 items-center gap-0">
                              <button
                                type="button"
                                disabled={layer.gridState.status !== 'ready'}
                                onClick={(event) => {
                                  setSpeciesColorPicker(null);
                                  if (speciesSourceFilter?.speciesKey === layer.speciesKey) {
                                    setSpeciesSourceFilter(null);
                                    return;
                                  }
                                  const bounds = event.currentTarget.getBoundingClientRect();
                                  const popoverWidth = Math.min(272, window.innerWidth - 24);
                                  const popoverHeight = 250;
                                  const topBelow = bounds.bottom + 8;
                                  setSpeciesSourceFilter({
                                    speciesKey: layer.speciesKey,
                                    anchor: event.currentTarget,
                                    left: Math.max(12, Math.min(bounds.left, window.innerWidth - popoverWidth - 12)),
                                    top: topBelow + popoverHeight <= window.innerHeight - 12
                                      ? topBelow
                                      : Math.max(12, bounds.top - popoverHeight - 8),
                                  });
                                }}
                                aria-label={language === 'zh'
                                  ? `篩選 ${layer.species.scientific_name} 的資料來源`
                                  : `Filter data sources for ${layer.species.scientific_name}`}
                                aria-haspopup="dialog"
                                aria-expanded={speciesSourceFilter?.speciesKey === layer.speciesKey}
                                aria-controls={speciesSourceFilter?.speciesKey === layer.speciesKey
                                  ? `species-grid-source-filter-${layer.colorIndex}`
                                  : undefined}
                                title={language === 'zh'
                                  ? '篩選 iNaturalist、BGIS、eBird 網格'
                                  : 'Filter iNaturalist, BGIS, and eBird grids'}
                                className={`relative flex h-8 w-6 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${layer.gridState.status !== 'ready'
                                  ? 'cursor-not-allowed text-slate-300'
                                  : speciesSourceFilter?.speciesKey === layer.speciesKey
                                    ? 'cursor-pointer bg-emerald-50 text-emerald-700'
                                    : layer.hasActiveSourceFilter
                                      ? 'cursor-pointer text-emerald-700 hover:bg-emerald-50/70'
                                      : 'cursor-pointer text-slate-500 hover:text-emerald-700'
                                  }`}
                              >
                                <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                                {layer.hasActiveSourceFilter && (
                                  <span
                                    aria-hidden="true"
                                    className="absolute right-0.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-600"
                                  />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleSpeciesGridVisibility(layer.speciesKey)}
                                aria-label={layer.visible
                                  ? (language === 'zh'
                                    ? `隱藏 ${layer.species.scientific_name} 網格`
                                    : `Hide ${layer.species.scientific_name} grid`)
                                  : (language === 'zh'
                                    ? `顯示 ${layer.species.scientific_name} 網格`
                                    : `Show ${layer.species.scientific_name} grid`)}
                                aria-pressed={layer.visible}
                                className="flex h-8 w-6 shrink-0 cursor-pointer items-center justify-center text-slate-500 transition-colors hover:text-emerald-700 focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                              >
                                {layer.visible
                                  ? <Eye className="h-4 w-4" aria-hidden="true" />
                                  : <EyeOff className="h-4 w-4" aria-hidden="true" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => removeSelectedSpecies(layer.speciesKey)}
                                aria-label={language === 'zh'
                                  ? `移除 ${layer.species.scientific_name}`
                                  : `Remove ${layer.species.scientific_name}`}
                                className="flex h-8 w-6 shrink-0 cursor-pointer items-center justify-center text-slate-500 transition-colors hover:text-rose-600 focus-visible:rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </motion.li>
                        );
                      })}
                    </AnimatePresence>
                  </ul>
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
        {speciesColorPicker && activeSpeciesColorPickerLayer && typeof document !== 'undefined' && createPortal(
          <div
            ref={speciesColorPickerRef}
            id={`species-grid-color-picker-${activeSpeciesColorPickerLayer.colorIndex}`}
            role="dialog"
            aria-labelledby={`species-grid-color-picker-title-${activeSpeciesColorPickerLayer.colorIndex}`}
            className="fixed z-[1200] max-h-[calc(100dvh-24px)] w-[min(17rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl shadow-slate-900/20"
            style={{ left: speciesColorPicker.left, top: speciesColorPicker.top }}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  {language === 'zh' ? '圖層顏色' : 'Layer color'}
                </p>
                <p
                  id={`species-grid-color-picker-title-${activeSpeciesColorPickerLayer.colorIndex}`}
                  className="truncate text-sm font-semibold italic text-slate-800"
                >
                  {activeSpeciesColorPickerLayer.species.scientific_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  speciesColorPicker.anchor.focus();
                  setSpeciesColorPicker(null);
                }}
                aria-label={language === 'zh' ? '關閉顏色選擇器' : 'Close color picker'}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mb-3 rounded-xl border border-slate-100 bg-slate-50 p-2.5 [&_.react-colorful]:h-36 [&_.react-colorful]:w-full [&_.react-colorful__alpha]:hidden">
              <HexColorPicker
                color={activeSpeciesColorPickerLayer.color}
                onChange={(color) => updateSpeciesGridColor(activeSpeciesColorPickerLayer.speciesKey, color)}
              />
            </div>
            <div className="mb-4 flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 shadow-inner"
                style={{ backgroundColor: activeSpeciesColorPickerLayer.color }}
              />
              <HexColorInput
                color={activeSpeciesColorPickerLayer.color}
                onChange={(color) => updateSpeciesGridColor(activeSpeciesColorPickerLayer.speciesKey, color)}
                prefixed
                aria-label={language === 'zh' ? '十六進制顏色值' : 'Hex color value'}
                className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs font-medium uppercase text-slate-700 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-400">
                {language === 'zh' ? '預設顏色' : 'Presets'}
              </p>
              <div className="grid grid-cols-6 gap-2">
                {SPECIES_GRID_COLOR_PRESETS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => updateSpeciesGridColor(activeSpeciesColorPickerLayer.speciesKey, color)}
                    aria-label={`${language === 'zh' ? '選擇顏色' : 'Select color'} ${color}`}
                    aria-pressed={activeSpeciesColorPickerLayer.color.toLowerCase() === color.toLowerCase()}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200/80 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 motion-reduce:transform-none"
                  >
                    <span
                      aria-hidden="true"
                      className="h-5 w-5 rounded-md"
                      style={{ backgroundColor: color }}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
        {typeof document !== 'undefined' && createPortal(
          <AnimatePresence>
            {speciesSourceFilter && activeSpeciesSourceFilterLayer && activeSpeciesSourceFilterLayer.sourceGridCounts && (
              <motion.div
                key={activeSpeciesSourceFilterLayer.speciesKey}
                ref={speciesSourceFilterRef}
                id={`species-grid-source-filter-${activeSpeciesSourceFilterLayer.colorIndex}`}
                role="dialog"
                aria-labelledby={`species-grid-source-filter-title-${activeSpeciesSourceFilterLayer.colorIndex}`}
                initial={{ opacity: 0, scale: 0.95, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 6 }}
                transition={{
                  duration: prefersReducedMotion ? 0.12 : 0.18,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="fixed z-[1200] max-h-[calc(100dvh-24px)] w-[min(17.5rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl shadow-slate-900/20"
                style={{ left: speciesSourceFilter.left, top: speciesSourceFilter.top }}
              >
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                      {language === 'zh' ? '資料來源篩選' : 'Source filter'}
                    </p>
                    <p
                      id={`species-grid-source-filter-title-${activeSpeciesSourceFilterLayer.colorIndex}`}
                      className="truncate text-sm font-semibold italic text-slate-800"
                    >
                      {activeSpeciesSourceFilterLayer.species.scientific_name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      speciesSourceFilter.anchor.focus();
                      setSpeciesSourceFilter(null);
                    }}
                    aria-label={language === 'zh' ? '關閉資料來源篩選' : 'Close source filter'}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="space-y-1.5">
                  {([
                    {
                      key: 'inat' as const,
                      label: 'iNaturalist',
                      dotClass: 'bg-emerald-600',
                      count: activeSpeciesSourceFilterLayer.sourceGridCounts.inat,
                    },
                    {
                      key: 'bgis' as const,
                      label: 'BGIS',
                      dotClass: 'bg-teal-600',
                      count: activeSpeciesSourceFilterLayer.sourceGridCounts.bgis,
                    },
                    {
                      key: 'ebird' as const,
                      label: 'eBird',
                      dotClass: 'bg-sky-600',
                      count: activeSpeciesSourceFilterLayer.sourceGridCounts.ebird,
                    },
                  ]).map((source) => {
                    const isChecked = activeSpeciesSourceFilterLayer.sources[source.key];
                    return (
                      <button
                        key={source.key}
                        type="button"
                        role="checkbox"
                        aria-checked={isChecked}
                        onClick={() => toggleSpeciesGridSource(activeSpeciesSourceFilterLayer.speciesKey, source.key)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${isChecked
                          ? 'border-slate-200 bg-slate-50/80 text-slate-800 hover:bg-slate-100/80'
                          : 'border-slate-100 bg-white text-slate-400 hover:bg-slate-50'
                          }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${isChecked
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-300 bg-white text-transparent'
                              }`}
                          >
                            <Check className="h-3 w-3" strokeWidth={3} />
                          </span>
                          <span
                            aria-hidden="true"
                            className={`h-2 w-2 shrink-0 rounded-full ${source.dotClass} ${isChecked ? 'opacity-100' : 'opacity-35'}`}
                          />
                          <span className="truncate text-xs font-semibold">
                            {source.label}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 text-[11px] font-semibold tabular-nums ${source.count === 0
                            ? 'text-slate-400'
                            : isChecked
                              ? 'text-slate-600'
                              : 'text-slate-400'
                            }`}
                        >
                          {source.count.toLocaleString()} {language === 'zh' ? '網格' : source.count === 1 ? 'grid' : 'grids'}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px]">
                  <span className="font-medium text-slate-500 tabular-nums">
                    {language === 'zh'
                      ? `顯示 ${activeSpeciesSourceFilterLayer.data?.features.length.toLocaleString() ?? 0} / ${activeSpeciesSourceFilterLayer.rawData?.features.length.toLocaleString() ?? 0} 網格`
                      : `Showing ${activeSpeciesSourceFilterLayer.data?.features.length.toLocaleString() ?? 0} / ${activeSpeciesSourceFilterLayer.rawData?.features.length.toLocaleString() ?? 0} grids`}
                  </span>
                  {activeSpeciesSourceFilterLayer.hasActiveSourceFilter && (
                    <button
                      type="button"
                      onClick={() => resetSpeciesGridSources(activeSpeciesSourceFilterLayer.speciesKey)}
                      className="cursor-pointer font-semibold text-emerald-700 transition-colors hover:text-emerald-900 hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                    >
                      {language === 'zh' ? '全部顯示' : 'Show all'}
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
        <MapPageSidebar
          selectedSpecies={selectedSpeciesGrids.map(({ species }) => species)}
          isPanelOpen={activeSidebarPanel === 'species'}
          onSpeciesSelect={handleSpeciesSelect}
          onPanelOpenChange={(open) => setActiveSidebarPanel(open ? 'species' : null)}
        />
        <WaypointsSidebarPanel
          isOpen={activeSidebarPanel === 'waypoints'}
          waypoints={customWaypoints}
          language={language}
          syncStatus={waypointSyncStatus}
          syncError={waypointSyncError}
          onSyncNow={syncWaypointsNow}
          formatCoordinates={(longitude, latitude) => formatMapCoordinates(longitude, latitude, coordinateSystem)}
          onClose={() => setActiveSidebarPanel(null)}
          onZoomTo={(coordinates) => {
            zoomToWaypoint(coordinates);
            if (window.innerWidth <= 1100) setActiveSidebarPanel(null);
          }}
          onUpdate={updateCustomWaypoint}
          onAddToRoute={(coordinates) => {
            addWaypointToRoute(coordinates);
            if (window.innerWidth <= 1100) setActiveSidebarPanel(null);
          }}
          onDelete={deleteCustomWaypoint}
          onClearAll={clearAllCustomWaypoints}
        />
        <TracksSidebarPanel
          isOpen={activeSidebarPanel === 'tracks'}
          tracks={routes
            .map((route, index) => ({ route, index }))
            .filter(({ route }) => route.enabled || route.coordinates.length > 1 || route.anchors.length > 0)
            .map(({ route, index }) => ({
              id: route.id,
              name: language === 'zh'
                ? route.name.replace(/^Route/, '路線')
                : route.name.replace(/^路線/, 'Route'),
              color: getRouteColor(route, index),
              enabled: route.enabled,
              profile: route.profile,
              anchorCount: route.anchors.length,
              coordinates: route.coordinates,
              createdAt: route.createdAt,
              syncState: trackSyncStates[route.id],
            }))}
          activeTrackId={activeRouteId}
          language={language}
          syncStatus={trackSyncStatus}
          syncError={trackSyncError}
          onSyncNow={syncTracksNow}
          isRouting={isRouting}
          routeProfile={routeProfile}
          allowPrivateRoads={allowPrivateRoads}
          useOfflineRouting={activeRoute.useOfflineRouting}
          routeBusy={routeBusy}
          routeError={routeError ? getRouteErrorMessage(routeError, language) : null}
          activeAnchorCount={routeAnchors.length}
          offlineRouting={offlineRouting}
          onProfileChange={setRouteProfile}
          onAllowPrivateRoadsChange={setAllowPrivateRoads}
          onOfflineModeChange={setRouteOfflineMode}
          onClearActiveAnchors={() => {
            setRouteAnchors([]);
            setRouteCoordinates([]);
          }}
          isElevationPanelVisible={isElevationPanelVisible}
          onToggleElevationPanel={() => setIsElevationPanelVisible((visible) => !visible)}
          onClose={() => setActiveSidebarPanel(null)}
          onSelectTrack={(id) => {
            setActiveRouteId(id);
            setRouteInsertPreview(null);
            setRouteProfileHover(null);
            setWaypointMenu(null);
          }}
          onFocusTrack={(coordinates) => {
            focusTrackBounds(coordinates);
            if (window.innerWidth <= 1100) setActiveSidebarPanel(null);
          }}
          onToggleTrackRouting={toggleTrackRouting}
          onCancelTrackEdit={cancelTrackEdit}
          onAddTrack={() => {
            addRoute();
            if (window.innerWidth <= 1100) {
              setActiveSidebarPanel(null);
            }
          }}
          onRenameTrack={renameRoute}
          onChangeTrackColor={updateRouteColor}
          onDeleteTrack={(routeId) => {
            const target = routes.find((route) => route.id === routeId);
            const routeName = target
              ? (language === 'zh'
                ? target.name.replace(/^Route/, '路線')
                : target.name.replace(/^路線/, 'Route'))
              : (language === 'zh' ? '此路線' : 'this track');
            setDeleteTrackConfirm({ routeId, routeName });
          }}
          onExportTrackGpx={downloadRouteGpx}
          onImportGpxTrack={importGpxTrack}
          playingTrackId={playbackState?.trackId ?? null}
          onPlayTrack={(track) => {
            const storedSamples = loadTrackSamples(track.id);
            const estimatedSpeedConfig = loadEstimatedSpeedConfig(track.profile);
            const timeline = buildPlaybackTimeline(
              track.coordinates,
              storedSamples,
              track.createdAt,
              track.profile,
              estimatedSpeedConfig,
            );
            if (!timeline) return;
            setIsTrailPanelOpen(false);
            setActiveRouteId(track.id);
            setIsElevationPanelVisible(true);
            setFollowPlaybackCamera(true);
            setPlaybackState({
              trackId: track.id,
              trackName: track.name,
              profile: track.profile,
              coordinates: track.coordinates,
              createdAt: track.createdAt,
              storedSamples,
              estimatedSpeedConfig,
              timeline,
            });
            focusPlaybackStart(track.coordinates[0]);
            if (window.innerWidth <= 1100) {
              setActiveSidebarPanel(null);
            }
          }}
        />
        <WeatherSidebarPanel
          isOpen={activeSidebarPanel === 'weather'}
          language={language}
          activeTab={weatherPanelTab}
          onTabChange={setWeatherPanelTab}
          overview={weather.overview}
          isOverviewLoading={weather.isOverviewLoading}
          overviewError={weather.overviewError}
          nowcast={weather.nowcast}
          isNowcastLoading={weather.isNowcastLoading}
          nowcastStepIndex={weather.nowcastStepIndex}
          isNowcastPlaying={weather.isNowcastPlaying}
          onNowcastStepChange={weather.setNowcastStepIndex}
          onToggleNowcastPlay={() => weather.setIsNowcastPlaying((playing) => !playing)}
          radarRange={weather.radarRange}
          radarHours={weather.radarHours}
          radarOpacity={weather.radarOpacity}
          radarData={weather.radarData}
          isRadarLoading={weather.isRadarLoading}
          radarFrameIndex={weather.radarFrameIndex}
          isRadarPlaying={weather.isRadarPlaying}
          onRadarRangeChange={weather.setRadarRange}
          onRadarHoursChange={weather.setRadarHours}
          onRadarOpacityChange={weather.setRadarOpacity}
          onRadarFrameChange={weather.setRadarFrameIndex}
          onToggleRadarPlay={() => weather.setIsRadarPlaying((playing) => !playing)}
          thunderstormData={weather.thunderstormData}
          isThunderstormLoading={weather.isThunderstormLoading}
          showLightning={weather.showLightning}
          onToggleShowLightning={() => weather.setShowLightning((v) => !v)}
          showThunderstormWarningArea={weather.showThunderstormWarningArea}
          onToggleShowThunderstormWarningArea={() => weather.setShowThunderstormWarningArea((v) => !v)}
          onFocusLightningBounds={(bounds) => {
            const map = mapRef.current?.getMap();
            if (!map) return;
            map.fitBounds(
              [
                [bounds[0], bounds[1]],
                [bounds[2], bounds[3]],
              ],
              { padding: 72, maxZoom: 11, duration: 750 },
            );
            if (isMobileViewport) {
              setActiveSidebarPanel(null);
            }
          }}
          rainfallMap={weather.rainfallMap}
          selectedTideStation={weather.selectedTideStation}
          onSelectTideStation={weather.setSelectedTideStation}
          tideData={weather.tideData}
          isTideLoading={weather.isTideLoading}
          layers={weather.layers}
          onToggleLayer={weather.toggleLayer}
          onSetLayerVisible={weather.setLayerVisible}
          onRefresh={() => void weather.refreshAll()}
          onFocusStation={handleFocusWeatherStation}
          onClose={() => setActiveSidebarPanel(null)}
        />
        {isMobileViewport && (
          <WeatherStationMobileDrawer
            language={language}
            selectedFeature={weather.selectedFeature}
            tideData={weather.tideData}
            isTideLoading={weather.isTideLoading}
            tempHistory={weather.tempHistory}
            isTempHistoryLoading={weather.isTempHistoryLoading}
            windHistory={weather.windHistory}
            isWindHistoryLoading={weather.isWindHistoryLoading}
            onClose={() => weather.setSelectedFeature(null)}
            onSelectTideStationFromMap={(stationCode) => {
              weather.setSelectedTideStation(stationCode);
              setWeatherPanelTab('tides');
              setActiveSidebarPanel('weather');
            }}
          />
        )}
        {(activeSidebarPanel !== 'weather' || !isMobileViewport) && (
          <WeatherTimelineFloatingDock
            language={language}
            isMobileViewport={isMobileViewport}
            showRadar={weather.layers.radar}
            showNowcast={weather.layers.nowcast}
            radarData={weather.radarData}
            radarRange={weather.radarRange}
            radarHours={weather.radarHours}
            radarFrameIndex={weather.radarFrameIndex}
            isRadarPlaying={weather.isRadarPlaying}
            isRadarLoading={weather.isRadarLoading}
            radarLoadedCount={weather.radarLoadedCount}
            radarTotalCount={weather.radarTotalCount}
            isRadarFramesReady={weather.isRadarFramesReady}
            onRadarRangeChange={weather.setRadarRange}
            onRadarHoursChange={weather.setRadarHours}
            onRadarFrameChange={weather.setRadarFrameIndex}
            onToggleRadarPlay={() => weather.setIsRadarPlaying((playing) => !playing)}
            onCloseRadarLayer={() => weather.setLayerVisible('radar', false)}
            nowcast={weather.nowcast}
            nowcastStepIndex={weather.nowcastStepIndex}
            isNowcastPlaying={weather.isNowcastPlaying}
            onNowcastStepChange={weather.setNowcastStepIndex}
            onToggleNowcastPlay={() => weather.setIsNowcastPlaying((playing) => !playing)}
            onCloseNowcastLayer={() => weather.setLayerVisible('nowcast', false)}
          />
        )}
        <div className={`map-location-search pointer-events-auto absolute left-3 top-3 overflow-hidden rounded-lg transition-[width] duration-300 ease-in-out ${isLocationSearchExpanded ? 'z-30 w-[min(24rem,calc(100vw-5.5rem))]' : 'z-10 w-11'}`}>
          <div className={`flex h-11 w-full items-center border border-slate-200 bg-white px-2 text-slate-800 shadow-lg shadow-slate-900/15 ${isLocationSearchExpanded ? 'gap-3' : ''}`}>
            <button
              type="button"
              aria-label={isLocationSearchExpanded
                ? (language === 'zh' ? '在地圖顯示所有搜尋結果' : 'Show all search results on map')
                : (language === 'zh' ? '搜尋地點' : 'Search location')}
              title={isLocationSearchExpanded
                ? (language === 'zh' ? '在地圖顯示所有搜尋結果' : 'Show all search results on map')
                : (language === 'zh' ? '搜尋地點' : 'Search location')}
              onClick={() => {
                if (isLocationSearchExpanded) {
                  showLocationResults(locationSuggestions);
                } else {
                  closeMapPanels();
                  setIsLocationSearchExpanded(true);
                }
              }}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <Search className="h-5 w-5" aria-hidden="true" />
            </button>
            <AnimatePresence initial={false}>
              {isLocationSearchExpanded && (
                <motion.div
                  key="location-search-input"
                  initial={{ width: 0, opacity: 0 }}
                  animate={{ width: 'auto', opacity: 1 }}
                  exit={{ width: 0, opacity: 0 }}
                  transition={{ width: { duration: 0.28, ease: 'easeInOut' }, opacity: { duration: 0.18 } }}
                  className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap"
                >
                  <input
                    ref={locationSearchInputRef}
                    type="text"
                    role="combobox"
                    aria-label={language === 'zh' ? '搜尋香港地點' : 'Search location in Hong Kong'}
                    aria-autocomplete="list"
                    aria-expanded={areLocationSuggestionsOpen && locationSearchQuery.trim().length >= 2}
                    aria-controls="map-location-suggestions"
                    aria-busy={isLocationSearchLoading}
                    autoComplete="off"
                    spellCheck={false}
                    value={locationSearchQuery}
                    placeholder={language === 'zh' ? '搜尋地點' : 'Search location'}
                    className="min-w-0 flex-1 bg-transparent text-sm font-medium text-slate-800 outline-none placeholder:text-slate-500"
                    onFocus={() => {
                      if (locationSearchQuery.trim().length >= 2) setAreLocationSuggestionsOpen(true);
                    }}
                    onChange={(event) => {
                      const query = event.target.value;
                      setLocationSearchQuery(query);
                      setLocationSuggestions([]);
                      setSelectedLocationResults([]);
                      setWaypointMenu(null);
                      setIsLocationSearchLoading(query.trim().length >= 2);
                      setLocationSearchError(null);
                      setAreLocationSuggestionsOpen(true);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        showLocationResults(locationSuggestions);
                      } else if (event.key === 'Escape') {
                        setAreLocationSuggestionsOpen(false);
                      }
                    }}
                  />
                  {isLocationSearchLoading && (
                    <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-slate-500" aria-label={language === 'zh' ? '搜尋中' : 'Searching'} />
                  )}
                  {locationSearchQuery && (
                    <button
                      type="button"
                      aria-label={language === 'zh' ? '清除搜尋' : 'Clear search'}
                      onClick={() => {
                        setLocationSearchQuery('');
                        setLocationSuggestions([]);
                        setSelectedLocationResults([]);
                        setWaypointMenu(null);
                        setIsLocationSearchLoading(false);
                        setLocationSearchError(null);
                        setAreLocationSuggestionsOpen(false);
                      }}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={language === 'zh' ? '收合搜尋' : 'Collapse search'}
                    title={language === 'zh' ? '收合搜尋' : 'Collapse search'}
                    onClick={() => {
                      setIsLocationSearchExpanded(false);
                      setAreLocationSuggestionsOpen(false);
                    }}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          {isLocationSearchExpanded && areLocationSuggestionsOpen && locationSearchQuery.trim().length >= 2 && (
            <div
              id="map-location-suggestions"
              role="listbox"
              aria-label={language === 'zh' ? '地點搜尋結果' : 'Location search results'}
              className="mt-1 max-h-[min(20rem,60vh)] overflow-y-auto rounded-lg border border-slate-200 bg-white text-slate-800 shadow-lg shadow-slate-900/15"
            >
              {isLocationSearchLoading ? (
                <p role="status" className="px-4 py-3 text-sm text-slate-500">
                  {language === 'zh' ? '正在搜尋地點…' : 'Searching locations…'}
                </p>
              ) : locationSearchError ? (
                <p role="alert" className="px-4 py-3 text-sm text-red-600">
                  {language === 'zh' ? '搜尋地點失敗，請稍後再試。' : 'Location search failed. Please try again.'}
                </p>
              ) : locationSuggestions.length === 0 ? (
                <p className="px-4 py-3 text-sm text-slate-500">
                  {language === 'zh' ? '找不到香港地點' : 'No locations found in Hong Kong'}
                </p>
              ) : (
                locationSuggestions.map((location) => (
                  <button
                    key={location.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => showLocationResults([location])}
                    className="flex w-full items-center border-t border-slate-100 px-4 py-2.5 text-left transition first:border-t-0 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">{location.name}</span>
                      {location.address && (
                        <span className="block truncate text-sm text-slate-500">{location.address}</span>
                      )}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>
      <AnimatePresence initial={false}>
        {isMobileViewport && isLocationTracking && (
          <motion.div
            key="live-location-status"
            initial={{ height: 0, opacity: 0, y: 16 }}
            animate={{ height: 56, opacity: 1, y: 0 }}
            exit={{ height: 0, opacity: 0, y: 16 }}
            transition={{ duration: 0.25, ease: 'easeInOut' }}
            className="z-30 shrink-0 overflow-hidden"
          >
            <div className="grid h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-slate-200 bg-white/95 px-3 text-xs shadow-[0_-2px_8px_rgba(15,23,42,0.08)]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="shrink-0 font-semibold text-slate-500">{language === 'zh' ? '定位座標' : 'Coordinates'}</p>
                  <div
                    role="group"
                    aria-label={language === 'zh' ? '座標系統' : 'Coordinate system'}
                    className="flex shrink-0 items-center rounded-md bg-slate-100 p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={coordinateSystem === 'wgs84'}
                      onClick={() => setCoordinateSystem('wgs84')}
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold leading-none transition ${coordinateSystem === 'wgs84' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'
                        }`}
                    >
                      WGS84
                    </button>
                    <button
                      type="button"
                      aria-pressed={coordinateSystem === 'hk1980'}
                      onClick={() => setCoordinateSystem('hk1980')}
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold leading-none transition ${coordinateSystem === 'hk1980' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'
                        }`}
                    >
                      HK1980
                    </button>
                  </div>
                </div>
                <p className="flex min-w-0 items-center gap-1 font-mono text-[10px] leading-4 text-slate-800">
                  <span className="min-w-0 truncate">
                    {formatLiveCoordinates(liveLocationCoordinates, coordinateSystem)}
                  </span>
                  {liveLocationCoordinates && (
                    <span className="shrink-0 whitespace-nowrap">
                      (± {Math.round(liveLocationCoordinates.accuracy)}m)
                    </span>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <LiveHeadingCompass heading={deviceHeading} size={38} />
                <div className="min-w-[3.25rem] text-right">
                  <p className="font-semibold text-slate-500">{language === 'zh' ? '朝向' : 'Heading'}</p>
                  <p className="font-mono text-[11px] font-bold tabular-nums text-slate-800 whitespace-nowrap">
                    {deviceHeading === null
                      ? '--'
                      : `${deviceHeading}° ${formatCardinalDirection(deviceHeading, language)}`}
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {isElevationPanelVisible && (
          <RouteElevationPanel
            key="route-elevation-panel"
            coordinates={routeCoordinates.map(([longitude, latitude, elevation]) => (
              elevation === undefined
                ? [longitude, latitude]
                : [longitude, latitude, elevation]
            ))}
            anchors={routedAnchors}
            hideWaypoints={isActiveRouteRecordedOrGpx}
            activeWaypointIndex={isRouting && isActiveRouteRecordedOrGpx ? selectedRouteWaypointIndex : null}
            isEditing={isRouting}
            onApplyDemElevations={(elevations) => {
              setRoutes((currentRoutes) => currentRoutes.map((route) => {
                if (route.id !== activeRouteId) return route;
                const nextCoordinates: RouteCoordinate[] = route.coordinates.map((coord, idx) => {
                  const ele = elevations[idx];
                  return ele !== undefined && Number.isFinite(ele)
                    ? [coord[0], coord[1], Math.round(ele * 10) / 10]
                    : coord;
                });
                return { ...route, coordinates: nextCoordinates };
              }));
            }}
            language={language}
            tabs={routes.map((route) => ({
              id: route.id,
              name: language === 'zh'
                ? route.name.replace(/^Route/, '路線')
                : route.name.replace(/^路線/, 'Route'),
              color: getRouteColor(route, routes.indexOf(route)),
            }))}
            activeRouteId={activeRouteId}
            onSelectRoute={(id) => {
              setActiveRouteId(id);
              setRouteInsertPreview(null);
              setRouteProfileHover(null);
              setWaypointMenu(null);
              const selectedRoute = routes.find((route) => route.id === id);
              if (selectedRoute && selectedRoute.coordinates.length > 1) {
                focusTrackBounds(selectedRoute.coordinates);
              }
            }}
            onClose={() => {
              setIsElevationPanelVisible(false);
              setRouteProfileHover(null);
              clearPlaybackOverlay();
              setPlaybackState(null);
            }}
            activeRouteProfile={activeRoute.profile}
            activeEstimatedSpeedConfig={loadEstimatedSpeedConfig(activeRoute.profile)}
            followCamera={followPlaybackCamera}
            onToggleFollowCamera={() => setFollowPlaybackCamera((prev) => !prev)}
            onEstimatedSpeedConfigChange={(nextConfig) => {
              saveEstimatedSpeedConfig(activeRoute.profile, nextConfig);
              if (playbackState && playbackState.trackId === activeRoute.id) {
                const nextTimeline = buildPlaybackTimeline(
                  playbackState.coordinates,
                  playbackState.storedSamples,
                  playbackState.createdAt,
                  playbackState.profile,
                  nextConfig,
                );
                if (!nextTimeline) return;
                setPlaybackState((prev) => (prev ? {
                  ...prev,
                  estimatedSpeedConfig: nextConfig,
                  timeline: nextTimeline,
                } : null));
              }
            }}
            onStartPlayback={() => {
              const storedSamples = loadTrackSamples(activeRoute.id);
              const estimatedSpeedConfig = loadEstimatedSpeedConfig(activeRoute.profile);
              const timeline = buildPlaybackTimeline(
                activeRoute.coordinates,
                storedSamples,
                activeRoute.createdAt,
                activeRoute.profile,
                estimatedSpeedConfig,
              );
              if (!timeline) return;
              setIsTrailPanelOpen(false);
              setFollowPlaybackCamera(true);
              setPlaybackState({
                trackId: activeRoute.id,
                trackName: activeRoute.name,
                profile: activeRoute.profile,
                coordinates: activeRoute.coordinates,
                createdAt: activeRoute.createdAt,
                storedSamples,
                estimatedSpeedConfig,
                timeline,
              });
              focusPlaybackStart(activeRoute.coordinates[0]);
            }}
            onHoverRoutePoint={setRouteProfileHover}
            mapRef={mapRef}
            mapReady={mapReady}
            isMobileViewport={isMobileViewport}
            isLocationTracking={isLocationTracking}
            isMapSidebarCollapsed={isMapSidebarCollapsed}
            playback={playbackState ? {
              trackId: playbackState.trackId,
              trackName: playbackState.trackName,
              profile: playbackState.profile,
              timeline: playbackState.timeline,
              estimatedSpeedConfig: playbackState.estimatedSpeedConfig,
              followCamera: followPlaybackCamera,
              onToggleFollowCamera: () => setFollowPlaybackCamera((prev) => !prev),
              onEstimatedSpeedConfigChange: (nextConfig) => {
                saveEstimatedSpeedConfig(playbackState.profile, nextConfig);
                const nextTimeline = buildPlaybackTimeline(
                  playbackState.coordinates,
                  playbackState.storedSamples,
                  playbackState.createdAt,
                  playbackState.profile,
                  nextConfig,
                );
                if (!nextTimeline) return;
                setPlaybackState((prev) => (prev ? {
                  ...prev,
                  estimatedSpeedConfig: nextConfig,
                  timeline: nextTimeline,
                } : null));
              },
              onFrameChange: handlePlaybackFrameChange,
              onClose: () => {
                clearPlaybackOverlay();
                setPlaybackState(null);
              },
            } : null}
          />
        )}
      </AnimatePresence>

      {waypointMenu && (() => {
        const isLocationMarker = waypointMenu.type === 'location';
        const actions = [
          {
            id: 'delete',
            label: language === 'zh'
              ? (isLocationMarker ? '刪除地點標記' : '刪除途經點')
              : (isLocationMarker ? 'Delete location marker' : 'Delete waypoint'),
            icon: <Trash2 className="h-4 w-4" />,
            onSelect: () => {
              if (waypointMenu.type === 'location') {
                setSelectedLocationResults((locations) => locations.filter((location) => location.id !== waypointMenu.id));
              } else {
                setRouteAnchors((points) => points.filter((_, index) => index !== waypointMenu.index));
                setSelectedRouteWaypointIndex(null);
              }
            },
            destructive: true,
          },
        ];
        return (
          <div
            ref={waypointMenuRef}
            role="menu"
            aria-label={language === 'zh'
              ? (isLocationMarker ? '地點標記選項' : '途經點選項')
              : (isLocationMarker ? 'Location marker options' : 'Waypoint options')}
            style={{ left: waypointMenu.x, top: waypointMenu.y }}
            className="fixed z-[100] min-w-44 -translate-y-1 rounded-xl border border-slate-200/90 bg-white/95 p-1.5 shadow-xl shadow-slate-900/20 backdrop-blur-xl"
            onClick={(event) => event.stopPropagation()}
            onContextMenu={(event) => event.preventDefault()}
          >
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  action.onSelect();
                  setWaypointMenu(null);
                }}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold transition ${action.destructive ? 'text-red-600 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-100'}`}
              >
                {action.icon}{action.label}
              </button>
            ))}
          </div>
        );
      })()}

      <AnimatePresence>
        {activeCustomWaypoint && activeWaypointMenu && (
          <WaypointActionMenu
            key={activeCustomWaypoint.id}
            waypoint={activeCustomWaypoint}
            anchorRect={activeWaypointMenu.anchorRect}
            language={language}
            coordinateSystem={coordinateSystem}
            formattedCoordinates={formatMapCoordinates(
              activeCustomWaypoint.coordinates[0],
              activeCustomWaypoint.coordinates[1],
              coordinateSystem,
            )}
            liveLocation={liveLocationCoordinates}
            onCoordinateSystemChange={setCoordinateSystem}
            onUpdate={updateCustomWaypoint}
            onAddToRoute={addWaypointToRoute}
            onZoomTo={zoomToWaypoint}
            onDelete={deleteCustomWaypoint}
            onClose={() => setActiveWaypointMenu(null)}
          />
        )}
      </AnimatePresence>

      {locationError && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-xl border border-slate-200/80 bg-white/95 px-4 py-2.5 text-center text-sm font-medium text-slate-700 shadow-lg backdrop-blur"
        >
          {locationError}
        </div>
      )}
      {isLocationTracking && (
        <span className="sr-only" aria-live="polite">
          {language === 'zh' ? '正在持續追蹤位置' : 'Live location tracking is active'}
        </span>
      )}

      <div className={`absolute right-2.5 top-3 flex flex-col gap-2 ${isBasemapPickerOpen || isHabitatPickerOpen || isTerrainPickerOpen ? 'z-30' : 'z-20'}`}>
        <div className="relative">
          <button
            type="button"
            aria-label={language === 'zh' ? '選擇底圖' : 'Choose a basemap'}
            aria-expanded={isBasemapPickerOpen}
            aria-controls="map-basemap-picker"
            onClick={() => {
              const shouldOpen = !isBasemapPickerOpen;
              setHasOpenedBasemapPicker(true);
              closeMapPanels();
              setIsBasemapPickerOpen(shouldOpen);
            }}
            className={MAP_ICON_BUTTON_CLASS}
          >
            <MapIcon className="h-5 w-5 text-slate-700" />
          </button>

          {hasOpenedBasemapPicker && (
            <motion.section
              id="map-basemap-picker"
              aria-label={language === 'zh' ? '選擇底圖' : 'Choose a basemap'}
              aria-hidden={!isBasemapPickerOpen}
              inert={!isBasemapPickerOpen}
              initial={{ opacity: 0, x: 12, scale: 0.96 }}
              animate={isBasemapPickerOpen
                ? { opacity: 1, x: 0, scale: 1 }
                : { opacity: 0, x: 12, scale: 0.96 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              style={{ transformOrigin: 'right center' }}
              className={`pointer-events-auto absolute right-full top-0 mr-3 w-[min(20rem,calc(100vw-6rem))] overflow-hidden rounded-3xl border border-white/70 bg-white/95 p-3 shadow-2xl backdrop-blur-xl ${isBasemapPickerOpen ? '' : 'pointer-events-none'
                }`}
            >
              <OfflineBasemapControl
                title={language === 'zh' ? '選擇地圖底圖' : 'Choose a basemap'}
                language={language}
                state={offlineBasemap}
                onEnableOffline={() => setCurrentStyleId('openmaptiles-bright')}
              />
              <div className="custom-scrollbar max-h-[min(60vh,30rem)] space-y-3.5 overflow-y-auto p-1">
                {BASEMAP_CATEGORIES.map((category) => {
                  const categoryBasemaps = BASEMAPS.filter((basemap) => basemap.category === category.id);
                  if (categoryBasemaps.length === 0) return null;
                  return (
                    <div key={category.id} className="space-y-2">
                      <h3 className="px-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        {category.name[language]}
                      </h3>
                      <div className="grid grid-cols-2 gap-2">
                        {categoryBasemaps.map((basemap) => {
                          const isSelected = currentStyleId === basemap.id;
                          const previewStyleUrl = basemap.previewStyleUrl;
                          return (
                            <button
                              key={basemap.id}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => {
                                setCurrentStyleId(basemap.id);
                              }}
                              className={`group overflow-hidden rounded-2xl border text-left transition ${isSelected
                                ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/20'
                                : 'border-slate-200 bg-white hover:border-emerald-300'
                                }`}
                            >
                              <div
                                className="relative h-20 overflow-hidden bg-slate-100"
                                style={basemap.preview ? { backgroundImage: `url("${basemap.preview}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
                              >
                                {previewStyleUrl && (
                                  <Map
                                    initialViewState={{
                                      longitude: BASEMAP_PREVIEW_CENTER[0],
                                      latitude: BASEMAP_PREVIEW_CENTER[1],
                                      zoom: 11,
                                    }}
                                    mapStyle={getLocalizedStyleUrl(previewStyleUrl, language)}
                                    attributionControl={false}
                                    interactive={false}
                                    style={{ width: '100%', height: '100%' }}
                                    onLoad={(event) => {
                                      const map = event.target;
                                      map.jumpTo({
                                        center: BASEMAP_PREVIEW_CENTER,
                                        zoom: getBasemapPreviewZoom(map.getContainer().clientWidth),
                                      });
                                    }}
                                    onResize={(event) => {
                                      const map = event.target;
                                      map.setZoom(getBasemapPreviewZoom(map.getContainer().clientWidth));
                                    }}
                                  />
                                )}
                                {isSelected && (
                                  <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white shadow">
                                    <Check className="h-4 w-4" />
                                  </span>
                                )}
                              </div>
                              <span className="block truncate px-2.5 py-2 text-xs font-bold text-slate-700">
                                {basemap.name[language]}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.section>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            aria-label={language === 'zh' ? '地圖圖層' : 'Map Layer'}
            title={language === 'zh' ? '地圖圖層' : 'Map Layer'}
            aria-expanded={isHabitatPickerOpen}
            aria-controls="map-habitat-picker"
            onClick={() => {
              const shouldOpen = !isHabitatPickerOpen;
              closeMapPanels();
              setIsHabitatPickerOpen(shouldOpen);
            }}
            className={MAP_ICON_BUTTON_CLASS}
          >
            <Layers className="h-5 w-5 text-slate-700" />
          </button>

          <AnimatePresence initial={false}>
            {isHabitatPickerOpen && (
              <motion.section
                id="map-habitat-picker"
                aria-label={language === 'zh' ? '地圖圖層' : 'Map Layer'}
                initial={{ opacity: 0, x: 12, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 12, scale: 0.96 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                style={{ transformOrigin: 'right center' }}
                className="pointer-events-auto absolute right-full top-0 mr-3 max-h-[85dvh] w-[min(18rem,calc(100vw-6rem))] overflow-y-auto rounded-2xl border border-white/70 bg-white/95 p-4 shadow-2xl backdrop-blur-xl"
              >
                <h2 className="mb-2.5 text-sm font-black text-slate-900">
                  {language === 'zh' ? '地圖圖層' : 'Map Layer'}
                </h2>
                <section className="mb-2.5 space-y-1 border-b border-slate-200 pb-2.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={areWaypointsVisible}
                    aria-label={language === 'zh' ? '顯示標記點' : 'Show waypoints'}
                    onClick={() => {
                      setAreWaypointsVisible((visible) => {
                        if (visible) setActiveWaypointMenu(null);
                        return !visible;
                      });
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-1.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <MapPin
                        aria-hidden="true"
                        className={`h-3.5 w-3.5 shrink-0 transition-colors ${areWaypointsVisible ? 'text-emerald-600' : 'text-slate-400'}`}
                        strokeWidth={2.2}
                      />
                      <span className="truncate">{language === 'zh' ? '標記點' : 'Waypoints'}</span>
                    </span>
                    <span className={`relative h-[18px] w-8 shrink-0 rounded-full transition ${areWaypointsVisible ? 'bg-emerald-600' : 'bg-slate-300'}`}>
                      <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition ${areWaypointsVisible ? 'left-[16px]' : 'left-0.5'}`} />
                    </span>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={areTracksVisible}
                    aria-label={language === 'zh' ? '顯示路線軌跡' : 'Show tracks'}
                    onClick={() => {
                      setAreTracksVisible((visible) => {
                        if (visible) {
                          setRouteInsertPreview(null);
                          setWaypointMenu((current) => (current?.type === 'waypoint' ? null : current));
                        }
                        return !visible;
                      });
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-1.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <RouteIcon
                        aria-hidden="true"
                        className={`h-3.5 w-3.5 shrink-0 transition-colors ${areTracksVisible ? 'text-emerald-600' : 'text-slate-400'}`}
                        strokeWidth={2.2}
                      />
                      <span className="truncate">{language === 'zh' ? '路線軌跡' : 'Tracks'}</span>
                    </span>
                    <span className={`relative h-[18px] w-8 shrink-0 rounded-full transition ${areTracksVisible ? 'bg-emerald-600' : 'bg-slate-300'}`}>
                      <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition ${areTracksVisible ? 'left-[16px]' : 'left-0.5'}`} />
                    </span>
                  </button>
                </section>
                <section className="mb-2.5 border-b border-slate-200 pb-2.5">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      {language === 'zh' ? '自然保育圖層' : 'Conservation layers'}
                    </h3>
                    <ZoomRequirementNotice
                      id="conservation-layers-disclaimer"
                      language={language}
                      ariaLabel={language === 'zh' ? '自然保育圖層聲明' : 'Conservation layers disclaimer'}
                      icon="info"
                      wide
                      message={language === 'zh'
                        ? '聲明：以下的自然保育圖層邊界參考自 AFCD HKBIH，邊界經過重新繪製及簡化，它們並非相關邊界的法定範圍，僅供識別及參考。如需原始邊界資料，請諮詢相關部門。'
                        : 'Disclaimer: The boundaries of the following conservation layers reference AFCD HKBIH and have been redrawn and simplified. They are not the statutory boundaries and are for identification and reference only. Please consult the relevant departments for original boundary data.'}
                    />
                  </div>
                  <ul className="space-y-1">
                    {PROTECTED_AREA_LAYERS.map((layer) => {
                      const isVisible = protectedAreaSelection.has(layer.id);
                      const isLoading = protectedAreaLoading.has(layer.id);
                      const label = layer.name[language];
                      return (
                        <li key={layer.id} className="text-xs text-slate-700">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={language === 'zh'
                                ? `${isVisible ? '隱藏' : '顯示'}${label}`
                                : `${isVisible ? 'Hide' : 'Show'} ${label}`}
                              aria-pressed={isVisible}
                              title={language === 'zh'
                                ? `${isVisible ? '隱藏' : '顯示'}${label}`
                                : `${isVisible ? 'Hide' : 'Show'} ${label}`}
                              onClick={() => {
                                setProtectedAreaSelection((current) => {
                                  const next = new Set(current);
                                  if (isVisible) next.delete(layer.id);
                                  else next.add(layer.id);
                                  return next;
                                });
                                if (isVisible && protectedAreaHover?.layerId === layer.id) {
                                  setProtectedAreaHover(null);
                                }
                              }}
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-emerald-700 focus-visible:outline-2 focus-visible:outline-emerald-600"
                            >
                              {isVisible
                                ? <Eye aria-hidden="true" className="h-4 w-4" />
                                : <EyeOff aria-hidden="true" className="h-4 w-4" />}
                            </button>
                            <span
                              aria-hidden="true"
                              className="h-3.5 w-3.5 shrink-0 rounded-sm border"
                              style={{ backgroundColor: `${layer.color}33`, borderColor: layer.color }}
                            />
                            <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
                            {isLoading && <LoaderCircle aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin text-slate-400" />}
                          </div>
                          {protectedAreaErrors[layer.id] && (
                            <p role="alert" className="ml-8 text-[11px] text-red-700">
                              {language === 'zh'
                                ? '資料載入失敗，請關閉後重新開啟圖層以重試。'
                                : 'Unable to load data. Turn the layer off and on to retry.'}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
                <div className="space-y-1">
                  <div className={`flex w-full items-center justify-between rounded-lg px-1.5 py-1 text-xs font-semibold ${isLotZoomedIn ? 'text-slate-700' : 'text-slate-400'}`}>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span>{language === 'zh' ? '地段（LOT）' : 'Lots'}</span>
                      {!isLotZoomedIn && (
                        <ZoomRequirementNotice
                          id="lot-zoom-requirement"
                          language={language}
                          message={language === 'zh'
                            ? `請放大至 ${LOT_LAYER_MIN_ZOOM} 級以顯示地段界線。`
                            : `Zoom in to level ${LOT_LAYER_MIN_ZOOM} to show lot boundaries.`}
                        />
                      )}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={areLotsEnabled}
                      aria-label={language === 'zh' ? '地段（LOT）' : 'Lots'}
                      disabled={!isLotZoomedIn && !areLotsEnabled}
                      onClick={() => setAreLotsEnabled((enabled) => !enabled)}
                      className={`relative h-[18px] w-8 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${areLotsEnabled ? 'bg-emerald-600' : 'bg-slate-300'}`}
                    >
                      <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition ${areLotsEnabled ? 'left-[16px]' : 'left-0.5'}`} />
                    </button>
                  </div>
                  <div className={`flex w-full items-center justify-between rounded-lg px-1.5 py-1 text-xs font-semibold ${isGlaZoomedIn ? 'text-slate-700' : 'text-slate-400'}`}>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span>{language === 'zh' ? '政府撥地（GLA）' : 'GLA'}</span>
                      {!isGlaZoomedIn && (
                        <ZoomRequirementNotice
                          id="gla-zoom-requirement"
                          language={language}
                          message={language === 'zh'
                            ? `請放大至 ${GLA_LAYER_MIN_ZOOM} 級以載入政府撥地。`
                            : `Zoom in to level ${GLA_LAYER_MIN_ZOOM} to load GLA features.`}
                        />
                      )}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={areGlaEnabled}
                      aria-label={language === 'zh' ? '政府撥地（GLA）' : 'GLA'}
                      disabled={!isGlaZoomedIn && !areGlaEnabled}
                      onClick={() => setAreGlaEnabled((enabled) => !enabled)}
                      className={`relative h-[18px] w-8 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${areGlaEnabled ? 'bg-emerald-600' : 'bg-slate-300'}`}
                    >
                      <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition ${areGlaEnabled ? 'left-[16px]' : 'left-0.5'}`} />
                    </button>
                  </div>
                  {areGlaEnabled && isGlaLoading && (
                    <p role="status" className="px-1.5 pt-0.5 text-xs text-slate-500">
                      {language === 'zh' ? '正在載入政府撥地…' : 'Loading GLA features…'}
                    </p>
                  )}
                  {glaLoadError && (
                    <p role="alert" className="px-1.5 pt-0.5 text-xs text-red-600">
                      {glaLoadError}
                    </p>
                  )}
                  <div className={`flex w-full items-center justify-between rounded-lg px-1.5 py-1 text-xs font-semibold ${isHabitatZoomedIn ? 'text-slate-700' : 'text-slate-400'}`}>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span>{language === 'zh' ? '陸地棲地圖' : 'Terrestrial habitat map'}</span>
                      {!isHabitatZoomedIn && (
                        <ZoomRequirementNotice
                          id="habitat-zoom-requirement"
                          language={language}
                          message={language === 'zh'
                            ? `請放大至 ${HABITAT_MIN_ZOOM} 級以啟用棲地地圖。`
                            : `Zoom in to level ${HABITAT_MIN_ZOOM} to enable the habitat map.`}
                        />
                      )}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={areHabitatsEnabled}
                      aria-label={language === 'zh' ? '陸地棲地圖' : 'Terrestrial habitat map'}
                      disabled={!isHabitatZoomedIn && !areHabitatsEnabled}
                      onClick={() => setAreHabitatsEnabled((enabled) => !enabled)}
                      className={`relative h-[18px] w-8 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${areHabitatsEnabled ? 'bg-emerald-600' : 'bg-slate-300'}`}
                    >
                      <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition ${areHabitatsEnabled ? 'left-[16px]' : 'left-0.5'}`} />
                    </button>
                  </div>
                  {areHabitatsEnabled && (
                    <div className="px-2 pt-1">
                      <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {language === 'zh' ? '棲地類型' : 'Habitat types'}
                      </h3>
                      <ul className="max-h-36 space-y-1 overflow-y-auto">
                        {HABITAT_TYPES.map((habitat) => (
                          <li key={habitat.id} className="flex items-center gap-1 text-xs text-slate-700">
                            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                              <input
                                type="checkbox"
                                checked={habitatFetchSelection.has(habitat.id)}
                                aria-label={language === 'zh'
                                  ? `載入${habitat.name.zh}`
                                  : `Fetch ${habitat.name.en}`}
                                title={language === 'zh'
                                  ? `載入${habitat.name.zh}`
                                  : `Fetch ${habitat.name.en}`}
                                onChange={(event) => {
                                  const shouldFetch = event.target.checked;
                                  setHabitatFetchSelection((current) => {
                                    const next = new Set(current);
                                    if (shouldFetch) next.add(habitat.id);
                                    else next.delete(habitat.id);
                                    return next;
                                  });
                                }}
                                className="h-3.5 w-3.5 shrink-0 accent-emerald-700"
                              />
                              <span
                                aria-hidden="true"
                                className="h-3 w-3 shrink-0 rounded-sm"
                                style={{ backgroundColor: habitat.color }}
                              />
                              <span className="truncate">{habitat.name[language]}</span>
                            </label>
                            <button
                              type="button"
                              aria-label={language === 'zh'
                                ? `${habitatDisplaySelection.has(habitat.id) ? '隱藏' : '顯示'}${habitat.name.zh}`
                                : `${habitatDisplaySelection.has(habitat.id) ? 'Hide' : 'Show'} ${habitat.name.en}`}
                              aria-pressed={habitatDisplaySelection.has(habitat.id)}
                              title={language === 'zh'
                                ? `${habitatDisplaySelection.has(habitat.id) ? '隱藏' : '顯示'}${habitat.name.zh}`
                                : `${habitatDisplaySelection.has(habitat.id) ? 'Hide' : 'Show'} ${habitat.name.en}`}
                              onClick={() => {
                                const shouldDisplay = !habitatDisplaySelection.has(habitat.id);
                                setHabitatDisplaySelection((current) => {
                                  const next = new Set(current);
                                  if (shouldDisplay) next.add(habitat.id);
                                  else next.delete(habitat.id);
                                  return next;
                                });
                                if (!shouldDisplay && habitatHover?.type === habitat.id) {
                                  setHabitatHover(null);
                                }
                              }}
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md hover:bg-slate-100 hover:text-emerald-700 focus-visible:outline-2 focus-visible:outline-emerald-600 ${habitatDisplaySelection.has(habitat.id) ? 'text-emerald-700' : 'text-slate-400'
                                }`}
                            >
                              {habitatDisplaySelection.has(habitat.id)
                                ? <Eye aria-hidden="true" className="h-4 w-4" />
                                : <EyeOff aria-hidden="true" className="h-4 w-4" />}
                            </button>
                          </li>
                        ))}
                      </ul>
                      {isHabitatLoading && (
                        <p role="status" className="mt-2 text-xs text-slate-500">
                          {language === 'zh'
                            ? `正在載入${HABITAT_TYPES.find(({ id }) => id === loadingHabitatType)?.name.zh ?? '棲地'} (${habitatProgressCount}/${habitatFetchSelection.size})`
                            : `Loading ${HABITAT_TYPES.find(({ id }) => id === loadingHabitatType)?.name.en ?? 'habitat'} (${habitatProgressCount}/${habitatFetchSelection.size})`}
                        </p>
                      )}
                      {hasHabitatError && (
                        <p role="alert" className="mt-2 text-xs text-red-700">
                          {language === 'zh'
                            ? '棲地資料載入失敗，請移動地圖重試。'
                            : 'Unable to load habitat data. Move the map to retry.'}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>

        <div className="relative">
          <button
            type="button"
            aria-label={language === 'zh' ? '地形設定' : 'Terrain settings'}
            aria-expanded={isTerrainPickerOpen}
            aria-controls="map-layer-picker"
            onClick={() => {
              const shouldOpen = !isTerrainPickerOpen;
              closeMapPanels();
              setIsTerrainPickerOpen(shouldOpen);
            }}
            className={MAP_ICON_BUTTON_CLASS}
          >
            <Mountain className="h-5 w-5 text-slate-700" />
          </button>

          <AnimatePresence initial={false}>
            {isTerrainPickerOpen && (
              <motion.section
                id="map-layer-picker"
                aria-label={language === 'zh' ? '地形設定' : 'Terrain settings'}
                initial={{ opacity: 0, x: 12, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 12, scale: 0.96 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                style={{ transformOrigin: 'right center' }}
                className="pointer-events-auto absolute right-full top-0 mr-3 max-h-[85dvh] w-[min(18rem,calc(100vw-6rem))] overflow-y-auto rounded-2xl border border-white/70 bg-white/95 p-4 shadow-2xl backdrop-blur-xl"
              >
                <h2 className="mb-3 text-sm font-black text-slate-900">
                  {language === 'zh' ? '地形設定' : 'Terrain settings'}
                </h2>
                <div className="space-y-2">
                  <div className="space-y-1">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isHillshadeEnabled}
                      onClick={() => setIsHillshadeEnabled((enabled) => !enabled)}
                      className="flex w-full items-center justify-between rounded-xl px-2 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <span>{language === 'zh' ? '陰影地形' : 'Hillshade'}</span>
                      <span className={`relative h-5 w-9 rounded-full transition ${isHillshadeEnabled ? 'bg-emerald-600' : 'bg-slate-300'}`}>
                        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${isHillshadeEnabled ? 'left-[18px]' : 'left-0.5'}`} />
                      </span>
                    </button>
                    {isHillshadeEnabled && (
                      <CustomDropdown
                        options={(Object.keys(HILLSHADE_SOURCES) as HillshadeSourceId[]).map((id) => ({
                          value: id,
                          label: HILLSHADE_SOURCES[id].name[language],
                        }))}
                        value={hillshadeSourceId}
                        onChange={(value) => setHillshadeSourceId(value as HillshadeSourceId)}
                        appearance="map"
                        ariaLabel={language === 'zh' ? '陰影地形高程資料' : 'Hillshade elevation data'}
                      />
                    )}
                  </div>
                  <div className="space-y-1">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={areContoursEnabled}
                      aria-label={language === 'zh' ? '等高線' : 'Contour lines'}
                      onClick={() => setAreContoursEnabled((enabled) => !enabled)}
                      className="flex w-full items-center justify-between rounded-xl px-2 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <span>{language === 'zh' ? '等高線' : 'Contour lines'}</span>
                      <span className={`relative h-5 w-9 rounded-full transition ${areContoursEnabled ? 'bg-emerald-600' : 'bg-slate-300'}`}>
                        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${areContoursEnabled ? 'left-[18px]' : 'left-0.5'}`} />
                      </span>
                    </button>
                    {areContoursEnabled && (
                      <CustomDropdown
                        options={(Object.keys(CONTOUR_SOURCES) as ContourSourceId[]).map((id) => ({
                          value: id,
                          label: CONTOUR_SOURCES[id].name[language],
                        }))}
                        value={contourDemSourceId}
                        onChange={(value) => setContourDemSourceId(value as ContourSourceId)}
                        appearance="map"
                        ariaLabel={language === 'zh' ? '等高線高程資料' : 'Contour lines elevation data'}
                      />
                    )}
                  </div>
                  <div className="space-y-1">
                    <div
                      className={`flex w-full items-center justify-between rounded-xl px-2 py-2 text-left text-sm font-semibold ${is3DModeEnabled
                        ? 'text-slate-700'
                        : 'text-slate-400 opacity-60'
                        }`}
                    >
                      <span>{language === 'zh' ? '3D 地形模型' : '3D Terrain Model'}</span>
                    </div>
                    {is3DModeEnabled && (
                      <CustomDropdown
                        options={(Object.keys(THREE_D_TERRAIN_SOURCES) as ThreeDTerrainSourceId[]).map((id) => ({
                          value: id,
                          label: THREE_D_TERRAIN_SOURCES[id].name[language],
                        }))}
                        value={terrainDemSourceId}
                        onChange={(value) => setTerrainDemSourceId(value as ThreeDTerrainSourceId)}
                        appearance="map"
                        ariaLabel={language === 'zh' ? '3D 地形模型資料' : '3D terrain model data'}
                      />
                    )}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={are3DBuildingsEnabled}
                    aria-label={language === 'zh' ? '3D 建築' : '3D buildings'}
                    disabled={!is3DModeEnabled}
                    onClick={() => setAre3DBuildingsEnabled((enabled) => !enabled)}
                    className={`flex w-full items-center justify-between rounded-xl px-2 py-2 text-left text-sm font-semibold ${is3DModeEnabled
                      ? 'text-slate-700 hover:bg-slate-50'
                      : 'cursor-not-allowed text-slate-400 opacity-60'
                      }`}
                  >
                    <span>{language === 'zh' ? '3D 建築' : '3D buildings'}</span>
                    <span className={`relative h-5 w-9 rounded-full transition ${are3DBuildingsEnabled ? 'bg-emerald-600' : 'bg-slate-300'}`}>
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${are3DBuildingsEnabled ? 'left-[18px]' : 'left-0.5'}`} />
                    </span>
                  </button>
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>

        <div className="relative">
          <button
            type="button"
            aria-label={isWaypointAddMode
              ? (language === 'zh' ? '關閉新增航點模式' : 'Disable add waypoint mode')
              : (language === 'zh' ? '開啟新增航點模式' : 'Enable add waypoint mode')}
            title={isWaypointAddMode
              ? (language === 'zh' ? '關閉新增航點模式' : 'Disable add waypoint mode')
              : (language === 'zh' ? '開啟新增航點模式' : 'Enable add waypoint mode')}
            aria-pressed={isWaypointAddMode}
            onClick={() => {
              const shouldEnable = !isWaypointAddMode;
              if (shouldEnable) {
                closeMapPanels();
                if (isRouting) setIsRouting(false);
                clearSelectedPolygon();
                setHoveredSpeciesGrid(null);
                setIsWaypointAddMode(true);
              } else {
                cancelPendingWaypointClick();
                setIsWaypointAddMode(false);
              }
            }}
            className={isWaypointAddMode
              ? 'pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-emerald-600 bg-emerald-600 text-white shadow-lg ring-2 ring-emerald-500/30 transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500'
              : MAP_ICON_BUTTON_CLASS}
          >
            <MapPin className={`h-5 w-5 ${isWaypointAddMode ? 'text-white' : 'text-slate-700'}`} />
          </button>
        </div>
      </div>

      {/* 開啟實時定位後，於地圖下方中央顯示「路線追蹤」膠囊按鈕 */}
      <AnimatePresence>
        {(liveLocationCoordinates !== null || trailRecorder.state !== 'idle')
          && !playbackState
          && !isTrailPanelOpen && (
            <motion.button
              type="button"
              style={{
                transformOrigin: 'center bottom',
                ...(isElevationPanelVisible
                  ? { bottom: 'calc(var(--route-elevation-panel-top, 0px) + 0.75rem)' }
                  : {}),
              }}
              initial={{ opacity: 0, y: 6, scale: 0.88 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.22, delay: 0.1, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ opacity: 0, y: 6, scale: 0.88, transition: { duration: 0.14, ease: [0.4, 0, 1, 1] } }}
              onClick={() => {
                setIsTrailPanelOpen(true);
                if (trailRecorder.state === 'idle') {
                  void startTrailRecording();
                }
              }}
              className={`pointer-events-auto fixed left-1/2 z-[25] flex -translate-x-1/2 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-slate-200/90 bg-white/95 px-4 py-2 text-xs font-extrabold text-slate-900 shadow-xl shadow-slate-950/15 backdrop-blur-xl transition-[bottom,background-color,border-color,transform] duration-200 ease-out hover:border-rose-200 hover:bg-white active:scale-95 min-[1101px]:z-[19] ${isElevationPanelVisible
                ? ''
                : isLocationTracking && isMobileViewport
                  ? 'bottom-[calc(7.25rem+env(safe-area-inset-bottom))] min-[1101px]:bottom-5'
                  : 'bottom-[calc(3.75rem+env(safe-area-inset-bottom))] min-[1101px]:bottom-5'
                }`}
            >
              <span className="relative flex h-3 w-3 shrink-0 items-center justify-center">
                {trailRecorder.state === 'recording' && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                )}
                <span
                  className={`relative h-2.5 w-2.5 rounded-full ${trailRecorder.state === 'paused' ? 'bg-amber-500' : 'bg-rose-500'
                    }`}
                />
              </span>
              <span>{language === 'zh' ? '路線追蹤' : 'Track'}</span>
              {trailRecorder.state !== 'idle' && (
                <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold tabular-nums">
                  <span className="text-emerald-700">
                    {(trailRecorder.distanceMeters / 1000).toFixed(2)} km
                  </span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-slate-700">
                    {(() => {
                      const totalSec = Math.floor(Math.max(0, trailRecorder.elapsedMs) / 1000);
                      const hours = Math.floor(totalSec / 3600);
                      const minutes = Math.floor((totalSec % 3600) / 60);
                      const seconds = totalSec % 60;
                      return hours > 0
                        ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
                        : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
                    })()}
                  </span>
                </span>
              )}
            </motion.button>
          )}
      </AnimatePresence>

      {/* 路線追蹤控制面板（Desktop 浮動白色卡片 / Mobile 抽屜式 UI） */}
      <AnimatePresence>
        {isTrailPanelOpen && !playbackState && (
          <TrailRecorderCard
            language={language}
            isMobileViewport={isMobileViewport}
            isLocationTracking={isLocationTracking}
            recorder={trailRecorder}
            onCollapse={() => setIsTrailPanelOpen(false)}
            onStart={() => {
              void startTrailRecording();
            }}
            onPause={() => {
              void pauseTrailRecording();
            }}
            onResume={() => {
              void resumeTrailRecording();
            }}
            onStopAndSave={() => {
              void (async () => {
                const recorded = await stopTrailRecording({ requireMinPoints: true });
                if (recorded.saved && recorded.points.length > 1) {
                  setIsTrailPanelOpen(false);
                  importGpxTrack(
                    recorded.name,
                    trailPointsToCoordinates(recorded.points),
                    recorded.startedAt,
                    recorded.points,
                  );
                }
              })();
            }}
            onDiscard={() => {
              void (async () => {
                await stopTrailRecording({ requireMinPoints: false });
                setIsTrailPanelOpen(false);
              })();
            }}
            onRequestBackgroundPermission={() => {
              void requestTrailBackgroundPermission();
            }}
            onOpenBatterySettings={() => {
              void openTrailBatterySettings();
            }}
          />
        )}
      </AnimatePresence>

    </div>
  );
}
