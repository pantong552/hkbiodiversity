// 香港天文台公開 API 與 GIS 視覺化統一型別定義

export type WeatherLayerId =
  | 'temperature'
  | 'wind'
  | 'rainfall'
  | 'nowcast'
  | 'radar'
  | 'thunderstorm'
  | 'tideStations';

export type RadarRange = '064' | '128' | '256';

export interface WeatherLayerVisibility {
  temperature: boolean;
  wind: boolean;
  rainfall: boolean;
  nowcast: boolean;
  radar: boolean;
  thunderstorm: boolean;
  tideStations: boolean;
}

export interface WeatherMetadata {
  source: string;
  dataset: string;
  dataTime: string | null;
  fetchedAt: string;
  stale: boolean;
  attribution: string;
}

export interface WeatherWarningItem {
  code: string;
  subtype?: string;
  name: string;
  type?: string;
  actionCode: string;
  issueTime?: string;
  expireTime?: string;
  updateTime?: string;
  contents?: string[];
  severity: 'info' | 'advisory' | 'warning' | 'severe' | 'extreme';
}

export interface HeatStressWarning {
  warningLevel: 'AMBER' | 'RED' | 'BLACK' | string;
  actionCode: string;
  desc: string;
  effectiveTime?: string;
  issueTime?: string;
}

export interface SpecialWeatherTip {
  desc: string;
  updateTime?: string;
}

export interface TemperatureStationReading {
  stationKey: string;
  code: string;
  placeEn: string;
  placeTc: string;
  value: number;
  unit: string;
  maxTemp?: number | null;
  minTemp?: number | null;
  tempDiff24h?: number | null;
  rh?: number | null;
  windSpeed?: number | null;
  windGust?: number | null;
  pressure?: number | null;
  obsTime?: string | null;
  lon: number | null;
  lat: number | null;
  district?: string;
  coordQuality?: 'verified' | 'approx';
}

export interface DistrictRainfallReading {
  placeEn: string;
  placeTc: string;
  max: number | null;
  min: number | null;
  unit: string;
  maintenance: boolean;
}

export interface HourlyRainfallStationReading {
  stationKey: string;
  stationId: string;
  nameEn: string;
  nameTc: string;
  value: number | null; // "M" 正規化為 null
  unit: string;
  lon: number | null;
  lat: number | null;
  coordQuality?: 'verified' | 'approx';
}

export interface VisibilityReading {
  stationName: string;
  visibilityText: string;
  datetime: string;
}

export interface LightningRegionCount {
  region: string;
  cloudToGround: number;
  cloudToCloud: number;
  total: number;
}

export interface LocalForecastData {
  generalSituation: string;
  tcInfo: string;
  fireDangerWarning: string;
  forecastPeriod: string;
  forecastDesc: string;
  outlook: string;
  updateTime: string | null;
}

export interface NineDayForecastItem {
  forecastDate: string; // YYYYMMDD
  week: string;
  forecastWind: string;
  forecastWeather: string;
  minTemp: number | null;
  maxTemp: number | null;
  minRh: number | null;
  maxRh: number | null;
  forecastIcon: number | null;
  psr: string; // 顯著降雨概率等級
}

export interface NineDayForecastData {
  generalSituation: string;
  updateTime: string | null;
  seaTemp?: { place: string; value: number; unit: string; recordTime: string } | null;
  soilTemp?: { place: string; value: number; unit: string; depth?: string; recordTime: string }[];
  forecasts: NineDayForecastItem[];
}

export interface SunMoonTimes {
  date: string;
  sunrise: string | null;
  sunTransit: string | null;
  sunset: string | null;
  moonrise: string | null;
  moonTransit: string | null;
  moonset: string | null;
}

export interface WindStationReading {
  stationKey: string;
  code: string;
  placeEn: string;
  placeTc: string;
  windSpeed: number; // km/h (10-min mean)
  windDirection: number | null; // 0-360 degrees (direction wind blows FROM)
  windGust: number | null; // km/h
  obsTime?: string | null;
  lon: number;
  lat: number;
  district?: string;
  highland?: boolean;
}

export interface WeatherGeoJSONFeatureProperties {
  layerType: 'temperature' | 'wind' | 'rainfall' | 'tide';
  stationKey: string;
  code: string;
  nameTc: string;
  nameEn: string;
  value: number | null;
  unit: string;
  label: string;
  color: string;
  quality?: 'official' | 'provisional';
  coordQuality?: 'verified' | 'approx';
  extra?: string;
  obsTime?: string | null;
  maxTemp?: number | null;
  minTemp?: number | null;
  tempDiff24h?: number | null;
  rh?: number | null;
  windSpeed?: number | null;
  windGust?: number | null;
  windDirection?: number | null;
  highland?: boolean;
  pressure?: number | null;
}

