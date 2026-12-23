import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { FileBlob, SpreadsheetFile, Workbook } from '@oai/artifact-tool';
import sharp from 'sharp';
import { comparisonBreaks, comparisonData, comparisonGaps, comparisonSources, eventChangeScale, eventComparisons,
  earlyRankingSeries, laterRankingSeries, rankedUrban2007, rankEventComparisons, monetaryVulnerabilityPairs,
  vulnerabilityGaps, vulnerabilityWindow, vulnerableDefinition, vulnerableCountsSource } from './comparison-data.mjs';
import { loadProvinceMaps, nationalProvinceRates, provinceSources, renderProvinceAtlas, workbookAtlas } from './province-maps.mjs';
import { indicatorDimensions, loadProvinceDeprivations } from './province-deprivations.mjs';
import { decomposeResidenceGaps, gapDriverMapViews, gapTolerance, levelColors, loadProvinceResidence, trendColors } from './province-residence.mjs';

const data = JSON.parse(await readFile(new URL('data/poverty.json', import.meta.url), 'utf8'));
const timeline = JSON.parse(await readFile(new URL('data/timeline.json', import.meta.url), 'utf8'));
const eventWindows = JSON.parse(await readFile(new URL('data/event-windows.json', import.meta.url), 'utf8'));
const translations = JSON.parse(await readFile(new URL('site-text.json', import.meta.url), 'utf8'));
const inequality = JSON.parse(await readFile(new URL('data/inequality.json', import.meta.url), 'utf8'));
const workbook = Workbook.create({ defaultFont: 'Calibri' });
const colors = ['#087467', '#275993', '#AA4C2E'];
const heading = { size: 17, bold: true, color: '#1D3833' };
const percent = '0.0"%"';
const change = '+0.0" pp";-0.0" pp";0.0" pp"';

function sheet(name, title, details, widths) {
  const tab = workbook.worksheets.add(name);
  tab.showGridLines = false;
  tab.tabColor = colors[0];
  widths.forEach((width, column) => { tab.getCell(0, column).format.columnWidth = width; });
  tab.getRange('A1').values = [[title]];
  tab.getRange('A1').format.font = heading;
  tab.getRange('A1').format.rowHeight = 30;
  tab.getRangeByIndexes(2, 0, details.length, 1).values = details.map(note => [note]);
  tab.getRangeByIndexes(2, 0, details.length, 1).format.font = { size: 10, color: '#425B56' };
  return tab;
}

function table(tab, headers, rows, { headerRow = 7, frozenRows = 7 } = {}) {
  const header = tab.getRangeByIndexes(headerRow - 1, 0, 1, headers.length);
  header.values = [headers];
  header.format = { fill: '#DBEBE5', font: { bold: true, size: 10, color: '#1D3833' }, rowHeight: 28, wrapText: true };
  const body = tab.getRangeByIndexes(headerRow, 0, rows.length, headers.length);
  body.values = rows;
  body.format.font = { size: 10 };
  body.format.rowHeight = 19;
  tab.freezePanes.freezeRows(frozenRows);
}

function source(tab, key, row, column = 'A', label) {
  const [name, url] = data.sources[key];
  sourceLink(tab, row, column, label ?? name, url);
}

function sourceLink(tab, row, column, label, url) {
  const cell = tab.getRange(column + row);
  cell.formulas = [['=HYPERLINK("' + url + '","' + label + '")']];
  cell.format.font = { color: '#275993', underline: 'single', size: 10 };
}

function plot(tab, kind, title, start, end) {
  const chart = tab.charts.add(kind, {});
  chart.title = title;
  chart.setPosition(start, end);
  chart.displayBlanksAs = 'gap';
  chart.hasLegend = true;
  chart.legend = { position: 'top' };
  chart.yAxis = { min: 0, max: 30, majorUnit: 5, numberFormatCode: '0"%"', numberFormatSourceLinked: false };
  return chart;
}

function series(tab, chart, label, axisCol, valueCol, first, last, index, scatter, {
  symbol = ['circle', 'diamond', 'triangle'][index], color = colors[index], size = 7,
} = {}) {
  const reference = col => "'" + tab.name + "'!$" + col + "$" + first + ":$" + col + "$" + last;
  const values = col => tab.getRange(col + first + ':' + col + last).values.flat();
  const item = chart.series.add(label);
  item.values = values(valueCol);
  item.formula = reference(valueCol);
  if (scatter) {
    item.xValuesSource = reference(axisCol);
    item.xValues = values(axisCol);
    chart.applySeriesStyle(chart.series.items.length - 1, { marker: { symbol, size, fill: color } });
  } else {
    item.categoryFormula = reference(axisCol);
    item.categories = values(axisCol);
  }
  item.fill = color;
}

function residenceGap(tab, column, count) {
  const range = tab.getRange(column + '8:' + column + (7 + count));
  range.formulas = Array.from({ length: count }, (_, index) => {
    const r = index + 8;
    return ['=IF(COUNT(C' + r + ':D' + r + ')<2,"",ROUND(D' + r + '-C' + r + ',1))'];
  });
  range.setNumberFormat(change);
}

const rateStatus = {
  measurementGap: 'No verified comparable survey',
  modeledMap: 'Census and survey model',
  mdgEstimate: 'MDG published estimate',
  imputedMdg: 'Cross-survey imputation',
  sdgEstimate: 'SDG intermediate estimate',
  imputedSdg: 'Econometric imputation',
  covidEstimate: 'COVID household panel estimate',
  ondhWave: 'ONDH household panel',
  legacyCensus: 'Census · 2017 release',
  nowcast: 'National model estimate',
};

function ratesTab(key, name, title, details, {
  labels = ['National', 'Urban', 'Rural'], axis = [2000, 2025, 5], ceiling = 30, tick = 5, decimal = 1, references = [],
} = {}) {
  const wb = key === 'wbNowcast';
  const mixed = key === 'supplementalMonetary';
  const tab = sheet(name, title, details, [15, 15, 15, 15, 32, 18, 4, 14, 14, 14, 14, 14, 14]);
  const rows = data[key];
  table(tab, ['Reference year', ...labels, 'Survey / estimate status', ...(wb ? [] : ['Rural − urban'])],
    rows.map(([year, a, b, c, status]) => [year, a, b, c, rateStatus[status] ?? status, ...(wb ? [] : [null])]));
  const last = 7 + rows.length;
  tab.getRange('B8:D' + last).setNumberFormat(decimal === 2 ? '0.00"%"' : percent);
  if (!wb) residenceGap(tab, 'F', rows.length);
  const ids = mixed ? [...new Set(rows.map(row => row[5]))] : [key, ...references];
  ids.forEach((id, index) => source(tab, id, last + 3 + index));
  const chart = plot(tab, 'scatter', title, 'H7', 'N27');
  const [min, max, majorUnit] = axis;
  chart.xAxis = { min, max, majorUnit, numberFormatCode: '0', numberFormatSourceLinked: false };
  chart.yAxis = { min: 0, max: ceiling, majorUnit: tick, numberFormatCode: tick < 1 ? '0.0"%"' : '0"%"', numberFormatSourceLinked: false };
  const lastPoint = 8 + rows.findLastIndex(row => row[1] != null);
  labels.forEach((label, index) => series(tab, chart, label, 'A', ['B','C','D'][index], 8, lastPoint, index, true));
  return tab;
}

const overview = sheet('Overview', 'Poverty and inequality in Morocco | 1959–2025', [
  'Poverty estimates start in 1959–60. The 1954–55 evidence describes local living conditions and survey coverage.',
  'Blank years are data gaps. No annual values are interpolated. pp means percentage points.',
  'HCP national-line survey results end in 2022. The 2024 census and World Bank 2025 nowcasts use separate measures.',
], [28, 18, 19, 53, 30, 24]);
table(overview, ['Worksheet', 'First observation', 'Last observation', 'Measure', 'Coverage', 'Observations'], [
  ['Poverty comparison', '1959–60', 2022, 'Long-run comparison with coverage and gap markers', 'National, urban, rural', 19],
  ['Consumption inequality', 1984, 2022, 'Gini and Palma from household consumption surveys', 'Gini by residence where available; Palma national', 13],
  ['Before and after events', '1959–60', 2022, 'Survey rates around 15 reforms and shocks', 'National, urban, rural', timeline.length],
  ['Coverage rankings', 2001, 2022, 'Ranked events with consistent coverage', 'National, urban, rural', 5],
  ['Historical DEPF', '1959–60', '1984–85', 'Historical poverty rate as published by DEPF', 'National, urban, rural', 3],
  ['Historical relative', '1959–60', '1984–85', 'HCP / CERED weighted relative poverty', 'National, urban, rural', 3],
  ['Historical World Bank', '1959–61', 1979, 'Archival absolute-income poverty estimates', 'Urban and rural only', 3],
  ['Protectorate evidence', 1954, 1955, 'Local food spending and survey sample counts', 'Limited study coverage', 4],
  ['Survey upper line', '1984–85', '1998–99', 'Historical profile, upper line and counts', 'National, urban, rural', 3],
  ['Survey lower line', '1984–85', '1998–99', 'Historical profile, lower line and counts', 'National, urban, rural', 3],
  ['DEPF retrospective', '1984–85', '1998–99', 'Later published figures and nominal thresholds', 'National, urban, rural', 3],
  ['1994 poverty map', 1994, 1994, 'Modeled estimates based on census and survey', 'National, urban, rural', 1],
  ['National poverty line', 2001, 2022, 'HCP monetary poverty headcount', 'National, urban, rural', 5],
  ['Supplemental monetary', 2004, 2021, 'Mapping, imputation and COVID panel estimates', 'National, urban, rural', 8],
  ['ONDH household panel', 2012, 2017, 'Absolute poverty in the ONDH household panel', 'National, urban, rural', 4],
  ['Monetary vulnerability', 2001, 2022, 'Above the poverty line and below 1.5 times it', 'National, urban, rural', 5],
  ['Poverty and vulnerability', 2001, 2022, 'Paired survey rates with missing years', 'Urban and rural', 5],
  ['Extreme poverty 1.90', 2014, 2022, 'HCP $1.90/day PPP extreme poverty', 'National, urban, rural', 3],
  ['Survey multidimensional', 2001, 2022, 'HCP survey-based deprivation headcount', 'National, urban, rural', 3],
  ['Census poverty 2004–14', 2004, 2014, 'HCP 2017 census release', 'National, urban, rural', 2],
  ['World Bank nowcasts', 2022, 2025, 'Model estimates at three 2021 PPP lines', 'National only', 4],
  ['International line', 1984, 2013, 'World Bank $3.00/day, 2021 PPP', 'National', 6],
  ['Census poverty', 2014, 2024, 'HCP multidimensional poverty headcount', 'National, urban, rural', 2],
  ['Province maps', 2014, 2024, 'Six census deprivation maps', '75 provinces and prefectures', 75],
  ['Province data', 2014, 2024, 'HCP rates, census population and estimated counts', '75 provinces and prefectures', 75],
  ['MPI dimensions', 2014, 2024, 'Education, health and living conditions', 'National and 75 areas', 76],
  ['MPI indicators', 2014, 2024, 'Contribution and prevalence for ten deprivations', 'National and 75 areas', 760],
  ['Residence dimension gaps', 2014, 2024, 'Urban and rural gaps by MPI dimension', 'National and 75 areas', 228],
  ['Residence indicator gaps', 2014, 2024, 'Urban and rural gaps in deprivation prevalence', 'National and 75 areas', 760],
  ['Gap drivers', 2014, 2024, 'Leading indicators and persistent or widening gaps', 'National and 75 areas', 76],
  ['Gap driver maps', 2014, 2024, 'Leading deprivations behind provincial gaps', '75 provinces and prefectures', 75],
  ['Gap driver details', 2014, 2024, 'Indicator contributions to rural–urban MPI gap changes', 'National and 75 areas', 760],
  ['Regions', 2014, 2024, 'HCP multidimensional headcount and vulnerability', '12 regions as published', 24],
]);
overview.getRange('A41').values = [['Each data tab includes source links and coverage notes.']];

