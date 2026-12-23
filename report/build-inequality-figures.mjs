import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const data = JSON.parse(await readFile(new URL('../data/inequality.json', import.meta.url), 'utf8'));
const figures = new URL('../.report-build/', import.meta.url);
const tables = new URL('../docs/data/', import.meta.url);
const colors = ['#087467', '#275993', '#AA4C2E'];
const copy = {
  en: {
    gini: 'Gini index of consumption', palma: 'Palma ratio of consumption',
    year: 'Survey reference year', coverage: ['National', 'Urban', 'Rural'],
    spells: ['1984–1998', '2000–2013'], missing: 'No verified observation',
    giniNote: 'Gini index (0–100). No observations verified before 1985 or after 2022 in the HCP series.',
    palmaNote: 'Top 10% share ÷ bottom 40% share. Urban and rural values unavailable. National series ends in 2013.',
  },
  fr: {
    gini: 'Indice de Gini de la consommation', palma: 'Ratio de Palma de la consommation',
    year: 'Année de référence de l’enquête', coverage: ['National', 'Urbain', 'Rural'],
    spells: ['1984–1998', '2000–2013'], missing: 'Aucune observation vérifiée',
    giniNote: 'Indice de Gini (0–100). Aucune observation vérifiée avant 1985 ni après 2022 dans la série HCP.',
    palmaNote: 'Part des 10 % les plus aisés ÷ part des 40 % les moins aisés. Série nationale jusqu’en 2013, sans ventilation.',
  },
  ar: {
    gini: 'معامل جيني للاستهلاك', palma: 'نسبة بالما للاستهلاك',
    year: 'السنة المرجعية للمسح', coverage: ['وطني', 'حضري', 'قروي'],
    spells: ['1984–1998', '2000–2013'], missing: 'لا توجد مشاهدة موثقة',
    giniNote: 'معامل جيني على مقياس من صفر إلى مئة. لا توجد مشاهدة موثقة قبل 1985 أو بعد 2022 في السلسلة الوطنية.',
    palmaNote: 'حصة أعلى 10% مقسومة على حصة أدنى 40%. تنتهي السلسلة الوطنية في 2013 ولا تتوفر نتائج حسب الوسط.',
  },
};

const bottom40 = row => row.deciles.slice(0, 4).reduce((sum, share) => sum + share, 0);
const palma = row => row.deciles[4] / bottom40(row);
const x = year => 76 + (year - 1980) * (910 / 45);
const bounds = { top: 102, bottom: 335, right: 986 };
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;');

function marker(px, py, index) {
  const shape = index === 0 ? `<circle cx="${px}" cy="${py}" r="6.5"/>` :
    index === 1 ? `<path d="M${px} ${py-7} l7 7 -7 7 -7 -7Z"/>` :
    `<path d="M${px} ${py-8} l8 14 h-16Z"/>`;
  return `<g fill="${colors[index]}" stroke="white" stroke-width="1.2">${shape}</g>`;
}

