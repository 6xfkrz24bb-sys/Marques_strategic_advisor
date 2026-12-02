import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          night: '#0C1220',
          panel: '#171E28',
          line: '#303845',
          ivory: '#F7F3EA',
          muted: '#AAAEB5',
          gold: '#CCAC6B',
          rim: '#8C7956',
          button: '#2A2824',
          'button-hover': '#353026'
        }
      },
      fontFamily: {
        sans: ['var(--font-jakarta)', 'Inter', 'system-ui', 'sans-serif']
      },
      boxShadow: {
        glow: '0 0 32px rgba(245, 158, 11, 0.12)'
      }
    }
  },
  plugins: []
};

export default config;
