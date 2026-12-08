/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        zinc: Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map(
          (shade) => [shade, `rgb(var(--zinc-${shade}) / <alpha-value>)`]
        )),
        workspace: 'var(--workspace)',
        toolbar: 'var(--toolbar)',
        files: 'var(--files)',
        assistant: 'var(--assistant)',
        sidebar: 'var(--sidebar)',
        editor: 'var(--editor)',
        foreground: 'var(--foreground)',
        inverse: 'var(--inverse)',
      },
    },
  },
  plugins: [],
}
