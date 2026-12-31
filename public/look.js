// Runs before the page is drawn, so a dark screen never flashes white first.
try {
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme =
    localStorage.getItem('quantiva-look') || (dark ? 'dark' : 'light');
} catch {
  // Storage can be switched off. Light is fine then.
}
