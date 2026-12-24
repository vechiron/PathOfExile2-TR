#!/usr/bin/env node
// Çeviriyi oyunun dosya biçimlerine (.datc64, .datcl64, .csd) dönüştürür.
import fs from "node:fs";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tabloOku, metinSutunlari, sutunMetinleri, tabloKarsilastir, csdBloklari, csdKarsilastir } from "./ceviri-olcum.mjs";
import { kolAyir, kolBirlestir } from "./ceviri-denetim.mjs";
import { varyantlar } from "./ceviri-hazirla.mjs";
import { bicimTablosu, ceviriDonustur } from "./yuksek-dil.mjs";
import { baslikYukle, baglantiDuzelt, baglantiIzi } from "./baglanti.mjs";

const BOLUMLER = ["arayuz", "konusma", "magaza", "ozellik", "ek", "oyun"];
const ZORUNLU = ["arayuz", "konusma", "magaza", "ozellik"];

const KOD = {
  datc64: { kodla: (s) => Buffer.from(s, "utf16le"), oku: oku16 },
  datcl64: { kodla: (s) => { const b = []; for (const ch of s) { const x = Buffer.alloc(4); x.writeUInt32LE(ch.codePointAt(0)); b.push(x); } return Buffer.concat(b); }, oku: oku32 },
};
function oku16(t, k) {
  let i = t.veri + k; const p = [];
  while (i + 2 <= t.buf.length) { const c = t.buf.readUInt16LE(i); if (c === 0) return Buffer.from(Uint16Array.from(p).buffer).toString("utf16le"); p.push(c); i += 2; }
  return null;
}
function oku32(t, k) {
  let i = t.veri + k; const p = [];
  while (i + 4 <= t.buf.length) { const c = t.buf.readUInt32LE(i); if (c === 0) { try { return String.fromCodePoint(...p); } catch { return null; } } p.push(c); i += 4; }
  return null;
}
const SON = Buffer.alloc(4);

export function sonIsaretleri(t) {
  const out = [], v = BigInt(t.veriBoy);
  for (let r = 0; r < t.satir; r++) for (let p = 0; p + 8 <= t.genislik; p++) if (t.buf.readBigUInt64LE(4 + r * t.genislik + p) === v) out.push(4 + r * t.genislik + p);
  return out;
}

export function tabloYaz(buf, uzanti, degisim) {
  const t = tabloOku(buf);
  if (!t) throw new Error("tablo okunamadı");
  const sonlar = sonIsaretleri(t);
  const ek = [];
  let boy = t.veriBoy;
  const hizala = () => { const p = (4 - (boy % 4)) % 4; if (p) { ek.push(Buffer.alloc(p)); boy += p; } };
  const konum = new Map();
  const yeni = Buffer.from(buf);
  for (const [p, r, s] of degisim) {
    if (r >= t.satir || p + 8 > t.genislik) throw new Error(`yer tablo dışında: ${p}:${r}`);
    if (s.includes("\0")) throw new Error(`metinde NUL: ${p}:${r}`);
    let k = konum.get(s);
    if (k === undefined) {
      hizala();
      k = boy;
      const b = Buffer.concat([KOD[uzanti].kodla(s), SON]);
      ek.push(b); boy += b.length;
      konum.set(s, k);
    }
    yeni.writeBigUInt64LE(BigInt(k), 4 + r * t.genislik + p);
  }
  const hedef = new Set(degisim.map(([p, r]) => 4 + r * t.genislik + p));
  if (ek.length) for (const o of sonlar) if (!hedef.has(o)) yeni.writeBigUInt64LE(BigInt(boy), o);
  return Buffer.concat([yeni, ...ek]);
}

export function dogrulaTablo(eskiBuf, yeniBuf, uzanti, degisim) {
  const h = [];
  const a = tabloOku(eskiBuf), b = tabloOku(yeniBuf);
  if (!b || b.satir !== a.satir || b.genislik !== a.genislik || b.veri !== a.veri) return ["biçim değişti"];
  const beklenen = Buffer.from(eskiBuf);
  const hedef = new Set(degisim.map(([p, r]) => 4 + r * a.genislik + p));
  for (const o of sonIsaretleri(a)) if (!hedef.has(o)) beklenen.writeBigUInt64LE(BigInt(b.veriBoy), o);
  for (const [p, r] of degisim) { const o = 4 + r * a.genislik + p; yeniBuf.copy(beklenen, o, o, o + 8); }
  if (yeniBuf.length < eskiBuf.length || !yeniBuf.subarray(0, eskiBuf.length).equals(beklenen)) h.push("hedef hücreler dışında bayt değişti");
  for (const [p, r, s] of degisim) {
    const k = Number(b.buf.readBigUInt64LE(4 + r * b.genislik + p));
    const o = KOD[uzanti].oku(b, k);
    if (o !== s) { h.push(`${p}:${r} okunan ${JSON.stringify(o)?.slice(0, 60)} ≠ ${JSON.stringify(s).slice(0, 60)}`); if (h.length > 5) break; }
  }
  return h;
}

