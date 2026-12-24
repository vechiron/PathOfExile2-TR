#!/usr/bin/env node
// Çeviri kaydını (veri/fark) oyunun o anki dosyalarına uygular; yalnızca karması tutan metin değişir.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { tabloOku, metinSutunlari, sutunMetinleri } from "./ceviri-olcum.mjs";
import { tabloYaz, sonIsaretleri } from "./ceviri-yaz.mjs";
import { KAYIT_KOKU } from "./yollar.mjs";

const PROJE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = (ad, v) => { const i = process.argv.indexOf(ad); return i > 0 ? process.argv[i + 1] : v; };

const SURUM = 2;
export const karma = (m) => (m === null ? null : crypto.createHash("sha256").update(m, "utf8").digest("hex").slice(0, 16));

function metin(t, uz, k) {
  if (k < 0 || t.veri + k >= t.buf.length) return null;
  const adim = uz === "datcl64" ? 4 : 2, p = [];
  for (let i = t.veri + k; i + adim <= t.buf.length; i += adim) {
    const c = adim === 4 ? t.buf.readUInt32LE(i) : t.buf.readUInt16LE(i);
    if (c === 0) { try { return adim === 4 ? String.fromCodePoint(...p) : String.fromCharCode(...p); } catch { return null; } }
    p.push(c); if (p.length > 100000) return null;
  }
  return null;
}
const hucre = (t, uz, p, r) => {
  if (r >= t.satir || p + 8 > t.genislik) return null;
  const v = t.buf.readBigUInt64LE(4 + r * t.genislik + p);
  if (v === BigInt(t.veriBoy)) return "";
  if (v > BigInt(t.veriBoy)) return null;
  return metin(t, uz, Number(v));
};
const ingilizceYolu = (y) => y.replace(/\/turkish\//, "/").replace(/\.datcl64$/, ".datc64");

function kimlikSutunu(en) {
  for (const p of metinSutunlari(en)) {
    const d = sutunMetinleri(en, p);
    if (d && d.every((s) => s) && new Set(d).size === d.length) return p;
  }
  return null;
}

const UST = /^(description|no_description|include)\b/, LANG = /^\s*lang "/, TR = /^\s*lang "Turkish"/;
function csdAc(m) {
  const bom = m.startsWith("\uFEFF") ? "\uFEFF" : "";
  const parca = m.slice(bom.length).split(/(\r?\n)/);
  const satir = parca.filter((_, i) => i % 2 === 0), ayrac = parca.filter((_, i) => i % 2 === 1);
  ayrac.push("");
  const bloklar = []; let b = null;
  satir.forEach((s, i) => { if (UST.test(s)) { if (b) b.son = i; b = s.startsWith("description") ? { bas: i } : null; if (b) bloklar.push(b); } });
  if (b) b.son = satir.length;
  const ham = (a, z) => { let s = ""; for (let i = a; i < z; i++) s += satir[i] + ayrac[i]; return s; };
  const ara = (a, z, re) => { for (let i = a; i < z; i++) if (re.test(satir[i])) return i; return -1; };
  for (const x of bloklar) {
    const ilk = ara(x.bas + 1, x.son, LANG);
    let bit = x.son; while (bit > x.bas + 1 && satir[bit - 1].trim() === "") bit--;
    x.ingZ = ilk < 0 ? bit : ilk;
    const a = ara(x.bas + 1, x.son, TR);
    if (a < 0) { x.trA = x.trZ = bit; }
    else { let z = ara(a + 1, bit, LANG); if (z < 0) z = bit; x.trA = a; x.trZ = z; }
    x.ing = satir.slice(x.bas, x.ingZ).join("\n");
    x.tr = ham(x.trA, x.trZ);
    x.kimlik = (satir.slice(x.bas + 1, x.ingZ).find((s) => /^\s*\d+ \S/.test(s)) || "").trim();
  }
  return { bom, satir, ayrac, bloklar, ham };
}
function csdYaz(c, degisim) {
  const yer = new Map(degisim);
  let out = c.bom, i = 0;
  const sirali = [...yer.keys()].sort((a, b) => a - b);
  for (const no of sirali) {
    const x = c.bloklar[no];
    out += c.ham(i, x.trA);
    let yeni = yer.get(no);
    if (x.trA === x.trZ && x.trA > 0 && c.ayrac[x.trA - 1] === "") out += "\r\n";
    out += yeni;
    i = x.trZ;
  }
  return out + c.ham(i, c.satir.length);
}
const csdOku = (b) => b.toString("utf16le");
const csdKodla = (m) => Buffer.from(m, "utf16le");

async function oyunOkuyucu(index, kok) {
  const { dosyalariOku, dizinOku } = await import("./paket.mjs");
  const dizin = dizinOku(index);
  return (yollar) => dosyalariOku(index, yollar, dizin, [kok]);
}
function ozgunIndex(oyun) {
  const k = crypto.createHash("sha256").update(path.resolve(oyun).toLowerCase()).digest("hex").slice(0, 12);
  return JSON.parse(fs.readFileSync(path.join(KAYIT_KOKU, "kurulum", k, "kayit.json"), "utf8")).ozgun.dosya;
}
function yamaDosyalari(kok) {
  const out = [];
  const gez = (d) => { for (const a of fs.readdirSync(d, { withFileTypes: true })) { const y = path.join(d, a.name); if (a.isDirectory()) gez(y); else out.push(path.relative(kok, y).split(path.sep).join("/")); } };
  gez(kok);
  return out.sort();
}

export function tabloFarki(en, a, b, ca, cb) {
  const A = tabloOku(a), B = tabloOku(b), E = tabloOku(en);
  if (!A || !B || !E || A.satir !== B.satir || A.genislik !== B.genislik) throw new Error("tablo biçimi tutmuyor");
  const sonA = new Set(sonIsaretleri(A));
  const idP = E.satir === A.satir && E.genislik === A.genislik ? kimlikSutunu(E) : null;
  const CA = ca && tabloOku(ca), CB = cb && tabloOku(cb);
  const hucreler = []; let bos = 0;
  for (let r = 0; r < A.satir; r++) for (let p = 0; p + 8 <= A.genislik; p++) {
    const o = 4 + r * A.genislik + p;
    const va = A.buf.readBigUInt64LE(o), vb = B.buf.readBigUInt64LE(o);
    if (va === vb) continue;
    if (sonA.has(o) && vb === BigInt(B.veriBoy)) { p += 7; continue; }
    if (vb < BigInt(A.veriBoy) || vb >= BigInt(B.veriBoy)) continue;
    const eski = hucre(A, "datc64", p, r), yeni = hucre(B, "datc64", p, r), ing = hucre(E, "datc64", p, r);
    if (eski === null || yeni === null) continue;
    const h = [p, r, idP === null ? null : karma(hucre(E, "datc64", idP, r)), karma(ing), karma(eski), yeni === ing ? 0 : yeni];
    if (CB) { const yc = hucre(CB, "datcl64", p, r); if (yc !== yeni) h.push(yc); }
    if (eski !== yeni || h.length > 6) hucreler.push(h);
    else bos++;
    p += 7;
  }
  return { satir: A.satir, genislik: A.genislik, idP, hucreler, bos };
}

export function tabloUygula(kayit, en, tr) {
  const E = tabloOku(en), T = tabloOku(tr);
  const s = { uygulanan: 0, zaten: 0, ingDegismis: 0, trDegismis: 0, yerYok: 0 };
  if (!E || !T || E.satir !== T.satir || E.genislik !== T.genislik) return { degisim: [], sayac: { ...s, yerYok: kayit.hucreler.length } };
  const sutun = new Map();
  const ps = [...new Set(kayit.hucreler.map((h) => h[0]))];
  if (kayit.idP !== null) ps.push(kayit.idP);
  if (E.genislik === kayit.genislik) for (const p of ps) sutun.set(p, p);
  else {
    const adaylar = metinSutunlari(E).map((q) => [q, new Set((sutunMetinleri(E, q) || []).map(karma))]);
    const ornek = new Map();
    for (const h of kayit.hucreler) { if (!ornek.has(h[0])) ornek.set(h[0], []); ornek.get(h[0]).push(h[3]); }
    if (kayit.idP !== null) ornek.set(kayit.idP, kayit.hucreler.map((h) => h[2]));
    for (const [p, ler] of ornek) {
      const puan = adaylar.map(([q, k]) => [q, ler.filter((x) => k.has(x)).length / ler.length]).sort((x, y) => y[1] - x[1]);
      if (puan[0] && puan[0][1] >= 0.5 && (!puan[1] || puan[1][1] < puan[0][1])) sutun.set(p, puan[0][0]);
    }
  }
  let satirBul = (h) => h[1];
  const idQ = kayit.idP === null ? undefined : sutun.get(kayit.idP);
  if (idQ !== undefined) {
    const idler = sutunMetinleri(E, idQ);
    if (idler) { const m = new Map(); idler.map(karma).forEach((x, r) => m.set(x, m.has(x) ? -1 : r)); satirBul = (h) => { const r = m.get(h[2]); return r === undefined || r < 0 ? -1 : r; }; }
  }
  const anahtar = new Map();
  const yedek = (q, h) => {
    if (!anahtar.has(q)) {
      const m = new Map(), a = sutunMetinleri(E, q), b = sutunMetinleri(T, q);
      if (a && b) a.forEach((x, r) => { const k = karma(x) + karma(b[r]); m.set(k, m.has(k) ? -1 : r); });
      anahtar.set(q, m);
    }
    const r = anahtar.get(q).get(h[3] + h[4]);
    return r === undefined ? -1 : r;
  };
  const degisim = [];
  for (const h of kayit.hucreler) {
    const q = sutun.get(h[0]);
    let r = satirBul(h);
    if (idQ === undefined && q !== undefined && karma(hucre(E, "datc64", q, r)) !== h[3]) r = yedek(q, h);
    if (q === undefined || r < 0 || r >= E.satir) { s.yerYok++; continue; }
    const ing = hucre(E, "datc64", q, r);
    if (karma(ing) !== h[3]) { s.ingDegismis++; continue; }
    const simdi = hucre(T, "datc64", q, r), yeni = h[5] === 0 ? ing : h[5];
    if (simdi === yeni) { s.zaten++; continue; }
    if (karma(simdi) !== h[4]) { s.trDegismis++; continue; }
    degisim.push([q, r, yeni, h.length > 6 ? h[6] : yeni]); s.uygulanan++;
  }
  return { degisim, sayac: s };
}

export function csdFarki(a, b) {
  const A = csdAc(csdOku(a)), B = csdAc(csdOku(b));
  if (A.bloklar.length !== B.bloklar.length) throw new Error(`blok sayısı tutmuyor ${A.bloklar.length}/${B.bloklar.length}`);
  const sira = new Map(), out = [];
  A.bloklar.forEach((x, i) => {
    const y = B.bloklar[i], n = sira.get(x.kimlik) || 0; sira.set(x.kimlik, n + 1);
    if (x.ing !== y.ing) throw new Error(`İngilizce bölüm değişmiş: ${x.kimlik}`);
    if (x.tr !== y.tr) out.push([x.kimlik, n, karma(x.ing), karma(x.tr), y.tr]);
  });
  return out;
}

export function csdUygula(kayit, guncel) {
  const C = csdAc(csdOku(guncel));
  const s = { uygulanan: 0, zaten: 0, ingDegismis: 0, trDegismis: 0, yerYok: 0 };
  const gruplar = new Map();
  C.bloklar.forEach((x, i) => { if (!gruplar.has(x.kimlik)) gruplar.set(x.kimlik, []); gruplar.get(x.kimlik).push(i); });
  const kullanilan = new Set(), degisim = [];
  for (const [kimlik, n, ing, eski, yeni] of kayit) {
    const g = gruplar.get(kimlik) || [];
    if (!g.length) { s.yerYok++; continue; }
    const ayni = g.filter((i) => karma(C.bloklar[i].ing) === ing && !kullanilan.has(i));
    const i = ayni.includes(g[n]) ? g[n] : ayni[0];
    if (i === undefined) { s.ingDegismis++; continue; }
    kullanilan.add(i);
    const simdi = C.bloklar[i].tr;
    if (simdi === yeni) { s.zaten++; continue; }
    if (karma(simdi) !== eski) { s.trDegismis++; continue; }
    degisim.push([i, yeni]); s.uygulanan++;
  }
  return { metin: degisim.length ? csdYaz(C, degisim) : null, sayac: s };
}

const topla = (a, b) => { for (const k of Object.keys(b)) a[k] = (a[k] || 0) + b[k]; return a; };
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");

export function farkUygula(fark, oku) {
  const tYollar = Object.keys(fark.tablolar), cYollar = Object.keys(fark.csd);
  const gerek = new Set(cYollar);
  for (const y of tYollar) { gerek.add(y); gerek.add(y.replace(/\.datc64$/, ".datcl64")); gerek.add(ingilizceYolu(y)); }
  const v = oku([...gerek]);
  const dosyalar = new Map(), kaynak = new Map(), sayac = {};
  for (const y of tYollar) {
    const k = fark.tablolar[y], en = v.get(ingilizceYolu(y)), tr = v.get(y), clY = y.replace(/\.datc64$/, ".datcl64"), cl = v.get(clY);
    if (!en || !tr) { topla(sayac, { yerYok: k.hucreler.length }); continue; }
    const { degisim, sayac: s } = tabloUygula(k, en, tr);
    topla(sayac, s);
    if (!degisim.length) continue;
    dosyalar.set(y, tabloYaz(tr, "datc64", degisim.map(([p, r, m]) => [p, r, m]))); kaynak.set(y, sha(tr));
    if (cl) { dosyalar.set(clY, tabloYaz(cl, "datcl64", degisim.map(([p, r, , m]) => [p, r, m]))); kaynak.set(clY, sha(cl)); }
  }
  for (const y of cYollar) {
    const b = v.get(y);
    if (!b) { topla(sayac, { yerYok: fark.csd[y].length }); continue; }
    const { metin: m, sayac: s } = csdUygula(fark.csd[y], b);
    topla(sayac, s);
    if (m !== null) { dosyalar.set(y, csdKodla(m)); kaynak.set(y, sha(b)); }
  }
  return { dosyalar, kaynak, sayac };
}

export function tabloAyni(a, b, uz, sutunlar) {
  const A = tabloOku(a), B = tabloOku(b);
  if (!A || !B || A.satir !== B.satir || A.genislik !== B.genislik) return "biçim";
  sutunlar ??= [...new Set([...metinSutunlari(A), ...metinSutunlari(B)])];
  const metinBayti = new Uint8Array(A.genislik);
  for (const p of sutunlar) metinBayti.fill(1, p, p + 8);
  const sonB = new Set(sonIsaretleri(B)), serbest = new Set();
  for (const o of sonIsaretleri(A)) if (sonB.has(o)) for (let i = 0; i < 8; i++) serbest.add(o + i);
  for (let r = 0; r < A.satir; r++) {
    const o = 4 + r * A.genislik;
    for (let i = 0; i < A.genislik; i++) if (!metinBayti[i] && A.buf[o + i] !== B.buf[o + i] && !serbest.has(o + i)) return `satır ${r} bayt ${i}: metin olmayan bayt farklı`;
    for (const p of sutunlar) {
      const ma = hucre(A, uz, p, r), mb = hucre(B, uz, p, r);
      if (ma === null && mb === null && A.buf.readBigUInt64LE(o + p) === B.buf.readBigUInt64LE(o + p)) continue;
      if (ma === null || ma !== mb) return `satır ${r} sütun ${p}: ${JSON.stringify(ma)?.slice(0, 50)} ≠ ${JSON.stringify(mb)?.slice(0, 50)}`;
    }
  }
  return null;
}

const sutunlarOf = (y) => metinSutunlari(tabloOku(fs.readFileSync(y.replace(/\.datcl64$/, ".datc64"))));

async function cikar() {
  const [, , , yama, hedef] = process.argv;
  if (!yama || !hedef) throw new Error("kullanım: cikar <yama klasörü> <fark.json.gz>");
  const index = argv("--index", ozgunIndex(PROJE)), kok = argv("--kok", path.join(PROJE, "Bundles2"));
  const liste = yamaDosyalari(yama).filter((y) => /\.(datc64|datcl64|csd)$/.test(y));
  const tYollar = liste.filter((y) => y.endsWith(".datc64")), cYollar = liste.filter((y) => y.endsWith(".csd"));
  const yetim = liste.filter((y) => y.endsWith(".datcl64") && !tYollar.includes(y.replace(/\.datcl64$/, ".datc64")));
  if (yetim.length) throw new Error(`datc64'süz datcl64: ${yetim.slice(0, 3).join(" ")}`);
  const oku = await oyunOkuyucu(index, kok);
  const gerek = new Set([...cYollar]);
  for (const y of tYollar) { gerek.add(y); gerek.add(y.replace(/\.datc64$/, ".datcl64")); gerek.add(ingilizceYolu(y)); }
  const v = oku([...gerek]);
  const fark = { surum: SURUM, uretildi: new Date().toISOString(), tablolar: {}, csd: {} };
  let hucreSay = 0, blokSay = 0;
  for (const y of tYollar) {
    const clY = y.replace(/\.datc64$/, ".datcl64"), ybuf = fs.readFileSync(path.join(yama, y));
    const cyol = path.join(yama, clY), cb = fs.existsSync(cyol) ? fs.readFileSync(cyol) : null;
    const k = tabloFarki(v.get(ingilizceYolu(y)), v.get(y), ybuf, v.get(clY), cb);
    if (k.hucreler.length) { fark.tablolar[y] = k; hucreSay += k.hucreler.length; }
  }
  for (const y of cYollar) {
    const k = csdFarki(v.get(y), fs.readFileSync(path.join(yama, y)));
    if (k.length) { fark.csd[y] = k; blokSay += k.length; }
  }
  const { dosyalar, sayac } = farkUygula(fark, (yollar) => new Map(yollar.map((y) => [y, v.get(y) ?? null])));
  const hata = []; let bosDosya = 0;
  for (const y of liste) {
    const a = fs.readFileSync(path.join(yama, y)), b = dosyalar.get(y);
    if (!b) {
      const oz = v.get(y), h = oz && !y.endsWith(".csd") && tabloAyni(a, oz, y.endsWith(".datcl64") ? "datcl64" : "datc64", sutunlarOf(path.join(yama, y)));
      if (h !== null) hata.push(`${y}: yeniden üretilmedi${h ? " ve özgünden farklı: " + h : ""}`); else bosDosya++;
      continue;
    }
    const h = y.endsWith(".csd") ? (a.equals(b) ? null : "bayt farkı") : tabloAyni(a, b, y.endsWith(".datcl64") ? "datcl64" : "datc64", sutunlarOf(path.join(yama, y)));
    if (h) hata.push(`${y}: ${h}`);
  }
  for (const y of dosyalar.keys()) if (!liste.includes(y)) hata.push(`${y}: yamada yok ama üretildi`);
  console.log(`tablo ${Object.keys(fark.tablolar).length} dosya · ${hucreSay} hücre · csd ${Object.keys(fark.csd).length} dosya · ${blokSay} blok`);
  console.log(`özgüne yeniden uygulama: ${JSON.stringify(sayac)}`);
  if (hata.length) { console.log(`⛔ yeniden üretim tutmadı (${hata.length}):\n  ${hata.slice(0, 15).join("\n  ")}`); console.log("HÜKÜM: SORUNLU — kayıt yazılmadı"); process.exitCode = 1; return; }
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(fark)), { level: 9 });
  fs.mkdirSync(path.dirname(path.resolve(hedef)), { recursive: true });
  fs.writeFileSync(hedef, gz);
  console.log(`yazıldı: ${hedef} (${(gz.length / 1048576).toFixed(1)} MB) · ${liste.length - bosDosya} dosya yamayla aynı · ${bosDosya} dosyada görünür değişiklik yok (özgünle aynı)`);
  console.log("HÜKÜM: TEMİZ");
}

