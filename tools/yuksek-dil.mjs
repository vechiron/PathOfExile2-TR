#!/usr/bin/env node
// Yabancı sözcüklerin Türkçe karşılıklarını (maksimum → azami gibi) ekleriyle uygular.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KOK = "C:/poe2-tr-font";
const BIZIM = ["arayuz", "konusma", "magaza", "ozellik", "ek"];
const OYUN = ["arayuz", "konusma", "magaza", "ozellik"];

export const kucuk = (s) => s.replace(/I/g, "ı").replace(/İ/g, "i").toLowerCase();
export const gorunen = (s) => s.replace(/\[[^\]|]*\|([^\]]*)\]/g, "$1").replace(/\[([^\]|]*)\]/g, "$1")
  .replace(/<[^>]*>/g, " ").replace(/\{[^}]*\}/g, " ").replace(/\\n|\r|\n/g, " ");
const HARF = "A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû";
const SOZCUK = new RegExp(`[${HARF}]+(?:['’][${HARF}]+)?`, "g");
export const sozcukler = (s) => gorunen(s).match(SOZCUK) ?? [];

export function listeOku(metin) {
  const out = [];
  for (const l of metin.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!l.trim() || l.startsWith("#")) continue;
    const [kok, karsilik = "", sinif = "", haric = "", not = ""] = l.split("\t");
    out.push({ kok: kucuk(kok.trim()), karsilik: karsilik.trim(), sinif: sinif.trim(), haric: haric.split(",").map((x) => kucuk(x.trim())).filter(Boolean), not: not.trim() });
  }
  return out;
}

