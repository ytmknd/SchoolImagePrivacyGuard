# School Image Privacy Guard

A web app that **automatically detects and blurs faces** in photos and **resizes them for posting (about 400×300 pixels)**. It is designed to reduce the work of preparing photos for school blogs and similar sites.

**▶ Try it now: https://ytmknd.github.io/SchoolImagePrivacyGuard/**

Even on the online version, your photos stay on your computer: they are processed in your browser and never uploaded to GitHub or anywhere else.

## Features

- **No data leaves your computer**
  - All processing, including AI face detection (face-api / SSD MobileNet v1), runs inside the browser.
  - All libraries and the model are included in this folder. No files are loaded from a CDN or anywhere else on the internet.
  - The Content-Security-Policy in `index.html` forbids communication with any external server. Even if the code had a bug, the browser itself would block outgoing transfers. (`'wasm-unsafe-eval'` is allowed only so that the HEIC converter can run WebAssembly; it does not allow network access or JavaScript `eval`.)
- **Converts iPhone HEIC photos**: HEIC/HEIF files are automatically converted to JPEG inside the browser, then processed like any other photo. The conversion library is loaded only when a HEIC file is added.
- **Removes shooting information (Exif)**: GPS location, capture date and other metadata are not kept in the output JPEG.
- **Resizes while keeping the aspect ratio**: by default each photo is fitted within 400×300 (landscape 4:3 → 400×300, portrait 3:4 → 225×300). Photos are never stretched or cropped, and small photos are not enlarged.
- **Batch processing**: drag and drop multiple photos, then download them all at once, either as one ZIP file ("Save all as ZIP") or as separate JPEG files ("Save all as separate files").
- **Manual correction**: drag to add blur over a face the AI missed, and click a box to remove a false detection.
- **Enlarged preview**: click a result image to view it full screen. Use the ← / → keys to move between photos.
- **Group photo mode**: searches the photo in smaller sections to find small, distant faces.
- **Japanese / English UI**: messages are shown in Japanese when the browser language is Japanese, and in English otherwise.

## How to use

1. Open the [online version](https://ytmknd.github.io/SchoolImagePrivacyGuard/), or open `index.html` from a downloaded copy, in a browser (Chrome or Edge recommended).
2. Drag and drop photos onto the page, or click to choose files.
3. **Check every photo.** Click an image to enlarge it (← / → to move between photos, Esc to close). If a face was missed, fix it with "Edit":
   - Drag: add blur
   - Click a box: turn blur off or back on
   - Ctrl+Z: undo
4. Click "Save" to download one photo, or download them all with "Save all as ZIP" or "Save all as separate files". Files are named `originalname_blog.jpg`; if two photos have the same name, a number is added (`originalname_blog(2).jpg`).
   - The first time you use "Save all as separate files", the browser may ask whether to allow this site to download multiple files. Choose "Allow".

> ⚠ The AI can miss faces that are in profile, seen from behind, very small, or partly covered by hats or masks. Always have a person check the photos before posting.

## Settings

| Setting | Options (default in **bold**) |
|---|---|
| Output size | **Fit within 400×300** / Long side 400px / Fit within 640×480 / Fit within 800×600 |
| Method | **Blur** / Mosaic / Solid fill |
| Strength | Low / **Medium** / High |
| Shape | **Ellipse** / Rectangle |
| Area to cover | Face only / **Include hair and ears** / Wide |
| Detection sensitivity | 0.15–0.80 (**0.30**). Lower values find more faces but also more false detections. |
| Group photo mode | **On** / Off |
| JPEG quality | Standard / **High** / Maximum |

## Deployment

- **GitHub Pages**: published at https://ytmknd.github.io/SchoolImagePrivacyGuard/ from https://github.com/ytmknd/SchoolImagePrivacyGuard. GitHub Pages only serves the app's files; photos are never sent to it.
- **On a single PC**: copy this folder and double-click `index.html`. No web server is needed.
- **On a school server or other host**: place the whole folder on any static web server. No server-side processing is required, and photos are not uploaded to the server either.

## Files

| File | Contents |
|---|---|
| `index.html` | Page layout |
| `style.css` | Styles |
| `i18n.js` | Japanese and English messages, and language selection |
| `app.js` | Face detection, blurring, resizing, editing, preview and saving |
| `vendor/face-api.js` | Face detection library (bundles TensorFlow.js, MIT License) |
| `vendor/ssd-mobilenetv1-model.js` | Face detection model weights, embedded in JS so they also load from `file://` |
| `vendor/jszip.min.js` | ZIP library (MIT License) |
| `vendor/heic-to.js` | HEIC → JPEG conversion library (heic-to 1.6.7 with libheif 1.23.7, LGPL-3.0). Loaded only when a HEIC file is added |
| `LICENSE` | MIT License for this app |
| `tools/embed-model.mjs` | Script that embeds the model weight files into JS (only needed when updating the model) |

### Adding or changing messages

All UI text is in `i18n.js`, in the `MESSAGES.ja` and `MESSAGES.en` tables.

- In HTML, mark an element with `data-i18n="key"` for its text, `data-i18n-html` for text that contains markup, `data-i18n-title` for its tooltip, or `data-i18n-alt` for its alt text.
- In `app.js`, use `t('key', { name: value })`. Placeholders such as `{name}` are replaced with the values given.
- If a key is missing in the current language, the English text is used.

## Limitations

- Converting a HEIC file takes a few extra seconds per photo.
- Processing takes a few seconds per photo, depending on the computer. Turning group photo mode off is faster but more likely to miss small faces.

## License

School Image Privacy Guard is released under the [MIT License](LICENSE).

### Third-party software

The bundled libraries are distributed under their own licenses:

- face-api (@vladmandic/face-api): MIT License — `vendor/face-api.LICENSE`
- JSZip: MIT License (dual-licensed with GPLv3) — `vendor/jszip.LICENSE.md`
- heic-to (includes libheif): LGPL-3.0 — `vendor/heic-to.LICENSE`
  - `vendor/heic-to.js` is the library's CSP-safe build (`dist/csp/heic-to.js`) from the npm package `heic-to@1.6.7`, repackaged unmodified into a classic script (global `HeicTo`) with esbuild so it also loads from `file://`:
    `npx esbuild node_modules/heic-to/dist/csp/heic-to.js --format=iife --global-name=HeicTo --minify --legal-comments=inline`
  - Source code: https://github.com/hoppergee/heic-to and https://github.com/strukturag/libheif
  - It is kept as a separate file, so you can replace it with another build of the library. The app itself remains under the MIT License.
