// 12 Curated Eye-Friendly Color Themes for Barter
// Default: "ember-light" (Crisp Orange, Black & White)

export const DEFAULT_THEME_ID = 'ember-light';

export const THEMES = [
  {
    id: 'ember-light',
    name: 'Ember Orange',
    tag: 'Default',
    mode: 'light',
    pair: 'ember-dark',
    themeColor: '#f5f5f4',
    swatches: ['#f5f5f4', '#ffffff', '#111111', '#ea580c'],
    desc: 'Crisp white, jet black & bold orange',
  },
  {
    id: 'ember-dark',
    name: 'Carbon Orange',
    tag: 'Dark',
    mode: 'dark',
    pair: 'ember-light',
    themeColor: '#0c0c0e',
    swatches: ['#0c0c0e', '#17171b', '#f8f8fa', '#f97316'],
    desc: 'Matte black, pure white & tangerine',
  },
  {
    id: 'linen-clay',
    name: 'Warm Linen',
    tag: 'Light',
    mode: 'light',
    pair: 'charcoal-sage',
    themeColor: '#f6f2eb',
    swatches: ['#f6f2eb', '#fffdf9', '#c85a32', '#2e7d63'],
    desc: 'Soft sand, terracotta & botanical sage',
  },
  {
    id: 'charcoal-sage',
    name: 'Obsidian Sage',
    tag: 'Dark',
    mode: 'dark',
    pair: 'linen-clay',
    themeColor: '#131615',
    swatches: ['#131615', '#1d2220', '#e8845a', '#6ec4a3'],
    desc: 'Warm charcoal with apricot & eucalyptus',
  },
  {
    id: 'matcha-cream',
    name: 'Matcha Cream',
    tag: 'Light',
    mode: 'light',
    pair: 'forest-night',
    themeColor: '#f3f6f1',
    swatches: ['#f3f6f1', '#fcfdfb', '#2d6a4f', '#b87a1e'],
    desc: 'Creamy ivory, matcha green & honey',
  },
  {
    id: 'forest-night',
    name: 'Pine Night',
    tag: 'Dark',
    mode: 'dark',
    pair: 'matcha-cream',
    themeColor: '#0f1713',
    swatches: ['#0f1713', '#17231d', '#52b788', '#e2b45a'],
    desc: 'Deep pine forest & soft mint',
  },
  {
    id: 'nordic-slate',
    name: 'Nordic Sky',
    tag: 'Light',
    mode: 'light',
    pair: 'midnight-ocean',
    themeColor: '#f2f5fa',
    swatches: ['#f2f5fa', '#ffffff', '#2563eb', '#0f766e'],
    desc: 'Clean cool mist, cobalt & slate teal',
  },
  {
    id: 'midnight-ocean',
    name: 'Midnight Ocean',
    tag: 'Dark',
    mode: 'dark',
    pair: 'nordic-slate',
    themeColor: '#0b1320',
    swatches: ['#0b1320', '#132033', '#38bdf8', '#34d399'],
    desc: 'Deep ocean blue with calm sky accents',
  },
  {
    id: 'rose-quartz',
    name: 'Rose Ivory',
    tag: 'Light',
    mode: 'light',
    pair: 'plum-velvet',
    themeColor: '#faf4f5',
    swatches: ['#faf4f5', '#ffffff', '#be3e63', '#2e7d63'],
    desc: 'Soft blush paper & berry rose',
  },
  {
    id: 'plum-velvet',
    name: 'Velvet Plum',
    tag: 'Dark',
    mode: 'dark',
    pair: 'rose-quartz',
    themeColor: '#15111c',
    swatches: ['#15111c', '#201a2a', '#b78bfa', '#f59e7a'],
    desc: 'Deep aubergine night & soft lavender',
  },
  {
    id: 'solar-sand',
    name: 'Desert Honey',
    tag: 'Light',
    mode: 'light',
    pair: 'espresso-gold',
    themeColor: '#faf5ea',
    swatches: ['#faf5ea', '#fffdf8', '#c27803', '#3f6212'],
    desc: 'Sunlit sand, amber gold & olive',
  },
  {
    id: 'espresso-gold',
    name: 'Espresso Gold',
    tag: 'Dark',
    mode: 'dark',
    pair: 'solar-sand',
    themeColor: '#16120f',
    swatches: ['#16120f', '#211b17', '#e5a93c', '#74b48c'],
    desc: 'Dark roasted espresso & burnished gold',
  },
];

export function getThemeMeta(id) {
  // Handle legacy 'light' / 'dark' values saved before multi-theme upgrade
  if (id === 'light') return THEMES[0];
  if (id === 'dark') return THEMES[1];
  return THEMES.find((t) => t.id === id) || THEMES[0];
}
