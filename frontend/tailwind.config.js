/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        skybg: '#EAF3FF',
        brand: {
          blue: '#2558D9',
          blueHover: '#1E48B8',
          navy: '#0F214D',
          navyLight: '#17306B',
          amber: '#F59E0B',
          amberTile: '#FFB020',
          green: '#10B981',
          greenDark: '#059669',
        },
      },
      boxShadow: {
        card: '0 2px 12px -2px rgba(15, 33, 77, 0.06), 0 1px 3px rgba(15, 33, 77, 0.04)',
        amberGlow: '0 6px 18px -4px rgba(245, 158, 11, 0.45)',
        blueGlow: '0 6px 16px -4px rgba(37, 88, 217, 0.40)',
      },
    },
  },
  plugins: [],
};
