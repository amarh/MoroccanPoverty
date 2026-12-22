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
  const fields = {
    name: details.querySelector('.map-area'),
    rate: details.querySelector('.map-rate'),
    count: details.querySelector('.map-count'),
  };
  let selected;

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
    fields.name.textContent = option.value ? option.textContent : '';
    fields.rate.textContent = option.dataset.rate ?? '';
    fields.count.textContent = option.dataset.count ?? '';
    details.hidden = !option.value;
    if (selected) {
      const zone = selected.getBoundingClientRect();
      positionPopover(point ?? { clientX: zone.left + zone.width / 2, clientY: zone.top + zone.height / 2 });
    }
    announcement.textContent = option.value
      ? [fields.name.textContent, ...[...details.querySelectorAll('dt, dd')].map(field => field.textContent)].join('. ')
      : '';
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
  close.addEventListener('click', () => {
    clearProvince();
    select.focus({ preventScroll: true });
  });
  map.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !details.hidden) clearProvince();
  });
  map.hidden = false;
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