const inequalityTab = sheet('Consumption inequality', 'Consumption inequality in Morocco', [
  'Markers show observed surveys only. Gini is on a 0–100 scale, and Palma is the top 10% share divided by the bottom 40% share.',
  'Gini has no verified HCP point before 1985 or after 2022. The 1998 urban and rural cells are unavailable. The ENSR 2019 used a different instrument.',
  'PIP national Palma ends in 2013. No verified urban or rural Palma was available. PIP flags a break between 1998 and 2000.',
], [14, 20, 13, 13, 13, 13, 15, 16, 16, 16, 16, 35]);
const giniHeader = 31;
const giniStart = giniHeader + 1;
const giniEnd = giniHeader + inequality.gini.length;
table(inequalityTab, ['Year', 'Survey', 'National Gini', 'Urban Gini', 'Rural Gini', 'Other HCP national', 'Source'], inequality.gini.map(row =>
  [row.year, row.survey, row.national, row.urban, row.rural, row.crosscheck ?? null, null]), { headerRow: giniHeader, frozenRows: 6 });
inequalityTab.getRange(`C${giniStart}:F${giniEnd}`).setNumberFormat('0.0');
inequality.gini.forEach((row, i) => sourceLink(inequalityTab, giniStart + i, 'G', ({
  giniJoint: 'HCP and World Bank, figure 41', giniIndicators: 'HCP, table 6.16', giniRecent: 'HCP, section IV',
})[row.source], inequality.sources[row.source][1]));
inequalityTab.getRange('A39').values = [['Alternate values in column F are from HCP Social Indicators 2025, table 6.16.']];
sourceLink(inequalityTab, 40, 'A', ...inequality.sources.giniIndicators);

const palmaHeader = 44;
const palmaStart = palmaHeader + 1;
const palmaEnd = palmaHeader + inequality.palma.length;
table(inequalityTab, ['PIP year', 'Comparable spell', 'Decile 1 share', 'Decile 2 share', 'Decile 3 share',
  'Decile 4 share', 'Top 10% share', 'Bottom 40% share', 'National Palma', 'Urban Palma', 'Rural Palma', 'Source'],
inequality.palma.map(row => [row.year, row.spell, ...row.deciles, null, null, null, null, null]),
{ headerRow: palmaHeader, frozenRows: 6 });
inequalityTab.getRange(`H${palmaStart}:I${palmaEnd}`).formulas = inequality.palma.map((_, index) => {
  const row = palmaStart + index;
  return [`=SUM(C${row}:F${row})`, `=IF(COUNT(C${row}:G${row})<5,"",IF(H${row}>0,G${row}/H${row},""))`];
});
inequalityTab.getRange(`C${palmaStart}:H${palmaEnd}`).setNumberFormat('0.00%');
inequalityTab.getRange(`I${palmaStart}:K${palmaEnd}`).setNumberFormat('0.00');
inequality.palma.forEach((_, index) =>
  sourceLink(inequalityTab, palmaStart + index, 'L', 'World Bank PIP, Morocco', inequality.sources.palmaPip[1]));
inequalityTab.getRange('A52').values = [['PIP uses the 1984, 2000, 2006 and 2013 start-year labels for cycles HCP often labels 1985, 2001, 2007 and 2014.']];
sourceLink(inequalityTab, 53, 'A', ...inequality.sources.palmaDefinition);

const recentInequalityYears = [2014, 2019, 2022];
table(inequalityTab, ['Survey year', 'National poverty', 'Urban poverty', 'Rural poverty', 'National Gini', 'Urban Gini', 'Rural Gini'],
  recentInequalityYears.map(year => [year, null, null, null, null, null, null]), { headerRow: 56, frozenRows: 6 });
inequalityTab.getRange('B57:G59').formulas = recentInequalityYears.map(year => {
  const giniRow = giniStart + inequality.gini.findIndex(item => item.year === year);
  const povertyRow = 8 + data.monetary.findIndex(([referenceYear]) => referenceYear === year);
  return [
    ...['B', 'C', 'D'].map(column => `='National poverty line'!${column}${povertyRow}`),
    ...['C', 'D', 'E'].map(column => `=${column}${giniRow}`),
  ];
});
inequalityTab.getRange('B57:D59').setNumberFormat(percent);
inequalityTab.getRange('E57:G59').setNumberFormat('0.0');
source(inequalityTab, 'monetaryVulnerability', 61);

const giniChart = plot(inequalityTab, 'scatter', 'Gini index (0–100) by residence', 'A8', 'F28');
giniChart.xAxis = { min: 1980, max: 2025, majorUnit: 10, numberFormatCode: '0' };
giniChart.yAxis = { min: 28, max: 44, majorUnit: 4, numberFormatCode: '0' };
['National', 'Urban', 'Rural'].forEach((name, index) =>
  series(inequalityTab, giniChart, name, 'A', ['C', 'D', 'E'][index], giniStart, giniEnd, index, true));
const palmaChart = plot(inequalityTab, 'scatter', 'National Palma ratio by survey period', 'G8', 'L28');
palmaChart.xAxis = { min: 1980, max: 2025, majorUnit: 10, numberFormatCode: '0' };
palmaChart.yAxis = { min: 1.4, max: 2.2, majorUnit: 0.2, numberFormatCode: '0.0' };
for (const [index, spell] of [...new Set(inequality.palma.map(row => row.spell))].entries()) {
  const first = inequality.palma.findIndex(row => row.spell === spell);
  const last = inequality.palma.findLastIndex(row => row.spell === spell);
  series(inequalityTab, palmaChart, spell, 'A', 'I', palmaStart + first, palmaStart + last, index, true);
}

const comparison = comparisonData(data);
const eventResults = eventComparisons(timeline, eventWindows, comparison);
const rankedEvents = rankEventComparisons(eventResults);
const comparisonTab = sheet('Poverty comparison', 'Monetary poverty by residence, 1959–2025', [
  'National, urban and rural rates. Filled symbols show survey-based rates, and crosses show supplemental estimates.',
  'Unconnected points mark the available reference years. Gray squares mark breaks and gold diamonds mark major gaps.',
  'The 2023–25 national-line survey gap stays blank. Census deprivation and international poverty estimates have their own charts.',
  'Purple pluses mark reforms. Burgundy stars mark economic shocks. Dates and source links appear in the event table below.',
], [13, 15, 13, 13, 13, 22, 69, 25, 4, 18, 15, 18, 15, 16, 15, 16, 15]);
const comparisonChart = plot(comparisonTab, 'scatter', 'Monetary poverty by residence, 1959–2025', 'A7', 'I34');
comparisonChart.xAxis = { min: 1959, max: 2025, majorUnit: 11, numberFormatCode: '0', numberFormatSourceLinked: false };
comparisonChart.yAxis = { min: 0, max: 95, majorUnit: 10, numberFormatCode: '[<=60]0"%";""', numberFormatSourceLinked: false };
const comparisonNotes = [
  'Survey coverage changes in 1970–71. The 1959–60 survey covered Moroccan Muslim households, and the later one covered all resident households.',
  'Source series change in 1984–85 and 2001. The 1998–99 point uses 16.3% from DEPF 2019, with the 19.0% historical figure on Survey upper line.',
  '2019 uses the ENSR income-source survey. 2022 refers to the March 2022–March 2023 ENNVM living standards survey.',
  'Gold diamonds mark the midpoints of 1961–69, 1972–83 and 2023–25. All other years without a plotted rate are also gaps.',
  'Event dates provide historical context. The rates cannot isolate the effects of a particular reform or shock.',
];
comparisonTab.getRange('A35:A39').values = comparisonNotes.map(note => [note]);
comparisonTab.getRange('A35:A39').format.font = { size: 10, color: '#425B56' };

const timelineHeader = 42;
const timelineEnd = timelineHeader + timeline.length;
comparisonTab.getRange('A41').values = [['Reforms and economic shocks']];
comparisonTab.getRange('A41').format.font = heading;
comparisonTab.getRange('A41').format.rowHeight = 25;
table(comparisonTab, ['Marker', 'Date', 'Event', null, null, 'Type', 'Context', 'Source'],
  timeline.map(({ id, date, title, kind, note }) =>
    [id, date, title.en, null, null, kind === 'reform' ? 'Reform' : 'Economic shock', note.en, null]),
  { headerRow: timelineHeader, frozenRows: 6 });
for (let row = timelineHeader; row <= timelineEnd; row++) comparisonTab.getRange('C' + row + ':E' + row).merge();
comparisonTab.getRange('A' + (timelineHeader + 1) + ':H' + timelineEnd).format.rowHeight = 34;
comparisonTab.getRange('C' + (timelineHeader + 1) + ':G' + timelineEnd).format.wrapText = true;
timeline.forEach(({ source: [name, url] }, index) => {
  sourceLink(comparisonTab, timelineHeader + index + 1, 'H', name.split(' · ')[0], url);
});

const ordered = [...comparison.filter(point => point.kind === 'survey'), ...comparison.filter(point => point.kind === 'estimate')];
const tableStart = timelineEnd + 4;
const ratesTitle = comparisonTab.getRange('A' + (tableStart - 2));
ratesTitle.values = [['Poverty rates and data gaps']];
ratesTitle.format.font = heading;
ratesTitle.format.rowHeight = 25;
table(comparisonTab, ['Plot year', 'Reference period', 'National', 'Urban', 'Rural', 'Evidence', 'Coverage / method', 'Source'],
  [...ordered.map(({ year, period, rates, flag, kind }) => [
    year, period, ...rates, kind === 'survey' ? 'Survey-based rate' : 'Supplemental estimate', data.coverageNotes[flag], null,
  ]), ...comparisonGaps.map(({ period }) => [
    null, period, null, null, null, 'Gap', 'No monetary poverty rate plotted in this comparison.', null,
  ])], { headerRow: tableStart - 1, frozenRows: 6 });
comparisonTab.getRange('A' + tableStart + ':A' + (tableStart + ordered.length - 1)).setNumberFormat('0.0');
comparisonTab.getRange('C' + tableStart + ':E' + (tableStart + ordered.length - 1)).setNumberFormat(percent);
const methodCells = comparisonTab.getRange('G' + tableStart + ':G' + (tableStart + ordered.length - 1));
methodCells.format.wrapText = true;
methodCells.format.rowHeight = 27;
ordered.forEach(({ source: id }, index) => source(comparisonTab, id, tableStart + index, 'H', comparisonSources[id]));

const surveyCount = ordered.filter(point => point.kind === 'survey').length;
for (const [index, label] of ['National', 'Urban', 'Rural'].entries()) {
  const col = ['C', 'D', 'E'][index];
  series(comparisonTab, comparisonChart, label, 'A', col, tableStart, tableStart + surveyCount - 1, index, true);
  series(comparisonTab, comparisonChart, label + ' estimate', 'A', col, tableStart + surveyCount,
    tableStart + ordered.length - 1, index, true, { symbol: 'x', size: 6 });
}
comparisonTab.getRange('J7:K12').values = [['Break year', 'Marker height'], ...comparisonBreaks.map(({ year }) => [year, 65])];
comparisonTab.getRange('L7:M10').values = [
  ['Gap midpoint', 'Marker height'],
  ...comparisonGaps.map(({ start, end }) => [(start + end) / 2, 70]),
];
series(comparisonTab, comparisonChart, 'Coverage or source break', 'J', 'K', 8, 7 + comparisonBreaks.length, 0, true,
  { symbol: 'square', color: '#59646B', size: 8 });
