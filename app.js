/*
 * School Image Privacy Guard
 * 写真の顔を自動検出してぼかし、掲載用サイズに縮小する。
 * 画像・AIモデルともにすべてブラウザー内で処理し、外部へは一切送信しない。
 */
(() => {
  'use strict';

  const WORK_MAX = 2000;      // 検出・ぼかし処理に使う作業用画像の長辺（px）
  const MIN_SCORE = 0.15;     // 検出時に保持しておく最低スコア（表示はスライダーで絞り込む）
  const $ = (id) => document.getElementById(id);
  const { t } = window.SIPG_I18N; // 表示メッセージ（i18n.js）

  const ui = {
    status: $('model-status'), drop: $('dropzone'), input: $('file-input'), results: $('results'),
    zip: $('btn-zip'), files: $('btn-files'), clear: $('btn-clear'),
    size: $('opt-size'), method: $('opt-method'), strength: $('opt-strength'), shape: $('opt-shape'),
    expand: $('opt-expand'), threshold: $('opt-threshold'), thresholdOut: $('out-threshold'),
    tiles: $('opt-tiles'), quality: $('opt-quality'),
    editor: $('editor'), edCanvas: $('ed-canvas'), edClose: $('ed-close'), edPreview: $('ed-preview'),
    edUndo: $('ed-undo'), edAllOff: $('ed-all-off'), edRedetect: $('ed-redetect'),
    viewer: $('viewer'), vwStage: $('vw-stage'), vwTitle: $('vw-title'), vwInfo: $('vw-info'),
    vwClose: $('vw-close'), vwPrev: $('vw-prev'), vwNext: $('vw-next'), vwEdit: $('vw-edit'), vwActual: $('vw-actual'),
  };

  /** @type {Array<Item>} */
  const items = [];
  let nextId = 1;
  let modelReady = null; // Promise

  // ---------------------------------------------------------------- 設定
  function settings() {
    return {
      size: ui.size.value,
      method: ui.method.value,
      strength: Number(ui.strength.value),
      shape: ui.shape.value,
      expand: Number(ui.expand.value),
      threshold: Number(ui.threshold.value),
      tiles: ui.tiles.checked,
      quality: Number(ui.quality.value),
    };
  }

  // ---------------------------------------------------------------- AIモデル読み込み（ローカルのみ）
  async function loadModel() {
    const tf = faceapi.tf;
    try {
      await tf.setBackend('webgl');
    } catch (e) { /* 失敗時は下で CPU に切り替え */ }
    if (tf.getBackend() !== 'webgl') await tf.setBackend('cpu');
    await tf.ready();

    const m = window.SIPG_SSD_MODEL;
    if (!m) throw new Error(t('err.modelFile'));
    const bin = atob(m.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const weightMap = tf.io.decodeWeights(bytes.buffer, m.specs);
    faceapi.nets.ssdMobilenetv1.loadFromWeightMap(weightMap);
    delete window.SIPG_SSD_MODEL;

    // 初回推論のウォームアップ（シェーダーのコンパイル）
    const warm = document.createElement('canvas');
    warm.width = warm.height = 64;
    await faceapi.detectAllFaces(warm, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.9 }));
    return tf.getBackend();
  }

  function startModel() {
    modelReady = loadModel().then((backend) => {
      ui.status.className = 'status ready';
      ui.status.textContent = t(backend === 'webgl' ? 'status.ready' : 'status.readyCpu');
    }).catch((err) => {
      console.error(err);
      ui.status.className = 'status error';
      ui.status.textContent = t('status.error', { msg: err.message });
      throw err;
    });
  }

  // ---------------------------------------------------------------- 画像読み込み
  const HEIC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'];

  /** HEIC/HEIF ファイルかどうか（拡張子・MIME タイプ・ファイル先頭の識別子で判定） */
  async function isHeicFile(file) {
    if (/\.(heic|heif)$/i.test(file.name) || /^image\/hei[cf]/i.test(file.type)) return true;
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const box = String.fromCharCode(...head.slice(4, 8));
    const brand = String.fromCharCode(...head.slice(8, 12)).toLowerCase();
    return box === 'ftyp' && HEIC_BRANDS.includes(brand);
  }

  /** HEIC 変換ライブラリ（約3MB）は、HEIC ファイルが来たときに初めて読み込む */
  let heicLib = null;
  function loadHeicLib() {
    if (!heicLib) {
      heicLib = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'vendor/heic-to.js';
        // vendor/heic-to.js は window.HeicTo = { heicTo, isHeic } を定義する
        s.onload = () => (window.HeicTo?.heicTo ? resolve(window.HeicTo.heicTo) : reject(new Error('HeicTo not found')));
        s.onerror = () => reject(new Error('vendor/heic-to.js could not be loaded'));
        document.head.appendChild(s);
      });
      heicLib.catch(() => { heicLib = null; });
    }
    return heicLib;
  }

  /** HEIC を JPEG に変換する（変換はブラウザー内の WebAssembly で行い、外部には送信しない） */
  async function convertHeic(file) {
    const heicTo = await loadHeicLib();
    const jpeg = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.95 });
    const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([jpeg], name, { type: 'image/jpeg' });
  }

  async function decodeImage(file) {
    // スマートフォン写真の回転情報（Exif Orientation）を反映して読み込む
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* 下で再試行 */ }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function toWorkCanvas(src) {
    const sw = src.width, sh = src.height;
    const s = Math.min(1, WORK_MAX / Math.max(sw, sh));
    const out = makeCanvas(sw * s, sh * s);
    const g = out.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, out.width, out.height);
    return out;
  }

  // ---------------------------------------------------------------- 顔検出
  async function detectFaces(canvas, useTiles) {
    const W = canvas.width, H = canvas.height;
    const regions = [{ x: 0, y: 0, w: W, h: H }];
    if (useTiles) {
      for (const n of [2, 3]) {
        const tw = W / n * 1.3, th = H / n * 1.3; // 30% ほど重ねて境目の顔も拾う
        for (let iy = 0; iy < n; iy++) {
          for (let ix = 0; ix < n; ix++) {
            const x = Math.max(0, Math.min(W - tw, (W / n) * ix - (tw - W / n) / 2));
            const y = Math.max(0, Math.min(H - th, (H / n) * iy - (th - H / n) / 2));
            regions.push({ x, y, w: Math.min(tw, W), h: Math.min(th, H) });
          }
        }
      }
    }
    const opts = new faceapi.SsdMobilenetv1Options({ minConfidence: MIN_SCORE, maxResults: 300 });
    const found = [];
    for (const r of regions) {
      let input = canvas;
      if (r.w !== W || r.h !== H) {
        input = makeCanvas(r.w, r.h);
        input.getContext('2d').drawImage(canvas, r.x, r.y, r.w, r.h, 0, 0, input.width, input.height);
      }
      const dets = await faceapi.detectAllFaces(input, opts);
      for (const d of dets) {
        const b = d.box;
        // 画像全体に対して極端に大きい枠は誤検出とみなす
        if (b.width * b.height > W * H * 0.5) continue;
        found.push({ x: b.x + r.x, y: b.y + r.y, w: b.width, h: b.height, score: d.score });
      }
    }
    return found;
  }

  function overlap(a, b) {
    const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    const inter = ix * iy;
    if (!inter) return 0;
    const iou = inter / (a.w * a.h + b.w * b.h - inter);
    const contain = inter / Math.min(a.w * a.h, b.w * b.h);
    return Math.max(iou, contain >= 0.6 ? 1 : 0);
  }

  /** スコアで絞り込んだ検出結果を、重なったもの同士でまとめる（取りこぼし防止のため外接枠でまとめる） */
  function mergeBoxes(dets, threshold) {
    const list = dets.filter((d) => d.score >= threshold).sort((a, b) => b.score - a.score);
    const kept = [];
    for (const d of list) {
      const k = kept.find((k) => overlap(k, d) >= 0.3);
      if (k) {
        const x2 = Math.max(k.x + k.w, d.x + d.w), y2 = Math.max(k.y + k.h, d.y + d.h);
        // 部分的な検出で枠が大きく膨らみすぎないよう、まとめるのは同程度の大きさのものだけ
        if (d.w * d.h > k.w * k.h * 0.35) {
          k.x = Math.min(k.x, d.x); k.y = Math.min(k.y, d.y); k.w = x2 - k.x; k.h = y2 - k.y;
        }
      } else {
        kept.push({ x: d.x, y: d.y, w: d.w, h: d.h, score: d.score });
      }
    }
    return kept;
  }

  /** 実際にぼかす範囲（自動検出枠は髪・耳まで広げる。手動枠はそのまま） */
  function blurArea(b, expand, W, H) {
    let x, y, w, h;
    if (b.manual) { ({ x, y, w, h } = b); } else {
      w = b.w * (1 + expand); h = b.h * (1 + expand);
      x = b.x - (w - b.w) / 2;
      y = b.y - (h - b.h) * 0.7; // 上側（髪）を多めに
    }
    const x1 = Math.max(0, x), y1 = Math.max(0, y);
    const x2 = Math.min(W, x + w), y2 = Math.min(H, y + h);
    return { x: x1, y: y1, w: Math.max(0, x2 - x1), h: Math.max(0, y2 - y1), ex: x, ey: y, ew: w, eh: h };
  }

  function currentBoxes(item, st) {
    if (item.edited) return item.boxes;
    return mergeBoxes(item.dets, st.threshold).map((b) => ({ ...b, enabled: true, manual: false }));
  }

  // ---------------------------------------------------------------- ぼかし処理
  function applyBlur(ctx, a, st) {
    if (a.w < 2 || a.h < 2) return;
    const g = ctx;
    const size = Math.max(a.ew, a.eh);
    let small;
    if (st.method === 'fill') {
      small = makeCanvas(1, 1);
    } else if (st.method === 'mosaic') {
      const blocks = [0, 9, 7, 5][st.strength];  // 顔の幅あたりのモザイクの数
      const bs = Math.max(4, size / blocks);
      small = makeCanvas(Math.max(1, a.w / bs), Math.max(1, a.h / bs));
    } else {
      const div = [0, 12, 8, 5][st.strength]; // 顔の幅あたりの画素数（少ないほど強くぼける）
      const bs = Math.max(3, size / div);
      small = makeCanvas(Math.max(1, a.w / bs), Math.max(1, a.h / bs));
    }
    const sg = small.getContext('2d');
    sg.imageSmoothingEnabled = true;
    sg.imageSmoothingQuality = 'high';
    sg.drawImage(g.canvas, a.x, a.y, a.w, a.h, 0, 0, small.width, small.height);

    g.save();
    g.beginPath();
    if (st.shape === 'ellipse') {
      g.ellipse(a.ex + a.ew / 2, a.ey + a.eh / 2, a.ew / 2, a.eh / 2, 0, 0, Math.PI * 2);
    } else {
      g.rect(a.x, a.y, a.w, a.h);
    }
    g.clip();
    if (st.method === 'blur') {
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(small, a.x, a.y, a.w, a.h);
    } else {
      g.imageSmoothingEnabled = false;
      g.drawImage(small, a.x, a.y, a.w, a.h);
    }
    g.restore();
  }

  function renderBlurred(item, boxes, st) {
    const W = item.work.width, H = item.work.height;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    g.drawImage(item.work, 0, 0);
    for (const b of boxes) {
      if (!b.enabled) continue;
      applyBlur(g, blurArea(b, st.expand, W, H), st);
    }
    return c;
  }

  function targetSize(w, h, mode) {
    let s;
    if (mode === 'long400') s = 400 / Math.max(w, h);
    else {
      const [mw, mh] = mode.split('x').map(Number);
      s = Math.min(mw / w, mh / h);
    }
    s = Math.min(1, s); // 小さい写真は拡大しない
    return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
  }

  function downscale(src, tw, th) {
    let cur = src;
    while (cur.width / 2 >= tw && cur.height / 2 >= th) {
      const next = makeCanvas(cur.width / 2, cur.height / 2);
      const g = next.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(cur, 0, 0, next.width, next.height);
      cur = next;
    }
    const out = makeCanvas(tw, th);
    const g = out.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#fff'; // 透過PNGは白背景にする
    g.fillRect(0, 0, tw, th);
    g.drawImage(cur, 0, 0, tw, th);
    return out;
  }

  function canvasToBlob(c, q) {
    return new Promise((resolve, reject) => c.toBlob((b) => b ? resolve(b) : reject(new Error(t('err.export'))), 'image/jpeg', q));
  }

  async function renderOutput(item) {
    const st = settings();
    const boxes = currentBoxes(item, st);
    const blurred = renderBlurred(item, boxes, st);
    const t = targetSize(blurred.width, blurred.height, st.size);
    const out = downscale(blurred, t.w, t.h);
    const blob = await canvasToBlob(out, st.quality);
    if (item.url) URL.revokeObjectURL(item.url);
    item.blob = blob;
    item.url = URL.createObjectURL(blob);
    item.outW = t.w; item.outH = t.h;
    item.count = boxes.filter((b) => b.enabled).length;
    updateCard(item);
  }

  // ---------------------------------------------------------------- 一覧（カード）
  function outName(item) {
    const base = item.file.name.replace(/\.[^.]+$/, '');
    return base + '_blog.jpg';
  }

  function createCard(item) {
    const el = document.createElement('div');
    el.className = 'card';
    el.innerHTML = `
      <div class="thumb"><span class="wait" data-i18n="card.processing"></span></div>
      <div class="body">
        <div class="name"></div>
        <div class="info" data-i18n="card.detecting"></div>
        <div class="btns">
          <button data-act="edit" disabled data-i18n="card.edit"></button>
          <button data-act="save" class="primary" disabled data-i18n="card.save"></button>
          <button data-act="remove" data-i18n="card.remove" data-i18n-title="card.removeTitle"></button>
        </div>
      </div>`;
    window.SIPG_I18N.apply(el);
    el.querySelector('.name').textContent = item.file.name;
    el.addEventListener('click', (ev) => {
      if (ev.target.closest('.thumb img')) { openViewer(item); return; }
      const act = ev.target.closest('button')?.dataset.act;
      if (act === 'edit') openEditor(item);
      else if (act === 'save') downloadBlob(item.blob, outName(item));
      else if (act === 'remove') removeItem(item);
    });
    item.el = el;
    const empty = ui.results.querySelector('.empty');
    if (empty) empty.remove();
    ui.results.appendChild(el);
  }

  function updateCard(item) {
    const el = item.el;
    if (!el) return;
    const thumb = el.querySelector('.thumb');
    const info = el.querySelector('.info');
    if (item.error) {
      el.classList.add('error');
      thumb.innerHTML = '<span>×</span>';
      info.textContent = item.error;
      el.querySelector('[data-act=edit]').disabled = true;
      el.querySelector('[data-act=save]').disabled = true;
      refreshButtons();
      return;
    }
    let img = thumb.querySelector('img');
    if (!img) { thumb.innerHTML = ''; img = document.createElement('img'); img.alt = t('card.thumbAlt'); img.title = t('card.thumbTitle'); thumb.appendChild(img); }
    img.src = item.url;
    info.classList.toggle('zero', item.count === 0);
    info.textContent = item.count === 0
      ? t('card.zero', { w: item.outW, h: item.outH, heic: item.heic })
      : t('card.count', { n: item.count, edited: item.edited, w: item.outW, h: item.outH, heic: item.heic });
    el.querySelector('[data-act=edit]').disabled = false;
    el.querySelector('[data-act=save]').disabled = false;
    refreshButtons();
  }

  function refreshButtons() {
    ui.zip.disabled = ui.files.disabled = busy || !items.some((i) => i.blob);
    ui.clear.disabled = items.length === 0;
  }

  function removeItem(item) {
    const i = items.indexOf(item);
    if (i >= 0) items.splice(i, 1);
    if (item.url) URL.revokeObjectURL(item.url);
    item.el?.remove();
    item.work = null;
    if (!items.length) {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = t('empty');
      ui.results.replaceChildren(p);
    }
    refreshButtons();
  }

  function downloadBlob(blob, name) {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // ---------------------------------------------------------------- 処理キュー
  let queue = Promise.resolve();
  function enqueue(fn) { queue = queue.then(fn).catch((e) => console.error(e)); return queue; }

  function addFiles(files) {
    for (const file of files) {
      if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) continue;
      const item = { id: nextId++, file, dets: [], boxes: [], edited: false };
      items.push(item);
      createCard(item);
      enqueue(() => processItem(item));
    }
    refreshButtons();
  }

  async function processItem(item) {
    if (!items.includes(item)) return;
    try {
      await modelReady;
      let source = item.file;
      if (await isHeicFile(source)) {
        item.heic = true;
        // Safari のように HEIC をそのまま読めるブラウザーでは変換しない
        const native = await decodeImage(source).catch(() => null);
        if (native) native.close?.();
        else {
          item.el.querySelector('.info').textContent = t('card.converting');
          source = await convertHeic(source).catch((e) => { console.error(e); throw new Error(t('err.heic')); });
          item.el.querySelector('.info').textContent = t('card.detecting');
        }
      }
      const img = await decodeImage(source).catch(() => { throw new Error(t('err.decode')); });
      item.work = toWorkCanvas(img);
      if (img.close) img.close();
      item.dets = await detectFaces(item.work, ui.tiles.checked);
      await renderOutput(item);
    } catch (e) {
      console.error(e);
      item.error = e.message || t('err.failed');
      updateCard(item);
    }
  }

  function rerenderAll() {
    for (const item of items) {
      if (item.work) enqueue(() => items.includes(item) ? renderOutput(item) : null);
    }
  }

  function redetectAll() {
    for (const item of items) {
      if (!item.work) continue;
      enqueue(async () => {
        if (!items.includes(item)) return;
        item.el.querySelector('.info').textContent = t('card.detecting');
        item.dets = await detectFaces(item.work, ui.tiles.checked);
        await renderOutput(item);
      });
    }
  }

  // ---------------------------------------------------------------- まとめて保存（ZIP／個別ファイル）
  let busy = false; // まとめて保存している間は、ボタンを押せないようにする

  /** 処理が終わった写真と、重ならないように付けた保存用ファイル名の一覧 */
  async function readyFiles() {
    await queue; // 処理中の写真や設定変更の反映を待つ
    const used = new Set();
    return items.filter((i) => i.blob).map((item) => {
      let name = outName(item), n = 2;
      while (used.has(name)) name = outName(item).replace(/_blog\.jpg$/, `_blog(${n++}).jpg`);
      used.add(name);
      return { name, blob: item.blob };
    });
  }

  async function runBusy(button, fn) {
    const label = button.textContent;
    busy = true;
    refreshButtons();
    try {
      await fn((text) => { button.textContent = text; });
    } finally {
      busy = false;
      button.textContent = label;
      refreshButtons();
    }
  }

  function saveZip() {
    return runBusy(ui.zip, async (show) => {
      show(t('zip.making'));
      const files = await readyFiles();
      if (!files.length) return;
      const zip = new JSZip();
      for (const f of files) zip.file(f.name, f.blob);
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
      downloadBlob(blob, t('zip.name', { date: stamp }));
    });
  }

  function saveFiles() {
    return runBusy(ui.files, async (show) => {
      const files = await readyFiles();
      for (let i = 0; i < files.length; i++) {
        show(t('files.saving', { i: i + 1, n: files.length }));
        downloadBlob(files[i].blob, files[i].name);
        // 続けて一気にダウンロードすると、ブラウザーが一部を取りこぼすことがあるため間隔をあける
        await new Promise((r) => setTimeout(r, 400));
      }
    });
  }

  // ---------------------------------------------------------------- 拡大表示
  const vw = { item: null };

  function viewable() { return items.filter((i) => i.blob); }

  function openViewer(item) {
    if (!item?.work) return;
    vw.item = item;
    ui.viewer.hidden = false;
    drawViewer();
    ui.vwClose.focus();
  }

  function drawViewer() {
    const item = vw.item;
    if (!item) return;
    const st = settings();
    const stage = ui.vwStage;
    stage.innerHTML = '';
    if (ui.vwActual.checked) {
      // 実際に保存される画像（例：400×300）をそのままの大きさで表示
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = t('vw.actualAlt');
      img.className = 'actual';
      stage.appendChild(img);
    } else {
      // 確認しやすいよう、同じぼかしを高解像度の画像に適用して画面いっぱいに表示
      const c = renderBlurred(item, currentBoxes(item, st), st);
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', t('vw.zoomAlt'));
      stage.appendChild(c);
    }
    const list = viewable();
    const idx = list.indexOf(item);
    ui.vwTitle.textContent = t('vw.title', { name: item.file.name, i: idx + 1, n: list.length });
    ui.vwInfo.textContent = t('vw.info', { n: item.count, w: item.outW, h: item.outH });
    ui.vwPrev.disabled = idx <= 0;
    ui.vwNext.disabled = idx < 0 || idx >= list.length - 1;
  }

  function moveViewer(step) {
    const list = viewable();
    const next = list[list.indexOf(vw.item) + step];
    if (next) { vw.item = next; drawViewer(); }
  }

  function closeViewer() {
    ui.viewer.hidden = true;
    ui.vwStage.innerHTML = '';
    vw.item = null;
  }

  ui.vwClose.addEventListener('click', closeViewer);
  ui.vwPrev.addEventListener('click', () => moveViewer(-1));
  ui.vwNext.addEventListener('click', () => moveViewer(1));
  ui.vwActual.addEventListener('change', drawViewer);
  ui.vwEdit.addEventListener('click', () => { const item = vw.item; closeViewer(); openEditor(item); });
  ui.viewer.addEventListener('click', (ev) => { if (ev.target === ui.viewer || ev.target === ui.vwStage) closeViewer(); });
  document.addEventListener('keydown', (ev) => {
    if (!vw.item) return;
    if (ev.key === 'Escape') closeViewer();
    else if (ev.key === 'ArrowLeft') moveViewer(-1);
    else if (ev.key === 'ArrowRight') moveViewer(1);
  });

  // ---------------------------------------------------------------- 編集画面
  const ed = { item: null, undo: [], drag: null, scale: 1 };

  function openEditor(item) {
    if (!item.work) return;
    const st = settings();
    ed.item = item;
    ed.undo = [];
    ed.wasEdited = item.edited;
    if (!item.edited) {
      item.boxes = currentBoxes(item, st).map((b) => ({ ...b }));
    }
    item.edited = true;
    ui.edPreview.checked = false;
    ui.editor.hidden = false;
    fitEditorCanvas();
    drawEditor();
    ui.edClose.focus();
  }

  function fitEditorCanvas() {
    const w = ed.item.work;
    const c = ui.edCanvas;
    c.width = w.width; c.height = w.height;
    const maxW = Math.min(window.innerWidth - 60, 1160);
    const maxH = window.innerHeight - 230;
    const s = Math.min(1, maxW / w.width, Math.max(200, maxH) / w.height);
    c.style.width = Math.round(w.width * s) + 'px';
    c.style.height = Math.round(w.height * s) + 'px';
    ed.scale = w.width / (w.width * s);
  }

  function drawEditor() {
    const item = ed.item;
    if (!item) return;
    const st = settings();
    const c = ui.edCanvas, g = c.getContext('2d');
    const W = c.width, H = c.height;
    g.clearRect(0, 0, W, H);
    g.drawImage(ui.edPreview.checked ? renderBlurred(item, item.boxes, st) : item.work, 0, 0);
    const lw = Math.max(2, ed.scale * 2);
    for (const b of item.boxes) {
      const a = blurArea(b, st.expand, W, H);
      g.lineWidth = lw;
      if (b.enabled) {
        g.setLineDash([]);
        g.strokeStyle = '#ffd400';
        g.strokeRect(a.x, a.y, a.w, a.h);
        g.strokeStyle = 'rgba(0,0,0,.6)';
        g.lineWidth = lw / 2;
        g.strokeRect(a.x - lw, a.y - lw, a.w + lw * 2, a.h + lw * 2);
      } else {
        g.setLineDash([lw * 3, lw * 2]);
        g.strokeStyle = '#ff3030';
        g.strokeRect(a.x, a.y, a.w, a.h);
        g.beginPath();
        g.moveTo(a.x, a.y); g.lineTo(a.x + a.w, a.y + a.h);
        g.moveTo(a.x + a.w, a.y); g.lineTo(a.x, a.y + a.h);
        g.stroke();
      }
    }
    g.setLineDash([]);
    if (ed.drag && ed.drag.moved) {
      const r = dragRect();
      g.fillStyle = 'rgba(0,160,255,.25)';
      g.fillRect(r.x, r.y, r.w, r.h);
      g.strokeStyle = '#00a0ff';
      g.lineWidth = lw;
      g.strokeRect(r.x, r.y, r.w, r.h);
    }
  }

  function canvasPoint(ev) {
    const r = ui.edCanvas.getBoundingClientRect();
    return {
      x: (ev.clientX - r.left) * (ui.edCanvas.width / r.width),
      y: (ev.clientY - r.top) * (ui.edCanvas.height / r.height),
    };
  }

  function dragRect() {
    const d = ed.drag;
    return { x: Math.min(d.x0, d.x1), y: Math.min(d.y0, d.y1), w: Math.abs(d.x1 - d.x0), h: Math.abs(d.y1 - d.y0) };
  }

  function pushUndo() { ed.undo.push(ed.item.boxes.map((b) => ({ ...b }))); }

  function editorChanged() {
    drawEditor();
    renderOutput(ed.item);
  }

  ui.edCanvas.addEventListener('pointerdown', (ev) => {
    if (!ed.item) return;
    ui.edCanvas.setPointerCapture(ev.pointerId);
    const p = canvasPoint(ev);
    ed.drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, moved: false };
  });
  ui.edCanvas.addEventListener('pointermove', (ev) => {
    if (!ed.drag) return;
    const p = canvasPoint(ev);
    ed.drag.x1 = p.x; ed.drag.y1 = p.y;
    if (Math.hypot(p.x - ed.drag.x0, p.y - ed.drag.y0) > 6 * ed.scale) ed.drag.moved = true;
    if (ed.drag.moved) drawEditor();
  });
  ui.edCanvas.addEventListener('pointerup', (ev) => {
    if (!ed.drag) return;
    const d = ed.drag;
    const r = dragRect();
    ed.drag = null;
    const st = settings();
    const W = ui.edCanvas.width, H = ui.edCanvas.height;
    if (d.moved) {
      if (r.w > 4 && r.h > 4) {
        pushUndo();
        ed.item.boxes.push({ ...r, score: 1, enabled: true, manual: true });
        editorChanged();
      } else drawEditor();
      return;
    }
    // クリック：その位置の枠（小さい順）のぼかしを切り替える
    const hits = ed.item.boxes
      .map((b) => ({ b, a: blurArea(b, st.expand, W, H) }))
      .filter(({ a }) => d.x0 >= a.x && d.x0 <= a.x + a.w && d.y0 >= a.y && d.y0 <= a.y + a.h)
      .sort((p, q) => p.a.w * p.a.h - q.a.w * q.a.h);
    if (hits.length) {
      pushUndo();
      hits[0].b.enabled = !hits[0].b.enabled;
      editorChanged();
    }
  });
  ui.edCanvas.addEventListener('pointercancel', () => { ed.drag = null; drawEditor(); });

  ui.edPreview.addEventListener('change', drawEditor);
  ui.edUndo.addEventListener('click', () => {
    const prev = ed.undo.pop();
    if (prev) { ed.item.boxes = prev; editorChanged(); }
  });
  ui.edAllOff.addEventListener('click', () => {
    pushUndo();
    ed.item.boxes.forEach((b) => { b.enabled = false; });
    editorChanged();
  });
  ui.edRedetect.addEventListener('click', () => {
    pushUndo();
    ed.item.boxes = mergeBoxes(ed.item.dets, settings().threshold).map((b) => ({ ...b, enabled: true, manual: false }));
    editorChanged();
  });

  function closeEditor() {
    const item = ed.item;
    if (!item) return;
    // 何も変更しなかった場合は「編集済み」にしない（設定変更が引き続き反映される）
    if (!ed.wasEdited && ed.undo.length === 0) item.edited = false;
    ui.editor.hidden = true;
    ed.item = null;
    enqueue(() => renderOutput(item));
  }
  ui.edClose.addEventListener('click', closeEditor);
  ui.editor.addEventListener('click', (ev) => { if (ev.target === ui.editor) closeEditor(); });
  document.addEventListener('keydown', (ev) => {
    if (!ed.item) return;
    if (ev.key === 'Escape') closeEditor();
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ui.edUndo.click(); }
  });
  window.addEventListener('resize', () => { if (ed.item) { fitEditorCanvas(); drawEditor(); } });

  // ---------------------------------------------------------------- イベント
  ui.input.addEventListener('change', () => { addFiles(ui.input.files); ui.input.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => ui.drop.addEventListener(t, (ev) => { ev.preventDefault(); ui.drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => ui.drop.addEventListener(t, () => ui.drop.classList.remove('over')));
  // 枠へのドロップは下の window 側でまとめて受け取る（ここで追加すると二重に登録される）
  // 枠の外に落としてもブラウザーで画像が開かないようにする
  window.addEventListener('dragover', (ev) => ev.preventDefault());
  window.addEventListener('drop', (ev) => { ev.preventDefault(); if (ev.dataTransfer?.files?.length) addFiles(ev.dataTransfer.files); });

  let rerenderTimer = 0;
  function scheduleRerender() {
    clearTimeout(rerenderTimer);
    rerenderTimer = setTimeout(rerenderAll, 200);
  }
  [ui.size, ui.method, ui.strength, ui.shape, ui.expand, ui.quality].forEach((el) => el.addEventListener('change', scheduleRerender));
  ui.threshold.addEventListener('input', () => { ui.thresholdOut.textContent = Number(ui.threshold.value).toFixed(2); scheduleRerender(); });
  ui.tiles.addEventListener('change', redetectAll);
  ui.zip.addEventListener('click', saveZip);
  ui.files.addEventListener('click', saveFiles);
  ui.clear.addEventListener('click', () => { [...items].forEach(removeItem); });

  startModel();
})();
