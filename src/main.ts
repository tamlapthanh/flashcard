import './icons/mdi.css'; // only the icons in use: `npm run icons` after adding one
import { createApp } from 'vue';
import { createVuetify } from 'vuetify';
import 'vuetify/styles';
import App from './App.vue';
import { installTooltips } from './lib/tooltip';
import { router } from './router';
import { startSettingsSync } from './settingsSync';
import './style.css';
import './quiz.css';

/*
 * Fresh green theme: leaf-green buttons, deep forest-green panels, gold/orange accents, white rounded cards on a soft
 * green gradient. The gradient itself lives in style.css; `background` here is the fallback colour.
 */
const vuetify = createVuetify({
  icons: { defaultSet: 'mdi' },
  theme: {
    defaultTheme: 'light',
    themes: {
      light: {
        dark: false,
        colors: {
          background: '#EAF6D3',
          surface: '#FFFFFF',
          'surface-variant': '#DCEFC0',
          primary: '#5DB82F', // leaf green: main buttons
          'on-primary': '#1C2E1D', // dark ink: white on this green is only 2.5:1
          secondary: '#1F4D24', // forest green: dark panels
          success: '#3E9F2F',
          warning: '#F5A623', // orange / gold
          error: '#E5533D',
          info: '#3DA5D9',
          teal: '#2BB3A3',
          pink: '#E56B9B',
          // The decks every user gets by default (admin accent): kept apart from primary so a default deck and a deck
          // granted to one person do not look the same.
          defaultdeck: '#8e4ec6',
          'on-defaultdeck': '#FFFFFF'
        }
      },
      dark: {
        dark: true,
        colors: {
          // Midnight Teal: a dark teal page, content cards a step lighter, the kanji panel lighter still; mint accents.
          background: '#101F20',
          surface: '#172D2D',
          'surface-variant': '#1C3532',
          primary: '#79C99E',
          'on-primary': '#10201F', // white on the mint is only 1.97:1
          secondary: '#9DBDB1', // only colours icons (Example, Notes, Theme): the dark panel green was invisible on the cards
          success: '#79C99E',
          warning: '#FFC247',
          error: '#FF7A66',
          info: '#6CC3EE',
          teal: '#55D6C6',
          pink: '#F58FB7',
          defaultdeck: '#C9A6EE',
          'on-defaultdeck': '#10201F'
        }
      },
      // A second light theme: the Soft Mint palette (the same layout, softer greens).
      'soft-mint': {
        dark: false,
        colors: {
          background: '#F2F8F2',
          surface: '#FFFFFF',
          'surface-variant': '#E5F1E7',
          primary: '#397D58',
          'on-primary': '#FFFFFF',
          secondary: '#568D6A',
          success: '#397D58',
          warning: '#F5A623',
          error: '#E5533D',
          info: '#3DA5D9',
          teal: '#2BB3A3',
          pink: '#E56B9B',
          defaultdeck: '#8e4ec6',
          'on-defaultdeck': '#FFFFFF'
        }
      },
      // A third light theme: Ocean Blue (blue page, white cards, blue accents, the kanji still coral).
      'ocean-blue': {
        dark: false,
        colors: {
          background: '#F2F7FC',
          surface: '#FFFFFF',
          'surface-variant': '#E2EDF9',
          primary: '#285B91',
          'on-primary': '#FFFFFF',
          secondary: '#527FAE',
          success: '#3E9F2F',
          warning: '#F5A623',
          error: '#E5533D',
          info: '#3DA5D9',
          teal: '#168FAE',
          pink: '#E56B9B',
          defaultdeck: '#8e4ec6',
          'on-defaultdeck': '#FFFFFF'
        }
      }
    }
  },
  defaults: {
    VBtn: { rounded: 'pill' },
    VCard: { rounded: 'xl' },
    VChip: { rounded: 'pill' }
  }
});

createApp(App).use(vuetify).use(router).mount('#app');
installTooltips();
startSettingsSync();
