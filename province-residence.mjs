import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dimensionKeys, indicatorKeys } from './province-deprivations.mjs';

export const gapTolerance = 0.01;
export const trendColors = { narrowed: '#207d6c', widened: '#ae5037', reversed: '#78549b', stable: '#d7d0b9', missing: '#e8e9e7' };
export const levelColors = { ruralHigh: '#87412b', ruralMid: '#c36b4b', ruralLow: '#efbda9', urban: '#625487', even: '#d7d0b9', missing: '#e8e9e7' };

export function compareResidence(urban2014, rural2014, urban2024, rural2024) {
  const gap2014 = urban2014 == null || rural2014 == null ? null : rural2014 - urban2014;
  const gap2024 = urban2024 == null || rural2024 == null ? null : rural2024 - urban2024;
  const change = gap2014 == null || gap2024 == null ? null : gap2024 - gap2014;
  const relative = change == null ? null : Math.abs(gap2024) - Math.abs(gap2014);
  let trend = 'missing';
  if (relative != null) {
    if (Math.abs(gap2014) >= gapTolerance && Math.abs(gap2024) >= gapTolerance && gap2014 * gap2024 < 0) trend = 'reversed';
    else if (relative >= gapTolerance) trend = 'widened';
    else if (relative <= -gapTolerance) trend = 'narrowed';
    else trend = 'stable';
  }
  let level = 'missing';
  if (gap2024 != null) {
    if (gap2024 < -gapTolerance) level = 'urban';
    else if (gap2024 >= 3) level = 'ruralHigh';
    else if (gap2024 >= 1) level = 'ruralMid';
    else if (gap2024 >= gapTolerance) level = 'ruralLow';
    else level = 'even';
  }
  return { urban2014, rural2014, gap2014, urban2024, rural2024, gap2024, change, trend, level };
}

export async function loadProvinceResidence(provinces) {
  const rows = JSON.parse(await readFile(new URL('data/province-residence.json', import.meta.url), 'utf8'));
  const byCode = new Map(rows.map(row => [row.code, row]));
  assert.equal(byCode.size, provinces.length + 1);
  return [{ code: '0', name: 'National', ar: 'المستوى الوطني' }, ...provinces].map(province => {
    const row = byCode.get(province.code);
    assert.ok(row, province.code);
    const urban2014 = row.urban[2014], rural2014 = row.rural[2014];
    const urban2024 = row.urban[2024], rural2024 = row.rural[2024];
    const mpi = (point, index) => point ? point.mpi * point.dimensionShares[index] : null;
    const indicatorMpi = (point, index) => point ? point.mpi * point.indicatorShares[index] : null;
    const prevalence = (point, index) => point?.prevalence[index] ?? null;
    const missing = Object.entries({ urban2014, rural2014, urban2024, rural2024 })
      .filter(([, value]) => !value).map(([key]) => key);
    return {
      ...province,
      missing,
      rows: [urban2014?.row, rural2014?.row, urban2024?.row, rural2024?.row],
      dimensions: dimensionKeys.map((_, i) =>
        compareResidence(mpi(urban2014, i), mpi(rural2014, i), mpi(urban2024, i), mpi(rural2024, i))),
      indicators: indicatorKeys.map((_, i) =>
        compareResidence(prevalence(urban2014, i), prevalence(rural2014, i), prevalence(urban2024, i), prevalence(rural2024, i))),
      indicatorMpi: indicatorKeys.map((_, i) =>
        compareResidence(indicatorMpi(urban2014, i), indicatorMpi(rural2014, i), indicatorMpi(urban2024, i), indicatorMpi(rural2024, i))),
    };
  });
}

function largestPositive(items, value) {
  const candidate = items.reduce((best, item) => value(item) > value(best) ? item : best, items[0]);
  return value(candidate) > 0 ? candidate : null;
}

export function decomposeResidenceGaps(residence) {
  return residence.map(unit => {
    const changes = unit.indicatorMpi.map((item, index) => ({
      ...item,
      index,
      narrowing: item.change == null ? null : -item.change,
      prevalence: unit.indicators[index],
    }));
    const include = field => unit.dimensions.every(item => item[field] != null);
    const gap2014 = include('gap2014') ? unit.dimensions.reduce((sum, item) => sum + item.gap2014, 0) : null;
    const gap2024 = include('gap2024') ? unit.dimensions.reduce((sum, item) => sum + item.gap2024, 0) : null;
    const narrowing = gap2014 == null || gap2024 == null ? null : gap2014 - gap2024;
    if (narrowing != null) {
      assert.ok(Math.abs(changes.reduce((sum, item) => sum + item.narrowing, 0) - narrowing) < 1e-5, unit.code);
    }
    const leading = gap2014 >= gapTolerance && gap2024 >= 0 && narrowing >= gapTolerance ?
      largestPositive(changes, item => item.narrowing ?? 0) : null;
    const persistent = largestPositive(changes, ({ prevalence }) => {
      const { gap2014, gap2024 } = prevalence;
      return gap2014 >= gapTolerance && gap2024 >= gapTolerance ? gap2024 : 0;
    });
    const widening = largestPositive(changes, ({ prevalence }) =>
      prevalence.trend === 'widened' && prevalence.gap2024 >= gapTolerance ? prevalence.change : 0);
    return { ...unit, gap2014, gap2024, narrowing, changes, leading, persistent, widening };
  });
}

const gapDriverColors = {
  childMortality: '#b29bcd',
  disability: '#733e91',
  schoolAttendance: '#27809b',
  schoolYears: '#146454',
  electricity: '#d3a52b',
  water: '#325aaa',
  sanitation: '#aa435d',
  housing: '#7c4c34',
  cooking: '#dc7734',
  communication: '#6d8254',
  missing: '#e2e5e5',
  reversed: '#272532',
  none: '#efe3c8',
};

export function gapDriverMapViews(areas) {
  return ['leading', 'persistent', 'widening'].map(field => {
    const category = unit => {
      if (unit.missing.length) return 'missing';
      if (field === 'leading' && unit.gap2014 > 0 && unit.gap2024 < 0) return 'reversed';
      const result = unit[field];
      return result ? indicatorKeys[result.index] : 'none';
    };
    const counts = new Map();
    for (const unit of areas) {
      const key = category(unit);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const categories = [...indicatorKeys, 'reversed', 'none', 'missing'].filter(key => counts.has(key));
    return { field, category, categories, counts, colors: categories.map(key => gapDriverColors[key]),
      color: unit => gapDriverColors[category(unit)] };
  });
}