series(comparisonTab, comparisonChart, 'Major gap midpoint', 'L', 'M', 8, 7 + comparisonGaps.length, 0, true,
  { symbol: 'diamond', color: '#A18249', size: 8 });
const eventStyles = [
  { kind: 'reform', label: 'Reform', firstCol: 'N', secondCol: 'O', height: 78, symbol: 'plus', color: '#67409B' },
  { kind: 'shock', label: 'Economic shock', firstCol: 'P', secondCol: 'Q', height: 88, symbol: 'star', color: '#A0265B' },
];
for (const { kind, label, firstCol, secondCol, height, symbol, color } of eventStyles) {
  const events = timeline.filter(event => event.kind === kind);
  comparisonTab.getRange(firstCol + '7:' + secondCol + (7 + events.length)).values =
    [[label + ' year', 'Marker height'], ...events.map(({ year }) => [year, height])];
  series(comparisonTab, comparisonChart, label, firstCol, secondCol, 8, 7 + events.length, 0, true,
    { symbol, color, size: 8 });
}

const eventTab = sheet('Before and after events', 'Poverty before and after reforms and shocks', [
  'Each row uses the nearest eligible survey before and after the event. Fieldwork timing takes precedence over the printed year.',
  'Annualized change is total change divided by the years between survey benchmarks. Missing post-event rates leave the changes blank.',
  'Shared windows contain multiple events. Changes in coverage, source or questionnaire limit interpretation. These differences do not isolate effects.',
], [44, 16, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 29, 68, 23, 23, 16, 14, 16, 16, 16]);
const eventHeader = ['Event', 'Event date', 'Before survey', 'National', 'Urban', 'Rural', 'After survey', 'National', 'Urban', 'Rural',
  'National Δ', 'Urban Δ', 'Rural Δ', 'Flags', 'Comparison limits', 'Before source', 'After source', 'Chart label',
  'Window (years)', 'National (pp/yr)', 'Urban (pp/yr)', 'Rural (pp/yr)'];
const flagLabels = translations.en.eventComparison.flags;
const flagCodes = { gap: 'G', break: 'B', instrument: 'I', overlap: 'O', wide: 'D', shared: 'S', missing: 'M' };
const eventChartLabel = ({ event, flags }) => event.id + ' [' + flags.map(flag => flagCodes[flag]).join(' ') + ']';
table(eventTab, eventHeader, eventResults.map(({ event, before, after, flags, note }) => [
  event.id + ' · ' + event.title.en, event.date, before.period, null, null, null,
  after?.period ?? null, null, null, null, null, null, null, flags.map(flag => flagLabels[flag]).join(' · '), note.en, null, null,
  eventChartLabel({ event, flags }), null, null, null, null,
]));
const eventLast = 7 + eventResults.length;
eventTab.getRange('A8:V' + eventLast).format.rowHeight = 53;
eventTab.getRange('A8:A' + eventLast).format.wrapText = true;
eventTab.getRange('N8:O' + eventLast).format.wrapText = true;
eventTab.getRange('C8:C' + eventLast).format.horizontalAlignment = 'center';
eventTab.getRange('G8:G' + eventLast).format.horizontalAlignment = 'center';
eventTab.getRange('D8:F' + eventLast).setNumberFormat(percent);
eventTab.getRange('H8:J' + eventLast).setNumberFormat(percent);
eventTab.getRange('K8:M' + eventLast).setNumberFormat(change);
eventTab.getRange('S8:S' + eventLast).setNumberFormat('0.#');
eventTab.getRange('T8:V' + eventLast).setNumberFormat('+0.00" pp/yr";-0.00" pp/yr";0.00" pp/yr"');
const surveyRows = new Map(ordered.slice(0, surveyCount).map(({ year }, index) => [year, tableStart + index]));
const rateFormulas = point => ['C', 'D', 'E'].map(col => {
  const cell = "'Poverty comparison'!" + col + surveyRows.get(point.year);
  return '=IF(ISNUMBER(' + cell + '),' + cell + ',"")';
});
eventResults.forEach(({ before, after }, index) => {
  const row = index + 8;
  eventTab.getRange('D' + row + ':F' + row).formulas = [rateFormulas(before)];
  source(eventTab, before.source, row, 'P', comparisonSources[before.source]);
  if (!after) {
    eventTab.getRange('G' + row + ':M' + row).format.fill = '#F1E9D7';
    eventTab.getRange('S' + row + ':V' + row).format.fill = '#F1E9D7';
    return;
  }
  eventTab.getRange('H' + row + ':J' + row).formulas = [rateFormulas(after)];
  eventTab.getRange('K' + row + ':M' + row).formulas = [
    ['H', 'I', 'J'].map((col, i) => {
      const baseline = ['D', 'E', 'F'][i] + row;
      const later = col + row;
      return '=IF(COUNT(' + baseline + ',' + later + ')<2,"",ROUND(' + later + '-' + baseline + ',1))';
    }),
  ];
  const beforeYear = "'Poverty comparison'!A" + surveyRows.get(before.year);
  const afterYear = "'Poverty comparison'!A" + surveyRows.get(after.year);
  eventTab.getRange('S' + row).formulas = [
    ['=IF(COUNT(' + beforeYear + ',' + afterYear + ')<2,"",' + afterYear + '-' + beforeYear + ')'],
  ];
  eventTab.getRange('T' + row + ':V' + row).formulas = [['K', 'L', 'M'].map(col => {
    const total = col + row;
    const duration = 'S' + row;
    return '=IF(COUNT(' + total + ',' + duration + ')<2,"",IF(' + duration + '>0,' + total + '/' + duration + ',""))';
  })];
  source(eventTab, after.source, row, 'Q', comparisonSources[after.source]);
});

const chartNoteRow = eventLast + 2;
sourceLink(eventTab, 6, 'A', 'Go to chart below the table', "#'Before and after events'!A" + chartNoteRow);
sourceLink(eventTab, 6, 'D', 'Go to annualized table columns', "#'Before and after events'!S7");
const chartNotes = eventTab.getRange('A' + chartNoteRow + ':A' + (chartNoteRow + 1));
chartNotes.values = [
  ['Chart flags  ·  G Major gap  ·  B Coverage or source break  ·  I Different survey instruments  ·  M No post-event rate'],
  ['O Overlapping fieldwork  ·  D Distant benchmark  ·  S Shared survey window. Use the matching event ID in the table for details.'],
];
chartNotes.format.font = { size: 10, color: '#425B56' };
const eventChart = plot(eventTab, 'bar', 'Annualized poverty changes around the 15 events (percentage points per year)',
  'A' + (chartNoteRow + 2), 'M' + (chartNoteRow + 37));
eventChart.barOptions = { grouping: 'clustered', gapWidth: 70, overlap: 0 };
eventChart.xAxis = { tickLabelPosition: 'low', textStyle: { fontSize: 11 } };
eventChart.yAxis = { ...eventChangeScale, numberFormatCode: '0.0" pp/yr"', numberFormatSourceLinked: false };
workbook.recalculate();
['National', 'Urban', 'Rural'].forEach((label, index) =>
  series(eventTab, eventChart, label, 'R', ['T', 'U', 'V'][index], 8, eventLast, index, false));
const lastPairedIndex = eventResults.findLastIndex(({ after }) => after != null);
eventChart.series.items.forEach((item, index) => {
  // Preserve all event categories without caching trailing missing rates as zero.
  item.values = eventResults.slice(0, lastPairedIndex + 1).map(result => result.annualized?.[index]);
});

const rankingTab = sheet('Coverage rankings', 'Annualized poverty rankings with consistent survey coverage', [
  'Five events qualify across three survey windows. Rank 1 is the largest decline within each group. Events sharing endpoints tie.',
  'The rankings use 4.9% for urban poverty in 2007 from the joint comparison. The historical chart retains the retrospective series at 4.8%.',
  'Instrument and timing flags remain visible. The rows below the chart also show why ten events are excluded.',
], [44, 17, 34, 36, 15, 11, 15, 11, 15, 11, 15, 27]);
sourceLink(rankingTab, 6, 'A', 'HCP and World Bank, 2001–2014', earlyRankingSeries);
sourceLink(rankingTab, 6, 'C', 'HCP, 2014–2022', laterRankingSeries);
sourceLink(rankingTab, 6, 'D', 'Go to eligibility table', "#'Coverage rankings'!A26");
rankingTab.getRange('K3').values = [['2007 urban (%)']];
rankingTab.getRange('L3').values = [[rankedUrban2007]];
rankingTab.getRange('L3').setNumberFormat(percent);
const rankingLabels = translations.en.eventRanking.status;
const rankingHeaderRow = 26;
const firstRankingRow = rankingHeaderRow + 1;
const lastRankedRow = rankingHeaderRow + rankedEvents.filter(result => result.ranks).length;
const lastRankingRow = rankingHeaderRow + rankedEvents.length;
table(rankingTab, ['Event', 'Survey window', 'Eligibility', 'Flags', 'National (pp/yr)', 'National rank', 'Urban (pp/yr)', 'Urban rank',
  'Rural (pp/yr)', 'Rural rank', 'Chart label', 'Comparison source'], rankedEvents.map(result => {
  const { event, before, after, status, flags } = result;
  return [event.id + ' · ' + event.title.en, before.period + ' → ' + (after?.period ?? '—'), rankingLabels[status],
    flags.map(flag => flagLabels[flag]).join(' · '), null, null, null, null, null, null, eventChartLabel(result), null];
}), { headerRow: rankingHeaderRow, frozenRows: 6 });
const rankingBody = rankingTab.getRange('A' + firstRankingRow + ':L' + lastRankingRow);
rankingBody.format.rowHeight = 35;
rankingBody.format.wrapText = true;
for (const col of ['E', 'G', 'I']) {
  rankingTab.getRange(col + firstRankingRow + ':' + col + lastRankingRow).setNumberFormat('+0.00" pp/yr";-0.00" pp/yr";0.00" pp/yr"');
}
const eventTableRows = new Map(eventResults.map(({ event }, index) => [event.id, index + 8]));
rankedEvents.forEach(({ event, before, after, ranks, rankingSource }, index) => {
  const row = firstRankingRow + index;
  if (!ranks) {
    rankingTab.getRange('E' + row + ':J' + row).format.fill = '#F1E9D7';
    return;
  }
  const sourceRow = eventTableRows.get(event.id);
  const eventCell = col => "'Before and after events'!" + col + sourceRow;
  const beforeUrban = before.year === 2007 ? '$L$3' : eventCell('E');
  const afterUrban = after.year === 2007 ? '$L$3' : eventCell('I');
  const rank = col => '=IF(ISNUMBER(' + col + row + '),RANK(' + col + row + ',$' + col + '$' + firstRankingRow +
    ':$' + col + '$' + lastRankedRow + ',1),"")';
  rankingTab.getRange('E' + row + ':J' + row).formulas = [[
    '=' + eventCell('T'), rank('E'),
    '=IF(COUNT(' + beforeUrban + ',' + afterUrban + ',' + eventCell('S') + ')=3,ROUND(' + afterUrban + '-' +
      beforeUrban + ',1)/' + eventCell('S') + ',"")', rank('G'),
    '=' + eventCell('V'), rank('I'),
  ]];
  sourceLink(rankingTab, row, 'L', rankingSource === earlyRankingSeries ? 'HCP and World Bank' : 'HCP', rankingSource);
});
const rankingChart = plot(rankingTab, 'bar', 'Ranked survey windows (percentage points per year)', 'A8', 'J25');
rankingChart.barOptions = { grouping: 'clustered', gapWidth: 70, overlap: 0 };
rankingChart.xAxis = { tickLabelPosition: 'low' };
rankingChart.yAxis = { ...eventChangeScale, numberFormatCode: '0.0" pp/yr"', numberFormatSourceLinked: false };
workbook.recalculate();
['National', 'Urban', 'Rural'].forEach((label, index) =>
  series(rankingTab, rankingChart, label, 'K', ['E', 'G', 'I'][index], firstRankingRow, lastRankedRow, index, false));

