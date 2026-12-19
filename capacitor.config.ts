import type { CapacitorConfig } from '@capacitor/cli';

// 同步開發設定：
// - 預設連線至正式網站 https://hkbiodiversity.org
// - 若環境變數指定 CAP_SERVER_URL（例如 http://127.0.0.1:3000 搭配 adb reverse），
//   則自動切換為開發模式（啟用 cleartext HTTP 與 mixed content）
const DEFAULT_PROD_URL = 'https://hkbiodiversity.org';
const serverUrl = (process.env.CAP_SERVER_URL || DEFAULT_PROD_URL).replace(/\/+$/, '');
const isHttpDev = serverUrl.startsWith('http://');

const config: CapacitorConfig = {
  appId: 'org.hkbiodiversity.app',
  appName: 'HKBC',
  webDir: 'capacitor-www',
  server: {
    url: serverUrl,
    cleartext: isHttpDev,
    androidScheme: 'https',
    allowNavigation: ['hkbiodiversity.org', '*.hkbiodiversity.org'],
  },
  android: {
    allowMixedContent: isHttpDev,
    backgroundColor: '#083344',
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#083344',
    },
  },
};

export default config;
