// Works out how to place our map over the game's own map from two matching spots.
// Works in both Node (tests) and the browser window.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Align = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MIN_SPREAD = 40; // pixels; closer picks make the scale too inaccurate

  // Each pair is { map: {x, y}, screen: {x, y} }. map is in Leaflet zoom-0 pixels, screen in window pixels.
  // Both maps have north up, so only size and position differ.
  function solve(first, second) {
    const mdx = second.map.x - first.map.x;
    const mdy = second.map.y - first.map.y;
    const sdx = second.screen.x - first.screen.x;
    const sdy = second.screen.y - first.screen.y;
    const screenDist = Math.hypot(sdx, sdy);
    const mapDist = Math.hypot(mdx, mdy);
    if (screenDist < MIN_SPREAD || mapDist === 0) return { error: 'close' };
    const cos = (mdx * sdx + mdy * sdy) / (mapDist * screenDist);
    // More than about 15 degrees apart means the two picks were not the same places.
    if (cos < 0.966) return { error: 'mismatch' };
    const scale = screenDist / mapDist;
    const mid = (a, b) => (a + b) / 2;
    return {
      scale,
      zoom: Math.log2(scale),
      offset: {
        x: mid(first.screen.x, second.screen.x) - mid(first.map.x, second.map.x) * scale,
        y: mid(first.screen.y, second.screen.y) - mid(first.map.y, second.map.y) * scale,
      },
    };
  }

  // The zoom-0 map point that sits in the middle of a window of this size.
  function centre(solution, size) {
    return {
      x: (size.x / 2 - solution.offset.x) / solution.scale,
      y: (size.y / 2 - solution.offset.y) / solution.scale,
    };
  }

  return { solve, centre };
});