const archiveFlags = {
  muslimHouseholds: 'Moroccan Muslim households',
  residentHouseholds: 'All resident households',
  benchmark: 'Later benchmark',
  bankWindow: 'Approximate date window',
  bankEstimate: '1979 estimate (footnote f)',
};
function archiveRates(key, name, title, details, relatedSources) {
  const bank = key === 'historicalBank';
  const headers = ['Plot year', 'National', 'Urban', 'Rural', 'Source period', 'Coverage / status'];
  if (bank) headers.push('Urban line (US$/person)', 'Rural line (US$/person)');
  const tab = sheet(name, title, details, [12, 11, 11, 11, 17, 33, 19, 19, 4, 15, 15, 15, 15, 15, 15]);
  const rows = data[key];
  table(tab, headers, rows.map(([year, national, urban, rural, period, flag, ...thresholds]) =>
    [year, national, urban, rural, period, archiveFlags[flag], ...thresholds]));
  const last = 7 + rows.length;
  tab.getRange('A8:A' + last).setNumberFormat(bank ? '0' : '0.0');
  tab.getRange('B8:D' + last).setNumberFormat(percent);
  if (bank) tab.getRange('G8:H' + last).setNumberFormat('$0');
  [key, ...relatedSources].forEach((id, index) => source(tab, id, last + 3 + index));
  const chart = plot(tab, 'scatter', title, 'J7', 'P27');
  chart.xAxis = { min: 1955, max: 1990, majorUnit: 5, numberFormatCode: '0', numberFormatSourceLinked: false };
  chart.yAxis = { min: 0, max: 70, majorUnit: 10, numberFormatCode: '0"%"', numberFormatSourceLinked: false };
  ['National', 'Urban', 'Rural'].forEach((label, index) => {
    if (!bank || index > 0) series(tab, chart, label, 'A', ['B', 'C', 'D'][index], 8, last, index, true);
  });
}

const surveyWarning = 'Coverage changes in 1970–71. Common population and spending coverage have not been verified.';
const surveyGap = 'No rates in this series before 1959 or in 1972–83. The 1984–85 point is a later benchmark.';
archiveRates('historicalDepf', 'Historical DEPF', 'Historical poverty rate in the DEPF table', [
  surveyWarning, surveyGap, 'The DEPF table gives 42.7% in 1970–71. Another HCP publication gives 42.4%.',
], ['surveyScope', 'historicalVariant']);
archiveRates('historicalRelative', 'Historical relative', 'Weighted relative poverty in the HCP / CERED table', [
  surveyWarning, surveyGap, 'Weighted relative measure from Table 3. The modern national-line series uses a separate definition.',
], ['surveyScope']);
archiveRates('historicalBank', 'Historical World Bank', 'World Bank archival absolute-income poverty', [
  'The early labels denote date windows. Footnote f dates the latest estimate to 1979.',
  'National rates are absent. The 1979 point is an estimate with no new survey documented in this table.',
  'Thresholds are published US dollars per capita. The World Bank PIP series uses a separate PPP line.',
], ['historicalBankVariant']);

const protectorate = sheet('Protectorate evidence', 'Protectorate archives | Household budgets and sample coverage', [
  'The 1954 study covers Yacoub el Mansour in Rabat. Food spending is a share of household expenditure.',
  'The 1955 count measures the coverage of a separate survey. No national poverty rate was verified before 1959.',
], [12, 61, 16, 29, 32, 16]);
table(protectorate, ['Year', 'Statistic', 'Value', 'Unit', 'Source'],
  data.historicalContext.map(([year, id, value, unit]) => [year, data.contextLabels[id], value, unit, null]));
protectorate.getRange('C8:C11').setNumberFormat('#,##0');
protectorate.getRange('C9').setNumberFormat(percent);
data.historicalContext.forEach((row, index) => {
  const [, url] = data.sources[row[4]];
  const cell = protectorate.getRange('E' + (8 + index));
  cell.formulas = [['=HYPERLINK("' + url + '","' + (row[4] === 'rabat1954' ? 'Rabat household study, Table I' : 'HCP survey inventory, p. 374') + '")']];
  cell.format.font = { color: '#275993', underline: 'single', size: 10 };
});

const surveyFlags = {
  consumption1985: 'ENCDM expenditure survey',
  living1991: 'ENNVM · 1982 census frame',
  living1999: 'ENNVM · 1994 census frame',
  modeled1994: 'Modeled from census and survey',
};
const surveyGaps = 'Survey observations only. Other years through 2000 are blank. The 1994 map has its own worksheet.';
function periodRates(key, name, title, details, supplementalHeaders, supplementalSource) {
  const tab = sheet(name, title, details, [13, 12, 12, 12, 16, 31, 16, 18, 18, 18]);
  const rows = data[key];
  table(tab, ['Plot year', 'National', 'Urban', 'Rural', 'Source period', 'Survey or coverage', 'Rural − urban', ...supplementalHeaders],
    rows.map(([year, national, urban, rural, period, flag, ...extra]) =>
      [year, national, urban, rural, period, surveyFlags[flag], null, ...extra]));
  const last = 7 + rows.length;
  tab.getRange('A8:A' + last).setNumberFormat(key === 'map1994' ? '0' : '0.0');
  tab.getRange('B8:D' + last).setNumberFormat(percent);
  residenceGap(tab, 'G', rows.length);
  if (supplementalHeaders.length) tab.getRangeByIndexes(7, 7, rows.length, supplementalHeaders.length).setNumberFormat('#,##0');
  source(tab, key, 12);
  const ids = [...new Set(rows.map(row => data.coverageSources[row[5]]))];
  if (supplementalSource) ids.push(supplementalSource);
  ids.forEach((id, index) => source(tab, id, 13 + index));
  if (key === 'map1994') return;
  const chart = plot(tab, 'scatter', title, 'A18', 'I40');
  chart.xAxis = { min: 1984, max: 2000, majorUnit: 4, numberFormatCode: '0', numberFormatSourceLinked: false };
  ['National', 'Urban', 'Rural'].forEach((label, index) => series(tab, chart, label, 'A', ['B', 'C', 'D'][index], 8, last, index, true));
}

const poorCounts = ['National poor (000s)', 'Urban poor (000s)', 'Rural poor (000s)'];
periodRates('profileUpper', 'Survey upper line', 'Monetary poverty at the upper line', [
  surveyGaps,
  'The profile flags possible consumption overestimation in 1990–91. Its indicative alternative is 14.6% nationally.',
  'The chart uses the published 13.1%. The 1998–99 thresholds were recalculated for each residence group.',
], poorCounts, 'profileThresholds');
periodRates('profileLower', 'Survey lower line', 'Monetary poverty at the lower line', [
  surveyGaps,
  'The lower-line population is included in the upper-line population. Counts are in thousands of people.',
], poorCounts);
periodRates('depfRetrospective', 'DEPF retrospective', 'Poverty rates in the later DEPF publication', [
  surveyGaps,
  'The later publication gives 16.3% nationally in 1998–99. The historical profile gives 19.0% for the same round.',
  'The two publications show the same 1998–99 nominal thresholds. The difference in the rates is unresolved.',
], ['Urban line (MAD/person/year)', 'Rural line (MAD/person/year)']);
periodRates('map1994', '1994 poverty map', '1994 poverty map | Modeled estimates', [
  'HCP and the World Bank combined the 1994 census with the 1998–99 living standards survey.',
  'This modeled point sits outside the direct household survey series.',
], []);

ratesTab('monetary', 'National poverty line', 'Monetary poverty at Morocco’s national line', [
  'The 2019 ENSR interviewed 3,290 households from December 2019 to March 2020.',
  'The 2022 reference point comes from the 18,000-household ENNVM, fielded March 2022 to March 2023.',
  '2023–2025 are blank. The chart contains survey reference years only.',
], { references: ['incomeSurvey', 'living', 'latestHcp'] });
ratesTab('supplementalMonetary', 'Supplemental monetary', 'Supplemental monetary poverty estimates', [
  '2004 combines census and survey data. 2011 and 2018 use survey-to-survey imputation.',
  'The OMD and ODD reports provide intermediate estimates for 2008 and 2015–17.',
  '2021 uses a COVID household panel. Methods vary across points, which are shown unconnected.',
]);
ratesTab('ondhPanel', 'ONDH household panel', 'Absolute poverty in the ONDH household panel', [
  'Longitudinal panel waves in 2012, 2013, 2015 and 2017. Use these rates within the panel series.',
], { axis: [2011, 2019, 2], ceiling: 15, tick: 3 });
ratesTab('monetaryVulnerability', 'Monetary vulnerability', 'Vulnerability to monetary poverty', [
  'Share with spending per person between the national poverty line and 1.5 times that line.',
  'HCP Social Indicators, Table 6.19. The 2019 survey and 2022–23 survey differ in design.',
], { ceiling: 35 });
const paired = monetaryVulnerabilityPairs(data);
const observedPairs = paired.filter(point => point.values);
const pairedGaps = vulnerabilityGaps(paired);
const pairedTab = sheet('Poverty and vulnerability', 'Monetary poverty and vulnerability by residence', [
  'Poverty is below the applicable poverty line. Vulnerability covers spending per person between the line and 1.5 times the line.',
  'Gold diamonds mark missing-year midpoints. Gray crosses mark survey instrument changes. Rate markers represent five HCP benchmarks.',
  'Rural poverty fell from 9.5% in 2014 to 6.9% in 2022. Rural vulnerability stayed near 19%, moving from 19.3% to 19.2%.',
  'Urban poverty rose from 1.6% in 2014 to 2.2% in 2022. Urban vulnerability rose from 7.9% to 9.5%. These benchmark differences are descriptive.',
], [11, 15, 16, 15, 16, 16, 16, 17, 17, 26, 65]);
const pairedHeaders = ['Urban poverty', 'Urban vulnerability', 'Rural poverty', 'Rural vulnerability'];
const pairedHeaderRow = 34;
const pairedFirst = pairedHeaderRow + 1;
const pairedLast = pairedHeaderRow + paired.length;
table(pairedTab, ['Year', ...pairedHeaders, 'Urban vulnerability minus poverty', 'Rural vulnerability minus poverty',
  'Poverty rural minus urban', 'Vulnerability rural minus urban', 'Survey', 'Coverage note'],
  paired.map(({ year, values, survey }) => [year, ...(values ?? [null, null, null, null]), null, null, null, null,
    survey, survey ? data.coverageNotes[survey] : 'Data gap. No paired rates in HCP Table 6.19.']),
  { headerRow: pairedHeaderRow, frozenRows: 6 });
