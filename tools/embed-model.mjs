// SSD MobileNet v1 の重みファイルを、file:// でも読み込める JS ファイルに埋め込むスクリプト
// 使い方: node tools/embed-model.mjs <manifest.json があるフォルダ>
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2] || 'models';
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'ssd_mobilenetv1_model-weights_manifest.json'), 'utf8'));
const bin = fs.readFileSync(path.join(dir, 'ssd_mobilenetv1_model.bin'));
const out = `/* SSD MobileNet v1 face detection weights (from @vladmandic/face-api, MIT License) */\n` +
  `window.SIPG_SSD_MODEL={specs:${JSON.stringify(manifest[0].weights)},data:"${bin.toString('base64')}"};\n`;
fs.writeFileSync('vendor/ssd-mobilenetv1-model.js', out);
console.log('written', out.length, 'bytes');
