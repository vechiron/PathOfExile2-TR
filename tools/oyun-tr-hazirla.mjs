#!/usr/bin/env node
// Oyunun kendi Türkçe metinlerini İngilizcesiyle yan yana çıkarır.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tabloOku, sutunMetinleri, tabloKarsilastir, csdBloklari, csdKarsilastir, sonIsaretli } from "./ceviri-olcum.mjs";
import { tabloBolumu, csdBolumu, varyantlar, KULLANILMAYAN, BOLUMLER } from "./ceviri-hazirla.mjs";
import { denetle } from "./ceviri-denetim.mjs";
import { csdYaz, YUZDE } from "./ceviri-yaz.mjs";

const IC_NOT = /TENCENT|REMOVE LATER|\bTODO\b|\bDNT\b/i;

export function tabloCiftleri(en, tr, ad) {
  const k = tabloKarsilastir(en, tr, null, ad);
  if (k.durum !== "tamam") return [];
  const out = [];
  for (const c of k.sutunlar) {
    const a = sutunMetinleri(en, c.p), b = sutunMetinleri(tr, c.p), son = sonIsaretli(en, c.p);
    for (let r = 0; r < a.length; r++) {
      if (!a[r] || !b[r] || a[r] === b[r]) continue;
      if (KULLANILMAYAN.test(a[r]) || IC_NOT.test(b[r])) continue;
      out.push({ en: a[r], tr: b[r], p: c.p, r, son });
    }
  }
  return out;
}

export function csdCiftleri(metin, dosya = "") {
  const out = [];
  let uyumsuz = 0, yarimSay = 0;
  const yarim = new Set(csdKarsilastir(metin, dosya).eksik.filter((e) => e.sinif === "yarım").map((e) => e.kimlik));
  for (const blok of csdBloklari(metin)) {
    if (!blok.diller.includes("Turkish")) continue;
    if (yarim.has(blok.kimlik)) { yarimSay++; continue; }
    const v = varyantlar(blok.ingHam), t = varyantlar(blok.trHam);
    if (t.length !== v.length) { uyumsuz++; continue; }
    if (!v.some((x, i) => x.en !== t[i].en)) continue;
    if (v.some((x) => KULLANILMAYAN.test(x.en))) continue;
    out.push({ kimlik: blok.kimlik, satirlar: v, tr: t.map((x) => x.en) });
  }
  return { bloklar: out, uyumsuz, yarim: yarimSay };
}

export function aktarSec(birimler, eski, duzeltme, csdOku, { bicimDenetimi = true, elden = new Set() } = {}) {
  const byId = new Map(birimler.map((u) => [u.id, u]));
  const girdi = [], cikti = [], hata = [], kullanilan = new Map();
  let ayni = 0, yuzde = 0;
  const js = JSON.stringify;
  const isler = [...duzeltme];
  for (const u of birimler) if (u.tur === "csd" && !duzeltme.has(u.id) && eski.get(u.id)?.some((t) => YUZDE.test(t))) isler.push([u.id, eski.get(u.id), true]);
  for (const [id, tr, yalnizYuzde] of isler) {
    const u = byId.get(id);
    if (!u) { hata.push(`girdide yok: ${id}`); continue; }
    if (yalnizYuzde) yuzde++;
    else if (js(tr) === js(eski.get(id))) { if (u.tur !== "csd" || !tr.some((t) => YUZDE.test(t))) { ayni++; continue; } yuzde++; }
    const g = { elden: elden.has(id) };
    const d = !bicimDenetimi || js(tr) === js(eski.get(id)) ? [] : denetle({ birimler: [u] }, [js({ id, tr })], g).hata;
    if (d.length) {
      const e = eski.get(id);
      const ref = u.tur === "csd" ? { ...u, satirlar: u.satirlar.map((v, i) => ({ ...v, en: e?.[i] ?? "" })) } : { ...u, en: e ?? "" };
      const d2 = e === undefined ? d : denetle({ birimler: [ref] }, [js({ id, tr })], g).hata;
      if (d2.length) { hata.push(`biçim: ${id} ${d[0].join(" ")} · oyunun Türkçesine göre: ${d2[0].join(" ")}`); continue; }
    }
    if (u.tur === "csd") {
      const bl = csdOku(u.dosya);
      if (!kullanilan.has(u.dosya)) kullanilan.set(u.dosya, new Set());
      const k = kullanilan.get(u.dosya);
      const j = bl.findIndex((x, i) => !k.has(i) && x.kimlik === u.kimlik && x.diller.includes("Turkish")
        && js(varyantlar(x.ingHam)) === js(u.satirlar) && js(varyantlar(x.trHam).map((v) => v.en)) === js(eski.get(id)));
      if (j < 0) { hata.push(`blok bulunamadı: ${id} ${u.kimlik}`); continue; }
      const t = varyantlar(bl[j].trHam);
      if (t.some((v, i) => v.kosul !== u.satirlar[i].kosul || v.ek !== u.satirlar[i].ek)) { hata.push(`Türkçe koşul/ek İngilizceden farklı: ${id}`); continue; }
      k.add(j);
      girdi.push({ ...u, mevcut: eski.get(id), blok: j });
    } else girdi.push(u);
    cikti.push({ id, tr });
  }
  return { girdi, cikti, hata, ayni, yuzde };
}

