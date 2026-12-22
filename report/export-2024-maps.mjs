import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { atlasViews, loadProvinceMaps, provinceColor } from '../province-maps.mjs';

const copy = JSON.parse(await readFile(new URL('website-highlights.json', import.meta.url), 'utf8'));
const output = new URL('../docs/assets/reports/maps-2024/', import.meta.url);
const provinces = await loadProvinceMaps();
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

for (const [lang, labels] of Object.entries(copy)) {
  const rtl = lang === 'ar';
  const side = rtl ? 606 : 34;
  const direction = rtl ? ' direction="rtl"' : '';
  const folder = new URL(lang + '/', output);
  await mkdir(folder, { recursive: true });
  for (const [kind, file] of [['rate', 'poverty-rate-2024.png'], ['count', 'people-affected-2024.png']]) {
    const map = labels[kind];
    const view = atlasViews.find(candidate => candidate.key === kind + '2024');
    assert.equal(view.colors.length, map.legend.length);
    const paths = provinces.map(province =>
      '<path d="' + province.path + '" fill="' + provinceColor(province, view) + '"/>').join('');
    const legend = map.legend.map((label, i) => {
      const x = rtl ? side - 16 - (i % 3) * 198 : side + (i % 3) * 198;
      const y = 528 + Math.floor(i / 3) * 26;
      return '<rect x="' + x + '" y="' + y + '" width="16" height="14" rx="2" fill="' + view.colors[i] +
        '" stroke="#54615D" stroke-width=".4"/><text x="' + (x + (rtl ? -7 : 24)) + '" y="' + (y + 11.5) +
        '"' + direction + '>' + escape(label) + '</text>';
    }).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="665" viewBox="0 0 640 665">
      <title>${escape(map.title)}</title><desc>${escape(map.subtitle)}. ${escape(map.note)}</desc>
      <rect width="640" height="665" fill="#fff"/>
      <g font-family="${rtl ? 'Arial, Tahoma, sans-serif' : 'Arial, sans-serif'}">
        <text x="${side}" y="53" font-size="32" font-weight="700" fill="#114e45"${direction}>${escape(map.title)}</text>
        <text x="${rtl ? side : 35}" y="82" font-size="16" fill="#344640"${direction}>${escape(map.subtitle)}</text>
        <path d="M34 99H606" stroke="#d8e2dc"/>
        <svg x="126" y="115" width="388" height="381" viewBox="0 0 360 365">
          <g stroke="#fff" stroke-width=".65" fill-rule="evenodd">${paths}</g>
        </svg>
        <g font-size="${rtl ? 12.5 : 13.5}" fill="#253d36">${legend}</g>
        <path d="M34 583H606" stroke="#d8e2dc"/>
        <g font-size="12" fill="#4b5d56">
          <text x="${side}" y="604"${direction}>${escape(map.note)}</text>
          <text x="${side}" y="625"${direction}>${escape(labels.source)}</text>
          <text x="${side}" y="644"${direction}>${escape(labels.geometry)}</text>
        </g>
      </g>
    </svg>`;
    const { width, height } = await sharp(Buffer.from(svg), { density: 216 })
      .png().toFile(fileURLToPath(new URL(file, folder)));
    assert.deepEqual([width, height], [1920, 1995]);
  }
}
