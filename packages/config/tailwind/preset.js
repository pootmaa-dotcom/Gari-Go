/**
 * Shared Tailwind preset for the four web apps.
 *
 * The colours come from his own design pages (design-reference/), which are the
 * source of the brand identity. Read from those pages, the roles are:
 *
 *   page background   slate-50      #f8fafc
 *   surface           white
 *   dark surface      brand-dark    #0A1628   (headers, hero, footer)
 *   raised on dark    slate-800     #1e293b   (inputs on a dark panel)
 *   primary action    amber-500     #f59e0b   ALWAYS with near-black text
 *   primary hover     amber-400     #fbbf24
 *   accent            teal-600/700  #0d9488 / #0f766e  (secondary actions, accent text)
 *   text              slate-950/900 headings, slate-700 body, slate-500 muted
 *   borders           slate-200 / slate-300, white/10-15 on dark
 *   font              Cairo 400-900
 *
 * Two rules follow from that and are not negotiable: gold is a fill, never
 * small text on white (it does not carry enough contrast); and anything sitting
 * on gold is near-black, never white.
 *
 * Every token lives here, so a palette change is this file and nothing else.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        // his gold: fills, primary buttons, active states. Text on it is ink-900.
        brand: {
          50: "#fffbeb",
          100: "#fef3c7",
          200: "#fde68a",
          300: "#fcd34d",
          400: "#fbbf24",
          500: "#f59e0b",
          600: "#f59e0b",
          700: "#d97706",
          800: "#b45309",
          900: "#78350f",
          // the two he defines by name in his pages
          dark: "#0A1628",
          navy: "#112240",
          cream: "#FFFBEB",
        },
        // his teal: accent text and secondary actions on light surfaces
        accent: {
          50: "#f0fdfa",
          100: "#ccfbf1",
          200: "#99f6e4",
          300: "#5eead4",
          400: "#2dd4bf",
          500: "#14b8a6",
          600: "#0d9488",
          700: "#0f766e",
          800: "#115e59",
          900: "#134e4a",
        },
        // slate, as his pages use it: text, borders, dark surfaces
        ink: {
          950: "#020617",
          900: "#0f172a",
          800: "#1e293b",
          700: "#334155",
          600: "#475569",
          500: "#64748b",
          400: "#94a3b8",
          300: "#cbd5e1",
          200: "#e2e8f0",
          100: "#f1f5f9",
          50: "#f8fafc",
        },
        // the warm light tint his cards and totals sit on
        sand: {
          50: "#fffdf7",
          100: "#fef8ec",
          200: "#fbeed3",
          300: "#f5e0b4",
          400: "#e8c98c",
          500: "#d4a95f",
        },
        // his success colour is the same teal he uses for accent, not a green
        success: "#0d9488",
        danger: "#f04438",
      },
      fontFamily: {
        // his pages load Cairo at 400,600,700,800,900
        sans: ["Cairo", "Tajawal", "system-ui", "sans-serif"],
      },
      borderRadius: {
        xl: "0.9rem",
        "2xl": "1.25rem",
        "3xl": "1.75rem",
      },
      boxShadow: {
        card: "0 1px 2px rgba(15,23,42,0.06), 0 1px 3px rgba(15,23,42,0.1)",
        float: "0 -6px 24px rgba(15,23,42,0.12)",
      },
    },
  },
};
