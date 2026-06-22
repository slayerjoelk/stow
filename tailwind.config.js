/** @type {import('tailwindcss').Config} */
const { buildTailwindExtension } = require("./lib/design-system");
const ds = buildTailwindExtension("finance");
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        ...ds.colors,
        primary: "#eac962",
        dark: "#102129",
        card: "#274d66",
      },
      fontFamily: ds.fontFamily,
      fontSize: ds.fontSize,
      spacing: ds.spacing,
      borderRadius: ds.borderRadius,
      boxShadow: ds.boxShadow,
    },
  },
  plugins: [],
};
