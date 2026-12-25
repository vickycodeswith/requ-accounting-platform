/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Deep teal — reads as financial software without the banking-blue cliché.
        brand: {
          50: '#eefbf6',
          100: '#d5f5e8',
          200: '#aeead4',
          300: '#78d9bb',
          400: '#42c09c',
          500: '#1fa583',
          600: '#12856b',
          700: '#106a57',
          800: '#105447',
          900: '#0f463c',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        // Figures line up column-to-column only in a tabular face.
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [],
};
