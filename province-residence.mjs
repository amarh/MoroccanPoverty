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
    };
  });
}