pairedTab.getRange('B' + pairedFirst + ':E' + pairedLast).setNumberFormat(percent);
const pairedDifferences = pairedTab.getRange('F' + pairedFirst + ':I' + pairedLast);
pairedDifferences.formulas = paired.map((_, index) => {
  const row = pairedFirst + index;
  return [['C','B'], ['E','D'], ['D','B'], ['E','C']].map(([end, start]) =>
    '=IF(COUNT(' + start + row + ',' + end + row + ')=2,ROUND(' + end + row + '-' + start + row + ',1),"")');
});
pairedDifferences.setNumberFormat(change);
pairedTab.getRange('A34:K34').format.rowHeight = 46;
pairedTab.getRange('K' + pairedFirst + ':K' + pairedLast).format.wrapText = true;
paired.forEach(({ values }, index) => {
  const row = pairedFirst + index;
  const range = pairedTab.getRange('A' + row + ':K' + row);
  if (values) range.format.rowHeight = 37;
  else range.format.fill = '#F1E9D7';
});
source(pairedTab, 'monetaryVulnerability', 31, 'A', 'HCP Table 6.19 (paired rates)');
sourceLink(pairedTab, 32, 'A', 'HCP definition of poverty and vulnerability', vulnerableDefinition);
sourceLink(pairedTab, 33, 'A', 'HCP Table 6.17 (estimated people affected)', vulnerableCountsSource);
pairedTab.getRange('F31').values = [['In 2022 the HCP estimated 2.51 million vulnerable people in rural areas and 2.24 million in urban areas.']];

const pairedChart = plot(pairedTab, 'scatter', 'Share of residents at each survey benchmark', 'A8', 'K30');
pairedChart.xAxis = { min: vulnerabilityWindow.first, max: vulnerabilityWindow.last, majorUnit: 5,
  numberFormatCode: '0', numberFormatSourceLinked: false };
pairedChart.yAxis = { min: 0, max: 39, majorUnit: 5, numberFormatCode: '0"%"', numberFormatSourceLinked: false };
pairedTab.getRange('N7:R7').values = [['Year', ...pairedHeaders]];
pairedTab.getRange('N8:R' + (7 + observedPairs.length)).formulas = observedPairs.map(({ year }) =>
  ['A', 'B', 'C', 'D', 'E'].map(col => '=' + col + (pairedFirst + year - vulnerabilityWindow.first)));
const surveyChanges = observedPairs.slice(1).map(({ year }) => [year, 36]);
pairedTab.getRange('S7:T' + (7 + pairedGaps.length)).values = [
  ['Gap midpoint', 'Marker height'], ...pairedGaps.map(({ start, end }) => [(start + end) / 2, 38]),
];
pairedTab.getRange('U7:V' + (7 + surveyChanges.length)).values = [['Survey change', 'Marker height'], ...surveyChanges];
workbook.recalculate();
const pairedStyles = [
  { symbol: 'circle', color: '#146759' }, { symbol: 'square', color: '#8B4E89' },
  { symbol: 'triangle', color: '#478A79' }, { symbol: 'diamond', color: '#B473AF' },
];
pairedHeaders.forEach((label, index) =>
  series(pairedTab, pairedChart, label, 'N', ['O','P','Q','R'][index], 8, 7 + observedPairs.length, index, true, pairedStyles[index]));
series(pairedTab, pairedChart, 'Missing years (midpoint)', 'S', 'T', 8, 7 + pairedGaps.length, 0, true,
  { symbol: 'diamond', color: '#A18249', size: 8 });
series(pairedTab, pairedChart, 'Survey instrument change', 'U', 'V', 8, 7 + surveyChanges.length, 0, true,
  { symbol: 'x', color: '#59646B', size: 8 });
ratesTab('extremePoverty', 'Extreme poverty 1.90', 'Extreme poverty at HCP’s $1.90 PPP line', [
  'Earlier international threshold as used by HCP. The urban 2019 zero is printed as zero in the source.',
  'Figures are shown at the table’s published precision.',
], { ceiling: 2, tick: 0.5, decimal: 2 });
ratesTab('surveyMpi', 'Survey multidimensional', 'Multidimensional poverty in household surveys', [
  'HCP reported this three-point comparison using ENCDM 2001 and 2014 and ENNVM 2022.',
  'The census-based measures are documented on the census worksheets.',
], { ceiling: 80, tick: 10 });
ratesTab('legacyCensusMpi', 'Census poverty 2004–14', 'Multidimensional poverty in the 2017 census release', [
  'Both points use the original HCP 2004–2014 census comparison.',
  'The newer 2014–2024 comparison recalculates the 2014 baseline and appears on Census poverty.',
], { ceiling: 50, tick: 10 });
ratesTab('wbNowcast', 'World Bank nowcasts', 'World Bank modeled poverty at three international lines', [
  'National only, per person per day at 2021 PPP. Urban and rural rates are unavailable.',
  'October 2026 release, using the 2013 ENCDM distribution. Points for 2022–2025 are model estimates.',
], { axis: [2021, 2026, 1], ceiling: 50, tick: 10, labels: ['$3.00/day', '$4.20/day', '$8.30/day'] });
const pip = sheet('International line', 'Monetary poverty at $3.00 per day (2021 PPP)', [
  'World Bank PIP national survey observations. Comparability breaks between the two groups.',
  'Years follow the PIP reporting convention. Missing years and post-2013 values are unfilled.',
], [16, 18, 16, 18, 24, 8, 14, 14, 14, 14, 14, 14]);
table(pip, ['Reporting year', 'National rate', 'Survey', 'Survey year', 'Comparable period'], data.pip);
pip.getRange('B8:B13').setNumberFormat('0.00"%"');
pip.getRange('D8:D13').setNumberFormat('0.00');
source(pip, 'pip', 16);
const pipChart = plot(pip, 'scatter', 'World Bank PIP | two comparable periods', 'G7', 'M27');
pipChart.xAxis = { min: 1980, max: 2020, majorUnit: 10, numberFormatCode: '0', numberFormatSourceLinked: false };
series(pip, pipChart, '1984–1998', 'A', 'B', 8, 10, 0, true);
series(pip, pipChart, '2000–2013', 'A', 'B', 11, 13, 1, true);
ratesTab('census', 'Census poverty', 'Multidimensional poverty in the census', [
  'HCP census headcount, RGPH 2014 and 2024. The 2025 publication uses 2024 reference data.',
  'This release recalculates its 2014 baseline. Years between censuses are unfilled.',
]);

const regions = sheet('Regions', 'Multidimensional poverty and vulnerability by region', [
  'The region names and boundaries follow the HCP source. Change is 2024 minus 2014.',
  'Vulnerability is a separate indicator. Both measures use the census methodology.',
], [32, 29, 15, 15, 15, 17, 17, 15, 4, 17, 17, 17, 17, 17, 17]);
table(regions, ['Region', 'Region (Arabic)', 'Poverty 2014', 'Poverty 2024', 'Poverty change', 'Vulnerability 2014', 'Vulnerability 2024', 'Vulnerability change'],
  data.regions.map(([name, arabic, oldPoverty, newPoverty, oldRisk, newRisk]) => [name, arabic, oldPoverty, newPoverty, null, oldRisk, newRisk, null]));
for (const [output, left, right] of [['E', 'C', 'D'], ['H', 'F', 'G']]) {
  const range = regions.getRange(output + '8:' + output + '19');
  range.setNumberFormat(change);
  range.formulas = data.regions.map((_, index) => {
    const r = index + 8;
    return ['=IF(COUNT(' + left + r + ':' + right + r + ')<2,"",ROUND(' + right + r + '-' + left + r + ',1))'];
  });
}
regions.getRange('C8:D19').setNumberFormat(percent);
regions.getRange('F8:G19').setNumberFormat(percent);
source(regions, 'regions', 22);
const regionChart = plot(regions, 'bar', 'Multidimensional poverty by region', 'J7', 'P35');
regionChart.barOptions.direction = 'bar';
regionChart.barOptions.grouping = 'clustered';
series(regions, regionChart, '2014', 'A', 'C', 8, 19, 0, false);
series(regions, regionChart, '2024', 'A', 'D', 8, 19, 1, false);

const provinces = await loadProvinceMaps();
const provinceMaps = sheet('Province maps', 'Multidimensional poverty by province, 2014–2024', [
  'HCP’s comparable census rates cover all 75 provinces and prefectures. Counts are estimates based on legal census population.',
  'All 75 rates fell. In 37 areas the rate was above the national rate in both years.',
  'Both years use the same 2017 display boundaries. Boundaries by geoBoundaries and © OpenStreetMap contributors, ODbL 1.0.',
], [32, 18, 18, 25, 18, 18, 18, 18, 18, 18, 18]);
sourceLink(provinceMaps, 6, 'A', 'Go to figures and source rows', "#'Province data'!A7");
sourceLink(provinceMaps, 6, 'D', 'Boundary source and license', provinceSources.boundaries);
const atlasPng = await sharp(Buffer.from(workbookAtlas(provinces)), { density: 144 }).png().toBuffer();
provinceMaps.images.add({
  dataUrl: 'data:image/png;base64,' + atlasPng.toString('base64'),
  anchor: { from: { row: 6, col: 0 }, extent: { widthPx: 1170, heightPx: 895 } },
});
const provinceTab = sheet('Province data', 'HCP provincial poverty rates and estimated people affected', [
  'Both poverty rates use the 2025 release. Estimated people affected = published rate × legal census population, rounded to a person.',
  'A province or prefecture is above the national rate if its unrounded census rate is higher. Change is 2024 minus 2014.',
  'Source rows identify the official spreadsheet cells behind each rate and population denominator.',
], [13, 39, 33, 15, 15, 14, 16, 16, 19, 19, 18, 17, 16, 16, 16, 16]);
sourceLink(provinceTab, 6, 'B', 'HCP poverty rates', provinceSources.rates);
sourceLink(provinceTab, 6, 'D', 'HCP population 2014', provinceSources.population2014);
sourceLink(provinceTab, 6, 'G', 'HCP population 2024', provinceSources.population2024);
provinceTab.getRange('K3:L4').values = [
  ['National 2014', nationalProvinceRates[2014]], ['National 2024', nationalProvinceRates[2024]],
];
provinceTab.getRange('L3:L4').setNumberFormat('0.00"%"');
const provinceHeaders = ['HCP code', 'Province or prefecture', 'Name in Arabic', 'Rate 2014', 'Rate 2024', 'Rate change (pp)',
  'Population 2014', 'Population 2024', 'Estimated people 2014', 'Estimated people 2024', 'Estimated count change',
  'Above national rate', '2014 rate row', '2024 rate row', '2014 population row', '2024 population row'];
table(provinceTab, provinceHeaders, provinces.map(province => [
  province.code, province.name, province.ar, province.rate2014, province.rate2024, null, province[2014].population,
  province[2024].population, null, null, null, null, province[2014].rateRow, province[2024].rateRow,
  province[2014].populationRow, province[2024].populationRow,
]));
const provinceLast = 7 + provinces.length;
provinceTab.getRange('D8:E' + provinceLast).setNumberFormat('0.00"%"');
provinceTab.getRange('F8:F' + provinceLast).setNumberFormat('+0.00" pp";-0.00" pp";0.00" pp"');
provinceTab.getRange('G8:K' + provinceLast).setNumberFormat('#,##0');
provinceTab.getRange('F8:F' + provinceLast).formulas = provinces.map((_, index) => {
  const row = index + 8;
  return ['=E' + row + '-D' + row];
});
provinceTab.getRange('I8:L' + provinceLast).formulas = provinces.map((_, index) => {
  const row = index + 8;
  return [
    '=ROUND(D' + row + '*G' + row + '/100,0)',
    '=ROUND(E' + row + '*H' + row + '/100,0)',
    '=J' + row + '-I' + row,
    '=CHOOSE(1+IF(D' + row + '>$L$3,1,0)+IF(E' + row + '>$L$4,2,0),"Neither year","2014 only","2024 only","Both years")',
  ];
});

