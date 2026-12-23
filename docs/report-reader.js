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
    repositionPopover(point);
    announcement.textContent = announce && option.value ? [name.textContent, ...[...details.querySelectorAll('tbody tr')].map(row =>
      [row.cells[0].textContent, ...headers.map((header, index) => header + ' ' + row.cells[index + 1].textContent)].join(', ')
    )].join('. ') : '';
  }

  function repositionPopover(point) {
    if (!selected || details.hidden) return;
    const zone = selected.getBoundingClientRect();
    positionPopover(point ?? { clientX: zone.left + zone.width / 2, clientY: zone.top + zone.height / 2 });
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
  return { element: map, svg, updateMapPeriod, updateProvince, repositionPopover };
}

const povertyMaps = [...document.querySelectorAll('#maps-2024 .interactive-map')].map(connectPovertyMap);
for (const map of povertyMaps) {
  map.updateMapPeriod('2024');
  map.updateProvince('');
}

function connectMapViewport(maps, controls) {
  const extent = maps[0].svg.viewBox.baseVal;
  const { width, height } = extent;
  const fullView = { x: extent.x, y: extent.y, scale: 1 };
  let view = fullView;
  const out = controls.querySelector('[data-zoom="out"]');
  const plus = controls.querySelector('[data-zoom="in"]');
  const reset = controls.querySelector('[data-zoom="reset"]');
  const readout = controls.querySelector('output');
  const percent = new Intl.NumberFormat(document.documentElement.lang, { style: 'percent' });
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function setView(next) {
    const scale = clamp(next.scale, 1, 8);
    const visibleWidth = width / scale;
    const visibleHeight = height / scale;
    view = {
      x: clamp(next.x, fullView.x, fullView.x + width - visibleWidth),
      y: clamp(next.y, fullView.y, fullView.y + height - visibleHeight),
      scale,
    };
    for (const map of maps) {
      map.svg.setAttribute('viewBox', [view.x, view.y, visibleWidth, visibleHeight].join(' '));
      map.svg.classList.toggle('map-pannable', scale > 1);
      map.repositionPopover();
    }
    readout.value = percent.format(scale);
    out.disabled = reset.disabled = scale <= 1;
    plus.disabled = scale >= 8;
  }

  function zoomBy(factor) {
    const { x, y, scale } = view;
    const visibleWidth = width / scale;
    const visibleHeight = height / scale;
    const zone = maps[0].svg.querySelector('.selected-province')?.getBBox();
    const centerX = zone ? zone.x + zone.width / 2 : x + visibleWidth / 2;
    const centerY = zone ? zone.y + zone.height / 2 : y + visibleHeight / 2;
    const anchorX = centerX >= x && centerX <= x + visibleWidth ? centerX : x + visibleWidth / 2;
    const anchorY = centerY >= y && centerY <= y + visibleHeight ? centerY : y + visibleHeight / 2;
    const next = clamp(scale * factor, 1, 8);
    setView({ x: anchorX - (anchorX - x) * scale / next,
      y: anchorY - (anchorY - y) * scale / next, scale: next });
  }

  for (const { svg } of maps) {
    let drag;
    let moved = false;
    svg.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      moved = false;
      if (view.scale > 1) drag = { id: event.pointerId, x: event.clientX, y: event.clientY,
        view, bounds: svg.getBoundingClientRect() };
    });
    svg.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      if (!moved) {
        moved = true;
        svg.setPointerCapture(event.pointerId);
        svg.classList.add('map-dragging');
      }
      const { view: initial, bounds } = drag;
      setView({ x: initial.x - dx * width / (bounds.width * initial.scale),
        y: initial.y - dy * height / (bounds.height * initial.scale), scale: initial.scale });
    });
    function stopDrag(event) {
      if (event.type === 'lostpointercapture' && event.target !== svg) return;
      if (drag?.id !== event.pointerId) return;
      drag = undefined;
      svg.classList.remove('map-dragging');
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) svg.addEventListener(type, stopDrag);
    svg.addEventListener('pointerleave', () => { if (!moved) drag = undefined; });
    svg.addEventListener('click', event => {
      if (moved) event.stopImmediatePropagation();
    }, true);
  }
  plus.addEventListener('click', () => zoomBy(1.5));
  out.addEventListener('click', () => zoomBy(1 / 1.5));
  reset.addEventListener('click', () => setView(fullView));
  window.addEventListener('resize', () => maps.forEach(map => map.repositionPopover()));
  controls.hidden = false;
}

const zoomControls = document.querySelector('.map-zoom');
if (zoomControls && povertyMaps.length) connectMapViewport(povertyMaps, zoomControls);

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
