/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "-apple-system", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      keyframes: {
        wavePulse: {
          "0%, 100%": { transform: "scaleY(0.35)", opacity: "0.55" },
          "50%": { transform: "scaleY(1)", opacity: "1" },
        },
        qFlash: {
          "0%, 100%": { transform: "scale(1)", opacity: "1" },
          "50%": { transform: "scale(1.16)", opacity: "0.55" },
        },
      },
      animation: {
        "wave-pulse": "wavePulse 1s ease-in-out infinite",
        "q-flash": "qFlash 0.85s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
