/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0B0F1A',
        flame: '#FF5A1F',
        lime: '#C6F432',
        sky: '#38BDF8',
      },
      fontFamily: {
        display: ['"Barlow Condensed"', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      backdropBlur: { glass: '24px' },
      keyframes: {
        pulseLive: { '0%,100%': { opacity: '1', transform: 'scale(1)' }, '50%': { opacity: '.4', transform: 'scale(1.6)' } },
        rise: { from: { opacity: '0', transform: 'translateY(12px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
      },
      animation: { live: 'pulseLive 1.6s ease-in-out infinite', rise: 'rise .45s ease-out both' },
    },
  },
  plugins: [],
}
