const editionLinks = document.querySelectorAll('[data-language]');
const chapterLinks = document.querySelectorAll('.chapter-nav a, .chapter-nav-mobile a');

function syncReaderNavigation() {
  const hash = location.hash;
  for (const link of editionLinks) link.hash = hash;
  for (const link of chapterLinks) {
    if (hash && link.hash === hash) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}

for (const link of document.querySelectorAll('.chapter-nav-mobile a')) {
  link.addEventListener('click', () => {
    link.closest('details').open = false;
    const target = document.getElementById(link.hash.slice(1));
    if (target) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  });
}

window.addEventListener('hashchange', syncReaderNavigation);
syncReaderNavigation();

function connectPovertyMap(map) {
  const select = map.querySelector('select');
  const svg = map.querySelector('svg');
  const canvas = map.querySelector('.map-canvas');
  const details = map.querySelector('.map-values');
  const announcement = map.querySelector('.map-announcement');
  const close = map.querySelector('.map-popover-close');
  const name = details.querySelector('.map-area');
  const fields = details.querySelectorAll('[data-value]');
  const headers = [...details.querySelectorAll('thead th')].map(header => header.textContent);
  const periods = map.querySelector('.map-period');
  const shapes = svg.querySelectorAll('use');
  const levelLegend = map.querySelector('[data-period-legend="levels"]');
  const changeLegend = map.querySelector('[data-period-legend="change"]');
  let selected;

  function updateMapPeriod(period) {
    periods.querySelector('input[value="' + period + '"]').checked = true;
    for (const shape of shapes) shape.setAttribute('fill', shape.getAttribute('data-fill-' + period));
    levelLegend.hidden = period === 'change';
    changeLegend.hidden = period !== 'change';
  }

  function positionPopover(point) {
    const bounds = canvas.getBoundingClientRect();
    const width = details.offsetWidth;
    const height = details.offsetHeight;
    const x = point.clientX - bounds.left;
    const y = point.clientY - bounds.top;
    const left = Math.max(0, Math.min(bounds.width - width, x - width / 2));
    const visibleTop = Math.max(0, 8 - bounds.top);
    const visibleBottom = Math.min(bounds.height, document.documentElement.clientHeight - bounds.top - 8);
    // A linked map may be below or above the viewport on a small screen.
    const fitsInViewport = visibleBottom - visibleTop >= height;
    const minTop = fitsInViewport ? visibleTop : 0;
    const maxTop = Math.max(minTop, (fitsInViewport ? visibleBottom : bounds.height) - height);
    const nearest = y - height - 12 >= minTop ? y - height - 12 : y + 12;
    const top = Math.max(minTop, Math.min(maxTop, nearest));
    details.style.left = left + 'px';
    details.style.top = top + 'px';
  }

  function updateProvince(code, point, announce) {
    select.value = code;
    const option = select.selectedOptions[0];
    selected?.classList.remove('selected-province');
    selected = svg.querySelector('[data-province="' + option.value + '"]');
    selected?.classList.add('selected-province');
    name.textContent = option.value ? option.textContent : '';
    for (const field of fields) field.textContent = option.dataset[field.dataset.value] ?? '';
    details.hidden = !option.value;
    if (selected) {
      const zone = selected.getBoundingClientRect();
      positionPopover(point ?? { clientX: zone.left + zone.width / 2, clientY: zone.top + zone.height / 2 });
    }
    announcement.textContent = announce && option.value ? [name.textContent, ...[...details.querySelectorAll('tbody tr')].map(row =>
      [row.cells[0].textContent, ...headers.map((header, index) => header + ' ' + row.cells[index + 1].textContent)].join(', ')
    )].join('. ') : '';
  }

  function shareProvince(code, point) {
    for (const peer of povertyMaps) {
      const isSource = peer.element === map;
      peer.updateProvince(code, isSource ? point : undefined, isSource);
    }
  }

  svg.addEventListener('click', event => {
    const province = event.target.closest('[data-province]');
    shareProvince(province?.dataset.province ?? '', event);
  });
  select.addEventListener('change', () => shareProvince(select.value));
  periods.addEventListener('change', () => {
    const period = periods.querySelector('input:checked').value;
    for (const peer of povertyMaps) peer.updateMapPeriod(period);
  });
  close.addEventListener('click', () => {
    shareProvince('');
    select.focus({ preventScroll: true });
  });
  map.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !details.hidden) shareProvince('');
  });
  map.hidden = false;
  return { element: map, updateMapPeriod, updateProvince };
}

const povertyMaps = [...document.querySelectorAll('#maps-2024 .interactive-map')].map(connectPovertyMap);
for (const map of povertyMaps) {
  map.updateMapPeriod('2024');
  map.updateProvince('');
}

const mapDialog = document.querySelector('.map-dialog');
if (mapDialog && typeof mapDialog.showModal === 'function') {
  for (const link of document.querySelectorAll('[data-map-preview]')) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const title = link.dataset.mapPreview;
      mapDialog.querySelector('h3').textContent = title;
      mapDialog.querySelector('.map-dialog-file').href = link.href;
      const img = new Image();
      img.src = link.href;
      img.alt = title;
      mapDialog.querySelector('.map-dialog-image').replaceChildren(img);
      mapDialog.showModal();
    });
  }
}
