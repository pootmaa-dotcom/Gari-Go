import type { Config } from "tailwindcss";
import preset from "@gari-go/config/tailwind/preset";

export default {
  presets: [preset],
  // components/ belongs here too: without it, any class used only inside a
  // shared component (the nav row, for one) is never generated and the element
  // silently loses its layout.
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "../../packages/ui-web/src/**/*.{ts,tsx}"],
} satisfies Config;
