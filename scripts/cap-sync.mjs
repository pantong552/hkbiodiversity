import { spawnSync } from 'node:child_process';

const mode = process.argv[2] || 'prod';
const customUrl = process.argv[3];

const serverUrl = customUrl
  || (mode === 'dev' ? 'http://127.0.0.1:3000' : 'https://hkbiodiversity.org');

console.log(`[cap-sync] 模式: ${mode} | 目標網址: ${serverUrl}`);

const result = spawnSync('npx', ['cap', 'sync', 'android'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    CAP_SERVER_URL: serverUrl,
  },
});

process.exit(result.status ?? 1);
