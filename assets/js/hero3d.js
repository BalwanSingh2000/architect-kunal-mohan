/* Loader for the 3D hero. Waits until the page has fully loaded and the
   browser is idle, then fetches the 3D bundle — so it never slows the first view.
   The bundle is built from _src/hero3d.src.js (see README). */
(function () {
  var canvas = document.getElementById("hero3d");
  if (!canvas) return;
  var ok = false;
  try { var c = document.createElement("canvas"); ok = !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) {}
  var saveData = navigator.connection && navigator.connection.saveData;
  if (!ok || saveData) return;
  function start() {
    import("./hero3d.bundle.js").then(function (m) { m.default(canvas); })
      .catch(function (e) { console.warn("3D hero:", e); });
  }
  var idle = window.requestIdleCallback || function (cb) { setTimeout(cb, 150); };
  if (document.readyState === "complete") idle(start);
  else window.addEventListener("load", function () { idle(start); }, { once: true });
})();
