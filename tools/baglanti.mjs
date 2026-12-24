#!/usr/bin/env node
// Açıklamalardaki altı çizili [Kavram|yazı] bağlantılarını denetler.
import fs from "node:fs";
import { fileURLToPath } from "node:url";

export const KAVRAMLAR = new Set([
  "Physical", "Fire", "Cold", "Lightning", "Chaos", "ElementalDamage",
  "Surpassing", "MonsterEffectiveness", "Runic",
  "Empowered", "Grenade", "Herald", "Offering", "Plant", "Link", "Banner", "Detonator", "Storm", "Seal", "Ammunition",
  "Persistent", "Repeat", "Travel", "Cascadable", "Orb", "Rain", "BoneSkill", "Nova", "Wind",
  "LifeLeech", "ManaLeech", "LifeLoss", "LifeRecharge", "Archon", "MonsterCategory", "Corrupted", "CorruptedMonster",
  "ItemRarity", "EquipArmour", "Power", "LimitedRespawn", "ReadyStance", "ChilledGround", "ShockedGround",
  "StunThreshold", "MaximumResistances", "ExceedChance",
  "SoulEaterMonster", "MonsterModifiers", "PowerfulMapBoss", "ContainsUniqueMap", "Meta", "EmpoweredMonsterMinions",
  "ItemArmour", "DamageAbsorption", "DefaultAttackDamage", "Wyvern",
]);

const ALINMAZ = (k, w) => /^yetenek$/i.test(w) || (k === "Plant" && /^aşır/i.test(w));
const kucuk = (s) => s.toLocaleLowerCase("tr");
export const kok = (w) => kucuk(w).replace(/[^a-zçğıöşüâîû%0-9]/g, "").slice(0, 4);
const BAG = /\[([A-Za-z0-9_]+)\|([^\]\[]*)\]/g;
const SOZ = "[^\\s\\[\\]{}\"\\\\,.;:()@]+";

export async function baslikYukle(dosya, ustune) {
  const { tabloOku, metinSutunlari, sutunMetinleri } = await import("./ceviri-olcum.mjs");
  const t = tabloOku(fs.readFileSync(dosya)); const [p0, p1] = metinSutunlari(t);
  const id = sutunMetinleri(t, p0), b = sutunMetinleri(t, p1);
  return new Map(id.map((x, i) => { const u = ustune?.get(`${p1}:${i}`); return [x, u && u !== b[i] ? [u, b[i]] : b[i]]; }));
}