function figure(lang, key) {
  const labels = copy[lang];
  const rtl = lang === 'ar';
  const isGini = key === 'gini';
  const marks = isGini ? [28, 32, 36, 40, 44] : [1.4, 1.6, 1.8, 2.0, 2.2];
  const y = value => bounds.bottom - (value - marks[0]) * (bounds.bottom - bounds.top) / (marks.at(-1) - marks[0]);
  const bands = data.gaps[key];
  const legends = isGini ? labels.coverage : labels.spells;
  const notes = isGini ? labels.giniNote : labels.palmaNote;
  const label = (value, posX, posY, attributes = '') =>
    `<text x="${posX}" y="${posY}" ${attributes}>${esc(value)}</text>`;
  const aligned = rtl ? 'direction="rtl" text-anchor="start"' : '';
  const point = (year, value, index) => value === null ? '' : marker(x(year), y(value), index);
  const years = isGini ? [1980, 1985, 1990, 1998, 2001, 2007, 2014, 2019, 2022, 2025] :
    [1980, 1984, 1990, 1998, 2000, 2006, 2013, 2020, 2025];
  const series = isGini
    ? data.gini.flatMap(row => ['national', 'urban', 'rural'].map((area, i) => point(row.year, row[area], i)))
    : data.palma.map(row => point(row.year, palma(row), Number(row.spell === '2000–2013')));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1020" height="432" viewBox="0 0 1020 432">
    <rect width="1020" height="432" fill="white"/>
    <g fill="#213b37" font-family="Arial, sans-serif" font-size="16">
    ${label(labels[key], rtl ? 986 : 34, 38, `font-size="26" font-weight="700" ${aligned}`)}
    ${legends.map((name, i) => {
      const px = rtl ? 974 - 145 * i : 40 + 145 * i;
      const position = rtl ? px - 12 : px + 15;
      const direction = rtl && !isGini ? 'direction="ltr" text-anchor="end"' : aligned;
      return marker(px, 69, i) + label(name, position, 74, direction);
    }).join('')}
    <rect x="${rtl ? 520 : 477}" y="63" width="13" height="12" fill="#e9eeec"/>
    ${label(labels.missing, rtl ? 511 : 499, 74, aligned)}
    ${bands.map(([first, last]) => {
      const start = x(Math.max(1980, first - 0.5));
      const end = x(Math.min(2025, last + 0.5));
      return `<rect x="${start}" y="${bounds.top}" width="${end - start}" height="${bounds.bottom-bounds.top}" fill="#e9eeec"/>`;
    }).join('')}
    ${marks.map(value => {
      const py = y(value);
      const tick = isGini ? value : value.toFixed(1).replace('.', lang === 'fr' ? ',' : '.');
      return `<path d="M76 ${py}H${bounds.right}" stroke="#d4dfd9"/>` +
        label(tick, 64, py + 5, 'text-anchor="end"');
    }).join('')}
    <path d="M76 ${bounds.top}V${bounds.bottom}H${bounds.right}" fill="none" stroke="#667970"/>
    ${isGini ? '' : `<path d="M${x(1999)} ${bounds.top}V${bounds.bottom}" stroke="#536d63" stroke-dasharray="5 5"/>`}
    ${series.join('')}
    ${years.map(year => label(year, x(year), 358, 'text-anchor="middle" font-size="14"')).join('')}
    ${label(labels.year, 530, 383, 'text-anchor="middle"')}
    ${label(notes, rtl ? 986 : 34, 417, `font-size="15" ${aligned}`)}
    </g></svg>`;
}

const csv = rows => rows.map(row => row.map(value => {
  const cell = String(value ?? '');
  return /[,"\n]/.test(cell) ? '"' + cell.replaceAll('"', '""') + '"' : cell;
}).join(',')).join('\n') + '\n';

await mkdir(figures, { recursive: true });
await mkdir(tables, { recursive: true });
await Promise.all([
  ...Object.keys(copy).flatMap(lang => ['gini', 'palma'].map(key =>
    sharp(Buffer.from(figure(lang, key)), { density: 144 })
      .png().toFile(fileURLToPath(new URL(lang + '-' + key + '.png', figures))))),
  writeFile(new URL('consumption-gini.csv', tables), csv([
    ['year', 'survey', 'national', 'urban', 'rural', 'alternative_national_hcp_table_6_16', 'source_url'],
    ...data.gini.map(row => [row.year, row.survey, row.national, row.urban, row.rural, row.crosscheck, data.sources[row.source][1]]),
  ])),
  writeFile(new URL('consumption-palma.csv', tables), csv([
    ['year', 'comparable_spell', 'decile_1_share', 'decile_2_share', 'decile_3_share', 'decile_4_share', 'decile_10_share',
      'bottom_40_share', 'national_palma', 'urban_palma', 'rural_palma', 'source_url'],
    ...data.palma.map(row => [row.year, row.spell, ...row.deciles, bottom40(row).toFixed(4), palma(row).toFixed(6),
      null, null, data.sources.palmaPip[1]]),
  ])),
]);
