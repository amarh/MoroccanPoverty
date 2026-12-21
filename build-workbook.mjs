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
    chart.applySeriesStyle(chart.series.items.length - 1, { marker: { symbol: ['circle', 'diamond', 'triangle'][index], size: 7, fill: colors[index] } });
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

const overview = sheet('Overview', 'Poverty in Morocco | 1959–2024', [
  'Poverty estimates start in 1959–60. The 1954–55 evidence describes local living conditions and survey coverage.',
  'Blank years are data gaps. No annual values are interpolated. pp means percentage points.',
  'The historical surveys have a coverage break. Archive and modern series appear in separate charts.',
], [28, 18, 19, 53, 30, 24]);
table(overview, ['Worksheet', 'First observation', 'Last observation', 'Measure', 'Coverage', 'Observations'], [
  ['Historical DEPF', '1959–60', '1984–85', 'Historical poverty rate as published by DEPF', 'National, urban, rural', 3],
  ['Historical relative', '1959–60', '1984–85', 'HCP / CERED weighted relative poverty', 'National, urban, rural', 3],
  ['Historical World Bank', '1959–61', 1979, 'Archival absolute-income poverty estimates', 'Urban and rural only', 3],
  ['Protectorate evidence', 1954, 1955, 'Local food spending and survey sample counts', 'Limited study coverage', 4],
  ['National poverty line', 2001, 2022, 'HCP monetary poverty headcount', 'National, urban, rural', 5],
  ['International line', 1984, 2013, 'World Bank $3.00/day, 2021 PPP', 'National', 6],
  ['Census poverty', 2014, 2024, 'HCP multidimensional poverty headcount', 'National, urban, rural', 2],
  ['Regions', 2014, 2024, 'HCP multidimensional headcount and vulnerability', '12 regions as published', 24],
]);
overview.getRange('A17').values = [['Each data tab includes source links and coverage notes.']];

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
  ['Historical DEPF', 'B8:D10', [[55.7,43.8,60], [42.7,38.3,44.7], [21,13.3,26.8]]],
  ['Historical relative', 'B8:D10', [[53.4,39.4,58.4], [42.3,28.4,49.8], [23.5,13.7,30.9]]],
  ['Historical World Bank', 'C8:D10', [[51,49], [38,45], [28,45]]],
  ['Protectorate evidence', 'C8:C11', [[85], [65.3], [3036], [1406]]],
  ['National poverty line', 'F8:F12', [[17.5], [9.6], [7.9], [3.4], [4.7]]],
  ['Census poverty', 'F8:F9', [[19.5], [10.1]]],
  ['Regions', 'H18', [[0.2]]],
];
for (const [name, range, expected] of checks) {
  assert.deepEqual(saved.worksheets.getItem(name).getRange(range).values, expected, name);
}
assert.equal(saved.worksheets.items.reduce((sum, tab) => sum + tab.charts.items.length, 0), 7);
const savedBank = saved.worksheets.getItem('Historical World Bank');
assert.ok(savedBank.getRange('B8:B10').values.flat().every(value => value == null || value === ''));
assert.equal(savedBank.charts.items[0].series.items.length, 2);
const monetary = saved.worksheets.getItem('National poverty line');
monetary.getRange('D8').values = [[null]];
saved.recalculate();
assert.equal(monetary.getRange('F8').values[0][0], '');
if (process.env.POVERTY_PREVIEW) {
  for (const [name, end] of [['Overview', 'F18'], ['Historical DEPF', 'P27'], ['Historical relative', 'P27'], ['Historical World Bank', 'P27'], ['Protectorate evidence', 'F13']]) {
    const preview = await workbook.render({ sheetName: name, range: 'A1:' + end, format: 'png', headers: false });
    await writeFile(new URL('preview-' + name + '.png', import.meta.url), new Uint8Array(await preview.arrayBuffer()));
  }
}
console.log('Verified saved workbook, seven charts, archive observations, and blank-input handling.');
