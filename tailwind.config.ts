import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-geist-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        accent: {
          50: "#f3edff",
          100: "#e2d4ff",
          500: "#6d28f5",
          600: "#580eeb",
          700: "#4308b8",
        },
        mint: {
          50: "#e6fff6",
          100: "#b8ffea",
          400: "#00fca8",
          500: "#00e096",
          600: "#00b87a",
        },
      },
      borderRadius: {
        xl: "0.875rem",
      },
    },
  },
  plugins: [],
};

export default config;