const deprivation = await loadProvinceDeprivations(provinces);
const deprivationCopy = translations.en.deprivations;
const dimensionTab = sheet('MPI dimensions', 'Education, health and living conditions in the MPI', [
  'HCP’s published shares describe the decline of the index and the composition of the remaining index in 2024.',
  'The MPI is scaled to 0–100. A share of the decline describes index accounting and does not measure policy effects.',
  'Education leads the decline in 69 of 75 areas and is the largest dimension of the 2024 index in all 75.',
], [12, 39, 14, 14, 17, 17, 17, 17, 17, 17, 17, 13, 13, 24, 16, 16]);
sourceLink(dimensionTab, 6, 'B', 'HCP census MPI spreadsheet', provinceSources.rates);
sourceLink(dimensionTab, 6, 'D', 'Go to provincial breakdown', "#'MPI dimensions'!A26");
const dimensionHeaders = ['HCP code', 'Area', 'MPI 2014 (0–100)', 'MPI 2024 (0–100)', 'MPI decline (points)',
  ...deprivationCopy.dimensions.map(label => label + ' (% of decline)'),
  ...deprivationCopy.dimensions.map(label => label + ' (% of 2024 MPI)'), 'Source row 2014', 'Source row 2024'];
const dimensionStart = 27;
const dimensionLast = dimensionStart + deprivation.length - 1;
table(dimensionTab, dimensionHeaders, deprivation.map(unit => [
  unit.code, unit.name, unit.mpi2014, unit.mpi2024, null, ...unit.dimensions.map(item => item.fallShare),
  ...unit.dimensions.map(item => item.share2024), unit.row2014, unit.row2024,
]), { headerRow: dimensionStart - 1, frozenRows: 6 });
dimensionTab.getRange('A26:M26').format.rowHeight = 32;
dimensionTab.getRange('C' + dimensionStart + ':E' + dimensionLast).setNumberFormat('0.000');
dimensionTab.getRange('F' + dimensionStart + ':K' + dimensionLast).setNumberFormat(percent);
dimensionTab.getRange('E' + dimensionStart + ':E' + dimensionLast).formulas =
  deprivation.map((_, index) => ['=C' + (dimensionStart + index) + '-D' + (dimensionStart + index)]);
dimensionTab.getRange('N7:P10').values = [
  ['Dimension', 'Share of decline', 'Share of 2024 MPI'],
  ...deprivationCopy.dimensions.map(name => [name, null, null]),
];
dimensionTab.getRange('O8:P10').formulas = ['F', 'G', 'H'].map((col, index) =>
  ['=' + col + dimensionStart, '=' + ['I', 'J', 'K'][index] + dimensionStart]);
const dimensionChart = plot(dimensionTab, 'bar', 'National MPI decomposition (percent share)', 'A7', 'M25');
dimensionChart.barOptions = { grouping: 'clustered', gapWidth: 75, overlap: 0 };
dimensionChart.yAxis = { min: 0, max: 60, majorUnit: 10, numberFormatCode: '0"%"', numberFormatSourceLinked: false };
workbook.recalculate();
series(dimensionTab, dimensionChart, 'Share of decline', 'N', 'O', 8, 10, 0, false);
series(dimensionTab, dimensionChart, 'Share of 2024 MPI', 'N', 'P', 8, 10, 1, false);

const indicatorTab = sheet('MPI indicators', 'Ten deprivation indicators by province and prefecture', [
  'Prevalence means the percentage of the population reporting each deprivation. It is distinct from the share of the MPI.',
  'Positive decline values show contributions to a lower MPI. Negative values mark increases in the indicator’s MPI component.',
  'The chart shows national contributions on a common MPI-point scale (0–100 index). Full provincial results follow.',
], [12, 39, 39, 17, 14, 14, 16, 16, 17, 17, 19, 19, 13, 13, 40, 17, 17]);
sourceLink(indicatorTab, 6, 'B', 'HCP census MPI spreadsheet', provinceSources.rates);
sourceLink(indicatorTab, 6, 'D', 'Go to indicator breakdown', "#'MPI indicators'!A31");
const indicatorHeaders = ['HCP code', 'Area', 'Indicator', 'Dimension', 'MPI 2014 (0–100)', 'MPI 2024 (0–100)',
  'Share of 2014 MPI (%)', 'Share of 2024 MPI (%)', 'Decline (MPI points)', 'Share of MPI decline (%)',
  'Population deprived 2014 (%)', 'Population deprived 2024 (%)', 'Source row 2014', 'Source row 2024'];
const indicatorStart = 32;
const indicatorLast = indicatorStart + deprivation.length * deprivationCopy.indicators.length - 1;
table(indicatorTab, indicatorHeaders, deprivation.flatMap(unit => unit.indicators.map((item, index) => [
  unit.code, unit.name, deprivationCopy.indicators[index], deprivationCopy.dimensions[indicatorDimensions[index]],
  unit.mpi2014, unit.mpi2024, item.share2014, item.share2024, null, null, item.prevalence2014, item.prevalence2024,
  unit.row2014, unit.row2024,
])), { headerRow: indicatorStart - 1, frozenRows: 6 });
indicatorTab.getRange('A31:N31').format.rowHeight = 34;
indicatorTab.getRange('E' + indicatorStart + ':F' + indicatorLast).setNumberFormat('0.000');
indicatorTab.getRange('G' + indicatorStart + ':H' + indicatorLast).setNumberFormat(percent);
indicatorTab.getRange('I' + indicatorStart + ':I' + indicatorLast).setNumberFormat('+0.000;-0.000;0.000');
indicatorTab.getRange('J' + indicatorStart + ':L' + indicatorLast).setNumberFormat(percent);
indicatorTab.getRange('I' + indicatorStart + ':J' + indicatorLast).formulas =
  Array.from({ length: indicatorLast - indicatorStart + 1 }, (_, index) => {
    const row = indicatorStart + index;
    return ['=(E' + row + '*G' + row + '-F' + row + '*H' + row + ')/100',
      '=IF(E' + row + '>F' + row + ',100*I' + row + '/(E' + row + '-F' + row + '),"")'];
  });
const sortedIndicators = deprivation[0].indicators.map((item, index) => ({ index, fall: item.fallPoints }))
  .sort((a,b) => a.fall - b.fall);
indicatorTab.getRange('O7:Q17').values = [
  ['Indicator', 'Contribution to decline', '2024 component'],
  ...sortedIndicators.map(({ index }) => [deprivationCopy.indicators[index], null, null]),
];
indicatorTab.getRange('P8:Q17').formulas = sortedIndicators.map(({ index }) => {
  const row = indicatorStart + index;
  return ['=I' + row, '=F' + row + '*H' + row + '/100'];
});
const indicatorChart = plot(indicatorTab, 'bar', 'National MPI decline and remaining deprivation (MPI points)', 'A7', 'N30');
indicatorChart.barOptions = { direction: 'bar', grouping: 'clustered', gapWidth: 70, overlap: 0 };
indicatorChart.yAxis = { min: 0, max: 0.9, majorUnit: 0.1, numberFormatCode: '0.0', numberFormatSourceLinked: false };
workbook.recalculate();
series(indicatorTab, indicatorChart, 'Contribution to decline', 'O', 'P', 8, 17, 0, false);
series(indicatorTab, indicatorChart, '2024 component', 'O', 'Q', 8, 17, 1, false);

const residence = await loadProvinceResidence(provinces);
const residenceCopy = translations.en.residenceGaps;
const trendLabels = residenceCopy.trends;
const residenceDimensions = sheet('Residence dimension gaps', 'Urban–rural gaps by MPI dimension', [
  'The rural minus urban gap is measured in MPI points. Positive values indicate higher rural deprivation.',
  'Fahs-Anjra and Aousserd have gaps for 2024 only. Rural figures are absent for Rabat and Casablanca in both years.',
  'A narrowing gap can still be large. Urban and rural classifications follow each census.',
], [13, 39, 18, 14, 14, 14, 14, 14, 14, 15, 21, 32, 14, 14, 14, 14]);
const residenceIndicators = sheet('Residence indicator gaps', 'Urban–rural gaps for the ten deprivation indicators', [
  'Gap = rural minus urban prevalence, in percentage points. A positive gap indicates higher rural deprivation.',
  'Comparisons with missing residence observations are blank. The coverage column lists the missing observations.',
  'The trend compares the size of the gap with a 0.01-point tolerance and reports sign reversals separately.',
], [13, 39, 36, 14, 14, 14, 14, 14, 14, 15, 21, 32, 14, 14, 14, 14]);
sourceLink(residenceDimensions, 6, 'A', 'HCP residence tables', provinceSources.rates);
sourceLink(residenceDimensions, 6, 'C', 'Go to comparison table', "#'Residence dimension gaps'!A58");
sourceLink(residenceDimensions, 6, 'F', 'Boundary data · © OpenStreetMap, ODbL', provinceSources.boundaries);
sourceLink(residenceIndicators, 6, 'A', 'HCP residence tables', provinceSources.rates);
const residenceHeaders = ['HCP code','Area','Series','Urban 2014','Rural 2014','Gap 2014','Urban 2024','Rural 2024',
  'Gap 2024','Change in gap','Trend','Missing observations','Urban 2014 row','Rural 2014 row','Urban 2024 row','Rural 2024 row'];
