import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#eef4ff", 100: "#dfe9ff", 200: "#c5d7ff", 300: "#a1bbff",
          400: "#8196fc", 500: "#6373f4", 600: "#4a50e8", 700: "#3d3ed0",
          800: "#3234a8", 900: "#2d3186", 950: "#1b1c50",
        },
      },
    },
  },
  plugins: [],
};
export default config;