function yarimTamamla(s, basliklar, birlesim) {
  let n = 0;
  s = s.replace(new RegExp(`\\[([A-Za-z0-9_]+)\\|([^\\]\\[]*)\\] (${SOZ})`, "g"), (tum, k, yazi, w, ofs, butun) => {
    if (!KAVRAMLAR.has(k) || ALINMAZ(k, w)) return tum;
    const sira = siralar(basliklar.get(k), yazi, w, 1); if (!sira || sira.aday <= sira.yazi) return tum;
    if (/^\{/.test(butun.slice(ofs + tum.length))) return tum;
    n++; birlesim?.push(`${k}: [${yazi}] ${w} → [${yazi} ${w}]`); return `[${k}|${yazi} ${w}]`;
  });
  s = s.replace(new RegExp(`(^|[\\s"(])(${SOZ}) \\[([A-Za-z0-9_]+)\\|([^\\]\\[]*)\\]`, "g"), (tum, on, w, k, yazi) => {
    if (!KAVRAMLAR.has(k) || ALINMAZ(k, w)) return tum;
    const sira = siralar(basliklar.get(k), yazi, w, -1); if (!sira || sira.aday >= sira.yazi) return tum;
    n++; birlesim?.push(`${k}: ${w} [${yazi}] → [${w} ${yazi}]`); return `${on}[${k}|${w} ${yazi}]`;
  });
  return { s, n };
}
function siralar(baslik, yazi, w, yon) {
  if (!baslik) return null;
  if (Array.isArray(baslik)) { for (const b of baslik) { const r = siralar(b, yazi, w); if (r && (yon > 0 ? r.aday > r.yazi : r.aday < r.yazi)) return r; } return null; }
  const bk = baslik.split(/\s+/).map(kok);
  const yk = yazi.split(/\s+/).map(kok);
  const a = bk.indexOf(kok(w)); if (a < 0 || kok(w).length < 3 || yk.includes(kok(w))) return null;
  const yi = bk.findIndex((x) => yk.includes(x)); if (yi < 0) return null;
  return { aday: a, yazi: yi };
}

const GAIN = /((?:kadarını,?|%(?:\{\d+\}|\d+)'[a-zçğıöşü]+)(?: |\\n))(?:(ilave|İlave|ek|\[Gain\|(?:ek|ilave)\]) )?((?:(?!olarak|kadarını|\[Gain\|).)+?) olarak \[Gain\|([^\]\[]*)\]/g;
function ilaveTasi(s, birlesim) {
  let n = 0;
  s = s.replace(GAIN, (tum, bas, eski, x, v) => {
    const ilave = eski === "İlave" ? "İlave" : "ilave";
    if (!eski && /^ayrıca/.test(v) && /^(?:\[\w+\|)?(?:daha \[\w+\|)?(?:o|kendi|infüzyonla|bu) /.test(x)) return tum;
    v = v.replace(/^(?:ilave|ayrıca)(?: |$)/i, "");
    n++; birlesim?.push(`Gain: ${eski ?? "∅"} … olarak [${v}] → [${ilave}] … olarak ${v}`);
    return `${bas}[Gain|${ilave}] ${x} olarak${v ? ` ${v}` : ""}`;
  });
  return { s, n };
}

const BIRLIK_IC = /\[(Evasion|Accuracy|Deflect)\|((?:[^\]\[]* )?(?:kaçınma|[İi]sabet|saptırma))\] (oran\p{L}*)(?!\{)/giu;
const BIRLIK_DIS = /\[(Critical|Thorns|Melee)\|([^\]\[]*\S) (şans\p{L}*|hasar\p{L}*)\]/gu;
const DIS_SOZ = { Critical: /^şans/i, Thorns: /^hasar/i, Melee: /^hasar/i };
function birlik(s, birlesim) {
  let n = 0;
  s = s.replace(BIRLIK_IC, (tum, k, yazi, w) => { n++; birlesim?.push(`${k}: [${yazi}] ${w} → [${yazi} ${w}]`); return `[${k}|${yazi} ${w}]`; });
  s = s.replace(BIRLIK_DIS, (tum, k, yazi, w) => { if (!DIS_SOZ[k].test(w)) return tum; n++; birlesim?.push(`${k}: [${yazi} ${w}] → [${yazi}] ${w}`); return `[${k}|${yazi}] ${w}`; });
  return { s, n };
}

export function baglantiDuzelt(t, basliklar, birlesim) {
  if (Array.isArray(t)) { const r = t.map((x) => baglantiDuzelt(x, basliklar, birlesim)); return { metin: r.map((x) => x.metin), degisen: r.reduce((a, x) => a + x.degisen, 0) }; }
  const g = ilaveTasi(t, birlesim); const y = yarimTamamla(g.s, basliklar, birlesim);
  const b = birlik(y.s, birlesim);
  return { metin: b.s, degisen: g.n + y.n + b.n };
}

export const baglantiIzi = (t) => [].concat(t).map((x) => { const m = x.match(/\[[A-Za-z0-9_]+\||<[^>]*>|\{\d*(?::[^}]*)?\}|\\n/g) ?? [];
  return m.filter((k, i) => k !== "[Gain|" || m.indexOf(k) === i).sort().join("\u0001"); }).join("\u0002");

async function tara(kok_) {
  const K = kok_ ?? "C:/poe2-tr-font/yama";
  const bas = await baslikYukle("C:/poe2-tr-font/cikarilan/data/balance/turkish/keywordpopups.datc64");
  const dosyalar = []; const gez = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = d + "/" + f.name; if (f.isDirectory()) gez(p); else if (p.endsWith(".csd")) dosyalar.push(p); } };
  gez(K + "/data/statdescriptions");
  const birlesim = []; let satir = 0, degisen = 0;
  for (const f of dosyalar) { const m = fs.readFileSync(f).toString("utf16le");
    for (const b of m.split(/\r?\ndescription/).slice(1)) { const ti = b.indexOf('lang "Turkish"'); if (ti < 0) continue;
      for (const l of b.slice(ti + 15).split(/\r?\n\s*lang "/)[0].split(/\r?\n/)) { const q = l.match(/"([^"]*)"/); if (!q) continue; satir++;
        const r = baglantiDuzelt(q[1], bas, birlesim); if (r.degisen) degisen++; } } }
  const say = new Map(); for (const x of birlesim) say.set(x, (say.get(x) || 0) + 1);
  console.log(`Türkçe satır ${satir} · değişecek satır ${degisen} · birleşim ${birlesim.length} · farklı birleşim ${say.size}`);
  for (const [x, n] of [...say].sort((a, b) => b[1] - a[1])) console.log(String(n).padStart(5), x);
}

function sina() {
  const bas = new Map([["Physical", "Fiziksel Hasar"], ["Cold", "Soğuk Hasarı"], ["Gain", "İlave X Olarak Hasar Kazanımı"], ["MonsterEffectiveness", "Canavar Etkililiği"], ["Hit", "Vuruş Hasarı"], ["Trigger", "Tetiklenen Yetenekler"]]);
  let hata = 0; const ok = (ad, a, b) => { const g = a === b; if (!g) hata++; console.log((g ? "TAMAM " : "HATA  ") + ad + (g ? "" : `\n   beklenen: ${b}\n   gelen:    ${a}`)); };
  const d = (s) => baglantiDuzelt(s, bas).metin;
  ok("ileri: tür + hasar", d("{0} ila {1} [Physical|fiziksel] hasarı verir"), "{0} ila {1} [Physical|fiziksel hasarı] verir");
  ok("geri: canavar + etkililik", d("%{0} [MonsterEffectiveness|etkililiği] ve canavarı [MonsterEffectiveness|etkililiği]"), "%{0} [MonsterEffectiveness|etkililiği] ve [MonsterEffectiveness|canavarı etkililiği]");
  ok("liste dışı kavram dokunulmaz (Hit)", d("[Hit|vuruşlardan] hasar alır"), "[Hit|vuruşlardan] hasar alır");
  ok("başlık sırasına ters geri birleşim yok (Trigger)", d("yeteneğini [Trigger|tetikler]"), "yeteneğini [Trigger|tetikler]");
  ok("ilave: yokken eklenir, tür tamamlanır", d("[Physical|Fiziksel] hasarın %{0} kadarını [Cold|soğuk] hasarı olarak [Gain|kazanır]"), "[Physical|Fiziksel hasarın] %{0} kadarını [Gain|ilave] [Cold|soğuk hasarı] olarak kazanır");
  ok("ilave: ek → ilave", d("hasarlarının %{0} kadarını ek [Cold|soğuk] hasarı olarak [Gain|kazanır]"), "hasarlarının %{0} kadarını [Gain|ilave] [Cold|soğuk hasarı] olarak kazanır");
  ok("ilave: [Gain|ek] → [Gain|ilave], öndeki bağlantı kalır", d("[Gain|kazanılan] hasarın %{0} kadarını [Gain|ek] [Cold|soğuk] hasarı olarak [Gain|kazandırır]"), "[Gain|kazanılan] hasarın %{0} kadarını [Gain|ilave] [Cold|soğuk hasarı] olarak kazandırır");
  ok("ilave: büyük İlave korunur, %{0}'ini başı", d("Hasarının %{0}'ini İlave [Cold|Soğuk] Hasarı olarak [Gain|kazanır]"), "Hasarının %{0}'ini [Gain|İlave] [Cold|Soğuk Hasarı] olarak kazanır");
  ok("ilave: satır sonu kaçışı", d("hasarın %{0} kadarını\\nilave [Physical|Fiziksel] Hasar olarak [Gain|kazanır]"), "hasarın %{0} kadarını\\n[Gain|ilave] [Physical|Fiziksel Hasar] olarak kazanır");
  ok("ilave: kalıp dışı (kadarını yok) dokunulmaz", d("[Cold|Soğuk] olarak [Gain|kazanılan] hasar"), "[Cold|Soğuk] olarak [Gain|kazanılan] hasar");
  ok("ilave: ayrıca düşer", d("hasarının %{0} kadarını [Cold|soğuk hasarı] olarak [Gain|ayrıca verirsin]"), "hasarının %{0} kadarını [Gain|ilave] [Cold|soğuk hasarı] olarak verirsin");
  ok("ilave: yalnız ayrıca, fiil dışarıda", d("hasarının %{0} kadarını [Cold|soğuk hasarı] olarak [Gain|ayrıca] verirsin"), "hasarının %{0} kadarını [Gain|ilave] [Cold|soğuk hasarı] olarak verirsin");
  ok("ilave: o elementin hasarı yerinde kalır", d("hasarının %{0} kadarını [ElementalDamage|o elementin hasarı] olarak [Gain|ayrıca verir]"), "hasarının %{0} kadarını [ElementalDamage|o elementin hasarı] olarak [Gain|ayrıca verir]");
  ok("ilave: bağlantıdaki ilave fiilden çıkar", d("hasarın %{0} kadarını eşleşen tür olarak [Gain|ilave kazandırır]"), "hasarın %{0} kadarını [Gain|ilave] eşleşen tür olarak kazandırır");
  ok("yalın yetenek alınmaz", baglantiDuzelt("Tüm [Grenade|Bomba] Yetenek Taşlarının", new Map([["Grenade", "Bomba Yetenekleri"]])).metin, "Tüm [Grenade|Bomba] Yetenek Taşlarının");
  ok("birlik: kaçınma oranı içeri", d("Bu eşyanın [Evasion|kaçınma] oranı {0:+d} «arttı|azaldı»"), "Bu eşyanın [Evasion|kaçınma oranı] {0:+d} «arttı|azaldı»");
  ok("birlik: satır başı ve isabet", d("[Evasion|Kaçınma] oranın ve [Accuracy|İsabet] Oranı"), "[Evasion|Kaçınma oranın] ve [Accuracy|İsabet Oranı]");
  ok("birlik: kritik şansı dışarı", d("[Critical|kritik vuruş şansını] %{0} artırır"), "[Critical|kritik vuruş] şansını %{0} artırır");
  ok("birlik: ikinci geçiş değiştirmez", baglantiDuzelt(d("[Evasion|kaçınma] oranı [Critical|kritik vuruş şansı]"), bas).degisen, 0);
  ok("birlik (karşı): başka fiil, başka söz ve Hit dokunulmaz", d("[Evasion|kaçınamaz] oranda [Critical|kritik vuruş hasarı] [Hit|vuruş hasarını] [Evasion|kaçınma] şansı"), "[Evasion|kaçınamaz] oranda [Critical|kritik vuruş hasarı] [Hit|vuruş hasarını] [Evasion|kaçınma] şansı");
  ok("dizi birim", JSON.stringify(baglantiDuzelt(["[Cold|soğuk] hasarı", "x"], bas).metin), JSON.stringify(["[Cold|soğuk hasarı]", "x"]));
  ok("iz: ② sırayı değiştirse de iz aynı", baglantiIzi("a [Cold|x] olarak [Gain|y] {0}"), baglantiIzi("[Gain|i] [Cold|x] olarak y {0}"));
  ok("iz: anahtar kaybı yakalanır (karşı test)", baglantiIzi("[Cold|x] {0}") === baglantiIzi("x {0}"), false);
  const cg = "hasarının %{0} kadarını [Gain|ek] [Cold|soğuk] hasarı olarak [Gain|kazandırır]";
  ok("iz: iki Gain teke iner, iz aynı", baglantiIzi(cg) === baglantiIzi(d(cg)) && d(cg) === "hasarının %{0} kadarını [Gain|ilave] [Cold|soğuk hasarı] olarak kazandırır", true);
  const ikili = new Map([["Lightning", ["Elektrik Hasarı", "Yıldırım Hasarı"]], ["MonsterEffectiveness", ["Canavar Zorluğu", "Canavar Etkililiği"]]]);
  ok("iki başlık: bizimki (elektrik) ve oyununki (etkililik) tamamlar", baglantiDuzelt("[Lightning|elektrik] hasarı canavarların [MonsterEffectiveness|etkililiği]", ikili).metin, "[Lightning|elektrik hasarı] [MonsterEffectiveness|canavarların etkililiği]");
  ok("iki başlık: ilki ters sıradaysa ikincisine bakılır", baglantiDuzelt("(şans [Surpassing|%100'ü aşabilir])", new Map([["Surpassing", ["%100'ü Aşan Şans", "Şans %100'ü Aşabilir"]]])).metin, "([Surpassing|şans %100'ü aşabilir])");
  ok("karşı: iki başlıkta da olmayan sözcük alınmaz", baglantiDuzelt("[Lightning|elektrik] direnci", ikili).metin, "[Lightning|elektrik] direnci");
  ok("iz: Gain'in tümden kaybı yakalanır (karşı test)", baglantiIzi("[Gain|ek] x") === baglantiIzi("ek x"), false);
  ok("iz: iki Cold'dan birinin kaybı yakalanır (karşı test)", baglantiIzi("[Cold|a] [Cold|b]") === baglantiIzi("[Cold|a b]"), false);
  ok("iz: dizide satır sınırı korunur (karşı test)", baglantiIzi(["{0}", "{1}"]) === baglantiIzi(["{0} {1}", ""]), false);
  console.log(hata ? `SONUÇ: ${hata} HATA` : "SONUÇ: TEMİZ"); return hata ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const k = process.argv[2];
  if (k === "--sina") process.exit(sina());
  else if (k === "tara") await tara(process.argv[3]);
  else { console.error("kullanım: node tools/baglanti.mjs tara [yama kökü] | --sina"); process.exit(2); }
}
