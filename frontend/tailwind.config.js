/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#060c18',
          900: '#0b1426',
          850: '#0f1b33',
          800: '#13223e',
          700: '#1d3258',
          600: '#2a4575',
        },
        cloud: {
          400: '#38bdf8',
          500: '#0ea5e9',
          600: '#0284c7',
          blue: '#3b82f6',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        panel: '0 8px 30px -12px rgba(2, 6, 23, 0.7)',
      },
    },
  },
  plugins: [],
};
