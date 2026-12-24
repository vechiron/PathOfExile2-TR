#!/usr/bin/env node
// Oyunun tablo ve açıklama dosyalarını okur, çevrilmemiş metinleri ölçer.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BB = Buffer.alloc(8, 0xbb);

export function tabloOku(buf) {
  if (!buf || buf.length < 12) return null;
  const satir = buf.readUInt32LE(0);
  const isaret = buf.indexOf(BB, 4);
  if (isaret < 0) return null;
  const genislik = satir ? (isaret - 4) / satir : 0;
  if (!Number.isInteger(genislik)) return null;
  return { buf, satir, genislik, veri: isaret, veriBoy: buf.length - isaret };
}

function metinOku(t, konum) {
  let i = t.veri + konum;
  const son = t.buf.length - 1;
  const parca = [];
  while (i < son) {
    const c = t.buf.readUInt16LE(i);
    if (c === 0) return String.fromCharCode(...parca);
    if (c < 0x20 && c !== 9 && c !== 10 && c !== 13) return null;
    parca.push(c);
    i += 2;
    if (parca.length > 60000) return null;
  }
  return null;
}

export function sutunMetinleri(t, p) {
  const out = [];
  let dolu = 0;
  const son = BigInt(t.veriBoy);
  for (let r = 0; r < t.satir; r++) {
    const v = t.buf.readBigUInt64LE(4 + r * t.genislik + p);
    if (v === son) { out.push(""); continue; }
    if (v < 8n || v >= BigInt(t.veriBoy - 1)) return null;
    const k = Number(v);
    if (k % 2 !== 0) return null;
    if (k > 8 && t.buf.readUInt16LE(t.veri + k - 2) !== 0) return null;
    const s = metinOku(t, k);
    if (s === null) return null;
    if (s.length) dolu++;
    out.push(s);
  }
  return dolu ? out : null;
}

export function sonIsaretli(t, p) {
  const son = BigInt(t.veriBoy);
  for (let r = 0; r < t.satir; r++) if (t.buf.readBigUInt64LE(4 + r * t.genislik + p) === son) return true;
  return false;
}

export function metinSutunlari(t) {
  const bulunan = [];
  for (let p = 0; t.satir && p + 8 <= t.genislik; p++) {
    if (bulunan.length && p < bulunan[bulunan.length - 1] + 8) continue;
    if (sutunMetinleri(t, p)) bulunan.push(p);
  }
  return bulunan;
}

const HARF = /[A-Za-z]{3,}/;
const KIMLIK = /^[^ ]*[\/_][^ ]*$/;
const ICMETIN = /\[DNT|TENCENT|^Placeholder|^Coming soon$|^Test/i;

const olculur = (s) => s && HARF.test(s) && !KIMLIK.test(s) && !ICMETIN.test(s);

export function tabloKarsilastir(en, tr, de, ad) {
  const sonuc = { ad, durum: "tamam", sutunlar: [], eksik: [], bicim: [] };
  if (!en || !tr) return { ...sonuc, durum: "okunamadı" };
  const ayniBicim = (x) => x && x.satir === en.satir && x.genislik === en.genislik;
  if (!ayniBicim(tr)) return { ...sonuc, durum: `biçim farklı (en ${en.satir}×${en.genislik}, tr ${tr.satir}×${tr.genislik})` };
  if (de && !ayniBicim(de)) de = null;
  for (const p of metinSutunlari(en)) {
    const a = sutunMetinleri(en, p), b = sutunMetinleri(tr, p), g = de ? sutunMetinleri(de, p) : null;
    if (!b) continue;
    const c = { p, cevrili: 0, kesin: 0, belirsiz: 0 };
    const satirlar = [];
    for (let r = 0; r < a.length; r++) {
      if (!olculur(a[r])) continue;
      if (b[r] !== a[r]) {
        c.cevrili++;
        const k = bicimHatasi(b[r]);
        if (k) sonuc.bicim.push({ kural: k, p, r, metin: b[r] });
        continue;
      }
      const sinif = g && g[r] !== a[r] ? "kesin" : "belirsiz";
      c[sinif]++;
      satirlar.push({ p, r, sinif, metin: a[r] });
    }
    if (!c.cevrili && !c.kesin) continue;
    sonuc.sutunlar.push(c);
    sonuc.eksik.push(...satirlar);
  }
  return sonuc;
}

const TR_HARF = /[çğıöşüÇĞİÖŞÜâ]/;
const ING_SOZ = /\b(reduced|increased|more|less|the|of|to|with|and|chance|your|you|per|for|while|on|is|are|have|has|deal|deals|gain)\b/i;
export const ingilizceSatir = (s) => !!s && !TR_HARF.test(s) && ING_SOZ.test(s.replace(/\[[^\]|]*\|/g, "["));

export function bicimHatasi(s) {
  if (!s || ICMETIN.test(s)) return null;
  if (/%\{[^}]*\+[^}]*\}|%\+\d/.test(s)) return "%+sayı";
  if (/(\{[^}]*\}|\d)%(?!%)/.test(s)) return "sayı%";
  return null;
}

