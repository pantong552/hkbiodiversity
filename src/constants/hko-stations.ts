// 香港天文台站點主檔、天氣圖示對應、警告級別與固定物理色階
// 依據 hko-public-api-gis-guide.md §8、§3.1、§9.4 設計

export interface HkoStationRecord {
  stationKey: string;
  family: 'temp' | 'rain' | 'tide' | 'wind';
  code: string;
  nameEn: string;
  nameTc: string;
  aliases: string[];
  lon: number;
  lat: number;
  district?: string;
  highland?: boolean;
  coordQuality: 'verified' | 'approx';
}

/**
 * 39 個香港天文台自動氣象站主檔（對齊 AWSGIS irwip-station-config-aws.js 官方精確座標）
 * 主鍵格式：hko:temp:{code}
 */
export const HKO_TEMP_STATIONS: HkoStationRecord[] = [
  { stationKey: 'hko:temp:HKO', family: 'temp', code: 'HKO', nameEn: 'Hong Kong Observatory', nameTc: '香港天文台', aliases: ['HK Observatory', 'Hong Kong Observatory', '香港天文台', 'hkoc'], lon: 114.174297, lat: 22.301944, district: '油尖旺', coordQuality: 'verified' },
  { stationKey: 'hko:temp:KP', family: 'temp', code: 'KP', nameEn: "King's Park", nameTc: '京士柏', aliases: ["King's Park", '京士柏', 'kpc'], lon: 114.172878, lat: 22.311897, district: '油尖旺', coordQuality: 'verified' },
  { stationKey: 'hko:temp:HKS', family: 'temp', code: 'HKS', nameEn: 'Wong Chuk Hang', nameTc: '黃竹坑', aliases: ['Wong Chuk Hang', '黃竹坑'], lon: 114.173547, lat: 22.247836, district: '南區', coordQuality: 'verified' },
  { stationKey: 'hko:temp:TKL', family: 'temp', code: 'TKL', nameEn: 'Ta Kwu Ling', nameTc: '打鼓嶺', aliases: ['Ta Kwu Ling', '打鼓嶺'], lon: 114.156619, lat: 22.528544, district: '北區', coordQuality: 'verified' },
  { stationKey: 'hko:temp:LFS', family: 'temp', code: 'LFS', nameEn: 'Lau Fau Shan', nameTc: '流浮山', aliases: ['Lau Fau Shan', '流浮山'], lon: 113.983511, lat: 22.468925, district: '元朗', coordQuality: 'verified' },
  { stationKey: 'hko:temp:YCT', family: 'temp', code: 'YCT', nameEn: 'Tai Po', nameTc: '大埔', aliases: ['Tai Po', '大埔', 'TPO'], lon: 114.1771, lat: 22.44822, district: '大埔', coordQuality: 'verified' },
  { stationKey: 'hko:temp:SHA', family: 'temp', code: 'SHA', nameEn: 'Sha Tin', nameTc: '沙田', aliases: ['Sha Tin', '沙田'], lon: 114.209881, lat: 22.402478, district: '沙田', coordQuality: 'verified' },
  { stationKey: 'hko:temp:TU1', family: 'temp', code: 'TU1', nameEn: 'Tuen Mun', nameTc: '屯門', aliases: ['Tuen Mun', 'Tuen Mun Children and Juvenile Home', '屯門', '屯門兒童及青少年院'], lon: 113.964178, lat: 22.385906, district: '屯門', coordQuality: 'verified' },
  { stationKey: 'hko:temp:JKB', family: 'temp', code: 'JKB', nameEn: 'Tseung Kwan O', nameTc: '將軍澳', aliases: ['Tseung Kwan O', '將軍澳'], lon: 114.255631, lat: 22.315708, district: '西貢', coordQuality: 'verified' },
  { stationKey: 'hko:temp:SKG', family: 'temp', code: 'SKG', nameEn: 'Sai Kung', nameTc: '西貢', aliases: ['Sai Kung', '西貢'], lon: 114.274436, lat: 22.375575, district: '西貢', coordQuality: 'verified' },
  { stationKey: 'hko:temp:CCH', family: 'temp', code: 'CCH', nameEn: 'Cheung Chau', nameTc: '長洲', aliases: ['Cheung Chau', '長洲'], lon: 114.026669, lat: 22.201111, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:temp:HKA', family: 'temp', code: 'HKA', nameEn: 'Chek Lap Kok', nameTc: '赤鱲角', aliases: ['Chek Lap Kok', 'Hong Kong International Airport', '赤鱲角', '香港國際機場'], lon: 113.921989, lat: 22.30935, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:temp:TY1', family: 'temp', code: 'TY1', nameEn: 'Tsing Yi', nameTc: '青衣', aliases: ['Tsing Yi', 'New Tsing Yi Station', '青衣', '新青衣站'], lon: 114.110081, lat: 22.344256, district: '葵青', coordQuality: 'verified' },
  { stationKey: 'hko:temp:SEK', family: 'temp', code: 'SEK', nameEn: 'Shek Kong', nameTc: '石崗', aliases: ['Shek Kong', '石崗'], lon: 114.084642, lat: 22.436219, district: '元朗', coordQuality: 'verified' },
  { stationKey: 'hko:temp:TWN', family: 'temp', code: 'TWN', nameEn: 'Tsuen Wan Ho Koon', nameTc: '荃灣可觀', aliases: ['Tsuen Wan Ho Koon', 'Tsuen Wan', '荃灣可觀', '荃灣'], lon: 114.107817, lat: 22.383633, district: '荃灣', coordQuality: 'verified' },
  { stationKey: 'hko:temp:TW', family: 'temp', code: 'TW', nameEn: 'Tsuen Wan Shing Mun Valley', nameTc: '荃灣城門谷', aliases: ['Tsuen Wan Shing Mun Valley', '荃灣城門谷'], lon: 114.126664, lat: 22.375658, district: '荃灣', coordQuality: 'verified' },
  { stationKey: 'hko:temp:HKP', family: 'temp', code: 'HKP', nameEn: 'Hong Kong Park', nameTc: '香港公園', aliases: ['HK Park', 'Hong Kong Park', '香港公園'], lon: 114.162092, lat: 22.278211, district: '中西區', coordQuality: 'verified' },
  { stationKey: 'hko:temp:SKW', family: 'temp', code: 'SKW', nameEn: 'Shau Kei Wan', nameTc: '筲箕灣', aliases: ['Shau Kei Wan', '筲箕灣'], lon: 114.238839, lat: 22.281664, district: '東區', coordQuality: 'verified' },
  { stationKey: 'hko:temp:KLT', family: 'temp', code: 'KLT', nameEn: 'Kowloon City', nameTc: '九龍城', aliases: ['Kowloon City', '九龍城'], lon: 114.184717, lat: 22.335114, district: '九龍城', coordQuality: 'verified' },
  { stationKey: 'hko:temp:HPV', family: 'temp', code: 'HPV', nameEn: 'Happy Valley', nameTc: '跑馬地', aliases: ['Happy Valley', '跑馬地'], lon: 114.183575, lat: 22.270625, district: '灣仔', coordQuality: 'verified' },
  { stationKey: 'hko:temp:WTS', family: 'temp', code: 'WTS', nameEn: 'Wong Tai Sin', nameTc: '黃大仙', aliases: ['Wong Tai Sin', '黃大仙'], lon: 114.205347, lat: 22.339383, district: '黃大仙', coordQuality: 'verified' },
  { stationKey: 'hko:temp:STY', family: 'temp', code: 'STY', nameEn: 'Stanley', nameTc: '赤柱', aliases: ['Stanley', '赤柱'], lon: 114.218511, lat: 22.214083, district: '南區', coordQuality: 'verified' },
  { stationKey: 'hko:temp:KTG', family: 'temp', code: 'KTG', nameEn: 'Kwun Tong', nameTc: '觀塘', aliases: ['Kwun Tong', '觀塘'], lon: 114.224656, lat: 22.318647, district: '觀塘', coordQuality: 'verified' },
  { stationKey: 'hko:temp:SSP', family: 'temp', code: 'SSP', nameEn: 'Sham Shui Po', nameTc: '深水埗', aliases: ['Sham Shui Po', '深水埗'], lon: 114.136944, lat: 22.335833, district: '深水埗', coordQuality: 'verified' },
  { stationKey: 'hko:temp:SE1', family: 'temp', code: 'SE1', nameEn: 'Kai Tak Runway Park', nameTc: '啟德跑道公園', aliases: ['Kai Tak Runway Park', '啟德跑道公園'], lon: 114.217222, lat: 22.304722, district: '九龍城', coordQuality: 'verified' },
  { stationKey: 'hko:temp:YLP', family: 'temp', code: 'YLP', nameEn: 'Yuen Long Park', nameTc: '元朗公園', aliases: ['Yuen Long Park', '元朗公園'], lon: 114.0182, lat: 22.4408, district: '元朗', coordQuality: 'verified' },
  { stationKey: 'hko:temp:PLC', family: 'temp', code: 'PLC', nameEn: 'Tai Mei Tuk', nameTc: '大美督', aliases: ['Tai Mei Tuk', '大美督'], lon: 114.237586, lat: 22.475225, district: '大埔', coordQuality: 'verified' },
  { stationKey: 'hko:temp:WLP', family: 'temp', code: 'WLP', nameEn: 'Wetland Park', nameTc: '濕地公園', aliases: ['Wetland Park', '濕地公園'], lon: 114.008767, lat: 22.466508, district: '元朗', coordQuality: 'verified' },
  { stationKey: 'hko:temp:VP1', family: 'temp', code: 'VP1', nameEn: 'The Peak', nameTc: '山頂', aliases: ['The Peak', '山頂'], lon: 114.155103, lat: 22.264111, district: '中西區', coordQuality: 'verified' },
  { stationKey: 'hko:temp:TMS', family: 'temp', code: 'TMS', nameEn: 'Tai Mo Shan', nameTc: '大帽山', aliases: ['Tai Mo Shan', '大帽山'], lon: 114.124475, lat: 22.410436, district: '荃灣', coordQuality: 'verified' },
  { stationKey: 'hko:temp:NGP', family: 'temp', code: 'NGP', nameEn: 'Ngong Ping', nameTc: '昂坪', aliases: ['Ngong Ping', '昂坪'], lon: 113.912694, lat: 22.258533, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:temp:TC', family: 'temp', code: 'TC', nameEn: "Tate's Cairn", nameTc: '大老山', aliases: ["Tate's Cairn", '大老山'], lon: 114.217831, lat: 22.357769, district: '沙田', coordQuality: 'verified' },
  { stationKey: 'hko:temp:WGL', family: 'temp', code: 'WGL', nameEn: 'Waglan Island', nameTc: '橫瀾島', aliases: ['Waglan Island', '橫瀾島', 'wglc'], lon: 114.303353, lat: 22.182231, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:temp:PEN', family: 'temp', code: 'PEN', nameEn: 'Peng Chau', nameTc: '坪洲', aliases: ['Peng Chau', '坪洲'], lon: 114.043444, lat: 22.291231, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:temp:CWB', family: 'temp', code: 'CWB', nameEn: 'Clear Water Bay', nameTc: '清水灣', aliases: ['Clear Water Bay', '清水灣'], lon: 114.299769, lat: 22.263389, district: '西貢', coordQuality: 'verified' },
  { stationKey: 'hko:temp:KSC', family: 'temp', code: 'KSC', nameEn: 'Kau Sai Chau', nameTc: '滘西洲', aliases: ['Kau Sai Chau', '滘西洲'], lon: 114.312478, lat: 22.370283, district: '西貢', coordQuality: 'verified' },
  { stationKey: 'hko:temp:SSH', family: 'temp', code: 'SSH', nameEn: 'Sheung Shui', nameTc: '上水', aliases: ['Sheung Shui', '上水'], lon: 114.111097, lat: 22.501897, district: '北區', coordQuality: 'verified' },
  { stationKey: 'hko:temp:TYW', family: 'temp', code: 'TYW', nameEn: 'Pak Tam Chung', nameTc: '北潭涌', aliases: ['Pak Tam Chung', '北潭涌'], lon: 114.322992, lat: 22.402825, district: '西貢', coordQuality: 'verified' },
  { stationKey: 'hko:temp:TLS', family: 'temp', code: 'TLS', nameEn: 'Tai Lung', nameTc: '大隴', aliases: ['Tai Lung', '大隴'], lon: 114.117386, lat: 22.484808, district: '北區', coordQuality: 'verified' },
];

/**
 * 15 個香港天文台實時潮汐監測站主檔（對齊 realtide_coastal.js STN 官方座標）
 * 主鍵格式：hko:tide:{code}
 */
export const HKO_TIDE_STATIONS: HkoStationRecord[] = [
  { stationKey: 'hko:tide:QUB', family: 'tide', code: 'QUB', nameEn: 'Quarry Bay', nameTc: '鰂魚涌', aliases: ['Quarry Bay', '鰂魚涌'], lon: 114.213333, lat: 22.291111, district: '東區', coordQuality: 'verified' },
  { stationKey: 'hko:tide:TMW', family: 'tide', code: 'TMW', nameEn: 'Tai Miu Wan', nameTc: '大廟灣', aliases: ['Tai Miu Wan', '大廟灣'], lon: 114.288611, lat: 22.269722, district: '西貢', coordQuality: 'verified' },
  { stationKey: 'hko:tide:TPK', family: 'tide', code: 'TPK', nameEn: 'Tai Po Kau', nameTc: '大埔滘', aliases: ['Tai Po Kau', '大埔滘'], lon: 114.183889, lat: 22.442499, district: '大埔', coordQuality: 'verified' },
  { stationKey: 'hko:tide:TBT', family: 'tide', code: 'TBT', nameEn: 'Tsim Bei Tsui', nameTc: '尖鼻咀', aliases: ['Tsim Bei Tsui', '尖鼻咀'], lon: 114.013055, lat: 22.487222, district: '元朗', coordQuality: 'verified' },
  { stationKey: 'hko:tide:WAG', family: 'tide', code: 'WAG', nameEn: 'Waglan Island', nameTc: '橫瀾島', aliases: ['Waglan Island', '橫瀾島'], lon: 114.302777, lat: 22.183333, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:tide:CLK', family: 'tide', code: 'CLK', nameEn: 'Chek Lap Kok (E)', nameTc: '赤鱲角(東)', aliases: ['Chek Lap Kok', 'Chek Lap Kok (E)', '赤鱲角', '赤鱲角(東)'], lon: 113.945277, lat: 22.319999, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:tide:CLW', family: 'tide', code: 'CLW', nameEn: 'Chek Lap Kok (W)', nameTc: '赤鱲角(西)', aliases: ['Chek Lap Kok (W)', '赤鱲角(西)'], lon: 113.897000, lat: 22.304000, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:tide:KLW', family: 'tide', code: 'KLW', nameEn: 'Ko Lau Wan', nameTc: '高流灣', aliases: ['Ko Lau Wan', '高流灣'], lon: 114.360833, lat: 22.458611, district: '大埔', coordQuality: 'verified' },
  { stationKey: 'hko:tide:SKT', family: 'tide', code: 'SKT', nameEn: 'Sha Kiu Tau', nameTc: '沙橋頭', aliases: ['Sha Kiu Tau', '沙橋頭'], lon: 114.353000, lat: 22.348000, district: '西貢', coordQuality: 'verified' },
  { stationKey: 'hko:tide:KCT', family: 'tide', code: 'KCT', nameEn: 'Kwai Chung', nameTc: '葵涌', aliases: ['Kwai Chung', '葵涌'], lon: 114.122222, lat: 22.323611, district: '葵青', coordQuality: 'verified' },
  { stationKey: 'hko:tide:MWC', family: 'tide', code: 'MWC', nameEn: 'Ma Wan', nameTc: '馬灣', aliases: ['Ma Wan', '馬灣'], lon: 114.071388, lat: 22.363888, district: '荃灣', coordQuality: 'verified' },
  { stationKey: 'hko:tide:SPW', family: 'tide', code: 'SPW', nameEn: 'Shek Pik', nameTc: '石壁', aliases: ['Shek Pik', '石壁'], lon: 113.894444, lat: 22.220278, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:tide:CCH', family: 'tide', code: 'CCH', nameEn: 'Cheung Chau', nameTc: '長洲', aliases: ['Cheung Chau', '長洲'], lon: 114.023055, lat: 22.214444, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:tide:TAO', family: 'tide', code: 'TAO', nameEn: 'Tai O', nameTc: '大澳', aliases: ['Tai O', '大澳'], lon: 113.863778, lat: 22.253500, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:tide:PT1', family: 'tide', code: 'PT1', nameEn: 'Po Toi', nameTc: '蒲台', aliases: ['Po Toi', '蒲台'], lon: 114.253100, lat: 22.163300, district: '離島', coordQuality: 'verified' },
];

/**
 * 30 個香港天文台自動測風站主檔（對齊 AWSGIS irwip-station-config-aws.js 官方座標）
 * 主鍵格式：hko:wind:{code}；TC（大老山）與 NGP（昂坪）標記為海拔 500m 以上高地站
 */
export const HKO_WIND_STATIONS: HkoStationRecord[] = [
  { stationKey: 'hko:wind:SHA', family: 'wind', code: 'SHA', nameEn: 'Sha Tin', nameTc: '沙田', aliases: ['Sha Tin', '沙田'], lon: 114.209881, lat: 22.402478, district: '沙田', coordQuality: 'verified' },
  { stationKey: 'hko:wind:LFS', family: 'wind', code: 'LFS', nameEn: 'Lau Fau Shan', nameTc: '流浮山', aliases: ['Lau Fau Shan', '流浮山'], lon: 113.983511, lat: 22.468925, district: '元朗', coordQuality: 'verified' },
  { stationKey: 'hko:wind:TKL', family: 'wind', code: 'TKL', nameEn: 'Ta Kwu Ling', nameTc: '打鼓嶺', aliases: ['Ta Kwu Ling', '打鼓嶺'], lon: 114.156619, lat: 22.528544, district: '北區', coordQuality: 'verified' },
  { stationKey: 'hko:wind:TU1', family: 'wind', code: 'TU1', nameEn: 'Tuen Mun', nameTc: '屯門', aliases: ['Tuen Mun', '屯門'], lon: 113.976667, lat: 22.39056, district: '屯門', coordQuality: 'verified' },
  { stationKey: 'hko:wind:HKS', family: 'wind', code: 'HKS', nameEn: 'Wong Chuk Hang', nameTc: '黃竹坑', aliases: ['Wong Chuk Hang', '黃竹坑'], lon: 114.173547, lat: 22.247836, district: '南區', coordQuality: 'verified' },
  { stationKey: 'hko:wind:WGL', family: 'wind', code: 'WGL', nameEn: 'Waglan Island', nameTc: '橫瀾島', aliases: ['Waglan Island', '橫瀾島'], lon: 114.303353, lat: 22.182231, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:wind:GI', family: 'wind', code: 'GI', nameEn: 'Green Island', nameTc: '青洲', aliases: ['Green Island', '青洲'], lon: 114.112828, lat: 22.284992, district: '中西區', coordQuality: 'verified' },
  { stationKey: 'hko:wind:JKB', family: 'wind', code: 'JKB', nameEn: 'Tseung Kwan O', nameTc: '將軍澳', aliases: ['Tseung Kwan O', '將軍澳'], lon: 114.255631, lat: 22.315708, district: '西貢', coordQuality: 'verified' },
  { stationKey: 'hko:wind:CCB', family: 'wind', code: 'CCB', nameEn: 'Cheung Chau Beach', nameTc: '長洲泳灘', aliases: ['Cheung Chau Beach', '長洲泳灘'], lon: 114.029433, lat: 22.210858, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:wind:KP', family: 'wind', code: 'KP', nameEn: "King's Park", nameTc: '京士柏', aliases: ["King's Park", '京士柏'], lon: 114.172878, lat: 22.311897, district: '油尖旺', coordQuality: 'verified' },
  { stationKey: 'hko:wind:PLC', family: 'wind', code: 'PLC', nameEn: 'Tai Mei Tuk', nameTc: '大美督', aliases: ['Tai Mei Tuk', '大美督'], lon: 114.237586, lat: 22.475225, district: '大埔', coordQuality: 'verified' },
  { stationKey: 'hko:wind:SKG', family: 'wind', code: 'SKG', nameEn: 'Sai Kung', nameTc: '西貢', aliases: ['Sai Kung', '西貢'], lon: 114.274436, lat: 22.375575, district: '西貢', coordQuality: 'verified' },
  { stationKey: 'hko:wind:TME', family: 'wind', code: 'TME', nameEn: 'Tap Mun', nameTc: '塔門', aliases: ['Tap Mun', '塔門'], lon: 114.363056, lat: 22.468333, district: '大埔', coordQuality: 'verified' },
  { stationKey: 'hko:wind:SEK', family: 'wind', code: 'SEK', nameEn: 'Shek Kong', nameTc: '石崗', aliases: ['Shek Kong', '石崗'], lon: 114.084642, lat: 22.436219, district: '元朗', coordQuality: 'verified' },
  { stationKey: 'hko:wind:HKA', family: 'wind', code: 'HKA', nameEn: 'Chek Lap Kok', nameTc: '赤鱲角', aliases: ['Chek Lap Kok', '赤鱲角'], lon: 113.89775, lat: 22.327806, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:wind:TC', family: 'wind', code: 'TC', nameEn: "Tate's Cairn", nameTc: '大老山', aliases: ["Tate's Cairn", '大老山'], lon: 114.217831, lat: 22.357769, district: '沙田', highland: true, coordQuality: 'verified' },
  { stationKey: 'hko:wind:NGP', family: 'wind', code: 'NGP', nameEn: 'Ngong Ping', nameTc: '昂坪', aliases: ['Ngong Ping', '昂坪'], lon: 113.912694, lat: 22.258533, district: '離島', highland: true, coordQuality: 'verified' },
  { stationKey: 'hko:wind:PEN', family: 'wind', code: 'PEN', nameEn: 'Peng Chau', nameTc: '坪洲', aliases: ['Peng Chau', '坪洲'], lon: 114.043444, lat: 22.291231, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:wind:WLP', family: 'wind', code: 'WLP', nameEn: 'Wetland Park', nameTc: '濕地公園', aliases: ['Wetland Park', '濕地公園'], lon: 114.008767, lat: 22.466508, district: '元朗', coordQuality: 'verified' },
  { stationKey: 'hko:wind:STY', family: 'wind', code: 'STY', nameEn: 'Stanley', nameTc: '赤柱', aliases: ['Stanley', '赤柱'], lon: 114.211944, lat: 22.1975, district: '南區', coordQuality: 'verified' },
  { stationKey: 'hko:wind:TY1', family: 'wind', code: 'TY1', nameEn: 'Tsing Yi', nameTc: '青衣', aliases: ['Tsing Yi', '青衣'], lon: 114.086028, lat: 22.345278, district: '葵青', coordQuality: 'verified' },
  { stationKey: 'hko:wind:TPK', family: 'wind', code: 'TPK', nameEn: 'Tai Po Kau', nameTc: '大埔滘', aliases: ['Tai Po Kau', '大埔滘'], lon: 114.184031, lat: 22.442606, district: '大埔', coordQuality: 'verified' },
  { stationKey: 'hko:wind:SE', family: 'wind', code: 'SE', nameEn: 'Kai Tak', nameTc: '啟德', aliases: ['Kai Tak', '啟德'], lon: 114.213306, lat: 22.309647, district: '九龍城', coordQuality: 'verified' },
  { stationKey: 'hko:wind:SF', family: 'wind', code: 'SF', nameEn: 'Star Ferry', nameTc: '天星碼頭', aliases: ['Star Ferry', '天星碼頭'], lon: 114.16842, lat: 22.293008, district: '油尖旺', coordQuality: 'verified' },
  { stationKey: 'hko:wind:SC', family: 'wind', code: 'SC', nameEn: 'Sha Chau', nameTc: '沙洲', aliases: ['Sha Chau', '沙洲'], lon: 113.891061, lat: 22.345911, district: '屯門', coordQuality: 'verified' },
  { stationKey: 'hko:wind:CCH', family: 'wind', code: 'CCH', nameEn: 'Cheung Chau', nameTc: '長洲', aliases: ['Cheung Chau', '長洲'], lon: 114.026669, lat: 22.201111, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:wind:CP1', family: 'wind', code: 'CP1', nameEn: 'Central Pier', nameTc: '中環碼頭', aliases: ['Central Pier', '中環碼頭'], lon: 114.155833, lat: 22.288888, district: '中西區', coordQuality: 'verified' },
  { stationKey: 'hko:wind:HSS', family: 'wind', code: 'HSS', nameEn: 'Hong Kong Sea School', nameTc: '香港航海學校', aliases: ['Hong Kong Sea School', '香港航海學校'], lon: 114.21429, lat: 22.2183, district: '南區', coordQuality: 'verified' },
  { stationKey: 'hko:wind:LAM', family: 'wind', code: 'LAM', nameEn: 'Lamma Island', nameTc: '南丫島', aliases: ['Lamma Island', '南丫島'], lon: 114.108639, lat: 22.226228, district: '離島', coordQuality: 'verified' },
  { stationKey: 'hko:wind:NP', family: 'wind', code: 'NP', nameEn: 'North Point', nameTc: '北角', aliases: ['North Point', '北角'], lon: 114.199722, lat: 22.294444, district: '東區', coordQuality: 'verified' },
];

/**
 * 常用自動雨量站座標對照（供 hourlyRainfall.php 站點 join 使用）
 * 部分站點為分區代表座標，標記 coordQuality = 'approx'
 */
export const HKO_RAIN_STATION_COORDS: Record<
  string,
  { lon: number; lat: number; nameTc?: string; coordQuality: 'verified' | 'approx' }
> = {
  // 常見雨量站名稱／地區關鍵字（英文小寫正規化）
  'hong kong observatory': { lon: 114.1742, lat: 22.3019, coordQuality: 'verified' },
  "king's park": { lon: 114.1728, lat: 22.3119, coordQuality: 'verified' },
  'wong chuk hang': { lon: 114.1736, lat: 22.2478, coordQuality: 'verified' },
  'ta kwu ling': { lon: 114.1567, lat: 22.5286, coordQuality: 'verified' },
  'lau fau shan': { lon: 113.9836, lat: 22.4689, coordQuality: 'verified' },
  'tai po': { lon: 114.1789, lat: 22.4461, coordQuality: 'verified' },
  'tai po kau': { lon: 114.1844, lat: 22.4425, coordQuality: 'verified' },
  'sha tin': { lon: 114.2100, lat: 22.4025, coordQuality: 'verified' },
  'tuen mun': { lon: 113.9642, lat: 22.3858, coordQuality: 'verified' },
  'tseung kwan o': { lon: 114.2556, lat: 22.3158, coordQuality: 'verified' },
  'sai kung': { lon: 114.2744, lat: 22.3756, coordQuality: 'verified' },
  'cheung chau': { lon: 114.0267, lat: 22.2011, coordQuality: 'verified' },
  'chek lap kok': { lon: 113.9219, lat: 22.3094, coordQuality: 'verified' },
  'tsing yi': { lon: 114.1100, lat: 22.3442, coordQuality: 'verified' },
  'shek kong': { lon: 114.0847, lat: 22.4361, coordQuality: 'verified' },
  'tsuen wan': { lon: 114.1170, lat: 22.3756, coordQuality: 'approx' },
  'hong kong park': { lon: 114.1622, lat: 22.2783, coordQuality: 'verified' },
  'shau kei wan': { lon: 114.2361, lat: 22.2817, coordQuality: 'verified' },
  'kowloon city': { lon: 114.1847, lat: 22.3350, coordQuality: 'verified' },
  'happy valley': { lon: 114.1836, lat: 22.2706, coordQuality: 'verified' },
  'wong tai sin': { lon: 114.2053, lat: 22.3394, coordQuality: 'verified' },
  'stanley': { lon: 114.2186, lat: 22.2142, coordQuality: 'verified' },
  'kwun tong': { lon: 114.2247, lat: 22.3186, coordQuality: 'verified' },
  'sham shui po': { lon: 114.1369, lat: 22.3358, coordQuality: 'verified' },
  'kai tak': { lon: 114.2169, lat: 22.3097, coordQuality: 'approx' },
  'yuen long': { lon: 114.0222, lat: 22.4445, coordQuality: 'approx' },
  'tai mei tuk': { lon: 114.2375, lat: 22.4753, coordQuality: 'verified' },
  'wetland park': { lon: 114.0089, lat: 22.4667, coordQuality: 'verified' },
  'the peak': { lon: 114.1550, lat: 22.2642, coordQuality: 'verified' },
  'tai mo shan': { lon: 114.1244, lat: 22.4106, coordQuality: 'verified' },
  'ngong ping': { lon: 113.9128, lat: 22.2586, coordQuality: 'verified' },
  "tate's cairn": { lon: 114.2178, lat: 22.3578, coordQuality: 'verified' },
  'waglan island': { lon: 114.3033, lat: 22.1822, coordQuality: 'verified' },
  'peng chau': { lon: 114.0433, lat: 22.2911, coordQuality: 'verified' },
  'clear water bay': { lon: 114.2989, lat: 22.2889, coordQuality: 'verified' },
  'kau sai chau': { lon: 114.3125, lat: 22.3703, coordQuality: 'verified' },
  'sheung shui': { lon: 114.1292, lat: 22.5019, coordQuality: 'verified' },
  'pak tam chung': { lon: 114.3231, lat: 22.4028, coordQuality: 'verified' },
  'central': { lon: 114.1588, lat: 22.2819, coordQuality: 'approx' },
  'central & western': { lon: 114.1450, lat: 22.2820, coordQuality: 'approx' },
  'wan chai': { lon: 114.1745, lat: 22.2775, coordQuality: 'approx' },
  'eastern': { lon: 114.2250, lat: 22.2800, coordQuality: 'approx' },
  'southern': { lon: 114.1850, lat: 22.2380, coordQuality: 'approx' },
  'yau tsim mong': { lon: 114.1700, lat: 22.3130, coordQuality: 'approx' },
  'kwai tsing': { lon: 114.1260, lat: 22.3540, coordQuality: 'approx' },
  'north': { lon: 114.1480, lat: 22.5050, coordQuality: 'approx' },
  'islands': { lon: 113.9450, lat: 22.2610, coordQuality: 'approx' },
  'tai o': { lon: 113.8606, lat: 22.2550, coordQuality: 'verified' },
  'shek pik': { lon: 113.8944, lat: 22.2203, coordQuality: 'verified' },
  'fanling': { lon: 114.1390, lat: 22.4920, coordQuality: 'approx' },
  'sha tau kok': { lon: 114.2225, lat: 22.5464, coordQuality: 'approx' },
  'ma on shan': { lon: 114.2330, lat: 22.4240, coordQuality: 'approx' },
  'tin shui wai': { lon: 114.0020, lat: 22.4600, coordQuality: 'approx' },
  'tung chung': { lon: 113.9410, lat: 22.2890, coordQuality: 'approx' },
  'mui wo': { lon: 113.9990, lat: 22.2640, coordQuality: 'approx' },
  'lamma': { lon: 114.1150, lat: 22.2080, coordQuality: 'approx' },
  'chai wan': { lon: 114.2370, lat: 22.2640, coordQuality: 'approx' },
  'aberdeen': { lon: 114.1550, lat: 22.2480, coordQuality: 'approx' },
  'pok fu lam': { lon: 114.1350, lat: 22.2660, coordQuality: 'approx' },
  'mid-levels': { lon: 114.1500, lat: 22.2750, coordQuality: 'approx' },
  'causeway bay': { lon: 114.1850, lat: 22.2800, coordQuality: 'approx' },
  'north point': { lon: 114.2000, lat: 22.2910, coordQuality: 'approx' },
  'quarry bay': { lon: 114.2133, lat: 22.2911, coordQuality: 'verified' },
  'jordans valley': { lon: 114.2210, lat: 22.3310, coordQuality: 'approx' },
  'kowloon tong': { lon: 114.1780, lat: 22.3370, coordQuality: 'approx' },
  'tsim sha tsui': { lon: 114.1722, lat: 22.2988, coordQuality: 'approx' },
  'mong kok': { lon: 114.1694, lat: 22.3193, coordQuality: 'approx' },
  'cheung sha wan': { lon: 114.1550, lat: 22.3360, coordQuality: 'approx' },
  'kwai chung': { lon: 114.1290, lat: 22.3620, coordQuality: 'approx' },
  'tai wai': { lon: 114.1780, lat: 22.3730, coordQuality: 'approx' },
  'fo tan': { lon: 114.1980, lat: 22.3960, coordQuality: 'approx' },
  'tap mun': { lon: 114.3610, lat: 22.4720, coordQuality: 'approx' },
  'kat o': { lon: 114.2960, lat: 22.5480, coordQuality: 'approx' },
  'plover cove': { lon: 114.2520, lat: 22.4680, coordQuality: 'approx' },
  'high island': { lon: 114.3550, lat: 22.3750, coordQuality: 'approx' },
  'lam tsuen': { lon: 114.1420, lat: 22.4560, coordQuality: 'approx' },
  'pat heung': { lon: 114.0780, lat: 22.4310, coordQuality: 'approx' },
  'kam tin': { lon: 114.0640, lat: 22.4400, coordQuality: 'approx' },
  'san tin': { lon: 114.0750, lat: 22.5010, coordQuality: 'approx' },
  'tai lam': { lon: 114.0280, lat: 22.3840, coordQuality: 'approx' },
  'so kwun wat': { lon: 113.9970, lat: 22.3760, coordQuality: 'approx' },
  'castle peak': { lon: 113.9530, lat: 22.3880, coordQuality: 'approx' },
};

/**
 * 依站名比對溫度站主檔
 */
export function matchTempStation(placeEn: string): HkoStationRecord | null {
  const normalized = placeEn.trim().toLowerCase();
  for (const station of HKO_TEMP_STATIONS) {
    if (
      station.nameEn.toLowerCase() === normalized
      || station.aliases.some((alias) => alias.toLowerCase() === normalized)
    ) {
      return station;
    }
  }
  return null;
}

/**
 * 依自動雨量站英文名稱比對座標（先精確比對，再比對關鍵地區詞）
 */
export function matchRainStationCoords(
  stationNameEn: string,
): { lon: number; lat: number; coordQuality: 'verified' | 'approx' } | null {
  const normalized = stationNameEn.trim().toLowerCase();
  if (HKO_RAIN_STATION_COORDS[normalized]) {
    return HKO_RAIN_STATION_COORDS[normalized];
  }
  // 去掉括號後再比對
  const stripped = normalized.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (HKO_RAIN_STATION_COORDS[stripped]) {
    return HKO_RAIN_STATION_COORDS[stripped];
  }
  // 依關鍵詞長度由長到短比對，避免短詞誤中
  const keys = Object.keys(HKO_RAIN_STATION_COORDS).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    if (normalized.includes(key)) {
      return {
        lon: HKO_RAIN_STATION_COORDS[key].lon,
        lat: HKO_RAIN_STATION_COORDS[key].lat,
        coordQuality: 'approx',
      };
    }
  }
  return null;
}

/**
 * 固定物理溫度色階（°C）— 依據指南 §9.4 不動態拉伸
 */
export const TEMPERATURE_COLOR_STOPS: { min: number; label: string; color: string }[] = [
  { min: -Infinity, label: '≤12°C', color: '#2563EB' },
  { min: 12, label: '12–16°C', color: '#0EA5E9' },
  { min: 16, label: '16–20°C', color: '#10B981' },
  { min: 20, label: '20–24°C', color: '#84CC16' },
  { min: 24, label: '24–28°C', color: '#F59E0B' },
  { min: 28, label: '28–32°C', color: '#F97316' },
  { min: 32, label: '≥32°C', color: '#EF4444' },
];

export function getTemperatureColor(tempC: number | null): string {
  if (tempC === null || !Number.isFinite(tempC)) return '#94A3B8';
  if (tempC < 12) return '#2563EB';
  if (tempC < 16) return '#0EA5E9';
  if (tempC < 20) return '#10B981';
  if (tempC < 24) return '#84CC16';
  if (tempC < 28) return '#F59E0B';
  if (tempC < 32) return '#F97316';
  return '#EF4444';
}

/**
 * 固定風速分級色階（km/h，依香港天文台蒲福氏風級標準）
 */
export const WIND_SPEED_COLOR_STOPS: { label: string; color: string; zh: string; en: string }[] = [
  { label: '<20', color: '#334155', zh: '和緩', en: 'Gentle' },
  { label: '20–40', color: '#0284C7', zh: '清勁', en: 'Fresh' },
  { label: '41–62', color: '#2563EB', zh: '強風', en: 'Strong' },
  { label: '63–87', color: '#F97316', zh: '烈風', en: 'Gale' },
  { label: '88–117', color: '#EF4444', zh: '暴風', en: 'Storm' },
  { label: '≥118', color: '#9333EA', zh: '颶風', en: 'Hurricane' },
];

export function getWindSpeedColor(kmh: number | null): string {
  if (kmh === null || !Number.isFinite(kmh)) return '#94A3B8';
  if (kmh < 20) return '#334155';
  if (kmh < 41) return '#0284C7';
  if (kmh < 63) return '#2563EB';
  if (kmh < 88) return '#F97316';
  if (kmh < 118) return '#EF4444';
  return '#9333EA';
}

export function getWindForceLabel(kmh: number | null, language: 'zh' | 'en'): string {
  if (kmh === null || !Number.isFinite(kmh)) return language === 'zh' ? '無數據' : 'N/A';
  if (kmh < 2) return language === 'zh' ? '無風' : 'Calm';
  if (kmh < 12) return language === 'zh' ? '微風' : 'Light';
  if (kmh < 20) return language === 'zh' ? '和緩' : 'Gentle';
  if (kmh < 31) return language === 'zh' ? '清勁' : 'Moderate';
  if (kmh < 41) return language === 'zh' ? '清勁至強風' : 'Fresh';
  if (kmh < 63) return language === 'zh' ? '強風' : 'Strong';
  if (kmh < 88) return language === 'zh' ? '烈風' : 'Gale';
  if (kmh < 118) return language === 'zh' ? '暴風' : 'Storm';
  return language === 'zh' ? '颶風' : 'Hurricane';
}

const COMPASS_16_ZH = ['北', '北東北', '東北', '東東北', '東', '東東南', '東南', '南東南', '南', '南西南', '西南', '西西南', '西', '西西北', '西北', '北西北'];
const COMPASS_16_EN = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

export function formatWindDirection(deg: number | null | undefined, language: 'zh' | 'en'): string {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) {
    return language === 'zh' ? '無定風向' : 'Variable';
  }
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 22.5) % 16;
  return language === 'zh'
    ? `${COMPASS_16_ZH[idx]}風 (${Math.round(normalized)}°)`
    : `${COMPASS_16_EN[idx]} (${Math.round(normalized)}°)`;
}

/**
 * 固定物理雨量色階（mm/hr）— 依據指南 §9.4
 */
export const RAINFALL_COLOR_STOPS: { label: string; color: string }[] = [
  { label: '0 mm', color: '#94A3B8' },
  { label: '0.5–5', color: '#38BDF8' },
  { label: '5–15', color: '#0284C7' },
  { label: '15–30', color: '#FACC15' },
  { label: '30–50', color: '#F97316' },
  { label: '50–70', color: '#EF4444' },
  { label: '≥70', color: '#9333EA' },
];

export function getRainfallColor(mm: number | null): string {
  if (mm === null || !Number.isFinite(mm)) return '#CBD5E1';
  if (mm <= 0) return '#94A3B8';
  if (mm < 5) return '#38BDF8';
  if (mm < 15) return '#0284C7';
  if (mm < 30) return '#FACC15';
  if (mm < 50) return '#F97316';
  if (mm < 70) return '#EF4444';
  return '#9333EA';
}

/**
 * ARWF 臨近預報分級色階（注意：level 是分級代碼，非 mm 數值）
 */
export const NOWCAST_LEVEL_STOPS: { level: number; zh: string; en: string; color: string }[] = [
  { level: 1, zh: '1 級（微雨）', en: 'Level 1 (Light)', color: '#38BDF8' },
  { level: 2, zh: '2 級（中雨）', en: 'Level 2 (Moderate)', color: '#2563EB' },
  { level: 3, zh: '3 級（大雨）', en: 'Level 3 (Heavy)', color: '#7C3AED' },
];

/**
 * 紫外線指數色階
 */
export function getUvLevelMeta(uv: number): { zh: string; en: string; color: string; bgClass: string } {
  if (uv <= 2) return { zh: '低', en: 'Low', color: '#10B981', bgClass: 'bg-emerald-500' };
  if (uv <= 5) return { zh: '中', en: 'Moderate', color: '#F59E0B', bgClass: 'bg-amber-400' };
  if (uv <= 7) return { zh: '高', en: 'High', color: '#F97316', bgClass: 'bg-orange-500' };
  if (uv <= 10) return { zh: '甚高', en: 'Very High', color: '#EF4444', bgClass: 'bg-red-500' };
  return { zh: '極高', en: 'Extreme', color: '#9333EA', bgClass: 'bg-purple-600' };
}

/**
 * 天文台天氣圖示代號（50–93）對應語意與視覺分類
 * 嚴格對照官方圖示表，不以數值大小推測
 */
export type WeatherIconCategory =
  | 'sunny'
  | 'partly-cloudy'
  | 'cloudy'
  | 'rain'
  | 'heavy-rain'
  | 'thunder'
  | 'windy'
  | 'fog'
  | 'hot'
  | 'cold'
  | 'night-clear'
  | 'night-cloudy';

export function getHkoWeatherIconInfo(code: number | null | undefined): {
  category: WeatherIconCategory;
  zh: string;
  en: string;
} {
  switch (code) {
    case 50:
      return { category: 'sunny', zh: '陽光充沛', en: 'Sunny' };
    case 51:
      return { category: 'partly-cloudy', zh: '間有陽光', en: 'Sunny Periods' };
    case 52:
      return { category: 'partly-cloudy', zh: '短暫陽光', en: 'Sunny Intervals' };
    case 53:
      return { category: 'rain', zh: '間有陽光幾陣驟雨', en: 'Sunny Periods with A Few Showers' };
    case 54:
      return { category: 'rain', zh: '短暫陽光有驟雨', en: 'Sunny Intervals with Showers' };
    case 60:
      return { category: 'cloudy', zh: '多雲', en: 'Cloudy' };
    case 61:
      return { category: 'cloudy', zh: '密雲', en: 'Overcast' };
    case 62:
      return { category: 'rain', zh: '微雨', en: 'Light Rain' };
    case 63:
      return { category: 'rain', zh: '雨', en: 'Rain' };
    case 64:
      return { category: 'heavy-rain', zh: '大雨', en: 'Heavy Rain' };
    case 65:
      return { category: 'thunder', zh: '雷暴', en: 'Thunderstorms' };
    case 70:
    case 71:
    case 72:
    case 73:
    case 74:
    case 75:
      return { category: 'night-clear', zh: '天色良好', en: 'Fine (Night)' };
    case 76:
      return { category: 'night-cloudy', zh: '大致多雲', en: 'Mainly Cloudy (Night)' };
    case 77:
      return { category: 'night-clear', zh: '天色大致良好', en: 'Mainly Fine (Night)' };
    case 80:
      return { category: 'windy', zh: '大風', en: 'Windy' };
    case 81:
      return { category: 'sunny', zh: '乾燥', en: 'Dry' };
    case 82:
      return { category: 'cloudy', zh: '潮濕', en: 'Humid' };
    case 83:
      return { category: 'fog', zh: '霧', en: 'Fog' };
    case 84:
      return { category: 'fog', zh: '薄霧', en: 'Mist' };
    case 85:
      return { category: 'fog', zh: '煙霞', en: 'Haze' };
    case 90:
      return { category: 'hot', zh: '熱', en: 'Hot' };
    case 91:
      return { category: 'hot', zh: '暖', en: 'Warm' };
    case 92:
      return { category: 'cold', zh: '涼', en: 'Cool' };
    case 93:
      return { category: 'cold', zh: '冷', en: 'Cold' };
    default:
      return { category: 'partly-cloudy', zh: '多雲', en: 'Partly Cloudy' };
  }
}

/**
 * 判斷天氣警告嚴重程度，用於視覺分級配色
 */
export function getWarningSeverity(
  code: string,
  subtype?: string,
): 'info' | 'advisory' | 'warning' | 'severe' | 'extreme' {
  const key = (subtype || code).toUpperCase();
  if (key === 'WRAINB' || key === 'TC9' || key === 'TC10' || key === 'WTMW') return 'extreme';
  if (key === 'WRAINR' || key.startsWith('TC8') || key === 'WFIRER' || key === 'WL') return 'severe';
  if (key === 'WRAINA' || key === 'TC3' || key === 'WFIREY' || key === 'WFNTSA' || key === 'WTS' || key === 'WTCPRE8') return 'warning';
  if (key === 'WHOT' || key === 'WCOLD' || key === 'TC1' || key === 'WMSGNL' || key === 'WFROST') return 'advisory';
  return 'info';
}

/**
 * 香港天文台各類天氣警告官方圖示（已最佳化為 72x72 小型 WebP，存於 public/images/hko-warnings/）
 */
const HKO_WARNING_ICON_MAP: Record<string, string> = {
  // 熱帶氣旋警告信號
  TC1: '/images/hko-warnings/tc1.webp',
  TC3: '/images/hko-warnings/tc3.webp',
  TC8NE: '/images/hko-warnings/tc08ne.webp',
  TC8NW: '/images/hko-warnings/tc08nw.webp',
  TC8SE: '/images/hko-warnings/tc08se.webp',
  TC8SW: '/images/hko-warnings/tc08sw.webp',
  TC9: '/images/hko-warnings/tc09.webp',
  TC10: '/images/hko-warnings/tc10.webp',
  // 暴雨警告信號
  WRAINA: '/images/hko-warnings/rainamber.webp',
  WRAINR: '/images/hko-warnings/rainred.webp',
  WRAINB: '/images/hko-warnings/rainblack.webp',
  // 火災危險警告
  WFIREY: '/images/hko-warnings/fireyellow.webp',
  WFIRER: '/images/hko-warnings/firered.webp',
  // 其他天氣警告
  WTS: '/images/hko-warnings/ts.webp',
  WFNTSA: '/images/hko-warnings/northflood.webp',
  WL: '/images/hko-warnings/ls.webp',
  WMSGNL: '/images/hko-warnings/sms.webp',
  WFROST: '/images/hko-warnings/frost.webp',
  WCOLD: '/images/hko-warnings/cold.webp',
  WHOT: '/images/hko-warnings/hot.webp',
  WTMW: '/images/hko-warnings/tsunami.webp',
};

/**
 * 依據天文台 warnsum / warningInfo 的 code、subtype、type 或名稱回傳對應本地 WebP 圖示路徑
 */
export function getHkoWarningIconPath(
  code?: string | null,
  subtype?: string | null,
  type?: string | null,
  name?: string | null,
): string | null {
  const sub = (subtype ?? '').trim().toUpperCase();
  if (sub && HKO_WARNING_ICON_MAP[sub]) return HKO_WARNING_ICON_MAP[sub];

  const main = (code ?? '').trim().toUpperCase();
  if (main && HKO_WARNING_ICON_MAP[main]) return HKO_WARNING_ICON_MAP[main];

  // 若子代碼缺失，透過 type 與中英文名稱輔助匹配
  const text = `${type ?? ''} ${name ?? ''}`.toLowerCase();
  if (main === 'WFIRE' || text.includes('火災') || text.includes('fire')) {
    if (text.includes('紅') || text.includes('red')) return HKO_WARNING_ICON_MAP.WFIRER;
    return HKO_WARNING_ICON_MAP.WFIREY;
  }
  if (main === 'WRAIN' || text.includes('暴雨') || text.includes('rainstorm')) {
    if (text.includes('黑') || text.includes('black')) return HKO_WARNING_ICON_MAP.WRAINB;
    if (text.includes('紅') || text.includes('red')) return HKO_WARNING_ICON_MAP.WRAINR;
    return HKO_WARNING_ICON_MAP.WRAINA;
  }
  if (main === 'WTCSGNL' || text.includes('號') || text.includes('signal')) {
    if (text.includes('十') || text.includes('10')) return HKO_WARNING_ICON_MAP.TC10;
    if (text.includes('九') || text.includes('9')) return HKO_WARNING_ICON_MAP.TC9;
    if (text.includes('八') || text.includes('8')) {
      if (text.includes('東北') || text.includes('northeast')) return HKO_WARNING_ICON_MAP.TC8NE;
      if (text.includes('西北') || text.includes('northwest')) return HKO_WARNING_ICON_MAP.TC8NW;
      if (text.includes('東南') || text.includes('southeast')) return HKO_WARNING_ICON_MAP.TC8SE;
      if (text.includes('西南') || text.includes('southwest')) return HKO_WARNING_ICON_MAP.TC8SW;
      return HKO_WARNING_ICON_MAP.TC8NE;
    }
    if (text.includes('三') || text.includes('3')) return HKO_WARNING_ICON_MAP.TC3;
    if (text.includes('一') || text.includes('1')) return HKO_WARNING_ICON_MAP.TC1;
  }
  return null;
}
