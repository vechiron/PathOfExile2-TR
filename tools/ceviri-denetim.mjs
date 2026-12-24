#!/usr/bin/env node
// Çevirideki yer tutucuları, etiketleri ve bağlantıları İngilizcesiyle karşılaştırır.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ingilizceSatir } from "./ceviri-olcum.mjs";

const coklu = (s, re) => [...s.matchAll(re)].map((m) => m[0]).sort().join("¦");
const YER = /\{\d*(?::[^}]*)?\}|%\d+%/g;
const ETIKET = /<[^<>{}]+>/g;
const ANAHTAR_AD = /^[A-Za-z0-9_-]+$/;
const anahtarlar = (s) => [...s.matchAll(/\[([^\]|]+)(?:\|[^\]]*)?\]/g)].map((m) => m[1]).filter((k) => ANAHTAR_AD.test(k)).sort().join("¦");
const GERCEK = /\r?\n/g, YAZI = /\\n/g;

export const kollar = (s) => kolAyir(s)?.kol ?? null;
export function kolAyir(s) {
  if (!/^<if:\w+>\{\{/.test(s ?? "") || !s.endsWith("}}")) return null;
  const bas = [], kol = []; let k = s;
  for (let m; (m = /^<(?:if:\w+|elif:\w+|else)>\{\{/.exec(k)); ) {
    bas.push(m[0].slice(0, -2)); k = k.slice(m[0].length);
    const son = /\}\}(?=<(?:elif:\w+|else)>\{\{)/.exec(k);
    const uc = son ? son.index : k.length - 2; kol.push(k.slice(0, uc)); k = k.slice(uc + 2);
  }
  if (k !== "" || bas.length < 2 || bas.at(-1) !== "<else>" || bas.slice(1).some((x) => x.startsWith("<if")) || bas.indexOf("<else>") !== bas.length - 1) return null;
  return kol.some((x) => !x.trim() || /<(?:if:|elif:|else>)/.test(x)) ? null : { bas, kol };
}
export const kolBirlestir = (bas, kol) => bas.map((b, i) => `${b}{{${kol[i]}}}`).join("");
const ISARET = /^<<set:\w+>>/;

export function ciftDenetle(en, tr, { elden = false, csd = false } = {}) {
  const hata = [], uyari = [];
  if (typeof tr !== "string" || !tr.trim()) return { hata: ["boş çeviri"], uyari };
  const kol = /<if:/.test(en) ? null : kollar(tr);
  if (kol) { const d = kol.map((k) => ciftDenetle(en, k, { elden, csd })); return { hata: [...new Set(d.flatMap((x) => x.hata))], uyari: [...new Set(d.flatMap((x) => x.uyari))] }; }
  if (!ISARET.test(en) && ISARET.test(tr)) {
    if (anahtarlar(tr)) return { hata: ["işaretli başlıkta bağlantı (oyunda koşullu satırın başını yineletir)"], uyari };
    return ciftDenetle(en.replace(/\[(?:\w+\|)?([^\]]*)\]/g, "$1"), tr.replace(ISARET, ""), { elden, csd });
  }
  if (coklu(en, YER) !== coklu(tr, YER)) hata.push(`yer tutucu: ${coklu(en, YER) || "-"} ≠ ${coklu(tr, YER) || "-"}`);
  if (coklu(en, ETIKET) !== coklu(tr, ETIKET)) hata.push(`etiket: ${coklu(en, ETIKET) || "-"} ≠ ${coklu(tr, ETIKET) || "-"}`);
  const ac = (s) => (s.match(/\{/g) || []).length;
  const kp = (s) => (s.match(/\}/g) || []).length;
  if (elden && ac(en) !== kp(en) ? ac(tr) !== kp(tr) : ac(en) !== ac(tr)) hata.push(`süslü ayraç: ${ac(en)} ≠ ${ac(tr)}`);
  const an = (s) => (elden ? [...new Set(anahtarlar(s).split("¦"))].join("¦") : anahtarlar(s));
  if (an(en) !== an(tr)) hata.push(`anahtar: ${an(en) || "-"} ≠ ${an(tr) || "-"}`);
  const sat = (s, re) => (s.match(re) || []).length;
  const ka = (s) => sat(s, /\[/g) - (elden && anahtarlar(s) ? anahtarlar(s).split("¦").length : 0);
  if (ka(en) !== ka(tr)) hata.push(`köşeli ayraç: ${ka(en)} ≠ ${ka(tr)}`);
  if (elden && sat(tr, /\[/g) !== sat(tr, /\]/g) && sat(en, /\[/g) === sat(en, /\]/g)) hata.push(`köşeli ayraç kapanmıyor: ${sat(tr, /\[/g)} ≠ ${sat(tr, /\]/g)}`);
  if (elden ? csd && sat(tr, GERCEK) : sat(en, GERCEK) !== sat(tr, GERCEK)) hata.push(`satır sonu: ${sat(en, GERCEK)} ≠ ${sat(tr, GERCEK)}`);
  if (!(elden && csd) && sat(en, YAZI) !== sat(tr, YAZI)) hata.push(`yazıyla \\n: ${sat(en, YAZI)} ≠ ${sat(tr, YAZI)}`);
  if (elden && csd && /(^|[^\\])"/.test(tr)) hata.push("csd: kaçışsız tırnak (dosyada satırı kapatır)");
  const goz = tr.replace(/\[[^\]|]+\|/g, "[").replace(/%\d+%/g, "");
  if (/(\{[^}]*\}|\d)%(?!%)/.test(goz)) hata.push("yüzde: sayı% (Türkçede %sayı)");
  if (ingilizceSatir(goz)) uyari.push("İngilizce kalmış olabilir");
  else if (tr === en && /[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(en)) uyari.push("İngilizceyle aynı");
  if (/^\s|\s$/.test(en) !== /^\s|\s$/.test(tr)) uyari.push("baş/son boşluk farkı");
  return { hata, uyari };
}

export const DENETIM_EN = { "oyun-ozellik:6481": "The five damage types fall into three groups: [Physical], [ElementalDamage|Elemental] and [Chaos].",
  "oyun-arayuz:3155": "<if:possessive>{Spired Greathelm}<else>{Spired Greathelm}",
  "oyun-arayuz:3921": "<if:possessive>{Runeforged Spired Greathelm}<else>{Runeforged Spired Greathelm}",
  "oyun-arayuz:5896": "<if:possessive>{Runemastered Spired Greathelm}<else>{Runemastered Spired Greathelm}",
};

export function denetle(parca, satirlar, { elden = false } = {}) {
  const sonuc = { hata: [], uyari: [], isaretli: 0, birim: parca.birimler.length, cevrilen: 0 };
  const cikti = new Map();
  for (const [i, s] of satirlar.entries()) {
    if (!s.trim()) continue;
    let o;
    try { o = JSON.parse(s); } catch { sonuc.hata.push([`satır ${i + 1}`, "JSON okunamadı"]); continue; }
    if (cikti.has(o.id)) sonuc.hata.push([o.id, "yinelenen id"]);
    cikti.set(o.id, o.tr);
  }
  const bilinen = new Set(parca.birimler.map((u) => u.id));
  for (const id of cikti.keys()) if (!bilinen.has(id)) sonuc.hata.push([id, "girdide olmayan id"]);
  for (const u of parca.birimler) {
    if (!cikti.has(u.id)) { sonuc.hata.push([u.id, "çeviri yok"]); continue; }
    sonuc.cevrilen++;
    const tr = cikti.get(u.id);
    const ciftler = u.tur === "csd"
      ? (Array.isArray(tr) && tr.length === u.satirlar.length ? u.satirlar.map((s, i) => [s.en, tr[i]]) : null)
      : [[(elden && DENETIM_EN[u.id]) || u.en, tr]];
    if (!ciftler) { sonuc.hata.push([u.id, `csd satır sayısı: ${u.satirlar.length} ≠ ${Array.isArray(tr) ? tr.length : "dizi değil"}`]); continue; }
    for (const [en, t] of ciftler) {
      const d = ciftDenetle(en, t, { elden, csd: u.tur === "csd" });
      for (const h of d.hata) sonuc.hata.push([u.id, h, en, t]);
      for (const w of d.uyari) sonuc.uyari.push([u.id, w, en, t]);
      if (typeof t === "string" && /%\{[^}]*\+[^}]*\}/.test(t)) sonuc.isaretli++;
    }
  }
  return sonuc;
}

function sina() {
  let hata = 0;
  const ok = (ad, kosul, ayrinti = "") => { console.log(`${kosul ? "✓" : "✗"} ${ad} ${ayrinti}`); if (!kosul) hata++; };
  const temiz = (en, tr) => { const d = ciftDenetle(en, tr); return !d.hata.length; };
  ok("doğru çeviri geçer", temiz("{0}% increased [Stun] buildup", "%{0} artırılmış [Stun|sersemletme] birikimi"));
  ok("işaretli yüzde geçer (not)", temiz("{0:+d}% to [Resistances|Lightning Resistance]", "[Resistances|Yıldırım Direncine] %{0:+d}"));
  ok("karşı: yer tutucu kaybı", !temiz("{0} to {1} Fire Damage", "{0} Ateş Hasarı"));
  ok("karşı: sayı% yakalanır", !temiz("{0}% increased", "{0}% artırılmış"));
  ok("karşı: anahtar değişmiş", !temiz("[Stun] buildup", "[Sersemletme] birikimi"));
  ok("köşeli ayraçlı düz metin serbest çevrilir", temiz("[invalid item]", "[Geçersiz Eşya]") && temiz("{0} ({1}) [{2} In Storage]", "{0} ({1}) [{2} Depoda]"));
  ok("karşı: düz metin ayracı düşmüş", !temiz("[invalid item]", "Geçersiz Eşya"));
  ok("karşı: düz kelimeye bağlantı eklenmiş", !temiz("Fire Resistance", "[Fire|Ateş] Direnci"));
  ok("karşı: etiket kaybı", !temiz("<white>{Reforge} a Rare item", "Nadir eşyayı {yeniden döv}"));
  ok("%1% yer tutucusu korunur", temiz("Adds %1% to %2% Fire Damage", "%1% ila %2% Ateş Hasarı ekler"));
  ok("karşı: %1% bozulmuş", !temiz("Adds %1% to %2% Fire Damage", "%%1 ila %%2 Ateş Hasarı ekler"));
  ok("yazıyla \\n korunur", temiz("Hit\\nfoo", "Vuruş\\nfoo"));
  ok("karşı: yazıyla \\n yerine gerçek satır sonu", !temiz("Hit\\nfoo", "Vuruş\r\nfoo"));
  ok("karşı: satır sonu kaybı", !temiz("Rewarded!\r\nPress K", "Ödül! K'ye bas"));
  ok("karşı: boş çeviri", !temiz("Hello there", ""));
  const el = (en, tr, csd = false) => !ciftDenetle(en, tr, { elden: true, csd }).hata.length;
  ok("elden: yinelenen bağlantı teke iner, paragraf bölünür", el("[Hit|Hits] and [Hit] {0}", "[Hit|Vuruş] {0}:\n• biri\n• öteki") && !temiz("[Hit|Hits] and [Hit] {0}", "[Hit|Vuruş] {0}"));
  ok("elden: csd'de yazıyla \\n serbest", el("a\\nb {0}", "a b {0}", true));
  ok("elden karşı: csd'de gerçek satır sonu", !el("a {0}", "a\n{0}", true));
  ok("elden karşı: bağlantı türü kaybı · yeni bağlantı", !el("[Hit] [Stun]", "[Hit|vuruş]") && !el("[Hit]", "[Hit|vuruş] [Stun|sersem]"));
  ok("elden karşı: yer tutucu kaybı · etiket kaybı · kapanmayan ayraç", !el("{0} [Hit]", "[Hit|vuruş]") && !el("<b>{a}", "{a}") && !el("[Hit]", "[Hit|vuruş] [Hit|vuruş"));
  ok("elden: İngilizcesi bozuk süslü ayraç · karşı: Türkçesi de kapanmıyor", el("şans@{100%", "şans@%100") && !el("şans@{100%", "şans@%{100"));
  ok("elden karşı: csd'de düz tırnak · tabloda serbest", !el('a', 'a "b"', true) && el('a', 'a "b"'));
  ok("elden karşı: düz ayraç düşmüş · boş", !el("[invalid item] [Hit]", "[Hit|vuruş]") && !el("a", ""));
  const kEn = "{0}% increased [Armour]", kA = "Takıldığı eşyanın [Armour|zırhını] %{0} artırır", kB = "Bu eşyanın [Armour|zırhı] %{0} arttı";
  ok("koşullu satır: iki kol ayrı denetlenir · baştaki işaret sayılmaz", el(kEn, `<if:AD>{{${kA}}}<else>{{${kB}}}`, true) && el("Armour", "<<set:AD>>Zırhlar") && kollar("<if:AD>{{a {0}}}<else>{{{0} b}}").join("|") === "a {0}|{0} b");
  ok("karşı: bir kolda yer tutucu ya da bağlantı eksik", !el(kEn, `<if:AD>{{${kA}}}<else>{{Bu eşyanın [Armour|zırhı] arttı}}`, true) && !el(kEn, `<if:AD>{{%{0} artırır}}<else>{{${kB}}}`, true));
  ok("karşı: tek ayraçlı kol · boş kol · kapanmayan işaret", !el(kEn, `<if:AD>{${kA}}<else>{${kB}}`, true) && !el(kEn, `<if:AD>{{}}<else>{{${kB}}}`, true) && !el("Armour", "<<set:AD>Zırhlar"));
  const uc = `<if:AD>{{${kA}}}<elif:OZ>{{Kullanıldığı eşyanın [Armour|zırhını] %{0} artırır}}<else>{{${kB}}}`;
  ok("üç kollu koşul: her kol ayrı denetlenir · ayır + birleştir aynı metin", el(kEn, uc, true) && kollar(uc).length === 3 && kolBirlestir(kolAyir(uc).bas, kolAyir(uc).kol) === uc && kollar("<if:A>{{a {0}}}<elif:B>{{{0}}}<else>{{{0} b}}").join("|") === "a {0}|{0}|{0} b");
  ok("karşı: orta kolda yer tutucu eksik · else'siz · iç içe · else'den sonra kol", !el(kEn, uc.replace("Kullanıldığı eşyanın [Armour|zırhını] %{0}", "[Armour|zırhını]"), true) && !kollar("<if:A>{{a}}<elif:B>{{b}}") && !kollar("<if:A>{{<if:B>{{x}}<else>{{y}}}}<else>{{z}}") && !kollar("<if:A>{{a}}<else>{{b}}<elif:C>{{c}}"));
  ok("işaretli başlık bağlantısız geçer · karşı: bağlantılı işaretli başlık", el("[MartialWeapon|Martial Weapon]", "<<set:AD>>Savaş Silahı") && !el("[MartialWeapon|Martial Weapon]", "<<set:AD>>[MartialWeapon|Savaş Silahı]"));
  const d = ciftDenetle("You gain {0}% increased damage", "You gain %{0} increased damage");
  ok("uyarı: İngilizce kalmış", d.uyari.includes("İngilizce kalmış olabilir"), JSON.stringify(d));
  const parca = { birimler: [
    { id: "a:1", tur: "tablo", en: "Cold" },
    { id: "a:2", tur: "csd", satirlar: [{ en: "{0}% increased" }, { en: "{0}% reduced" }] },
    { id: "a:3", tur: "tablo", en: "Fire" } ] };
  const s = denetle(parca, ['{"id":"a:1","tr":"Soğuk"}', '{"id":"a:2","tr":["%{0} artırılmış"]}', '{"id":"a:9","tr":"x"}']);
  const h = s.hata.map((x) => x[1]).join(" · ");
  ok("karşı: csd satır sayısı · eksik id · fazla id", /csd satır sayısı/.test(h) && /çeviri yok/.test(h) && /girdide olmayan/.test(h), h);
  const iE = { birimler: [{ id: "oyun-ozellik:6481", tur: "tablo", en: "[Physical], [Fire], [Cold], [Lightning] and [Chaos]" }] }, iD = (tr, elden = true) => denetle(iE, [JSON.stringify({ id: "oyun-ozellik:6481", tr })], { elden }).hata.length;
  ok("bilerek farklı bağlantı (DENETIM_EN) geçer · karşı: eksiği ve elden olmayanı geçmez", !iD("[Physical|a] [ElementalDamage|b] [Chaos|c]") && iD("[Physical|a] [Chaos|c]") && iD("[Physical|a] [ElementalDamage|b] [Chaos|c]", false));
  console.log(hata ? `SINAMA: ${hata} HATA` : "SINAMA: GEÇTİ");
  process.exit(hata ? 1 : 0);
}

function main() {
  const [p, c] = process.argv.slice(2);
  const hepsi = process.argv.includes("--hepsi");
  const parca = JSON.parse(fs.readFileSync(p, "utf8"));
  const s = denetle(parca, fs.readFileSync(c, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/));
  const kes = (x) => (x && x.length > 90 ? x.slice(0, 90) + "…" : x);
  const yaz = (l, n) => { for (const [id, ne, en, tr] of l.slice(0, n)) console.log(`  ${id} · ${ne}${en ? `\n      en: ${JSON.stringify(kes(en))}\n      tr: ${JSON.stringify(kes(tr))}` : ""}`); if (l.length > n) console.log(`  … ${l.length - n} tane daha (--hepsi)`); };
  console.log(`${path.basename(p)} ↔ ${path.basename(c)}: ${s.cevrilen}/${s.birim} birim çevrilmiş · HATA ${s.hata.length} · uyarı ${s.uyari.length} · "%{0:+d}" ${s.isaretli} satır (yazımda düzelecek)`);
  if (s.hata.length) { console.log("HATALAR:"); yaz(s.hata, hepsi ? 1e9 : 30); }
  if (s.uyari.length) { console.log("UYARILAR:"); yaz(s.uyari, hepsi ? 1e9 : 15); }
  console.log("BU DENETİM ŞUNU GÖREMEZ: anlam doğruluğu · terim tutarlılığı · akıcılık · yer tutucunun cümledeki yeri");
  console.log(s.hata.length ? "HÜKÜM: HATALI" : "HÜKÜM: BİÇİM TEMİZ");
  process.exit(s.hata.length ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--sina") sina();
  else main();
}
