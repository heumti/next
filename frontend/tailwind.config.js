/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    fontSize: {
      xs: ['0.9rem', { lineHeight: '1.3rem' }],
      sm: ['1.05rem', { lineHeight: '1.5rem' }],
      base: ['1.2rem', { lineHeight: '1.75rem' }],
      lg: ['1.35rem', { lineHeight: '1.9rem' }],
      xl: ['1.5rem', { lineHeight: '2.05rem' }],
      '2xl': ['1.8rem', { lineHeight: '2.35rem' }],
      '3xl': ['2.25rem', { lineHeight: '2.7rem' }],
      '4xl': ['2.7rem', { lineHeight: '3rem' }],
      '5xl': ['3.6rem', { lineHeight: '1' }],
    },
    extend: {},
  },
  plugins: [],
};
