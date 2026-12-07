import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.muslimtube.admin',
  appName: 'MuslimTube Admin',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    allowNavigation: [
      '*.muslimtube.app',
      '*.vercel.app',
      'accounts.google.com',
      '*.firebaseapp.com',
    ],
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#FFFFFF',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#FFFFFF',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      overlaysWebView: true,
      style: 'LIGHT',
      backgroundColor: '#FFFFFF',
    },
  },
};

export default config;
