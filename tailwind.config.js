const marke = Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map(k => [k, `rgb(var(--c-indigo-${k}) / <alpha-value>)`])
);
const schrift = ['"Plus Jakarta Sans Variable"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'];

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // "indigo" ist das Violett der Marke, Werte stehen als CSS-Variablen in src/index.css.
      colors: {
        indigo: marke, blue: marke, violet: marke, purple: marke, // ein Violett statt vier Blautöne; echtes Blau: sky
        ink: '#14161c',      // dunkler Kopf und Fuß
        canvas: '#f0f1f5',   // Seitenhintergrund der App
      },
      fontFamily: {
        sans: schrift,
        app: schrift,
      },
    },
  },
  plugins: [],
}