const residenceTables = [
  { tab: residenceDimensions, field: 'dimensions', labels: deprivationCopy.dimensions, header: 58 },
  { tab: residenceIndicators, field: 'indicators', labels: deprivationCopy.indicators, header: 7 },
];
const fmtMissing = unit => unit.missing.map(key => residenceCopy[key.slice(0, -4)] + ' ' + key.slice(-4)).join(' · ');
for (const { tab, field, labels, header } of residenceTables) {
  const records = residence.flatMap(unit => unit[field].map((item, i) => ({ unit, item, label: labels[i] })));
  table(tab, residenceHeaders, records.map(({ unit, item, label }) => [
    unit.code, unit.name, label, item.urban2014, item.rural2014, null, item.urban2024, item.rural2024,
    null, null, null, fmtMissing(unit) || null, ...unit.rows.map(value => value ?? null),
  ]), { headerRow: header, frozenRows: field === 'dimensions' ? 6 : 7 });
  const last = header + records.length;
  tab.getRange('D' + (header + 1) + ':J' + last).setNumberFormat('0.00;-0.00;0.00');
  tab.getRange('L' + (header + 1) + ':L' + last).format.wrapText = true;
  records.forEach(({ unit }, index) => {
    const row = index + header + 1;
    const older = 'F' + row;
    const newer = 'I' + row;
    const absoluteChange = 'ABS(' + newer + ')-ABS(' + older + ')';
    tab.getRange(older).formulas = [['=IF(COUNT(D' + row + ':E' + row + ')=2,E' + row + '-D' + row + ',"")']];
    tab.getRange(newer + ':K' + row).formulas = [[
      '=IF(COUNT(G' + row + ':H' + row + ')=2,H' + row + '-G' + row + ',"")',
      '=IF(COUNT(' + older + ',' + newer + ')=2,' + newer + '-' + older + ',"")',
      '=IF(COUNT(' + older + ',' + newer + ')<>2,"' + trendLabels.missing +
        '",IF(AND(ABS(' + older + ')>=' + gapTolerance + ',ABS(' + newer + ')>=' + gapTolerance + ',' +
        older + '*' + newer + '<0),"' + trendLabels.reversed + '",IF(' + absoluteChange + '>=' + gapTolerance + ',"' +
        trendLabels.widened + '",IF(' + absoluteChange + '<=-' + gapTolerance + ',"' + trendLabels.narrowed +
        '","' + trendLabels.stable + '"))))',
    ]];
    if (unit.missing.length) tab.getRange('K' + row + ':L' + row).format.fill = '#F1E9D7';
  });
}
residenceDimensions.getRange('A7:D10').values = [
  ['National gap', '2014 MPI points', '2024 MPI points', 'Change'],
  ...deprivationCopy.dimensions.map((label, i) => {
    const item = residence[0].dimensions[i];
    return [label, item.gap2014, item.gap2024, item.change];
  }),
];
residenceDimensions.getRange('A7:D7').format.fill = '#DBEBE5';
residenceDimensions.getRange('B8:D10').setNumberFormat('0.00;-0.00;0.00');
const gapMapViews = [
  { field: 'trend', title: 'Gap trend', colors: trendColors, labels: { ...trendLabels, missing: 'Missing' } },
  { field: 'level', title: '2024 gap (MPI points)', colors: levelColors, labels: { ...residenceCopy.levels, missing: 'Missing' } },
].flatMap(({ field, title, colors, labels }) => deprivationCopy.dimensions.map((name, i) => ({
  title: name + ' · ' + title,
  colors: Object.values(colors),
  legendFontSize: field === 'level' ? 10 : 12,
  labels: Object.keys(colors).map(key => labels[key]),
  color: unit => colors[unit.dimensions[i][field]],
})));
const gapAtlasPng = await sharp(Buffer.from(renderProvinceAtlas(residence.slice(1), gapMapViews)), { density: 144 }).png().toBuffer();
residenceDimensions.images.add({
  dataUrl: 'data:image/png;base64,' + gapAtlasPng.toString('base64'),
  anchor: { from: { row: 10, col: 0 }, extent: { widthPx: 1170, heightPx: 895 } },
});

const drivers = decomposeResidenceGaps(residence);
const driverDetails = sheet('Gap driver details', 'Indicator contributions to the change in the rural–urban MPI gap', [
  'MPI components are shown on the 0–100 scale. Contribution = 2014 gap minus 2024 gap. Positive values reduce the signed rural excess.',
  'The prevalence columns measure population deprivation rates in percentage points. Those gaps answer a different question from MPI contributions.',
  'Gray coverage flags identify absent HCP residence observations. Gaps and contributions remain blank if the necessary values are unavailable.',
], [13, 39, 37, 15, 15, 15, 15, 15, 15, 17, 17, 17, 16, 22, 33, 13, 13, 13, 13]);
sourceLink(driverDetails, 6, 'A', 'HCP urban and rural results', provinceSources.rates);
const detailStart = 8;
const detailLast = detailStart + drivers.length * deprivationCopy.indicators.length - 1;
table(driverDetails, ['HCP code','Area','Indicator','Urban MPI 2014','Rural MPI 2014','MPI gap 2014','Urban MPI 2024','Rural MPI 2024',
  'MPI gap 2024','Contribution (MPI points)','Prev. gap 2014 (pp)','Prev. gap 2024 (pp)','Prev. gap change (pp)','Prevalence trend',
  'Missing observations','Urban 2014 row','Rural 2014 row','Urban 2024 row','Rural 2024 row'],
drivers.flatMap(unit => unit.changes.map((item, i) => [
  unit.code, unit.name, deprivationCopy.indicators[i], item.urban2014, item.rural2014, null, item.urban2024,
  item.rural2024, null, null, null, null, null, trendLabels[item.prevalence.trend], fmtMissing(unit) || null,
  ...unit.rows.map(value => value ?? null),
])));
driverDetails.getRange('A7:S7').format.rowHeight = 34;
driverDetails.getRange('D8:M' + detailLast).setNumberFormat('0.000;-0.000;0.000');
driverDetails.getRange('F8:F' + detailLast).formulas = Array.from({ length: detailLast - detailStart + 1 }, (_, index) => {
  const row = detailStart + index;
  return ['=IF(COUNT(D' + row + ':E' + row + ')=2,E' + row + '-D' + row + ',"")'];
});
driverDetails.getRange('I8:M' + detailLast).formulas = Array.from({ length: detailLast - detailStart + 1 }, (_, index) => {
  const row = detailStart + index;
  const indicatorGap = col => "'Residence indicator gaps'!" + col + row;
  return [
    '=IF(COUNT(G' + row + ':H' + row + ')=2,H' + row + '-G' + row + ',"")',
    '=IF(COUNT(F' + row + ',I' + row + ')=2,F' + row + '-I' + row + ',"")',
    ...['F','I','J'].map(col => '=IF(ISNUMBER(' + indicatorGap(col) + '),' + indicatorGap(col) + ',"")'),
  ];
});
for (const [i, unit] of drivers.entries()) {
  if (!unit.missing.length) continue;
  const row = detailStart + i * deprivationCopy.indicators.length;
  driverDetails.getRange('O' + row + ':O' + (row + deprivationCopy.indicators.length - 1)).format.fill = '#F1E9D7';
}

const driverSummary = sheet('Gap drivers', 'Which deprivations narrowed the rural–urban MPI gap', [
  'The national gap fell from 8.21 to 4.07 MPI points. Insufficient years of schooling and child non-attendance accounted for about 52% of the narrowing.',
  'The largest persistent gap is the highest 2024 prevalence gap among indicators with higher rural prevalence in both years.',
  'The widening column identifies the largest increase in rural excess prevalence. The table marks missing comparisons and the total gap reversal in Médiouna.',
], [13, 40, 15, 15, 15, 35, 17, 36, 17, 17, 35, 17, 32, 38, 17]);
sourceLink(driverSummary, 6, 'A', 'HCP residence results', provinceSources.rates);
sourceLink(driverSummary, 6, 'C', 'Go to provincial summary', "#'Gap drivers'!A28");
sourceLink(driverSummary, 6, 'F', 'Go to indicator components', "#'Gap driver details'!A7");
sourceLink(driverSummary, 6, 'I', 'Go to provincial maps', "#'Gap driver maps'!A1");
const driverHeader = 28;
table(driverSummary, ['HCP code','Area','MPI gap 2014','MPI gap 2024','MPI gap reduction','Leading contributor','Contribution (MPI points)',
  'Largest persistent gap','Prev. gap 2014 (pp)','Prev. gap 2024 (pp)','Largest widening','Prev. increase (pp)','Coverage'],
drivers.map(unit => [
  unit.code, unit.name, unit.gap2014, unit.gap2024, unit.narrowing,
  unit.leading ? deprivationCopy.indicators[unit.leading.index] : null, unit.leading?.narrowing ?? null,
  unit.persistent ? deprivationCopy.indicators[unit.persistent.index] : null, unit.persistent?.prevalence.gap2014 ?? null,
  unit.persistent?.prevalence.gap2024 ?? null, unit.widening ? deprivationCopy.indicators[unit.widening.index] : null,
  unit.widening?.prevalence.change ?? null,
  fmtMissing(unit) || (unit.gap2024 < 0 && unit.gap2014 > 0 ? 'Total gap reversed' : null),
]), { headerRow: driverHeader, frozenRows: 6 });
driverSummary.getRange('A28:M28').format.rowHeight = 34;
for (const cols of [['C','E'],['G','G'],['I','J'],['L','L']]) {
  driverSummary.getRange(cols[0] + (driverHeader + 1) + ':' + cols[1] + (driverHeader + drivers.length))
    .setNumberFormat('0.00;-0.00;0.00');
}
const nationalDriverOrder = [...drivers[0].changes].sort((a,b) => a.narrowing - b.narrowing);
driverSummary.getRange('N7:O17').values = [
  ['Indicator','Contribution to narrowing'],
  ...nationalDriverOrder.map(item => [deprivationCopy.indicators[item.index], null]),
];
driverSummary.getRange('O8:O17').formulas = nationalDriverOrder.map(item =>
  ["='Gap driver details'!J" + (detailStart + item.index)]);
const driverChart = plot(driverSummary, 'bar', 'National contributions to narrowing the rural–urban gap (MPI points)', 'A7', 'M27');
driverChart.barOptions = { direction: 'bar', grouping: 'clustered', gapWidth: 72, overlap: 0 };
driverChart.yAxis = { min: 0, max: 1.3, majorUnit: 0.2, numberFormatCode: '0.0', numberFormatSourceLinked: false };
driverChart.hasLegend = false;
workbook.recalculate();
series(driverSummary, driverChart, 'Contribution to narrowing', 'N', 'O', 8, 17, 0, false);

const driverMaps = sheet('Gap driver maps', 'Which deprivations explain provincial rural–urban gaps', [
  'The first map uses MPI points. The second and third use prevalence in percentage points. Colors identify indicators, not the size of the gap.',
  'Gray marks missing comparisons. Médiouna’s MPI gap reversed. Five areas with full data had no widening rural prevalence gap.',
  'Four areas lack full residence comparisons. Boundaries by geoBoundaries and © OpenStreetMap contributors, ODbL 1.0.',
], [35, 16, 16, 32, 16, 16, 16, 16, 16, 16, 16]);
sourceLink(driverMaps, 6, 'A', 'Go to provincial summary', "#'Gap drivers'!A28");
sourceLink(driverMaps, 6, 'D', 'Go to indicator data', "#'Gap driver details'!A7");
sourceLink(driverMaps, 6, 'F', 'HCP residence tables', provinceSources.rates);
const mapLabels = {
  childMortality: 'Child mortality', disability: 'Disability', schoolAttendance: 'Non-attendance', schoolYears: 'Schooling years',
  electricity: 'Electricity', water: 'Water', sanitation: 'Sanitation', housing: 'Housing floor', cooking: 'Cooking', communication: 'Communication',
  reversed: 'Gap reversed', missing: 'Missing comparison',
};
const shortTitles = { leading: 'Largest contributor to narrowing', persistent: 'Largest persistent prevalence gap',
  widening: 'Largest widening in prevalence' };
const shortNone = { leading: 'No qualifying decline', persistent: 'No persistent gap', widening: 'No rural widening' };
const driverViews = gapDriverMapViews(drivers.slice(1)).map(view => ({
  title: shortTitles[view.field], labels: view.categories.map(key =>
    (mapLabels[key] ?? shortNone[view.field]) + ' (' + view.counts.get(key) + ')'),
  colors: view.colors, color: view.color, legendColumns: 3, legendFontSize: 10,
}));
const { data: driverPng, info: driverImage } = await sharp(Buffer.from(renderProvinceAtlas(drivers.slice(1), driverViews)),
  { density: 144 }).png().toBuffer({ resolveWithObject: true });
driverMaps.images.add({
  dataUrl: 'data:image/png;base64,' + driverPng.toString('base64'),
  anchor: { from: { row: 6, col: 0 }, extent: { widthPx: driverImage.width / 2, heightPx: driverImage.height / 2 } },
});

workbook.recalculate();
const folder = new URL('docs/assets/', import.meta.url);
await mkdir(folder, { recursive: true });
const output = fileURLToPath(new URL('MoroccanPoverty.xlsx', folder));
await (await SpreadsheetFile.exportXlsx(workbook)).save(output);

