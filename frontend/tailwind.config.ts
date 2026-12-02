import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        lab: {
          bg: "#F8FAFC",
          surface: "#FFFFFF",
          border: "#E2E8F0",
          ink: "#0F172A",
          muted: "#475569",
          accent: "#0F766E",
          accentSoft: "#CCFBF1",
          indigo: "#3730A3",
          indigoSoft: "#E0E7FF",
          amber: "#B45309",
          amberSoft: "#FEF3C7",
          rose: "#BE123C",
          roseSoft: "#FFE4E6",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "-apple-system", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
