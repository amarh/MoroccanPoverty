import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { FileBlob, SpreadsheetFile, Workbook } from '@oai/artifact-tool';

const data = JSON.parse(await readFile(new URL('data/poverty.json', import.meta.url), 'utf8'));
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

function table(tab, headers, rows) {
  const header = tab.getRangeByIndexes(6, 0, 1, headers.length);
  header.values = [headers];
  header.format = { fill: '#DBEBE5', font: { bold: true, size: 10, color: '#1D3833' }, rowHeight: 28, wrapText: true };
  const body = tab.getRangeByIndexes(7, 0, rows.length, headers.length);
  body.values = rows;
  body.format.font = { size: 10 };
  body.format.rowHeight = 19;
  tab.freezePanes.freezeRows(7);
}

function source(tab, key, row) {
  const [name, url] = data.sources[key];
  tab.getRange('A' + row).formulas = [['=HYPERLINK("' + url + '","' + name + '")']];
  tab.getRange('A' + row).format.font = { color: '#275993', underline: 'single', size: 10 };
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

function series(tab, chart, label, axisCol, valueCol, first, last, index, scatter) {
  const reference = col => "'" + tab.name + "'!$" + col + "$" + first + ":$" + col + "$" + last;
  const values = col => tab.getRange(col + first + ':' + col + last).values.flat();
  const item = chart.series.add(label);
  item.values = values(valueCol);
  item.formula = reference(valueCol);
  if (scatter) {
    item.xValuesSource = reference(axisCol);
    item.xValues = values(axisCol);
    chart.applySeriesStyle(index, { marker: { symbol: ['circle', 'diamond', 'triangle'][index], size: 7, fill: colors[index] } });
  } else {
    item.categoryFormula = reference(axisCol);
    item.categories = values(axisCol);
  }
  item.fill = colors[index];
}

function ratesTab(key, name, title, details) {
  const tab = sheet(name, title, details, [15, 15, 15, 15, 26, 18, 4, 14, 14, 14, 14, 14, 14]);
  const rows = data[key];
  table(tab, ['Reference year', 'National', 'Urban', 'Rural', 'Survey / census', 'Rural − urban'], rows.map(row => [...row, null]));
  const last = 7 + rows.length;
  tab.getRange('B8:D' + last).setNumberFormat(percent);
  tab.getRange('F8:F' + last).formulas = rows.map((_, index) => {
    const r = index + 8;
    return ['=IF(COUNT(C' + r + ':D' + r + ')<2,"",ROUND(D' + r + '-C' + r + ',1))'];
  });
  tab.getRange('F8:F' + last).setNumberFormat(change);
  source(tab, key, last + 3);
  const chart = plot(tab, 'scatter', title, 'H7', 'N27');
  chart.xAxis = { min: 2000, max: 2025, majorUnit: 5, numberFormatCode: '0', numberFormatSourceLinked: false };
  ['National', 'Urban', 'Rural'].forEach((label, index) => series(tab, chart, label, 'A', ['B','C','D'][index], 8, last, index, true));
  return tab;
}

const overview = sheet('Overview', 'Poverty in Morocco | 1984–2024', [
  'Observed rates as published. The three poverty measures use different definitions and are shown separately.',
  'Blank years are data gaps. No annual values are interpolated. pp means percentage points.',
  'The observations start in 1984. The modern HCP monetary series starts in 2001 and ends in 2022 in this release.',
], [28, 18, 19, 53, 30, 24]);
table(overview, ['Worksheet', 'First observation', 'Last observation', 'Measure', 'Coverage', 'Observations'], [
  ['National poverty line', 2001, 2022, 'HCP monetary poverty headcount', 'National, urban, rural', 5],
  ['International line', 1984, 2013, 'World Bank $3.00/day, 2021 PPP', 'National', 6],
  ['Census poverty', 2014, 2024, 'HCP multidimensional poverty headcount', 'National, urban, rural', 2],
  ['Regions', 2014, 2024, 'HCP multidimensional headcount and vulnerability', '12 regions as published', 24],
]);
overview.getRange('A14').values = [['Each data tab includes a source link and the coverage caveat for its series.']];

ratesTab('monetary', 'National poverty line', 'Monetary poverty at Morocco’s national line', [
  'HCP retrospective series. The 2019 point uses the dedicated ENSR survey.',
  '2022 refers to the 2022–2023 living standards survey. The chart shows observed years only.',
]);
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
  'HCP census headcount, RGPH 2014 and 2024. Years between censuses are unfilled.',
  'Survey-based multidimensional estimates form a separate series.',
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

workbook.recalculate();
const folder = new URL('docs/assets/', import.meta.url);
await mkdir(folder, { recursive: true });
const output = fileURLToPath(new URL('MoroccanPoverty.xlsx', folder));
await (await SpreadsheetFile.exportXlsx(workbook)).save(output);

const saved = await SpreadsheetFile.importXlsx(await FileBlob.load(output));
const checks = [
  ['National poverty line', 'F8:F12', [[17.5], [9.6], [7.9], [3.4], [4.7]]],
  ['Census poverty', 'F8:F9', [[19.5], [10.1]]],
  ['Regions', 'H18', [[0.2]]],
];
for (const [name, range, expected] of checks) {
  assert.deepEqual(saved.worksheets.getItem(name).getRange(range).values, expected, name);
}
assert.equal(saved.worksheets.items.reduce((sum, tab) => sum + tab.charts.items.length, 0), 4);
const monetary = saved.worksheets.getItem('National poverty line');
monetary.getRange('D8').values = [[null]];
saved.recalculate();
assert.equal(monetary.getRange('F8').values[0][0], '');
if (process.env.POVERTY_PREVIEW) {
  for (const tab of workbook.worksheets.items) {
    const end = tab.name === 'Regions' ? 'P35' : tab.name === 'Overview' ? 'F15' : 'N27';
    const preview = await workbook.render({ sheetName: tab.name, range: 'A1:' + end, format: 'png', headers: false });
    await writeFile(new URL('preview-' + tab.name + '.png', import.meta.url), new Uint8Array(await preview.arrayBuffer()));
  }
}
console.log('Verified saved workbook, four charts, formula results, and blank-input handling.');
