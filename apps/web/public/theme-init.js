(function () {
  try {
    var stored = window.localStorage.getItem('omniqr-theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = stored ? stored === 'dark' : prefersDark;
    document.documentElement.classList.toggle('dark', isDark);
  } catch {
    // Theme preference is optional; light mode is the safe fallback.
  }
})();
