// Classic, render-blocking script for the advent day page. `pagereveal` fires before the
// first paint, before module scripts run, so this has to load in <head>.
// Coming from the slope, it points the "dive into the gate" transition at the tapped gift.
(function () {
  var ZOOM_KEY = "advent-zoom-origin";
  window.addEventListener("pagereveal", function (e) {
    var origin = null;
    try {
      origin = sessionStorage.getItem(ZOOM_KEY);
      sessionStorage.removeItem(ZOOM_KEY);
    } catch (err) {
      return;
    }
    if (!e.viewTransition || !origin || !/^[\d.]+% [\d.]+%$/.test(origin)) return;
    var root = document.documentElement;
    root.style.setProperty("--advent-zoom-origin", origin);
    root.classList.add("advent-diving");
    e.viewTransition.finished.finally(function () {
      root.classList.remove("advent-diving");
      root.style.removeProperty("--advent-zoom-origin");
    });
  });
})();
