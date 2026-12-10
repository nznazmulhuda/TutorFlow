module.exports = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        flow: {
          bg: '#041514',
          raised: '#0D2120',
          primary: '#12E0B4',
          muted: '#103D35',
          line: '#1B3633',
          text: '#F6FAF9',
          secondary: '#A8BFBA',
          error: '#F88B95',
        },
      },
    },
  },
  plugins: [],
};
