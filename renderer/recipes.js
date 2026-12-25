// The recipe window: search for something to make, see what it needs and what it is used for.
(function () {
  const CATEGORIES = ['Everything', 'Weapons and tools', 'Armour and jewellery', 'Food and potions', 'Materials', 'Buildings'];
  const PAGE = 90; // cards added at a time, because drawing them all at once is slow
  const $ = (id) => document.getElementById(id);

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  // host: { openWiki, findOnMap(name) -> function or null, close } from app.js.
  function create(data, host) {
    const box = $('recipes');
    let category = CATEGORIES[0];
    let results = [];
    let drawn = 0;
    const trail = []; // things looked at, so Back works

    // One card per thing, however many ways there are to make it.
    const things = new Map();
    for (const r of data.recipes) {
      const id = `${r.out}|${r.picture}`;
      const variant = r.picture !== r.out && r.picture.startsWith(r.out) ? r.picture.slice(r.out.length).replace(/^[\s(]+|\)$/g, '') : '';
      if (!things.has(id)) things.set(id, { id, name: r.out, variant, picture: r.picture, category: r.category, kind: r.kind, about: r.about, page: r.page, ways: [] });
      things.get(id).ways.push(r);
    }
    const byName = new Map();
    const usedIn = new Map(); // ingredient -> things
    for (const t of things.values()) {
      if (!byName.has(t.name)) byName.set(t.name, t);
      if (!byName.has(t.picture)) byName.set(t.picture, t);
      for (const name of new Set(t.ways.flatMap((w) => w.mats.map((m) => m[0])))) {
        if (!usedIn.has(name)) usedIn.set(name, []);
        usedIn.get(name).push(t);
      }
      t.text = [t.name, t.variant, t.kind].join(' ').toLowerCase();
      t.mats = [...new Set(t.ways.flatMap((w) => w.mats.map((m) => m[0])))].join(' ').toLowerCase();
    }

    function picture(name, size) {
      const cell = data.pictures[name];
      const pic = el('span', { className: 'item' });
      pic.style.cssText = `width:${size}px;height:${size}px`;
      if (cell != null) {
        pic.style.backgroundImage = 'url(../data/items.png)';
        pic.style.backgroundSize = `${data.columns * size}px auto`;
        pic.style.backgroundPosition = `${-(cell % data.columns) * size}px ${-Math.floor(cell / data.columns) * size}px`;
      }
      return pic;
    }

    function card(t) {
      const b = el('button', { className: 'card' }, picture(t.picture, 44),
        el('span', {}, el('b', { textContent: t.name }), el('small', { textContent: t.variant || t.kind || t.ways[0].at })));
      b.addEventListener('click', () => open(t.name, t));
      return b;
    }

    // Names first, then things made with what was typed.
    function search() {
      const words = $('recipe-search').value.toLowerCase().split(/\s+/).filter(Boolean);
      const has = (text) => words.every((w) => text.includes(w));
      const pool = [...things.values()].filter((t) => category === CATEGORIES[0] || t.category === category);
      const start = words.join(' ');
      const rank = (t) => (t.name.toLowerCase().startsWith(start) ? 0 : 1);
      results = pool.filter((t) => has(t.text)).sort((a, b) => rank(a) - rank(b));
      if (words.length) results.push(...pool.filter((t) => !has(t.text) && has(t.mats)));
      drawn = 0;
      $('recipe-grid').replaceChildren();
      $('recipe-count').textContent = results.length ? `${results.length} found` : 'Nothing found. Try fewer words or another category.';
      more();
      $('recipe-body').scrollTop = 0;
      trail.length = 0;
      showDetail(false);
    }

    function more() {
      $('recipe-grid').append(...results.slice(drawn, drawn + PAGE).map(card));
      drawn += PAGE;
    }
    $('recipe-body').addEventListener('scroll', (e) => {
      const at = e.currentTarget;
      if (!$('recipe-grid').hidden && drawn < results.length && at.scrollTop + at.clientHeight > at.scrollHeight - 300) more();
    });

    function showDetail(value) {
      $('recipe-detail').hidden = !value;
      $('recipe-grid').hidden = value;
      $('recipe-count').hidden = value;
      $('recipe-back').hidden = !value;
    }

    function way(w) {
      const facts = [w.at === 'Build Menu' ? 'Build menu' : w.at, w.skill && w.xp != null ? `${w.xp} ${w.skill} XP` : w.skill, w.qty > 1 ? `Makes ${w.qty}` : ''];
      const list = el('div', { className: 'mats' }, ...w.mats.map(([name, qty]) => {
        const b = el('button', { className: 'mat' }, picture(name, 32), el('b', { textContent: qty }), el('span', { textContent: name }));
        b.addEventListener('click', () => open(name));
        return b;
      }));
      const out = el('div', { className: 'way' }, el('p', { textContent: facts.filter(Boolean).join(' · ') }), list);
      if (w.learn) out.append(el('p', { textContent: `Learn it from: ${w.learn}` }));
      return out;
    }

    function open(name, thing = byName.get(name)) {
      if (trail.at(-1)?.name !== name || trail.at(-1)?.thing !== thing) trail.push({ name, thing, scroll: 0 });
      const links = el('div', { className: 'links' });
      const onMap = host.findOnMap(name);
      if (onMap) {
        const b = el('button', { className: 'link', textContent: 'Show on map' });
        b.addEventListener('click', onMap);
        links.append(b);
      }
      const wiki = el('button', { className: 'link', textContent: 'Wiki page' });
      wiki.addEventListener('click', () => host.openWiki(thing?.page ?? name));
      links.append(wiki);
      const parts = [
        el('div', { className: 'title' }, picture(thing?.picture ?? name, 64), el('div', {},
          el('h3', { textContent: thing?.variant ? `${name} (${thing.variant})` : name }), el('p', { textContent: thing?.about ?? '' }), links)),
        ...(thing ? thing.ways.map(way) : [el('p', { textContent: 'No recipe on the wiki. This is found, gathered or bought.' })]),
      ];
      const uses = usedIn.get(name) ?? [];
      if (uses.length) parts.push(el('h4', { textContent: `Used to make ${uses.length}` }), el('div', { className: 'grid' }, ...uses.slice(0, 120).map(card)));
      if (uses.length > 120) parts.push(el('p', { textContent: `Search for “${name}” to see all of them.` }));
      $('recipe-detail').replaceChildren(...parts);
      showDetail(true);
      $('recipe-body').scrollTop = 0;
    }

    $('recipe-back').addEventListener('click', () => {
      trail.pop();
      const last = trail.pop();
      if (last) open(last.name, last.thing);
      else showDetail(false);
    });

    for (const name of CATEGORIES) {
      const b = el('button', { textContent: name });
      b.setAttribute('aria-pressed', name === category);
      b.addEventListener('click', () => {
        category = name;
        for (const other of $('recipe-categories').children) other.setAttribute('aria-pressed', other === b);
        search();
      });
      $('recipe-categories').append(b);
    }
    $('recipe-search').addEventListener('input', search);
    $('recipe-close').addEventListener('click', host.close);

    // Drag the title to move the window.
    $('recipe-bar').addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      const at = box.getBoundingClientRect();
      const move = (ev) => {
        const x = Math.min(Math.max(at.x + ev.clientX - e.clientX, 0), innerWidth - at.width);
        const y = Math.min(Math.max(at.y + ev.clientY - e.clientY, 0), innerHeight - at.height);
        Object.assign(box.style, { left: `${x}px`, top: `${y}px`, transform: 'none' });
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.addEventListener('pointermove', move);
      e.currentTarget.addEventListener('lostpointercapture', () => $('recipe-bar').removeEventListener('pointermove', move), { once: true });
    });

    search();
    return {
      get shown() { return !box.hidden; },
      show(value) {
        box.hidden = !value;
        if (value) { $('recipe-search').focus(); $('recipe-search').select(); }
      },
    };
  }

  window.Recipes = { create };
})();
