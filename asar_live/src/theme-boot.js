// Resolves the theme before the first paint so light-theme users never see a dark frame.
// Mirrors the theme logic at the top of renderer.js, which remains the source of truth.
(() => {
  const params = new URLSearchParams(location.search);
  const valid = ['system', 'light', 'dark'];
  let preference = params.get('theme');
  if (!valid.includes(preference)) {
    try { preference = localStorage.getItem('gemma-studio-theme'); } catch { preference = null; }
  }
  if (!valid.includes(preference)) preference = params.get('deployment') === '1' ? 'light' : 'dark';
  const theme = preference === 'system'
    ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
    : preference;
  document.documentElement.dataset.theme = theme;
})();
