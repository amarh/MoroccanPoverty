import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { comparisonBreaks, comparisonData, comparisonGaps, comparisonSources, eventChangeScale, eventComparisons,
  earlyRankingSeries, laterRankingSeries, rankEventComparisons, monetaryVulnerabilityPairs, vulnerabilityGaps,
  vulnerabilityWindow, vulnerableCountsSource, vulnerableDefinition } from './comparison-data.mjs';
import { atlasViews, loadProvinceMaps, mapHeight, mapWidth, provinceColor, provinceSources } from './province-maps.mjs';
import { dimensionColors, dimensionKeys, indicatorDimensions, indicatorKeys, loadProvinceDeprivations } from './province-deprivations.mjs';
import { decomposeResidenceGaps, gapDriverMapViews, levelColors, loadProvinceResidence, trendColors } from './province-residence.mjs';

const data = JSON.parse(await readFile(new URL('data/poverty.json', import.meta.url), 'utf8'));
const timeline = JSON.parse(await readFile(new URL('data/timeline.json', import.meta.url), 'utf8'));
const eventWindows = JSON.parse(await readFile(new URL('data/event-windows.json', import.meta.url), 'utf8'));
const translations = JSON.parse(await readFile(new URL('site-text.json', import.meta.url), 'utf8'));
const webHighlights = JSON.parse(await readFile(new URL('report/website-highlights.json', import.meta.url), 'utf8'));
const root = new URL('docs/', import.meta.url);
const colors = ['#087467', '#275993', '#AA4C2E'];
const symbols = ['●', '◆', '▲'];
const archiveKeys = ['historicalDepf', 'historicalRelative', 'historicalBank'];
const surveyKeys = ['profileUpper', 'profileLower', 'depfRetrospective'];
const modernKeys = ['monetary', 'supplementalMonetary', 'ondhPanel', 'monetaryVulnerability',
  'extremePoverty', 'surveyMpi', 'legacyCensusMpi', 'census', 'wbNowcast', 'pip', 'regions'];
const modernRateKeys = new Set(modernKeys.filter(key => !['census', 'pip', 'regions'].includes(key)));
const esc = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const comparison = comparisonData(data);
const pairedRates = monetaryVulnerabilityPairs(data);
const pairedGaps = vulnerabilityGaps(pairedRates);
const eventResults = eventComparisons(timeline, eventWindows, comparison);
const rankedEvents = rankEventComparisons(eventResults);
const provinces = await loadProvinceMaps();
const deprivation = await loadProvinceDeprivations(provinces);
const residence = await loadProvinceResidence(provinces);
const gapDrivers = decomposeResidenceGaps(residence);
const driverMapViews = gapDriverMapViews(gapDrivers.slice(1));
const rankingById = new Map(rankedEvents.map(result => [result.event.id, result]));

function dot(x, y, i) {
  if (i === 0) return '<circle cx="' + x + '" cy="' + y + '" r="5" fill="' + colors[i] + '"/>';
  const vertices = i === 1 ? [[0,-6],[6,0],[0,6],[-6,0]] : [[0,-7],[6,5],[-6,5]];
  return '<polygon points="' + vertices.map(([dx,dy]) => [x+dx,y+dy].join(',')).join(' ') + '" fill="' + colors[i] + '"/>';
}

function ratePlot(key, label, period, lang, gapLabel) {
  const [min, max, step, ceiling = 30, tick = ceiling === 30 ? 5 : 10] = period;
  const left = 43, right = 500, top = 12, bottom = 212;
  const x = year => left + (year - min) / (max - min) * (right - left);
  const y = rate => bottom - rate / ceiling * (bottom - top);
  const format = number => new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang, { useGrouping:false }).format(number);
  let grid = gapLabel ? '<rect x="' + x(1972) + '" y="' + top + '" width="' + (x(1984)-x(1972)) + '" height="' + (bottom-top) +
    '" fill="#f1ede0"/><text x="' + x(1978) + '" y="31" text-anchor="middle" font-size="12" direction="' +
    (lang === 'ar' ? 'rtl' : 'ltr') + '">' + esc(gapLabel) + '</text>' : '';
  if (key === 'monetary') {
    grid += '<rect x="' + x(2022.5) + '" y="' + top + '" width="' + (x(2025)-x(2022.5)) +
      '" height="' + (bottom-top) + '" fill="#f1ede0"/>';
  }
  for (let value=0; value<=ceiling; value+=tick) {
    grid += '<path d="M' + left + ' ' + y(value) + 'H' + right + '" stroke="#dce5de"/><text x="35" y="' + (y(value)+4) + '" text-anchor="end">' + format(value) + '%</text>';
  }
  for (let year=min; year<=max; year+=step) {
    grid += '<text x="' + x(year) + '" y="233" text-anchor="middle">' + format(year) + '</text>';
  }
  let marks = '';
  for (const row of data[key]) {
    const [year, ...rest] = row;
    const values = key === 'pip' ? [rest[0]] : rest.slice(0,3);
    const sourcePeriod = archiveKeys.includes(key) || surveyKeys.includes(key) ? row[4] : format(year);
    marks += values.map((rate, i) => rate == null ? '' : '<g><title>' + esc(sourcePeriod) + ' · ' + format(rate) + '%</title>' +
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
      '<th scope="row">' + esc(cell) + '</th>' : '<td>' + esc(cell == null ? '—' : typeof cell === 'number' ? format.format(cell) + '%' : cell) + '</td>').join('') +
    '</tr>').join('') + '</tbody></table></div>';
}

function comparisonFigure(text, lang, base) {
  const copy = text.comparison;
  const x = year => 64 + (year - 1959) * 810 / 66;
  const y = rate => 415 - rate * 4.1;
  const number = new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang, { useGrouping:false });
  const gaps = comparisonGaps.map(({ start, end }) =>
    '<rect class="gap-band" x="' + x(start) + '" y="136" width="' + (x(end)-x(start)) + '" height="279" fill="#f1e9d7"/>').join('');
  const grid = [0,10,20,30,40,50,60].map(rate =>
    '<path d="M64 ' + y(rate) + 'H874" stroke="#dce5de"/><text x="53" y="' + (y(rate)+5) +
    '" text-anchor="end">' + number.format(rate) + '%</text>').join('');
  const years = [1959,1970,1980,1990,2000,2010,2020,2025].map(year =>
    '<text x="' + x(year) + '" y="439" text-anchor="middle">' + number.format(year) + '</text>').join('');
  const boundaries = comparisonBreaks.map(({ year, label }) =>
    '<path d="M' + x(year) + ' 136V415" stroke="#68757b" stroke-dasharray="4 5" opacity=".8"/><text x="' + x(year) +
    '" y="123" text-anchor="middle" font-size="13">' + esc(label) + '</text>').join('');
  const marks = comparison.map(({ year, period, rates, kind }) => rates.map((rate, index) => {
    const px = x(year);
    const py = y(rate);
    const mark = kind === 'survey' ? dot(px,py,index) :
      '<path d="M' + (px-4) + ' ' + (py-4) + 'l8 8m0 -8l-8 8" stroke="' + colors[index] + '" stroke-width="2.2" fill="none"/>';
    return '<g><title>' + esc(period + ' · ' + text.coverage[index] + ' · ' + number.format(rate) + '% · ' + copy[kind]) +
      '</title>' + mark + '</g>';
  }).join('')).join('');
  const legend = text.coverage.map((label,i) => '<li><span class="symbol" aria-hidden="true" style="color:' +
    colors[i] + '">' + symbols[i] + '</span> ' + esc(label) + '</li>').join('') +
    ['estimate','break','gap'].map((key,i) => '<li><span class="symbol comparison-key key-' + key + '" aria-hidden="true">' +
      ['×','┊',''][i] + '</span> ' + esc(copy[key]) + '</li>').join('') +
    ['reform','shock'].map((kind,i) => '<li><span class="symbol key-' + kind + '" aria-hidden="true">' +
      ['+','✳'][i] + '</span> ' + esc(text.timeline[kind]) + '</li>').join('');
  const rows = [
    ...comparison.map(({ year, period, rates, kind }) => ({ year, values:[period, ...rates, copy[kind]] })),
    ...comparisonGaps.map(({ start, period }) => ({ year:start, values:[period, null, null, null, copy.gap] })),
  ].sort((a,b) => a.year - b.year).map(({ values }) => values);
  return '<figure class="comparison"><ul class="legend">' + legend +
    '</ul><div class="plot-scroll"><svg class="plot" role="group" aria-label="' + esc(copy.title) +
    '" viewBox="0 0 904 460" font-size="15">' + eventMarkers(x, lang) + gaps + grid + years + boundaries + marks +
    '</svg></div><figcaption>' + copy.notes.map(note => '<p>' + esc(note) + '</p>').join('') +
    '<p><a href="#reforms-and-shocks">' + esc(text.timeline.title) + '</a> · ' +
    '<a href="#event-coverage-ranking">' + esc(text.eventRanking.title) + '</a> · ' +
    '<a href="#event-change-chart">' + esc(text.eventChart.title) + '</a> · ' +
    '<a href="#event-comparisons">' + esc(text.eventComparison.title) + '</a> · ' +
    '<a href="#comparison-analysis">' + esc(text.comparisonAnalysis.title) + '</a> · <a href="' + base + 'data/comparison.csv">' +
    esc(copy.download) + '</a> · <a href="https://github.com/amarh/MoroccanPoverty/blob/main/methodology.md#long-run-comparison-by-residence-19592025">' +
    esc(copy.methods) + '</a></p></figcaption><details><summary>' + esc(text.showData) + '</summary>' +
    table([text.sourcePeriod, ...text.coverage, text.coverageFlag], rows, lang) + '</details></figure>';
}

