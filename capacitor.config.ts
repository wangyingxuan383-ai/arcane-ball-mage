import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.astralpinball.chronicle',
  appName: '秘术弹珠法师',
  webDir: 'dist',
  backgroundColor: '#070913',
  plugins: {
    SystemBars: {
      insetsHandling: 'disable',
      hidden: true,
      style: 'DARK',
    },
  },
};

export default config;
