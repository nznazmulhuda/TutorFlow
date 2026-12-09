module.exports = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        flow: {
          bg: '#061312',
          raised: '#122724',
          primary: '#19D9B1',
          muted: '#103D35',
          line: '#1C3530',
          text: '#F2F8F6',
          secondary: '#A0B8B2',
          error: '#F88B95',
        },
      },
    },
  },
  plugins: [],
};