function eventMarkers(x, lang) {
  return ['reform', 'shock'].map((kind, index) => {
    const y = 30 + index * 54;
    let previousX = -Infinity;
    let below = false;
    const markers = timeline.filter(event => event.kind === kind).map(({ id, year, date, title }) => {
      const px = x(year);
      below = px - previousX < 25 && !below;
      previousX = px;
      const label = id + ' · ' + date + ' · ' + title[lang];
      return '<a class="event-marker key-' + kind + '" href="#event-' + id + '" aria-label="' + esc(label) + '">' +
        '<title>' + esc(label) + '</title><g transform="translate(' + px + ' ' + y + ')">' +
        '<circle r="10" fill="transparent"/><path d="M-5 0H5M0 -5V5' +
        (kind === 'shock' ? 'M-4 -4L4 4M4 -4L-4 4' : '') + '" stroke="currentColor" stroke-width="2"/>' +
        '<text y="' + (below ? 22 : -13) + '" text-anchor="middle" font-size="13" direction="ltr">' + id + '</text></g></a>';
    }).join('');
    return '<path d="M64 ' + y + 'H874" stroke="#dce5de"/>' + markers;
  }).join('');
}

function comparisonTimeline(text, lang, base) {
  const copy = text.timeline;
  const headings = [copy.reference, copy.date, copy.event, copy.description, copy.source];
  const rows = timeline.map(({ id, kind, date, title, note, source: [name, url] }) =>
    '<tr id="event-' + id + '"><th scope="row"><bdi>' + id + '</bdi></th><td><bdi>' + esc(date) +
    '</bdi></td><td><strong>' + esc(title[lang]) + '</strong><br><span class="key-' + kind + '">' + esc(copy[kind]) +
    '</span><br><a href="#window-' + id + '">' + esc(text.eventComparison.open) + '</a></td><td>' + esc(note[lang]) + '</td><td><a href="' + esc(url) + '" aria-label="' +
    esc(copy.source + ' · ' + title[lang]) + '" title="' + esc(name) + '">' + esc(copy.source) + '</a></td></tr>').join('');
  return '<section class="comparison-analysis" aria-labelledby="reforms-and-shocks"><h3 id="reforms-and-shocks">' +
    esc(copy.title) + '</h3><p>' + esc(copy.intro) + '</p><div class="table-scroll timeline-table"><table><thead><tr>' +
    headings.map(label => '<th scope="col">' + esc(label) + '</th>').join('') + '</tr></thead><tbody>' + rows +
    '</tbody></table></div><p><a href="' + base + 'data/timeline.csv">' + esc(copy.download) + '</a></p></section>';
}

function eventChangeFigure(text, lang, ranking = false) {
  const copy = ranking ? text.eventRanking : text.eventChart;
  const events = ranking ? rankedEvents.filter(result => result.ranks) : eventResults;
  const id = ranking ? 'event-coverage-ranking' : 'event-change-chart';
  const rtl = lang === 'ar';
  const locale = rtl ? 'ar-MA' : lang;
  const tick = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
  const decimal = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const { min, max, majorUnit } = eventChangeScale;
  const left = ranking ? 391 : 361;
  const right = 802, top = 52, rowHeight = 48;
  const bottom = top + rowHeight * events.length;
  const x = value => left + (value - min) * (right - left) / (max - min);
  const ticks = [];
  for (let value = min; value <= max; value += majorUnit) {
    ticks.push('<path d="M' + x(value) + ' ' + (top - 7) + 'V' + bottom + '" stroke="' +
      (value === 0 ? '#50605a' : '#dce5de') + '"/><text x="' + x(value) + '" y="34" text-anchor="middle">' +
      tick.format(value) + '</text>');
  }
  const rows = events.map(({ event, before, after, annualized, rankingAnnualized, ranks, flags }, index) => {
    const rowTop = top + index * rowHeight;
    const mid = rowTop + rowHeight / 2;
    const name = event.title[lang];
    const values = ranking ? rankingAnnualized : annualized;
    const description = values ? values.map((value, i) =>
      text.coverage[i] + ' ' + decimal.format(value) + ' ' + text.eventChart.perYear +
      (ranks && ranking ? ' · ' + copy.rank + ' ' + ranks[i] : '')).join(' · ') : copy.missing;
    const marks = values ? values.map((value, i) => {
      const y = mid + (i - 1) * 12;
      const end = x(value);
      const zero = x(0);
      return '<rect class="event-change-bar" x="' + Math.min(end, zero) + '" y="' + (y - 4.5) + '" width="' +
        Math.abs(end - zero) + '" height="9" rx="1.5" fill="' + colors[i] + '"/>' +
        (value === 0 ? '<circle cx="' + zero + '" cy="' + y + '" r="3" fill="' + colors[i] + '"/>' : '') +
        '<text x="' + (end + (value < 0 ? -6 : 6)) + '" y="' + (y + 4) + '" text-anchor="' +
        (value < 0 ? 'end' : 'start') + '" font-size="11">' +
        (ranking ? '#' + ranks[i] + ' · ' : '') + decimal.format(value) + '</text>';
    }).join('') : '<rect class="event-change-missing" x="' + left + '" y="' + (rowTop + 5) + '" width="' +
      (right - left) + '" height="' + (rowHeight - 10) + '" rx="3" fill="#f1e9d7"/><text x="' + (left + right) / 2 +
      '" y="' + (mid + 4) + '" text-anchor="middle">' + esc(copy.missing) + '</text>';
    const limits = flags.filter(flag => flag !== 'missing');
    return '<g class="event-change-row"><path d="M16 ' + (rowTop + rowHeight) + 'H1038" stroke="#e8ece8"/>' +
      '<a class="event-chart-link" href="#window-' + event.id + '" aria-label="' + esc(event.id + ' · ' + name + ' · ' + description) + '">' +
      '<title>' + esc(name + ' · ' + description) + '</title><text x="' + (rtl ? 338 : 19) + '" y="' + (mid - 3) +
      '" direction="' + (rtl ? 'rtl' : 'ltr') + '" font-size="13" font-weight="650">' + esc(name) + '</text>' +
      '<text x="' + (rtl ? 338 : 19) + '" text-anchor="' + (rtl ? 'end' : 'start') + '" y="' +
      (mid + 13) + '" font-size="11" direction="ltr">' + event.id + ' · ' +
      esc(before.period + ' → ' + (after?.period ?? '—')) + '</text></a>' + marks +
      limits.map((flag, i) => '<text x="' + (rtl ? 1038 : 824) + '" y="' + (mid + 4 + (i - (limits.length - 1) / 2) * 13) +
        '" direction="' + (rtl ? 'rtl' : 'ltr') + '" font-size="11" class="' +
        (['gap', 'break', 'instrument', 'overlap'].includes(flag) ? 'event-chart-warning' : '') + '">' +
        esc(text.eventComparison.flags[flag]) + '</text>').join('') + '</g>';
  }).join('');
  const legend = text.coverage.map((label, index) => '<li><span class="symbol" aria-hidden="true" style="color:' +
    colors[index] + '">■</span> ' + esc(label) + '</li>').join('');
  return '<figure id="' + id + '" class="event-change-figure" aria-labelledby="' + id + '-title">' +
    '<h3 id="' + id + '-title">' + esc(copy.title) + '</h3>' + (ranking ? '<p>' + esc(copy.intro) + '</p>' : '') +
    '<ul class="legend">' + legend +
    '</ul><div class="plot-scroll"><svg class="plot" role="group" aria-label="' + esc(copy.title) +
    '" viewBox="0 0 1054 ' + (bottom + 10) + '" font-size="12"><text x="' + (left + right) / 2 +
    '" y="15" text-anchor="middle">' + esc(copy.axis) + '</text>' + ticks.join('') + rows +
    '</svg></div><figcaption><p>' + esc(copy.note) + '</p><p>' +
    (ranking ? '<a href="' + earlyRankingSeries + '">' + esc(copy.early) + '</a> · <a href="' + laterRankingSeries +
      '">' + esc(copy.late) + '</a> · <a href="#event-ranking-screen">' + esc(copy.screen) :
      '<a href="#event-change-analysis">' + esc(text.eventAnalysis.title) + '</a> · <a href="#event-comparison-table">' + esc(copy.table)) +
    '</a></p></figcaption></figure>';
}

