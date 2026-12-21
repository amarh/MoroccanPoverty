import { mkdir, readFile, writeFile } from 'node:fs/promises';

const data = JSON.parse(await readFile(new URL('data/poverty.json', import.meta.url), 'utf8'));
const translations = JSON.parse(await readFile(new URL('site-text.json', import.meta.url), 'utf8'));
const root = new URL('docs/', import.meta.url);
const colors = ['#087467', '#275993', '#AA4C2E'];
const symbols = ['●', '◆', '▲'];
const esc = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function dot(x, y, i) {
  if (i === 0) return '<circle cx="' + x + '" cy="' + y + '" r="5" fill="' + colors[i] + '"/>';
  const vertices = i === 1 ? [[0,-6],[6,0],[0,6],[-6,0]] : [[0,-7],[6,5],[-6,5]];
  return '<polygon points="' + vertices.map(([dx,dy]) => [x+dx,y+dy].join(',')).join(' ') + '" fill="' + colors[i] + '"/>';
}

function ratePlot(key, label, period, lang) {
  const [min, max, step] = period;
  const left = 43, right = 500, top = 12, bottom = 212;
  const x = year => left + (year - min) / (max - min) * (right - left);
  const y = rate => bottom - rate / 30 * (bottom - top);
  const format = number => new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang, { useGrouping:false }).format(number);
  let grid = '';
  for (let value=0; value<=30; value+=5) {
    grid += '<path d="M' + left + ' ' + y(value) + 'H' + right + '" stroke="#dce5de"/><text x="35" y="' + (y(value)+4) + '" text-anchor="end">' + format(value) + '%</text>';
  }
  for (let year=min; year<=max; year+=step) {
    grid += '<text x="' + x(year) + '" y="233" text-anchor="middle">' + format(year) + '</text>';
  }
  let marks = '';
  for (const row of data[key]) {
    const [year, ...rest] = row;
    const values = key === 'pip' ? [rest[0]] : rest.slice(0,3);
    marks += values.map((rate, i) => '<g><title>' + format(year) + ' · ' + format(rate) + '%</title>' +
      dot(x(year), y(rate), key === 'pip' && year >= 2000 ? 1 : i) + '</g>').join('');
  }
  return '<svg class="plot" role="img" aria-label="' + esc(label) + '" viewBox="0 0 522 244" font-size="13">' + grid + marks + '</svg>';
}

function regionPlot(title, lang) {
  const boundary = 255;
  const format = value => new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang, { minimumFractionDigits:1 }).format(value);
  const bars = data.regions.map(([name, ar, oldRate, newRate], i) => {
    const y = 19 + i*31;
    const label = lang === 'ar' ? ar : name;
    return '<g><text x="244" y="' + (y+6) + '" text-anchor="end">' + esc(label) + '</text>' +
      [oldRate,newRate].map((rate, j) => '<rect x="' + boundary + '" y="' + (y-9+j*10) + '" width="' + (rate*22) + '" height="8" rx="2" fill="' + colors[j] + '"/><text x="' + (boundary+rate*22+5) + '" y="' + (y-2+j*10) + '" font-size="11">' + format(rate) + '%</text>').join('') + '</g>';
  }).join('');
  return '<svg class="plot" role="img" aria-label="' + esc(title) + '" viewBox="0 0 700 388" font-size="13">' + bars + '</svg>';
}

function table(labels, rows, lang) {
  const format = new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang, { maximumFractionDigits:2, useGrouping:false });
  return '<div class="table-scroll"><table><thead><tr>' + labels.map(label => '<th scope="col">' + esc(label) + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map((cell,i) => i === 0 ?
      '<th scope="row">' + esc(cell) + '</th>' : '<td>' + esc(typeof cell === 'number' ? format.format(cell) + '%' : cell) + '</td>').join('') +
    '</tr>').join('') + '</tbody></table></div>';
}