export const YUZDE = /%\{\d*:\+d\}|\{\d*:\+d\}%/;
export const SECIM = /«([^|«»]*)\|([^|«»]*)»/g;
const secimVar = (s) => /«[^|«»]*\|[^|«»]*»/.test(s);
const SONSUZ = 1e15;
function yerTutucular(s) {
  const out = []; let sira = 0;
  for (const m of s.matchAll(/\{(\d*)(?::([^}]*))?\}/g)) out.push({ k: m[1] === "" ? sira++ : +m[1], ortuk: m[1] === "", bic: m[2] ?? "", i: m.index, son: m.index + m[0].length });
  return out;
}
function aralik(t) {
  if (t === "#") return { a: -SONSUZ, z: SONSUZ };
  if (t === "!0") return { a: -SONSUZ, z: SONSUZ, sifirYok: true };
  if (/^-?\d+$/.test(t)) return { a: +t, z: +t };
  const m = t.match(/^(#|-?\d+)\|(#|-?\d+)$/);
  return m ? { a: m[1] === "#" ? -SONSUZ : +m[1], z: m[2] === "#" ? SONSUZ : +m[2] } : null;
}
const belirtec = (r) => (r.a === r.z ? String(r.a) : `${r.a <= -SONSUZ ? "#" : r.a}|${r.z >= SONSUZ ? "#" : r.z}`);

export function turkceSatirlar(u) {
  const ka = u.tr.map((t) => kolAyir(t)), bi = ka.find(Boolean);
  if (bi) return u.satirlar.flatMap((v, j) => {
    if (!ka[j]) return turkceSatirlar({ ...u, satirlar: [v], tr: [u.tr[j]] });
    const kol = ka[j].kol.map((t) => turkceSatirlar({ ...u, satirlar: [v], tr: [t] }));
    if (kol.some((x) => x.length !== kol[0].length || x.some((y, i) => y.kosul !== kol[0][i].kosul || y.ek !== kol[0][i].ek))) throw new Error(`koşullu satırın kolları farklı bölündü: ${u.kimlik}`);
    return kol[0].map((y, i) => ({ ...y, tr: kolBirlestir(ka[j].bas, kol.map((x) => x[i].tr)) }));
  });
  const out = [];
  u.satirlar.forEach((v, j) => {
    const tr = u.tr[j];
    const secim = secimVar(tr);
    if (!YUZDE.test(tr) && !secim) { out.push({ kosul: v.kosul, ek: v.ek, tr }); return; }
    const yt = yerTutucular(tr);
    const yuzdeli = (p) => tr[p.i - 1] === "%" || tr[p.son] === "%";
    const hed = yt.filter((p) => (p.bic === "+d" && (secim || yuzdeli(p))) || (secim && p.bic === "-d"));
    if (secim && hed.length !== 1) throw new Error(`«…|…» seçimi tek işaretli değer ister (${hed.length}): ${u.kimlik} "${tr}"`);
    const tok = v.kosul.split(/\s+/);
    const ekTok = v.ek ? v.ek.split(/\s+/) : [];
    const secenek = hed.map((p) => {
      if (yt.some((q) => q !== p && q.k === p.k)) throw new Error(`değer satırda başka yerde de: ${u.kimlik} "${tr}"`);
      const r = aralik(tok[p.k] ?? "");
      if (!r) throw new Error(`koşul çözülemedi: ${u.kimlik} "${tok[p.k]}"`);
      const ters = ekTok.some((x, i) => /^negate/.test(x) && +ekTok[i + 1] === p.k + 1);
      const parca = [];
      if (r.z >= 0 && r.a <= r.z) parca.push({ r: { a: Math.max(r.a, r.sifirYok ? 1 : 0), z: r.z }, eksi: false });
      if (r.a < 0) parca.push({ r: { a: r.a, z: Math.min(r.z, -1) }, eksi: true });
      return { p, ters, parca };
    });
    let birlesim = [[]];
    for (const s of secenek) birlesim = birlesim.flatMap((b) => s.parca.map((x) => [...b, x]));
    for (const b of birlesim) {
      const t = [...tok]; const ek = [...ekTok]; let metin = tr;
      const sirali = secenek.map((s, i) => ({ ...s, x: b[i] })).sort((x, y) => y.p.i - x.p.i);
      let secEksi = false;
      for (const { p, ters, x } of sirali) {
        if (secenek.find((s) => s.p === p).parca.length > 1) t[p.k] = belirtec(x.r);
        const gorunenEksi = x.eksi !== ters;
        const ni = ek.findIndex((e, i) => /^negate/.test(e) && +ek[i + 1] === p.k + 1);
        if (x.eksi && ni < 0) ek.push("negate", String(p.k + 1));
        if (!x.eksi && ni >= 0) {
          if (ek[ni] !== "negate") throw new Error(`${ek[ni]} kaldırılamaz: ${u.kimlik}`);
          ek.splice(ni, 2);
        }
        secEksi = gorunenEksi;
        if (!yuzdeli(p)) { metin = metin.slice(0, p.i) + `{${p.ortuk ? "" : p.k}}` + metin.slice(p.son); continue; }
        const bas = tr[p.i - 1] === "%" ? p.i - 1 : p.i, son = tr[p.son] === "%" ? p.son + 1 : p.son;
        metin = metin.slice(0, bas) + `${secim ? "" : gorunenEksi ? "-" : "+"}%{${p.ortuk ? "" : p.k}}` + metin.slice(son);
      }
      if (secim) metin = metin.replace(SECIM, (_, a, z) => (secEksi ? z : a));
      const ekDegisti = ek.join(" ") !== ekTok.join(" ");
      out.push({ kosul: t.join(" ") === tok.join(" ") ? v.kosul : t.join(" "), ek: ekDegisti ? ek.join(" ") : v.ek, tr: metin });
    }
  });
  return out;
}

export const RENK = "<rgb(255,200,80)>";
const DEGER_IC = String.raw`(?:\{\d*(?::[^}]*)?\}|(?<![\d{.,:]|(?<!\\)\p{L})\d+(?:[.,]\d+)*(?![}\d]|[.,]\d|(?!(?:sn|m)(?!\p{L}))\p{L}))`;
const DEGER = new RegExp("[+-]?%?" + DEGER_IC + "%?", "gu"), DEGER_TEK = new RegExp("%?" + DEGER_IC + "%?", "u"), DEGER_ARA = new RegExp("^\\s*(?:ile|ila|–|-)\\s*(%?" + DEGER_IC + "%?)", "u");
export const RENK_ARTI = "<rgb(95,215,100)>", RENK_EKSI = "<rgb(255,90,80)>";
const RENK_HEPSI = [RENK, RENK_ARTI, RENK_EKSI];
const KESIN = [
  [/(?:^|\s)her$/u, /^(?!daha )/u, 0],
  [/(?:^|\s)en az$/u, /(?:varsa|varken|geliyorsa|geliyorken)/u, 0],
  [/$/u, /^['’]\p{L}+ fazla azaltamazsın/u, -1], [/$/u, /^['’]\p{L}*[dt][ae]n (?:fazla|az)/u, 0], [/$/u, /^['’]\p{L}+ aşan/u, 0],
  [/$/u, /^veya daha az|^ya da daha az/u, 0],
  [/$/u, /^saniyelik (?:bekleme|akın|hasar kalkanı)|^saniye akın/u, 0],
  [/bu tür hasarı$/u, /^daha az al/u, 1], [/bu tür hasarı$/u, /^daha fazla al/u, -1],
  [/nimetlerin bedeli/u, /^daha az/u, 1], [/nimetlerin bedeli/u, /^daha fazla/u, -1],
  [/zırhının$/u, /^['’]\p{L}+ elemental hasarı azaltır/u, 1], [/zırhının$/u, /^(?:['’]\p{L}+ |kadarıyla )savun/u, 1], [/zırhının$/u, /^kadarı .*(?:karşı da korur|için de geçerli)/u, 1], [/düşmanların \S+ direnci$/u, /^olur/u, 1],
  [/aldığın fiziksel hasarın$/u, /daha önler/u, 1], [/normalin yalnızca$/u, /kadar ağır sersemleme/u, 1],
  [/$/u, /^['’]\p{L}+ o anda kaybetmezsin/u, 1], [/ertelenen bu miktarın$/u, /kaybedersin/u, -1],
  [/^azami (?:canın|onurun)$/u, /^olur/u, -1], [/her totemin$/u, /^ruh ayırır/u, -1], [/mana şişenden$/u, /^şarj harcaman gerekir/u, -1],
  [/$/u, /^daha az bedel ister/u, 1], [/$/u, /^daha fazla bedel ister/u, -1], [/$/u, /^daha az ruh ayırır/u, 1], [/$/u, /^daha fazla ruh ayırır/u, -1],
  [/dirençleri en fazla$/u, /delebilir/u, 1], [/düşmanlar her saniye$/u, /delilik kazanır/u, 1],
  [/yerine$/u, /artışı seçebilirsin$/u, 1], [/(?:soğutarak|soğutur,) eylem hız(?:ını|larını)$/u, /^azalt/u, 1],
  [/(?:bozulmuş kandan|bozulmuş kanın).*azami canının$/u, /siler/u, 1], [/vuruşun hasarının$/u, /^kadarını daha alırsın/u, -1], [/vuruşlardaki can kaybının$/u, /^kadarını engeller/u, 1],
  [/$/u, /^kadarı hasar kalkanı da kazandırır/u, 1], [/direncine de$/u, /^oranında işler/u, 1], [/yeteneklerine(?: ek)?$/u, /^kullanım hakkı verir/u, 1], [/$/u, /^kadarını can olarak çal/u, 1], [/$/u, /^kadarını mana olarak çal/u, 1],
];
const RENKLI = /<rgb\((?:255,200,80|95,215,100|255,90,80)\)>\{\{([+-]?%?(?:\{\d*(?::[^}]*)?\}|\d+(?:[.,]\d+)*)%?)\}\}/g;
const ARTI_SOZ = /^(?:artır|arttır|artt|artar|artma|artış|artan$|artmış|kazan|ekle|ilave|yenile|iyileştir|doldur|fazla|hızlı|erken|ek$|yüksek|uzun|uzat|yavaşla|azalt(?:ma(?:sı|sını|sına|yı|ya)?|ım(?:ı|ını|ına)?)$)/iu;
const EKSI_SOZ = /^(?:azal|eksil|kaybe|yavaş$|düşük|kısa)/iu;
const DAHA_ARTI = /^daha (?:uzaktan|uzakta|sık|çabuk|kolay|büyüktür|(?:geniş|büyük)(?: olur)?(?=$|[\s]*$))(?=\s|$)/iu, DAHA_EKSI = /^daha (?:geç|yakından|seyrek|zor|küçüktür|(?:dar|küçük)(?: olur)?(?=$|[\s]*$))(?=\s|$)/iu;
const YONSUZ = /^(?:saniyede|saniyeliğine|boyunca|başına|için|her|süreyle|içinde|içindeki|ihtimal|olasılık|şans|metre|kez|defa|sonra|önce|varken|iken|az)/iu;
export function degerYonu(t, son, deger, kosul = []) {
  if (deger[0] === "+") return 1;
  if (deger[0] === "-") return -1;
  const kuyruk = t.slice(son).replace(/^['’]\p{L}+/u, "").replace(/\[[^\]|]*\|([^\]]*)\]/g, "$1").replace(/[[\]]/g, "").split(/\\n|[.;:!?(]/)[0];
  const ara = t.slice(son).match(DEGER_ARA);
  if (ara) return degerYonu(t, son + ara[0].length, ara[1], kosul);
  const soz = kuyruk.match(/[\p{L}]+|\{|\d+/gu) ?? [];
  for (let i = 0; i < Math.min(4, soz.length); i++) {
    const s = soz[i].toLocaleLowerCase("tr");
    if (s === "{" || /^\d/.test(s)) {
      const son2 = /^\s*,/.test(t.slice(son)) && t.slice(son).match(DEGER_TEK);
      return son2 ? degerYonu(t, son + son2.index + son2[0].length, son2[0], kosul) : 0;
    }
    if (s === "daha" && /^az(?:d[ıi]r)?$/iu.test(soz[i + 1] ?? "")) return -1;
    if (s === "daha") { const k = soz.slice(i).join(" ").toLocaleLowerCase("tr"); if (DAHA_ARTI.test(k)) return 1; if (DAHA_EKSI.test(k)) return -1; }
    if (/^düşür/u.test(s) && /direnc\S*(?: (?:en az|ek|fazladan))?\s*\S*$/u.test(sade(t.slice(0, son)))) return -1;
    if (ARTI_SOZ.test(s) || EKSI_SOZ.test(s)) return /m[ae]z(?:s[ıi]n)?$/u.test(s) ? 0 : ARTI_SOZ.test(s) ? 1 : -1;
    if (s === "metre" && /^(?:artır|artar|arttı|azalt|azal[ıd])/iu.test(soz[i + 1] ?? "")) continue;
    if (YONSUZ.test(s)) break;
  }
  const no = deger.match(/\{(\d*):\+d\}/);
  if (no) { const k = kosul[+(no[1] || 0)] ?? ""; if (/^[1-9]\d*(\||$)/.test(k)) return 1; if (/\|-\d+$|^-\d+$/.test(k)) return -1; }
  return 0;
}
const sade = (s) => s.replace(/\[[^\]|]*\|([^\]]*)\]/g, "$1").replace(/[[\]]/g, "").replace(/\{\d*(?::[^}]*)?\}/g, "0").toLocaleLowerCase("tr");
const KOTU_ETKI = "(?:lanet|şok|soğuma|donma|tutuşma|kanama|zehir|durum etki|zayıflatma|kirlenmiş|yavaşlat|sersemlet|soldurma|çürüme|yanma|çarpılma)";
const KOTU_AD = /(?:bedel(?:i|ini|leri|lerini|ine)?|maliyet(?:i|ini|leri)?|gereksinim(?:i|ini|leri|lerini)|cezası(?:nı)?|cezanı|rezerv(?:i|ini|esi|esini|asyonu|asyonunu|e'ye|e miktarı)|bekleme süresi(?:ni|ne)?|tükett[ıi]ğ[ıi]n? (?:şişe |tılsım )?\S+|kulland[ıi]ğ[ıi]n? (?:(?:şişe|tılsım) \S+|şarj\S*)|tüketimini?|kaybetme (?:hızı|sıklığı)(?:nı)?|doğal kaybı(?:nın başlangıcı)?|uğradığın yavaşlama(?:yı)?|gereken (?:temel )?süre(?:yi|si|sini)?|canlanma süresi(?:ni)?|(?:büyü kullanma|saldırı) süresi(?:ni)?|tetiklenme aralığı(?:nı)?|gereken görkem|deneyim kaybı(?:nı)?|bedelinde|(?:^|\s)ücret(?:i|ini)|tüccar fiyatları(?:nı)?|(?:can|mana|hiddet|onur) kaybı(?:nı)?|hasar[ıi]? alımı(?:nı)?|gecikme(?:si|sini|sine)?|rezerve(?:ye|sine)?|canlandırma süresi(?:ni)?|şarjı kullanımı(?:nı)?|görünürlük|görünürlüğünü|(?:ertelemenin|belirlemenin) haracı(?:nı)?|alarm seviyesi(?: saniyede)?|seviyesi artışı|seviyesinin? yükselt?mesi|gereken güç|gereken düşman sayısını)$/u;
const ORTAC = /^(?:artırılmış|arttırılmış|azaltılmış|artan|azalan|daha (?:fazla|az))\s+/u;
export function azalmasiIyi(t, bas, son) {
  const birles = (s) => s.replace(/\\n(?=\p{Ll}|\[[^\]|]*\|\p{Ll})/gu, " ");
  const once = sade(birles(t.slice(0, bas))).split(/\\n|•|;|:\s|\.\s/).at(-1).trim().replace(/\s*[+-]?%?\d+(?:[.,]\d+)*%?\s*(?:ile|ila|–)$/u, ""), sonra = sade(birles(t.slice(son))).split(/\\n|•|;|\.\s/)[0].trim();
  if (/oyuncu(?:lar|ların)?(?:daki)? ve canavar/u.test(once)) return null;
  const ad = ORTAC.test(sonra) ? sonra.replace(ORTAC, "").split(/,| (?:kazan|sahip|ver(?!iml)|gerek|kullan(?!ımı)|olur)/u)[0].trim() : "";
  const tum = sade(t.slice(son)).replace(/\\n/g, " ").trim();
  if (/düşmanlara/u.test(once) && /hasar\S* alım/u.test(tum)) return 0;
  if (/^azal\S+ hareket hızıyla aksat/u.test(tum) || (ORTAC.test(tum) && (/oyuncular.*(?:canavar|düşman)\S*[dt][ae]n$|bağlı hedef/u.test(once) && /hasar\S* alır$/u.test(tum)))) return 1;
  if (ORTAC.test(tum) && /(?:gerekir|mal olur|harcar|yoğunluk kaybeder|ceza(?:ya|sına) sahiptir|rezerve(?:ye|sine) sahiptir|gecikme\S*(?: \S+){0,3}|hasar alırsın.*)$/u.test(tum) && !/verimlili/u.test(tum)) return 1;
  if (/(?:canavar|uçurum|lichdoğan) özelli(?!ği (?:başına|için))|canavar seviyesi|etkilili|sürüleri tarafından korunması|oyunculara.*delili[kğ]|^fırtına etkilerinin|bölgedeki fırtına etkilerinin/u.test(once + " " + sonra) && !/kazandığın canavar|tuzaklarının/u.test(once)) return null;
  if (/(?:canavar|düşman)(?:lar|larının)$/u.test(once) && /^(?:fazladan|ek|nadir)?\s*(?:nadir )?özelli/u.test(sonra)) return null;
  if (/veba canavarları$/u.test(once) && /ortaya çıkar/u.test(sonra)) return null;
  if (/dayanırlı/u.test(once + " " + sonra) || /tuzaklarının oyunculara uyguladığı/u.test(once)) return 1;
  if (/kritik vuruş aldığında$/u.test(once) && /^kavrayan sarmaşık/u.test(sonra)) return null;
  if (/düşman(?:ın|ların)? sersemleme eşiği(?:nde|ni|ne)?$/u.test(once) || /^düşman sersemleme eşiği/u.test(ad)) return 1;
  if (/temel saldırı süresine$|durum etkilerinin üzerindeki etkisi$|hareket hızındaki düşüş(?:ü|ünü)?$|dezavantajlarının etkisi$|(?:ertelemenin|yenilemenin) haracı$/u.test(once)) return 1;
  if (/sana uygulanan (?:direnç açığı'nın etkisi|zırh kırmayı)$|sana yapılan büyü vuruşlarının kritik|sana (?:yapılan|yönelik) saldırılara$|sana yapılan vuruşlar fiziksel hasar(?:ın| azaltmanın)$|vuruşların sana karşı (?:ek )?kritik vuruş şansı$/u.test(once)) return 1;
  if (/üzerindeki (?:aksatmanın etkisi|zamansal zincir'in etkisi|zayıflatmalar için|güçlendirmelerin sona erme hızını)$/u.test(once)) return 1;
  if (/yakın çevrendeki düşmanlara (?:fiziksel )?hasarlarının$|canavarların .*düşmanlara karşı kritik vuruş şansı$/u.test(once) || (/direncini gerçek değerinden$/u.test(once) && /yüksek/u.test(sonra))) return 1;
  if (/direnç açığı/u.test(sade(t)) && (/direnc\S*(?: (?:en az|ek|fazladan))?$/u.test(once) && /^düşür/u.test(sonra) || /^her birikim \S+ direncini$/u.test(once))) return 1;
  if (/karşılaşma süresi$/u.test(once)) return null;
  if (/(?:^|\s)büyü yapma süresini$|patlama süresi(?:ni|nde)?$|kurulma süresi(?:ni)?$|(?:şoklanma|tutuşturulma|zehirlenme) şansını?$|durum etkilerine yakalanma şansını?$|şişelerin harcadığı şarjı$|karanlık rezerve süresi$|daha güçlü nabızlar arasında$/u.test(once) && !/düşman|canavar/u.test(once)) return 1;
  if (/^(?:saniye )?daha geç çök/u.test(sonra)) return 1;
  if (/(?:başıboş sürgünler|bölgedeki yaratıklar|^muhafızlar|^işaretli düşman|ritüel sunaklarından gelen yetenekler)$/u.test(once) && /hasar verir$|azami cana sahip|hareket hızına sahip/u.test(sonra)) return 1;
  if (/(?:başıboş sürgünlerin (?:canı|saldırı, büyü yapma ve hareket hızı)|bölgedeki yaratıkların azami canı|işkence çeken ruhların hareket hızı|^bölge, saldırı, büyü yapma ve hareket hızı)$/u.test(once)) return 1;
  const dusmanda = /düşman|canavar|üstündekilerin/u.test(once);
  if (/bekleme süre\S*$/u.test(once) && /^daha (?:hızlı|yavaş) dol/u.test(sonra)) return dusmanda ? 1 : 0;
  if (/(?:kombosu|sisi|güçlendirmeler|güçlendirmeleri|kulelerinizin etkileri|öteki etkiler|çatlaklar)$/u.test(once) && /^daha (?:yavaş|hızlı) (?:sona er|dağıl|kaybol|sıfırlan|çürü)/u.test(sonra)) return 1;
  if (/^daha (?:hızlı|yavaş) kaybe|^daha (?:kısa|uzun) bekler/u.test(sonra) || /(?:donarsan|tutuşursan|şoka girersen|\ssende)$/u.test(once) || /bedeli, [^,]*$/u.test(once)) return 1;
  if (/sana (?:yapılan|gelen) vuruş(?:ların kritik|lara$)/u.test(once) || /kirlenmiş zeminin üzerindeki etkisi$/u.test(once) || /canavarların uyguladığı/u.test(once)) return 1;
  if (/^ek .*(?:gerekir|gerektirir)$/u.test(sonra) || (/hedef, harcanan kan kaybının$/u.test(once) && /can kaybeder/u.test(sonra))) return 1;
  if (/lanetli (?:eşsiz )?düşman$/u.test(once) && /hasar verir$/u.test(sonra)) return 1;
  if (/(?:^|\s)alınan$/u.test(once) && /^\S+ (?:hasar|(?:\S+ ){1,3}hasar)/u.test(sonra) && !/düşman|canavar|kuluçka/u.test(once)) return 1;
  if (/düşman/u.test(once) && (/^(?:kadar |daha )?yavaşla/u.test(sonra) || /^daha (?:uzun|kısa) süre (?:\S+ )?(?:donmuş |sabit )?kalır/u.test(sonra))) return 0;
  if (/canavarlar$/u.test(once) && /^(?:artırılmış|azaltılmış)$/u.test(sonra)) return 0;
  if (/infaz edilen|kolay hedef,|düşmanları küle|oluşturduğun şoklanmış zemin|her (?:\S+ ){0,5}canavar için|durum etkisi eşiğinin yüzde kaçı|büyülü canavarlar$|kazandığın canavar/u.test(once)) return 0;
  if (KOTU_AD.test(once) || KOTU_AD.test(ad) || /bedeline .*(?:kadarını|toplam)$/u.test(once) || (/bedeline/u.test(once) && /^kadarını ekle/u.test(sonra))) return 1;
  if (ORTAC.test(sonra) && /(?:gerektirir|şarjı kullanır)$/u.test(sonra)) return 1;
  const dusman = once.match(/(?:düşman(?:lar|ların|ın|ının)|canavar(?:lar|ların|ın|ları|larının)?|[iı]zaro'nun|üst düşman(?:ı|ın|lar|ların|ları|larının)?)(?=[\s,]|$)(.*)$/u);
  if (dusman && !/(?:üzerindeki|üstündeki|uygulad|uygulan|verdiğin|karşı|(?<!saniye )başına|^ (?:varken|yokken)|canavar gücü|^ gücü|her gücü|özelliği için|%1'i için|arasındaki|emilen|harcayıp|engelledi|yenildiğinde|sürü boyut|sürü(?:lerinin|sü) boyut|çağırma şansı|^ ve sandıkları|düşürme|ödül (?:kazanma|taşıma)|katledil|çıkma|ortaya çıkar|vuruş alınca|sersemletilme şansı|kalma süre|körlük süre|(?:nadir|büyülü) ol|ikiye katla|çiftle|payı|düşürdüğü|bıraktığı|oluştur|yoğunlu|sayısı|miktar|nadirli|deneyim|haraç|haracı|alınan|öldür|aldığın|içerme|olma şansı|her vuruş|yakınındaki|düşürmek|koruduğu|iyileşmediği)/u.test(dusman[1]))
    return /aldığı/u.test(dusman[1]) || /(?:düşür|düşen|deneyim|ödül|miktar$|eşya miktar|gözcü gücü|zırh kırma|sürü boyut|kazanırsın|yenilersin|şarj|hasar\S* al(?:ır|ıyor)|oluştur|içer|ganimet|haraç|etkili)/u.test(sonra.replace(/şarjı? (?:kaybe|kazanama)\S*/gu, "")) ? 0 : 1;
  if (/^canavar (?!sayı|yoğunl|miktar|nadirli|doğur|ortaya|oluştur|bulun)/u.test(ad) || /düşmanları\s.*hareket hızlar(?:ı|ını)$/u.test(once)) return 1;
  if (/^alınan .*hasar\S*$/u.test(ad) && !/düşman|canavar/u.test(once)) return 1;
  if (/(?:aldığın|alınan|sana verilen)\s(?:\S+\s){0,9}?\S*hasar\S*$/u.test(once) || /(?:minyon|totem|müttefik|oyuncu|yoldaş)\S*\s(?:\S+\s){0,4}?aldığı\s(?:\S+\s){0,4}?hasar\S*$/u.test(once)) return 1;
  if (ORTAC.test(sonra) && /hasar\S* al(?:ır|ırsın|ırlar)$/u.test(sonra) && !/düşman|canavar(?!\S*[dt][ae]n$)|hedef|devriye|muhafızlar|iblisleri$|gözcüler$|zarokh$/u.test(once)) return 1;
  const uz = once.match(/(?:üzerindeki|üstündeki|üzerine uygulanan|sana uygulanan|üzerlerindeki)\s(.*)$/u);
  if (uz && !/başına| için |düşman|canavar/u.test(uz[1]) && !/(?:düşman|canavar|hedef)\S*\s+(?:üzerindeki|üstündeki)/u.test(once) && new RegExp(KOTU_ETKI, "u").test(uz[1]) && /(?:etki\S*|süre\S*|güc\S*|hasar\S*)$/u.test(uz[1] + (/ etkiye sahip/u.test(sonra) ? " etki" : ""))) return 1;
  return 0;
}
export function kesinYon(t, bas, son) {
  const once = sade(t.slice(0, bas)).trim().replace(/\\n$/, "").split(/\\n|•|;|\.\s/).at(-1).trim(), sonra = sade(t.slice(son)).split(/\\n|•|;|\.\s/)[0].trim();
  return KESIN.find(([a, b]) => a.test(once) && b.test(sonra))?.[2] ?? null;
}
function satirRenkle(t, kosul) {
  const kol = kolAyir(t);
  if (kol) return kolBirlestir(kol.bas, kol.kol.map((x) => satirRenkle(x, kosul)));
  if (/<[^>]*>\{|\{\{|\}\}/.test(t)) return t;
  const derin = []; let d = 0;
  for (let i = 0; i < t.length; i++) { if (t[i] === "[") d++; derin.push(d); if (t[i] === "]") d = Math.max(0, d - 1); }
  return t.replace(DEGER, (m, i) => {
    let bas = i, s = m;
    if (/^[+-]/.test(s) && (i > 0 && /[}\p{L}\p{N}]/u.test(t[i - 1]))) { s = s.slice(1); bas++; }
    if (derin[bas] > 0 || /^%\d+%$/.test(s)) return m;
    const kesin = s[0] === "+" ? null : kesinYon(t, bas, bas + s.length), iyi = azalmasiIyi(t, bas, bas + s.length), y = kesin !== null ? kesin : iyi === null ? 0 : degerYonu(t, bas + s.length, s, kosul) * (iyi ? -1 : 1);
    return t.slice(i, bas) + `${y > 0 ? RENK_ARTI : y < 0 ? RENK_EKSI : RENK}{{${s}}}`;
  });
}
export function degerleriRenkle(metin) {
  let tr = false;
  return metin.split(/(\r?\n)/).map((s, i) => {
    if (i % 2) return s;
    if (LANG.test(s)) { tr = /lang "Turkish"/.test(s); return s; }
    if (UST.test(s)) { tr = false; return s; }
    if (!tr) return s;
    const q = s.match(/"((?:[^"\\]|\\.)*)"/);
    if (!q || /\btable_only\b/.test(s.slice(0, q.index))) return s;
    return s.slice(0, q.index + 1) + satirRenkle(q[1], s.slice(0, q.index).trim().split(/\s+/)) + s.slice(q.index + 1 + q[1].length);
  }).join("");
}
export const renksiz = (metin) => metin.replace(RENKLI, "$1");

const UST = /^(description|no_description|include)\b/;
const LANG = /^\s*lang "/;

function bloklar(satirlar) {
  const out = []; let b = null;
  satirlar.forEach((s, i) => {
    if (UST.test(s)) { if (b) b.son = i; b = s.startsWith("description") ? { bas: i } : null; if (b) out.push(b); }
  });
  if (b) b.son = satirlar.length;
  return out;
}

export function csdYaz(metin, birimler) {
  const bom = metin.startsWith("\uFEFF") ? "\uFEFF" : "";
  const govde = metin.slice(bom.length);
  const parca = govde.split(/(\r?\n)/);
  const satirlar = parca.filter((_, i) => i % 2 === 0), ayrac = parca.filter((_, i) => i % 2 === 1);
  ayrac.push("");
  const bl = bloklar(satirlar);
  const cb = csdBloklari(metin);
  if (cb.length !== bl.length) return { hata: [`blok sayısı tutmadı ${bl.length}/${cb.length}`] };
  const hata = [], kullanilan = new Set(), islem = [];
  for (const u of birimler) {
    const i = cb.findIndex((x, j) => !kullanilan.has(j) && (u.blok === undefined || u.blok === j) && x.kimlik === u.kimlik && x.diller.includes("Turkish") === !!u.mevcut
      && JSON.stringify(varyantlar(x.ingHam)) === JSON.stringify(u.satirlar));
    if (i < 0) { hata.push(`blok bulunamadı: ${u.kimlik}`); continue; }
    if (u.tr.length !== u.satirlar.length) { hata.push(`satır sayısı: ${u.kimlik}`); continue; }
    const kotu = u.tr.find((s) => /[\r\n]/.test(s) || !/^(?:[^"\\]|\\.)*$/.test(s));
    if (kotu !== undefined) { hata.push(`kaçışsız tırnak ya da satır sonu: ${u.kimlik} ${JSON.stringify(kotu).slice(0, 60)}`); continue; }
    let ts;
    try { ts = turkceSatirlar(u); } catch (e) { hata.push(`yüzde kalıbı: ${e.message}`); continue; }
    kullanilan.add(i);
    const { bas, son } = bl[i];
    let bit = son; while (bit > bas + 1 && satirlar[bit - 1].trim() === "") bit--;
    const yeni = ['\tlang "Turkish"', "\t" + ts.length,
      ...ts.map((v) => `\t\t${v.kosul} "${v.tr}"${v.ek ? " " + v.ek : ""}`)];
    let [a, z] = [bit, bit];
    if (u.mevcut) {
      a = satirlar.findIndex((s, j) => j > bas && j < son && /^\s*lang "Turkish"/.test(s));
      z = satirlar.findIndex((s, j) => j > a && j < bit && LANG.test(s));
      if (z < 0) z = bit;
    }
    islem.push({ a, z, yeni, blok: i });
  }
  islem.sort((x, y) => y.a - x.a);
  for (const { a, z, yeni } of islem) {
    if (a === satirlar.length) { ayrac[a - 1] ||= "\r\n"; }
    satirlar.splice(a, z - a, ...yeni);
    ayrac.splice(a, z - a, ...yeni.map(() => "\r\n"));
  }
  return { metin: bom + satirlar.map((s, i) => s + ayrac[i]).join(""), hedefler: new Set(islem.map((x) => x.blok)), hata };
}

export function dogrulaCsd(eski, yeni, birimler, hedefler) {
  const h = [];
  const a = csdBloklari(eski), b = csdBloklari(yeni);
  if (a.length !== b.length) return [`blok sayısı ${a.length} → ${b.length}`];
  const beklenen = new Map();
  [...hedefler].sort((x, y) => x - y).forEach((i) => beklenen.set(i, null));
  const sonsuz = (l) => { let n = l.length; while (n && l[n - 1].trim() === "") n--; return l.slice(0, n); };
  for (let i = 0; i < a.length; i++) {
    const kirp = beklenen.has(i) && !a[i].diller.length ? sonsuz : (l) => l;
    if (JSON.stringify(kirp(a[i].ingHam)) !== JSON.stringify(kirp(b[i].ingHam))) { h.push(`İngilizce değişti: ${a[i].kimlik}`); continue; }
    if (!beklenen.has(i)) {
      if (JSON.stringify(a[i].trHam) !== JSON.stringify(b[i].trHam) || a[i].diller.join() !== b[i].diller.join()) h.push(`hedef dışı blok değişti: ${a[i].kimlik}`);
      continue;
    }
    if (!b[i].diller.includes("Turkish") || b[i].diller.filter((d) => d === "Turkish").length !== 1) h.push(`Türkçe blok yok/çift: ${a[i].kimlik}`);
    const digerA = a[i].diller.filter((d) => d !== "Turkish").join(), digerB = b[i].diller.filter((d) => d !== "Turkish").join();
    if (digerA !== digerB) h.push(`başka dil bozuldu: ${a[i].kimlik}`);
  }
  const kalan = [...hedefler];
  for (const u of birimler) {
    let ts; try { ts = turkceSatirlar(u); } catch { h.push(`yüzde kalıbı çözülemedi: ${u.kimlik}`); continue; }
    const j = kalan.findIndex((i) => b[i].kimlik === u.kimlik && JSON.stringify(varyantlar(b[i].trHam)) === JSON.stringify(ts.map((v) => ({ kosul: v.kosul, en: v.tr, ek: v.ek }))));
    if (j < 0) { h.push(`çeviri okunamadı: ${u.kimlik}`); continue; }
    kalan.splice(j, 1);
  }
  return h.slice(0, 10);
}

const AD_SINIF = new Set(["tek", "en-cok", "tr-cok"]);
export function adHaritasi(metin) {
  const satirlar = metin.replace(/^\uFEFF/, "").split("\n");
  const bas = satirlar[0].split("\t");
  const i = (ad) => { const k = bas.indexOf(ad); if (k < 0) throw new Error(`harita başlığında yok: ${ad}`); return k; };
  const [kp, tb, su, sa, si, en] = ["kapsam", "tablo", "sütun", "satır", "sınıf", "İngilizce"].map(i);
  const m = new Map();
  for (const l of satirlar.slice(1)) {
    if (!l) continue;
    const c = l.split("\t");
    if (c[kp] === "soru") throw new Error("haritada \"soru\" kapsamı var (eski harita): önce node tools/iki-yama.mjs harita");
    if ((c[kp] !== "ana" && c[kp] !== "hucre") || !AD_SINIF.has(c[si])) continue;
    if (c[en].includes("⏎")) throw new Error(`haritada satır sonu taşıyan ad: ${c[tb]} ${c[su]}:${c[sa]}`);
    if (!m.has(c[tb])) m.set(c[tb], []);
    m.get(c[tb]).push([Number(c[su]), Number(c[sa]), c[en]]);
  }
  return m;
}
export function adUygula(tablo, adlar) {
  let ezilen = 0;
  for (const [ad, liste] of adlar) {
    const hedef = new Set(liste.map(([p, r]) => `${p}:${r}`));
    const eski = tablo.get(ad) || [];
    const kalan = eski.filter(([p, r]) => !hedef.has(`${p}:${r}`));
    ezilen += eski.length - kalan.length;
    tablo.set(ad, [...kalan, ...liste]);
  }
  return ezilen;
}

export function cumleKatmani(yuklu, katman) {
  const girdi = new Map(katman.girdi.map((u) => [u.id, u]));
  const hata = [], eklenen = [];
  let ezilen = 0;
  const js = JSON.stringify;
  const gorulen = new Set();
  for (const { id, tr, taban } of katman.birlesik) {
    if (gorulen.has(id)) { hata.push(`cümle katmanında çift kimlik: ${id}`); continue; }
    gorulen.add(id);
    const y = yuklu.get(id);
    if (y) {
      if (js(y.t) !== js(taban)) { hata.push(`cümle katmanı eskimiş: ${id} (önce: node tools/iki-yama.mjs cumle)`); continue; }
      y.t = tr; ezilen++;
    } else if (girdi.has(id)) eklenen.push({ u: girdi.get(id), t: tr, taban });
    else hata.push(`cümle katmanında birimi bulunmayan kimlik: ${id}`);
  }
  for (const id of girdi.keys()) if (!gorulen.has(id)) hata.push(`cümle katmanı girdisinde çevirisi olmayan birim: ${id}`);
  return { ezilen, eklenen, hata };
}

const BICIM_IZI = /\[[^\]|[]*\||\[[^\]|[]*\]|<[^>]*>|\{\d*(?::[^}]*)?\}|\\n|[\]{}]/g;
export function sonuBagla(metin, enUzun = 32) {
  return metin.split(/(\r?\n)/).map((p) => {
    if (p.trim().split(/\s+/).length < 5) return p;
    const yer = [];
    for (const x of p.matchAll(/<[^>]*>|\[[^\]|]*(?:\||\])| /g)) if (x[0] === " ") yer.push(x.index);
    let s = p;
    for (const [n, i] of yer.reverse().entries()) {
      if (n > 1 || !/\S/.test(p.slice(i)) || (n && p.slice(i + 1).replace(/\[[^\]|]*\||[\]\[{}]|<[^>]*>/g, "").length > enUzun)) break;
      s = s.slice(0, i) + "\u00a0" + s.slice(i + 1);
    }
    return s;
  }).join("");
}

export const bicimIzi = (t) => [].concat(t).map((x) => (x.match(BICIM_IZI) ?? []).join("")).join("\u0001");

export function yuksekDilKatmani(yuklu, oyun, donusturucu, iz = bicimIzi) {
  const s = { birim: 0, sozcuk: 0, bilinmeyen: [], etiket: [], bicim: [], eklenecek: [] };
  const isle = (id, t) => {
    const r = donusturucu(t);
    if (r.degisen && iz(t) !== iz(r.metin)) { s.bicim.push(id); return { ...r, degisen: 0, metin: t }; }
    s.bilinmeyen.push(...(r.bilinmeyen ?? []).map((w) => `${id}: ${w}`));
    s.etiket.push(...(r.etiket ?? []).map((w) => `${id}: ${w}`));
    if (r.degisen) { s.birim++; s.sozcuk += r.degisen; }
    return r;
  };
  for (const [id, y] of yuklu) { const r = isle(id, y.t); if (r.degisen) y.t = r.metin; }
  for (const { u, t } of oyun) {
    if (yuklu.has(u.id)) continue;
    const r = isle(u.id, t);
    if (r.degisen) s.eklenecek.push({ u, eski: t, yeni: r.metin });
  }
  return s;
}

export function koruListesi(adlar, kokBul) {
  const sozcuk = /[\p{L}]+(?:['’][\p{L}]+)?/gu;
  return [...new Set(adlar.map((a) => a.trim()).filter((a) => a && (a.match(sozcuk) ?? []).some((w) => kokBul(w))))]
    .sort((a, b) => b.length - a.length || a.localeCompare(b));
}

const YAMA_KLASOR = ["data/balance/turkish", "data/statdescriptions"];
const YAMA_UZANTI = /\.(datc64|datcl64|csd)$/i;
function fazlaDosyalar(kok, yazilan) {
  const yaz = new Set([...yazilan].map((y) => path.resolve(y).toLowerCase()));
  const fazla = [], yabanci = [];
  const gez = (k) => {
    for (const g of fs.readdirSync(k, { withFileTypes: true })) {
      const y = path.join(k, g.name);
      if (g.isDirectory()) { gez(y); continue; }
      const goreli = path.relative(kok, y).split(path.sep).join("/");
      const uygun = YAMA_UZANTI.test(g.name) && YAMA_KLASOR.some((d) => goreli.toLowerCase().startsWith(d + "/"));
      if (!uygun) yabanci.push(goreli);
      else if (!yaz.has(path.resolve(y).toLowerCase())) fazla.push(goreli);
    }
  };
  if (fs.existsSync(kok)) gez(kok);
  return { fazla: fazla.sort(), yabanci: yabanci.sort() };
}

function bosKlasorleriSil(kok, ic = kok) {
  let say = 0;
  for (const g of fs.readdirSync(ic, { withFileTypes: true })) if (g.isDirectory()) say += bosKlasorleriSil(kok, path.join(ic, g.name));
  if (ic !== kok && fs.readdirSync(ic).length === 0) { fs.rmdirSync(ic); say++; }
  return say;
}

function argv(ad, vars) { const i = process.argv.indexOf(ad); return i > 0 ? process.argv[i + 1] : vars; }
const okuJsonl = (y) => fs.readFileSync(y, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const csdMetin = (b) => (b[0] === 0xff && b[1] === 0xfe ? b.toString("utf16le") : b.toString("utf8"));

export function ceviriYukle(C) {
  const yuklu = new Map();
  for (const b of BOLUMLER) {
    if (!ZORUNLU.includes(b) && !fs.existsSync(path.join(C, "girdi", b + ".jsonl"))) continue;
    const tr = new Map(okuJsonl(path.join(C, "cikti/birlesik", b + ".jsonl")).map((x) => [x.id, x.tr]));
    for (const u of okuJsonl(path.join(C, "girdi", b + ".jsonl"))) {
      const t = tr.get(u.id);
      if (t === undefined) throw new Error(`çevirisi yok: ${u.id}`);
      if (yuklu.has(u.id)) throw new Error(`iki bölümde aynı kimlik: ${u.id}`);
      yuklu.set(u.id, { u, t });
    }
  }
  return yuklu;
}

async function main() {
  const K = argv("--kaynak", "C:/poe2-tr-font/cikarilan");
  const D = argv("--datcl", "C:/poe2-tr-font/olcum-datcl");
  const C = argv("--ceviri", "C:/poe2-tr-font/ceviri");
  const A = argv("--adlar", null);
  const CU = argv("--cumle", null);
  if (CU && !A) throw new Error("--cumle yalnızca --adlar ile (asıl yamaya girmez)");
  const OY = argv("--oyun", "C:/poe2-tr-font/oyun-gozden");
  const R = process.argv.includes("--renk");
  const ANA = "C:/poe2-tr-font/yama", ADK = "C:/poe2-tr-font/yama-ad-ingilizce";
  const O = argv("--cikti", (A ? ADK : ANA) + (R ? "-renkli" : ""));
  if (R && [ANA, ADK].some((k) => path.resolve(O).toLowerCase() === path.resolve(k).toLowerCase()))
    throw new Error("--renk çıktısı renksiz yamanın klasörü olamaz (iki yama ayrı kalır)");
  if (path.resolve(O).toLowerCase().startsWith(path.resolve(fileURLToPath(new URL("..", import.meta.url))).toLowerCase()))
    throw new Error("çıktı oyun klasörünün içinde olamaz");
  if (A && path.resolve(O).toLowerCase() === path.resolve(ANA).toLowerCase())
    throw new Error("--adlar çıktısı asıl yamanın klasörü olamaz (iki yama ayrı kalır)");

  const tablo = new Map(), csd = new Map(), yuklu = ceviriYukle(C);
  let birimSay = 0;
  const hatalar = [];
  const B = path.join(K, "data/balance");
  const okuT = (y) => (fs.existsSync(y) ? tabloOku(fs.readFileSync(y)) : null);
  let cumle = null;
  if (CU) {
    cumle = cumleKatmani(yuklu, { girdi: okuJsonl(path.join(CU, "girdi.jsonl")), birlesik: okuJsonl(path.join(CU, "birlesik.jsonl")) });
    hatalar.push(...cumle.hata);
    const trSut = new Map();
    for (const { u, taban } of cumle.eklenen) {
      if (u.tur === "csd") { if (JSON.stringify(u.mevcut) !== JSON.stringify(taban)) hatalar.push(`cümle katmanı: ${u.id} mevcut ≠ taban`); continue; }
      for (const [ad, p, r] of u.yerler) {
        const k = `${ad}:${p}`;
        if (!trSut.has(k)) { const t = okuT(path.join(B, "turkish", ad + ".datc64")); trSut.set(k, t && sutunMetinleri(t, p)); }
        if (trSut.get(k)?.[r] !== taban) { hatalar.push(`cümle katmanı eskimiş: ${u.id} ${ad} ${p}:${r} oyunun Türkçesi tabandan farklı`); break; }
      }
    }
    for (const x of cumle.eklenen) yuklu.set(x.u.id, x);
  }

  const tb = bicimTablosu(fs.readFileSync(new URL("./yuksek-dil-bicim.tsv", import.meta.url), "utf8"));
  hatalar.push(...tb.hata.map((x) => `biçim tablosu: ${x}`));
  let koru = [];
  if (A) {
    const hs = fs.readFileSync(A, "utf8").replace(/^\uFEFF/, "").split("\n");
    const enS = hs[0].split("\t").indexOf("İngilizce");
    if (enS < 0) throw new Error("harita başlığında yok: İngilizce");
    const adlar = hs.slice(1).map((l) => l.split("\t")[enS] ?? "");
    const ajanK = path.join(path.dirname(A), "ajan");
    if (fs.existsSync(ajanK)) for (const f of fs.readdirSync(ajanK).filter((x) => /^paket-\d+\.json$/.test(x)))
      for (const b of JSON.parse(fs.readFileSync(path.join(ajanK, f), "utf8")).birimler) adlar.push(...(b.adlar ?? []));
    koru = koruListesi(adlar, tb.kokBul);
  }
  const oyun = [];
  for (const b of ["arayuz", "konusma", "magaza", "ozellik"]) {
    const g = path.join(OY, "girdi", b + ".jsonl");
    if (!fs.existsSync(g)) { hatalar.push(`oyunun Türkçesi yok: ${g} (önce: node tools/oyun-tr-hazirla.mjs)`); continue; }
    const tr = new Map(okuJsonl(path.join(OY, "cikti/birlesik", b + ".jsonl")).map((x) => [x.id, x.tr]));
    for (const u of okuJsonl(g)) { if (!tr.has(u.id)) { hatalar.push(`oyunun Türkçesinde çevirisi yok: ${u.id}`); continue; } oyun.push({ u, t: tr.get(u.id) }); }
  }
  const yd = yuksekDilKatmani(yuklu, oyun, (t) => ceviriDonustur(t, tb, koru));
  hatalar.push(...yd.bilinmeyen.map((x) => `yüksek dil: biçim tablosunda yok (tools/yuksek-dil-bicim.tsv): ${x}`));
  hatalar.push(...yd.bicim.map((x) => `yüksek dil: dönüşüm biçimi bozdu (anahtar/etiket/yer tutucu), birim dönüşmedi: ${x}`));
  hatalar.push(...yd.etiket.map((x) => `yüksek dil: anahtarsız etikette kök (anahtar görünenle aynı, değiştirilemez): ${x}`));
  const trHucre = new Map();
  const oyundanEkle = async (katman, eklenecek) => {
    const tab = eklenecek.filter((x) => x.u.tur !== "csd"), cs = eklenecek.filter((x) => x.u.tur === "csd");
    for (const { u, eski, yeni } of tab) {
      let tutar = true;
      for (const [ad, p, r] of u.yerler) {
        const k = `${ad}:${p}`;
        if (!trHucre.has(k)) { const t = okuT(path.join(B, "turkish", ad + ".datc64")); trHucre.set(k, t && sutunMetinleri(t, p)); }
        if (trHucre.get(k)?.[r] !== eski) { hatalar.push(`${katman}: ${u.id} ${ad} ${p}:${r} oyunun Türkçesi oyun-gozden'dekinden farklı (eskimiş: node tools/oyun-tr-hazirla.mjs)`); tutar = false; break; }
      }
      if (tutar) yuklu.set(u.id, { u, t: yeni });
    }
    if (cs.length) {
      const { aktarSec } = await import("./oyun-tr-hazirla.mjs");
      const onb = new Map();
      const csdOku = (dosya) => { if (!onb.has(dosya)) onb.set(dosya, csdBloklari(csdMetin(fs.readFileSync(path.join(K, "data/statdescriptions", dosya))))); return onb.get(dosya); };
      const r = aktarSec(cs.map((x) => x.u), new Map(cs.map((x) => [x.u.id, x.eski])), new Map(cs.map((x) => [x.u.id, x.yeni])), csdOku, { bicimDenetimi: false });
      hatalar.push(...r.hata.map((x) => `${katman} (oyunun csd'si): ${x}`));
      const tr = new Map(r.cikti.map((x) => [x.id, x.tr]));
      for (const u of r.girdi) yuklu.set(u.id, { u, t: tr.get(u.id) });
    }
    return { tablo: tab.length, csd: cs.length };
  };
  const ydEk = await oyundanEkle("yüksek dil", yd.eklenecek);

  const bizimBaslik = new Map([...yuklu.values()].filter(({ u }) => u.tur !== "csd").flatMap(({ u, t }) => u.yerler.filter(([ad]) => ad === "keywordpopups").map(([, p, r]) => [`${p}:${r}`, t])));
  const bkBaslik = await baslikYukle(path.join(B, "turkish/keywordpopups.datc64"), bizimBaslik);
  const bk = yuksekDilKatmani(yuklu, oyun, (t) => baglantiDuzelt(t, bkBaslik), baglantiIzi);
  hatalar.push(...bk.bicim.map((x) => `bağlantı: düzeltme anahtar ya da yer tutucu kaybettirdi, birim değişmedi: ${x}`));
  const bkEk = await oyundanEkle("bağlantı", bk.eklenecek);

  let bagliPencere = 0;
  for (const { u, t } of yuklu.values()) {
    birimSay++;
    if (u.tur === "csd") { if (!csd.has(u.dosya)) csd.set(u.dosya, []); csd.get(u.dosya).push({ ...u, tr: t }); }
    else for (const [ad, p, r] of u.yerler) { if (!tablo.has(ad)) tablo.set(ad, []); const s = ad === "keywordpopups" && p === 16 ? sonuBagla(t) : t; if (s !== t) bagliPencere++; tablo.get(ad).push([p, r, s]); }
  }
  let hucre = 0, dosyaSay = 0;
  const yazilan = new Set();
  const kaynakOzet = new Map();
  const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
  const once = { tk: 0, ak: 0, ay: 0 }, sonra = { tk: 0, ak: 0, ay: 0 };

  let adSay = 0, adEzilen = 0;
  if (A) {
    const adlar = adHaritasi(fs.readFileSync(A, "utf8"));
    for (const [ad, liste] of adlar) {
      const en = okuT(path.join(B, ad + ".datc64"));
      const sut = new Map();
      for (const [p, r, s] of liste) {
        if (!sut.has(p)) sut.set(p, en && sutunMetinleri(en, p));
        const gercek = sut.get(p)?.[r];
        if (gercek !== s) { hatalar.push(`ad ${ad} ${p}:${r} haritada ${JSON.stringify(s)} · İngilizce tabloda ${JSON.stringify(gercek)}`); }
      }
      adSay += liste.length;
    }
    adEzilen = adUygula(tablo, adlar);
  }

  for (const [ad, deg] of [...tablo].sort()) {
    const ayni = new Map(); for (const [p, r, s] of deg) { const k = `${p}:${r}`; if (ayni.has(k) && ayni.get(k) !== s) hatalar.push(`${ad} ${k} iki farklı çeviri`); ayni.set(k, s); }
    hucre += deg.length;
    for (const uz of ["datc64", "datcl64"]) {
      const kay = path.join(uz === "datc64" ? K : D, "data/balance/turkish", `${ad}.${uz}`);
      if (!fs.existsSync(kay)) { hatalar.push(`kaynak yok: ${kay}`); continue; }
      const eski = fs.readFileSync(kay);
      const yeni = tabloYaz(eski, uz, deg);
      hatalar.push(...dogrulaTablo(eski, yeni, uz, deg).map((x) => `${ad}.${uz}: ${x}`));
      const hedef = path.join(O, "data/balance/turkish", `${ad}.${uz}`);
      fs.mkdirSync(path.dirname(hedef), { recursive: true });
      fs.writeFileSync(hedef, yeni);
      yazilan.add(hedef);
      kaynakOzet.set(`data/balance/turkish/${ad}.${uz}`, sha(eski));
      dosyaSay++;
      if (uz === "datc64") {
        const en = okuT(path.join(B, ad + ".datc64")), de = okuT(path.join(B, "german", ad + ".datc64"));
        const say = (s) => s.sutunlar.reduce((t, c) => t + c.kesin, 0);
        once.tk += say(tabloKarsilastir(en, tabloOku(eski), de, ad));
        sonra.tk += say(tabloKarsilastir(en, tabloOku(fs.readFileSync(hedef)), de, ad));
      }
    }
  }
  let blokSay = 0, renkDeger = 0, renkDosya = 0;
  const renkle = (dosya, eski) => {
    if (!R) return eski;
    if (RENK_HEPSI.some((r) => eski.includes(r))) { hatalar.push(`${dosya}: kaynakta zaten renk etiketimiz var (renksiz denetimi yanılır)`); return eski; }
    const y = degerleriRenkle(eski);
    if (renksiz(y) !== eski) hatalar.push(`${dosya}: renk etiketi geri alınınca metin aynı değil`);
    if (csdBloklari(y).length !== csdBloklari(eski).length) hatalar.push(`${dosya}: renkten sonra blok sayısı değişti`);
    const n = (y.match(RENKLI) || []).length;
    if (n) { renkDeger += n; renkDosya++; }
    return y;
  };
  for (const [dosya, birimler] of [...csd].sort()) {
    const kay = path.join(K, "data/statdescriptions", dosya);
    const eskiB = fs.readFileSync(kay);
    const eski = csdMetin(eskiB);
    const r = csdYaz(eski, birimler);
    if (r.hata?.length) hatalar.push(...r.hata.map((x) => `${dosya}: ${x}`));
    if (!r.metin) continue;
    hatalar.push(...dogrulaCsd(eski, r.metin, birimler, r.hedefler).map((x) => `${dosya}: ${x}`));
    blokSay += r.hedefler.size;
    const son = renkle(dosya, r.metin);
    const hedef = path.join(O, "data/statdescriptions", dosya);
    fs.mkdirSync(path.dirname(hedef), { recursive: true });
    fs.writeFileSync(hedef, eskiB[0] === 0xff ? Buffer.from(son, "utf16le") : Buffer.from(son, "utf8"));
    yazilan.add(hedef);
    kaynakOzet.set(`data/statdescriptions/${dosya}`.replace(/\\/g, "/"), sha(eskiB));
    dosyaSay++;
    const geri = renksiz(csdMetin(fs.readFileSync(hedef)));
    if (geri !== r.metin) hatalar.push(`${dosya}: diskten geri okunan farklı`);
    const o = csdKarsilastir(eski, dosya), s = csdKarsilastir(geri, dosya);
    once.ak += o.kesin; once.ay += o.yarim; sonra.ak += s.kesin; sonra.ay += s.yarim;
  }

  if (R) {
    const kok = path.join(K, "data/statdescriptions"), liste = [];
    (function gez(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const y = path.join(d, e.name); if (e.isDirectory()) gez(y); else if (e.name.endsWith(".csd")) liste.push(path.relative(kok, y)); } })(kok);
    const yazildi = new Set([...csd.keys()].map((x) => path.normalize(x).toLowerCase()));
    for (const dosya of liste.sort()) {
      if (yazildi.has(path.normalize(dosya).toLowerCase())) continue;
      const eskiB = fs.readFileSync(path.join(kok, dosya)), eski = csdMetin(eskiB), son = renkle(dosya, eski);
      if (son === eski) continue;
      const hedef = path.join(O, "data/statdescriptions", dosya);
      fs.mkdirSync(path.dirname(hedef), { recursive: true });
      fs.writeFileSync(hedef, eskiB[0] === 0xff ? Buffer.from(son, "utf16le") : Buffer.from(son, "utf8"));
      if (renksiz(csdMetin(fs.readFileSync(hedef))) !== eski) hatalar.push(`${dosya}: diskten geri okunan farklı`);
      yazilan.add(hedef);
      kaynakOzet.set(`data/statdescriptions/${dosya}`.replace(/\\/g, "/"), sha(eskiB));
      dosyaSay++;
    }
  }

  const { fazla, yabanci } = fazlaDosyalar(O, yazilan);
  if (yabanci.length) hatalar.push(...yabanci.map((y) => `çıktı klasöründe yama dışı dosya (silinmedi, temizlik yapılmadı): ${y}`));
  else for (const y of fazla) fs.rmSync(path.join(O, y));
  const silinen = yabanci.length ? 0 : fazla.length;
  const bosKlasor = silinen ? bosKlasorleriSil(O) : 0;

  const kaynakYol = path.resolve(O) + ".kaynak.tsv";
  fs.writeFileSync(kaynakYol, "yol\tsha256\n" + [...kaynakOzet].sort().map(([y, h]) => `${y}\t${h}\n`).join(""));
  if (kaynakOzet.size !== dosyaSay) hatalar.push(`kaynak özeti ${kaynakOzet.size} ≠ yazılan dosya ${dosyaSay}`);

  const csdBirim = [...csd.values()].reduce((t, l) => t + l.length, 0);
  console.log(`BİRİM: ${birimSay} · tablo hücresi ${hucre} (${tablo.size} tablo × 2 biçim) · csd birimi ${csdBirim} → yazılan blok ${blokSay} (${csd.size} dosya)`);
  console.log(`DOSYA: ${dosyaSay} yazıldı → ${O} · önceki koşudan kalan ${silinen} dosya silindi${silinen ? ": " + fazla.slice(0, 10).join(", ") + (fazla.length > 10 ? " …" : "") + ` (boş kalan ${bosKlasor} klasör de)` : ""}`);
  console.log(`KAYNAK ÖZETİ: ${kaynakOzet.size} dosya → ${kaynakYol} (kurulum bu dosyalar oyundakiyle aynı değilse çeviriyi kurmaz)`);
  if (cumle) console.log(`CÜMLE KATMANI: ${cumle.ezilen} birimin çevirisi ezildi · oyunun kendi Türkçesinden ${cumle.eklenen.length} birim eklendi (cümle içindeki adlar İngilizce)`);
  console.log(`YÜKSEK DİL: ${yd.birim} birimde ${yd.sozcuk} sözcük dönüştü · oyunun kendi Türkçesinden eklenen ${yd.eklenecek.length} birim (tablo ${ydEk.tablo} · csd ${ydEk.csd})${A ? ` · korunan İngilizce ad ${koru.length}` : ""} · bilinmeyen biçim ${yd.bilinmeyen.length} · anahtarsız etiket ${yd.etiket.length} · biçimi bozan ${yd.bicim.length}`);
  console.log(`SATIR SONU: ${bagliPencere} açıklama penceresinde paragrafın son sözcükleri birbirine bağlandı (tek sözcük alta kalmasın)`);
  console.log(`BAĞLANTI YERİ: ${bk.birim} birimde ${bk.sozcuk} düzeltme (yarım bağlantı tamamlandı / "ilave" başa alındı) · oyunun kendi Türkçesinden eklenen ${bk.eklenecek.length} birim (tablo ${bkEk.tablo} · csd ${bkEk.csd}) · anahtar kaybettiren ${bk.bicim.length}`);
  if (R) console.log(`RENKLİ DEĞER: ${renkDeger} değer sarı · ${renkDosya} csd dosyası (çevirinin dokunmadıkları dahil)`);
  if (A) console.log(`ADLAR İNGİLİZCE:${adSay} hücre (bunlardan ${adEzilen} hücrede çeviri vardı, ad onu ezdi) · ölçümdeki "kesin eksik" artışı bu hücrelerden: bilerek İngilizce`);
  console.log(`ÖLÇÜM (ceviri-olcum fonksiyonlarıyla, önce → sonra): tablo kesin eksik ${once.tk} → ${sonra.tk} · csd kesin eksik ${once.ak} → ${sonra.ak} · csd yarım satır ${once.ay} → ${sonra.ay}`);
  if (hatalar.length) { console.log(`HATA: ${hatalar.length}`); for (const x of hatalar.slice(0, 30)) console.log("  ✗ " + x); }
  console.log(hatalar.length || blokSay !== csdBirim ? "HÜKÜM: SORUNLU" : "HÜKÜM: TEMİZ — oyuna yazılmadı, yalnızca çıktı klasörü");
  process.exitCode = hatalar.length || blokSay !== csdBirim ? 1 : 0;
}

function tabloKur(uz, satirlar) {
  const veri = [Buffer.alloc(8, 0xbb)]; let boy = 8; const konum = new Map(); const sat = [];
  for (const row of satirlar) {
    const r = Buffer.alloc(16);
    row.forEach((s, j) => {
      if (!konum.has(s)) { const b = Buffer.concat([KOD[uz].kodla(s), SON]); konum.set(s, boy); veri.push(b); boy += b.length; }
      r.writeBigUInt64LE(BigInt(konum.get(s)), j * 8);
    });
    sat.push(r);
  }
  const bas = Buffer.alloc(4); bas.writeUInt32LE(satirlar.length);
  return Buffer.concat([bas, ...sat, ...veri]);
}

function sina() {
  let hata = 0;
  const ok = (ad, k, ayr = "") => { console.log(`${k ? "✓" : "✗"} ${ad} ${ayr}`); if (!k) hata++; };
  for (const uz of ["datc64", "datcl64"]) {
    const eski = tabloKur(uz, [["Fire", "Hello world"], ["Fire", "Cold"], ["x", "Fire"]]);
    const deg = [[0, 0, "Ateş 𝄞"], [8, 0, "Merhaba dünya\r\nİkinci satır"]];
    const yeni = tabloYaz(eski, uz, deg);
    ok(`${uz} doğrulama temiz`, dogrulaTablo(eski, yeni, uz, deg).length === 0, JSON.stringify(dogrulaTablo(eski, yeni, uz, deg)));
    const t = tabloOku(yeni);
    ok(`${uz} paylaşılan metin korunur`, KOD[uz].oku(t, Number(t.buf.readBigUInt64LE(4 + 16))) === "Fire" && KOD[uz].oku(t, Number(t.buf.readBigUInt64LE(4 + 32 + 8))) === "Fire");
    const yanlis = tabloYaz(eski, uz, [[0, 1, "Ateş 𝄞"], [8, 0, "Merhaba dünya\r\nİkinci satır"]]);
    ok(`${uz} karşı test: yanlış hücre yakalanır`, dogrulaTablo(eski, yanlis, uz, deg).length > 0);
    const boz = Buffer.from(yeni); boz[4 + 16 + 3] ^= 1;
    ok(`${uz} karşı test: hedef dışı bayt yakalanır`, dogrulaTablo(eski, boz, uz, deg).some((x) => x.includes("dışında")));
    const sonlu = Buffer.from(eski); const st = tabloOku(sonlu); sonlu.writeBigUInt64LE(BigInt(st.veriBoy), 4 + 2 * 16 + 8);
    const sy = tabloYaz(sonlu, uz, deg), syt = tabloOku(sy);
    ok(`${uz} dosya sonu işareti yeni sona taşınır`, sy.readBigUInt64LE(4 + 2 * 16 + 8) === BigInt(syt.veriBoy) && syt.veriBoy > st.veriBoy && dogrulaTablo(sonlu, sy, uz, deg).length === 0, JSON.stringify(dogrulaTablo(sonlu, sy, uz, deg)));
    const eskiDavranis = Buffer.from(sy); eskiDavranis.writeBigUInt64LE(BigInt(st.veriBoy), 4 + 2 * 16 + 8);
    ok(`${uz} karşı test: taşınmamış dosya sonu işareti yakalanır`, dogrulaTablo(sonlu, eskiDavranis, uz, deg).some((x) => x.includes("dışında")));
  }
  if (sutunMetinleri(tabloOku(tabloYaz(tabloKur("datc64", [["Fire", "Ab"], ["Cold", "Cd"]]), "datc64", [[0, 0, "Ateş"]])), 0)?.[0] !== "Ateş") { console.log("✗ ölçüm aracı yazılanı okuyamıyor"); hata++; }
  else console.log("✓ ölçüm aracı (sutunMetinleri) yazılan .datc64'ü okuyor");

  const csd = "\uFEFFinclude \"x.csd\"\n\nno_description q\r\ndescription\r\n\t1 a_stat\r\n\t2\r\n\t\t1|# \"{0}% more\"\r\n\t\t#|-1 \"{0}% less\" negate 1\r\n\tlang \"German\"\r\n\t1\r\n\t\t# \"x\"\r\n\r\n"
    + "description\r\n\t1 b_stat\r\n\t1\r\n\t\t# \"Hello\"\r\n\tlang \"Turkish\"\r\n\t1\r\n\t\t# \"Hello\"\r\n\tlang \"German\"\r\n\t1\r\n\t\t# \"Hallo\"\r\n\r\n"
    + "description\r\n\t1 c_stat\r\n\t1\r\n\t\t# \"Same\"\r\n";
  const b = [
    { kimlik: "a_stat", satirlar: [{ kosul: "1|#", en: "{0}% more", ek: "" }, { kosul: "#|-1", en: "{0}% less", ek: "negate 1" }], tr: ["%{0} daha fazla", "%{0} daha az"] },
    { kimlik: "b_stat", satirlar: [{ kosul: "#", en: "Hello", ek: "" }], mevcut: [{}], tr: ["Merhaba"] },
  ];
  const r = csdYaz(csd, b);
  ok("csd yazıldı", r.hata.length === 0 && r.hedefler.size === 2, JSON.stringify(r.hata));
  ok("csd doğrulama temiz", dogrulaCsd(csd, r.metin, b, r.hedefler).length === 0, JSON.stringify(dogrulaCsd(csd, r.metin, b, r.hedefler)));
  const yb = csdBloklari(r.metin);
  ok("csd kesin: Türkçe bloğun sonunda, ek korunur", yb[0].diller.join() === "German,Turkish" && r.metin.includes('\t\t#|-1 "%{0} daha az" negate 1\r\n\r\ndescription'));
  ok("csd yarım: Türkçe yerinde değişti, Almanca kaldı", yb[1].diller.join() === "Turkish,German" && yb[1].turkce[0] === "Merhaba");
  ok("csd dokunulmayan blok aynı", r.metin.endsWith('\t\t# "Same"\r\n'));
  ok("csd tek LF'li baş satırlar korunur", r.metin.startsWith('\uFEFFinclude "x.csd"\n\nno_description q\r\ndescription\r\n'));
  const sonda = csdYaz("description\r\n\t1 z\r\n\t1\r\n\t\t# \"Z\"", [{ kimlik: "z", satirlar: [{ kosul: "#", en: "Z", ek: "" }], tr: ["Ze"] }]);
  ok("csd dosya sonunda satır sonu yoksa da eklenir", sonda.metin === 'description\r\n\t1 z\r\n\t1\r\n\t\t# "Z"\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "Ze"\r\n', JSON.stringify(sonda.metin));
  const boz = r.metin.replace('# "Same"', '# "Sama"');
  {
    const dc = 'description\r\n\t1 q\r\n\t1\r\n\t\t# "Q"\r\n\t\r\ndescription\r\n\t1 w\r\n\t1\r\n\t\t# "W"\r\n', du = [{ kimlik: "q", satirlar: [{ kosul: "#", en: "Q", ek: "" }], tr: ["Ku"] }], dr = csdYaz(dc, du);
    ok("csd dilsiz blok: boş satır denetimi bozmaz", dr.metin === dc.replace('"Q"\r\n', '"Q"\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "Ku"\r\n') && dogrulaCsd(dc, dr.metin, du, dr.hedefler).length === 0, JSON.stringify(dr.metin));
    ok("csd dilsiz blok karşı test: değişen İngilizce yakalanır", dogrulaCsd(dc, dr.metin.replace('# "Q"', '# "QQ"'), du, dr.hedefler).some((x) => x.includes("İngilizce")) && dogrulaCsd(dc, dr.metin.replace('# "W"\r\n', '# "W"\r\n\r\n'), du, dr.hedefler).length > 0);
  }
  ok("csd karşı test: hedef dışı değişiklik yakalanır", dogrulaCsd(csd, boz, b, r.hedefler).some((x) => x.includes("İngilizce")));
  const cift = "description\r\n\t1 d\r\n\t1\r\n\t\t# \"D\"\r\n\tlang \"German\"\r\n\t1\r\n\t\t# \"x\"\r\n\r\ndescription\r\n\t1 d\r\n\t1\r\n\t\t# \"D\"\r\n\tlang \"German\"\r\n\t1\r\n\t\t# \"y\"\r\n";
  const db = { kimlik: "d", satirlar: [{ kosul: "#", en: "D", ek: "" }], tr: ["Dé"] };
  const ci = csdYaz(cift, [{ ...db, blok: 1 }]);
  ok("csd blok sırası verilince ikinci kopya hedeflenir", csdBloklari(ci.metin)[0].diller.join() === "German" && csdBloklari(ci.metin)[1].diller.join() === "German,Turkish");
  ok("csd blok sırası tutmazsa reddedilir", csdYaz(cift, [{ ...db, blok: 5 }]).hata.length === 1);
  ok("csd karşı test: kaçışsız tırnak reddedilir", csdYaz(csd, [{ ...b[0], tr: ['a "b" c', "d"] }]).hata.length === 1);
  ok("csd karşı test: eşleşmeyen İngilizce reddedilir", csdYaz(csd, [{ ...b[0], satirlar: [{ kosul: "#", en: "x", ek: "" }], tr: ["y"] }]).hata.length === 1);
  const ys = (kosul, tr, ek = "") => turkceSatirlar({ kimlik: "y", satirlar: [{ kosul, en: "x", ek }], tr: [tr] });
  const js = (x) => JSON.stringify(x);
  ok("yüzde: iki işaret → satır bölünür", js(ys("#", "Dirence %{0:+d}")) === js([{ kosul: "0|#", ek: "", tr: "Dirence +%{0}" }, { kosul: "#|-1", ek: "negate 1", tr: "Dirence -%{0}" }]), js(ys("#", "Dirence %{0:+d}")));
  ok("yüzde: !0 → 1|# ve #|-1, öteki ek korunur", js(ys("!0", "a %{0:+d}", "divide_by_one_hundred 1").map((x) => x.kosul + "/" + x.ek)) === js(["1|#/divide_by_one_hundred 1", "#|-1/divide_by_one_hundred 1 negate 1"]));
  ok("yüzde: yalnız artı → koşul aynı", js(ys("1|99 gem_quality", "Şans %{0:+d}")) === js([{ kosul: "1|99 gem_quality", ek: "", tr: "Şans +%{0}" }]));
  ok("yüzde: yalnız eksi → -% + negate", js(ys("#|-1", "a %{0:+d}")) === js([{ kosul: "#|-1", ek: "negate 1", tr: "a -%{0}" }]));
  ok("yüzde: eksi + negate (ekranda artı) → +%", js(ys("#|-1", "a %{0:+d} daha fazla", "negate 1")) === js([{ kosul: "#|-1", ek: "negate 1", tr: "a +%{0} daha fazla" }]));
  ok("yüzde: #|99 → 0|99 ve #|-1", js(ys("#|99", "a %{0:+d}").map((x) => x.kosul)) === js(["0|99", "#|-1"]));
  const cok = ys("!0 !0 0", "a %{0:+d} b %{1:+d}");
  ok("yüzde: iki değer → 4 satır, doğru sırada", js(cok.map((x) => x.kosul + "|" + x.tr + "|" + x.ek)) === js(["1|# 1|# 0|a +%{0} b +%{1}|", "1|# #|-1 0|a +%{0} b -%{1}|negate 2", "#|-1 1|# 0|a -%{0} b +%{1}|negate 1", "#|-1 #|-1 0|a -%{0} b -%{1}|negate 2 negate 1"]), js(cok));
  ok("yüzde: {:+d}% örtük sıra örtük kalır", ys("1|#", "a {:+d}% b {}")[0].tr === "a +%{} b {}");
  ok("yüzde: yüzdesiz {0:+d} dokunulmaz", js(ys("#", "{0:+d} saniye")) === js([{ kosul: "#", ek: "", tr: "{0:+d} saniye" }]));
  ok("seçim: düz değer → iki satır, işaretsiz, sözcük işarete göre", js(ys("#", "Kuvvetini {0:+d} «artırır|azaltır»")) === js([{ kosul: "0|#", ek: "", tr: "Kuvvetini {0} artırır" }, { kosul: "#|-1", ek: "negate 1", tr: "Kuvvetini {0} azaltır" }]), js(ys("#", "Kuvvetini {0:+d} «artırır|azaltır»")));
  ok("seçim: yüzdeli değer de işaretsiz (yön sözcükte)", js(ys("#", "Direncini %{0:+d} «artırır|azaltır»").map((x) => x.tr)) === js(["Direncini %{0} artırır", "Direncini %{0} azaltır"]));
  ok("seçimsiz yüzde işaretini korur", js(ys("#", "Direnç %{0:+d}").map((x) => x.tr)) === js(["Direnç +%{0}", "Direnç -%{0}"]));
  ok("seçim: yalnız artı aralık → tek satır, koşul aynı", js(ys("1|#", "Sınırını {0:+d} «artırır|azaltır»")) === js([{ kosul: "1|#", ek: "", tr: "Sınırını {0} artırır" }]));
  ok("seçim: {0:-d} eksi değer → işaretsiz, azaltır", js(ys("-1000", "Aralığını {0:-d} saniye «artırır|azaltır»", "milliseconds_to_seconds_2dp_if_required 1")) === js([{ kosul: "-1000", ek: "milliseconds_to_seconds_2dp_if_required 1 negate 1", tr: "Aralığını {0} saniye azaltır" }]), js(ys("-1000", "Aralığını {0:-d} saniye «artırır|azaltır»", "milliseconds_to_seconds_2dp_if_required 1")));
  ok("seçim: negate'li eksi aralık (ekranda artı) → artı sözcüğü", ys("#|-1", "Hızını {0:+d} «artırır|azaltır»", "negate 1")[0].tr === "Hızını {0} artırır");
  ok("seçim: koşul öteki değerleri korur", js(ys("# 1|#", "{1} saniye boyunca {0:+d} «artırır|azaltır»").map((x) => x.kosul)) === js(["0|# 1|#", "#|-1 1|#"]));
  let atti = false; try { ys("#", "a {0:+d} b {1:+d} «x|y»"); } catch { atti = true; }
  ok("seçim karşı test: iki işaretli değer → hata", atti);
  atti = false; try { ys("#", "a {0} «x|y»"); } catch { atti = true; }
  ok("seçim karşı test: işaretli değer yok → hata", atti);
  atti = false; try { ys("#", "a %{0:+d}", "negate_and_double 1"); } catch { atti = true; }
  ok("yüzde karşı test: negate_and_double kaldırılamaz → hata", atti);
  atti = false; try { ys("#", "a %{0:+d} ({0})"); } catch { atti = true; }
  ok("yüzde karşı test: değer satırda iki kez → hata", atti);
  const yc = "description\r\n\t1 y\r\n\t1\r\n\t\t# \"{0:+d}% res\"\r\n\tlang \"German\"\r\n\t1\r\n\t\t# \"{0:+d}% Wid\"\r\n";
  const yu = { kimlik: "y", satirlar: [{ kosul: "#", en: "{0:+d}% res", ek: "" }], tr: ["Dirence %{0:+d}"] };
  const yr = csdYaz(yc, [yu]);
  ok("yüzde: csd'ye bölünmüş yazılır, doğrulama temiz", yr.metin.endsWith('\tlang "Turkish"\r\n\t2\r\n\t\t0|# "Dirence +%{0}"\r\n\t\t#|-1 "Dirence -%{0}" negate 1\r\n') && dogrulaCsd(yc, yr.metin, [yu], yr.hedefler).length === 0, js(yr.metin));
  const ham = yc + '\tlang "Turkish"\r\n\t1\r\n\t\t# "Dirence %{0:+d}"\r\n';
  ok("yüzde karşı test: dönüşmeden yazılmış blok yakalanır", dogrulaCsd(yc, ham, [yu], new Set([0])).some((x) => x.includes("çeviri okunamadı")));
  const ht = "\uFEFFkapsam\tkategori\ttablo\tsütun\tsatır\tsınıf\tcümle\tİngilizce\tTürkçe\n"
    + "ana\tyetenek\tactiveskills\t8\t0\ttek\tevet\tGround Slam\tYere Çarpma\n"
    + "ana\tnadir-ad\twords\t48\t3\ttr-cok\thayır\t Abyss\t Uçurum\n"
    + "ana\teşya\tbaseitemtypes\t32\t1\tayni\t-\tKaom\tKaom\n"
    + "hucre\tbüyü-eki\tmods\t98\t2\ttek\thayır\tof the Brute\tİzbandut\n"
    + "tr\tetki\tbuffdefinitions\t18\t4\ttek\tevet\tOnslaught\tHücum\n";
  const hm = adHaritasi(ht);
  ok("ad haritası: ana + hucre, TR ≠ EN, tr kapsamı dışarıda, baştaki boşluk korunur", js([...hm]) === js([["activeskills", [[8, 0, "Ground Slam"]]], ["words", [[48, 3, " Abyss"]]], ["mods", [[98, 2, "of the Brute"]]]]), js([...hm]));
  ok("ad haritası karşı test: \"soru\" kapsamlı eski harita reddedilir", (() => { try { adHaritasi(ht.replace("hucre\tbüyü", "soru\tbüyü")); return false; } catch { return true; } })());
  const tm = new Map([["activeskills", [[8, 0, "Yere Çarpma"], [16, 0, "Açıklama"]]]]);
  const ez = adUygula(tm, hm);
  ok("ad uygula: çeviri ezilir, öteki hücre kalır, yeni tablo eklenir", ez === 1 && js(tm.get("activeskills")) === js([[16, 0, "Açıklama"], [8, 0, "Ground Slam"]]) && tm.has("words"), js([...tm]));
  let atti2 = false; try { adHaritasi(ht.replace("\tsınıf\t", "\tsinif\t")); } catch { atti2 = true; }
  ok("ad haritası karşı test: başlık tutmazsa hata", atti2);
  ok("ad haritası karşı test: satır sonlu ad reddedilir", (() => { try { adHaritasi(ht.replace("Ground Slam", "Ground ⏎ Slam")); return false; } catch { return true; } })());
  const yk = () => new Map([["a:1", { u: { id: "a:1" }, t: "Yere Çarpma vurur" }], ["a:2", { u: { id: "a:2" }, t: ["x"] }]]);
  const y1 = yk();
  const c1 = cumleKatmani(y1, { girdi: [{ id: "oyun-a:9", tur: "tablo", yerler: [] }], birlesik: [{ id: "a:1", tr: "Ground Slam vurur", taban: "Yere Çarpma vurur" }, { id: "oyun-a:9", tr: "Spark", taban: "Kıvılcım" }] });
  ok("cümle katmanı: ana birim ezilir, oyun birimi eklenir", c1.hata.length === 0 && c1.ezilen === 1 && y1.get("a:1").t === "Ground Slam vurur" && c1.eklenen[0]?.u.id === "oyun-a:9" && js(y1.get("a:2").t) === js(["x"]), js(c1));
  const y2 = yk();
  const c2 = cumleKatmani(y2, { girdi: [], birlesik: [{ id: "a:1", tr: "Ground Slam vurur", taban: "Eski metin" }] });
  ok("cümle katmanı karşı test: eskimiş taban reddedilir, çeviri değişmez", c2.hata.length === 1 && /eskimiş/.test(c2.hata[0]) && y2.get("a:1").t === "Yere Çarpma vurur", js(c2.hata));
  const c3 = cumleKatmani(yk(), { girdi: [{ id: "oyun-a:8" }], birlesik: [{ id: "yok:1", tr: "x", taban: "y" }] });
  ok("cümle katmanı karşı test: bilinmeyen kimlik ve çevirisiz girdi reddedilir", c3.hata.length === 2, js(c3.hata));
  const ytb = bicimTablosu("maksimum\tmaksimum\tazami\nmeteor\tmeteor\tgöktaşı\nmeteor\tmeteors\t-\n");
  const yy = new Map([["a:1", { u: { id: "a:1" }, t: "Maksimum can" }], ["a:2", { u: { id: "a:2" }, t: ["x", "maksimum"] }], ["oyun-a:3", { u: { id: "oyun-a:3" }, t: "Maksimum (düzeltilmiş)" }]]);
  const yo = [{ u: { id: "oyun-a:3" }, t: "Maksimum (eski)" }, { u: { id: "oyun-a:4" }, t: "Maksimum mana" }, { u: { id: "oyun-a:5" }, t: "Değişmez" }];
  const yk1 = yuksekDilKatmani(yy, yo, (t) => ceviriDonustur(t, ytb));
  ok("yüksek dil: yüklü dönüşür, csd dizisi dahil; oyunun birimi yalnızca yüklüde yoksa ve değişirse eklenir",
    yy.get("a:1").t === "Azami can" && js(yy.get("a:2").t) === js(["x", "azami"]) && yy.get("oyun-a:3").t === "Azami (düzeltilmiş)"
    && js(yk1.eklenecek) === js([{ u: { id: "oyun-a:4" }, eski: "Maksimum mana", yeni: "Azami mana" }]) && yk1.birim === 4 && yk1.sozcuk === 4, js(yk1));
  const yk2 = yuksekDilKatmani(new Map([["b:1", { u: {}, t: "Maksimumlar [Meteor]" }]]), [], (t) => ceviriDonustur(t, ytb));
  ok("yüksek dil karşı test: tabloda olmayan biçim ve anahtarsız etiket kimliğiyle bildirilir", js(yk2.bilinmeyen) === js(["b:1: Maksimumlar"]) && js(yk2.etiket) === js(["b:1: [Meteor]"]), js(yk2));
  const yk3 = yuksekDilKatmani(new Map([["c:1", { u: {}, t: "a {0} [K|Maksimum] <b>{x}" }]]), [], () => ({ metin: "a {0} [K|Azami <b>{x}", degisen: 1, bilinmeyen: [], etiket: [] }));
  ok("yüksek dil karşı test: biçim izini bozan dönüşüm reddedilir, çeviri değişmez", js(yk3.bicim) === js(["c:1"]) && yk3.birim === 0, js(yk3));
  {
    const bb = new Map([["Cold", "Soğuk Hasarı"], ["Gain", "İlave X Olarak Hasar Kazanımı"]]);
    const gy = "hasarın %{0} kadarını [Cold|soğuk] hasarı olarak [Gain|kazanır]", gb = "hasarın %{0} kadarını [Gain|ilave] [Cold|soğuk hasarı] olarak kazanır";
    const by = new Map([["d:1", { u: { id: "d:1" }, t: gy }]]);
    const bo = [{ u: { id: "oyun-d:2" }, t: ["[Cold|Soğuk] hasarı", "x"] }, { u: { id: "oyun-d:3" }, t: "değişmez" }];
    const b1 = yuksekDilKatmani(by, bo, (t) => baglantiDuzelt(t, bb), baglantiIzi);
    ok("bağlantı katmanı: sırasız izle Gain yer değiştirir, oyunun birimi eklenir", by.get("d:1").t === gb && b1.bicim.length === 0
      && js(b1.eklenecek) === js([{ u: { id: "oyun-d:2" }, eski: ["[Cold|Soğuk] hasarı", "x"], yeni: ["[Cold|Soğuk hasarı]", "x"] }]), js(b1));
    const b2 = yuksekDilKatmani(new Map([["d:1", { u: {}, t: gy }]]), [], (t) => baglantiDuzelt(t, bb));
    ok("bağlantı katmanı karşı test: sıralı izle aynı düzeltme reddedilirdi", js(b2.bicim) === js(["d:1"]), js(b2));
    const b3 = yuksekDilKatmani(new Map([["d:1", { u: {}, t: "[Cold|soğuk] {0}" }]]), [], () => ({ metin: "soğuk {0}", degisen: 1 }), baglantiIzi);
    ok("bağlantı katmanı karşı test: anahtar kaybı sırasız izde de reddedilir", js(b3.bicim) === js(["d:1"]), js(b3));
  }
  {
    const Y = (s) => RENK_HEPSI.reduce((a, r) => a.replaceAll(r, "§"), s);
    const rc = [
      'description\r\n\t1 a\r\n\t2\r\n\t\t1|# "{0}% increased"\r\n\t\t#|-1 "{0}% reduced" negate 1',
      '\tlang "Turkish"\r\n\t5',
      '\t\t1|# "Ruh +%{0} artar"', '\t\t#|-1 "-%{0} ve {1:+d} [Fire|ateş %{0}]"', '\t\t# # "{0} ila {1} hasar, {0}–{1} ve {0}-{1} a-{0}"',
      '\t\t1 "<enchanted>{{Miktar %{0} artırılmış}}"', '\t\t# # table_only "Kurt [Limit|sınırı]@{0}"',
      '\tlang "German"\r\n\t1\r\n\t\t# "{0}% mehr"', "",
    ].join("\r\n");
    const rr = degerleriRenkle(rc), sat = Y(rr).split("\r\n");
    ok("renk: işaret ve % değerle boyanır", sat[7] === '\t\t1|# "Ruh §{{+%{0}}} artar"', sat[7]);
    ok("renk: eksi ve {1:+d} boyanır, bağlantı içi boyanmaz", sat[8] === '\t\t#|-1 "§{{-%{0}}} ve §{{{1:+d}}} [Fire|ateş %{0}]"', sat[8]);
    ok("renk: aralıkta her değer ayrı, ayraç ve harften sonraki - işaret sayılmaz", sat[9] === '\t\t# # "§{{{0}}} ila §{{{1}}} hasar, §{{{0}}}–§{{{1}}} ve §{{{0}}}-§{{{1}}} a-§{{{0}}}"', sat[9]);
    ok("renk: etiketli satır, table_only, İngilizce ve Almanca dokunulmaz", sat[10] === rc.split("\r\n")[10] && sat[11] === rc.split("\r\n")[11] && sat.slice(0, 5).join() === rc.split("\r\n").slice(0, 5).join() && sat[14] === '\t\t# "{0}% mehr"', JSON.stringify(sat));
    ok("renk: renksiz geri verir, blok sayısı aynı", renksiz(rr) === rc && csdBloklari(rr).length === csdBloklari(rc).length);
    const yon = (s, k = []) => { const m = [...s.matchAll(DEGER)][0]; return degerYonu(s, m.index + m[0].length, m[0], k); };
    ok("renk yönü: artış, azalış, aralık, bağlantı, işaret, koşul", js([yon("Hızını %{0} artırır"), yon("Hızını %{0} azaltır"), yon("Hasarı {0} ila {1} arttı"), yon("%{0} daha az hasar"), yon("{0} [Valour|yiğitlik] kazandırır"), yon("Ruh +%{0}"), yon("Zırh {0:+d}", ["#|-1"]), yon("Zırh {0:+d}", ["1|#"])]) === js([1, -1, 1, -1, 1, 1, -1, 1]));
    const fay = (s) => { const m = [...s.matchAll(DEGER)][0]; return azalmasiIyi(s, m.index, m.index + m[0].length); };
    ok("renk anlamı: azalması iyi olanlar", js(["Yeteneklerin [Cost|mana bedelini] %{0} azaltır", "%{0} azaltılmış mana bedeli", "Bu eşyanın nitelik gereksinimleri %{0} azaldı", "Aldığın fiziksel hasarı %{0} azaltır", "Üzerindeki [Chill|soğuma] süresini %{0} azaltır", "Yakındaki düşmanların hareket hızını %{0} azaltır", "Canavarlar %{0} daha fazla hasar verir", "%{0} daha az Elektrik Hasarı alırsın", "Her kullanımda tükettiği şarj %{0} azaldı", "İşe Alma Ücreti %{0} azaltılmış", "Lanet bölgeleri %{0} daha az gecikmeyle\\npatlar", "%{0} azaltılmış şişe şarjı kullanımı", "Bozulmuş Kan'dan gelen ilave can kaybını %{0} azaltır"].map(fay)) === js(Array(13).fill(1)));
    ok("renk anlamı karşı test: verimlilik, düşmana karşı, ganimet, düşmanın aldığı hasar, zehir başına", js(["Mana bedeli verimliliğini %{0} artırır", "Düşmanlara karşı hasarını %{0} artırır", "Öldürdüğün düşmanların düşürdüğü eşya nadirliğini %{0} artırır", "Yakındaki düşmanlar %{0} artırılmış hasar alır", "Üzerindeki zehir başına hasarını %{0} artırır", "Can bedeli olan yeteneklerle verdiğin hasarı %{0} artırır", "Azami canını %{0} artırır", "Kutsanmış Zemin düşmanlara %{0} azaltılmış hasar alımı uygular", "%{0} azaltılmış rezerve verimliliği", "Kazandığın şişe şarjlarını %{0} azaltır"].map(fay)) === js(Array(10).fill(0)) && fay("Oyuncu ve canavar hareket hızı %{0} arttı") === null);
    const renkOf = (s) => { const r = degerleriRenkle('description\r\n\t1 x\r\n\t1\r\n\t\t# "a"\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "' + s + '"'); return r.includes(RENK_ARTI) ? "▲" : r.includes(RENK_EKSI) ? "▼" : r.includes(RENK) ? "●" : "?"; };
    const bek = [["▲", "Minyonlara fazladan %{0} fiziksel hasar azaltımı kazandırır"], ["▼", "Canavar Fiziksel Hasar azaltımına +%{0}"], ["▲", "Düşmanlar %{0} daha uzun süre donmuş kalır"], ["▲", "Düşmanların hareketini %{0} yavaşlatır"],
      ["▼", "Sana yapılan vuruşların kritik hasar bonusunu %{0} artırır"], ["▲", "Desteklenen yeteneğin bekleme süresi %{0} daha hızlı dolar"], ["▼", "Alınan %{0} daha fazla ateş hasarı"], ["▲", "Vuruşta düşmanın her gücü için {0} hiddet kazanırsın"],
      ["▼", "Bu alandaki Büyülü Canavarlar saniye başına azami canlarının %{0} kadarını yeniler"], ["▲", "Bir Üst Düşman öldürünce {0} Onur yeniler"], ["▲", "Hiddetin doğal kaybı %{0} daha yavaş olur"], ["▼", "Tetiklenme aralığını {0} saniye artırır"], ["▲", "Patlama alanının yarıçapını {0} metre artırır"], ["▼", "O vuruşun hasarının %{0} kadarını daha alırsın"], ["▲", "Vuruşlardaki can kaybının %{0} kadarını engeller"], ["▲", "Fiziksel hasarının %{0} kadarını can olarak çalar"], ["▼", "Yuvarlanma mesafeni {0} metre azaltır"], ["●", "Atışları {0} metre uzağa atar"],
      ["▲", "Totemlerin kullandığı büyüler %{0} artırılmış hasar verir"], ["▲", "Yakın çevrendeki düşmanların\\nelemental durum etkisi eşiği %{0} daha düşük olur"], ["▼", "Canavarların azami canı %{0} artırılmış"], ["▲", "Desteklenen yetenek açıkken donarsan %{0} daha kısa süre donmuş kalırsın"],
      ["▼", "Haritalarındaki canavarlar için canavar özelliği başına %{0} artırılmış dayanırlık"], ["●", "Nadir canavarların etkililiğini %{0} artırır"], ["▲", "Canavarlardan düşen eşyalar için canavar özelliği başına %{0} artırılmış nadirlik"], ["▼", "Öldürücülüğü %{0} daha hızlı kaybedersin"]];
    bek.push(["▼", "Izaro'nun verdiği hasar %{0} artar"], ["▲", "Bu silahla düşman sersemleme eşiği %{0} azaldı"], ["▲", "Herhangi bir şişe etkisi süresince düşman sersemleme eşiğinde %{0} azalma"], ["▲", "Yaylarla %{0} azaltılmış düşman sersemleme eşiği"],
      ["▲", "En uzun mesafeden hücum edince, düşmanın sersemleme eşiğini düşürme etkisini %{0} artırır"], ["▲", "Sersemleme eşiğini %{0} artırır"], ["▼", "Sana yapılan saldırılara {0} ila {1} ateş hasarı ekler"], ["▼", "Vuruşların sana karşı kritik vuruş şansı %{0} artırılmış"],
      ["▲", "Üzerindeki Zamansal Zincir'in etkisi %{0} azaltılmış"], ["▼", "Üzerindeki güçlendirmelerin sona erme hızını %{0} artırır"], ["▲", "Üzerindeki güçlendirmelerin etkisini %{0} artırır"], ["▼", "Başıboş Sürgünler %{0} artan hasar verir"],
      ["▲", "Başıboş Sürgünler olağanüstü eşyalar düşürmek için %{0} artırılmış şansa sahiptir"], ["▼", "Minyonlar %{0} artan hasar alır"], ["▲", "Minyonlar %{0} artan yakın dövüş hasarı verir"], ["▲", "Desteklenen yetenekler %{0} artmış alan hasarı verir"],
      ["▼", "Enerji kalkanı dolumu %{0} daha geç başlar"], ["▲", "Kalıntılar %{0} daha uzaktan toplanabilir"], ["▲", "Direnç Açığı uygular, toplam soğuk direncini %{0} düşürür"], ["●", "Patlayıcı Tuzak fazladan {0} daha küçük patlamaya neden olur"],
      ["●", "Alev Saçan Yaylım atışları %{0} daha dar bir alana düşer"], ["▲", "Desteklenen yetenekte kusursuz zamanlama aralığı %{0} daha geniş olur"], ["●", "Bölgedeki Hezeyan sisi, oyunculara uyguladığı deliliği %{0} artırır"], ["▼", "Desteklenen yeteneği kullanırken\\nhareket hızındaki düşüş %{0} daha fazla olur"],
      ["▼", "Büyü yapma süresini {0} saniye artırır"], ["▲", "Büyü yapma hızını %{0} artırır"], ["▼", "Zehirlenme şansını %{0} artırır"], ["▲", "Yakındaki düşmanların vuruş alınca şoka girme şansını %{0} artırır"], ["▲", "Her saniyelik patlama süresi başına Parça yeteneklerinin etki alanını %{0} artırır"],
      ["▼", "Bomba patlama süresini %{0} artırır"], ["▼", "Şişelerin harcadığı şarjı %{0} artırır"], ["▲", "Dengesiz yarıklar, zamanlayıcı dolduktan sonra {0} saniye daha geç çöker"]);
    bek.push(["▲", "Herhangi bir [Attributes|niteliğini] 5 artırır"], ["▲", "Son zamanda bu tür hasarı %50 daha az alırsın"], ["▼", "Son zamanda bu tür hasarı %50 daha fazla alırsın"], ["▼", "Şişelerden kazandığın can %50 daha az olur"], ["▲", "Zırhının %100'ü elemental hasarı azaltır"],
      ["▼", "Hiçbir hasar türünü %50'den fazla azaltamazsın"], ["●", "Kaybedilen mana, azami değerinin %90'ından fazlayken"], ["●", "Bu şansın %100'ü aşan kısmı kadar ek kritik vuruş şansı kazandırır"], ["▲", "Yetenekler\\n• %50 daha az bedel ister"], ["▼", "Azami canın 1 olur"], ["●", "Her 25 mana yenilenmesi için"], ["●", "Son 1 saniye içinde vurduysan"],
      ["▲", "Aldığın fiziksel hasarın %{0} kadarını daha önler"], ["▲", "Düşmanı soğutarak eylem hızını %30 azaltırsın"], ["▼", "Son zamanlarda ceset harcamadıysan aldığın hasar %10 daha fazla olur"], ["●", "Vurunca 4 saniyelik Akın kazanırsın"], ["?", "Mızrak saldırılarına %1% ila %2% ateş hasarı ekler"], ["?", "Hasarı 2x olur"], ["▲", "Zırhının %100 kadarı kaos hasarına karşı da korur"], ["▲", "Zırhının %{0} kadarıyla savunursun"], ["▼", "Tutuşturulan düşmanların Ateş Direnci +%{0} olur"], ["▲", "Yakınındaki her düşman için, aldığın fiziksel hasarın\\n%{0} kadarını daha önler"]);
    ok("renk: ondalık sayı bölünmez, birim bitişik olabilir, satır başındaki sayı boyanır", js(["Her 0,1sn", "a\\n10'a ulaşınca", "2.5 m ve 1.000"].map((x) => degerleriRenkle('description\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "' + x + '"').match(/\{\{.*?\}\}/g))) === js([["{{0,1}}"], ["{{10}}"], ["{{2.5}}", "{{1.000}}"]]));
    const ters = bek.filter(([r, s]) => renkOf(s) !== r).map(([r, s]) => renkOf(s) + " (beklenen " + r + ") " + s);
    ok("renk: okuma örnekleri", ters.length === 0, ters.join(" | "));
    const rk = (s) => Y(degerleriRenkle('description\r\n\t1 x\r\n\t1\r\n\t\t# "a"\r\n\tlang "Turkish"\r\n\t1\r\n\t\t# "' + s + '"')).split("\r\n").at(-1).trim().slice(3, -1), kosullu = "<if:MS>{{Hasarını %{0} artırır}}<else>{{Hasarı {0}}}";
    ok("renk: koşullu satırın iki kolu ayrı boyanır · karşı: tek ayraç, else'siz", rk(kosullu) === "<if:MS>{{Hasarını §{{%{0}}} artırır}}<else>{{Hasarı §{{{0}}}}}" && renksiz(degerleriRenkle(kosullu)) === kosullu && rk("<if:MS>{%{0} artırır}<else>{%{0} arttı}") === "<if:MS>{%{0} artırır}<else>{%{0} arttı}" && rk("<if:MS>{{%{0} artırır}}") === "<if:MS>{{%{0} artırır}}", rk(kosullu));
    const uc = "<if:AD>{{Silahın hasarını {0:+d} «artırır|azaltır»}}<elif:OZ>{{Hasarı {0:+d} «artırır|azaltır»}}<else>{{Silahın hasarı {0:+d} «arttı|azaldı»}}";
    ok("koşullu satır: üç kol birlikte bölünür (artı/eksi)", js(turkceSatirlar({ kimlik: "x", satirlar: [{ kosul: "#", en: "{0:+d} a", ek: "" }], tr: [uc] }).map((x) => x.tr)) === js(["<if:AD>{{Silahın hasarını {0} artırır}}<elif:OZ>{{Hasarı {0} artırır}}<else>{{Silahın hasarı {0} arttı}}", "<if:AD>{{Silahın hasarını {0} azaltır}}<elif:OZ>{{Hasarı {0} azaltır}}<else>{{Silahın hasarı {0} azaldı}}"]));
    ok("renk yönü karşı test: süre, koşul, şans ve olumsuz fiil sarı kalır", js([yon("{0} saniyede bir güç yükü kazandırır"), yon("{0} metre içindeki düşmanları azaltır"), yon("%{0} şansla yük kazandırır"), yon("%{0} azaltmaz"), yon("Zırh {0:+d}", ["#"])]) === js([0, 0, 0, 0, 0]));
    ok("renk karşı test: bozuk etiket renksiz denetiminde yakalanır", renksiz(rr.replace("{{+%{0}}}", "{{+%{0}}")) !== rc);
  }
  ok("biçim izi: sözcük değişimi izi bozmaz, csd dizisi satır satır", bicimIzi(["[A|Maksimum] {0:+d}\\n<rgb(1,2,3)>{x}", "y"]) === bicimIzi(["[A|Azami] {0:+d}\\n<rgb(1,2,3)>{z}", "q"]) && bicimIzi(["a", "{0}"]) !== bicimIzi(["a {0}", ""]));
  const kl = koruListesi(["Meteor", "Meteors", " Limitless Pursuit", "Ground Slam", "Meteors", ""], (w) => ["meteor", "limit"].find((k) => w.toLowerCase().startsWith(k)) ?? null);
  ok("koru listesi: kök taşıyan adlar, tekilleşmiş, uzun önce", js(kl) === js(["Limitless Pursuit", "Meteors", "Meteor"]), js(kl));
  ok("koru: korunan ad dönüşmez, aynı cümledeki sıradan sözcük dönüşür", ceviriDonustur("Meteor çağırır, meteor düşer", ytb, kl).metin === "Meteor çağırır, göktaşı düşer");

  const sb = sonuBagla("Büyülü eşyada en fazla 2 özellik bulunur: 1 önek ve 1 sonek.\nKısa bir satır.\nHer vuruş [Critical Hit|kritik vuruş şansını] <b c>{çok} [Spell Damage]");
  ok("satır sonu: son üç sözcük bağlanır, kısa paragraf ve etiket içi değişmez", sb === "Büyülü eşyada en fazla 2 özellik bulunur: 1 önek ve\u00a01\u00a0sonek.\nKısa bir satır.\nHer vuruş [Critical Hit|kritik vuruş\u00a0şansını] <b c>{çok}\u00a0[Spell Damage]" || sb.replace(/\u00a0/g, "~"), sb.replace(/\u00a0/g, "~"));
  ok("satır sonu: boşluk geri çevrilince metin aynı", sb.replace(/\u00a0/g, " ") === "Büyülü eşyada en fazla 2 özellik bulunur: 1 önek ve 1 sonek.\nKısa bir satır.\nHer vuruş [Critical Hit|kritik vuruş şansını] <b c>{çok} [Spell Damage]");
  ok("satır sonu: uzun sözcüklerde yalnızca son iki sözcük", sonuBagla("bu bir deneme cümlesi olarak karşılaştırılamayacaklarından değiştirilemeyebilirler").split("\u00a0").length === 2);

  const gk =fs.mkdtempSync(path.join(os.tmpdir(), "ceviri-yaz-sina-"));
  try {
    const dy = (g) => { const y = path.join(gk, g); fs.mkdirSync(path.dirname(y), { recursive: true }); fs.writeFileSync(y, "x"); return y; };
    const a = dy("data/balance/turkish/a.datc64"), b2 = dy("data/balance/turkish/A2.DATCL64");
    dy("data/balance/turkish/eski.datc64"); dy("data/statdescriptions/alt/eski.csd"); const c = dy("data/statdescriptions/c.csd");
    const f1 = fazlaDosyalar(gk, [a, b2.toLowerCase(), c]);
    ok("eski dosya: yazılmayanlar bulunur (alt klasör dahil), yazılanlar (harf büyüklüğü farklı da) kalır",
      js(f1) === js({ fazla: ["data/balance/turkish/eski.datc64", "data/statdescriptions/alt/eski.csd"], yabanci: [] }), js(f1));
    ok("eski dosya karşı test: hepsi yazıldıysa fazla yok", fazlaDosyalar(gk, [a, b2, c, path.join(gk, "data/balance/turkish/eski.datc64"), path.join(gk, "data/statdescriptions/alt/eski.csd")]).fazla.length === 0);
    dy("notlar.txt"); dy("data/balance/english/x.datc64");
    const f2 = fazlaDosyalar(gk, [a]);
    ok("eski dosya karşı test: yama dışı dosya ve yanlış klasör 'yabancı' sayılır", js(f2.yabanci) === js(["data/balance/english/x.datc64", "notlar.txt"]), js(f2));
    ok("eski dosya: klasör yoksa boş", js(fazlaDosyalar(path.join(gk, "yok"), [])) === js({ fazla: [], yabanci: [] }));
    fs.rmSync(path.join(gk, "data/statdescriptions/alt/eski.csd")); fs.mkdirSync(path.join(gk, "bos/ic/ic2"), { recursive: true });
    const bs = bosKlasorleriSil(gk);
    ok("boş klasör: iç içe boşlar silinir, dolu klasör ve kök kalır", bs === 4 && !fs.existsSync(path.join(gk, "bos")) && !fs.existsSync(path.join(gk, "data/statdescriptions/alt")) && fs.existsSync(c) && fs.existsSync(gk), String(bs));
  } finally { fs.rmSync(gk, { recursive: true, force: true }); }
  console.log(hata ? `SINAMA: ${hata} hata` : "SINAMA: temiz");
  process.exitCode = hata ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--sina")) sina(); else main().catch((e) => { console.error(e); process.exitCode = 1; });
}
