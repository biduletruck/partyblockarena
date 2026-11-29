import type { CapacitorConfig } from '@capacitor/cli';

const liveReload = process.env.CAP_LIVE_RELOAD === '1';

const config: CapacitorConfig = {
  appId: 'com.ycdesign.blockparty',
  appName: 'Block Party',
  webDir: 'dist',
  backgroundColor: '#0f172a',
  android: {
    backgroundColor: '#0f172a',
    allowMixedContent: false,
  },
  // Live reload on a physical device: CAP_LIVE_RELOAD=1 CAP_SERVER_URL=http://192.168.x.x:5173 npm run cap:sync
  server: liveReload
    ? {
        url: process.env.CAP_SERVER_URL ?? 'http://192.168.1.50:5173',
        cleartext: true,
      }
    : undefined,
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