export function ekeBirak(girdi, ek) {
  const k = new Set(ek.filter((u) => u.yerler).flatMap((u) => u.yerler.map((y) => y.join(":"))));
  return girdi.map((u) => (u.yerler?.some((y) => k.has(y.join(":"))) ? { ...u, yerler: u.yerler.filter((y) => !k.has(y.join(":"))) } : u)).filter((u) => !u.yerler || u.yerler.length);
}

function aktar(oyunKok, anaKok, cikarilan) {
  const jsonl = (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8").split(/\r?\n/).filter((x) => x.trim()).map((x) => JSON.parse(x)) : []);
  const birimler = [], eski = new Map();
  for (const bol of BOLUMLER) {
    birimler.push(...jsonl(path.join(oyunKok, "girdi", bol + ".jsonl")));
    for (const o of jsonl(path.join(oyunKok, "cikti/birlesik", bol + ".jsonl"))) eski.set(o.id, o.tr);
  }
  const gD = path.join(oyunKok, "cikti/gozden");
  const dosyalar = fs.existsSync(gD) ? fs.readdirSync(gD).filter((x) => /^[a-z]+-\d{3}\.jsonl$/.test(x)).sort() : [];
  const duzeltme = new Map(), elden = new Set();
  for (const f of dosyalar) for (const o of jsonl(path.join(gD, f))) { duzeltme.set(o.id, o.tr); if (f.startsWith("zsatir-")) elden.add(o.id); else elden.delete(o.id); }
  const onbellek = new Map();
  const csdOku = (dosya) => {
    if (!onbellek.has(dosya)) {
      const b = fs.readFileSync(path.join(cikarilan, "data/statdescriptions", dosya));
      onbellek.set(dosya, csdBloklari(b[0] === 0xff && b[1] === 0xfe ? b.toString("utf16le") : b.toString("utf8")));
    }
    return onbellek.get(dosya);
  };
  const r = aktarSec(birimler, eski, duzeltme, csdOku, { elden });
  r.girdi = ekeBirak(r.girdi, jsonl(path.join(anaKok, "girdi/ek.jsonl")));
  const kalan = new Set(r.girdi.map((u) => u.id));
  r.cikti = r.cikti.filter((o) => kalan.has(o.id));
  for (const d of ["girdi", "cikti/birlesik"]) fs.mkdirSync(path.join(anaKok, d), { recursive: true });
  const yaz = (p, l) => fs.writeFileSync(p, l.map((x) => JSON.stringify(x)).join("\n") + (l.length ? "\n" : ""));
  yaz(path.join(anaKok, "girdi/oyun.jsonl"), r.girdi);
  yaz(path.join(anaKok, "cikti/birlesik/oyun.jsonl"), r.cikti);
  const csdSay = r.girdi.filter((u) => u.tur === "csd").length;
  console.log(`düzeltme dosyası ${dosyalar.length} · kabul edilen birim ${duzeltme.size} · değişmeyen ${r.ayni} · aktarılan ${r.cikti.length} (tablo ${r.cikti.length - csdSay} · csd ${csdSay}; yalnız yüzde kalıbı için ${r.yuzde})`);
  console.log(`çıktı: ${path.join(anaKok, "girdi/oyun.jsonl")} + cikti/birlesik/oyun.jsonl; sıradaki: node tools/ceviri-yaz.mjs`);
  for (const h of r.hata.slice(0, 20)) console.log("  ✗ " + h);
  if (r.hata.length > 20) console.log(`  … ${r.hata.length - 20} birim daha`);
  console.log("BU ARAÇ ŞUNU GÖREMEZ: düzeltmenin anlamca doğruluğu (hakemin işi) · aynı kimlik+İngilizce+Türkçe iki blokta geçerse yalnızca birinin düzeltilmesi");
  console.log(r.hata.length ? `HÜKÜM: SORUNLU (${r.hata.length} birim aktarılmadı)` : "HÜKÜM: TEMİZ");
  process.exitCode = r.hata.length ? 1 : 0;
}

function main(cikarilan, kok) {
  const B = path.join(cikarilan, "data/balance");
  const oku = (y) => (fs.existsSync(y) ? tabloOku(fs.readFileSync(y)) : null);
  const birimler = Object.fromEntries(BOLUMLER.map((b) => [b, []]));
  const ceviri = Object.fromEntries(BOLUMLER.map((b) => [b, []]));
  const anahtar = Object.fromEntries(BOLUMLER.map((b) => [b, new Map()]));
  let hucre = 0, ayri = 0, sonHucre = 0;
  const sonra = [];
  const tabloEkle = (bol, ad, c) => {
      hucre++;
      const k = c.en + "\u0000" + c.tr;
      let u = anahtar[bol].get(k);
      if (!u) {
        u = { id: `oyun-${bol}:${birimler[bol].length + 1}`, tur: "tablo", en: c.en, yerler: [], oyun: true };
        anahtar[bol].set(k, u); birimler[bol].push(u); ceviri[bol].push({ id: u.id, tr: c.tr });
      }
      u.yerler.push([ad, c.p, c.r]);
  };
  for (const f of fs.readdirSync(path.join(B, "turkish")).filter((x) => x.endsWith(".datc64")).sort()) {
    const ad = f.replace(/\.datc64$/, "");
    const bol = tabloBolumu(ad);
    const ciftler = tabloCiftleri(oku(path.join(B, f)), oku(path.join(B, "turkish", f)), ad);
    if (bol === "ayri") { ayri += ciftler.length; continue; }
    for (const c of ciftler) if (c.son) sonra.push([bol, ad, c]); else tabloEkle(bol, ad, c);
  }
  let blok = 0, uyumsuz = 0, yarimAtla = 0;
  const csdKok = path.join(cikarilan, "data/statdescriptions");
  for (const f of fs.readdirSync(csdKok, { recursive: true }).filter((x) => x.endsWith(".csd")).sort()) {
    const dosya = f.replaceAll("\\", "/");
    const bol = csdBolumu(dosya);
    if (bol === "ayri") continue;
    const b = fs.readFileSync(path.join(csdKok, f));
    const metin = b[0] === 0xff && b[1] === 0xfe ? b.toString("utf16le") : b.toString("utf8");
    const s = csdCiftleri(metin, dosya);
    uyumsuz += s.uyumsuz; yarimAtla += s.yarim;
    for (const x of s.bloklar) {
      blok++;
      const id = `oyun-${bol}:${birimler[bol].length + 1}`;
      birimler[bol].push({ id, tur: "csd", dosya, kimlik: x.kimlik, satirlar: x.satirlar, oyun: true });
      ceviri[bol].push({ id, tr: x.tr });
    }
  }
  for (const [bol, ad, c] of sonra) { sonHucre++; tabloEkle(bol, ad, c); }
  for (const d of ["girdi", "cikti/birlesik"]) fs.mkdirSync(path.join(kok, d), { recursive: true });
  fs.copyFileSync("C:/poe2-tr-font/ceviri/sozluk.tsv", path.join(kok, "sozluk.tsv"));
  const yaz = (p, l) => fs.writeFileSync(p, l.map((x) => JSON.stringify(x)).join("\n") + (l.length ? "\n" : ""));
  for (const bol of BOLUMLER) {
    yaz(path.join(kok, "girdi", bol + ".jsonl"), birimler[bol]);
    yaz(path.join(kok, "cikti/birlesik", bol + ".jsonl"), ceviri[bol]);
    const satir = birimler[bol].reduce((a, u) => a + (u.tur === "csd" ? u.satirlar.length : 1), 0);
    const harf = birimler[bol].reduce((a, u) => a + (u.tur === "csd" ? u.satirlar.reduce((t, s) => t + s.en.length, 0) : u.en.length), 0);
    console.log(`${bol.padEnd(8)} ${String(birimler[bol].length).padStart(6)} birim · ${String(satir).padStart(6)} satır · ${String(harf).padStart(8)} İngilizce harf`);
  }
  console.log(`tablo: ${hucre} çevrili hücre (dosya sonu işaretli sütunlardan ${sonHucre}; PoE1 tablolarındaki ${ayri} atlandı) · csd: ${blok} Turkish blok (varyant sayısı uyuşmayan ${uyumsuz} · yarım, ana çeviride olan ${yarimAtla} atlandı)`);
  console.log(`çıktı: ${kok}; sıradaki: node tools/ceviri-gozden.mjs paketle ${kok.replace(/\\/g, "/")}`);
  console.log("BU ARAÇ ŞUNU GÖREMEZ: metnin oyunda görülüp görülmediği · liste içindeki metinler");
}

function sina() {
  let hata = 0;
  const ok = (ad, k, ek = "") => { console.log(`${k ? "✓" : "✗"} ${ad} ${ek}`); if (!k) hata++; };
  const csd = [
    "description", "\t1 a_stat", "\t2", '\t\t1|# "{0}% increased [Stun]"', '\t\t#|-1 "{0}% reduced [Stun]" negate 1',
    '\tlang "Turkish"', "\t2", '\t\t1|# "%{0} artmış [Stun|sersemletme]"', '\t\t#|-1 "%{0} azalmış [Stun|sersemletme]" negate 1',
    "description", "\t1 b_stat", "\t1", '\t\t# "Same"', '\tlang "Turkish"', "\t1", '\t\t# "Same"',
    "description", "\t1 d_stat", "\t2", '\t\t1|# "{0}% increased Fire damage taken"', '\t\t#|-1 "You take reduced Fire damage from enemies"', '\tlang "Turkish"', "\t2", '\t\t1|# "Alınan ateş hasarı %{0} artar"', '\t\t#|-1 "You take reduced Fire damage from enemies"',
    "description", "\t1 c_stat", "\t1", '\t\t# "One"', '\tlang "Turkish"', "\t2", '\t\t1 "Bir"', '\t\t2 "İki"',
  ].join("\n");
  const s = csdCiftleri(csd);
  ok("csd: çevrili blok girer, aynısı ve varyant sayısı uyuşmayan girmez (karşı test)",
    s.bloklar.length === 1 && s.bloklar[0].kimlik === "a_stat" && s.bloklar[0].tr[1] === "%{0} azalmış [Stun|sersemletme]" && s.uyumsuz === 1, JSON.stringify(s));
  ok("csd: yarım blok (Türkçede İngilizce satır) girmez (karşı test)", s.yarim === 1 && !s.bloklar.some((x) => x.kimlik === "d_stat"), JSON.stringify({ yarim: s.yarim }));

  const ciftCsd = [
    "description", "\t1 e_stat", "\t1", '\t\t# "Fire"', '\tlang "Turkish"', "\t1", '\t\t# "Atesh"', '\tlang "German"', "\t1", '\t\t# "Feuer"',
    "description", "\t1 e_stat", "\t1", '\t\t# "Fire"', '\tlang "Turkish"', "\t1", '\t\t# "Ateş"',
  ].join("\r\n") + "\r\n";
  const v = [{ kosul: "#", en: "Fire", ek: "" }];
  const ab = [
    { id: "oyun-ozellik:1", tur: "csd", dosya: "x.csd", kimlik: "e_stat", satirlar: v, oyun: true },
    { id: "oyun-ozellik:2", tur: "csd", dosya: "x.csd", kimlik: "e_stat", satirlar: v, oyun: true },
    { id: "oyun-arayuz:1", tur: "tablo", en: "Close", yerler: [["t", 0, 0]], oyun: true },
    { id: "oyun-arayuz:2", tur: "tablo", en: "{0} Life", yerler: [["t", 0, 1]], oyun: true },
    { id: "oyun-arayuz:3", tur: "tablo", en: "Golden Caligae", yerler: [["t", 0, 2]], oyun: true },
  ];
  const eskiTr = new Map([["oyun-ozellik:1", ["Atesh"]], ["oyun-ozellik:2", ["Ateş"]], ["oyun-arayuz:1", "Kapat"], ["oyun-arayuz:2", "{0} Can"], ["oyun-arayuz:3", "<if:possessive>{Altın Sandaleti}<else>{Altın Sandalet}"]]);
  const duz = new Map([["oyun-ozellik:1", ["Ateş"]], ["oyun-ozellik:2", ["Ateş"]], ["oyun-arayuz:1", "Kapa"], ["oyun-arayuz:2", "Can"], ["oyun-arayuz:3", "<if:possessive>{Altın Çarığı}<else>{Altın Çarık}"]]);
  const a = aktarSec(ab, eskiTr, duz, () => csdBloklari(ciftCsd));
  ok("aktar: değişen csd + tablo girer, değişmeyen girmez", a.cikti.map((x) => x.id).join() === "oyun-ozellik:1,oyun-arayuz:1,oyun-arayuz:3" && a.ayni === 1, JSON.stringify(a.cikti));
  ok("aktar: Türkçesi eşleşen blok (ilk) hedeflenir, mevcut konur", a.girdi[0].blok === 0 && a.girdi[0].mevcut[0] === "Atesh");
  ok("aktar: oyunun kendi iyelik etiketini koruyan düzeltme geçer (İngilizcede etiket yok)", a.cikti.some((x) => x.id === "oyun-arayuz:3"));
  ok("aktar karşı test: yer tutucusu düşen düzeltme reddedilir", a.hata.length === 1 && a.hata[0].includes("oyun-arayuz:2"), JSON.stringify(a.hata));
  const y = csdYaz(ciftCsd, a.girdi.filter((u) => u.tur === "csd").map((u, i) => ({ ...u, tr: a.cikti[i].tr })));
  const yb = csdBloklari(y.metin);
  ok("aktar → ceviri-yaz: ilk bloğun Türkçesi değişti, Almanca ve ikinci blok aynı",
    y.hata.length === 0 && yb[0].turkce[0] === "Ateş" && yb[0].diller.join() === "Turkish,German" && yb[1].turkce[0] === "Ateş" && y.metin.endsWith('\tlang "Turkish"\r\n\t1\r\n\t\t# "Ateş"\r\n'), JSON.stringify(y));
  const eu = [{ id: "oyun-arayuz:1", tur: "tablo", en: "[Hit] a [Hit]", yerler: [] }], ez = new Map([["oyun-arayuz:1", "[Hit|x] a [Hit|x]"]]), ed = new Map([["oyun-arayuz:1", "[Hit|vuruş] a"]]);
  ok("aktar: elden yazılan satırda teke inen bağlantı geçer · karşı: elden değilse reddedilir", aktarSec(eu, ez, ed, null, { elden: new Set(["oyun-arayuz:1"]) }).cikti.length === 1 && aktarSec(eu, ez, ed, null).hata.length === 1);
  const eb = ekeBirak([{ id: "a", yerler: [["words", 48, 1], ["f", 68, 2]] }, { id: "b", yerler: [["words", 48, 3]] }, { id: "c", tur: "csd" }, { id: "d", yerler: [["words", 48, 9]] }], [{ yerler: [["words", 48, 1], ["words", 48, 3]] }, { tur: "csd" }]);
  ok("ek birimin hücresini ortak birim bırakır, boşalan düşer, ötekiler kalır", JSON.stringify(eb.map((u) => [u.id, u.yerler?.length])) === '[["a",1],["c",null],["d",1]]', JSON.stringify(eb));
  const ikinci = aktarSec(ab, eskiTr, new Map([["oyun-ozellik:2", ["Ateşi"]]]), () => csdBloklari(ciftCsd));
  ok("aktar: ikinci kopyanın düzeltmesi ikinci bloğa gider (karşı test: Türkçe eşleşmesi)", ikinci.girdi[0]?.blok === 1, JSON.stringify(ikinci));
  const farkli = ciftCsd.replace('\tlang "Turkish"\r\n\t1\r\n\t\t# "Atesh"', '\tlang "Turkish"\r\n\t1\r\n\t\t1 "Atesh"');
  ok("aktar karşı test: Türkçe koşulu İngilizceden farklı blok reddedilir", aktarSec(ab, new Map([["oyun-ozellik:1", ["Atesh"]]]), new Map([["oyun-ozellik:1", ["Ateş"]]]), () => csdBloklari(farkli)).hata.length === 1);
  const yCsd = ["description", "\t1 r_stat", "\t1", '\t\t# "{0:+d}% to Fire Resistance"', '\tlang "Turkish"', "\t1", '\t\t# "Ateş direncine %{0:+d}"', '\tlang "German"', "\t1", '\t\t# "x"'].join("\r\n") + "\r\n" + ciftCsd;
  const yb2 = [{ id: "oyun-ozellik:9", tur: "csd", dosya: "x.csd", kimlik: "r_stat", satirlar: [{ kosul: "#", en: "{0:+d}% to Fire Resistance", ek: "" }], oyun: true }, ab[0]];
  const ya = aktarSec(yb2, new Map([["oyun-ozellik:9", ["Ateş direncine %{0:+d}"]], ["oyun-ozellik:1", ["Atesh"]]]), new Map(), () => csdBloklari(yCsd));
  ok("aktar: yüzde kalıplı düzeltmesiz blok girer, kalıpsız girmez", ya.cikti.map((x) => x.id).join() === "oyun-ozellik:9" && ya.yuzde === 1 && ya.girdi[0].blok === 0 && ya.hata.length === 0, JSON.stringify(ya));
  const yy = csdYaz(yCsd, ya.girdi.map((u, i) => ({ ...u, tr: ya.cikti[i].tr })));
  ok("aktar → ceviri-yaz: oyunun yüzde satırı bölünür, Almanca kalır", yy.hata.length === 0 && csdBloklari(yy.metin)[0].diller.join() === "Turkish,German"
    && yy.metin.includes('\tlang "Turkish"\r\n\t2\r\n\t\t0|# "Ateş direncine +%{0}"\r\n\t\t#|-1 "Ateş direncine -%{0}" negate 1\r\n\tlang "German"'), JSON.stringify(yy.metin));
  console.log(hata ? `SINAMA: ${hata} HATA` : "SINAMA: GEÇTİ");
  process.exit(hata ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--sina") sina();
  else if (process.argv[2] === "aktar") aktar(process.argv[3] || "C:/poe2-tr-font/oyun-gozden", process.argv[4] || "C:/poe2-tr-font/ceviri", process.argv[5] || "C:/poe2-tr-font/cikarilan");
  else main(process.argv[2] || "C:/poe2-tr-font/cikarilan", process.argv[3] || "C:/poe2-tr-font/oyun-gozden");
}
