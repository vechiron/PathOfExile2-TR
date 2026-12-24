#!/usr/bin/env node
// Oyunun paketlerini (Bundles2) okur: dizin, arama, dosya çıkarma. Oyuna yazmaz.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { OO2CORE, ONBELLEK } from "./yollar.mjs";

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUNDLES = path.join(KOK, "Bundles2");
const DLL = OO2CORE;
const LISTE = path.join(ONBELLEK, "dosyalar.tsv");
export const SISTEM32 = path.join(process.env.SystemRoot || "C:/Windows", "System32");
const POWERSHELL = path.join(SISTEM32, "WindowsPowerShell/v1.0/powershell.exe");

function paketAc(ciftler) {
  fs.mkdirSync(ONBELLEK, { recursive: true });
  const liste = path.join(ONBELLEK, `liste-${process.pid}.txt`);
  fs.writeFileSync(liste, ciftler.map(([g, c]) => `${g}\t${c}`).join("\n"));
  try {
    const cikti = execFileSync(POWERSHELL, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
      path.join(KOK, "tools", "paket-ac.ps1"), "-Dll", DLL, "-Liste", liste], { encoding: "utf8", maxBuffer: 1 << 26 });
    return cikti;
  } catch (e) {
    if (e.status == null) throw new Error(`PowerShell başlatılamadı (${POWERSHELL}): ${e.message}`);
    throw new Error(`paket-ac.ps1 hata verdi (çıkış ${e.status}):\n${e.stdout ?? ""}${e.stderr ?? ""}`);
  } finally {
    fs.rmSync(liste, { force: true });
  }
}

const M = 0xC6A4A7935BD1E995n, U64 = (x) => BigInt.asUintN(64, x);
export function murmur64a(buf, seed = 0x1337B33Fn) {
  if (buf.length === 0) return 0xF42A94E69CFF42FEn;
  if (buf[buf.length - 1] === 0x2f) buf = buf.subarray(0, buf.length - 1);
  let h = U64(seed ^ U64(BigInt(buf.length) * M));
  const tam = buf.length - (buf.length % 8);
  for (let i = 0; i < tam; i += 8) {
    let k = U64(buf.readBigUInt64LE(i) * M);
    k = U64((k ^ (k >> 47n)) * M);
    h = U64((h ^ k) * M);
  }
  const kalan = buf.length % 8;
  if (kalan) {
    let k = 0n;
    for (let j = kalan - 1; j >= 0; j--) k = (k << 8n) | BigInt(buf[tam + j]);
    h = U64((h ^ k) * M);
  }
  h = U64((h ^ (h >> 47n)) * M);
  return h ^ (h >> 47n);
}

function dizinCoz(d) {
  let p = 0;
  const i32 = () => { const v = d.readInt32LE(p); p += 4; return v; };
  const paketler = [];
  for (let n = i32(), i = 0; i < n; i++) {
    const uz = i32();
    paketler.push(d.toString("latin1", p, p + uz));
    p += uz;
    i32();
  }
  const dosyalar = new Map();
  const kayitSayisi = d.readInt32LE(p), kayitYeri = p + 4;
  for (let n = i32(), i = 0; i < n; i++) {
    const h = d.readBigUInt64LE(p); p += 8;
    dosyalar.set(h, [i32(), i32(), i32()]);
  }
  const klasorler = [];
  for (let n = i32(), i = 0; i < n; i++) {
    klasorler.push({ ozet: d.readBigUInt64LE(p), yer: d.readInt32LE(p + 8), boy: d.readInt32LE(p + 12) });
    p += 20;
  }
  if (klasorler[0].ozet !== 0xF42A94E69CFF42FEn)
    throw new Error(`ad özeti biçimi tanınmadı: ${klasorler[0].ozet.toString(16)} (MurmurHash64A bekleniyordu)`);
  return { paketler, dosyalar, klasorler, yolPaketiYeri: p, ham: d, kayitYeri, kayitSayisi };
}

