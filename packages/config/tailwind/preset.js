/**
 * Shared Tailwind preset for the three web apps.
 * Brand: Gari Go orange, taken from the reference pages in the repo.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#fff7ed",
          100: "#ffedd5",
          200: "#fed7aa",
          300: "#fdba74",
          400: "#fb923c",
          500: "#f97316",
          600: "#ea580c",
          700: "#c2410c",
          800: "#9a3412",
          900: "#7c2d12",
        },
        sand: {
          50: "#fdfaf6",
          100: "#f7efe4",
          200: "#eddcc4",
          300: "#e0c49f",
          400: "#d3a771",
          500: "#c48b4c",
        },
        ink: {
          900: "#101828",
          700: "#344054",
          500: "#667085",
          300: "#d0d5dd",
          100: "#f2f4f7",
        },
        success: "#12b76a",
        danger: "#f04438",
      },
      fontFamily: {
        sans: ["Cairo", "Tajawal", "system-ui", "sans-serif"],
      },
      borderRadius: {
        xl: "0.9rem",
        "2xl": "1.25rem",
        "3xl": "1.75rem",
      },
      boxShadow: {
        card: "0 1px 2px rgba(16,24,40,0.06), 0 1px 3px rgba(16,24,40,0.1)",
        float: "0 -6px 24px rgba(16,24,40,0.12)",
      },
    },
  },
};
