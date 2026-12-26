/* Velora icons — custom inline SVG, 24px grid, 1.8 stroke, rounded caps. */
(function () {
  "use strict";
  var P = {
    wave: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    play: '<path d="M7 4.5v15l13-7.5z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M7 5v14M17 5v14" stroke-width="2.6"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
    book: '<path d="M5 4h13a1 1 0 0 1 1 1v15H6a1 1 0 0 1-1-1z"/><path d="M5 16a1 1 0 0 1 1-1h13"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
    check: '<path d="M4.5 12.5l5 5L19.5 7"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    sliders: '<path d="M5 7h9M18 7h1M5 12h3M12 12h7M5 17h11M20 17h-1"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="17" r="2"/>',
    bolt: '<path d="M13 2L4.5 13.5H11L9.5 22 19 10h-6.5z"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
    mega: '<path d="M4 10v4h3l9 5V5L7 10z"/><path d="M18.5 9a4.5 4.5 0 0 1 0 6M7 14v5a1.5 1.5 0 0 0 3 0v-4"/>',
    podcast: '<circle cx="12" cy="10" r="2.2"/><path d="M8.2 13.8a5.4 5.4 0 0 1 0-7.6M15.8 6.2a5.4 5.4 0 0 1 0 7.6M5.6 16.4a9 9 0 0 1 0-12.8M18.4 3.6a9 9 0 0 1 0 12.8M12 15v6"/>',
    feather: '<path d="M19 4c-6 0-12 5-13 13l-1 3 3-1C16 18 20 11 19 4z"/><path d="M6 18C9 13 13 9 17 6"/>',
    gauge: '<path d="M4 15a8 8 0 1 1 16 0"/><path d="M12 15l4.5-5.5"/><path d="M3 19h18"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="17.5" cy="5.5" r="2.5"/><circle cx="17.5" cy="18.5" r="2.5"/><path d="M8.2 10.8l7-4M8.2 13.2l7 4"/>',
    shield: '<path d="M12 3l7 2.5V11c0 5-3 8.5-7 10-4-1.5-7-5-7-10V5.5z"/><path d="M9 11.5l2.2 2.2L15.5 9.5"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5"/>',
    robot: '<rect x="5" y="8" width="14" height="10" rx="2.5"/><path d="M12 8V4M8.5 4h7"/><circle cx="9.5" cy="13" r="1" fill="currentColor"/><circle cx="14.5" cy="13" r="1" fill="currentColor"/><path d="M9.5 16.2h5"/>',
    history: '<path d="M4 12a8 8 0 1 1 2.3 5.6M4 21v-5h5"/><path d="M12 8v4.5l3 1.8"/>',
    file: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/>'
  };
  window.VeloraIcons = {
    icon: function (name, size) {
      var s = size || 20;
      return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[name] || P.wave) + "</svg>";
    },
    names: Object.keys(P)
  };
})();
