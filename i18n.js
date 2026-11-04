/*
 * 表示メッセージの国際化
 * ブラウザーの言語が日本語なら日本語、それ以外は英語で表示する。
 * HTML 側は data-i18n（文字）/ data-i18n-html（タグを含む文字）/ data-i18n-title / data-i18n-alt 属性でキーを指定する。
 */
(() => {
  'use strict';

  const MESSAGES = {
    ja: {
      'lead': '学校ブログ等に掲載する写真の顔を自動でぼかし、掲載用サイズ（約400×300ピクセル）に縮小します。',
      'safe': '🔒 写真はインターネットに送信されません。顔認識を含むすべての処理は、このパソコンのブラウザー内だけで行われます。位置情報などの撮影情報（Exif）も出力画像から取り除かれます。',
      'status.loading': 'AIモデルを準備しています…',
      'status.ready': '✔ AIモデルの準備ができました（ブラウザー内で処理）',
      'status.readyCpu': '✔ AIモデルの準備ができました（GPUが使えないため処理に時間がかかる場合があります）',
      'status.error': 'AIモデルを読み込めませんでした：{msg}',
      'err.modelFile': 'モデルファイル（vendor/ssd-mobilenetv1-model.js）が読み込めません',

      'step1': '1. 写真を選ぶ',
      'dz.main': 'ここに写真をドラッグ＆ドロップ',
      'dz.sub': 'またはクリックしてファイルを選択（複数可・JPEG / PNG / WebP / HEIC）',

      'step2': '2. 設定',
      'opt.size': '出力サイズ',
      'size.400x300': '400×300に収める（縦長写真は225×300）',
      'size.long400': '長辺400px（縦長写真は300×400）',
      'size.640x480': '640×480に収める',
      'size.800x600': '800×600に収める',
      'opt.method': 'ぼかし方',
      'method.blur': 'ぼかし',
      'method.mosaic': 'モザイク',
      'method.fill': '塗りつぶし',
      'opt.strength': '強さ',
      'strength.1': '弱',
      'strength.2': '中',
      'strength.3': '強',
      'opt.shape': '形',
      'shape.ellipse': 'だ円',
      'shape.rect': '四角',
      'opt.expand': 'ぼかす範囲の広さ',
      'expand.face': '顔のみ',
      'expand.hair': '髪・耳まで',
      'expand.wide': '広め',
      'opt.threshold': '検出の感度',
      'threshold.help': '左ほど小さな顔・横顔も拾います（誤検出は編集で外せます）',
      'opt.tiles': '集合写真モード（小さな顔を細かく探す・少し時間がかかります）',
      'opt.quality': 'JPEG画質',
      'quality.std': '標準（軽い）',
      'quality.high': '高画質',
      'quality.max': '最高画質',

      'step3': '3. 確認して保存',
      'btn.zip': 'すべてZIPで保存',
      'btn.files': 'すべて個別のファイルで保存',
      'btn.filesTitle': '1枚ずつ別々のJPEGファイルとして保存します（初回はブラウザーが複数ファイルのダウンロードを許可するか確認することがあります）',
      'files.saving': '保存中… {i} / {n}',
      'btn.clear': '一覧をクリア',
      'note': '⚠ AIは顔を見落とすことがあります。<strong>掲載前に必ず1枚ずつ確認してください。</strong>画像をクリックすると拡大表示、「編集」でぼかしの追加（ドラッグ）や取り消し（クリック）ができます。',
      'empty': '写真を選ぶと、ここに処理結果が表示されます。',

      'card.processing': '処理中…',
      'card.detecting': '顔を探しています…',
      'card.edit': '編集',
      'card.save': '保存',
      'card.remove': '外す',
      'card.removeTitle': '一覧から外す',
      'card.thumbAlt': '処理後の写真（クリックで拡大）',
      'card.thumbTitle': 'クリックで拡大表示',
      'card.zero': (p) => `顔が見つかりませんでした。写っていないか確認してください ／ ${p.w}×${p.h}px${p.heic ? '（HEICから変換）' : ''}`,
      'card.count': (p) => `ぼかし ${p.n} か所${p.edited ? '（編集済み）' : ''} ／ ${p.w}×${p.h}px${p.heic ? '（HEICから変換）' : ''}`,
      'err.decode': 'この画像は読み込めません',
      'err.heic': 'HEICファイルを変換できませんでした（ファイルが壊れているか、未対応の形式です）',
      'card.converting': 'HEICをJPEGに変換しています…',
      'err.failed': '処理に失敗しました',
      'err.export': '画像の書き出しに失敗しました',
      'zip.making': 'ZIPを作成中…',
      'zip.name': 'ブログ用写真_{date}.zip',

      'vw.prev': '◀ 前へ',
      'vw.prevTitle': '前の写真（←キー）',
      'vw.next': '次へ ▶',
      'vw.nextTitle': '次の写真（→キー）',
      'vw.edit': '編集',
      'vw.close': '閉じる',
      'vw.actual': '保存される実際の大きさで表示',
      'vw.title': '{name}（{i} / {n}）',
      'vw.info': 'ぼかし {n} か所 ／ 保存サイズ {w}×{h}px',
      'vw.actualAlt': '保存される画像',
      'vw.zoomAlt': 'ぼかし処理後の写真（拡大）',

      'ed.title': 'ぼかし範囲の編集',
      'ed.done': '完了',
      'ed.help': '<b>ドラッグ</b>：ぼかしを追加　／　<b>枠をクリック</b>：ぼかしをやめる・戻す（赤い点線＝ぼかさない）',
      'ed.preview': '仕上がりを表示',
      'ed.undo': '1つ戻す',
      'ed.allOff': 'すべて外す',
      'ed.redetect': '自動検出をやり直す',

      'footer': 'School Image Privacy Guard（MIT License） ／ 顔検出: face-api（SSD MobileNet v1, MIT License） ／ ZIP作成: JSZip（MIT License）',
    },

    en: {
      'lead': 'Automatically blurs faces in photos for school blogs and similar sites, and resizes them for posting (about 400×300 pixels).',
      'safe': '🔒 Your photos are never sent over the internet. All processing, including face detection, happens only inside the browser on this computer. Shooting information such as location (Exif) is also removed from the output images.',
      'status.loading': 'Preparing the AI model…',
      'status.ready': '✔ AI model is ready (processing in your browser)',
      'status.readyCpu': '✔ AI model is ready (no GPU available, so processing may take longer)',
      'status.error': 'Could not load the AI model: {msg}',
      'err.modelFile': 'Could not load the model file (vendor/ssd-mobilenetv1-model.js)',

      'step1': '1. Choose photos',
      'dz.main': 'Drag and drop photos here',
      'dz.sub': 'or click to choose files (multiple allowed; JPEG / PNG / WebP / HEIC)',

      'step2': '2. Settings',
      'opt.size': 'Output size',
      'size.400x300': 'Fit within 400×300 (portrait: 225×300)',
      'size.long400': 'Long side 400px (portrait: 300×400)',
      'size.640x480': 'Fit within 640×480',
      'size.800x600': 'Fit within 800×600',
      'opt.method': 'Method',
      'method.blur': 'Blur',
      'method.mosaic': 'Mosaic',
      'method.fill': 'Solid fill',
      'opt.strength': 'Strength',
      'strength.1': 'Low',
      'strength.2': 'Medium',
      'strength.3': 'High',
      'opt.shape': 'Shape',
      'shape.ellipse': 'Ellipse',
      'shape.rect': 'Rectangle',
      'opt.expand': 'Area to cover',
      'expand.face': 'Face only',
      'expand.hair': 'Include hair and ears',
      'expand.wide': 'Wide',
      'opt.threshold': 'Detection sensitivity',
      'threshold.help': 'Further left also finds small and side-on faces (false detections can be removed in the editor)',
      'opt.tiles': 'Group photo mode (searches closely for small faces; takes a little longer)',
      'opt.quality': 'JPEG quality',
      'quality.std': 'Standard (smaller files)',
      'quality.high': 'High',
      'quality.max': 'Maximum',

      'step3': '3. Check and save',
      'btn.zip': 'Save all as ZIP',
      'btn.files': 'Save all as separate files',
      'btn.filesTitle': 'Saves each photo as its own JPEG file (the first time, the browser may ask whether to allow multiple downloads)',
      'files.saving': 'Saving… {i} / {n}',
      'btn.clear': 'Clear list',
      'note': '⚠ The AI may miss some faces. <strong>Always check every photo before posting.</strong> Click an image to enlarge it. Use “Edit” to add blur (drag) or remove it (click).',
      'empty': 'Results will appear here after you choose photos.',

      'card.processing': 'Processing…',
      'card.detecting': 'Looking for faces…',
      'card.edit': 'Edit',
      'card.save': 'Save',
      'card.remove': 'Remove',
      'card.removeTitle': 'Remove from the list',
      'card.thumbAlt': 'Processed photo (click to enlarge)',
      'card.thumbTitle': 'Click to enlarge',
      'card.zero': (p) => `No faces found. Please check that no one is in the photo / ${p.w}×${p.h}px${p.heic ? ' (converted from HEIC)' : ''}`,
      'card.count': (p) => `${p.n} ${p.n === 1 ? 'area' : 'areas'} blurred${p.edited ? ' (edited)' : ''} / ${p.w}×${p.h}px${p.heic ? ' (converted from HEIC)' : ''}`,
      'err.decode': 'This image cannot be read',
      'err.heic': 'Could not convert the HEIC file (the file may be damaged or in an unsupported format)',
      'card.converting': 'Converting HEIC to JPEG…',
      'err.failed': 'Processing failed',
      'err.export': 'Failed to export the image',
      'zip.making': 'Creating ZIP…',
      'zip.name': 'blog_photos_{date}.zip',

      'vw.prev': '◀ Previous',
      'vw.prevTitle': 'Previous photo (← key)',
      'vw.next': 'Next ▶',
      'vw.nextTitle': 'Next photo (→ key)',
      'vw.edit': 'Edit',
      'vw.close': 'Close',
      'vw.actual': 'Show at actual saved size',
      'vw.title': '{name} ({i} / {n})',
      'vw.info': (p) => `${p.n} ${p.n === 1 ? 'area' : 'areas'} blurred / saved size ${p.w}×${p.h}px`,
      'vw.actualAlt': 'Image as it will be saved',
      'vw.zoomAlt': 'Blurred photo (enlarged)',

      'ed.title': 'Edit blur areas',
      'ed.done': 'Done',
      'ed.help': '<b>Drag</b>: add blur　/　<b>Click a box</b>: turn blur off or back on (red dashed = not blurred)',
      'ed.preview': 'Show result',
      'ed.undo': 'Undo',
      'ed.allOff': 'Turn all off',
      'ed.redetect': 'Redo auto-detection',

      'footer': 'School Image Privacy Guard (MIT License) / Face detection: face-api (SSD MobileNet v1, MIT License) / ZIP: JSZip (MIT License)',
    },
  };

  const pref = ((navigator.languages && navigator.languages[0]) || navigator.language || '').toLowerCase();
  const lang = pref.startsWith('ja') ? 'ja' : 'en';
  const dict = MESSAGES[lang];

  /** キーに対応するメッセージを返す。{name} のような部分は params の値で置き換える */
  function t(key, params = {}) {
    const m = dict[key] ?? MESSAGES.en[key] ?? key;
    if (typeof m === 'function') return m(params);
    return m.replace(/\{(\w+)\}/g, (_, k) => (k in params ? String(params[k]) : `{${k}}`));
  }

  /** HTML 内の data-i18n* 属性が付いた要素を、現在の言語の文言に置き換える */
  function apply(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    root.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
    root.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
    root.querySelectorAll('[data-i18n-alt]').forEach((el) => { el.alt = t(el.dataset.i18nAlt); });
  }

  document.documentElement.lang = lang;
  apply();

  window.SIPG_I18N = { lang, t, apply };
})();