export interface WeatherGeoJSONCollection {
  type: 'FeatureCollection';
  metadata: WeatherMetadata;
  features: {
    type: 'Feature';
    geometry: {
      type: 'Point';
      coordinates: [number, number];
    };
    properties: WeatherGeoJSONFeatureProperties;
  }[];
}

export interface WeatherOverviewResponse {
  language: 'zh' | 'en';
  fetchedAt: string;
  stale: boolean;
  attribution: string;
  current: {
    updateTime: string | null;
    icons: number[];
    hkoTemperature: number | null;
    minTemperature: number | null;
    maxTemperature: number | null;
    humidity: number | null;
    humidityPlace: string | null;
    uvIndex: {
      value: number;
      desc: string;
      place: string;
      recordTime: string | null;
    } | null;
    rainfallStartTime: string | null;
    rainfallEndTime: string | null;
    maxDistrictRainfall: number;
    warningMessages: string[];
    specialWxTips: string[];
    tcMessage: string[];
    temperatureStations: TemperatureStationReading[];
    districtRainfall: DistrictRainfallReading[];
  };
  warnings: WeatherWarningItem[];
  hsww: HeatStressWarning | null;
  swt: SpecialWeatherTip[];
  localForecast: LocalForecastData | null;
  nineDay: NineDayForecastData | null;
  hourlyRainfall: {
    obsTime: string | null;
    stations: HourlyRainfallStationReading[];
    maxRainfall: number;
    rainingCount: number;
  };
  wind: {
    obsTime: string | null;
    stations: WindStationReading[];
    maxWindSpeed: number;
    maxGust: number;
  };
  visibility: VisibilityReading[];
  lightning: {
    startTime: string | null;
    endTime: string | null;
    regions: LightningRegionCount[];
    totalCount: number;
  };
  sunMoon: SunMoonTimes | null;
  geojson: {
    temperature: WeatherGeoJSONCollection;
    rainfall: WeatherGeoJSONCollection;
    tideStations: WeatherGeoJSONCollection;
  };
}

export interface NowcastTimeStep {
  index: number;
  isoTime: string;
  label: string;
  featureCount: number;
}

export interface WeatherNowcastResponse {
  metadata: WeatherMetadata;
  timeSteps: NowcastTimeStep[];
  geojson: {
    type: 'FeatureCollection';
    features: {
      type: 'Feature';
      geometry: GeoJSON.Geometry;
      properties: {
        timeStep: number;
        isoTime: string;
        level: number;
        color: string;
        opacity: number;
      };
    }[];
  };
}

export interface RadarFrame {
  timestamp: string; // YYYYMMDDHHMMSS (HKT)
  label: string; // HH:MM
  fileName: string;
  imageUrl: string;
}

export interface WeatherRadarResponse {
  range: RadarRange;
  /** 請求的回溯時數（1–60 小時，預設 2 小時＝20 段） */
  hours?: number;
  metadata: WeatherMetadata;
  /** MapLibre image source 四角座標：[topLeft, topRight, bottomRight, bottomLeft] */
  coordinates: [
    [number, number],
    [number, number],
    [number, number],
    [number, number],
  ];
  frames: RadarFrame[];
}

export interface TideSeriesPoint {
  timestampMs: number;
  timeStr: string; // YYYY-MM-DD HH:mm (HKT)
  label: string; // HH:mm
  dayLabel: string; // MM/DD
  astro: number | null; // 天文潮汐 (m)
  observation: number | null; // 實時觀測潮位 (m)
  predicted: number | null; // 預測水位 (m)
  lowerBound: number | null; // 水位預測可能範圍下限 (m)
  upperBound: number | null; // 水位預測可能範圍上限 (m)
}

export interface TideExtremeEvent {
  type: 'high' | 'low';
  time: string; // HH:mm
  dateStr: string; // MM/DD
  timestampMs: number;
  height: number;
  source: 'observed' | 'predicted';
}

export interface TideStationLiveSummary {
  code: string;
  nameTc: string;
  nameEn: string;
  obsTime: string | null;
  height: number | null;
  maintenance: boolean;
}