export function farkOku(y) {
  const f = JSON.parse(zlib.gunzipSync(fs.readFileSync(y)).toString("utf8"));
  if (f.surum !== SURUM) throw new Error(`çeviri kaydının biçimi eski (${f.surum}, beklenen ${SURUM}): ${y}`);
  return f;
}

async function uygula() {
  const [, , , kayit, cikti] = process.argv;
  if (!kayit || !cikti) throw new Error("kullanım: uygula <fark.json.gz> <çıktı klasörü>");
  const index = argv("--index", path.join(PROJE, "Bundles2/_.index.bin")), kok = argv("--kok", path.dirname(index));
  if (fs.existsSync(cikti) && fs.readdirSync(cikti).length) throw new Error(`çıktı klasörü boş değil: ${cikti}`);
  const fark = farkOku(kayit);
  const { dosyalar, kaynak, sayac } = farkUygula(fark, await oyunOkuyucu(index, kok));
  for (const [y, b] of dosyalar) { const h = path.join(cikti, y); fs.mkdirSync(path.dirname(h), { recursive: true }); fs.writeFileSync(h, b); }
  fs.writeFileSync(`${cikti.replace(/[\\/]$/, "")}.kaynak.tsv`, "yol\tsha256\n" + [...kaynak].sort().map(([y, h]) => `${y}\t${h}\n`).join(""));
  console.log(`${dosyalar.size} dosya yazıldı → ${cikti}`);
  console.log(`birim: ${JSON.stringify(sayac)}`);
  console.log("HÜKÜM: TEMİZ");
}

