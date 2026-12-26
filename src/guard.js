// Runs before the game's own code. If that code can't load (lost connection, a
// half-updated copy), say so: otherwise Start is a button that does nothing.
(function guard() {
  var timer = setTimeout(bad, 30000);
  function bad() {
    if (window.__booted) return;
    clearTimeout(timer);
    var box = document.getElementById('oops');
    if (!box) { document.addEventListener('DOMContentLoaded', bad); return; }
    box.hidden = false;
    document.getElementById('oopsText').textContent = "The game didn't load all the way. Check the internet connection and reload.";
    document.getElementById('reload').onclick = function reload() { location.reload(); };
  }
  window.addEventListener('error', function failed(e) {
    if (!window.__booted && (e.filename || (e.target && e.target.tagName === 'SCRIPT'))) bad();
  }, true);
}());
