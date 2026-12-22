import { atlasViews, loadProvinceMaps, mapHeight, mapWidth, provinceColor } from '../province-maps.mjs';

const provinces = await loadProvinceMaps();
const rate = atlasViews.find(view => view.key === 'rate2024');
const count = atlasViews.find(view => view.key === 'count2024');
const locales = { fr: 'fr-FR', ar: 'ar-MA', en: 'en' };
const formatters = Object.fromEntries(Object.entries(locales).map(([lang, locale]) => [lang, {
  rate: new Intl.NumberFormat(locale, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  count: new Intl.NumberFormat(locale),
}]));

function englishName(name) {
  if (name.startsWith('Province ')) return name.replace(/^Province (?:de |du |des |d['’])/, '') + ' Province';
  if (name.startsWith('Préfecture ')) return name.replace(/^Préfecture (?:de |du |des |d['’])/, '') + ' Prefecture';
  return name;
}

process.stdout.write(JSON.stringify({
  width: mapWidth, height: mapHeight, legends: { rate: rate.colors, count: count.colors },
  provinces: provinces.map(province => ({
    code: province.code, path: province.path,
    colors: { rate: provinceColor(province, rate), count: provinceColor(province, count) },
    labels: Object.fromEntries(Object.entries(formatters).map(([lang, format]) => [lang, {
      name: { fr: province.name, ar: province.ar, en: englishName(province.name) }[lang],
      rate: format.rate.format(province.rate2024 / 100), count: format.count.format(province.count2024),
    }])),
  })),
}));
