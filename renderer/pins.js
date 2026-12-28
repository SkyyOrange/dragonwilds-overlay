// Recipes pinned to the screen, to glance at while playing.
(function () {
  const $ = (id) => document.getElementById(id);

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  // place: { on, x, y, hideInMenus, items } from the settings, where items are ids of ways to make something.
  // host: { picture(name, size), open(way), openItem(name), mini(), save() }.
  function create(ways, place, host) {
    const box = $('pins');
    const listeners = [];

    // Always fully on screen, whatever the screen's size is today.
    function layout() {
      place.x = Math.min(Math.max(place.x, 0), Math.max(0, innerWidth - box.offsetWidth));
      place.y = Math.min(Math.max(place.y, 0), Math.max(0, innerHeight - box.offsetHeight));
      Object.assign(box.style, { left: `${place.x}px`, top: `${place.y}px` });
    }

    // Below the minimap if there's room, or else beside it.
    function firstPlace() {
      const { on, x, y, w, h } = host.mini();
      const right = innerWidth - box.offsetWidth - 16;
      if (!on) return { x: right, y: 80 };
      if (y + h + 8 + box.offsetHeight < innerHeight) return { x: Math.min(x, right), y: y + h + 8 };
      const left = x - box.offsetWidth - 8;
      return { x: left > 0 ? left : x + w + 8, y };
    }

    function card(id) {
      const w = ways.get(id);
      const name = el('button', { className: 'pin-name' }, host.picture(w.picture, 28), el('b', { textContent: w.picture }));
      name.addEventListener('click', () => host.open(w));
      const off = el('button', { className: 'quiet unpin', textContent: '×', title: 'Unpin' });
      off.setAttribute('aria-label', `Unpin ${w.picture}`);
      off.addEventListener('click', () => toggle(id));
      const facts = [w.at === 'Build Menu' ? 'Build menu' : w.at, w.qty > 1 && `makes ${w.qty}`].filter(Boolean).join(', ');
      return el('article', { className: 'pin' }, el('header', {}, name, off), el('small', { textContent: facts }),
        ...w.mats.map(([mat, qty]) => {
          const b = el('button', { className: 'pin-mat' }, host.picture(mat, 24), el('b', { textContent: qty }), el('span', { textContent: mat }));
          b.addEventListener('click', () => host.openItem(mat));
          return b;
        }));
    }

    function draw() {
      const shown = place.items.filter((id) => ways.has(id)); // a data update can take a recipe away
      $('pin-list').replaceChildren(...shown.map(card));
      box.hidden = !place.on || !shown.length;
      if (box.hidden) return;
      if (place.x == null || place.y == null) Object.assign(place, firstPlace());
      layout();
    }

    function toggle(id) {
      if (place.items.includes(id)) place.items = place.items.filter((i) => i !== id);
      else { place.items = [...place.items, id]; place.on = true; }
      changed();
    }

    function setOn(value) { place.on = value; changed(); }

    function changed() {
      draw();
      host.save();
      for (const fn of listeners) fn();
    }

    const bar = $('pins-bar');
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const from = { x: place.x - e.clientX, y: place.y - e.clientY };
      const move = (ev) => { place.x = from.x + ev.clientX; place.y = from.y + ev.clientY; layout(); };
      bar.setPointerCapture(e.pointerId);
      bar.addEventListener('pointermove', move);
      bar.addEventListener('lostpointercapture', () => { bar.removeEventListener('pointermove', move); host.save(); }, { once: true });
    });
    $('pins-close').addEventListener('click', () => setOn(false));
    addEventListener('resize', () => { if (!box.hidden) layout(); });

    draw();
    return { has: (id) => place.items.includes(id), toggle, setOn, place, onChange: (fn) => listeners.push(fn) };
  }

  window.Pins = { create };
})();
