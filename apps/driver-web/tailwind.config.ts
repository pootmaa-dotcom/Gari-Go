import type { Config } from "tailwindcss";
import preset from "@gari-go/config/tailwind/preset";

export default {
  presets: [preset],
  // components/ belongs here too, for the same reason as the other apps: a
  // class used only inside a shared component is otherwise never generated.
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "../../packages/ui-web/src/**/*.{ts,tsx}"],
} satisfies Config;