export function dizinFarki(a, b) {
  const sonuc = { ayni: 0, farkli: 0, yalnizA: 0, yalnizB: 0, ozelPaket: 0 };
  for (const [h, kb] of b.dosyalar) {
    const ka = a.dosyalar.get(h);
    if (!ka) { sonuc.yalnizB++; continue; }
    if (a.paketler[ka[0]] === b.paketler[kb[0]] && ka[1] === kb[1] && ka[2] === kb[2]) { sonuc.ayni++; continue; }
    sonuc.farkli++;
    if (b.paketler[kb[0]].startsWith("LibGGPK3/")) sonuc.ozelPaket++;
  }
  sonuc.yalnizA = a.dosyalar.size - (sonuc.ayni + sonuc.farkli);
  return sonuc;
}

export function dizinOku(indexYolu) {
  const ham = path.join(ONBELLEK, `index-${process.pid}.raw`);
  try {
    paketAc([[indexYolu, ham]]);
    return dizinCoz(fs.readFileSync(ham));
  } finally { fs.rmSync(ham, { force: true }); }
}

export function dosyalariOku(indexYolu, yollar, dizinBilgi = dizinOku(indexYolu), kokler = [path.dirname(indexYolu)]) {
  const { paketler, dosyalar } = dizinBilgi;
  const paketYolu = (ad) => {
    for (const k of kokler) { const y = path.join(k, `${ad}.bundle.bin`); if (fs.existsSync(y)) return y; }
    throw new Error(`paket dosyası yok: ${ad}.bundle.bin (${kokler.join(" · ")})`);
  };
  const sonuc = new Map(), kayit = new Map();
  for (const y of yollar) {
    const k = dosyalar.get(murmur64a(Buffer.from(y.toLowerCase(), "utf8")));
    if (k) kayit.set(y, k); else sonuc.set(y, null);
  }
  const gerekli = [...new Set([...kayit.values()].map((k) => k[0]))];
  const acik = new Map(gerekli.map((no, i) => [no, path.join(ONBELLEK, `oku-${process.pid}-${i}.raw`)]));
  try {
    if (gerekli.length) paketAc(gerekli.map((no) => [paketYolu(paketler[no]), acik.get(no)]));
    const veri = new Map();
    for (const no of gerekli) {
      if (!fs.existsSync(acik.get(no))) throw new Error(`paket açılamadı: ${paketler[no]}`);
      veri.set(no, fs.readFileSync(acik.get(no)));
    }
    for (const [y, [no, yer, boy]] of kayit) {
      const b = veri.get(no).subarray(yer, yer + boy);
      if (b.length !== boy) throw new Error(`boy tutmadı: ${y}`);
      sonuc.set(y, Buffer.from(b));
    }
  } finally { for (const f of acik.values()) fs.rmSync(f, { force: true }); }
  return sonuc;
}

function dizin() {
  fs.mkdirSync(ONBELLEK, { recursive: true });
  const ham = path.join(ONBELLEK, "index.raw");
  console.log(paketAc([[path.join(BUNDLES, "_.index.bin"), ham]]).trim());
  const d = fs.readFileSync(ham);
  const { paketler, dosyalar, klasorler, yolPaketiYeri: p } = dizinCoz(d);
  const yolPaketi = path.join(ONBELLEK, "yollar.bundle");
  const yolHam = path.join(ONBELLEK, "yollar.raw");
  fs.writeFileSync(yolPaketi, d.subarray(p));
  console.log(paketAc([[yolPaketi, yolHam]]).trim());
  const y = fs.readFileSync(yolHam);
  const fd = fs.openSync(LISTE, "w");
  let tampon = [], bulunan = 0, bulunamayan = 0;
  const bosalt = () => { if (tampon.length) fs.writeSync(fd, tampon.join("")); tampon = []; };
  const kaydet = (b) => {
    const kayit = dosyalar.get(murmur64a(b));
    if (!kayit) { bulunamayan++; return; }
    tampon.push(`${b.toString("utf8")}\t${paketler[kayit[0]]}\t${kayit[1]}\t${kayit[2]}\n`);
    bulunan++;
    if (tampon.length >= 50000) bosalt();
  };
  for (const k of klasorler) {
    let temel = false, gecici = [], q = k.yer;
    while (q - k.yer <= k.boy - 4) {
      const no = y.readInt32LE(q); q += 4;
      if (no === 0) { temel = !temel; if (temel) gecici = []; continue; }
      const son = y.indexOf(0, q);
      const parca = y.subarray(q, son);
      q = son + 1;
      const tam = no - 1 < gecici.length ? Buffer.concat([gecici[no - 1], parca]) : parca;
      if (temel) gecici.push(tam); else kaydet(tam);
    }
  }
  bosalt();
  fs.closeSync(fd);
  console.log(`paket ${paketler.length} · dosya kaydı ${dosyalar.size} · yolu bulunan ${bulunan} · özeti tutmayan yol ${bulunamayan}`);
  console.log(`liste: ${LISTE}`);
  return bulunan / dosyalar.size > 0.9999 ? 0 : 1;
}