function eventRankingScreen(text, lang) {
  const copy = text.eventRanking;
  const format = new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang, {
    minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero',
  });
  const labels = [text.eventComparison.event, copy.state, ...text.coverage, text.eventComparison.limits];
  const rows = rankedEvents.map(({ event, status, ranks, rankingAnnualized, flags }) =>
    '<tr><th scope="row"><a href="#window-' + event.id + '"><bdi>' + event.id + '</bdi></a> · ' +
    esc(event.title[lang]) + '</th><td>' + esc(copy.status[status]) + '</td>' +
    text.coverage.map((_, index) => '<td>' + (ranks ? '<bdi>#' + ranks[index] + ' · ' +
      format.format(rankingAnnualized[index]) + '</bdi> ' + esc(text.eventChart.perYear) : '—') + '</td>').join('') +
    '<td>' + flags.map(flag => esc(text.eventComparison.flags[flag])).join(' · ') + '</td></tr>').join('');
  return '<details id="event-ranking-screen" open><summary>' + esc(copy.screen) +
    '</summary><div class="table-scroll timeline-table"><table><thead><tr>' +
    labels.map(label => '<th scope="col">' + esc(label) + '</th>').join('') + '</tr></thead><tbody>' +
    rows + '</tbody></table></div></details>';
}

function eventChangeAnalysis(text, lang) {
  const copy = text.eventAnalysis;
  const events = new Map(timeline.map(event => [event.id, event]));
  const sections = copy.sections.map(([title, body, ids]) => {
    const links = ids.map(id => '<a href="#window-' + id + '" title="' + esc(events.get(id).title[lang]) +
      '"><bdi>' + id + '</bdi></a>').join(' · ');
    return '<h4>' + esc(title) + '</h4><p>' + esc(body) + ' ' + links + '</p>';
  }).join('');
  return '<section class="comparison-analysis" aria-labelledby="event-change-analysis"><h3 id="event-change-analysis">' +
    esc(copy.title) + '</h3><p>' + esc(copy.lead) + '</p>' + sections +
    '<p><a href="https://github.com/amarh/MoroccanPoverty/blob/main/analysis/event-changes.md">' +
    esc(copy.repo) + '</a></p></section>';
}

function beforeAfterEvents(text, lang, base) {
  const copy = text.eventComparison;
  const locale = lang === 'ar' ? 'ar-MA' : lang;
  const rateFormat = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const changeFormat = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
  const annualFormat = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const durationFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const period = point => point ? '<a href="' + esc(data.sources[point.source][1]) + '" title="' +
    esc(comparisonSources[point.source]) + '"><bdi>' + esc(point.period) + '</bdi></a>' : '—';
  const rows = eventResults.map(({ event, before, after, changes, years, annualized, flags, note }) => {
    const rates = before.rates.map((rate, index) => '<td><span class="event-rates"><bdi>' + rateFormat.format(rate) +
      '%</bdi> ' + (lang === 'ar' ? '←' : '→') + ' ' + (after ? '<bdi>' + rateFormat.format(after.rates[index]) + '%</bdi>' : '—') +
      '</span>' + (changes ? '<br><span class="event-change"><bdi>' + changeFormat.format(changes[index]) +
      '</bdi> ' + esc(copy.pp) + ' · </span><strong class="event-change"><bdi>' + annualFormat.format(annualized[index]) +
      '</bdi> ' + esc(text.eventChart.perYear) + '</strong>' : '') + '</td>').join('');
    return '<tr id="window-' + event.id + '"><th scope="row"><a href="#event-' + event.id + '"><bdi>' + event.id +
      '</bdi></a> · ' + esc(event.title[lang]) + '</th><td>' + period(before) + '</td><td>' + period(after) + '</td><td>' +
      (years == null ? '—' : durationFormat.format(years)) + '</td>' +
      rates + '<td><strong>' + flags.map(flag => esc(copy.flags[flag])).join(' · ') + '</strong><br>' +
      esc(note[lang]) + '</td></tr>';
  }).join('');
  const headers = [copy.event, copy.before, copy.after, text.eventChart.duration, ...text.coverage, copy.limits];
  return '<section class="comparison-analysis event-comparisons" aria-labelledby="event-comparisons"><h3 id="event-comparisons">' +
    esc(copy.title) + '</h3><p>' + esc(copy.intro) + '</p>' + eventChangeFigure(text, lang, true) +
    eventRankingScreen(text, lang) + eventChangeFigure(text, lang) + eventChangeAnalysis(text, lang) +
    '<div id="event-comparison-table" class="table-scroll timeline-table"><table><thead><tr>' +
    headers.map(label => '<th scope="col">' + esc(label) + '</th>').join('') + '</tr></thead><tbody>' + rows +
    '</tbody></table></div><p><a href="' + base + 'data/event-comparisons.csv">' + esc(copy.download) + '</a></p></section>';
}

function comparisonAnalysis(text, lang) {
  const analysis = text.comparisonAnalysis;
  const gapFormat = new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang, { minimumFractionDigits:1, maximumFractionDigits:1 });
  const rows = comparison.filter(point => point.kind === 'survey').map(({ period, rates }) =>
    [period, ...rates, gapFormat.format(rates[2] - rates[1])]);
  const sections = analysis.sections.map(({ title, body, sources }) =>
    '<h4>' + esc(title) + '</h4><p>' + esc(body) +
    sources.map(([id,label]) => ' <a href="' + esc(data.sources[id][1]) + '">' + esc(label) + '</a>').join('') + '</p>').join('');
  return '<section class="comparison-analysis" aria-labelledby="comparison-analysis"><h3 id="comparison-analysis">' +
    esc(analysis.title) + '</h3><p>' + esc(analysis.lead) + '</p>' + sections +
    '<details><summary>' + esc(analysis.gapTable) + '</summary>' +
    table([text.sourcePeriod, ...text.coverage, analysis.gapColumn], rows, lang) + '</details><p>' +
    '<a href="https://github.com/amarh/MoroccanPoverty/blob/main/analysis/comparison-1959-2025.md">' +
    esc(analysis.repoLink) + '</a></p></section>';
}

function figure(key, text, lang) {
  const [title, note, linkLabel] = text.figures[key];
  const region = key === 'regions';
  const pip = key === 'pip';
  const archive = archiveKeys.includes(key);
  const survey = surveyKeys.includes(key);
  const modernRate = modernRateKeys.has(key);
  const nowcast = key === 'wbNowcast';
  const bank = key === 'historicalBank';
  const legend = region ? ['2014', '2024'] : pip ? ['1984–1998','2000–2013'] : nowcast ? text.pppLines : text.coverage;
  const periods = {
    monetary:[2000,2025,5], supplementalMonetary:[2000,2025,5], ondhPanel:[2011,2019,2,15,3],
    monetaryVulnerability:[2000,2025,5,35,5], extremePoverty:[2010,2025,5,2,0.5],
    surveyMpi:[2000,2025,5,80,10], legacyCensusMpi:[2000,2025,5,50,10],
    wbNowcast:[2021,2026,1,50,10], pip:[1980,2025,10], census:[2010,2025,5],
  };
  const plot = region ? regionPlot(title,lang) : ratePlot(key,title,archive ? [1955,1990,5,70] : survey ? [1984,2000,4] : periods[key],lang,
    archive && !bank ? text.archiveGap : '');
  const headers = region ? text.regionalHeaders : pip ? [text.year, text.coverage[0], text.spell] :
    [archive || survey ? text.sourcePeriod : text.year, ...(nowcast ? text.pppLines : text.coverage),
      ...(archive || survey || modernRate ? [text.coverageFlag] : []), ...(bank ? text.thresholds : [])];
  const rows = data[key].map(row => {
    if (region) return [row[lang === 'ar' ? 1 : 0], ...row.slice(2)];
    if (pip) return [row[0], row[1], row[4]];
    if (archive) return [row[4], ...row.slice(1,4), text.archiveFlags[row[5]], ...row.slice(6).map(value => '$' + value)];
    if (survey) return [row[4], ...row.slice(1,4), text.surveyFlags[row[5]]];
    if (modernRate) return [...row.slice(0,4), text.modernFlags[row[4]] ?? row[4]];
    return row.slice(0,4);
  });
  const heading = 'h3';
  const sources = key === 'supplementalMonetary' ?
    [...new Set(data[key].map(row => row[5]))].map((id,i) => [data.sources[id][1], text.supplementalLinks[i]]) :
    [[data.sources[key][1], linkLabel]];
  return '<figure' + (region ? ' class="wide"' : '') + '><' + heading + '>' + esc(title) + '</' + heading + '><ul class="legend">' +
    legend.map((label,i) => bank && i === 0 ? '' : '<li><span class="symbol" aria-hidden="true" style="color:' + colors[i] + '">' + (region ? '■' : symbols[i]) +
      '</span> ' + esc(label) + '</li>').join('') + '</ul><div class="plot-scroll">' + plot +
    '</div><figcaption><p>' + esc(note) + '</p>' + sources.map(([link,label]) => '<a href="' + esc(link) + '">' + esc(label) + '</a>').join(' · ') +
    '</figcaption><details><summary>' +
    esc(text.showData) + '</summary>' + table(headers, rows,lang) + '</details></figure>';
}

function archiveContext(text, lang) {
  const number = new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang);
  const rows = data.historicalContext.map(([year, id, value, unit]) =>
    [year, text.contextMetrics[id], number.format(value) + (unit === 'percent of expenditure' ? '%' : '')]);
  return '<article class="archive-context"><h3>' + esc(text.contextTitle) + '</h3><p>' + esc(text.contextNote) + '</p>' +
    table(text.contextHeaders, rows, lang) +
    ['rabat1954', 'surveyHistory'].map((key, i) => '<p><a href="' + esc(data.sources[key][1]) + '">' + esc(text.contextLinks[i]) + '</a></p>').join('') + '</article>';
}

