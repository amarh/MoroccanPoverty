import { atlasViews, loadProvinceMaps, mapHeight, mapWidth, provinceColor } from '../province-maps.mjs';

const provinces = await loadProvinceMaps();
const rate = atlasViews.find(view => view.key === 'rate2024');
const count = atlasViews.find(view => view.key === 'count2024');
const yearViews = atlasViews.filter(view => /^(rate|count)20(14|24)$/.test(view.key));
const changeColors = ['#126358', '#5ba28f', '#cde8df', '#ecebe4', '#ac532e'];
const locales = { fr: 'fr-FR', ar: 'ar-MA', en: 'en' };
const formatters = Object.fromEntries(Object.entries(locales).map(([lang, locale]) => [lang, {
  rate: new Intl.NumberFormat(locale, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  count: new Intl.NumberFormat(locale),
  rateChange: new Intl.NumberFormat(locale, { signDisplay: 'exceptZero', minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  countChange: new Intl.NumberFormat(locale, { signDisplay: 'exceptZero' }),
}]));

function englishName(name) {
  if (name.startsWith('Province ')) return name.replace(/^Province (?:de |du |des |d['’])/, '') + ' Province';
  if (name.startsWith('Préfecture ')) return name.replace(/^Préfecture (?:de |du |des |d['’])/, '') + ' Prefecture';
  return name;
}

function changeColor(change, largeDrop, mediumDrop) {
  if (change <= -largeDrop) return changeColors[0];
  if (change <= -mediumDrop) return changeColors[1];
  if (change < 0) return changeColors[2];
  if (change === 0) return changeColors[3];
  return changeColors[4];
}

process.stdout.write(JSON.stringify({
  width: mapWidth, height: mapHeight, legends: { rate: rate.colors, count: count.colors, change: changeColors },
  provinces: provinces.map(province => ({
    code: province.code, region: province.region, path: province.path,
    colors: {
      ...Object.fromEntries(yearViews.map(view => [view.key, provinceColor(province, view)])),
      rateChange: changeColor(-province.fall, 10, 5),
      countChange: changeColor(province.countChange, 50000, 10000),
    },
    labels: Object.fromEntries(Object.entries(formatters).map(([lang, format]) => [lang, {
      name: { fr: province.name, ar: province.ar, en: englishName(province.name) }[lang],
      rate2014: format.rate.format(province.rate2014 / 100), count2014: format.count.format(province.count2014),
      rate2024: format.rate.format(province.rate2024 / 100), count2024: format.count.format(province.count2024),
      rateChange: format.rateChange.format(province.rate2024 - province.rate2014),
      countChange: format.countChange.format(province.countChange),
    }])),
  })),
}));
