// Runs before React renders, so the page never flashes white in dark mode.
(function () {
  try {
    var t = localStorage.getItem('rccms.theme');
    if (t === 'dark' || (!t && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.classList.add('dark');
      document.querySelector('meta[name="theme-color"]').setAttribute('content', '#0a1220');
    }
  } catch (e) { /* storage blocked */ }
})();
