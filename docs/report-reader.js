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

for (const map of document.querySelectorAll('.interactive-map')) {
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

  function updateMapPeriod() {
    const period = periods.querySelector('input:checked').value;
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
    const nearest = y - height - 12 >= visibleTop ? y - height - 12 : y + 12;
    const top = Math.max(visibleTop, Math.min(Math.max(visibleTop, visibleBottom - height), nearest));
    details.style.left = left + 'px';
    details.style.top = top + 'px';
  }

  function updateProvince(point) {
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
    announcement.textContent = option.value ? [name.textContent, ...[...details.querySelectorAll('tbody tr')].map(row =>
      [row.cells[0].textContent, ...headers.map((header, index) => header + ' ' + row.cells[index + 1].textContent)].join(', ')
    )].join('. ') : '';
  }

  function clearProvince() {
    select.value = '';
    updateProvince();
  }

  svg.addEventListener('click', event => {
    const province = event.target.closest('[data-province]');
    select.value = province?.dataset.province ?? '';
    updateProvince(event);
  });
  select.addEventListener('change', () => updateProvince());
  periods.addEventListener('change', updateMapPeriod);
  close.addEventListener('click', () => {
    clearProvince();
    select.focus({ preventScroll: true });
  });
  map.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !details.hidden) clearProvince();
  });
  map.hidden = false;
  updateMapPeriod();
  updateProvince();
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
