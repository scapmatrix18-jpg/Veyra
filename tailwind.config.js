/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#09070D',
        charcoal: '#14101B',
        blossom: '#FF7EB6',
        petal: '#FFB3D1',
        snow: '#F8FAFC',
        roseslate: '#B8AEBF',
      },
      fontFamily: {
        display: ['Syne', 'Inter', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      boxShadow: {
        blossom: '0 0 24px rgba(255, 126, 182, 0.45)',
        glass: '0 20px 50px rgba(0, 0, 0, 0.72)',
      },
    },
  },
  plugins: [],
};
