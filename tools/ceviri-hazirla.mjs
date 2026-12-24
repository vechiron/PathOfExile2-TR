#!/usr/bin/env node
// Çevrilecek metinleri tablolardan ve açıklama dosyalarından birim birim çıkarır.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tabloOku, metinSutunlari, sutunMetinleri, tabloKarsilastir, csdBloklari, csdKarsilastir } from "./ceviri-olcum.mjs";

const POE1 = /^(delve|betrayal|harvest|heist|sentinel|leaguestone|primordial|blight|bestiary|incubator|synthesis|archnemesis|pantheon|conqueror|ultimatumwager|uniquemageslegacy|leagueinfo|mobile|kioskmode)/;
const KONUSMA = /textaudio|npctalk|uitalktext|dialogue/;
const MAGAZA = /^(mtx|microtransaction|shoptag|flavourtext|tieredmicrotransactions|hideoutdoodad|endgameplayerhideout|music|battlepass|achievementitemrewards|mysteryboxes|statistictrackingmicrotransaction)/;
const OZELLIK = /^(mods|supportgemfamily|skillgem|buffdefinitions|passive|gemeffects|gemtags|grantedeffectlabels|activeskills|uniquesoulentrapment|ultimatummodifiers|sanctumpersistenteffects|keywordpopups|hellscapepassives|soulcore)/;
export const BOLUMLER = ["ozellik", "arayuz", "konusma", "magaza"];
export const KULLANILMAYAN = /\[UNUSED\]|NOT CURRENTLY USED|\bDISCONTINUED\b|\[DNT/i;
const IC_NOT = /TENCENT|REMOVE LATER|\bTODO\b|\bDNT\b/i;
export const sabitMi = (tablo, metin) => tablo === "commands" && /^[a-z0-9_]+$/i.test(metin);
export const birimNotu = (tablolar) => (tablolar.includes("commands") ? "Sohbet komutu açıklaması: / ile başlayan komut adı İngilizce kalır (ör. /deaths)." : undefined);
export const ornekUygun = (en, tr) => en !== tr && en.length >= 20 && en.length <= 300 && en.split(/\s+/).length >= 3 && !IC_NOT.test(tr) && !KULLANILMAYAN.test(en);
export const esitSec = (l, k) => (l.length <= k ? l : Array.from({ length: k }, (_, i) => l[Math.floor((i * l.length) / k)]));

export function tabloBolumu(ad) {
  if (POE1.test(ad)) return "ayri";
  if (KONUSMA.test(ad)) return "konusma";
  if (MAGAZA.test(ad)) return "magaza";
  if (OZELLIK.test(ad)) return "ozellik";
  return "arayuz";
}
export const csdBolumu = (dosya) => (/^(leaguestone|sentinel|heist|primordial_altar)/.test(dosya) ? "ayri" : "ozellik");

export function varyantlar(ham) {
  const out = [];
  for (const s of ham) {
    const m = s.match(/^\s*(.*?)\s*"((?:[^"\\]|\\.)*)"\s*(.*?)\s*$/);
    if (m) out.push({ kosul: m[1], en: m[2], ek: m[3] });
  }
  return out;
}

const ANAHTAR = /\[([^\]|]+)(?:\|([^\]]*))?\]/g;
const anahtarlar = (s) => new Map([...s.matchAll(ANAHTAR)].map((m) => [m[1], m[2] ?? m[1]]));