function mapContext(text, lang) {
  const [title, note, linkLabel] = text.figures.map1994;
  const rows = data.map1994.map(row => [row[4], ...row.slice(1,4)]);
  return '<article class="archive-context"><h3>' + esc(title) + '</h3><p>' + esc(note) + '</p>' +
    table([text.year, ...text.coverage], rows, lang) +
    '<p><a href="' + esc(data.sources.map1994[1]) + '">' + esc(linkLabel) + '</a></p>' +
    '<p><a href="' + esc(data.sources.map1994Method[1]) + '">' + esc(text.mapMethod) + '</a></p></article>';
}

function provinceAtlas(text, lang, base) {
  const copy = text.provinces;
  const locale = lang === 'ar' ? 'ar-MA' : lang;
  const name = province => lang === 'ar' ? province.ar : province.name;
  const number = new Intl.NumberFormat(locale);
  const rate = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const delta = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
  const defs = '<svg class="atlas-geometry" width="0" height="0" aria-hidden="true"><defs>' + provinces.map(province =>
    '<path id="shape-' + province.code + '" fill-rule="evenodd" d="' + province.path + '"/>').join('') + '</defs></svg>';
  const views = atlasViews.map((view, index) => {
    const title = copy.titles[index];
    const labels = view.key === 'above' ? copy.above : view.labels.map(label => label === 'Increase' ? copy.rose : label);
    const units = provinces.map(province => {
      const value = province[view.key];
      const formatted = view.key === 'above' ? labels[value] : view.key.startsWith('rate') ? rate.format(value) + '%' :
        view.key.startsWith('count') ? '≈' + number.format(value) : rate.format(value);
      return '<a href="#province-' + province.code + '" tabindex="-1"><title>' + esc(name(province) + ' · ' + formatted) +
        '</title><use href="#shape-' + province.code + '" fill="' + provinceColor(province, view) + '"/></a>';
    }).join('');
    const legend = labels.map((label, i) => '<li><span aria-hidden="true" style="background:' +
      view.colors[i] + '"></span><bdi>' + esc(label) + '</bdi></li>').join('');
    const standalone = {rate2024: 'poverty-rate-2024', count2024: 'people-affected-2024'}[view.key];
    const open = standalone ? '<p><a href="' + base + 'assets/reports/maps-2024/' + lang + '/' + standalone +
      '.png" target="_blank" rel="noopener">' + esc(webHighlights[lang].open) + '</a></p>' : '';
    return '<figure><h3>' + esc(title) + '</h3><svg class="province-map" role="img" aria-label="' +
      esc(title) + '" viewBox="0 0 ' + mapWidth + ' ' + mapHeight + '">' + units +
      '</svg><ul class="atlas-legend">' + legend + '</ul>' + open + '</figure>';
  }).join('');
  const headings = [copy.place, ...copy.titles.slice(0, 2), copy.change, ...copy.titles.slice(2, 4), copy.countChange, copy.titles[5]];
  const rows = [...provinces].sort((a,b) => b.rate2024 - a.rate2024).map(province => {
    const data = [rate.format(province.rate2014) + '%', rate.format(province.rate2024) + '%',
      delta.format(-province.fall), '≈' + number.format(province.count2014), '≈' + number.format(province.count2024),
      (province.countChange > 0 ? '+' : '') + number.format(province.countChange), copy.above[province.above]];
    return '<tr id="province-' + province.code + '"><th scope="row">' + esc(name(province)) + '</th>' +
      data.map(value => '<td><bdi>' + esc(value) + '</bdi></td>').join('') + '</tr>';
  }).join('');
  const sources = Object.values(provinceSources).map((url, index) => '<a href="' + esc(url) + '">' +
    esc(copy.sources[index]) + '</a>').join(' · ');
  const analysis = text.provinceAnalysis;
  const namesByCode = new Map(provinces.map(province => [province.code, name(province)]));
  const sections = analysis.sections.map(([title, body, codes]) => '<h4>' + esc(title) + '</h4><p>' + esc(body) +
    '</p><p class="province-analysis-links">' + codes.map(code => '<a href="#province-' + code + '">' +
      esc(namesByCode.get(code)) + '</a>').join(' · ') + '</p>').join('');
  const analysisSection = '<section class="comparison-analysis" aria-labelledby="province-analysis"><h3 id="province-analysis">' +
    esc(analysis.title) + '</h3>' + sections + '<p><a href="https://github.com/amarh/MoroccanPoverty/blob/main/analysis/provincial-poverty-2014-2024.md">' +
    esc(analysis.report) + '</a></p></section>';
  return '<section class="archives province-atlas" id="province-poverty"><h2>' + esc(copy.title) + '</h2><p>' +
    esc(copy.intro) + '</p><p>' + esc(copy.findings) + '</p><p><a href="#province-analysis">' + esc(analysis.title) +
    '</a> · <a href="#province-deprivations">' + esc(text.deprivations.title) + '</a> · <a href="#province-data">' + esc(copy.table) +
    '</a> · <a href="' + base + 'data/provinces.csv">' + esc(copy.download) + '</a></p>' + defs +
    '<div class="figures atlas-grid">' + views + '</div><p>' + esc(copy.method) + '</p><p>' + sources +
    ' · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a></p>' + analysisSection +
    '<div class="table-scroll" id="province-data"><table><thead><tr>' +
    headings.map(label => '<th scope="col">' + esc(label) + '</th>').join('') +
    '</tr></thead><tbody>' + rows + '</tbody></table></div></section>';
}