function karsilastir() {
  const [, , , a, b] = process.argv;
  const la = yamaDosyalari(a).filter((y) => /\.(datc64|datcl64|csd)$/.test(y)), lb = yamaDosyalari(b).filter((y) => /\.(datc64|datcl64|csd)$/.test(y));
  const hata = [];
  for (const y of new Set([...la, ...lb])) {
    if (!la.includes(y) || !lb.includes(y)) { hata.push(`${y}: yalnızca ${la.includes(y) ? "A" : "B"}`); continue; }
    const x = fs.readFileSync(path.join(a, y)), z = fs.readFileSync(path.join(b, y));
    const h = y.endsWith(".csd") ? (x.equals(z) ? null : "bayt farkı") : tabloAyni(x, z, y.endsWith(".datcl64") ? "datcl64" : "datc64", sutunlarOf(path.join(a, y)));
    if (h) hata.push(`${y}: ${h}`);
  }
  console.log(`${la.length} / ${lb.length} dosya karşılaştırıldı · fark ${hata.length}`);
  for (const h of hata.slice(0, 20)) console.log(`  ${h}`);
  console.log(hata.length ? "HÜKÜM: FARKLI" : "HÜKÜM: AYNI");
  if (hata.length) process.exitCode = 1;
}

function tablo(uz, sutunSay, satirlar) {
  const gen = sutunSay * 8 + 4, kodla = (s) => uz === "datcl64" ? Buffer.concat([...s].map((ch) => { const x = Buffer.alloc(4); x.writeUInt32LE(ch.codePointAt(0)); return x; })) : Buffer.from(s, "utf16le");
  const veri = [Buffer.alloc(8, 0xbb)]; let boy = 8; const konum = new Map();
  const ust = Buffer.alloc(4 + satirlar.length * gen); ust.writeUInt32LE(satirlar.length, 0);
  satirlar.forEach((sat, r) => sat.forEach((s, c) => {
    let k = konum.get(s);
    if (k === undefined) { k = boy; const b = Buffer.concat([kodla(s), Buffer.alloc(4)]); veri.push(b); boy += b.length; konum.set(s, k); }
    ust.writeBigUInt64LE(BigInt(k), 4 + r * gen + c * 8);
    ust.writeUInt32LE(r * 7 + 1, 4 + r * gen + sutunSay * 8);
  }));
  return Buffer.concat([ust, ...veri]);
}
function sina() {
  let hata = 0;
  const t = (ad, kosul) => { console.log(`${kosul ? "✓" : "✗"} ${ad}`); if (!kosul) hata++; };
  const en = [["Id_A", "Fire"], ["Id_B", "Cold"], ["Id_C", "Lightning"], ["Id_D", "Chaos"]];
  const tr = [["Id_A", "Ateş"], ["Id_B", "Cold"], ["Id_C", "Lightning"], ["Id_D", "Kaos"]];
  const enB = tablo("datc64", 2, en), trB = tablo("datc64", 2, tr), clB = tablo("datcl64", 2, tr);
  const yama = tabloYaz(trB, "datc64", [[8, 1, "Soğuk"], [8, 2, "Yıldırım"], [8, 3, "Kaos 𝄞"]]);
  const yamaCl = tabloYaz(clB, "datcl64", [[8, 1, "Soğuk"], [8, 2, "Yıldırım"], [8, 3, "Kaos 𝄞"]]);
  const k = tabloFarki(enB, trB, yama, clB, yamaCl);
  t("fark: 3 hücre, kimlik sütunu 0", k.hucreler.length === 3 && k.idP === 0);
  t("fark: hücre karma + yeni metin", JSON.stringify(k.hucreler[0]) === JSON.stringify([8, 1, karma("Id_B"), karma("Cold"), karma("Cold"), "Soğuk"]));
  t("karma: 16 hane, okunamayan hücre null", /^[0-9a-f]{16}$/.test(karma("Cold")) && karma("Cold") !== karma("cold") && karma(null) === null);
  t("kayıtta oyunun metni yok", !/Id_|Cold|Lightning|Chaos|"Kaos"/.test(JSON.stringify(k)));
  const yamaAd = tabloYaz(trB, "datc64", [[8, 0, "Fire"]]), yamaAdCl = tabloYaz(clB, "datcl64", [[8, 0, "Fire"]]);
  const kAd = tabloFarki(enB, trB, yamaAd, clB, yamaAdCl), uAd = tabloUygula(kAd, enB, trB);
  t("İngilizce kalan ad: kayıtta 0, kurarken oyundan", kAd.hucreler[0][5] === 0 && !JSON.stringify(kAd).includes("Fire")
    && JSON.stringify(uAd.degisim) === JSON.stringify([[8, 0, "Fire", "Fire"]]));
  t("karşı: bozuk karma uygulanmaz", tabloUygula({ ...k, hucreler: k.hucreler.map((h) => [h[0], h[1], h[2], h[3], karma("başka"), h[5]]) }, enB, trB).sayac.trDegismis === 3
    && tabloUygula({ ...k, hucreler: k.hucreler.map((h) => [h[0], h[1], h[2], karma("başka"), h[4], h[5]]) }, enB, trB).sayac.ingDegismis === 3);
  const u0 = tabloUygula(k, enB, trB);
  t("aynı oyun: 3 uygulandı", u0.sayac.uygulanan === 3);
  t("aynı oyun: yamayla aynı", tabloAyni(yama, tabloYaz(trB, "datc64", u0.degisim.map(([p, r, m]) => [p, r, m])), "datc64") === null);
  const en2 = [["Id_N", "New"], ["Id_A", "Fire"], ["Id_B", "Frost"], ["Id_C", "Lightning"], ["Id_D", "Chaos"]];
  const tr2 = [["Id_N", "New"], ["Id_A", "Ateş"], ["Id_B", "Frost"], ["Id_C", "Şimşek"], ["Id_D", "Kaos"]];
  const u1 = tabloUygula(k, tablo("datc64", 2, en2), tablo("datc64", 2, tr2));
  t("kaymış satır: D kimlikten bulundu (satır 4)", u1.degisim.length === 1 && u1.degisim[0][1] === 4 && u1.degisim[0][2] === "Kaos 𝄞");
  t("İngilizcesi değişen atlandı", u1.sayac.ingDegismis === 1);
  t("GGG'nin çevirdiğine dokunulmadı", u1.sayac.trDegismis === 1);
  const en3 = en.map(([a, b]) => [a, "x" + a, b]), tr3 = tr.map(([a, b]) => [a, "x" + a, b]);
  const u2 = tabloUygula(k, tablo("datc64", 3, en3), tablo("datc64", 3, tr3));
  t("eklenen sütun: metin sütunu 16'da bulundu", u2.sayac.uygulanan === 3 && u2.degisim.every(([p]) => p === 16));
  const kTekrar = { ...k, idP: null, hucreler: k.hucreler.map((h) => [h[0], h[1], null, ...h.slice(3)]) };
  const u3 = tabloUygula(kTekrar, tablo("datc64", 2, en2), tablo("datc64", 2, tr2));
  t("kimliksiz kayma: Chaos anahtarla satır 4'te", u3.sayac.uygulanan === 1 && u3.degisim[0][1] === 4);
  const en4 = [["Id_N", "Chaos"], ...en2.slice(1)], tr4 = [["Id_N", "Kaos"], ...tr2.slice(1)];
  const u4 = tabloUygula(kTekrar, tablo("datc64", 2, en4), tablo("datc64", 2, tr4));
  t("karşı: aynı anahtar iki satırda → yazılmaz", u4.sayac.uygulanan === 0);
  t("datcl64 kendi tablosuna yazılır", tabloAyni(yamaCl, tabloYaz(clB, "datcl64", u0.degisim.map(([p, r, , m]) => [p, r, m])), "datcl64", [0, 8]) === null);
  t("karşı: datcl64'te farklı metin yakalanır", tabloAyni(yamaCl, tabloYaz(clB, "datcl64", [[8, 1, "Soguk"], [8, 2, "Yıldırım"], [8, 3, "Kaos 𝄞"]]), "datcl64", [0, 8]) !== null);
  t("karşı: farklı metin yakalanır", tabloAyni(yama, tabloYaz(trB, "datc64", [[8, 1, "Soguk"], [8, 2, "Yıldırım"], [8, 3, "Kaos 𝄞"]]), "datc64") !== null);

  const csd = (s) => Buffer.from("\uFEFF" + s, "utf16le");
  const ozgun = csd('description\r\n\t1 fire_damage\r\n\t1\r\n\t\t# "{0}% increased Fire Damage"\r\n\tlang "German"\r\n\t1\r\n\t\t# "{0}% erhöhter Feuerschaden"\r\n\r\n'
    + 'description\r\n\t1 cold_damage\r\n\t1\r\n\t\t# "{0}% increased Cold Damage"\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "Cold %{0}"\r\n\r\n'
    + 'description\r\n\t1 chaos_damage\r\n\t1\r\n\t\t# "{0}% increased Chaos Damage"');
  const yamaC = csd('description\r\n\t1 fire_damage\r\n\t1\r\n\t\t# "{0}% increased Fire Damage"\r\n\tlang "German"\r\n\t1\r\n\t\t# "{0}% erhöhter Feuerschaden"\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "Ateş Hasarı %{0} artar"\r\n\r\n'
    + 'description\r\n\t1 cold_damage\r\n\t1\r\n\t\t# "{0}% increased Cold Damage"\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "Soğuk Hasarı %{0} artar"\r\n\r\n'
    + 'description\r\n\t1 chaos_damage\r\n\t1\r\n\t\t# "{0}% increased Chaos Damage"\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "Kaos Hasarı %{0} artar"\r\n');
  const kc = csdFarki(ozgun, yamaC);
  t("csd fark: 3 blok, oyunun metni yok", kc.length === 3 && !/increased|Cold %|Feuer/.test(JSON.stringify(kc)));
  const c0 = csdUygula(kc, ozgun);
  t("csd aynı oyun: bayt bayt yama", c0.metin !== null && csdKodla(c0.metin).equals(yamaC));
  const guncel = csd('description\r\n\t1 new_stat\r\n\t1\r\n\t\t# "New"\r\n\r\n'
    + 'description\r\n\t1 fire_damage\r\n\t1\r\n\t\t# "{0}% increased Fire Damage"\r\n\tlang "German"\r\n\t1\r\n\t\t# "{0}% erhöhter Feuerschaden"\r\n\r\n'
    + 'description\r\n\t1 cold_damage\r\n\t1\r\n\t\t# "{0}% more Cold Damage"\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "Cold %{0}"\r\n\r\n'
    + 'description\r\n\t1 chaos_damage\r\n\t1\r\n\t\t# "{0}% increased Chaos Damage"\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "Kaos Hasarı %{0} artar (GGG)"\r\n');
  const c1 = csdUygula(kc, guncel);
  t("csd güncel: yalnızca fire uygulandı", c1.sayac.uygulanan === 1 && c1.sayac.ingDegismis === 1 && c1.sayac.trDegismis === 1);
  t("csd güncel: fire Türkçesi yerinde, yeni blok dokunulmamış", /fire_damage[\s\S]*Ateş Hasarı[\s\S]*cold_damage/.test(c1.metin) && c1.metin.includes('"New"') && c1.metin.includes("(GGG)"));
  console.log(hata ? `HÜKÜM: ${hata} HATA` : "HÜKÜM: TEMİZ");
  if (hata) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const komut = process.argv[2];
  const is = { cikar, uygula, karsilastir }[komut];
  if (komut === "--sina") sina();
  else if (!is) { console.log("kullanım: node tools/fark.mjs cikar|uygula|karsilastir|--sina (başındaki yorum)"); process.exitCode = 1; }
  else Promise.resolve().then(is).catch((e) => { console.error(`⛔ ${e.message}`); process.exitCode = 1; });
}
