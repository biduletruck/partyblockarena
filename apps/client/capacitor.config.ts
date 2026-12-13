import type { CapacitorConfig } from '@capacitor/cli';

const liveReload = process.env.CAP_LIVE_RELOAD === '1';
const prodHttpsApi = (process.env.VITE_API_URL ?? '').startsWith('https://');

const config: CapacitorConfig = {
  appId: 'com.ycdesign.partyblockarena',
  appName: 'Party Block Arena',
  webDir: 'dist',
  backgroundColor: '#0f172a',
  android: {
    backgroundColor: '#0f172a',
    allowMixedContent: !prodHttpsApi,
  },
  // Live reload on a physical device: CAP_LIVE_RELOAD=1 CAP_SERVER_URL=http://192.168.x.x:5173 npm run cap:sync
  server: liveReload
    ? {
        url: process.env.CAP_SERVER_URL ?? 'http://192.168.1.50:5173',
        cleartext: true,
      }
    : prodHttpsApi
      ? undefined
      : {
          androidScheme: 'http',
          cleartext: true,
        },
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      backgroundColor: '#0f172a',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#0f172a',
    },
  },
};

export default config;