export class Sozluk {
  constructor() { this.c = new Map(); }
  ekle(en, tr, kaynak) {
    en = en.trim(); tr = tr.trim();
    if (!en || !tr || en === tr || en.length > 60 || /[{}<>\[\]]/.test(en + tr) || IC_NOT.test(tr)) return;
    const k = en.toLowerCase();
    let g = this.c.get(k);
    if (!g) this.c.set(k, (g = { en, tr: new Map(), kaynak }));
    g.tr.set(tr, (g.tr.get(tr) || 0) + 1);
  }
  ciftten(en, tr, kaynak) {
    const a = anahtarlar(en), b = anahtarlar(tr);
    for (const [k, v] of a) if (b.has(k)) this.ekle(v, b.get(k), "anahtar");
    const sade = (s) => s.replace(ANAHTAR, (_, k, v) => v ?? k);
    const e = sade(en);
    if (e.split(/\s+/).length <= 4 && !/[.!?:]$/.test(e)) this.ekle(e, sade(tr), kaynak);
  }
  satirlar() {
    return [...this.c.values()]
      .map((g) => ({ en: g.en, tr: [...g.tr.entries()].sort((x, y) => y[1] - x[1]).map((x) => x[0]), sayi: [...g.tr.values()].reduce((a, b) => a + b, 0), kaynak: g.kaynak }))
      .sort((x, y) => y.sayi - x.sayi);
  }
  gecenler(metin) {
    const sade = metin.replace(ANAHTAR, (_, k, v) => ` ${k} ${v ?? ""} `);
    const s = sade.toLowerCase().split(/[^a-z0-9'\-]+/).filter(Boolean);
    const bulunan = new Set();
    for (let i = 0; i < s.length; i++)
      for (let n = 1; n <= 4 && i + n <= s.length; n++) {
        const k = s.slice(i, i + n).join(" ");
        if (this.c.has(k)) bulunan.add(k);
      }
    return [...bulunan];
  }
}

export function topla(kok) {
  const B = path.join(kok, "data/balance");
  const oku = (y) => (fs.existsSync(y) ? tabloOku(fs.readFileSync(y)) : null);
  const sozluk = new Sozluk();
  const tabloBirim = new Map();
  const birimler = { ayri: [] };
  for (const b of BOLUMLER) birimler[b] = [];
  const say = { tabloKesin: 0, csdKesin: 0, csdYarim: 0, kullanilmayan: 0, sabit: 0 };
  const ornek = new Map();
  const ornekEkle = (k, en, tr) => { if (!ornekUygun(en, tr)) return; let l = ornek.get(k); if (!l) ornek.set(k, (l = [])); if (l.length < 5000) l.push({ en, tr }); };

  for (const f of fs.readdirSync(path.join(B, "turkish")).filter((f) => f.endsWith(".datc64")).sort()) {
    const ad = f.replace(/\.datc64$/, "");
    const en = oku(path.join(B, f)), tr = oku(path.join(B, "turkish", f)), de = oku(path.join(B, "german", f));
    const k = tabloKarsilastir(en, tr, de, ad);
    if (k.durum !== "tamam") continue;
    for (const c of k.sutunlar) {
      const a = sutunMetinleri(en, c.p), b = sutunMetinleri(tr, c.p);
      for (let r = 0; r < a.length; r++) if (a[r] && b[r] && a[r] !== b[r]) { sozluk.ciftten(a[r], b[r], ad); ornekEkle(ad, a[r], b[r]); }
    }
    const bolum = tabloBolumu(ad);
    if (!tabloBirim.has(bolum)) tabloBirim.set(bolum, new Map());
    const m = tabloBirim.get(bolum);
    for (const e of k.eksik) {
      if (e.sinif !== "kesin" || KULLANILMAYAN.test(e.metin)) { if (e.sinif === "kesin") say.kullanilmayan++; continue; }
      say.tabloKesin++;
      let u = m.get(e.metin);
      if (!u) {
        u = { id: "", tur: "tablo", en: e.metin, yerler: [] };
        m.set(e.metin, u);
        birimler[bolum].push(u);
      }
      u.yerler.push([ad, e.p, e.r]);
    }
  }

  const csdKok = path.join(kok, "data/statdescriptions");
  for (const f of fs.readdirSync(csdKok, { recursive: true }).filter((f) => f.endsWith(".csd")).sort()) {
    const dosya = f.replaceAll("\\", "/");
    const b = fs.readFileSync(path.join(csdKok, f));
    const metin = b[0] === 0xff && b[1] === 0xfe ? b.toString("utf16le") : b.toString("utf8");
    const olc = csdKarsilastir(metin, dosya);
    const kesin = new Set(olc.eksik.filter((e) => e.sinif === "kesin").map((e) => e.kimlik));
    const yarim = new Set(olc.eksik.filter((e) => e.sinif === "yarım").map((e) => e.kimlik));
    for (const blok of csdBloklari(metin)) {
      const v = varyantlar(blok.ingHam);
      if (blok.diller.includes("Turkish")) {
        const t = varyantlar(blok.trHam);
        if (t.length === v.length) for (let i = 0; i < v.length; i++) if (t[i].en !== v[i].en) { sozluk.ciftten(v[i].en, t[i].en, "csd"); ornekEkle("csd:" + dosya, v[i].en, t[i].en); }
      }
      const isKesin = kesin.has(blok.kimlik) && !blok.diller.includes("Turkish");
      const isYarim = yarim.has(blok.kimlik) && blok.diller.includes("Turkish");
      if (!isKesin && !isYarim) continue;
      if (v.some((x) => KULLANILMAYAN.test(x.en))) { say.kullanilmayan++; continue; }
      kesin.delete(blok.kimlik); yarim.delete(blok.kimlik);
      const u = { id: "", tur: "csd", dosya, kimlik: blok.kimlik, satirlar: v };
      if (isYarim) { u.mevcut = varyantlar(blok.trHam).map(({ kosul, en, ek }) => ({ kosul, tr: en, ek })); say.csdYarim++; }
      else say.csdKesin++;
      birimler[csdBolumu(dosya)].push(u);
    }
  }
  for (const [b, l] of Object.entries(birimler)) l.forEach((u, i) => (u.id = `${b}:${i + 1}`));
  for (const b of Object.keys(birimler)) birimler[b] = birimler[b].filter((u) => {
    if (u.tur !== "tablo") return true;
    const kalan = u.yerler.filter((y) => !sabitMi(y[0], u.en));
    say.sabit += u.yerler.length - kalan.length;
    u.yerler = kalan;
    return kalan.length > 0;
  });
  return { birimler, sozluk, say, ornek };
}

const enMetni = (u) => (u.tur === "tablo" ? u.en : u.satirlar.map((s) => s.en).join("\n"));

export function dilimle(liste, adet = 200, karakter = 30000) {
  const out = [];
  let d = [], n = 0;
  for (const u of liste) {
    const k = enMetni(u).length;
    if (d.length && (d.length >= adet || n + k > karakter)) { out.push(d); d = []; n = 0; }
    d.push(u); n += k;
  }
  if (d.length) out.push(d);
  return out;
}

const NOTLAR = [
  "terimler[].sayi: oyunda bu eşlemenin kaç kez görüldüğü. 1 ise zayıf ipucudur (yanlış eşleme olabilir, ör. Oriath → Yol); bağlama uymuyorsa uyma.",
  "ornekler: dilimdeki birimlerle aynı kaynaktan (tablo ya da csd dosyası) oyunun zaten çevirdiği cümleler; kalıp ve üslup için. Oyunun kendi çevirisinde de hata var (ör. \"It's time you joined the rest of the dead!\" → \"Değerli Dominus'un öldü!\"): anlam tutmuyorsa örneğe uyma.",
];
export function dilimOrnekleri(d, ornek, kaynakBasi = 3, toplam = 30) {
  const sayac = new Map();
  for (const u of d) for (const k of u.tur === "csd" ? ["csd:" + u.dosya] : [...new Set(u.yerler.map((y) => y[0]))]) sayac.set(k, (sayac.get(k) || 0) + 1);
  const out = [];
  for (const [k] of [...sayac].sort((x, y) => y[1] - x[1])) {
    for (const c of esitSec(ornek.get(k) || [], kaynakBasi)) { if (out.length >= toplam) return out; out.push({ kaynak: k, ...c }); }
  }
  return out;
}

function sina() {
  let hata = 0;
  const ok = (ad, kosul, ayrinti = "") => { console.log(`${kosul ? "✓" : "✗"} ${ad} ${ayrinti}`); if (!kosul) hata++; };
  ok("bölüm: konuşma", tabloBolumu("npctextaudio") === "konusma");
  ok("bölüm: mağaza", tabloBolumu("mtxtypes") === "magaza");
  ok("bölüm: PoE1 ayrı", tabloBolumu("delvefeatures") === "ayri");
  ok("bölüm: özellik", tabloBolumu("mods") === "ozellik");
  ok("bölüm: arayüz (kalan)", tabloBolumu("clientstrings") === "arayuz");
  const v = varyantlar(['\t\t1|# "{0}% increased [Stun]"', '\t\t#|-1 "{0}% reduced [Stun]" negate 1']);
  ok("csd varyant", v.length === 2 && v[1].kosul === "#|-1" && v[1].ek === "negate 1" && v[0].en === "{0}% increased [Stun]", JSON.stringify(v));
  const s = new Sozluk();
  s.ciftten("{0}% increased [Stun|Stun Buildup]", "%{0} artırılmış [Stun|Sersemletme Birikimi]", "x");
  s.ciftten("Cold Resistance", "Soğuk Direnci", "x");
  s.ciftten("Cold Resistance", "Soğuk Direnci", "x");
  s.ciftten("This is a long sentence that ends.", "Bu uzun bir cümle.", "x");
  const sat = s.satirlar();
  ok("sözlük: anahtar çifti", sat.some((x) => x.en === "Stun Buildup" && x.tr[0] === "Sersemletme Birikimi"));
  ok("sözlük: kısa metin, sayılı", sat.some((x) => x.en === "Cold Resistance" && x.sayi === 2));
  ok("sözlük: cümle terim değil (karşı test)", !sat.some((x) => x.en.startsWith("This is")));
  ok("sözlük: metinde geçen", s.gecenler("Gain 10% Cold Resistance and [Stun|Stun Buildup]").join() === "cold resistance,stun buildup", s.gecenler("Gain 10% Cold Resistance and [Stun|Stun Buildup]").join());
  const d = dilimle([{ tur: "tablo", en: "a".repeat(10) }, { tur: "tablo", en: "b".repeat(10) }, { tur: "tablo", en: "c" }], 200, 15);
  ok("kullanılmayan iç metin", KULLANILMAYAN.test("[UNUSED] Slice") && !KULLANILMAYAN.test("Unused Charges"));
  ok("komut adı çevrilmez", sabitMi("commands", "deaths") && !sabitMi("commands", "/deaths displays how many deaths") && !sabitMi("words", "deaths"));
  ok("komut açıklamasına not", !!birimNotu(["commands"]) && !birimNotu(["words"]));
  s.ciftten("Oriath Mystery Box", "TENCENT-ONLY (REMOVE LATER)", "x");
  ok("sözlük: iç not girmez (karşı test)", !s.satirlar().some((x) => x.en === "Oriath Mystery Box"));
  ok("örnek: cümle uygun, kısa değil", ornekUygun("Gain a bonus to your attacks", "Saldırılarına bonus kazan") && !ornekUygun("Fire", "Ateş"));
  ok("eşit seçim", esitSec([1, 2, 3, 4, 5, 6], 3).join() === "1,3,5", esitSec([1, 2, 3, 4, 5, 6], 3).join());
  const orn = new Map([["words", [{ en: "a b c", tr: "x" }, { en: "d e f", tr: "y" }]], ["csd:x.csd", [{ en: "g h i", tr: "z" }]]]);
  const dor = dilimOrnekleri([{ tur: "tablo", yerler: [["words", 1, 1]] }, { tur: "tablo", yerler: [["words", 1, 2]] }, { tur: "csd", dosya: "x.csd" }], orn, 3, 30);
  ok("dilim örnekleri: kaynak sırası birim sayısına göre", dor.map((x) => x.kaynak).join() === "words,words,csd:x.csd", dor.map((x) => x.kaynak).join());
  ok("dilim: karakter sınırı", d.length === 2 && d[0].length === 1, d.map((x) => x.length).join());
  console.log(hata ? `SINAMA: ${hata} HATA` : "SINAMA: GEÇTİ");
  process.exit(hata ? 1 : 0);
}

function main() {
  const kok = process.argv[2] || "C:/poe2-tr-font/cikarilan";
  const cikti = process.argv[3] || "C:/poe2-tr-font/ceviri";
  const { birimler, sozluk, say, ornek } = topla(kok);
  for (const d of ["girdi", "parca"]) fs.mkdirSync(path.join(cikti, d), { recursive: true });
  const satirlar = sozluk.satirlar();
  const temiz = (x) => String(x).replace(/[\t\r\n]+/g, " ");
  fs.writeFileSync(path.join(cikti, "sozluk.tsv"), "\uFEFFİngilizce\tTürkçe (en sık önce)\tsayı\tkaynak\n" +
    satirlar.map((x) => [x.en, x.tr.slice(0, 3).join(" | "), x.sayi, x.kaynak].map(temiz).join("\t")).join("\n"));
  const sozlukMap = new Map(satirlar.map((x) => [x.en.toLowerCase(), x]));
  fs.writeFileSync(path.join(cikti, "ayri.jsonl"), birimler.ayri.map((u) => JSON.stringify(u)).join("\n"));
  console.log(`tablo kesin eksik hücre ${say.tabloKesin} · komut adı (çevrilmez, atıldı) ${say.sabit} · csd kesin blok ${say.csdKesin} · csd yarım blok ${say.csdYarim} · kullanılmayan (atıldı) ${say.kullanilmayan} · sözlük ${satirlar.length} terim`);
  for (const b of BOLUMLER) {
    const l = birimler[b];
    fs.writeFileSync(path.join(cikti, "girdi", `${b}.jsonl`), l.map((u) => JSON.stringify(u)).join("\n"));
    const adim = Math.max(1, Math.floor(l.length / 200));
    const deneme = dilimle(l.filter((_, i) => i % adim === 0), 200, 30000)[0] || [];
    const dilimler = dilimle(l);
    [...dilimler, deneme].forEach((d, i) => {
      const ad = i === dilimler.length ? "deneme" : String(i + 1).padStart(3, "0");
      const terim = new Set(d.flatMap((u) => sozluk.gecenler(enMetni(u))));
      const terimler = [...terim].map((k) => sozlukMap.get(k)).sort((x, y) => y.sayi - x.sayi).slice(0, 400).map((x) => ({ en: x.en, tr: x.tr.slice(0, 2), sayi: x.sayi }));
      const birim = d.map(({ yerler, ...u }) => {
        const tablolar = yerler ? [...new Set(yerler.map((y) => y[0]))] : undefined;
        const not = tablolar && birimNotu(tablolar);
        return { ...u, ...(tablolar ? { tablolar } : {}), ...(not ? { not } : {}) };
      });
      const ornekler = dilimOrnekleri(d, ornek);
      fs.writeFileSync(path.join(cikti, "parca", `${b}-${ad}.json`), JSON.stringify({ bolum: b, parca: ad, notlar: NOTLAR, terimler, ornekler, birimler: birim }, null, 1));
    });
    const kar = l.reduce((t, u) => t + enMetni(u).length, 0);
    console.log(`${b.padEnd(8)} ${String(l.length).padStart(6)} birim · ${String(dilimler.length).padStart(4)} dilim · ${String(kar).padStart(8)} İngilizce karakter`);
  }
  console.log(`ayrı (PoE1 olabilir, ajana gitmez): ${birimler.ayri.length} birim`);
  console.log(`çıktı: ${cikti}`);
  console.log("BU ARAÇ ŞUNU GÖREMEZ: liste içindeki metinler · metnin oyunda nerede çıktığı · PoE1 ayrımının doğruluğu");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--sina") sina();
  else main();
}
