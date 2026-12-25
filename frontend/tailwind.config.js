/** @type {import('tailwindcss').Config} */
const tok = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: tok('background'),
        surface: tok('surface'),
        field: tok('field'),
        border: tok('border'),
        ink: tok('ink'),
        'ink-muted': tok('ink-muted'),
        primary: { DEFAULT: tok('primary'), hover: tok('primary-hover') },
        accent: tok('accent'),
        success: tok('success'),
        warning: tok('warning'),
        danger: tok('danger'),
        sidebar: { DEFAULT: tok('sidebar'), hover: tok('sidebar-hover') },
        chart: { 1: tok('chart-1'), 2: tok('chart-2'), 3: tok('chart-3'), 4: tok('chart-4') },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Noto Sans', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgb(0 0 0 / 0.04), 0 4px 14px rgb(0 0 0 / 0.03)',
      },
    },
  },
  plugins: [],
};
