import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        border: '#d7dde5',
        surface: '#f6f8fa',
        ink: '#17202a',
        muted: '#667085',
        accent: '#0f766e',
        danger: '#b42318',
        warning: '#b54708',
      },
      boxShadow: {
        soft: '0 1px 3px rgba(16, 24, 40, 0.08)',
      },
    },
  },
  plugins: [],
};

export default config;