export function eslestir(liste) {
  const sirali = [...liste].sort((a, b) => b.kok.length - a.kok.length);
  return (w) => {
    const k = kucuk(w).replace(/['’]/g, "");
    for (const t of sirali) if (k.startsWith(t.kok) && !t.haric.some((h) => k.startsWith(h))) return t;
    return null;
  };
}

export function say(birimler, liste) {
  const es = eslestir(liste);
  const sonuc = new Map(liste.map((t) => [t.kok, { bizim: 0, oyun: 0, bicim: new Map(), ornek: [] }]));
  for (const u of birimler) {
    const bu = new Set();
    for (const w of sozcukler(u.tr)) {
      const t = es(w); if (!t) continue;
      const r = sonuc.get(t.kok); const b = kucuk(w);
      r.bicim.set(b, (r.bicim.get(b) ?? 0) + 1);
      if (bu.has(t.kok)) continue;
      bu.add(t.kok); r[u.kaynak]++;
      if (r.ornek.length < 5 && (r.ornek.length < 3 || u.kaynak === "oyun")) {
        const g = gorunen(u.tr).replace(/\s+/g, " "); const i = g.indexOf(w);
        r.ornek.push([u.id, g.slice(Math.max(0, i - 50), i + w.length + 50).trim()]);
      }
    }
  }
  return sonuc;
}

const tkok = (w) => kucuk(w).replace(/['’].*$/, "").slice(0, 4);
const ensoz = (s) => [...new Set(sozcukler(s).map((w) => w.toLowerCase().replace(/['’]s?$/, "")))];

export function dagilim(birimler, liste, { tetikMin = 3, tetikOran = 0.25, kaldirac = 4, ust = 6 } = {}) {
  const es = eslestir(liste);
  const enSay = new Map();
  const kaynakSay = { bizim: 0, oyun: 0 };
  const tSay = { bizim: new Map(), oyun: new Map() };
  const tBicim = new Map();
  const hazir = birimler.map((u) => {
    const trW = sozcukler(u.tr);
    const tk = new Set(trW.map(tkok));
    for (const w of trW) { const k = tkok(w); const m = tBicim.get(k) ?? new Map(); m.set(kucuk(w), (m.get(kucuk(w)) ?? 0) + 1); tBicim.set(k, m); }
    const kok = new Set(trW.map((w) => es(w)?.kok).filter(Boolean));
    const en = ensoz(u.en ?? "");
    kaynakSay[u.kaynak]++;
    for (const k of tk) tSay[u.kaynak].set(k, (tSay[u.kaynak].get(k) ?? 0) + 1);
    for (const e of en) enSay.set(e, (enSay.get(e) ?? 0) + 1);
    return { u, tk, kok, en: new Set(en), trW };
  });
  const enTr = new Map();
  for (const h of hazir) for (const e of h.en) {
    const r = enTr.get(e) ?? { bizim: new Map(), oyun: new Map(), n: { bizim: 0, oyun: 0 } };
    r.n[h.u.kaynak]++;
    for (const k of h.tk) r[h.u.kaynak].set(k, (r[h.u.kaynak].get(k) ?? 0) + 1);
    enTr.set(e, r);
  }
  const ornekBul = (e, kokAdi, varMi, kaynak, n) => hazir.filter((h) => h.u.kaynak === kaynak && h.en.has(e) && h.kok.has(kokAdi) === varMi).slice(0, n);
  const sonuc = [];
  for (const t of liste) {
    const ile = hazir.filter((h) => h.kok.has(t.kok));
    const ortak = new Map();
    for (const h of ile) for (const e of h.en) ortak.set(e, (ortak.get(e) ?? 0) + 1);
    const tetik = [...ortak].filter(([e, n]) => n >= tetikMin && n / enSay.get(e) >= tetikOran && n / ile.length >= 0.05)
      .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e, n]) => ({ e, n, tum: enSay.get(e) }));
    const kalem = { kok: t.kok, sinif: t.sinif, birim: ile.length, tetik: [] };
    for (const g of tetik) {
      const r = enTr.get(g.e); const d = {};
      const yerel = { bizim: new Map(), oyun: new Map() };
      for (const h of hazir) if (h.en.has(g.e)) for (const w of new Set(h.trW.map(kucuk))) {
        const k = tkok(w); const m = yerel[h.u.kaynak].get(k) ?? new Map(); m.set(w, (m.get(w) ?? 0) + 1); yerel[h.u.kaynak].set(k, m);
      }
      for (const kay of ["oyun", "bizim"]) {
        const N = r.n[kay]; if (!N) { d[kay] = { N, liste: [] }; continue; }
        d[kay] = { N, liste: [...r[kay]].map(([k, n]) => ({ k, n, lift: (n / N) / ((tSay[kay].get(k) ?? 1) / kaynakSay[kay]) }))
          .filter((x) => x.n >= 2 && x.lift >= kaldirac).sort((a, b) => b.n - a.n).slice(0, ust)
          .map((x) => { const b = [...(yerel[kay].get(x.k) ?? [])].sort((a, c) => c[1] - a[1]);
            return { ...x, bicim: b.slice(0, 2).filter(([, n], i) => i === 0 || n >= x.n / 4).map(([w]) => w).join("/") || x.k }; }) };
      }
      kalem.tetik.push({ ...g, dagilim: d,
        ornekVar: [...ornekBul(g.e, t.kok, true, "oyun", 3), ...ornekBul(g.e, t.kok, true, "bizim", 2)],
        ornekYok: [...ornekBul(g.e, t.kok, false, "oyun", 3), ...ornekBul(g.e, t.kok, false, "bizim", 1)] });
    }
    sonuc.push(kalem);
  }
  return sonuc;
}

const KORUNAN = /\[[^\]|[]*\||\[[^\]|[]*\]|<[^>]*>|\{\d*(?::[^}]*)?\}|\\n/g;
const SOZ = new RegExp(`[${HARF}]+(?:['’][${HARF}]+)?`, "g");
const HARF1 = new RegExp(`[${HARF}]`);
const anahtar = (w) => kucuk(w).replace(/’/g, "'");

export function bicimTablosu(metin) {
  const kokler = new Set(), tek = new Map(), cok = [], hata = [];
  for (const l of metin.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!l.trim() || l.startsWith("#")) continue;
    const [kok, eski, yeni = ""] = l.split("\t").map((x) => (x ?? "").trim());
    if (!kok || !eski || !yeni) { hata.push(`eksik sütun: ${l}`); continue; }
    kokler.add(kok);
    const es = eski.split(/\s+/).map((w) => anahtar(w.replace(/[,:]+$/, ""))), ye = yeni === "-" ? null : yeni.split(/\s+/).map((w) => w.replace(/[,:]+$/, ""));
    if (!es.some((w) => w.startsWith(kok))) hata.push(`biçim kökü taşımıyor: ${kok} · ${eski}`);
    if (ye && es.length > 1 && ye.length !== es.length) hata.push(`kalıpta sözcük sayısı farklı: ${eski} → ${yeni}`);
    if (es.length === 1) { if (tek.has(es[0])) hata.push(`çift biçim: ${eski}`); tek.set(es[0], ye ? yeni : null); }
    else cok.push({ es, ye });
  }
  cok.sort((a, b) => b.es.length - a.es.length);
  const kokListe = [...kokler];
  return { tek, cok, hata, kokBul: (w) => kokListe.find((k) => anahtar(w).startsWith(k)) ?? null };
}

const buyuk = (s) => s.toLocaleUpperCase("tr");
export function harfDurumu(ozgun, yeni) {
  const harfler = ozgun.replace(/[^\p{L}]/gu, "");
  if (harfler.length > 1 && harfler === buyuk(harfler) && harfler !== harfler.toLocaleLowerCase("tr")) return buyuk(yeni);
  if (ozgun[0] !== ozgun[0].toLocaleLowerCase("tr")) return yeni.split(" ").map((w) => (w ? buyuk(w[0]) + w.slice(1) : w)).join(" ");
  return yeni;
}

const KALIP_ARASI = /^[\]}]?[,:]?(?:\s|\\n)+(?:\[[^\]|[]*\|)?$/;
export function donustur(s, tb, koru = []) {
  const parcalar = []; let i = 0;
  const etiket = [], bilinmeyen = [];
  for (const m of s.matchAll(KORUNAN)) {
    if (m.index > i) parcalar.push([i, m.index]);
    if (m[0].startsWith("[") && m[0].endsWith("]") && (m[0].match(SOZ) ?? []).some((w) => tb.kokBul(w))) etiket.push(m[0]);
    i = m.index + m[0].length;
  }
  if (i < s.length) parcalar.push([i, s.length]);
  const degis = [];
  const soz = [];
  for (const [a, z] of parcalar) {
    const p = s.slice(a, z);
    const kapali = [];
    for (const k of koru) for (let j = p.indexOf(k); j >= 0; j = p.indexOf(k, j + 1))
      if (!HARF1.test(p[j - 1] ?? "") && !HARF1.test(p[j + k.length] ?? "")) kapali.push([j, j + k.length]);
    for (const m of p.matchAll(SOZ)) {
      const x = { w: m[0], a: a + m.index, z: a + m.index + m[0].length };
      if (!kapali.some(([u, v]) => m.index < v && m.index + m[0].length > u)) soz.push(x);
    }
  }
  for (let k = 0; k < soz.length; k++) {
    const kalip = tb.cok.find((c) => c.es.every((e, n) => soz[k + n] && anahtar(soz[k + n].w) === e
      && (n === 0 || KALIP_ARASI.test(s.slice(soz[k + n - 1].z, soz[k + n].a)))));
    if (kalip) {
      if (kalip.ye) kalip.es.forEach((e, n) => { const x = soz[k + n]; if (anahtar(x.w) !== anahtar(kalip.ye[n])) degis.push([x.a, x.z, harfDurumu(x.w, kalip.ye[n])]); });
      k += kalip.es.length - 1; continue;
    }
    const x = soz[k], ak = anahtar(x.w);
    if (tb.tek.has(ak)) { const y = tb.tek.get(ak); if (y !== null) degis.push([x.a, x.z, harfDurumu(x.w, y)]); }
    else if (tb.kokBul(x.w)) bilinmeyen.push(x.w);
  }
  let out = s;
  for (const [a, z, y] of degis.sort((u, v) => v[0] - u[0])) out = out.slice(0, a) + y + out.slice(z);
  return { metin: out, degisen: degis.length, bilinmeyen, etiket };
}

export function ceviriDonustur(t, tb, koru = []) {
  if (!Array.isArray(t)) return donustur(t, tb, koru);
  const r = t.map((x) => donustur(x, tb, koru));
  return { metin: r.map((x) => x.metin), degisen: r.reduce((n, x) => n + x.degisen, 0), bilinmeyen: r.flatMap((x) => x.bilinmeyen), etiket: r.flatMap((x) => x.etiket) };
}

const jsonl = (f) => fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
const enMetin = (c) => c.en != null ? metin(c.en) : (c.satirlar ?? []).map((x) => x.en ?? "").join("\n");
const metin = (x) => Array.isArray(x) ? x.join("\n") : (x ?? "");

export function birimleriOku(kok = KOK) {
  const out = [];
  const en = new Map();
  for (const b of BIZIM) for (const c of jsonl(`${kok}/ceviri/girdi/${b}.jsonl`)) en.set(c.id, enMetin(c));
  for (const b of OYUN) for (const c of jsonl(`${kok}/oyun-gozden/girdi/${b}.jsonl`)) en.set(c.id, enMetin(c));
  for (const b of BIZIM) for (const c of jsonl(`${kok}/ceviri/cikti/birlesik/${b}.jsonl`)) out.push({ id: c.id, kaynak: "bizim", tr: metin(c.tr), en: en.get(c.id) });
  const duz = new Map(jsonl(`${kok}/ceviri/cikti/birlesik/oyun.jsonl`).map((c) => [c.id, c.tr]));
  for (const b of OYUN) for (const c of jsonl(`${kok}/oyun-gozden/cikti/birlesik/${b}.jsonl`)) out.push({ id: c.id, kaynak: "oyun", tr: metin(duz.get(c.id) ?? c.tr), en: en.get(c.id) });
  return out;
}

function tara(listeYolu, cikti) {
  const liste = listeOku(fs.readFileSync(listeYolu, "utf8"));
  const birimler = birimleriOku();
  if (!birimler.length) { console.error("birim okunamadı: " + KOK); return 1; }
  const s = say(birimler, liste);
  fs.mkdirSync(cikti, { recursive: true });
  const satir = [["kök", "karşılık", "sınıf", "bizim", "oyun", "biçimler", "örnek"].join("\t")];
  const ornek = [["kök", "id", "kesit"].join("\t")];
  for (const t of liste) {
    const r = s.get(t.kok);
    const bic = [...r.bicim].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([w, n]) => `${w}:${n}`).join(" ");
    satir.push([t.kok, t.karsilik, t.sinif, r.bizim, r.oyun, bic, r.ornek[0]?.[0] ?? ""].join("\t"));
    for (const [id, k] of r.ornek) ornek.push([t.kok, id, k].join("\t"));
  }
  fs.writeFileSync(path.join(cikti, "tara.tsv"), satir.join("\n") + "\n");
  fs.writeFileSync(path.join(cikti, "ornek.tsv"), ornek.join("\n") + "\n");
  const bos = liste.filter((t) => { const r = s.get(t.kok); return r.bizim + r.oyun === 0; });
  const sinif = {};
  for (const t of liste) { const r = s.get(t.kok); const k = t.sinif || "?"; sinif[k] ??= [0, 0, 0]; sinif[k][0]++; sinif[k][1] += r.bizim; sinif[k][2] += r.oyun; }
  console.log(`birim ${birimler.length} (bizim ${birimler.filter((u) => u.kaynak === "bizim").length} · oyun ${birimler.filter((u) => u.kaynak === "oyun").length}) · kök ${liste.length}`);
  for (const [k, [n, b, o]] of Object.entries(sinif)) console.log(`  ${k.padEnd(8)} kök ${n} · birim bizim ${b} · oyun ${o}`);
  if (bos.length) console.log("HİÇ GEÇMEYEN KÖK: " + bos.map((t) => t.kok).join(", "));
  console.log(`→ ${path.join(cikti, "tara.tsv")} · ornek.tsv`);
  return 0;
}

function dagilimYaz(listeYolu, cikti) {
  const liste = listeOku(fs.readFileSync(listeYolu, "utf8"));
  const birimler = birimleriOku();
  const enYok = birimler.filter((u) => !u.en).length;
  const d = dagilim(birimler, liste);
  const kes = (s, w, n = 70) => { const g = gorunen(s).replace(/\s+/g, " ").trim(); const i = Math.max(0, kucuk(g).indexOf(kucuk(w))); return g.length <= 2 * n ? g : "…" + g.slice(Math.max(0, i - n), i + n).trim() + "…"; };
  const sat = [`# Yüksek dil: karşılık dağılımı (tools/yuksek-dil.mjs dagilim)`, "",
    `birim ${birimler.length} · İngilizcesi bulunamayan ${enYok}. "oyun" = oyunun kendi Türkçesi, "bizim" = bizim çeviri.`,
    "Dağılım: o İngilizce sözcüğü taşıyan birimlerin yüzde kaçında hangi Türkçe sözcük geçiyor (4 harflik kök, en sık biçim gösterilir;",
    "yalnızca o İngilizceye özgü olanlar). BU ÖLÇÜM ŞUNU GÖREMEZ: hangi Türkçe sözcüğün hangi İngilizceye karşılık geldiği (hizalama yok,",
    "aynı cümledeki başka sözcükler de çıkar) · 4 harfi ortak farklı sözcükler birleşir.", ""];
  for (const k of d) {
    sat.push(`## ${k.kok} (${k.sinif}) · ${k.birim} birim`);
    if (!k.tetik.length) { sat.push("tetikleyen İngilizce sözcük bulunamadı", ""); continue; }
    for (const g of k.tetik) {
      sat.push(`- **${g.e}** (kök geçen birimlerin ${g.n}'inde; "${g.e}" toplam ${g.tum} birimde)`);
      for (const kay of ["oyun", "bizim"]) {
        const x = g.dagilim[kay];
        sat.push(`  - ${kay} (${x.N}): ` + (x.liste.map((y) => `${y.bicim} %${Math.round(100 * y.n / x.N)}`).join(" · ") || "—"));
      }
      for (const h of g.ornekVar) sat.push(`  - ✓ ${h.u.id}: ${kes(h.u.tr, k.kok)}  ⟵  ${kes(h.u.en, g.e)}`);
      for (const h of g.ornekYok) sat.push(`  - ✗ ${h.u.id}: ${kes(h.u.tr, "")}  ⟵  ${kes(h.u.en, g.e)}`);
    }
    sat.push("");
  }
  fs.mkdirSync(cikti, { recursive: true });
  const yol = path.join(cikti, "dagilim.md");
  fs.writeFileSync(yol, sat.join("\n") + "\n");
  console.log(`birim ${birimler.length} · İngilizcesi yok ${enYok} · kök ${d.length} · tetikleyicisiz ${d.filter((k) => !k.tetik.length).map((k) => k.kok).join(", ") || "yok"}`);
  console.log("→ " + yol);
  return enYok > birimler.length / 10 ? 1 : 0;
}

function sina() {
  let hata = 0;
  const ok = (k, m) => { if (!k) { hata++; console.log("HATA: " + m); } };
  const liste = listeOku("# yorum\nmaksimum\tazami\tkesin\nmana\t?\tsor\tmanası,manasız\nboss\t?\tsor\n");
  ok(liste.length === 3 && liste[1].haric.length === 2, "liste okuma");
  const birimler = [
    { id: "a", kaynak: "bizim", tr: "Maksimum Mana %{0} artar; maksimumdan fazla" },
    { id: "b", kaynak: "oyun", tr: "Bunun manası yok, [Boss|Boss'u] yen" },
    { id: "c", kaynak: "oyun", tr: "[Maximum|azami] can; Bossu ve MAKSİMUM" },
    { id: "d", kaynak: "bizim", tr: "Bossanova ve Emaksimum" },
  ];
  const s = say(birimler, liste);
  ok(s.get("maksimum").bizim === 1 && s.get("maksimum").oyun === 1, "maksimum: birim başına bir kez, büyük İ dahil (" + JSON.stringify([s.get("maksimum").bizim, s.get("maksimum").oyun]) + ")");
  ok(s.get("maksimum").bicim.get("maksimumdan") === 1, "çekimli biçim");
  ok(s.get("mana").bizim === 1 && s.get("mana").oyun === 0, "hariç biçim (manası) sayılmaz");
  ok(s.get("boss").oyun === 2, "etiket içinde görünen metin sayılır, kesmeli biçim dahil");
  ok(!s.get("maksimum").bicim.has("emaksimum"), "sözcük içinde geçen sayılmaz");
  ok(s.get("boss").bicim.has("bossanova"), "karşı test: kökle başlayan başka sözcük de sayılır (hariç listesi bunun için)");
  ok(!sozcukler("[Maximum|azami]").map(kucuk).includes("maximum"), "etiket anahtarı görünen metne girmez");
  const db = [];
  for (let i = 0; i < 6; i++) db.push({ id: "o" + i, kaynak: "oyun", tr: `Aura etkisi artar ${i}`, en: `Aura Effect increased` });
  for (let i = 0; i < 3; i++) db.push({ id: "p" + i, kaynak: "oyun", tr: `Kozmetik efekti kaldır`, en: `Remove cosmetic effect` });
  for (let i = 0; i < 6; i++) db.push({ id: "b" + i, kaynak: "bizim", tr: `Şimşek efektine dönüşür`, en: `Becomes a lightning effect` });
  for (let i = 0; i < 4; i++) db.push({ id: "k" + i, kaynak: "oyun", tr: `Kontrat tamamlandı`, en: `Contract completed` });
  for (let i = 0; i < 9; i++) db.push({ id: "c" + i, kaynak: "oyun", tr: `Kontrol et lütfen`, en: `Please check` });
  for (let i = 0; i < 60; i++) db.push({ id: "x" + i, kaynak: i % 2 ? "oyun" : "bizim", tr: `Bir şey yok`, en: `Nothing here` });
  const dl = dagilim(db, listeOku("efekt\tetki\töneri\nkontrat\t?\töneri\n"));
  const ef = dl[0].tetik.find((g) => g.e === "effect");
  ok(ef && (ef.dagilim.oyun.liste.find((y) => y.bicim.startsWith("etki"))?.n ?? 0) > (ef.dagilim.oyun.liste.find((y) => y.bicim.startsWith("efekt"))?.n ?? 0) && ef.dagilim.bizim.liste.some((y) => y.bicim.startsWith("efekt")), "dağılım: effect oyunda etki, bizde efekt (" + JSON.stringify(ef?.dagilim.oyun.liste.map((y) => y.bicim)) + ")");
  ok(ef && ef.ornekVar.length && ef.ornekYok.length, "dağılım: kök geçen ve geçmeyen örnek");
  const kt = dl[1].tetik.find((g) => g.e === "contract");
  ok(kt && kt.dagilim.oyun.liste.some((y) => y.bicim === "kontrat") && !kt.dagilim.oyun.liste.some((y) => y.bicim.includes("kontrol")), "dağılım: biçim o İngilizcenin kendi birimlerinden (kontrat ≠ kontrol)");
  const tb = bicimTablosu("# y\nmeteor\tmeteor\tgöktaşı\nmeteor\tmeteoru\tgöktaşını\nmeteor\tverisyum meteoru\tverisyum göktaşı\nmaksimum\tmaksimum\tazami\n"
    + "toksik\ttoksik\tzehirli\ntoksik\ttoksik püstül\t-\nlimit\tlimitinde\tsınırında\n");
  ok(!tb.hata.length, "biçim tablosu okunur " + JSON.stringify(tb.hata));
  const d = (s, koru) => donustur(s, tb, koru);
  ok(d("Verisyum Meteoru").metin === "Verisyum Göktaşı" && d("Meteoru incele.").metin === "Göktaşını incele.", "kalıp tek sözcükten önce");
  ok(d("MAKSİMUM can, Maksimum, maksimum").metin === "AZAMİ can, Azami, azami", "harf durumu korunur");
  ok(d("[Limit|limitinde] {0:+d} \\nMaksimum <rgb(1,2,3)>{Toksik Rün}").metin === "[Limit|sınırında] {0:+d} \\nAzami <rgb(1,2,3)>{Zehirli Rün}", "anahtar, yer tutucu, kaçış atlanır; süslü parantezli metin dönüşür");
  ok(d("bir toksik püstül yağmuru").metin === "bir toksik püstül yağmuru", "\"-\" kalıbı dokunulmaz");
  ok(d("Meteors ve meteor", ["Meteors"]).metin === "Meteors ve göktaşı", "korunan ad değişmez");
  const ktb = bicimTablosu("yıldırım\tyıldırım\t-\nyıldırım\tyıldırım hasarı\telektrik hasarı\n");
  ok(donustur("[Lightning|Yıldırım] [Damage|hasarı] ve yıldırım\\nhasarı", ktb).metin === "[Lightning|Elektrik] [Damage|hasarı] ve elektrik\\nhasarı", "kalıp etiket açılışı ve \\n kaçışından geçer");
  const vtb = bicimTablosu("yıldırım\tyıldırım\t-\nyıldırım\tateş, yıldırım\tateş, elektrik\nyıldırım\thissiz yıldırım\thissiz elektrik\nyıldırım\tyıldırım hasarı\telektrik hasarı\n");
  ok(!vtb.hata.length, "kalıpta virgül: biçim tablosu okunur " + JSON.stringify(vtb.hata));
  ok(donustur("Ateş, Yıldırım · [Fire|Ateş], [Lightning|yıldırım] · Hissiz: Yıldırım · <lightning>{Yıldırım} hasarı", vtb).metin
    === "Ateş, Elektrik · [Fire|Ateş], [Lightning|elektrik] · Hissiz: Elektrik · <lightning>{Elektrik} hasarı", "kalıp virgül, iki nokta ve renk etiketi kapanışından geçer");
  ok(donustur("Ateş. Yıldırım · ateş ,yıldırım · ateş; yıldırım · ateş,yıldırım", vtb).metin === "Ateş. Yıldırım · ateş ,yıldırım · ateş; yıldırım · ateş,yıldırım", "karşı test: nokta, noktalı virgül, boşluksuz virgül kalıbı böler");
  ok(donustur("yıldırım {0} hasarı · yıldırım <b>{hasarı}", ktb).metin === "yıldırım {0} hasarı · yıldırım <b>{hasarı}", "kalıp yer tutucu ve biçim etiketinden geçmez");
  const bil = d("Maksimumlar ve meteorik");
  ok(bil.metin === "Maksimumlar ve meteorik" && bil.bilinmeyen.join() === "Maksimumlar,meteorik", "karşı test: tabloda olmayan biçim değişmez, bilinmeyen döner");
  ok(d("[Meteor] düşer").etiket.length === 1, "karşı test: anahtarsız etikette kök bildirilir");
  ok(bicimTablosu("meteor\tverisyum meteoru\tgöktaşı\n").hata.length === 1, "karşı test: kalıpta sözcük sayısı farklıysa hata");
  const tb2 = bicimTablosu("boss\tbossu\tüst düşmanı\nboss\tboss\tüst düşman\n");
  const d2 = (s) => donustur(s, tb2).metin;
  ok(d2("Harita Bossu, harita bossu, BOSS") === "Harita Üst Düşmanı, harita üst düşmanı, ÜST DÜŞMAN", "tek sözcük → çok sözcük: harf durumu her sözcüğe (" + d2("Harita Bossu, harita bossu, BOSS") + ")");
  console.log(hata ? `SINAMA: ${hata} hata` : "SINAMA: tamam");
  return hata ? 1 : 0;
}

const dogrudan = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (dogrudan) {
  const [k, ...a] = process.argv.slice(2);
  const varsayilan = path.join(path.dirname(fileURLToPath(import.meta.url)), "yuksek-dil.tsv");
  process.exitCode = k === "--sina" ? sina() : k === "tara" ? tara(a[0] ?? varsayilan, a[1] ?? `${KOK}/yuksek-dil`) : k === "dagilim" ? dagilimYaz(a[0] ?? varsayilan, a[1] ?? `${KOK}/yuksek-dil`) : (console.log("kullanım: tara | dagilim [liste] [çıktı] | --sina"), 2);
}