export interface WeatherTideResponse {
  stationCode: string;
  stationNameTc: string;
  stationNameEn: string;
  date: string;
  fetchedAt: string;
  stale: boolean;
  unavailableReason?: string;
  latestObservation: {
    height: number | null;
    obsTime: string | null;
    maintenance: boolean;
    astroAtObs: number | null;
    surge: number | null; // 實時觀測 − 天文潮汐（正值代表增水）
    trend: 'rising' | 'falling' | 'steady';
  };
  series: TideSeriesPoint[];
  extremes: TideExtremeEvent[];
  allStations: TideStationLiveSummary[];
}

export interface TemperatureHistoryPoint {
  timestampMs: number;
  label: string; // HH:mm
  dayLabel: string; // MM/DD
  temp: number;
}

export interface WeatherTempHistoryResponse {
  stationCode: string;
  stationNameTc: string;
  stationNameEn: string;
  obsTime: string | null;
  fetchedAt: string;
  stale: boolean;
  latest: {
    temp: number | null;
    maxTemp: number | null;
    minTemp: number | null;
    tempDiff24h: number | null;
    rh: number | null;
    windSpeed: number | null;
    windGust: number | null;
    pressure: number | null;
  };
  series: TemperatureHistoryPoint[];
}

export interface WindHistoryPoint {
  timestampMs: number;
  label: string; // HH:mm
  dayLabel: string; // MM/DD
  windDirection: number | null;
  windSpeed: number;
}

export interface WeatherWindHistoryResponse {
  stationCode: string;
  stationNameTc: string;
  stationNameEn: string;
  highland: boolean;
  obsTime: string | null;
  fetchedAt: string;
  stale: boolean;
  latest: {
    windSpeed: number | null;
    windDirection: number | null;
    windGust: number | null;
  };
  series: WindHistoryPoint[];
}

export interface LightningTimeBucket {
  index: number; // 0 = 最舊（灰），5 = 最新（紅）
  timeRange: string; // 例如 "10:20-10:24"
  detectDate: string; // 例如 "13-Dec-2026"
  color: string;
  count: number;
}

export interface WeatherThunderstormResponse {
  fetchedAt: string;
  stale: boolean;
  warning: {
    inForce: boolean;
    issueTime: string | null; // YYYYMMDDHHmm (HKT)
    expiryTime: string | null; // YYYYMMDDHHmm (HKT)
    desc: string;
    gustForecast: string;
    activeAreaIds: string[];
    activeAreaNames: string[];
  };
  warningGeojson: {
    type: 'FeatureCollection';
    features: {
      type: 'Feature';
      geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
      properties: {
        id: string;
        nameTc: string;
        nameEn: string;
      };
    }[];
  };
  lightning: {
    detectDate: string | null;
    latestRange: string | null;
    totalCount: number;
    /** 香港境內範圍（22.12–22.58°N, 113.80–114.46°E）內的閃電次數 */
    hkCount: number;
    /** 所有閃電點位邊界框 [minLon, minLat, maxLon, maxLat]，用於一鍵縮放查看 */
    bounds: [number, number, number, number] | null;
    /** 依最新到最舊排序（與天文台左下角圖例順序一致：紅→橙→青→紫→深藍→灰） */
    buckets: LightningTimeBucket[];
    geojson: {
      type: 'FeatureCollection';
      features: {
        type: 'Feature';
        geometry: GeoJSON.Point;
        properties: {
          bucketIndex: number;
          timeRange: string;
          detectDate: string;
          color: string;
        };
      }[];
    };
  };
}

export interface WeatherRainfallMapResponse {
  obsTime: string | null;
  obsLabel: string | null; // HH:MM
  hasRain: boolean;
  imageUrl: string;
  coordinates: [
    [number, number],
    [number, number],
    [number, number],
    [number, number],
  ];
  fetchedAt: string;
  stale: boolean;
}

export interface SelectedWeatherFeature {
  layerType: 'temperature' | 'wind' | 'rainfall' | 'tide';
  stationKey: string;
  code: string;
  nameTc: string;
  nameEn: string;
  value: number | null;
  unit: string;
  label: string;
  color: string;
  quality?: 'official' | 'provisional';
  coordQuality?: 'verified' | 'approx';
  extra?: string;
  obsTime?: string | null;
  maxTemp?: number | null;
  minTemp?: number | null;
  tempDiff24h?: number | null;
  rh?: number | null;
  windSpeed?: number | null;
  windGust?: number | null;
  windDirection?: number | null;
  highland?: boolean;
  pressure?: number | null;
  coordinates: [number, number];
}
