import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

export const provinceSources = {
  rates: 'https://www.hcp.ma/file/245096/',
  population2014: 'https://www.hcp.ma/attachment/2235511/',
  population2024: 'https://www.hcp.ma/file/242341/',
  boundaries: 'https://www.geoboundaries.org/api/current/gbOpen/MAR/ADM2/',
  license: 'https://opendatacommons.org/licenses/odbl/1-0/',
};

const national = { 2014: 11.868601688239057, 2024: 6.7524004089707095 };
const rateColors = ['#edf5ed', '#cce5d9', '#93c9b7', '#5bab94', '#267966', '#104c42'];
const countColors = ['#f1edf7', '#dfd4ed', '#c2addd', '#9f80c0', '#75529b', '#513272'];
const fallColors = ['#eaf2f5', '#c5dee7', '#90bccf', '#538ba6', '#295a76', '#ae523b'];
const aboveColors = ['#eeeae0', '#90c1b0', '#8a71a7', '#86432b'];
const rateLabels = ['<5%', '5–<10%', '10–<15%', '15–<20%', '20–<25%', '≥25%'];
const countLabels = ['<10k', '10–<25k', '25–<50k', '50–<75k', '75–<100k', '≥100k'];

export const atlasViews = [
  { key: 'rate2014', colors: rateColors, labels: rateLabels, breaks: [5, 10, 15, 20, 25] },
  { key: 'rate2024', colors: rateColors, labels: rateLabels, breaks: [5, 10, 15, 20, 25] },
  { key: 'count2014', colors: countColors, labels: countLabels, breaks: [10000, 25000, 50000, 75000, 100000] },
  { key: 'count2024', colors: countColors, labels: countLabels, breaks: [10000, 25000, 50000, 75000, 100000] },
  { key: 'fall', colors: fallColors, labels: ['0–<3', '3–<6', '6–<9', '9–<12', '≥12', 'Increase'],
    breaks: [3, 6, 9, 12, Infinity] },
  { key: 'above', colors: aboveColors, labels: ['Neither year', '2014 only', '2024 only', 'Both years'] },
];

export const mapWidth = 360;
export const mapHeight = 365;
export const nationalProvinceRates = national;

export async function loadProvinceMaps() {
  const read = async name => JSON.parse(await readFile(new URL('data/' + name, import.meta.url), 'utf8'));
  const [source, boundaries] = await Promise.all([read('provinces.json'), read('province-boundaries.geojson')]);
  const features = new Map(boundaries.features.map(({ properties, geometry }) => [properties.shapeID, geometry]));
  assert.equal(source.length, 75);
  assert.equal(new Set(source.map(province => province.shape)).size, 75);
  return source.map(province => {
    const before = province[2014], after = province[2024];
    const rate2014 = before.rate, rate2024 = after.rate;
    const count2014 = Math.round(before.population * rate2014 / 100);
    const count2024 = Math.round(after.population * rate2024 / 100);
    const above = Number(rate2014 > national[2014]) + 2 * Number(rate2024 > national[2024]);
    const geometry = features.get(province.shape);
    assert.ok(geometry, province.name);
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    const path = polygons.map(polygon => polygon.map(ring =>
      'M' + ring.map(([lon, lat]) => {
        const x = (lon + 17.3) * 21;
        const y = (36.1 - lat) * 23.4;
        return x.toFixed(1) + ',' + y.toFixed(1);
      }).join('L') + 'Z').join('')).join('');
    return {
      ...province, path, rate2014, rate2024, count2014, count2024, above,
      fall: rate2014 - rate2024, countChange: count2024 - count2014,
    };
  });
}

export function provinceColor(province, view) {
  const value = province[view.key];
  if (view.key === 'above') return view.colors[value];
  if (view.key === 'fall' && value < 0) return view.colors.at(-1);
  const index = view.breaks.findIndex(limit => value < limit);
  return view.colors[index < 0 ? view.colors.length - 1 : index];
}

export const englishMapTitles = [
  'Poverty rate · 2014', 'Poverty rate · 2024',
  'Estimated people affected · 2014', 'Estimated people affected · 2024',
  'Decline in rate · percentage points', 'Above national rate',
];

export function workbookAtlas(provinces) {
  const views = [0, 1, 4, 2, 3, 5].map(index => ({
    ...atlasViews[index], title: englishMapTitles[index], color: province => provinceColor(province, atlasViews[index]),
  }));
  return renderProvinceAtlas(provinces, views);
}

export function renderProvinceAtlas(provinces, views) {
  const panelHeight = Math.max(442, ...views.map(view =>
    view.legendColumns ? 406 + Math.ceil(view.labels.length / view.legendColumns) * 22 : 442));
  const height = 11 + Math.ceil(views.length / 3) * panelHeight;
  const panels = views.map((view, position) => {
    const x = 18 + position % 3 * 385;
    const y = 10 + Math.floor(position / 3) * panelHeight;
    const paths = provinces.map(province => '<path d="' + province.path + '" fill="' + view.color(province) +
      '" stroke="#ffffff" stroke-width=".65" fill-rule="evenodd"/>').join('');
    const swatches = view.labels.map((label, i) => {
      const legendLabel = label.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
      if (view.legendColumns) {
        const column = i % view.legendColumns * 360 / view.legendColumns;
        const row = 404 + Math.floor(i / view.legendColumns) * 22;
        return '<rect x="' + column + '" y="' + row + '" width="12" height="10" rx="2" fill="' + view.colors[i] +
          '" stroke="#536d63" stroke-width=".35"/><text x="' + (column + 16) + '" y="' + (row + 9) + '" font-size="' +
          (view.legendFontSize ?? 12) + '">' + legendLabel + '</text>';
      }
      const width = 360 / view.labels.length;
      const offset = (i + .5) * width;
      return '<rect x="' + (offset - 8) + '" y="400" width="16" height="10" rx="2" fill="' + view.colors[i] +
        '" stroke="#536d63" stroke-width=".35"/><text x="' + offset +
        '" y="426" text-anchor="middle" font-size="' + (view.legendFontSize ?? 12) + '">' + legendLabel + '</text>';
    }).join('');
    return '<g transform="translate(' + x + ' ' + y + ')"><text x="0" y="22" font-size="17" font-weight="700">' +
      view.title.replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</text><g transform="translate(0 30)">' + paths + '</g>' + swatches + '</g>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1170" height="' + height + '" viewBox="0 0 1170 ' + height + '">' +
    '<rect width="100%" height="100%" fill="#ffffff"/><g font-family="Arial,sans-serif" fill="#253d36">' + panels + '</g></svg>';
}