function figure(key, text, lang) {
  const [title, note, linkLabel] = text.figures[key];
  const region = key === 'regions';
  const pip = key === 'pip';
  const legend = region ? ['2014', '2024'] : pip ? ['1984–1998','2000–2013'] : text.coverage;
  const periods = { monetary:[2000,2024,4], pip:[1980,2020,10], census:[2012,2024,2] };
  const plot = region ? regionPlot(title,lang) : ratePlot(key,title,periods[key],lang);
  const headers = region ? text.regionalHeaders : pip ? [text.year, text.coverage[0], text.spell] : [text.year, ...text.coverage];
  const rows = data[key].map(row => region ? [row[lang === 'ar' ? 1 : 0], ...row.slice(2)] :
    pip ? [row[0], row[1], row[4]] : row.slice(0,4));
  return '<figure' + (region ? ' class="wide"' : '') + '><h2>' + esc(title) + '</h2><ul class="legend">' +
    legend.map((label,i) => '<li><span class="symbol" aria-hidden="true" style="color:' + colors[i] + '">' + (region ? '■' : symbols[i]) +
      '</span> ' + esc(label) + '</li>').join('') + '</ul><div class="plot-scroll">' + plot +
    '</div><figcaption><p>' + esc(note) + '</p><a href="' + esc(data.sources[key][1]) + '">' + esc(linkLabel) + '</a></figcaption><details><summary>' +
    esc(text.showData) + '</summary>' + table(headers, rows,lang) + '</details></figure>';
}

const route = { fr:'', ar:'ar/', en:'en/' };
const names = { fr:'Français', ar:'العربية', en:'English' };
for (const [lang, text] of Object.entries(translations)) {
  const base = lang === 'fr' ? './' : '../';
  const altLinks = Object.entries(route).map(([code, path]) => '<link rel="alternate" hreflang="' + code + '" href="' + base + path + '">').join('');
  const languages = Object.entries(names).map(([code,name]) => '<a href="' + base + route[code] + '" lang="' + code + '"' +
    (code === lang ? ' aria-current="page"' : '') + '>' + name + '</a>').join('');
  const body = [
    '<!doctype html><html lang="' + lang + '" dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="' + esc(text.intro) + '">',
    '<title>' + esc(text.title) + '</title>' + altLinks + '<link rel="stylesheet" href="' + base + 'style.css"></head>',
    '<body><header class="wrap top"><a class="brand" href="' + base + route[lang] + '">' + esc(text.brand) + '</a>',
    '<nav class="langs" aria-label="' + esc(text.languages) + '">' + languages + '</nav></header><main class="wrap">',
    '<section class="intro"><h1>' + esc(text.title) + '</h1><p>' + esc(text.intro) + '</p><div class="actions">',
    '<a class="button" href="' + base + 'assets/MoroccanPoverty.xlsx">' + esc(text.download) + '</a>',
    '<a href="https://github.com/amarh/MoroccanPoverty">' + esc(text.repo) + '</a></div></section>',
    '<section class="figures" aria-label="' + esc(text.charts) + '">' +
      ['monetary','pip','census','regions'].map(key => figure(key,text,lang)).join('') + '</section>',
    '<section class="limits"><h2>' + esc(text.limits) + '</h2>' + text.notes.map(line => '<p>' + esc(line) + '</p>').join(''),
    '<ul class="sources">' + ['monetary','census','regions','pip'].map(key => '<li><a href="' + base + 'data/' + key + '.csv">' +
      esc(text.figures[key][0]) + ' (CSV)</a></li>').join('') + '</ul></section>',
    '</main><footer class="wrap">' + esc(text.footer) + '</footer></body></html>',
  ].join('\n');
  const folder = new URL(route[lang] || './',root);
  await mkdir(folder,{ recursive:true });
  await writeFile(new URL('index.html',folder),body);
}

const csvFolder = new URL('data/',root);
await mkdir(csvFolder,{ recursive:true });
for (const [key, headers] of Object.entries(data.fields)) {
  const row = cells => cells.map(value => '"' + String(value).replaceAll('"','""') + '"').join(',');
  const url = data.sources[key][1];
  const csv = [row([...headers,'source_url']), ...data[key].map(values => row([...values,url]))].join('\r\n');
  await writeFile(new URL(key + '.csv',csvFolder), '\uFEFF' + csv + '\r\n');
}
