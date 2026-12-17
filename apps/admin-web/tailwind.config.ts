import type { Config } from "tailwindcss";
import preset from "@gari-go/config/tailwind/preset";

export default {
  presets: [preset],
  content: ["./app/**/*.{ts,tsx}", "../../packages/ui-web/src/**/*.{ts,tsx}"],
} satisfies Config;
