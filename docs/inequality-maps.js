const atlas = document.querySelector('[data-inequality-atlas]');

if (atlas) {
  const config = JSON.parse(atlas.querySelector('[data-atlas-config]').textContent);
  const { copy, gini, poverty, names, periods, palma, missing } = config;
  const measure = atlas.querySelector('#ineq-measure');
  const giniYear = atlas.querySelector('#ineq-gini-year');
  const palmaYear = atlas.querySelector('#ineq-palma-year');
  const area = atlas.querySelector('#ineq-area');
  const shapes = [...atlas.querySelectorAll('[data-region]')];
  const legends = [...atlas.querySelectorAll('[data-legend]')];
  const formatter = (digits, signDisplay = 'auto', style = 'decimal') =>
    new Intl.NumberFormat(document.documentElement.lang, {
      minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay, style,
    });
  const giniFormat = formatter(1);
  const changeFormat = formatter(1, 'exceptZero');
  const palmaFormat = formatter(2);
  const povertyFormat = formatter(1, 'auto', 'percent');
  const shareFormat = formatter(2, 'auto', 'percent');
  const title = atlas.querySelector('[data-area-name]');
  const key = atlas.querySelector('[data-key]');
  const detail = atlas.querySelector('[data-detail]');
  const method = atlas.querySelector('[data-method]');
  const history = atlas.querySelector('[data-history]');
  const comparison = atlas.querySelector('[data-comparison]');

  function writeHistory(rows) {
    const content = rows.flatMap(([label, value]) => {
      const term = document.createElement('dt');
      const definition = document.createElement('dd');
      const number = document.createElement('bdi');
      term.textContent = label;
      number.textContent = value;
      definition.append(number);
      return [term, definition];
    });
    history.replaceChildren(...content);
  }

  function formatBenchmark(value, index, povertyMeasure) {
    if (value === null) return '—';
    if (index >= 3) return changeFormat.format(value);
    return povertyMeasure ? povertyFormat.format(value / 100) : giniFormat.format(value);
  }

  function writeComparison(chosen, period) {
    const rows = periods.map((label, index) => {
      const row = document.createElement('tr');
      row.classList.toggle('active-period', period === index);
      const header = document.createElement('th');
      header.scope = 'row';
      header.textContent = index < 3 ? label : `${copy.change} ${label}`;
      row.append(header);
      for (const [series, isPoverty] of [[gini, false], [poverty, true]]) {
        const cell = document.createElement('td');
        const number = document.createElement('bdi');
        const value = series[chosen][index];
        number.textContent = formatBenchmark(value, index, isPoverty);
        if (index >= 3 && value !== null) {
          number.title = isPoverty ? copy.pp : copy.points;
          number.setAttribute('aria-label', `${number.textContent} ${number.title}`);
        }
        cell.append(number);
        cell.classList.toggle('inequality-missing', value === null);
        row.append(cell);
      }
      return row;
    });
    comparison.querySelector('tbody').replaceChildren(...rows);
  }

  function update() {
    const indicator = measure.value;
    const showGini = indicator === 'gini';
    const showPoverty = indicator === 'poverty';
    const showPalma = indicator === 'palma';
    const period = Number(giniYear.value);
    const change = period >= 3;
    const chosen = area.value;
    const active = `${indicator}-${change ? 'changes' : 'levels'}`;
    atlas.dataset.measure = indicator;
    giniYear.closest('label').hidden = showPalma;
    palmaYear.closest('label').hidden = !showPalma;
    comparison.hidden = showPalma;
    history.hidden = !showPalma;
    for (const legend of legends) legend.hidden = legend.dataset.legend !== (showPalma ? 'missing' : active);
    for (const shape of shapes) {
      const selected = shape.dataset.region === chosen;
      const { layer, giniFills, povertyFills } = shape.dataset;
      shape.toggleAttribute('hidden', layer === (showGini ? 'split' : 'group'));
      shape.setAttribute('fill', showPalma ? missing : (showGini ? giniFills : povertyFills).split(',')[period]);
      shape.setAttribute('aria-pressed', String(selected));
    }
    title.textContent = names[chosen];
    if (!showPalma) {
      const value = (showPoverty ? poverty : gini)[chosen][period];
      const units = showPoverty ? copy.pp : copy.points;
      key.querySelector('bdi').textContent = formatBenchmark(value, period, showPoverty);
      detail.textContent = value === null ? copy.noData :
        `${change ? units : copy[indicator]} · ${periods[period]}`;
      writeComparison(chosen, period);
      method.textContent = showGini ? copy.giniNote : copy.povertyNote;
    } else {
      const benchmark = palma[Number(palmaYear.value)];
      const isNational = chosen === 'national';
      const ratio = palmaFormat.format(benchmark.ratio);
      key.querySelector('bdi').textContent = isNational ? ratio : '—';
      detail.textContent = isNational ? `${copy.palma} · ${benchmark.year}` : copy.noPalma;
      writeHistory([
        [`${copy.national} · ${benchmark.year}`, ratio],
        [copy.top, shareFormat.format(benchmark.top)],
        [copy.bottom, shareFormat.format(benchmark.bottom)],
      ]);
      method.textContent = `${copy.palmaNote} ${copy.break}`;
    }
  }

  for (const select of [measure, giniYear, palmaYear, area]) select.addEventListener('change', update);
  for (const shape of shapes) {
    const select = () => {
      area.value = shape.dataset.region;
      update();
    };
    shape.addEventListener('click', select);
    shape.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        select();
      }
    });
  }
  const requested = new URLSearchParams(location.search).get('measure');
  if (['gini', 'poverty', 'palma'].includes(requested)) measure.value = requested;
  update();
  atlas.querySelector('.inequality-controls').hidden = false;
}