function deprivationSection(text, lang, base) {
  const copy = text.deprivations;
  const [national, ...areas] = deprivation;
  const locale = lang === 'ar' ? 'ar-MA' : lang;
  const rate = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const points = new Intl.NumberFormat(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const areaName = unit => lang === 'ar' ? unit.ar : unit.code === '0' ? text.coverage[0] : unit.name;
  const headers = labels => '<thead><tr>' + labels.map(label => '<th scope="col">' + esc(label) + '</th>').join('') + '</tr></thead>';
  const cells = values => values.map(value => '<td><bdi>' + esc(value) + '</bdi></td>').join('');
  const nationalBars = ['fallShare', 'share2024'].map((field, index) =>
    '<figure><h4>' + esc(index === 0 ? copy.fallShare : copy.remaining) + '</h4><ul class="dimension-bars">' +
    national.dimensions.map((item, i) => '<li><span>' + esc(copy.dimensions[i]) + '</span><bdi>' + rate.format(item[field]) +
      '%</bdi><span class="dimension-track" aria-hidden="true"><span style="width:' + item[field] + '%;background:' +
      dimensionColors[i] + '"></span></span></li>').join('') + '</ul></figure>').join('');
  const residualTypes = [...new Set(areas.map(unit => unit.leading2024Indicator))].sort((a,b) => a-b);
  const maps = [
    { title: copy.mapFall, labels: copy.dimensions, colors: dimensionColors, category: unit => unit.leadingFallDimension },
    { title: copy.mapRemaining, labels: residualTypes.map(index => copy.indicators[index]),
      colors: residualTypes.map(index => dimensionColors[indicatorDimensions[index]]),
      category: unit => residualTypes.indexOf(unit.leading2024Indicator) },
  ].map(({ title, labels, colors, category }) => {
    const shapes = areas.map(unit => {
      const index = category(unit);
      return '<a href="#dimension-' + unit.code + '" tabindex="-1"><title>' + esc(areaName(unit) + ' · ' + labels[index]) +
        '</title><use href="#shape-' + unit.code + '" fill="' + colors[index] + '"/></a>';
    }).join('');
    const legend = labels.map((label, index) => '<li><span aria-hidden="true" style="background:' + colors[index] +
      '"></span>' + esc(label) + '</li>').join('');
    return '<figure><h4>' + esc(title) + '</h4><svg class="province-map deprivation-map" role="img" aria-label="' +
      esc(title) + '" viewBox="0 0 ' + mapWidth + ' ' + mapHeight + '">' + shapes + '</svg><ul class="atlas-legend">' +
      legend + '</ul></figure>';
  }).join('');
  const dimensionHeaders = [copy.area, '2014 ' + copy.index, '2024 ' + copy.index,
    ...copy.dimensions.map(dimension => dimension + ' · ' + copy.fallShare),
    ...copy.dimensions.map(dimension => dimension + ' · ' + copy.remaining)];
  const dimensionRows = deprivation.map(unit => '<tr id="dimension-' + unit.code + '"><th scope="row">' + esc(areaName(unit)) +
    '</th>' + cells([points.format(unit.mpi2014), points.format(unit.mpi2024),
      ...unit.dimensions.map(item => rate.format(item.fallShare)),
      ...unit.dimensions.map(item => rate.format(item.share2024))]) + '</tr>').join('');
  const indicatorHeaders = [copy.indicator, copy.fallPoints, copy.fallShare, copy.remaining, copy.prev2014, copy.prev2024];
  const indicatorTables = deprivation.map(unit => '<section data-indicator-panel="' + unit.code + '"><h4>' + esc(areaName(unit)) +
    '</h4><div class="table-scroll"><table>' + headers(indicatorHeaders) + '<tbody>' +
    unit.indicators.map((item, index) => '<tr><th scope="row">' + esc(copy.indicators[index]) + '</th>' +
      cells([points.format(item.fallPoints), rate.format(item.fallShare), rate.format(item.share2024),
        rate.format(item.prevalence2014), rate.format(item.prevalence2024)]) + '</tr>').join('') +
    '</tbody></table></div></section>').join('');
  return '<section class="archives province-atlas" id="province-deprivations"><h2>' + esc(copy.title) + '</h2><p>' +
    esc(copy.intro) + '</p><p>' + esc(copy.findings) + '</p><div class="figures atlas-grid" aria-label="' +
    esc(copy.national) + '">' + nationalBars + '</div><p>' + esc(copy.local) + '</p><p>' + esc(copy.persisted) + '</p><div class="figures atlas-grid">' + maps +
    '</div><p><a href="#province-dimension-table">' + esc(copy.provinceTable) + '</a> · <a href="#province-indicator-table">' +
    esc(copy.indicatorTable) + '</a></p><div class="table-scroll" id="province-dimension-table"><table>' + headers(dimensionHeaders) +
    '<tbody>' + dimensionRows + '</tbody></table></div><details id="province-indicator-table"><summary>' + esc(copy.indicatorTable) +
    '</summary><p><label for="indicator-area">' + esc(copy.area) + '</label> <select id="indicator-area">' +
    deprivation.map(unit => '<option value="' + unit.code + '">' + esc(areaName(unit)) + '</option>').join('') +
    '</select></p>' + indicatorTables + '</details><p>' + esc(copy.scope) + '</p><p><a href="' + base +
    'data/province-dimensions.csv">' + esc(copy.dimensionsCsv) + '</a> · <a href="' + base + 'data/province-indicators.csv">' +
    esc(copy.indicatorsCsv) + '</a> · <a href="' + esc(provinceSources.rates) + '">' + esc(text.provinces.sources[0]) + '</a></p>' +
    '<script>{const area=document.querySelector("#indicator-area");const panels=document.querySelectorAll("[data-indicator-panel]");' +
    'const show=()=>{for(const panel of panels)panel.hidden=panel.dataset.indicatorPanel!==area.value;};' +
    'area.addEventListener("change",show);show();}</script></section>';
}

function residenceSection(text, lang, base) {
  const copy = text.residenceGaps;
  const dimensions = text.deprivations.dimensions;
  const [national, ...areas] = residence;
  const display = new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang, {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  const format = value => value == null ? '—' : display.format(value);
  const name = unit => lang === 'ar' ? unit.ar : unit.code === '0' ? text.coverage[0] : unit.name;
  const coverage = unit => unit.missing.map(key => copy[key.slice(0, -4)] + ' ' + key.slice(-4)).join(' · ');
  const head = labels => '<thead><tr>' + labels.map(label => '<th scope="col">' + esc(label) + '</th>').join('') + '</tr></thead>';
  const numericCells = item => [item.urban2014, item.rural2014, item.gap2014, item.urban2024, item.rural2024, item.gap2024, item.change]
    .map(value => '<td><bdi>' + format(value) + '</bdi></td>').join('') + '<td>' + esc(copy.trends[item.trend]) + '</td>';
  const gapHeaders = ['2014','2024'].flatMap(year => [copy.urban,copy.rural,copy.gap].map(label => label + ' ' + year));
  gapHeaders.push(copy.change, copy.trend);
  const missingCell = unit => '<td class="gap-coverage">' + esc(coverage(unit) || '—') + '</td>';
  const maps = dimensions.map((dimension, index) => [
    { field: 'trend', title: copy.trend, colors: trendColors, labels: copy.trends },
    { field: 'level', title: copy.level, colors: levelColors, labels: copy.levels },
  ].map(({ field, title, colors, labels }) => {
    const heading = dimension + ' · ' + title;
    const paths = areas.map(unit => {
      const item = unit.dimensions[index];
      const tooltip = name(unit) + ' · ' + format(item.gap2014) + ' → ' + format(item.gap2024) +
        (unit.missing.length ? ' · ' + copy.missing + ' · ' + coverage(unit) : '');
      return '<a href="#res-gap-' + unit.code + '-' + index + '" tabindex="-1"><title>' + esc(tooltip) +
        '</title><use href="#shape-' + unit.code + '" fill="' + colors[item[field]] + '"/></a>';
    }).join('');
    const legend = Object.entries(colors).map(([key, color]) =>
      '<li><span aria-hidden="true" style="background:' + color + '"></span>' + esc(labels[key]) + '</li>').join('');
    return '<figure><h4>' + esc(heading) + '</h4><svg class="province-map residence-map" role="img" aria-label="' +
      esc(heading) + '" viewBox="0 0 ' + mapWidth + ' ' + mapHeight + '">' + paths + '</svg><ul class="atlas-legend">' +
      legend + '</ul></figure>';
  }).join('')).join('');
  const nationalRows = national.dimensions.map((item,i) => '<tr><th scope="row">' + esc(dimensions[i]) + '</th>' +
    numericCells(item) + '</tr>').join('');
  const provinceRows = areas.map(unit => unit.dimensions.map((item,i) =>
    '<tr id="res-gap-' + unit.code + '-' + i + '"><th scope="row">' + esc(name(unit)) + '</th><td>' +
    esc(dimensions[i]) + '</td>' + numericCells(item) + missingCell(unit) + '</tr>').join('')).join('');
  const indicatorPanels = residence.map(unit =>
    '<section data-residence-panel="' + unit.code + '"><h4>' + esc(name(unit)) + '</h4>' +
    (unit.missing.length ? '<p>' + esc(copy.missing + ' · ' + coverage(unit)) + '</p>' : '') +
    '<div class="table-scroll"><table>' + head([text.deprivations.indicator, ...gapHeaders]) + '<tbody>' +
    unit.indicators.map((item, i) => '<tr><th scope="row">' + esc(text.deprivations.indicators[i]) + '</th>' +
      numericCells(item) + '</tr>').join('') + '</tbody></table></div></section>').join('');
  return '<section class="archives province-atlas" id="province-residence-gaps"><h2>' + esc(copy.title) + '</h2><p>' +
    esc(copy.intro) + '</p><p>' + esc(copy.findings) + '</p><p><a href="#province-residence-table">' + esc(copy.dimensionsTable) +
    '</a> · <a href="#residence-indicator-table">' + esc(copy.indicatorsTable) + '</a> · <a href="#residence-gap-drivers">' +
    esc(text.gapDrivers.title) + '</a></p><h3>' + esc(copy.national) +
    '</h3><div class="table-scroll"><table>' + head([copy.dimension, ...gapHeaders]) + '<tbody>' +
    nationalRows + '</tbody></table></div><div class="figures atlas-grid">' + maps + '</div><p>' + esc(copy.coverage) +
    '</p><p>' + esc(copy.method) + '</p><details id="province-residence-table" open><summary>' + esc(copy.dimensionsTable) +
    '</summary><div class="table-scroll"><table>' + head([text.provinces.place, copy.dimension, ...gapHeaders, copy.missing]) +
    '<tbody>' + provinceRows + '</tbody></table></div></details><p>' + esc(copy.indicators) +
    '</p><details id="residence-indicator-table"><summary>' + esc(copy.indicatorsTable) +
    '</summary><p><label for="residence-area">' + esc(text.deprivations.area) + '</label> <select id="residence-area">' +
    residence.map(unit => '<option value="' + unit.code + '">' + esc(name(unit)) + '</option>').join('') +
    '</select></p>' + indicatorPanels + '</details><p><a href="' + base + 'data/province-residence-dimensions.csv">' +
    esc(copy.dimensionsCsv) + '</a> · <a href="' + base + 'data/province-residence-indicators.csv">' + esc(copy.indicatorsCsv) +
    '</a> · <a href="' + esc(provinceSources.rates) + '">' + esc(text.provinces.sources[0]) + '</a></p>' +
    '<script>{const area=document.querySelector("#residence-area");const panels=document.querySelectorAll("[data-residence-panel]");' +
    'const show=()=>{for(const panel of panels)panel.hidden=panel.dataset.residencePanel!==area.value;};' +
    'area.addEventListener("change",show);show();}</script></section>';
}

function gapDriverSection(text, lang, base) {
  const copy = text.gapDrivers;
  const mapCopy = text.gapDriverMaps;
  const analysis = text.gapMapAnalysis;
  const residenceCopy = text.residenceGaps;
  const labels = text.deprivations.indicators;
  const [national, ...areas] = gapDrivers;
  const locale = lang === 'ar' ? 'ar-MA' : lang;
  const numbers = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const format = (value, sign = false) => value == null ? '—' : (sign ? signed : numbers).format(value);
  const name = unit => lang === 'ar' ? unit.ar : unit.code === '0' ? text.coverage[0] : unit.name;
  const coverage = unit => unit.missing.length ? unit.missing.map(key => residenceCopy[key.slice(0, -4)] + ' ' + key.slice(-4)).join(' · ') :
    unit.gap2024 < 0 && unit.gap2014 > 0 ? copy.reversal : '—';
  const head = columns => '<thead><tr>' + columns.map(label => '<th scope="col">' + esc(label) + '</th>').join('') + '</tr></thead>';
  const maps = driverMapViews.map(view => {
    const label = key => key === 'none' ? mapCopy.none[view.field] : (mapCopy[key] ?? labels[indicatorKeys.indexOf(key)]);
    const shapes = areas.map(unit => {
      const category = view.category(unit);
      const item = unit[view.field];
      let detail = '';
      if (item) {
        if (view.field === 'leading') detail = ' · ' + format(item.narrowing) + ' ' + mapCopy.mpi;
        else detail = ' · ' + format(item.prevalence.gap2014) + ' → ' + format(item.prevalence.gap2024) + ' ' + mapCopy.pp;
      } else if (category === 'missing') detail = ' · ' + coverage(unit);
      else if (category === 'reversed') detail = ' · ' + format(unit.gap2014) + ' → ' + format(unit.gap2024) + ' ' + mapCopy.mpi;
      return '<a href="#gap-driver-province-' + unit.code + '" tabindex="-1" data-gap-category="' + category +
        '"><title>' + esc(name(unit) + ' · ' + label(category) + detail) + '</title><use href="#shape-' + unit.code +
        '" fill="' + view.color(unit) + '"/></a>';
    }).join('');
    const legend = view.categories.map((key, index) => '<li><span aria-hidden="true" style="background:' +
      view.colors[index] + '"></span>' + esc(label(key)) + ' <bdi>(' + view.counts.get(key) + ')</bdi></li>').join('');
    return '<figure><h4>' + esc(mapCopy[view.field]) + '</h4><svg class="province-map gap-driver-map" role="img" aria-label="' +
      esc(mapCopy[view.field]) + '" viewBox="0 0 ' + mapWidth + ' ' + mapHeight + '">' + shapes +
      '</svg><ul class="atlas-legend">' + legend + '</ul></figure>';
  }).join('');
  const max = Math.max(...national.changes.map(item => item.narrowing));
  const bars = [...national.changes].sort((a,b) => b.narrowing - a.narrowing).map(item =>
    '<li><span>' + esc(labels[item.index]) + '</span><bdi>' + format(item.narrowing) +
    '</bdi><span class="dimension-track" aria-hidden="true"><span style="width:' + (100 * item.narrowing / max) +
    '%;background:' + dimensionColors[indicatorDimensions[item.index]] + '"></span></span></li>').join('');
  const itemCell = (item, desc) => item ? '<td>' + esc(labels[item.index]) + ' <bdi>' + esc(desc(item)) + '</bdi></td>' : '<td>—</td>';
  const summary = areas.map(unit => '<tr id="gap-driver-province-' + unit.code + '"><th scope="row">' + esc(name(unit)) + '</th><td><bdi>' + format(unit.gap2014) +
    '</bdi></td><td><bdi>' + format(unit.gap2024) + '</bdi></td>' +
    itemCell(unit.leading, item => format(item.narrowing, true)) +
    itemCell(unit.persistent, item => format(item.prevalence.gap2014) + ' → ' + format(item.prevalence.gap2024)) +
    itemCell(unit.widening, item => format(item.prevalence.change, true)) + '<td>' + esc(coverage(unit)) + '</td></tr>').join('');
  const details = gapDrivers.map(unit => '<section data-gap-driver="' + unit.code + '"><h4>' + esc(name(unit)) + '</h4>' +
    (coverage(unit) === '—' ? '' : '<p>' + esc(coverage(unit)) + '</p>') + '<div class="table-scroll"><table>' +
    head([text.deprivations.indicator, copy.mpi2014, copy.mpi2024, copy.contribution, copy.prev2014, copy.prev2024, residenceCopy.trend]) +
    '<tbody>' + unit.changes.map(item => '<tr><th scope="row">' + esc(labels[item.index]) + '</th>' +
      [item.gap2014, item.gap2024, item.narrowing, item.prevalence.gap2014, item.prevalence.gap2024]
        .map((value, i) => '<td><bdi>' + format(value, i === 2) + '</bdi></td>').join('') +
      '<td>' + esc(residenceCopy.trends[item.prevalence.trend]) + '</td></tr>').join('') + '</tbody></table></div></section>').join('');
  return '<section class="archives" id="residence-gap-drivers"><h2>' + esc(copy.title) + '</h2><p>' + esc(copy.intro) +
    '</p><section id="gap-driver-maps"><h3>' + esc(mapCopy.title) + '</h3><p>' + esc(mapCopy.caption) +
    '</p><div class="figures driver-maps">' + maps + '</div></section><section class="comparison-analysis" aria-labelledby="gap-map-analysis">' +
    '<h3 id="gap-map-analysis">' + esc(analysis.title) + '</h3>' + analysis.paragraphs.map(p => '<p>' + esc(p) + '</p>').join('') +
    '<p><a href="https://github.com/amarh/MoroccanPoverty/blob/main/analysis/provincial-gap-maps.md">' +
    esc(analysis.report) + '</a></p></section><figure class="gap-driver-chart"><h3>' +
    esc(copy.national) + '</h3><figcaption>' + esc(copy.contribution) +
    '</figcaption><ul class="dimension-bars">' + bars + '</ul></figure><p>' + esc(copy.local) + '</p><p>' + esc(copy.examples) +
    '</p><p>' + esc(copy.method) + '</p><details id="gap-driver-summary" open><summary>' + esc(copy.summary) +
    '</summary><div class="table-scroll"><table>' + head([text.provinces.place, copy.mpi2014, copy.mpi2024,
      copy.ranked, copy.persistent, copy.widening, text.coverageFlag]) + '<tbody>' + summary +
    '</tbody></table></div></details><details id="gap-driver-details"><summary>' + esc(copy.details) +
    '</summary><p><label for="gap-driver-area">' + esc(text.deprivations.area) + '</label> <select id="gap-driver-area">' +
    gapDrivers.map(unit => '<option value="' + unit.code + '">' + esc(name(unit)) + '</option>').join('') +
    '</select></p>' + details + '</details><p><a href="' + base + 'data/province-gap-summary.csv">' + esc(copy.summaryCsv) +
    '</a> · <a href="' + base + 'data/province-gap-contributions.csv">' + esc(copy.detailsCsv) +
    '</a> · <a href="' + esc(provinceSources.rates) + '">' + esc(text.provinces.sources[0]) + '</a></p>' +
    '<script>{const area=document.querySelector("#gap-driver-area");const panels=document.querySelectorAll("[data-gap-driver]");' +
    'const show=()=>{for(const panel of panels)panel.hidden=panel.dataset.gapDriver!==area.value;};' +
    'area.addEventListener("change",show);show();}</script></section>';
}

function monetaryVulnerabilitySection(text, lang, base) {
  const copy = text.vulnerabilityPair;
  const observed = pairedRates.filter(point => point.values);
  const { first, last } = vulnerabilityWindow;
  const locale = lang === 'ar' ? 'ar-MA' : lang;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, useGrouping: false });
  const pairedColors = ['#146759', '#8b4e89'];
  const left = 48, right = 498, top = 23, bottom = 235;
  const x = year => left + (year - first) * (right - left) / (last - first);
  const y = rate => bottom - rate * (bottom - top) / 35;
  const band = pairedGaps.map(({ start, end }) => {
    const startX = x(Math.max(first, start - .5));
    const endX = x(Math.min(last, end + .5));
    return '<rect class="paired-gap" x="' + startX + '" y="' + top + '" width="' + (endX - startX) +
      '" height="' + (bottom - top) + '" fill="#f1e9d7"/>';
  }).join('');
  const ticks = [0,5,10,15,20,25,30,35].map(tick =>
    '<path d="M' + left + ' ' + y(tick) + 'H' + right + '" stroke="#dce5de"/><text x="40" y="' + (y(tick) + 4) +
      '" text-anchor="end">' + number.format(tick) + '%</text>').join('');
  const breaks = observed.slice(1).map(({ year }) => '<path class="paired-survey-break" d="M' + x(year) + ' ' + top +
    'V' + bottom + '" stroke="#69766f" stroke-dasharray="3 4" opacity=".7"/>').join('');
  const years = [...observed.map(point => point.year), last].map(year =>
    '<text x="' + x(year) + '" y="257" text-anchor="middle">' + number.format(year) + '</text>').join('');
  const labels = [copy.poverty, copy.vulnerability];
  const charts = [1,2].map(residence => {
    const title = text.coverage[residence];
    const marker = observed.map(({ year, values, survey }) => {
      const pair = values.slice((residence - 1) * 2, residence * 2);
      const dx = x(year);
      return '<path d="M' + dx + ' ' + y(pair[0]) + 'V' + y(pair[1]) + '" stroke="#a0aca5" stroke-width="1.5"/>' +
        pair.map((value, i) => '<g class="paired-observation"><title>' +
          esc(number.format(year) + ' · ' + labels[i] + ' · ' + number.format(value) + '% · ' + survey) + '</title>' +
          (i === 0 ? '<circle cx="' + dx + '" cy="' + y(value) + '" r="5" fill="' + pairedColors[i] + '"/>' :
            '<rect x="' + (dx - 4.5) + '" y="' + (y(value) - 4.5) + '" width="9" height="9" fill="' + pairedColors[i] + '"/>') + '</g>').join('');
    }).join('');
    return '<figure><h4>' + esc(title) + '</h4><svg class="plot paired-poverty-chart" viewBox="0 0 520 274" role="img" aria-label="' +
      esc(copy.title + ' · ' + title) + '" font-size="12"><text x="' + (left + right) / 2 + '" y="13" text-anchor="middle">' +
      esc(copy.share) + '</text>' + band + ticks +
      breaks + years + marker + '</svg></figure>';
  }).join('');
  const legend = labels.map((label, index) => '<li><span style="color:' + pairedColors[index] + '" aria-hidden="true">' +
    ['●','■'][index] + '</span> ' + esc(label) + '</li>').join('') +
    '<li><span class="paired-key-gap" aria-hidden="true"></span> ' + esc(copy.missing) + '</li>' +
    '<li><span aria-hidden="true">┊</span> ' + esc(copy.change) + '</li>';
  const tableRows = [
    ...observed.map(({ year, values, survey }) => ({ year, cells: [String(year), ...values, survey] })),
    ...pairedGaps.map(({ start, end }) => ({ year: start, cells: [start === end ? String(start) : start + '–' + end,
      null, null, null, null, copy.missing] })),
  ].sort((a,b) => a.year - b.year).map(row => row.cells);
  const headers = [text.year, ...text.coverage.slice(1).flatMap(name => labels.map(label => name + ' · ' + label)), copy.survey];
  const sources = [data.sources.monetaryVulnerability[1], vulnerableDefinition, vulnerableCountsSource].map((url, index) =>
    '<a href="' + esc(url) + '">' + esc(copy.sources[index]) + '</a>').join(' · ');
  return '<section class="archives" id="monetary-poverty-vulnerability"><h2>' + esc(copy.title) + '</h2><p>' + esc(copy.intro) +
    '</p><ul class="legend">' + legend + '</ul><div class="figures">' + charts + '</div><p>' + esc(copy.gaps) +
    '</p>' + copy.findings.map(finding => '<p>' + esc(finding) + '</p>').join('') + '<details><summary>' + esc(copy.table) +
    '</summary>' + table(headers,tableRows,lang) + '</details><p>' + sources + '</p><p><a href="' + base +
    'data/monetary-poverty-vulnerability.csv">' + esc(copy.download) + '</a></p></section>';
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
    '<a href="report/">' + esc(text.report.read) + '</a>',
    '<a href="#comparison">' + esc(text.comparison.jump) + '</a>',
    '<a href="#monetary-poverty-vulnerability">' + esc(text.vulnerabilityPair.title) + '</a>',
    '<a href="#province-poverty">' + esc(text.provinces.title) + '</a>',
    '<a href="#province-deprivations">' + esc(text.deprivations.title) + '</a>',
    '<a href="#province-residence-gaps">' + esc(text.residenceGaps.title) + '</a>',
    '<a href="#archives">' + esc(text.archiveTitle) + '</a>',
    '<a href="#surveys-1984-2000">' + esc(text.surveyTitle) + '</a>',
    '<a href="#poverty-2000-2025">' + esc(text.modernTitle) + '</a>',
    '<a href="https://github.com/amarh/MoroccanPoverty">' + esc(text.repo) + '</a></div></section>',
    '<section class="archives" id="report"><h2>' + esc(text.report.title) + '</h2><p>' + esc(text.report.summary) +
      '</p><p class="actions"><a class="button" href="report/">' + esc(text.report.read) +
      '</a><a href="report/#summary">' + esc(webHighlights[lang].summaryLink) +
      '</a><a href="report/#maps-2024">' + esc(webHighlights[lang].mapsLink) + '</a><a href="' +
      base + 'assets/reports/' + esc(text.report.file) + '.pdf">PDF</a><a href="' + base +
      'assets/reports/' + esc(text.report.file) + '.docx">Word (.docx)</a></p></section>',
    '<section class="archives" id="comparison"><h2>' + esc(text.comparison.title) + '</h2>' +
      comparisonFigure(text,lang,base) + comparisonTimeline(text,lang,base) + beforeAfterEvents(text,lang,base) +
      comparisonAnalysis(text,lang) + '</section>',
    '<section class="archives" id="archives"><h2>' + esc(text.archiveTitle) + '</h2><p>' + esc(text.archiveScope) +
      ' <a href="' + esc(data.sources.surveyScope[1]) + '">' + esc(text.archiveScopeLink) + '</a></p><div class="figures">' +
      archiveKeys.map(key => figure(key,text,lang)).join('') + archiveContext(text,lang) + '</div></section>',
    '<section class="archives" id="surveys-1984-2000"><h2>' + esc(text.surveyTitle) + '</h2><p>' + esc(text.surveyScope) + '</p>',
    '<p><a href="' + esc(data.sources.survey1991[1]) + '">' + esc(text.surveyLinks[0]) + '</a> · <a href="' +
      esc(data.sources.survey1999[1]) + '">' + esc(text.surveyLinks[1]) + '</a></p>',
    '<div class="figures">' + surveyKeys.map(key => figure(key,text,lang)).join('') + mapContext(text,lang) + '</div></section>',
    '<section class="archives" id="poverty-2000-2025"><h2>' + esc(text.modernTitle) + '</h2><p>' + esc(text.modernScope) +
      ' <a href="' + esc(data.sources.latestHcp[1]) + '">' + esc(text.latestHcpLabel) + '</a></p><div class="figures">' +
      modernKeys.map(key => figure(key,text,lang)).join('') + '</div></section>',
    monetaryVulnerabilitySection(text,lang,base),
    provinceAtlas(text,lang,base),
    deprivationSection(text,lang,base),
    residenceSection(text,lang,base),
    gapDriverSection(text,lang,base),
    '<section class="limits"><h2>' + esc(text.limits) + '</h2>' + text.notes.map(line => '<p>' + esc(line) + '</p>').join(''),
    '<ul class="sources">' + [...archiveKeys, 'historicalContext', ...surveyKeys, 'map1994', ...modernKeys].map(key => '<li><a href="' + base + 'data/' + key + '.csv">' +
      esc(key === 'historicalContext' ? text.contextTitle : text.figures[key][0]) + ' (CSV)</a></li>').join('') + '</ul></section>',
    '</main><footer class="wrap">' + esc(text.footer) + '</footer></body></html>',
  ].join('\n');
  const folder = new URL(route[lang] || './',root);
  await mkdir(folder,{ recursive:true });
  await writeFile(new URL('index.html',folder),body);
}

