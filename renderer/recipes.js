// The recipe window: search for something, see how to make it or where to get it, and what it is used for.
(function () {
  const CATEGORIES = ['Everything', 'Weapons and tools', 'Armour and jewellery', 'Food and potions', 'Materials', 'Buildings', 'Found or bought'];
  const KINDS = [['gather', 'Gather it from'], ['farm', 'Grow it'], ['mob', 'Dropped by'], ['sold', 'Sold by'], ['loot', 'In chests and rewards']];
  const FEW = 6; // sources shown before asking for the rest
  const PAGE = 90; // cards added at a time, because drawing them all at once is slow
  const $ = (id) => document.getElementById(id);

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  // host: { openWiki, findOnMap(name) -> function or null, close } from app.js.
  function create(data, sources, bonuses, host) {
    const box = $('recipes');
    let category = CATEGORIES[0];
    let results = [];
    let drawn = 0;
    const trail = []; // things looked at, so Back works
    let pins = null;
    let labels = []; // redraw the Pin buttons on show
    const ways = new Map(); // id -> recipe, for pinning

    // One card per thing, however many ways there are to make it.
    const things = new Map();
    for (const r of data.recipes) {
      const id = `${r.out}|${r.picture}`;
      const variant = r.picture !== r.out && r.picture.startsWith(r.out) ? r.picture.slice(r.out.length).replace(/^[\s(]+|\)$/g, '') : '';
      if (!things.has(id)) things.set(id, { id, name: r.out, variant, picture: r.picture, category: r.category, kind: r.kind, about: r.about, page: r.page, ways: [] });
      r.id = `${id}|${things.get(id).ways.length}`;
      ways.set(r.id, r);
      things.get(id).ways.push(r);
    }
    // Ingredients that nobody makes can be looked up too.
    for (const [name, s] of Object.entries(sources.items)) {
      if (!s.type || data.recipes.some((r) => r.out === name)) continue;
      things.set(name, { id: name, name, variant: '', picture: name, category: 'Found or bought', kind: s.type, about: s.about, page: s.page ?? name, ways: [] });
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
        el('span', {}, el('b', { textContent: t.name }), el('small', { textContent: t.variant || t.kind || t.ways[0]?.at || '' })));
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
      const pin = el('button', { className: 'link' });
      const label = () => { pin.textContent = pins?.has(w.id) ? 'Unpin from screen' : 'Pin to screen'; };
      pin.addEventListener('click', () => { pins.toggle(w.id); });
      label();
      labels.push(label);
      const out = el('div', { className: 'way' }, el('div', { className: 'way-top' }, el('p', { textContent: facts.filter(Boolean).join(' · ') }), pin), list);
      if (w.learn) out.append(el('p', { textContent: `Learn it from: ${w.learn}` }));
      return out;
    }

    // What having, wearing, eating or drinking it does, when the wiki says so.
    function whatItDoes(page) {
      const b = bonuses.items[page];
      if (!b) return [];
      const time = (s) => (s % 60 ? `${s} seconds` : `${s / 60} minute${s === 60 ? '' : 's'}`);
      const out = el('div', { className: 'bonuses' });
      if (b.stats) out.append(el('dl', {}, ...b.stats.map(([label, value]) => el('div', {}, el('dt', { textContent: label }), el('dd', { textContent: value })))));
      const list = (rows) => el('ul', {}, ...rows.map(([name, text, lasts]) => el('li', {},
        ...(name ? [el('b', { textContent: name }), text ? `: ${text}` : ''] : [text]), ...(lasts ? [el('small', { textContent: ` for ${time(lasts)}` })] : []))));
      if (b.effects) out.append(list(b.effects));
      if (b.set) out.append(el('p', { textContent: 'Wearing pieces of the same armour set:' }), list(b.set.map((text, i) => [`${i + 1} piece${i ? 's' : ''}`, text])));
      return [el('h4', { textContent: 'Bonuses' }), out];
    }

    // 0.0571 -> "5.7%"
    function percent(share) {
      if (share == null) return '';
      if (share === 1) return 'Always';
      const p = share * 100;
      return `${p >= 10 ? Math.round(p) : Number(p.toFixed(p >= 0.1 ? 1 : 2))}%`;
    }

    // One line for a mob, node, chest or merchant: what it is, where it is, and how much it gives.
    function source(name, amount, share) {
      const link = el('button', { className: 'link', textContent: name });
      const known = byName.get(name);
      link.addEventListener('click', () => (known ? open(name) : host.openWiki(name)));
      link.title = known ? 'See what it is' : 'Open its wiki page';
      const row = el('div', { className: 'source' },
        el('span', {}, link, el('small', { textContent: (sources.places[name] ?? []).join(', ') })),
        el('span', { textContent: amount }), el('span', { textContent: share }));
      const onMap = host.findOnMap(name);
      if (onMap) {
        const b = el('button', { textContent: 'Map' });
        b.setAttribute('aria-label', `Show ${name} on map`);
        b.addEventListener('click', onMap);
        row.append(b);
      }
      return row;
    }

    function whereFrom(name) {
      const s = sources.items[name];
      if (!s) return [];
      const rows = { sold: (s.sold ?? []).map(([who, cost, coin]) => source(who, `${cost.toLocaleString('en')} ${coin}`, '')) };
      for (const [kind, from, qty, share, upTo] of s.from ?? []) {
        (rows[kind] ??= []).push(source(from, qty ? `Gives ${qty}` : '', `${upTo && share < 1 ? 'Up to ' : ''}${percent(share)}`));
      }
      return KINDS.filter(([kind]) => rows[kind]?.length).flatMap(([kind, title]) => {
        const all = rows[kind];
        const list = el('div', { className: 'sources' }, ...all.slice(0, FEW));
        if (all.length > FEW) {
          const b = el('button', { className: 'link', textContent: `Show all ${all.length}` });
          b.addEventListener('click', () => b.replaceWith(...all.slice(FEW)));
          list.append(b);
        }
        return [el('h4', { textContent: title }), list];
      });
    }

    function open(name, thing = byName.get(name)) {
      if (trail.at(-1)?.name !== name || trail.at(-1)?.thing !== thing) trail.push({ name, thing, scroll: 0 });
      labels = [];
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
        ...whatItDoes(thing?.page ?? name),
        ...(thing?.ways ?? []).map(way),
      ];
      const { hint } = sources.items[name] ?? {};
      if (hint) parts.push(el('p', { className: 'where', textContent: hint }));
      const from = whereFrom(name);
      parts.push(...from);
      if (!thing?.ways.length && !hint && !from.length) parts.push(el('p', { textContent: 'The wiki has no recipe for this and doesn\'t say where to get it.' }));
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
      ways,
      picture,
      open(w) { open(w.out, things.get(`${w.out}|${w.picture}`)); },
      openItem: (name) => open(name),
      usePins(value) { pins = value; pins.onChange(() => { for (const fn of labels) fn(); }); },
      get shown() { return !box.hidden; },
      show(value) {
        box.hidden = !value;
        if (value) { $('recipe-search').focus(); $('recipe-search').select(); }
      },
    };
  }

  window.Recipes = { create };
})();