const saved = await SpreadsheetFile.importXlsx(await FileBlob.load(output));
const checks = [
  ['Historical DEPF', 'B8:D10', [[55.7,43.8,60], [42.7,38.3,44.7], [21,13.3,26.8]]],
  ['Historical relative', 'B8:D10', [[53.4,39.4,58.4], [42.3,28.4,49.8], [23.5,13.7,30.9]]],
  ['Historical World Bank', 'C8:D10', [[51,49], [38,45], [28,45]]],
  ['Protectorate evidence', 'C8:C11', [[85], [65.3], [3036], [1406]]],
  ['Survey upper line', 'B8:D10', [[21.1,13.8,26.7], [13.1,7.6,18], [19,12,27.2]]],
  ['Survey upper line', 'G8:G10', [[12.9], [10.4], [15.2]]],
  ['Survey lower line', 'B8:D10', [[12.5,6.9,16.8], [7,2.8,10.7], [9.9,4.3,16.5]]],
  ['Survey lower line', 'H8:J10', [[2726,650,2076], [1791,336,1455], [2761,642,2119]]],
  ['DEPF retrospective', 'B8:D10', [[21,13.3,26.8], [13.1,7.6,18], [16.3,9.5,24.2]]],
  ['1994 poverty map', 'B8:D8', [[16.5,10.4,23]]],
  ['National poverty line', 'F8:F12', [[17.5], [9.6], [7.9], [3.4], [4.7]]],
  ['Supplemental monetary', 'B15:D15', [[3,1,6.8]]],
  ['ONDH household panel', 'B11:D11', [[1.4,0.1,3.4]]],
  ['Monetary vulnerability', 'B12:D12', [[12.9,9.5,19.2]]],
  ['Extreme poverty 1.90', 'B9:D9', [[0.11,0,0.3]]],
  ['Survey multidimensional', 'B10:D10', [[5.7,2.6,11.2]]],
  ['Census poverty 2004–14', 'B9:D9', [[8.2,2,17.7]]],
  ['World Bank nowcasts', 'B11:D11', [[2,6.7,37.5]]],
  ['Census poverty', 'F8:F9', [[19.5], [10.1]]],
  ['Regions', 'H18', [[0.2]]],
];
for (const [name, range, expected] of checks) {
  assert.deepEqual(saved.worksheets.getItem(name).getRange(range).values, expected, name);
}
assert.equal(saved.worksheets.items.reduce((sum, tab) => sum + tab.charts.items.length, 0), 26);
const savedInequality = saved.worksheets.getItem('Consumption inequality');
assert.deepEqual(savedInequality.getRange('B57:G59').values, [
  [4.8, 1.6, 9.5, 39.5, 38.8, 31.7], [1.7, 0.5, 3.9, 38.5, 37.9, 30.2], [3.9, 2.2, 6.9, 40.5, 40, 31.1],
]);
savedInequality.getRange(`I${palmaStart}:K${palmaEnd}`).values.forEach(([value, urban, rural], index) => {
  const shares = inequality.palma[index].deciles;
  const result = shares[4] / shares.slice(0, 4).reduce((sum, share) => sum + share, 0);
  assert.ok(Math.abs(value - result) < 1e-10);
  assert.ok(urban == null && rural == null);
});
assert.deepEqual(savedInequality.charts.items.map(chart => chart.series.items.length), [3, 2]);
const savedPairs = saved.worksheets.getItem('Poverty and vulnerability');
assert.deepEqual(savedPairs.getRange('B' + pairedFirst + ':E' + pairedLast).values,
  paired.map(({ values }) => values ?? [null, null, null, null]));
assert.deepEqual(savedPairs.getRange('F57:I57').values, [[7.3, 12.3, 4.7, 9.7]]);
assert.equal(savedPairs.charts.items[0].series.items.length, 6);
const savedDrivers = saved.worksheets.getItem('Gap driver details');
const computedDrivers = savedDrivers.getRange('J' + detailStart + ':M' + detailLast).values;
assert.equal(computedDrivers.length, 760);
drivers.flatMap(unit => unit.changes).forEach((item, index) => {
  [item.narrowing, item.prevalence.gap2014, item.prevalence.gap2024, item.prevalence.change].forEach((value, col) => {
    const actual = computedDrivers[index][col];
    if (value == null) assert.ok(actual == null || actual === '');
    else assert.ok(Math.abs(actual - value) < 1e-9);
  });
});
const savedDimensions = saved.worksheets.getItem('MPI dimensions');
const savedIndicators = saved.worksheets.getItem('MPI indicators');
for (const { tab, field, header } of residenceTables) {
  const sheet = saved.worksheets.getItem(tab.name);
  const expected = residence.flatMap(unit => unit[field]);
  const results = sheet.getRange('D' + (header + 1) + ':K' + (header + expected.length)).values;
  expected.forEach((item, index) => {
    const values = [item.urban2014, item.rural2014, item.gap2014, item.urban2024, item.rural2024, item.gap2024, item.change];
    values.forEach((value, j) => {
      const actual = results[index][j];
      if (value == null) assert.ok(actual == null || actual === '');
      else assert.ok(Math.abs(actual - value) < 1e-10);
    });
    assert.equal(results[index][7], trendLabels[item.trend]);
  });
}
assert.equal(saved.worksheets.getItem('Residence dimension gaps').images.items.length, 1);
assert.equal(saved.worksheets.getItem('Gap driver maps').images.items.length, 1);
assert.equal(savedDimensions.getRange('A' + dimensionStart + ':A' + dimensionLast).values.length, 76);
assert.deepEqual(savedDimensions.getRange('F' + dimensionStart + ':K' + dimensionLast).values,
  deprivation.map(unit => [...unit.dimensions.map(item => item.fallShare), ...unit.dimensions.map(item => item.share2024)]));
const computedIndicators = savedIndicators.getRange('I' + indicatorStart + ':J' + indicatorLast).values;
assert.equal(computedIndicators.length, 760);
deprivation.flatMap(unit => unit.indicators).forEach((item, index) => {
  assert.ok(Math.abs(computedIndicators[index][0] - item.fallPoints) < 1e-9);
  assert.ok(Math.abs(computedIndicators[index][1] - item.fallShare) < 1e-9);
});
const savedProvinces = saved.worksheets.getItem('Province data');
assert.deepEqual(savedProvinces.getRange('A8:A' + provinceLast).values.flat(), provinces.map(province => province.code));
assert.deepEqual(savedProvinces.getRange('I8:L' + provinceLast).values,
  provinces.map(province => [province.count2014, province.count2024, province.countChange,
    ['Neither year','2014 only','2024 only','Both years'][province.above]]));
assert.equal(saved.worksheets.getItem('Province maps').images.items.length, 1);
const savedComparison = saved.worksheets.getItem('Poverty comparison');
assert.equal(comparison.length, 19);
const comparisonSeries = savedComparison.charts.items[0].series.items;
assert.equal(comparisonSeries.length, 10);
assert.deepEqual(comparisonSeries.slice(8).map(item => item.xValues), eventStyles.map(({ kind }) =>
  timeline.filter(event => event.kind === kind).map(({ year }) => year)));
assert.deepEqual(savedComparison.getRange('A43:A' + timelineEnd).values.flat(), timeline.map(({ id }) => id));
assert.deepEqual(savedComparison.getRange('C' + tableStart + ':E' + tableStart).values[0], [55.7, 43.8, 60]);
const lastSurvey = tableStart + surveyCount - 1;
assert.deepEqual(savedComparison.getRange('C' + lastSurvey + ':E' + lastSurvey).values[0], [3.9, 2.2, 6.9]);
const firstGap = tableStart + ordered.length;
assert.ok(savedComparison.getRange('C' + firstGap + ':E' + (firstGap + comparisonGaps.length - 1))
  .values.flat().every(value => value == null || value === ''));
const savedEvents = saved.worksheets.getItem('Before and after events');
const savedRanking = saved.worksheets.getItem('Coverage rankings');
assert.equal(savedRanking.charts.items[0].series.items.length, 3);
rankedEvents.forEach(({ ranks, rankingAnnualized }, index) => {
  const row = firstRankingRow + index;
  const actual = savedRanking.getRange('E' + row + ':J' + row).values[0];
  if (ranks) {
    assert.deepEqual(actual, rankingAnnualized.flatMap((value, j) => [value, ranks[j]]));
  } else {
    assert.ok(actual.every(value => value == null || value === ''));
  }
});
const savedEventSeries = savedEvents.charts.items[0].series.items;
assert.equal(savedEventSeries.length, 3);
for (const [index, item] of savedEventSeries.entries()) {
  assert.deepEqual(item.categories, eventResults.map(eventChartLabel));
  assert.deepEqual(item.values.slice(0, 11), eventResults.slice(0, 11).map(result => result.annualized[index]));
  assert.ok(item.values.slice(11).every(value => value == null || value === ''));
}
assert.equal(eventResults.length, 15);
assert.equal(eventResults.filter(result => result.after).length, 11);
for (const [index, { before, after, changes, years, annualized }] of eventResults.entries()) {
  const row = index + 8;
  assert.deepEqual(savedEvents.getRange('D' + row + ':F' + row).values[0], before.rates);
  const actualAfter = savedEvents.getRange('H' + row + ':J' + row).values[0];
  const actualChanges = savedEvents.getRange('K' + row + ':M' + row).values[0];
  const actualAnnualized = savedEvents.getRange('S' + row + ':V' + row).values[0];
  if (after) {
    assert.deepEqual(actualAfter, after.rates);
    assert.deepEqual(actualChanges, changes);
    assert.deepEqual(actualAnnualized, [years, ...annualized]);
  } else {
    assert.ok([...actualAfter, ...actualChanges, ...actualAnnualized].every(value => value == null || value === ''));
  }
}
const savedBank = saved.worksheets.getItem('Historical World Bank');
assert.ok(savedBank.getRange('B8:B10').values.flat().every(value => value == null || value === ''));
assert.equal(savedBank.charts.items[0].series.items.length, 2);
const monetary = saved.worksheets.getItem('National poverty line');
assert.ok(monetary.getRange('B13:D15').values.flat().every(value => value == null || value === ''));
monetary.getRange('D8').values = [[null]];
saved.recalculate();
assert.equal(monetary.getRange('F8').values[0][0], '');
if (process.env.POVERTY_INEQUALITY_PREVIEW) {
  const preview = await workbook.render({ sheetName: inequalityTab.name, range: 'A1:L59', format: 'png', headers: false });
  await writeFile(new URL('preview-Consumption inequality.png', import.meta.url), new Uint8Array(await preview.arrayBuffer()));
}
if (process.env.POVERTY_PREVIEW) {
  for (const [name, range] of [['Overview', 'A1:F31'], ['Poverty comparison', 'A1:I46'],
    ['Before and after events', 'A24:M61'], ['Coverage rankings', 'A1:L33'], ['Province maps', 'A1:K53'],
    ['MPI dimensions', 'A1:M35'], ['MPI indicators', 'A1:N41'], ['Residence dimension gaps', 'A1:K60'],
    ['Gap drivers', 'A1:M36'], ['Gap driver maps', 'A1:K32'], ['Poverty and vulnerability', 'A1:K42']]) {
    const preview = await workbook.render({ sheetName: name, range, format: 'png', headers: false });
    await writeFile(new URL('preview-' + name + '.png', import.meta.url), new Uint8Array(await preview.arrayBuffer()));
  }
}
console.log('Verified residence gaps, missing observations, both atlases, existing MPI tables and charts.');
