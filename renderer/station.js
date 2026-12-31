// Beside an open crafting station: pick something you have to see what it makes there, or something to make to see what it needs.
(function () {
  const $ = (id) => document.getElementById(id);

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  // place: the station settings. host: { picture(name, size), pins, keyboard(wanted), openItem(name), save() }.
  function create(recipes, place, host) {
    const box = $('station');
    const known = [...new Set(recipes.map((r) => r.at))].filter((n) => n && n !== 'Build Menu' && n !== 'Edna').sort();
    let seen = null; // { name } from the mod while a station is open
    let inMenu = false;
    let name = null; // the station shown, which the player can change
    let listing = null; // the list that is open: 'stations', 'things' or null
    const search = $('station-search');
    const picks = {}; // station and mode -> what was picked, until the overlay closes

    const key = () => `${name}|${place.mode}`;
    const here = () => recipes.filter((r) => r.at === name);
    const things = () => [...new Set(here().flatMap((r) => (place.mode === 'input' ? r.mats.map((m) => m[0]) : [r.picture])))].sort((a, b) => a.localeCompare(b));

    function layout() {
      if (box.hidden) return;
      const x = place.x ?? 16;
      const y = place.y ?? 80; // under the minimized panel
      const top = Math.min(Math.max(y, 0), Math.max(0, innerHeight - 120));
      Object.assign(box.style, { left: `${Math.min(Math.max(x, 0), Math.max(0, innerWidth - box.offsetWidth))}px`, top: `${top}px`, maxHeight: `${innerHeight - top - 8}px` });
    }

    function choice(text, picture, chosen, pick) {
      const b = el('button', { className: 'choice' }, ...(picture ? [host.picture(picture, 28)] : []), el('span', { textContent: text }));
      b.setAttribute('aria-pressed', chosen);
      b.addEventListener('click', pick);
      return b;
    }

    // Everything in it can be looked up in the recipe window.
    function thing(item, qty) {
      const b = el('button', { className: 'ingredient', title: 'See where it comes from' }, host.picture(item, 30), el('b', { textContent: qty }), el('span', { textContent: item }));
      b.addEventListener('click', () => host.openItem(item));
      return b;
    }

    function way(r) {
      // Such as what an incense burner takes, which makes nothing but helps with something else.
      if (r.gives) return el('article', {}, el('div', { className: 'made' }, thing(r.mats[0][0], ''), el('small', { textContent: r.gives })));
      const made = el('div', { className: 'made' }, el('i', { textContent: '→' }), thing(r.picture, r.qty), el('small', { textContent: r.xp == null ? '' : `${r.xp} XP` }));
      const out = el('article', {}, el('div', {}, ...r.mats.map(([item, qty]) => thing(item, qty))), made);
      if (!r.id) return out; // not in the recipe window, so it can't be pinned
      const pin = el('button', { className: 'link', textContent: host.pins.has(r.id) ? 'Unpin' : 'Pin' });
      pin.setAttribute('aria-label', `${pin.textContent} ${r.picture}`);
      pin.addEventListener('click', () => host.pins.toggle(r.id));
      made.append(pin);
      return out;
    }

    const matching = (list) => {
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      return list.filter((n) => words.every((w) => n.toLowerCase().includes(w)));
    };
    const stopTyping = () => { search.blur(); host.keyboard(false); };
    // Something was picked, so the search has done its work.
    function chosen() { listing = null; search.value = ''; if (document.activeElement === search) stopTyping(); draw(); }

    function draw() {
      box.hidden = !(place.on && seen && inMenu);
      if (box.hidden) { if (document.activeElement === search) stopTyping(); return; }
      const input = place.mode === 'input';
      const picked = picks[key()];
      $('station-name').textContent = `${name ?? 'Which station is this?'} ▾`;
      $('station-name').setAttribute('aria-expanded', listing === 'stations');
      $('station-fold').textContent = place.open ? 'Minimize' : 'Expand';
      $('station-body').hidden = !place.open;
      $('station-input').setAttribute('aria-checked', input);
      $('station-creation').setAttribute('aria-checked', !input);
      const choosing = listing === 'stations' || !name;
      const helps = !choosing && here().some((r) => r.gives);
      for (const part of box.querySelectorAll('.switch, #station-pick')) part.hidden = choosing || helps;
      search.hidden = helps;
      $('station-pick').replaceChildren(...(picked ? [host.picture(picked, 28)] : []),
        el('span', { textContent: picked ?? (input ? 'What do you have?' : 'What do you want to make?') }), el('i', { textContent: '▾' }));
      $('station-pick').classList.toggle('empty', !picked);
      const open = choosing ? 'stations' : helps ? null : search.value.trim() || listing === 'things' || !picked ? 'things' : null;
      $('station-pick').setAttribute('aria-expanded', open === 'things');
      $('station-list').hidden = !open;
      $('station-list').replaceChildren(...(open === 'stations'
        ? matching(known).map((n) => choice(n, null, n === name, () => { name = n; chosen(); }))
        : open ? matching(things()).map((n) => choice(n, n, n === picked, () => { picks[key()] = n; chosen(); })) : []));
      if (open && !$('station-list').childElementCount) $('station-list').append(el('p', { textContent: 'Nothing here matches.' }));
      const ways = open ? [] : here().filter((r) => helps || (input ? r.mats.some((m) => m[0] === picked) : r.picture === picked));
      const count = new Set(ways.map((r) => r.picture)).size;
      $('station-ways').hidden = !!open;
      $('station-ways').replaceChildren(el('p', { textContent: helps ? 'Works here:' : input ? `Makes ${count} thing${count === 1 ? '' : 's'} here` : `${ways.length} way${ways.length === 1 ? '' : 's'} to make it` }), ...ways.map(way));
      layout();
    }

    function setMode(mode) { place.mode = mode; listing = null; search.value = ''; draw(); host.save(); }
    $('station-input').addEventListener('click', () => setMode('input'));
    $('station-creation').addEventListener('click', () => setMode('creation'));
    $('station-pick').addEventListener('click', () => { listing = listing === 'things' ? null : 'things'; draw(); });
    $('station-name').addEventListener('click', () => {
      listing = listing === 'stations' && place.open ? null : 'stations';
      if (!place.open) { place.open = true; host.save(); }
      draw();
    });
    // While playing the game has the keyboard, so it's only taken when the search is clicked.
    search.addEventListener('click', () => { search.focus(); host.keyboard(true); });
    search.addEventListener('input', draw);
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('station-list').querySelector('.choice')?.click();
      else if (e.key === 'Escape') { search.value = ''; stopTyping(); draw(); } else return;
      e.stopPropagation();
    });
    $('station-fold').addEventListener('click', () => { place.open = !place.open; listing = null; draw(); host.save(); });

    // Without the keyboard the window doesn't keep setPointerCapture, so listen on all of it, like the panel does.
    $('station-bar').addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      const at = box.getBoundingClientRect();
      const move = (ev) => {
        if (!ev.buttons) { stop(); return; }
        place.x = Math.min(Math.max(at.x + ev.clientX - e.clientX, 0), innerWidth - at.width);
        place.y = Math.min(Math.max(at.y + ev.clientY - e.clientY, 0), innerHeight - 120);
        layout();
      };
      const stop = () => {
        removeEventListener('pointermove', move);
        for (const type of ['pointerup', 'pointercancel']) removeEventListener(type, stop);
        host.save();
      };
      addEventListener('pointermove', move);
      for (const type of ['pointerup', 'pointercancel']) addEventListener(type, stop);
    });
    addEventListener('resize', layout);
    host.pins.onChange(draw);

    return {
      set(value) {
        // The name can come a moment after the screen. What the player chose themselves stays until then.
        if (!value) { name = null; listing = null; search.value = ''; } else if (value.name) name = value.name;
        seen = value;
        draw();
      },
      setInMenu(value) { if (value !== inMenu) { inMenu = value; draw(); } },
      setOn(value) { place.on = value; draw(); host.save(); },
    };
  }

  window.Station = { create };
})();
