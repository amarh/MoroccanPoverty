import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export const dimensionKeys = ['education', 'health', 'living'];
export const dimensionColors = ['#126f60', '#805493', '#a9542b'];
export const indicatorKeys = [
  'childMortality', 'disability', 'schoolAttendance', 'schoolYears', 'electricity',
  'water', 'sanitation', 'housing', 'cooking', 'communication',
];
export const indicatorDimensions = [1, 1, 0, 0, 2, 2, 2, 2, 2, 2];
export const largestIndex = array => array.indexOf(Math.max(...array));

export async function loadProvinceDeprivations(provinces) {
  const file = new URL('data/province-deprivations.json', import.meta.url);
  const published = JSON.parse(await readFile(file, 'utf8'));
  const byCode = new Map(published.map(unit => [unit.code, unit]));
  assert.equal(byCode.size, provinces.length + 1);
  return [{ code: '0', name: 'National', ar: 'المستوى الوطني' }, ...provinces].map(province => {
    const input = byCode.get(province.code);
    assert.ok(input, province.code);
    const before = input[2014], after = input[2024];
    const mpi2014 = before.mpi * 100;
    const mpi2024 = after.mpi * 100;
    const fall = mpi2014 - mpi2024;
    assert.ok(fall > 0, province.code);
    const components = (shares2014, shares2024) => shares2014.map((share2014, index) => {
      const share2024 = shares2024[index];
      const fallPoints = before.mpi * share2014 - after.mpi * share2024;
      return { share2014, share2024, fallPoints, fallShare: 100 * fallPoints / fall };
    });
    const dimensions = components(before.dimensionShares, after.dimensionShares).map((item, index) => {
      assert.ok(Math.abs(item.fallShare - input.declineShares[index]) < 1e-8, province.code);
      return { ...item, fallShare: input.declineShares[index] };
    });
    const indicators = components(before.indicatorShares, after.indicatorShares).map((item, index) => ({
      ...item, prevalence2014: before.prevalence[index], prevalence2024: after.prevalence[index],
    }));
    assert.ok(Math.abs(indicators.reduce((sum, item) => sum + item.fallPoints, 0) - fall) < 0.00001, province.code);
    return {
      ...province, row2014: before.row, row2024: after.row, mpi2014, mpi2024, mpiFall: fall, dimensions, indicators,
      leadingFallDimension: largestIndex(dimensions.map(item => item.fallShare)),
      leading2024Indicator: largestIndex(indicators.map(item => item.share2024)),
    };
  });
}
