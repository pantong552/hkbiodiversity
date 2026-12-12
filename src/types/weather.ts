// 香港天文台公開 API 與 GIS 視覺化統一型別定義

export type WeatherLayerId =
  | 'temperature'
  | 'rainfall'
  | 'nowcast'
  | 'radar'
  | 'tideStations';

export type RadarRange = '064' | '128' | '256';

export interface WeatherLayerVisibility {
  temperature: boolean;
  rainfall: boolean;
  nowcast: boolean;
  radar: boolean;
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

export interface WeatherGeoJSONFeatureProperties {
  layerType: 'temperature' | 'rainfall' | 'tide';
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

export interface TideHourlyPoint {
  hour: number; // 0..24
  label: string;
  height: number; // 米（海圖基準面以上）
}

export interface TideExtremeEvent {
  type: 'high' | 'low';
  time: string;
  height: number;
}

export interface WeatherTideResponse {
  stationCode: string;
  stationNameTc: string;
  stationNameEn: string;
  date: string;
  fetchedAt: string;
  stale: boolean;
  unavailableReason?: string;
  hourly: TideHourlyPoint[];
  extremes: TideExtremeEvent[];
}

export interface SelectedWeatherFeature {
  layerType: 'temperature' | 'rainfall' | 'tide';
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
  coordinates: [number, number];
}
