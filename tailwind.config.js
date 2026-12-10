/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Win11 Fluent 浅色系语义色
        aura: {
          bg: '#f3f3f3',
          surface: '#fbfbfb',
          card: '#ffffff',
          border: '#e5e5e5',
          hover: '#f0f0f0',
          active: '#e8f2fd',
          accent: '#0067c0',
          'accent-hover': '#1975c5',
          text: '#1a1a1a',
          'text-2': '#5c5c5c',
          'text-3': '#8a8a8a',
        },
      },
      borderRadius: {
        fluent: '8px',
        'fluent-lg': '12px',
      },
      fontFamily: {
        fluent: [
          '"Segoe UI Variable Display"',
          '"Segoe UI"',
          '"Microsoft YaHei UI"',
          'system-ui',
          'sans-serif',
        ],
      },
      boxShadow: {
        fluent: '0 1px 2px rgba(0,0,0,0.06), 0 2px 8px rgba(0,0,0,0.04)',
        'fluent-pop': '0 8px 24px rgba(0,0,0,0.14)',
      },
    },
  },
  plugins: [],
}