const csvFolder = new URL('data/',root);
await mkdir(csvFolder,{ recursive:true });
const csvRow = cells => cells.map(value => '"' + String(value ?? '').replaceAll('"','""') + '"').join(',');
for (const [key, headers] of Object.entries(data.fields)) {
  const archive = archiveKeys.includes(key);
  const hasCoverage = archive || surveyKeys.includes(key) || key === 'map1994';
  const modernRate = modernRateKeys.has(key);
  const extra = hasCoverage ? ['coverage_note','coverage_source_url'] : modernRate ? ['coverage_note'] : [];
  if (key === 'historicalContext') extra.push('statistic');
  const csv = [csvRow([...headers,...extra,'source_url']), ...data[key].map(values => {
    const context = key === 'historicalContext';
    const scopeSource = data.coverageSources[values[5]] ??
      (key === 'historicalBank' ? 'historicalBank' : values[5] === 'benchmark' ? 'surveyHistory' : 'surveyScope');
    const detail = hasCoverage ? [data.coverageNotes[values[5]], data.sources[scopeSource][1]] : modernRate ? [data.coverageNotes[values[4]]] :
      context ? [data.contextLabels[values[1]]] : [];
    const sourceId = context ? values[4] : key === 'supplementalMonetary' ? values[5] :
      values[4] === 'measurementGap' ? 'latestHcp' : key;
    return csvRow([...values,...detail,data.sources[sourceId][1]]);
  })].join('\r\n');
  await writeFile(new URL(key + '.csv',csvFolder), '\uFEFF' + csv + '\r\n');
}