export function csdBloklari(metin) {
  const bloklar = [];
  const satirlar = metin.replace(/^\uFEFF/, "").split(/\r?\n/);
  let b = null;
  for (const s of satirlar) {
    if (/^(description|no_description|include)\b/.test(s)) {
      b = s.startsWith("description") ? { satirlar: [] } : null;
      if (b) bloklar.push(b);
      continue;
    }
    if (b) b.satirlar.push(s);
  }
  return bloklar.map((x) => {
    const diller = [...x.satirlar.join("\n").matchAll(/^\s*lang "([^"]+)"/gm)].map((m) => m[1]);
    const ilkLang = x.satirlar.findIndex((s) => /^\s*lang "/.test(s));
    const ing = ilkLang < 0 ? x.satirlar : x.satirlar.slice(0, ilkLang);
    const kimlik = (ing.find((s) => /^\s*\d+ \S/.test(s)) || "").trim().replace(/^\d+ /, "");
    const tirnak = (l) => l.map((s) => s.match(/"((?:[^"\\]|\\.)*)"/)).filter(Boolean).map((m) => m[1]);
    const metinler = tirnak(ing);
    const trBas = x.satirlar.findIndex((s) => /^\s*lang "Turkish"/.test(s));
    const trSon = trBas < 0 ? -1 : x.satirlar.findIndex((s, i) => i > trBas && /^\s*lang "/.test(s));
    const turkce = trBas < 0 ? [] : tirnak(x.satirlar.slice(trBas + 1, trSon < 0 ? undefined : trSon));
    const trHam = trBas < 0 ? [] : x.satirlar.slice(trBas + 1, trSon < 0 ? undefined : trSon);
    return { kimlik, diller, metinler, turkce, ingHam: ing, trHam };
  });
}

export function csdKarsilastir(metin, ad) {
  const s = { ad, cevrili: 0, kesin: 0, belirsiz: 0, yarim: 0, eksik: [], bicim: [] };
  for (const b of csdBloklari(metin)) {
    if (!b.metinler.some((m) => HARF.test(m))) continue;
    if (b.diller.includes("Turkish")) {
      s.cevrili++;
      for (const t of b.turkce) {
        if (ingilizceSatir(t) && !ICMETIN.test(t)) { s.yarim++; s.eksik.push({ sinif: "yarım", kimlik: b.kimlik, metin: t }); continue; }
        const k = !b.metinler.includes(t) && bicimHatasi(t);
        if (k) s.bicim.push({ kural: k, kimlik: b.kimlik, metin: t });
      }
      continue;
    }
    const sinif = b.diller.length ? "kesin" : "belirsiz";
    s[sinif]++;
    s.eksik.push({ sinif, kimlik: b.kimlik, metin: b.metinler[0] });
  }
  return s;
}

function sina() {
  let iyi = true;
  const bak = (ad, kosul, ayrinti) => { console.log(`${kosul ? "✓" : "✗"} ${ad}${ayrinti ? ": " + ayrinti : ""}`); iyi &&= kosul; };
  const yap = (metinler, kimlikler) => {
    const veri = [Buffer.from(BB)];
    let konum = 8;
    const konumlar = [];
    for (const s of [...metinler, ...kimlikler]) {
      konumlar.push(konum);
      const b = Buffer.from(s + "\0", "utf16le");
      veri.push(b);
      konum += b.length;
    }
    const satirlar = metinler.map((_, r) => {
      const s = Buffer.alloc(20);
      s.writeUInt32LE(r + 1000, 0);
      s.writeBigUInt64LE(BigInt(konumlar[r]), 4);
      s.writeBigUInt64LE(BigInt(konumlar[metinler.length + r]), 12);
      return s;
    });
    const bas = Buffer.alloc(4);
    bas.writeUInt32LE(metinler.length);
    return tabloOku(Buffer.concat([bas, ...satirlar, ...veri]));
  };
  const kim = ["Metadata/A", "Metadata/B", "Metadata/C", "Metadata/D"];
  const en = yap(["Fire Damage", "Stun Buildup", "Cold", "Kaom"], kim);
  const tr = yap(["Ateş Hasarı", "Stun Buildup", "Soğuk", "Kaom"], kim);
  const de = yap(["Feuerschaden", "Betäubungsaufbau", "Kälte", "Kaom"], kim);
  const s = tabloKarsilastir(en, tr, de, "sahte");
  bak("tablo: metin sütunu bulundu, kimlik sütunu atlandı", s.sutunlar.map((c) => c.p).join() === "4", s.sutunlar.map((c) => c.p).join());
  bak("tablo: sınıflar", s.eksik.map((e) => `${e.sinif}:${e.metin}`).join() === "kesin:Stun Buildup,belirsiz:Kaom", s.eksik.map((e) => `${e.sinif}:${e.metin}`).join());
  bak("karşı test: satır sayısı farklı", tabloKarsilastir(en, yap(["a b c", "d e f"], kim.slice(0, 2)), de, "x").durum.startsWith("biçim farklı"));
  const tekKaydir = Buffer.from(en.buf); tekKaydir.writeBigUInt64LE(9n, 4 + 4);
  bak("karşı test: bozuk gösterge sütunu reddeder", !metinSutunlari(tabloOku(tekKaydir)).includes(4));
  const sonlu = Buffer.from(en.buf); sonlu.writeBigUInt64LE(BigInt(en.veriBoy), 4 + 20 * 3 + 4);
  const st = tabloOku(sonlu), sm = sutunMetinleri(st, 4);
  bak("dosya sonu işareti boş metin sayılır, sütun okunur", sm?.[3] === "" && sm[0] === "Fire Damage" && metinSutunlari(st).includes(4) && sonIsaretli(st, 4) && !sonIsaretli(en, 4), JSON.stringify(sm));
  const asan = Buffer.from(en.buf); asan.writeBigUInt64LE(BigInt(en.veriBoy) + 2n, 4 + 20 * 3 + 4);
  bak("karşı test: dosya sonunu aşan gösterge sütunu reddeder", sutunMetinleri(tabloOku(asan), 4) === null);
  const csd = 'description\r\n\t1 fire_dmg\r\n\t1\r\n\t\t# "{0}% Fire"\r\n\tlang "German"\r\n\t1\r\n\t\t# "{0}% Feuer"\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "%{0} Ateş"\r\n\r\n'
    + 'description\r\n\t1 stun_buildup\r\n\t1\r\n\t\t# "{0}% more Stun buildup"\r\n\tlang "German"\r\n\t1\r\n\t\t# "x"\r\n\r\n'
    + 'no_description dummy\r\ndescription\r\n\t1 unused_stat\r\n\t1\r\n\t\t# "Unused thing"\r\n';
  const c = csdKarsilastir(csd, "sahte.csd");
  bak("csd: sınıflar", `${c.cevrili}/${c.kesin}/${c.belirsiz}` === "1/1/1" && c.eksik[0].kimlik === "stun_buildup", `${c.cevrili}/${c.kesin}/${c.belirsiz} ${c.eksik.map((e) => e.kimlik)}`);
  const bs = ["Bedel Çarpanı: {0}%", "Dirence %{0:+d}", "%{0} daha fazla", "+%{0} direnç", "[DNT] {0}%", "50% şans"].map(bicimHatasi);
  const ys = ["{0}% reduced Cold Resistance.", "%{0} daha fazla hasar", "[Hit|İsabetler] {0}", "Blade Blast deals {0}% reduced Damage."].map(ingilizceSatir);
  bak("yarım çeviri satırı", ys.join() === "true,false,false,true", ys.join());
  bak("biçim kuralları", bs.join() === "sayı%,%+sayı,,,,sayı%", bs.join());
  const csd2 = 'description\r\n\t1 x\r\n\t1\r\n\t\t# "{0}% more"\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "{0}% daha fazla"\r\n\tlang "German"\r\n\t1\r\n\t\t# "{0}% mehr"\r\n';
  const c2 = csdKarsilastir(csd2, "b.csd");
  bak("csd biçim: yalnızca Türkçe blok denetlenir", c2.bicim.length === 1 && c2.bicim[0].metin === "{0}% daha fazla", JSON.stringify(c2.bicim.map((e) => e.metin)));
  console.log(iyi ? "SINAMA: GEÇTİ" : "SINAMA: KALDI");
  process.exit(iyi ? 0 : 1);
}

function tsv(yol, baslik, satirlar) {
  const temiz = (x) => String(x).replace(/[\t\r\n]+/g, " ⏎ ");
  fs.writeFileSync(yol, "\uFEFF" + [baslik, ...satirlar.map((r) => r.map(temiz).join("\t"))].join("\n"));
}

function main() {
  const kok = process.argv[2] || "C:/poe2-tr-font/cikarilan";
  const cikti = process.argv[3] || "C:/poe2-tr-font/olcum";
  fs.mkdirSync(cikti, { recursive: true });
  const oku = (y) => (fs.existsSync(y) ? tabloOku(fs.readFileSync(y)) : null);
  const B = path.join(kok, "data/balance");

  const adlar = fs.readdirSync(path.join(B, "turkish")).filter((f) => f.endsWith(".datc64")).sort();
  let almancasiz = 0;
  const tablolar = adlar.map((f) => {
    const de = oku(path.join(B, "german", f));
    if (!de) almancasiz++;
    return tabloKarsilastir(oku(path.join(B, f)), oku(path.join(B, "turkish", f)), de, f.replace(/\.datc64$/, ""));
  });
  tsv(path.join(cikti, "eksik-tablolar.tsv"), "sınıf\ttablo\tsütun\tsatır\tİngilizce metin",
    tablolar.flatMap((t) => t.eksik.map((e) => [e.sinif, t.ad, e.p, e.r, e.metin])));

  const csdKok = path.join(kok, "data/statdescriptions");
  const csdler = fs.existsSync(csdKok) ? fs.readdirSync(csdKok, { recursive: true }).filter((f) => f.endsWith(".csd")).sort() : [];
  const aciklamalar = csdler.map((f) => {
    const b = fs.readFileSync(path.join(csdKok, f));
    const metin = b[0] === 0xff && b[1] === 0xfe ? b.toString("utf16le") : b.toString("utf8");
    return csdKarsilastir(metin, f.replaceAll("\\", "/"));
  });
  tsv(path.join(cikti, "eksik-aciklamalar.tsv"), "sınıf\tdosya\tstat\tİngilizce metin",
    aciklamalar.flatMap((a) => a.eksik.map((e) => [e.sinif, a.ad, e.kimlik, e.metin])));

  tsv(path.join(cikti, "bicim-hatalari.tsv"), "kural\tkaynak\tyer\tTürkçe metin", [
    ...tablolar.flatMap((t) => t.bicim.map((e) => [e.kural, t.ad, `${e.p}:${e.r}`, e.metin])),
    ...aciklamalar.flatMap((a) => a.bicim.map((e) => [e.kural, a.ad, e.kimlik, e.metin])),
  ]);

  const top = (l, f) => l.reduce((t, x) => t + f(x), 0);
  const ts = (k) => top(tablolar, (t) => top(t.sutunlar, (c) => c[k]));
  const as = (k) => top(aciklamalar, (a) => a[k]);
  const yuzde = (a, b) => (b ? Math.round((100 * a) / b) : 0);
  const ozet = { tablolar: tablolar.map(({ eksik, bicim, ...t }) => t), aciklamalar: aciklamalar.map(({ eksik, bicim, ...a }) => a) };
  fs.writeFileSync(path.join(cikti, "ozet.json"), JSON.stringify(ozet, null, 1));

  const sorunlu = tablolar.filter((t) => t.durum !== "tamam");
  console.log(`TABLOLAR: ${tablolar.length} tablo · karşılaştırılamayan ${sorunlu.length} · Almancası olmayan ${almancasiz}`);
  for (const t of sorunlu) console.log(`  ! ${t.ad}: ${t.durum}`);
  const [tc, tk, tb] = ["cevrili", "kesin", "belirsiz"].map(ts);
  console.log(`  çevrili ${tc} · KESİN EKSİK ${tk} · belirsiz ${tb}   (çevrili oranı, kesin eksiğe göre: %${yuzde(tc, tc + tk)})`);
  console.log("  en çok kesin eksik olan tablolar (sayı · tablo · örnek):");
  const sirali = [...tablolar].map((t) => ({ t, k: t.eksik.filter((e) => e.sinif === "kesin") })).sort((a, b) => b.k.length - a.k.length);
  for (const { t, k } of sirali.slice(0, 20)) {
    if (!k.length) break;
    console.log(`  ${String(k.length).padStart(6)}  ${t.ad.padEnd(28)} ${JSON.stringify(k[0].metin.slice(0, 55))}`);
  }
  const [ac, ak, ab] = ["cevrili", "kesin", "belirsiz"].map(as);
  console.log(`AÇIKLAMALAR (statdescriptions): ${aciklamalar.length} dosya · çevrili ${ac} · KESİN EKSİK ${ak} · belirsiz ${ab}   (%${yuzde(ac, ac + ak)}) · Türkçe blokta İngilizce kalmış satır ${as("yarim")}`);
  for (const a of [...aciklamalar].sort((x, y) => y.kesin - x.kesin).slice(0, 10)) {
    if (!a.kesin) break;
    const ornek = a.eksik.find((e) => e.sinif === "kesin");
    console.log(`  ${String(a.kesin).padStart(6)}  ${a.ad.padEnd(40)} ${JSON.stringify(ornek.metin.slice(0, 50))}`);
  }
  const bicim = [...tablolar, ...aciklamalar].flatMap((x) => x.bicim);
  const kural = (k) => bicim.filter((e) => e.kural === k).length;
  console.log(`BİÇİM (Türkçe yüzde yazımı): "sayı%" ${kural("sayı%")} · "%+sayı" ${kural("%+sayı")}  — tablolarda ${top(tablolar, (t) => t.bicim.length)}, açıklamalarda ${top(aciklamalar, (a) => a.bicim.length)}`);
  console.log(`çıktı: ${cikti} (eksik-tablolar.tsv · eksik-aciklamalar.tsv · bicim-hatalari.tsv · ozet.json)`);
  console.log("BU ÖLÇÜM ŞUNU GÖREMEZ: liste içindeki metinler · yarı çeviri · Almancada da İngilizce kalmış ama görünen metin (belirsiz) · metnin oyunda nerede çıktığı");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--sina") sina();
  else main();
}
