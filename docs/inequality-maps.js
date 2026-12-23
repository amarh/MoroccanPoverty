const atlas = document.querySelector('[data-inequality-atlas]');

if (atlas) {
  const config = JSON.parse(atlas.querySelector('[data-atlas-config]').textContent);
  const { copy, values, names, periods, palma, missing } = config;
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
  const shareFormat = formatter(2, 'auto', 'percent');
  const title = atlas.querySelector('[data-area-name]');
  const key = atlas.querySelector('[data-key]');
  const detail = atlas.querySelector('[data-detail]');
  const method = atlas.querySelector('[data-method]');
  const history = atlas.querySelector('[data-history]');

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

  function update() {
    const showGini = measure.value === 'gini';
    const period = Number(giniYear.value);
    const change = period >= 3;
    const chosen = area.value;
    const active = showGini ? (change ? 'changes' : 'levels') : 'missing';
    atlas.dataset.measure = measure.value;
    giniYear.closest('label').hidden = !showGini;
    palmaYear.closest('label').hidden = showGini;
    for (const legend of legends) legend.hidden = legend.dataset.legend !== active;
    for (const shape of shapes) {
      const selected = shape.dataset.region === chosen;
      shape.querySelector('path').setAttribute('fill', showGini ? shape.dataset.fills.split(',')[period] : missing);
      shape.setAttribute('aria-pressed', String(selected));
    }
    title.textContent = names[chosen];
    if (showGini) {
      const observed = values[chosen];
      key.querySelector('bdi').textContent = (change ? changeFormat : giniFormat).format(observed[period]);
      detail.textContent = `${change ? copy.points : copy.gini} · ${periods[period]}`;
      writeHistory(observed.map((value, i) => [
        i < 3 ? periods[i] : `${copy.change} ${periods[i]}`,
        (i < 3 ? giniFormat : changeFormat).format(value),
      ]));
      method.textContent = copy.giniNote;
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
  update();
  atlas.querySelector('.inequality-controls').hidden = false;
}
