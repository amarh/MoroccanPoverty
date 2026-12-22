import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const out = new URL('../.report-build/', import.meta.url);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.REPORT_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--allow-file-access-from-files'],
});
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1300, height: 1000 } });
const groups = {
  comparison: ['.comparison', 0, 1],
  archives: ['#archives figure', 0, 3, 2],
  oldprofiles: ['#surveys-1984-2000 figure', 0, 2, 2],
  vulnerability: ['#monetary-poverty-vulnerability figure', 0, 2, 2, '#monetary-poverty-vulnerability > .legend'],
  monetary: ['#poverty-2000-2025 figure', 0, 3, 2],
  international: ['#poverty-2000-2025 figure', 8, 10, 2],
  changes: ['#event-change-chart', 0, 1],
  ranking: ['#event-coverage-ranking', 0, 1],
  censusHistory: ['#poverty-2000-2025 figure', 5, 7, 2],
  regional: ['#poverty-2000-2025 figure', 10, 11],
  rates: ['#province-poverty .atlas-grid figure', 0, 2, 2],
  counts: ['#province-poverty .atlas-grid figure', 2, 4, 2],
  persistence: ['#province-poverty .atlas-grid figure', 4, 6, 2],
  dimensions: ['#province-deprivations .atlas-grid figure', 0, 2, 2],
  deprivation: ['#province-deprivations figure:has(.deprivation-map)', 0, 2, 2],
  residenceEducation: ['#province-residence-gaps figure:has(.residence-map)', 0, 2, 2],
  residenceHealth: ['#province-residence-gaps figure:has(.residence-map)', 2, 4, 2],
  residenceLiving: ['#province-residence-gaps figure:has(.residence-map)', 4, 6, 2],
  drivers: ['#gap-driver-maps figure', 0, 3, 3],
};
try {
  for (const [lang, edition] of Object.entries({ fr: 'docs/index.html', ar: 'docs/ar/index.html', en: 'docs/en/index.html' })) {
    await page.goto(new URL(edition, root).href);
    for (const [key, [selector, start, end, columns = 1, legend]] of Object.entries(groups)) {
      await page.evaluate(({ selector, start, end, columns, legend, key }) => {
        document.querySelector('#report-capture')?.remove();
        const images = [...document.querySelectorAll(selector)].slice(start, end);
        if (images.length !== end - start) throw new Error(key + ': ' + images.length);
        const capture = document.createElement('div');
        capture.id = 'report-capture';
        capture.style.setProperty('--cols', columns);
        if (legend) capture.append(document.querySelector(legend).cloneNode(true));
        const grid = document.createElement('div');
        grid.className = 'figure-grid';
        for (const source of images) {
          const copy = source.cloneNode(true);
          copy.querySelectorAll('details, figcaption, script').forEach(node => node.remove());
          copy.removeAttribute('id');
          grid.append(copy);
        }
        capture.append(grid);
        document.body.prepend(capture);
      }, { selector, start, end, columns, legend, key });
      if (key === 'comparison') await page.addStyleTag({ content: `
        #report-capture { width: 1060px; background: white; padding: 6px; font-size: 16px; }
        #report-capture .figure-grid { display:grid; grid-template-columns: repeat(var(--cols), minmax(0,1fr)); gap: 10px; }
        #report-capture figure { margin:0; padding: 6px; background:white; border:0; }
        #report-capture h3, #report-capture h4 { margin:3px 0 7px; font-size:17px; }
        #report-capture .plot { min-width:0; width:100%; }
        #report-capture .legend, #report-capture .atlas-legend { margin:4px 0 6px; font-size: 14px; }
        #report-capture .province-map { width:100%; max-height: 310px; display:block; }
        #report-capture .plot-scroll { overflow: visible; }
      ` });
      await page.locator('#report-capture').screenshot({ path: fileURLToPath(new URL(lang + '-' + key + '.png', out)) });
    }
  }
} finally {
  await browser.close();
}
