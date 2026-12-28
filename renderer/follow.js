// Watches the screen and reports where the game's map is, so the markers can sit on it.
/* global overlay */
(function () {
  const IDLE_MS = 1200; // between looks while the game's map isn't open
  const HURRY_MS = 250;
  const RETRY_MS = 1500; // how long to keep looking at every frame after losing the map, which is often still there
  let worker;
  let stream;
  let video;
  let timer;
  let run = 0; // changes on every start and stop, so late answers are ignored
  let onResult;
  let fresh = false;
  let asked = false; // the worker is busy with a frame
  let every = false; // look at every frame, not just now and then
  let hurry = 0; // until when to look more often, because the map may be opening
  let found = -Infinity; // when the map was last recognised
  let open = false; // the mod says the game shows the menu that the map is in
  let seen = 0; // when the newest frame arrived

  async function openScreen() {
    const { id, width, height } = await overlay.screenSource();
    // Small enough to be quick, large enough to keep the map's details on wide screens.
    const w = Math.round(Math.max(960, (540 * width) / height));
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxWidth: w, maxHeight: Math.round((w * height) / width), maxFrameRate: 60 } },
    });
  }

  async function look(mine) {
    if (mine !== run) return;
    // Nothing on screen changed, so the last answer still holds.
    if (!fresh || !video.videoWidth) { timer = setTimeout(look, 4, mine); return; }
    fresh = false;
    asked = true;
    const at = seen;
    let frame;
    try { frame = await createImageBitmap(video); } catch {
      // No picture this time. Without another try, the map would count as open or closed for good.
      if (mine === run) { asked = false; timer = setTimeout(look, IDLE_MS, mine); }
      return;
    }
    if (mine !== run) { frame.close(); return; }
    worker.postMessage({ frame, at, open }, [frame]);
  }

  async function start(callback) {
    stop();
    const mine = run;
    onResult = callback;
    if (!worker) {
      worker = new Worker('tracker.js');
      worker.postMessage({ index: await overlay.getMapIndex() });
    }
    const s = await openScreen();
    if (mine !== run) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s;
    // Windows can end it, for example when the screen's settings change.
    s.getVideoTracks()[0].onended = () => {
      if (mine === run) setTimeout(() => { if (mine === run) start(callback).catch((e) => callback({ error: e.message })); }, IDLE_MS);
    };
    video = Object.assign(document.createElement('video'), { srcObject: s, muted: true });
    const mark = () => { fresh = true; seen = performance.now(); if (mine === run) video.requestVideoFrameCallback(mark); };
    video.requestVideoFrameCallback(mark);
    worker.onerror = (e) => { if (mine === run) onResult({ error: e.message }); };
    worker.onmessage = ({ data }) => {
      if (mine !== run) return;
      asked = false;
      onResult(data);
      if (data.error) return;
      // While the game's map is closed, wait before the next look to leave the processor to the game.
      if (!data.view) fresh = true;
      clearTimeout(timer);
      if (data.view) found = performance.now();
      const close = every && performance.now() - found < RETRY_MS;
      timer = setTimeout(look, close ? 0 : performance.now() < hurry ? HURRY_MS : IDLE_MS, mine);
    };
    await video.play();
    look(mine);
  }

  // A screen of the game just opened. Don't wait out the pause if it's the map.
  function soon() {
    if (!stream) return;
    hurry = performance.now() + 3000;
    fresh = true;
    if (asked) return; // the answer sets off the next look
    clearTimeout(timer);
    look(run);
  }

  // Whether to look at every frame. Then even an unchanged screen needs a new answer first.
  function closely(value) {
    if (value === every) return;
    every = value;
    if (value) soon();
  }

  function likely(value) { open = value; }

  function stop() {
    run++;
    clearTimeout(timer);
    asked = false;
    fresh = false;
    found = -Infinity;
    worker?.postMessage({ forget: true });
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    if (video) video.srcObject = null;
  }

  window.Follow = { start, stop, soon, closely, likely };
})();
