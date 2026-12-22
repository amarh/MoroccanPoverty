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
