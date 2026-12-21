export const comparisonGaps = [
  { start: 1961, end: 1970, period: '1961–69' },
  { start: 1972, end: 1984, period: '1972–83' },
  { start: 2023, end: 2025, period: '2023–25' },
];

export const comparisonBreaks = [
  { year: 1970.5, label: '1970–71' },
  { year: 1984.5, label: '1984–85' },
  { year: 2001, label: '2001' },
  { year: 2019, label: '2019' },
  { year: 2022, label: '2022' },
];

export const comparisonSources = {
  historicalDepf: 'DEPF 2009',
  depfRetrospective: 'DEPF 2019',
  monetary: 'HCP survey series',
  map1994: 'DEPF / HCP 1994 map',
  map2004: 'HCP 2004 map',
  mdg2009: 'HCP 2009 MDG report',
  mdg2012: 'HCP 2012 MDG report',
  sdg2020: 'HCP 2020 SDG review',
  covidPanel: 'HCP COVID study',
  latestHcp: 'HCP latest figures',
};

export const eventChangeScale = { min: -2, max: 1.5, majorUnit: 0.5 };

export function comparisonData(data) {
  const survey = [
    ...data.historicalDepf.slice(0, 2).map(row => [...row, 'historicalDepf']),
    ...data.depfRetrospective.map(row => [...row.slice(0, 6), 'depfRetrospective']),
    ...data.monetary.filter(row => row[1] != null).map(([year, national, urban, rural, surveyName]) =>
      [year, national, urban, rural, String(year), surveyName, 'monetary']),
  ];
  const estimate = [
    ...data.map1994.map(row => [...row, 'map1994']),
    ...data.supplementalMonetary.map(([year, national, urban, rural, flag, source]) =>
      [year, national, urban, rural, String(year), flag, source]),
  ];
  const observations = [
    ...survey.map(row => ({ row, kind: 'survey' })),
    ...estimate.map(row => ({ row, kind: 'estimate' })),
  ].map(({ row: [year, national, urban, rural, period, flag, source], kind }) => ({
    year, period, rates: [national, urban, rural], flag, source, kind,
  }));
  return observations.sort((a, b) => a.year - b.year);
}

export function eventComparisons(timeline, windows, comparison) {
  const surveys = new Map(comparison.filter(point => point.kind === 'survey').map(point => [point.year, point]));
  if (Object.keys(windows).length !== timeline.length) throw new Error('Event window count differs from timeline');
  return timeline.map(event => {
    const { before: beforeYear, after: afterYear, flags, note } = windows[event.id];
    const before = surveys.get(beforeYear);
    const after = afterYear == null ? null : surveys.get(afterYear);
    if (!before || before.year >= event.year || (afterYear != null && (!after || after.year <= event.year))) {
      throw new Error('Invalid survey window for ' + event.id);
    }
    const changes = after?.rates.map((rate, index) => Number((rate - before.rates[index]).toFixed(1))) ?? null;
    const years = after ? after.year - before.year : null;
    const annualized = changes?.map(change => change / years) ?? null;
    return { event, before, after, changes, years, annualized, flags, note };
  });
}
