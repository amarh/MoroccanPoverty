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
  const details = map.querySelector('.map-values');
  const prompt = map.querySelector('.map-prompt');
  const fields = {
    name: details.querySelector('.map-area'),
    rate: details.querySelector('.map-rate'),
    count: details.querySelector('.map-count'),
  };
  let selected;

  function updateProvince() {
    const option = select.selectedOptions[0];
    selected?.classList.remove('selected-province');
    selected = svg.querySelector('[data-province="' + option.value + '"]');
    selected?.classList.add('selected-province');
    fields.name.textContent = option.value ? option.textContent : '';
    fields.rate.textContent = option.dataset.rate ?? '';
    fields.count.textContent = option.dataset.count ?? '';
    prompt.hidden = Boolean(option.value);
    details.hidden = !option.value;
  }

  svg.addEventListener('click', event => {
    const province = event.target.closest('[data-province]');
    if (!province) return;
    select.value = province.dataset.province;
    updateProvince();
  });
  select.addEventListener('change', updateProvince);
  updateProvince();
  map.hidden = false;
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