const comparisonRows = [
  ...comparison.map(({ year, period, rates, kind, flag, source }) => ({
    order: year, cells:[year, period, ...rates, kind, data.coverageNotes[flag], comparisonSources[source], data.sources[source][1]],
  })),
  ...comparisonGaps.map(({ start, period }) => ({
    order:start, cells:[null, period, null, null, null, 'gap', 'No monetary poverty rate plotted in this comparison.', null, null],
  })),
].sort((a,b) => a.order - b.order);
const comparisonHeaders = ['plot_year','reference_period','national_pct','urban_pct','rural_pct','evidence','coverage_note','source','source_url'];
await writeFile(new URL('comparison.csv',csvFolder),
  '\uFEFF' + [comparisonHeaders, ...comparisonRows.map(({ cells }) => cells)].map(csvRow).join('\r\n') + '\r\n');

const timelineRows = [
  ['reference','category','date','plot_year','event_en','context_en','event_fr','context_fr','event_ar','context_ar','source','source_url'],
  ...timeline.map(({ id, kind, date, year, title, note, source }) =>
    [id, kind, date, year, title.en, note.en, title.fr, note.fr, title.ar, note.ar, ...source]),
];
await writeFile(new URL('timeline.csv', csvFolder), '\uFEFF' + timelineRows.map(csvRow).join('\r\n') + '\r\n');

