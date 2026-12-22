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