function bul(ifade) {
  if (!fs.existsSync(LISTE)) throw new Error(`önce: node tools/paket.mjs dizin (liste yok: ${LISTE})`);
  const r = new RegExp(ifade, "i");
  const d = fs.readFileSync(LISTE);
  const sonuc = [];
  for (let p = 0; p < d.length;) {
    let son = d.indexOf(10, p);
    if (son < 0) son = d.length;
    const sekme = d.indexOf(9, p);
    const yol = d.toString("utf8", p, sekme);
    if (r.test(yol)) {
      const [, paket, yer, boy] = d.toString("utf8", p, son).split("\t");
      sonuc.push({ yol, paket, yer: +yer, boy: +boy });
    }
    p = son + 1;
  }
  return sonuc;
}

function ara(ifade) {
  const bulunan = bul(ifade);
  for (const s of bulunan) console.log(`${s.yol}\t${s.boy}\t${s.paket}`);
  console.log(`── ${bulunan.length} dosya`);
  return bulunan.length ? 0 : 1;
}

function cikar(ifade, hedef) {
  const bulunan = bul(ifade);
  if (!bulunan.length) { console.log("eşleşen dosya yok"); return 1; }
  const paketler = [...new Set(bulunan.map((s) => s.paket))];
  const acik = new Map(paketler.map((b, i) => [b, path.join(ONBELLEK, `acik-${process.pid}-${i}.raw`)]));
  console.log(paketAc(paketler.map((b) => [path.join(BUNDLES, `${b}.bundle.bin`), acik.get(b)])).trim());
  bulunan.sort((a, b) => (a.paket < b.paket ? -1 : a.paket > b.paket ? 1 : a.yer - b.yer));
  let sonPaket = null, ham = null;
  for (const s of bulunan) {
    if (s.paket !== sonPaket) { ham = fs.readFileSync(acik.get(s.paket)); sonPaket = s.paket; }
    const veri = ham.subarray(s.yer, s.yer + s.boy);
    if (veri.length !== s.boy) throw new Error(`boy tutmadı: ${s.yol}`);
    const out = path.join(hedef, s.yol);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, veri);
    console.log(`çıkarıldı: ${s.yol} (${s.boy} bayt)`);
  }
  for (const f of acik.values()) fs.rmSync(f, { force: true });
  console.log(`── ${bulunan.length} dosya · ${paketler.length} paket açıldı · hedef ${hedef}`);
  return 0;
}

function sina() {
  const bos = murmur64a(Buffer.alloc(0)) === 0xF42A94E69CFF42FEn;
  const a = murmur64a(Buffer.from("art/2dart/fonts/a.ttf")), b = murmur64a(Buffer.from("art/2dart/fonts/b.ttf"));
  const sonuc = [["boş yol kök özetini verir", bos], ["farklı yol farklı özet", a !== b]];
  for (const [ad, ok] of sonuc) console.log(`${ok ? "✅" : "❌"} ${ad}`);
  return sonuc.every((x) => x[1]) ? 0 : 1;
}

const anaProgram = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
const [komut, ...arg] = anaProgram ? process.argv.slice(2) : [];
if (anaProgram) try {
  process.exitCode =
    komut === "dizin" ? dizin()
    : komut === "ara" && arg[0] ? ara(arg[0])
    : komut === "cikar" && arg[1] ? cikar(arg[0], path.resolve(arg[1]))
    : komut === "--sina" ? sina()
    : (console.log("kullanım: dizin | ara <ifade> | cikar <ifade> <klasör> | --sina"), 2);
} catch (e) {
  console.error(`⛔ ${e.message}`);
  process.exitCode = 2;
}