const eventComparisonRows = [
  ['reference','category','event_date','event_en','before_period','after_period','before_national_pct','before_urban_pct','before_rural_pct',
    'after_national_pct','after_urban_pct','after_rural_pct','national_change_pp','urban_change_pp','rural_change_pp',
    'flags','limits_en','limits_fr','limits_ar','before_source_url','after_source_url','event_source_url',
    'before_reference_year','after_reference_year','window_years','national_change_pp_per_year','urban_change_pp_per_year','rural_change_pp_per_year',
    'ranking_status','ranking_source_url','rank_input_before_urban_pct','rank_input_after_urban_pct',
    'ranked_national_pp_per_year','ranked_urban_pp_per_year','ranked_rural_pp_per_year','national_rank','urban_rank','rural_rank'],
  ...eventResults.map(({ event, before, after, changes, flags, note, years, annualized }) => {
    const result = rankingById.get(event.id);
    return [
    event.id, event.kind, event.date, event.title.en, before.period, after?.period, ...before.rates,
    ...(after?.rates ?? [null, null, null]), ...(changes ?? [null, null, null]), flags.join('|'),
    note.en, note.fr, note.ar, data.sources[before.source][1], after && data.sources[after.source][1], event.source[1],
    before.year, after?.year, years, ...(annualized?.map(rate => Number(rate.toFixed(6))) ?? [null, null, null]),
    result.status, result.rankingSource, result.rankingBefore?.[1], result.rankingAfter?.[1],
    ...(result.rankingAnnualized?.map(rate => Number(rate.toFixed(6))) ?? [null, null, null]),
    ...(result.ranks ?? [null, null, null]),
    ];
  }),
];
await writeFile(new URL('event-comparisons.csv', csvFolder), '\uFEFF' + eventComparisonRows.map(csvRow).join('\r\n') + '\r\n');

const provincesCsv = [
  ['hcp_code','province_or_prefecture','province_or_prefecture_ar','hcp_region_code','rate_2014_pct','rate_2024_pct',
    'change_2024_minus_2014_pp','legal_population_2014','legal_population_2024','estimated_people_2014','estimated_people_2024',
    'change_in_estimated_people','above_national_2014','above_national_2024','hcp_poverty_row_2014','hcp_poverty_row_2024',
    'hcp_population_row_2014','hcp_population_row_2024','boundary_id','rate_source_url','population_2014_source_url','population_2024_source_url'],
  ...provinces.map(province => [
    province.code, province.name, province.ar, province.region, province.rate2014, province.rate2024,
    Number((-province.fall).toFixed(6)), province[2014].population, province[2024].population, province.count2014,
    province.count2024, province.countChange, Boolean(province.above & 1), Boolean(province.above & 2),
    province[2014].rateRow, province[2024].rateRow, province[2014].populationRow, province[2024].populationRow,
    province.shape, provinceSources.rates, provinceSources.population2014, provinceSources.population2024,
  ]),
];
await writeFile(new URL('provinces.csv', csvFolder), '\uFEFF' + provincesCsv.map(csvRow).join('\r\n') + '\r\n');

const deprivationHeaders = ['hcp_code','area','area_ar','mpi_2014_out_of_100','mpi_2024_out_of_100','hcp_row_2014','hcp_row_2024'];
const decompositionHeaders = ['share_of_2014_mpi_pct','share_of_2024_mpi_pct','decline_mpi_points','share_of_mpi_decline_pct'];
const deprivationCells = unit => [unit.code, unit.name, unit.ar, unit.mpi2014, unit.mpi2024, unit.row2014, unit.row2024];
const componentCells = item => [item.share2014, item.share2024, item.fallPoints, item.fallShare];
const dimensionCsv = [
  [...deprivationHeaders,'dimension',...decompositionHeaders,'source_url'],
  ...deprivation.flatMap(unit => unit.dimensions.map((item, index) => [
    ...deprivationCells(unit), dimensionKeys[index], ...componentCells(item), provinceSources.rates,
  ])),
];
const indicatorCsv = [
  [...deprivationHeaders,'indicator','dimension',...decompositionHeaders,'prevalence_2014_pct','prevalence_2024_pct','source_url'],
  ...deprivation.flatMap(unit => unit.indicators.map((item, index) => [
    ...deprivationCells(unit), indicatorKeys[index], dimensionKeys[indicatorDimensions[index]],
    ...componentCells(item), item.prevalence2014, item.prevalence2024, provinceSources.rates,
  ])),
];
await writeFile(new URL('province-dimensions.csv', csvFolder), '\uFEFF' + dimensionCsv.map(csvRow).join('\r\n') + '\r\n');
await writeFile(new URL('province-indicators.csv', csvFolder), '\uFEFF' + indicatorCsv.map(csvRow).join('\r\n') + '\r\n');

for (const [kind, keys] of [['dimensions', dimensionKeys], ['indicators', indicatorKeys]]) {
  const rows = [
    ['hcp_code','area','area_ar','series','unit','urban_2014','rural_2014','gap_2014','urban_2024','rural_2024','gap_2024',
      'change_in_signed_gap','trend','missing_residence_observations','urban_2014_source_row','rural_2014_source_row',
      'urban_2024_source_row','rural_2024_source_row','source_url'],
    ...residence.flatMap(unit => unit[kind].map((item, i) => [
      unit.code, unit.name, unit.ar, keys[i], kind === 'dimensions' ? 'MPI points' : 'percentage points',
      item.urban2014, item.rural2014, item.gap2014, item.urban2024, item.rural2024, item.gap2024, item.change,
      item.trend, unit.missing.join('|'), ...unit.rows, provinceSources.rates,
    ])),
  ];
  await writeFile(new URL('province-residence-' + kind + '.csv', csvFolder), '\uFEFF' + rows.map(csvRow).join('\r\n') + '\r\n');
}

const gapSummaryCsv = [
  ['hcp_code','area','area_ar','mpi_gap_2014','mpi_gap_2024','signed_mpi_gap_reduction','leading_narrowing_indicator',
    'leading_narrowing_mpi_points','largest_persistent_indicator','persistent_prevalence_gap_2014_pp','persistent_prevalence_gap_2024_pp',
    'largest_widening_indicator','widening_prevalence_gap_change_pp','missing_residence_observations','source_url',
    'leading_map_category','persistent_map_category','widening_map_category'],
  ...gapDrivers.map(unit => [
    unit.code, unit.name, unit.ar, unit.gap2014, unit.gap2024, unit.narrowing,
    unit.leading && indicatorKeys[unit.leading.index], unit.leading?.narrowing,
    unit.persistent && indicatorKeys[unit.persistent.index], unit.persistent?.prevalence.gap2014, unit.persistent?.prevalence.gap2024,
    unit.widening && indicatorKeys[unit.widening.index], unit.widening?.prevalence.change, unit.missing.join('|'), provinceSources.rates,
    ...driverMapViews.map(view => unit.code === '0' ? null : view.category(unit)),
  ]),
];
const gapContributionsCsv = [
  ['hcp_code','area','area_ar','indicator','mpi_gap_2014','mpi_gap_2024','contribution_to_signed_gap_reduction_mpi_points',
    'prevalence_gap_2014_pp','prevalence_gap_2024_pp','prevalence_gap_change_pp','prevalence_trend','missing_residence_observations',
    'urban_2014_source_row','rural_2014_source_row','urban_2024_source_row','rural_2024_source_row','source_url'],
  ...gapDrivers.flatMap(unit => unit.changes.map(item => [
    unit.code, unit.name, unit.ar, indicatorKeys[item.index], item.gap2014, item.gap2024, item.narrowing, item.prevalence.gap2014,
    item.prevalence.gap2024, item.prevalence.change, item.prevalence.trend, unit.missing.join('|'), ...unit.rows, provinceSources.rates,
  ])),
];
await writeFile(new URL('province-gap-summary.csv', csvFolder), '\uFEFF' + gapSummaryCsv.map(csvRow).join('\r\n') + '\r\n');
await writeFile(new URL('province-gap-contributions.csv', csvFolder), '\uFEFF' + gapContributionsCsv.map(csvRow).join('\r\n') + '\r\n');

const pairedCsv = [
  ['year','urban_poverty_pct','urban_vulnerability_pct','rural_poverty_pct','rural_vulnerability_pct',
    'survey','status','coverage_note','source_url'],
  ...pairedRates.map(({ year, values, survey }) => [
    year, ...(values ?? [null,null,null,null]), survey, values ? 'paired survey' : 'missing paired survey',
    survey ? data.coverageNotes[survey] : 'No paired survey rates in the HCP comparison.',
    values ? data.sources.monetaryVulnerability[1] : null,
  ]),
];
await writeFile(new URL('monetary-poverty-vulnerability.csv', csvFolder), '\uFEFF' + pairedCsv.map(csvRow).join('\r\n') + '\r\n');
