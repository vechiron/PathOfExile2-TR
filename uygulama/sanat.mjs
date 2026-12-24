#!/usr/bin/env node
// Pencerenin resimlerini ve başlık yazı tipini oyunun kendi dosyalarından hazırlar.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dosyalariOku } from "../tools/paket.mjs";
import { ddsCoz, pngYaz } from "../tools/dds.mjs";
import { KOK, VERI } from "../tools/yollar.mjs";

const CIKTI = process.argv[2] || path.join(VERI, "uygulama/sanat");
const RESIMLER = {
  "logo.png": { yol: "art/2dart/logos/poelogo2.dds", isle: (r) => yari(kirp(r)) },
  "afis.png": { yol: "art/textures/interface/loadingimages/atziriloadingscreen.dds", isle: (r) => olcekle(kes(r, 1466, 20, 589, 1060), 340, 612) },
};
const FONTLAR = {};
const MENU_FONTU = path.join(VERI, "yazma/font/art/2dart/fonts/optimusprincepssemibold-tr-tr.ttf");

function kirp({ en, boy, rgba }) {
  let x0 = en, y0 = boy, x1 = -1, y1 = -1;
  for (let y = 0; y < boy; y++) for (let x = 0; x < en; x++) if (rgba[(y * en + x) * 4 + 3] > 8) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const e = x1 - x0 + 1, b = y1 - y0 + 1, o = new Uint8Array(e * b * 4);
  for (let y = 0; y < b; y++) o.set(rgba.subarray(((y0 + y) * en + x0) * 4, ((y0 + y) * en + x1 + 1) * 4), y * e * 4);
  return { en: e, boy: b, rgba: o };
}

function yari({ en, boy, rgba }) {
  const e = en >> 1, b = boy >> 1, o = new Uint8Array(e * b * 4);
  for (let y = 0; y < b; y++) for (let x = 0; x < e; x++) {
    let r = 0, g = 0, bl = 0, a = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const i = ((2 * y + dy) * en + 2 * x + dx) * 4, al = rgba[i + 3];
      r += rgba[i] * al; g += rgba[i + 1] * al; bl += rgba[i + 2] * al; a += al;
    }
    const k = (y * e + x) * 4;
    if (a) { o[k] = Math.round(r / a); o[k + 1] = Math.round(g / a); o[k + 2] = Math.round(bl / a); }
    o[k + 3] = Math.round(a / 4);
  }
  return { en: e, boy: b, rgba: o };
}

function kes({ en, rgba }, x0, y0, w, h) {
  const o = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) o.set(rgba.subarray(((y0 + y) * en + x0) * 4, ((y0 + y) * en + x0 + w) * 4), y * w * 4);
  for (let i = 3; i < o.length; i += 4) o[i] = 255;
  return { en: w, boy: h, rgba: o };
}

function olcekle({ en, boy, rgba }, E, B) {
  const tek = (kaynak, n, m, adim, sayi, oku, yaz) => {
    const s = n / m;
    for (let j = 0; j < sayi; j++) for (let i = 0; i < m; i++) {
      const a = i * s, b = a + s, t = [0, 0, 0, 0];
      for (let k = Math.floor(a); k < Math.min(n, Math.ceil(b)); k++) {
        const w = Math.min(b, k + 1) - Math.max(a, k), p = oku(j, k);
        for (let c = 0; c < 4; c++) t[c] += kaynak[p + c] * w;
      }
      const q = yaz(j, i); for (let c = 0; c < 4; c++) adim[q + c] = Math.round(t[c] / s);
    }
  };
  const ara = new Float64Array(E * boy * 4), o = new Uint8Array(E * B * 4);
  tek(rgba, en, E, ara, boy, (y, x) => (y * en + x) * 4, (y, x) => (y * E + x) * 4);
  tek(ara, boy, B, o, E, (x, y) => (y * E + x) * 4, (x, y) => (y * E + x) * 4);
  return { en: E, boy: B, rgba: o };
}

export function sanatHazirla(cikti = CIKTI, oyun = KOK) {
  const INDEX = path.join(oyun, "Bundles2/_.index.bin");
  if (!fs.existsSync(INDEX)) throw new Error(`oyun bulunamadı: ${INDEX} (--oyun "<Path of Exile 2 klasörü>" verin)`);
  fs.mkdirSync(cikti, { recursive: true });
  for (const eski of fs.readdirSync(cikti)) if (/^(portre-|fontin-)/.test(eski)) fs.rmSync(path.join(cikti, eski));
  const veri = dosyalariOku(INDEX, [...Object.values(RESIMLER).map((r) => r.yol), ...Object.values(FONTLAR)]);
  const yazilan = [];
  for (const [ad, { yol, isle }] of Object.entries(RESIMLER)) {
    const b = veri.get(yol);
    if (!b) throw new Error(`oyunda yok: ${yol}`);
    const r = isle(ddsCoz(b));
    fs.writeFileSync(path.join(cikti, ad), pngYaz(r.en, r.boy, r.rgba));
    yazilan.push(`${ad} ${r.en}x${r.boy}`);
  }
  for (const [ad, yol] of Object.entries(FONTLAR)) {
    const b = veri.get(yol);
    if (!b) throw new Error(`oyunda yok: ${yol}`);
    fs.writeFileSync(path.join(cikti, ad), b); yazilan.push(ad);
  }
  if (!fs.existsSync(MENU_FONTU)) throw new Error(`onarılmış menü yazı tipi yok: ${MENU_FONTU}`);
  fs.copyFileSync(MENU_FONTU, path.join(cikti, "optimus-tr.ttf")); yazilan.push("optimus-tr.ttf");
  return yazilan;
}

if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === path.resolve(process.argv[1]).toLowerCase()) {
  for (const s of sanatHazirla(CIKTI, process.argv[3])) console.log(`yazıldı: ${s}`);
  console.log(`klasör: ${CIKTI}`);
}
