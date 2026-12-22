// Сборка стилей: npx tailwindcss@3.4.17 -c tailwind.config.js -i tailwind-input.css -o public/tailwind.css --minify
// Запускайте после того, как добавили на страницы новые классы Tailwind.
module.exports = {
  darkMode: 'class',
  content: ['./public/**/*.{html,js}'],
  theme: {
    extend: {
      colors: {
        gold: { DEFAULT: '#c5a059', light: '#e6ca85', dark: '#9a7b38', glow: '#d4af37' },
        vintage: { bg: '#0f0e0c', card: '#181613', sidebar: '#12100e', border: '#2a241c', paper: '#e8dfcc', paperDark: '#d9cdb4', paperText: '#2c2217' }
      },
      fontFamily: { serif: ['Cormorant Garamond', 'Georgia', 'serif'], cinzel: ['Cinzel', 'serif'], sans: ['Montserrat', 'sans-serif'] }
    }
  }
};
