/**
 * Shared Tailwind preset for the three web apps.
 * Brand tokens live here so customer, merchant and admin stay consistent.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef7ff',
          100: '#d9edff',
          200: '#bce0ff',
          300: '#8ecdff',
          400: '#59b0ff',
          500: '#338ef7',
          600: '#1f6fe0',
          700: '#1a58b5',
          800: '#1b4a90',
          900: '#1b4076',
        },
        sand: {
          50: '#fbf7f0',
          100: '#f5ecdc',
          200: '#e9d7b8',
          300: '#dcbd8d',
          400: '#cf9f62',
          500: '#c48743',
        },
        ink: {
          900: '#0f172a',
          700: '#334155',
          500: '#64748b',
          300: '#cbd5e1',
          100: '#f1f5f9',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        xl: '0.9rem',
        '2xl': '1.25rem',
      },
    },
  },
};
