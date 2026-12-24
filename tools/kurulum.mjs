#!/usr/bin/env node
// Yamanın çekirdeği: durum, kur, geri al, deneme. Pencere (TurkceYama.exe) bunu çağırır.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { spawnSync, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dizinOku, dizinFarki, dosyalariOku, SISTEM32 } from "./paket.mjs";
import { farkOku, farkUygula } from "./fark.mjs";
import * as Y from "./yollar.mjs";

const PROJE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = (ad, varsayilan) => { const i = process.argv.indexOf(ad); return i > 0 ? process.argv[i + 1] : varsayilan; };
const VERI = argv("--veri", Y.VERI);
const KAYIT_KOKU = argv("--veri", Y.KAYIT_KOKU);
const OYUN = argv("--oyun", PROJE);
const B2 = path.join(OYUN, "Bundles2");
const INDEX = path.join(B2, "_.index.bin");
const OZEL = path.join(B2, "LibGGPK3");
export const oyunAnahtari = (oyun) => crypto.createHash("sha256").update(path.resolve(oyun).toLowerCase()).digest("hex").slice(0, 12);
const KURK = path.join(KAYIT_KOKU, "kurulum", oyunAnahtari(OYUN));
const DENEME_KOSUSU = process.argv.includes("--deneme-kosusu");
const KAYIT = path.join(KURK, "kayit.json");
const PATCH = path.join(argv("--lib", Y.LIBGGPK3), "PatchBundle3.exe");
const ASIL = argv("--asil", Y.PAKETLI ? null : PROJE);
const KOKLER = [...new Set([B2, ...(ASIL ? [path.join(ASIL, "Bundles2")] : [])].map((k) => path.resolve(k)))];
const JSON_CIKTI = process.argv.includes("--json");

export const YAMALAR = {
  tam: { ad: "Tam Türkçe", klasor: "yama", fark: "tam" },
  ad: { ad: "Adlar İngilizce", klasor: "yama-ad-ingilizce", fark: "ad" },
  "tam-renk": { ad: "Tam Türkçe, renkli değerler", klasor: "yama-renkli", fark: "tam-renkli" },
  "ad-renk": { ad: "Adlar İngilizce, renkli değerler", klasor: "yama-ad-ingilizce-renkli", fark: "ad-renkli" },
};
export const yamaSec = (argv) => (argv.includes("--ad-ingilizce") ? "ad" : "tam") + (argv.includes("--renkli") ? "-renk" : "");
const yamaBayrak = (yama) => [...(yama.startsWith("ad") ? ["--ad-ingilizce"] : []), ...(yama.endsWith("-renk") ? ["--renkli"] : [])];
const GRUP_ADI = { font: "Yazı tipi", ayar: "Arayüz ayarı", ceviri: "Çeviri" };
const gruplar = (yama) => [
  { ad: "font", klasorler: ["yazma/font", "yazma/sc"], denetim: false },
  { ad: "ayar", donusum: AYAR_YOLU },
  { ad: "ceviri", fark: `fark/${YAMALAR[yama].fark}.json.gz` },
];

const T0 = Date.now();
const adim = (s) => console.log(JSON_CIKTI ? `ADIM ${s}` : process.env.KURULUM_SURE ? `${((Date.now() - T0) / 1000).toFixed(1).padStart(6)} sn  ${s}` : s);
let ARALIK = [0, 100];
const ilerle = (simdi, hedef, sn) => {
  if (!JSON_CIKTI) return;
  const [a, b] = ARALIK, m = (x) => Math.round((a + ((b - a) * x) / 100) * 10) / 10;
  console.log(`ILERLEME ${m(simdi)} ${m(hedef)} ${sn}`);
};
const aralikta = (simdi, hedef, fn) => {
  const eski = ARALIK, [a, b] = eski;
  ARALIK = [a + ((b - a) * simdi) / 100, a + ((b - a) * hedef) / 100];
  try { return fn(); } finally { ARALIK = eski; }
};
const asama = (s, simdi, hedef, sn) => { adim(s); ilerle(simdi, hedef, sn); };
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
function shaDosya(yol) {
  const h = crypto.createHash("sha256"), fd = fs.openSync(yol, "r"), b = Buffer.alloc(1 << 24);
  try { for (let n; (n = fs.readSync(fd, b, 0, b.length, null)) > 0;) h.update(b.subarray(0, n)); } finally { fs.closeSync(fd); }
  return h.digest("hex");
}
function dosyaListesi(kok, alt = "") {
  const sonuc = [];
  for (const e of fs.readdirSync(path.join(kok, alt), { withFileTypes: true })) {
    const y = alt ? `${alt}/${e.name}` : e.name;
    if (e.isDirectory()) sonuc.push(...dosyaListesi(kok, y)); else sonuc.push(y);
  }
  return sonuc.sort();
}

export function durumSec({ shaSimdi, kayit, fark, ozelPaketVar }) {
  if (kayit.kurulu && shaSimdi === kayit.kurulu.sha) return "kurulu";
  if (shaSimdi === kayit.ozgun.sha) return "ozgun";
  if (!fark) return "derin";
  if (!ozelPaketVar) return "guncellendi";
  if (fark.yalnizA === 0 && fark.yalnizB === 0 && fark.farkli === fark.ozelPaket) return "elle";
  return "bilinmeyen";
}
export const AYAR_YOLU = "metadata/ui/uisettings.xml";
export const AYAR_DEGISIM = [
  ['typeface="Fontin Smallcaps"', 'typeface="Fontin-SmallCaps-tr-TR"'],
  ['typeface="OptimusPrincepsSemiBold"', 'typeface="OptimusPrincepsSemiBold-tr-TR"'],
];
export function ayarDonustur(buf) {
  const u16 = buf[0] === 0xff && buf[1] === 0xfe;
  let metin = u16 ? buf.subarray(2).toString("utf16le") : buf.toString("utf8");
  const sayac = {};
  let toplam = 0;
  for (const [eski, yeni] of AYAR_DEGISIM) {
    const n = metin.split(eski).length - 1;
    sayac[eski] = n; toplam += n;
    metin = metin.split(eski).join(yeni);
  }
  const govde = Buffer.from(metin, u16 ? "utf16le" : "utf8");
  return { buf: u16 ? Buffer.concat([Buffer.from([0xff, 0xfe]), govde]) : govde, sayac, toplam };
}
export function zipYaz(hedef, girdiler) {
  const fd = fs.openSync(hedef, "w");
  const merkez = [];
  let yer = 0;
  const yaz = (b) => { fs.writeSync(fd, b); yer += b.length; };
  try {
    for (const { ad, dosya } of girdiler) {
      const veri = fs.readFileSync(dosya), adB = Buffer.from(ad, "utf8"), crc = zlib.crc32(veri);
      if (yer + veri.length > 0xffffffff - (1 << 20)) throw new Error("zip 4 GB'ı aşıyor (zip64 yok)");
      const h = Buffer.alloc(30);
      h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
      h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14);
      h.writeUInt32LE(veri.length, 18); h.writeUInt32LE(veri.length, 22); h.writeUInt16LE(adB.length, 26); h.writeUInt16LE(0, 28);
      merkez.push({ adB, crc, boy: veri.length, yer });
      yaz(h); yaz(adB); yaz(veri);
    }
    const mBas = yer;
    for (const { adB, crc, boy, yer: y } of merkez) {
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8);
      c.writeUInt16LE(0, 10); c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14); c.writeUInt32LE(crc, 16);
      c.writeUInt32LE(boy, 20); c.writeUInt32LE(boy, 24); c.writeUInt16LE(adB.length, 28);
      c.writeUInt32LE(y, 42);
      yaz(c); yaz(adB);
    }
    if (merkez.length > 0xffff) throw new Error("zip 65535 dosyayı aşıyor (zip64 yok)");
    const e = Buffer.alloc(22);
    e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(merkez.length, 8); e.writeUInt16LE(merkez.length, 10);
    e.writeUInt32LE(yer - mBas, 12); e.writeUInt32LE(mBas, 16);
    yaz(e);
  } finally { fs.closeSync(fd); }
}

function oyunAcik() {
  try {
    const c = execFileSync(path.join(SISTEM32, "tasklist.exe"), ["/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true });
    return c.split(/\r?\n/).map((s) => s.split('","')[0].replace(/^"/, "")).filter((a) => /^PathOfExile/i.test(a));
  } catch { return []; }
}
const kayitOku = () => (fs.existsSync(KAYIT) ? JSON.parse(fs.readFileSync(KAYIT, "utf8")) : null);
const kayitYaz = (k) => { fs.mkdirSync(KURK, { recursive: true }); fs.writeFileSync(KAYIT + ".gecici", JSON.stringify(k, null, 2)); fs.renameSync(KAYIT + ".gecici", KAYIT); };
function dizineKoy(kaynak) {
  const g = INDEX + ".kurulum-gecici";
  fs.copyFileSync(kaynak, g);
  fs.renameSync(g, INDEX);
}
const ozelSil = () => fs.rmSync(OZEL, { recursive: true, force: true });
const tarih = () => new Date().toISOString();

const ACIKLAMA = {
  kurulu: "Oyunu açabilirsiniz.",
  ozgun: "Oyun özgün hâlinde. Kurmak için Kur'a basın.",
  elle: "Kur'a basın: eskisi kaldırılır, yeni yama kurulur.",
  guncellendi: "Güncelleme yamayı kaldırdı. Yeniden kurmak için Kur'a basın.",
  bilinmeyen: "Steam'de ya da Epic Games'te oyunun dosyalarını doğrulayın, sonra Yenile'ye basın.",
  hazirliksiz: "Bu oyuna başka bir araçla yama kurulmuş. Steam'de ya da Epic Games'te oyunun dosyalarını doğrulayıp Yenile'ye basın.",
  yol: "Seçilen klasörde Path of Exile 2 bulunamadı. Göz At ile oyunun kurulu olduğu klasörü seçin.",
  ggpk: "Bu kurulum türü (oyunun kendi istemcisi, Content.ggpk) henüz desteklenmiyor. Steam ve Epic Games sürümleri destekleniyor.",
};
const SURE = { derin: 15, taban: 4.5, ayar: 0.5, uyum: 78, zip: 1.5, koy: 0.5, yaz: 9, denetim: 47 };
const KURULAMAZ = ["yol", "ggpk", "hazirliksiz", "bilinmeyen"];

export function durum({ derin = true } = {}) {
  const acik = oyunAcik();
  if (!fs.existsSync(INDEX)) {
    const d = fs.existsSync(path.join(OYUN, "Content.ggpk")) ? "ggpk" : "yol";
    return { durum: d, aciklama: ACIKLAMA[d], oyunAcik: acik };
  }
  let kayit = kayitOku();
  if (!kayit) {
    asama("Bu oyun klasörü ilk kez görülüyor: oyunun dosya listesi kaydediliyor …", 0, 90, 25);
    if (dizinOku(INDEX).paketler.some((p) => p.startsWith("LibGGPK3/"))) return { durum: "hazirliksiz", aciklama: ACIKLAMA.hazirliksiz, oyunAcik: acik };
    hazirla(INDEX);
    kayit = kayitOku();
  }
  const shaSimdi = shaDosya(INDEX);
  let d = durumSec({ shaSimdi, kayit });
  let fark = null;
  if (d === "derin" && derin) {
    asama("Oyun dosyaları kontrol ediliyor (yarım dakika sürebilir) …", 0, 100, SURE.derin);
    const a = dizinOku(kayit.ozgun.dosya), b = dizinOku(INDEX);
    fark = dizinFarki(a, b);
    d = durumSec({ shaSimdi, kayit, fark, ozelPaketVar: b.paketler.some((p) => p.startsWith("LibGGPK3/")) });
  }
  const sonuc = { durum: d, aciklama: ACIKLAMA[d] || "Oyun dosyaları değişmiş. Yeniden kurunca ya da kaldırınca düzelir.", oyunAcik: acik, sha: shaSimdi, fark };
  if (d === "kurulu") Object.assign(sonuc, { yama: kayit.kurulu.yama, yamaAdi: YAMALAR[kayit.kurulu.yama]?.ad, gruplar: kayit.kurulu.gruplar, atlanan: kayit.kurulu.atlanan, tarih: kayit.kurulu.tarih });
  sonuc.artikKlasor = d !== "kurulu" && d !== "elle" && fs.existsSync(OZEL);
  return sonuc;
}

function hazirla(ozgunYol) {
  if (kayitOku()) throw new Error(`kayıt zaten var: ${KAYIT} (yeniden hazırlamak için önce elle kenara al)`);
  const a = dizinOku(ozgunYol);
  if (a.paketler.some((p) => p.startsWith("LibGGPK3/"))) throw new Error("verilen dizin özgün değil: LibGGPK3 paketi içeriyor");
  fs.mkdirSync(KURK, { recursive: true });
  const hedef = path.join(KURK, "ozgun.index.bin");
  fs.copyFileSync(ozgunYol, hedef);
  const k = { ozgun: { dosya: hedef, sha: shaDosya(hedef), tarih: tarih(), kaynak: ozgunYol }, eskiOzgunler: [], kurulu: null };
  kayitYaz(k);
  adim("Oyunun dosya listesi kaydedildi.");
  return { tamam: true, mesaj: "Kurulum hazırlandı." };
}

function oyunKapaliMi() {
  const acik = oyunAcik();
  if (acik.length && !DENEME_KOSUSU) throw new Error("Oyun açık. Oyunu kapatıp yeniden deneyin.");
}

function yeniOzgun(kayit) {
  const hedef = path.join(KURK, `ozgun-${tarih().replace(/[-:]/g, "").slice(0, 13)}.index.bin`);
  adim("Oyun güncellenmiş: yeni sürümün dosya listesi kaydediliyor …");
  fs.copyFileSync(INDEX, hedef);
  kayit.eskiOzgunler.push(kayit.ozgun);
  kayit.ozgun = { dosya: hedef, sha: shaDosya(hedef), tarih: tarih(), kaynak: "oyun güncellemesi" };
  kayit.kurulu = null;
  kayitYaz(kayit);
}
function ozgunYenile() {
  const d = durum();
  if (d.durum === "ozgun") return { tamam: true, mesaj: "Kayıt zaten oyunun şimdiki dizini." };
  if (d.durum !== "guncellendi") throw new Error(`yalnızca "guncellendi" durumunda yenilenir, şimdiki: ${d.durum}`);
  const kayit = kayitOku();
  yeniOzgun(kayit);
  return { tamam: true, mesaj: `Yeni özgün: ${kayit.ozgun.dosya}` };
}

export function kur(yama) {
  if (!YAMALAR[yama]) throw new Error(`bilinmeyen yama: ${yama}`);
  oyunKapaliMi();
  if (!fs.existsSync(PATCH)) throw new Error(`yazma aracı yok: ${PATCH}`);
  const sira = [["durum", SURE.derin], ["taban", SURE.taban], ["ayar", SURE.ayar], ["ceviri", SURE.uyum], ["zip", SURE.zip], ["koy", SURE.koy], ["yaz", SURE.yaz], ["denetim", SURE.denetim]];
  const top = sira.reduce((t, x) => t + x[1], 0), Y = {};
  let birikim = 0;
  for (const [ad, sn] of sira) { Y[ad] = [Math.round((birikim / top) * 1000) / 10, Math.round(((birikim + sn) / top) * 1000) / 10, sn]; birikim += sn; }
  const yuzde = (ad, s) => asama(s, ...Y[ad]);
  const d = aralikta(Y.durum[0], Y.durum[1], () => durum());
  if (KURULAMAZ.includes(d.durum)) throw new Error(d.aciklama);
  const kayit = kayitOku();
  if (d.durum === "guncellendi") yeniOzgun(kayit);
  const taban = kayit.ozgun.dosya;
  yuzde("taban", "Oyunun özgün dosya listesi okunuyor …");
  const tabanDizin = dizinOku(taban);

  const kabul = [], atlanan = [], girdiler = [], gorulen = new Set();
  let uyum = null;
  const ceviriK = path.join(KURK, "ceviri");
  fs.rmSync(ceviriK, { recursive: true, force: true });
  for (const g of gruplar(yama)) {
    const dosyalar = [];
    if (g.fark) {
      const fy = path.join(VERI, g.fark);
      if (!fs.existsSync(fy)) throw new Error(`çeviri kaydı yok: ${fy}`);
      yuzde(g.ad, `${GRUP_ADI[g.ad]} oyunun bu sürümüne uygulanıyor …`);
      const u = farkUygula(farkOku(fy), (yollar) => dosyalariOku(taban, yollar, tabanDizin, KOKLER));
      uyum = u.sayac;
      const atla = (uyum.ingDegismis || 0) + (uyum.trDegismis || 0) + (uyum.yerYok || 0);
      if (!u.dosyalar.size) {
        atlanan.push({ grup: g.ad, uyum });
        adim(`${GRUP_ADI[g.ad]} kurulmayacak: oyunun bu sürümünde uygulanacak metin bulunamadı`);
        continue;
      }
      if (atla) adim(`Oyun güncellenmiş: ${atla} metin bu sürümde değiştiği için atlandı, ${uyum.uygulanan} metin çevrildi`);
      for (const [y, b] of u.dosyalar) {
        const h = path.join(ceviriK, y);
        fs.mkdirSync(path.dirname(h), { recursive: true }); fs.writeFileSync(h, b);
        dosyalar.push({ ad: y, dosya: h });
      }
    }
    if (g.donusum) {
      yuzde(g.ad, `${GRUP_ADI[g.ad]} oyunun bu sürümüne uygulanıyor …`);
      const ozgun = dosyalariOku(taban, [g.donusum], tabanDizin, KOKLER).get(g.donusum);
      const u = ozgun ? ayarDonustur(ozgun) : { toplam: 0 };
      if (!u.toplam) {
        atlanan.push({ grup: g.ad, yok: !ozgun });
        adim(`${GRUP_ADI[g.ad]} kurulmayacak: ${ozgun ? "oyunun bu sürümünde değiştirilecek yazı tipi adı yok" : "dosya oyunda bulunamadı"}`);
        continue;
      }
      const h = path.join(KURK, "ayar", g.donusum);
      fs.mkdirSync(path.dirname(h), { recursive: true }); fs.writeFileSync(h, u.buf);
      dosyalar.push({ ad: g.donusum, dosya: h });
    }
    for (const k of g.klasorler || []) {
      const kok = path.join(VERI, k);
      if (!fs.existsSync(kok)) throw new Error(`grup klasörü yok: ${kok}`);
      for (const y of dosyaListesi(kok)) dosyalar.push({ ad: y, dosya: path.join(kok, y) });
    }
    for (const x of dosyalar) {
      if (gorulen.has(x.ad)) throw new Error(`iki grupta aynı dosya: ${x.ad}`);
      gorulen.add(x.ad); girdiler.push(x);
    }
    kabul.push(g.ad);
  }
  if (!girdiler.length) throw new Error("kurulacak dosya kalmadı");

  const zip = path.join(KURK, "kur.zip");
  yuzde("zip", `Yama hazırlanıyor (${girdiler.length} dosya) …`);
  zipYaz(zip, girdiler);

  yuzde("koy", "Oyun dosyaları özgün hâline döndürülüyor …");
  dizineKoy(taban);
  ozelSil();
  const geriDon = () => { dizineKoy(taban); ozelSil(); kayit.kurulu = null; kayitYaz(kayit); };

  yuzde("yaz", "Yama oyuna yazılıyor …");
  const env = Y.DOTNET ? { ...process.env, DOTNET_ROOT: Y.DOTNET, DOTNET_ROOT_X64: Y.DOTNET, DOTNET_MULTILEVEL_LOOKUP: "0" } : process.env;
  const p = spawnSync(PATCH, [INDEX, zip], { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", windowsHide: true, timeout: 30 * 60 * 1000, env });
  const m = /Done! Replaced (\d+) files/.exec(p.stdout || "");
  if (p.status !== 0 || p.stderr?.trim() || !m || +m[1] !== girdiler.length) {
    geriDon();
    throw new Error(`yazma başarısız, oyun özgün hâline döndü. PatchBundle3 çıkış ${p.status}${p.error ? " · " + p.error.message : ""}\n${(p.stdout || "").split("\n").filter((s) => !s.startsWith("Replaced:")).join("\n").trim()}\n${(p.stderr || "").trim()}`);
  }

  yuzde("denetim", "Yazılan dosyalar kontrol ediliyor …");
  const yeniDizin = dizinOku(INDEX);
  const fark = dizinFarki(tabanDizin, yeniDizin);
  const beklenen = { farkli: girdiler.length, ozelPaket: girdiler.length, yalnizA: 0, yalnizB: 0 };
  const farkHata = Object.entries(beklenen).filter(([k, v]) => fark[k] !== v).map(([k, v]) => `${k} ${fark[k]} (beklenen ${v})`);
  const okunan = dosyalariOku(INDEX, girdiler.map((x) => x.ad), yeniDizin, KOKLER);
  const tutmayan = girdiler.filter((x) => { const b = okunan.get(x.ad); return !b || sha(b) !== shaDosya(x.dosya); }).map((x) => x.ad);
  if (farkHata.length || tutmayan.length) {
    geriDon();
    throw new Error(`denetim tutmadı, oyun özgün hâline döndü: ${[...farkHata, ...tutmayan.slice(0, 5).map((y) => "geri okunan farklı: " + y)].join(" · ")}`);
  }
  kayit.kurulu = { sha: shaDosya(INDEX), yama, gruplar: kabul, atlanan, uyum, dosya: girdiler.length, tarih: tarih() };
  kayitYaz(kayit);
  fs.rmSync(zip, { force: true });
  fs.rmSync(ceviriK, { recursive: true, force: true });
  const atlananMetin = uyum ? (uyum.ingDegismis || 0) + (uyum.trDegismis || 0) + (uyum.yerYok || 0) : 0;
  const mesaj = kabul.includes("ceviri")
    ? `Yama kuruldu (${YAMALAR[yama].ad}). Oyunu açabilirsiniz.` + (atlanan.length ? ` Kurulmayan: ${atlanan.map((a) => GRUP_ADI[a.grup]).join(", ")}.` : "")
      + (atlananMetin ? ` Oyun güncellendiği için ${atlananMetin} metin oyunun kendi hâliyle kaldı.` : "")
    : `Yalnızca ${kabul.map((g) => GRUP_ADI[g].toLocaleLowerCase("tr")).join(" ve ")} kuruldu. Çeviri kurulmadı: oyunun bu sürümünde uygulanacak metin bulunamadı.`;
  asama(mesaj, 100, 100, 0);
  return { tamam: true, mesaj, gruplar: kabul, atlanan, fark };
}

export function geriAl() {
  oyunKapaliMi();
  const d = aralikta(0, 90, () => durum());
  if (KURULAMAZ.includes(d.durum)) throw new Error(d.aciklama);
  const kayit = kayitOku();
  if (d.durum === "kurulu" || d.durum === "elle") {
    asama("Oyun dosyaları özgün hâline döndürülüyor …", 90, 98, SURE.koy);
    dizineKoy(kayit.ozgun.dosya);
    if (shaDosya(INDEX) !== kayit.ozgun.sha) throw new Error("geri alma sonrası dizin özgünle aynı değil");
  }
  ozelSil();
  kayit.kurulu = null;
  kayitYaz(kayit);
  const mesaj = d.durum === "ozgun" || d.durum === "guncellendi" ? "Yama zaten kurulu değildi; kalan dosyalar temizlendi." : "Yama kaldırıldı, oyun özgün hâline döndü.";
  asama(mesaj, 100, 100, 0);
  return { tamam: true, mesaj };
}

function deneme(yama) {
  const kok = path.join(KURK, `deneme-${YAMALAR[yama].fark}`);
  fs.rmSync(kok, { recursive: true, force: true });
  fs.mkdirSync(path.join(kok, "Bundles2"), { recursive: true });
  const kayit = kayitOku();
  if (!kayit) throw new Error(ACIKLAMA.hazirliksiz);
  fs.copyFileSync(kayit.ozgun.dosya, path.join(kok, "Bundles2/_.index.bin"));
  const veriK = path.join(kok, "veri");
  const kayitK = path.join(veriK, "kurulum", oyunAnahtari(kok));
  fs.mkdirSync(kayitK, { recursive: true });
  fs.mkdirSync(path.join(veriK, "yazma"));
  for (const k of ["font", "sc"]) fs.symlinkSync(path.join(VERI, "yazma", k), path.join(veriK, "yazma", k), "junction");
  const farkAd = `fark/${YAMALAR[yama].fark}.json.gz`;
  fs.mkdirSync(path.join(veriK, "fark"), { recursive: true });
  fs.copyFileSync(path.join(VERI, farkAd), path.join(veriK, farkAd));
  fs.writeFileSync(path.join(kayitK, "kayit.json"), JSON.stringify({ ...kayit, kurulu: null }, null, 2));
  const kos = (...a) => {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...a, "--oyun", kok, "--veri", veriK, "--lib", path.dirname(PATCH), "--asil", OYUN, "--deneme-kosusu"], { encoding: "utf8", maxBuffer: 1 << 26 });
    console.log((r.stdout + r.stderr).trim().split("\n").map((s) => "   │ " + s).join("\n"));
    return r.status;
  };
  const sonuc = [];
  const kontrol = (ad, ok) => { sonuc.push([ad, ok]); console.log(`${ok ? "✅" : "❌"} ${ad}`); };
  kontrol("başlangıç: özgün", /durum: ozgun/.test(spawnSync(process.execPath, [fileURLToPath(import.meta.url), "durum", "--oyun", kok, "--veri", veriK, "--asil", OYUN, "--deneme-kosusu"], { encoding: "utf8" }).stdout));
  kontrol("kur çıkış 0", kos("kur", ...yamaBayrak(yama)) === 0);
  const d1 = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "durum", "--oyun", kok, "--veri", veriK, "--asil", OYUN, "--deneme-kosusu"], { encoding: "utf8" }).stdout;
  kontrol("kurulduktan sonra: kurulu", /durum: kurulu\b/.test(d1));
  const k1 = JSON.parse(fs.readFileSync(path.join(kayitK, "kayit.json"), "utf8"));
  const u1 = k1.kurulu?.uyum || {};
  kontrol(`çeviri kayıttan: ${u1.uygulanan} metin, atlanan yok`, u1.uygulanan > 0 && !u1.ingDegismis && !u1.trDegismis && !u1.yerYok && k1.kurulu.gruplar.join() === "font,ayar,ceviri");
  kontrol("LibGGPK3 paketi yazıldı", fs.existsSync(path.join(kok, "Bundles2/LibGGPK3/0.bundle.bin")));
  const eski = path.join(kayitK, "eski-surum.index.bin");
  fs.copyFileSync(path.join(kok, "Bundles2/_.index.bin"), eski);
  kontrol("geri-al çıkış 0", kos("geri-al") === 0);
  kontrol("geri alınca dizin özgünle aynı", shaDosya(path.join(kok, "Bundles2/_.index.bin")) === kayit.ozgun.sha);
  kontrol("geri alınca LibGGPK3 yok", !fs.existsSync(path.join(kok, "Bundles2/LibGGPK3")));
  fs.writeFileSync(path.join(kayitK, "kayit.json"), JSON.stringify({ ...kayit, eskiOzgunler: [], ozgun: { ...kayit.ozgun, dosya: eski, sha: shaDosya(eski) }, kurulu: { ...k1.kurulu, sha: "eski sürümde kurulan" } }, null, 2));
  const d2 = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "durum", "--oyun", kok, "--veri", veriK, "--asil", OYUN, "--deneme-kosusu"], { encoding: "utf8" }).stdout;
  kontrol("güncelleme: durum guncellendi", /durum: guncellendi\b/.test(d2));
  const f = farkOku(path.join(veriK, farkAd));
  const ty = Object.keys(f.tablolar)[0], cy = Object.keys(f.csd)[0];
  f.tablolar[ty].hucreler[0][4] = "GGG değiştirdi"; f.csd[cy][0][3] = "GGG değiştirdi";
  fs.writeFileSync(path.join(veriK, farkAd), zlib.gzipSync(JSON.stringify(f)));
  kontrol("karşı: değişmiş oyunla kur çıkış 0", kos("kur", ...yamaBayrak(yama)) === 0);
  const kg = JSON.parse(fs.readFileSync(path.join(kayitK, "kayit.json"), "utf8")), k2 = kg.kurulu;
  kontrol("güncelleme: yeni özgün kaydedildi, eskisi listede", kg.ozgun.sha === kayit.ozgun.sha && kg.ozgun.dosya !== eski && kg.eskiOzgunler.length === 1);
  kontrol("karşı: çeviri kuruldu, değişen 2 metin atlandı", k2 && k2.gruplar.join() === "font,ayar,ceviri" && k2.uyum?.trDegismis === 2
    && k2.uyum.uygulanan === (k1.kurulu?.uyum?.uygulanan ?? -9) - 2);
  kontrol("karşı: geri-al çıkış 0", kos("geri-al") === 0);
  kontrol("karşı: geri alınca dizin özgünle aynı", shaDosya(path.join(kok, "Bundles2/_.index.bin")) === kayit.ozgun.sha);
  const tamam = sonuc.every((x) => x[1]);
  if (tamam) fs.rmSync(kok, { recursive: true, force: true });
  console.log(tamam ? "HÜKÜM: TEMİZ — oyuna dokunulmadı (kopya dizin)" : `HÜKÜM: SORUNLU — deneme klasörü bırakıldı: ${kok}`);
  return tamam ? 0 : 1;
}

function sina() {
  const s = [];
  const t = (ad, ok) => { s.push([ad, ok]); console.log(`${ok ? "✅" : "❌"} ${ad}`); };
  const kayit = { ozgun: { sha: "A" }, kurulu: { sha: "K" } };
  t("sha kurulu → kurulu", durumSec({ shaSimdi: "K", kayit }) === "kurulu");
  t("sha özgün → özgün", durumSec({ shaSimdi: "A", kayit }) === "ozgun");
  t("sha tanımsız, fark yok → derin", durumSec({ shaSimdi: "X", kayit }) === "derin");
  const f = (o) => ({ ayni: 10, farkli: 0, yalnizA: 0, yalnizB: 0, ozelPaket: 0, ...o });
  t("yalnızca LibGGPK3'e geçen → elle", durumSec({ shaSimdi: "X", kayit, fark: f({ farkli: 3, ozelPaket: 3 }), ozelPaketVar: true }) === "elle");
  t("LibGGPK3 yok, kayıtlar değişmiş → güncellendi", durumSec({ shaSimdi: "X", kayit, fark: f({ farkli: 500, yalnizB: 20 }), ozelPaketVar: false }) === "guncellendi");
  t("karşı: LibGGPK3 var ama başka kayıt da değişmiş → bilinmeyen", durumSec({ shaSimdi: "X", kayit, fark: f({ farkli: 4, ozelPaket: 3 }), ozelPaketVar: true }) === "bilinmeyen");
  t("karşı: LibGGPK3 var, yeni dosya eklenmiş → bilinmeyen", durumSec({ shaSimdi: "X", kayit, fark: f({ farkli: 3, ozelPaket: 3, yalnizB: 1 }), ozelPaketVar: true }) === "bilinmeyen");
  t("yama seçimi: dört bileşim kendi klasörüne, bayraklar gidiş-dönüş",
    ["tam", "ad", "tam-renk", "ad-renk"].every((y) => yamaSec(yamaBayrak(y)) === y)
    && YAMALAR[yamaSec(["--renkli"])].klasor === "yama-renkli" && YAMALAR[yamaSec(["--ad-ingilizce", "--renkli"])].klasor === "yama-ad-ingilizce-renkli"
    && new Set(Object.values(YAMALAR).map((x) => x.klasor)).size === 4);
  t("kurulu kaydı yokken sha eşleşmesi çökmez", durumSec({ shaSimdi: "K", kayit: { ozgun: { sha: "A" }, kurulu: null }, fark: null }) === "derin");

  const u16 = (m) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(m, "utf16le")]);
  const ozgunA = path.join(VERI, "cikarilan", AYAR_YOLU), eskiA = path.join(VERI, "yazma/ayar", AYAR_YOLU);
  if (fs.existsSync(ozgunA) && fs.existsSync(eskiA)) {
    const r = ayarDonustur(fs.readFileSync(ozgunA));
    t(`ayar: özgünden üretilen = eski kurulan dosya (${r.toplam} ad)`, r.buf.equals(fs.readFileSync(eskiA)));
    t("karşı: ikinci kez uygulanınca değişen yok (-tr-TR yeniden eklenmez)", ayarDonustur(r.buf).toplam === 0 && ayarDonustur(r.buf).buf.equals(r.buf));
  } else console.log("·  ayar: özgün ya da eski dosya bu bilgisayarda yok, karşılaştırma atlandı");
  const g1 = ayarDonustur(u16('<a typeface="Fontin Smallcaps" s="1"/>\n<yeni typeface="Fontin Smallcaps"/><b typeface="OptimusPrincepsSemiBold"/>'));
  t("ayar: güncellenmiş dosyada yeni satır da bağlanır, UTF-16 BOM korunur", g1.toplam === 3 && g1.buf[0] === 0xff && g1.buf[1] === 0xfe
    && g1.buf.subarray(2).toString("utf16le") === '<a typeface="Fontin-SmallCaps-tr-TR" s="1"/>\n<yeni typeface="Fontin-SmallCaps-tr-TR"/><b typeface="OptimusPrincepsSemiBold-tr-TR"/>');
  t("karşı: adı olmayan dosyada değişen 0 (grup kurulmaz)", ayarDonustur(u16('<a typeface="Fontin"/>')).toplam === 0);
  t("karşı: benzer ad değişmez (Fontin Smallcaps Bold)", ayarDonustur(Buffer.from('<a typeface="Fontin Smallcaps Bold"/>')).toplam === 0);

  const tar = "C:/Windows/System32/tar.exe";
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kurulum-sina-"));
  try {
    fs.mkdirSync(path.join(tmp, "g/data/x"), { recursive: true });
    const d1 = crypto.randomBytes(70000), d2 = Buffer.from("Türkçe ğüşıöç İ", "utf8");
    fs.writeFileSync(path.join(tmp, "g/data/x/bir.datc64"), d1);
    fs.writeFileSync(path.join(tmp, "g/data/iki.csd"), d2);
    const z = path.join(tmp, "s.zip");
    zipYaz(z, [{ ad: "data/x/bir.datc64", dosya: path.join(tmp, "g/data/x/bir.datc64") }, { ad: "data/iki.csd", dosya: path.join(tmp, "g/data/iki.csd") }]);
    const liste = execFileSync(tar, ["-tf", z], { encoding: "utf8" }).trim().split(/\r?\n/);
    t("zip: adlar eğik çizgili ve sıralı", JSON.stringify(liste) === JSON.stringify(["data/x/bir.datc64", "data/iki.csd"]));
    fs.mkdirSync(path.join(tmp, "c"));
    execFileSync(tar, ["-xf", z, "-C", path.join(tmp, "c")]);
    t("zip: içerik birebir", fs.readFileSync(path.join(tmp, "c/data/x/bir.datc64")).equals(d1) && fs.readFileSync(path.join(tmp, "c/data/iki.csd")).equals(d2));
    const bozuk = fs.readFileSync(z); bozuk[30 + "data/x/bir.datc64".length + 100] ^= 0xff; fs.writeFileSync(z, bozuk);
    let yakaladi = false;
    try { execFileSync(tar, ["-xf", z, "-C", path.join(tmp, "c")], { stdio: "pipe" }); } catch { yakaladi = true; }
    t("karşı: bozulan baytı tar yakalıyor (crc doğru yazılmış)", yakaladi);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return s.every((x) => x[1]) ? 0 : 1;
}

const anaProgram = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (anaProgram) {
  const komut = process.argv[2];
  const yama = yamaSec(process.argv);
  try {
    let r;
    if (komut === "durum") {
      r = durum();
      if (!JSON_CIKTI) {
        console.log(`durum: ${r.durum} — ${r.aciklama}`);
        if (r.yamaAdi) console.log(`yama: ${r.yamaAdi} · gruplar: ${r.gruplar.join(" + ")}${r.atlanan?.length ? ` · kurulmayan: ${r.atlanan.map((a) => a.grup).join(", ")}` : ""} · ${r.tarih}`);
        if (r.fark) console.log(`kayıt farkı (özgüne göre): ${JSON.stringify(r.fark)}`);
        if (r.artikKlasor) console.log("not: Bundles2/LibGGPK3 klasörü artık (dizin onu kullanmıyor); Kur ya da Kaldır siler");
        console.log(`oyun: ${r.oyunAcik?.length ? "AÇIK (" + r.oyunAcik.join(", ") + ")" : "kapalı"}`);
      }
    } else if (komut === "kur") r = kur(yama);
    else if (komut === "geri-al") r = geriAl();
    else if (komut === "hazirla" && process.argv[3]) r = hazirla(process.argv[3]);
    else if (komut === "ozgun-yenile") { r = ozgunYenile(); if (!JSON_CIKTI) console.log(r.mesaj); }
    else if (komut === "deneme") process.exitCode = deneme(yama);
    else if (komut === "--sina") process.exitCode = sina();
    else { console.log("kullanım: durum | kur [--ad-ingilizce] [--renkli] | geri-al | hazirla <özgün dizin> | ozgun-yenile | deneme [--ad-ingilizce] [--renkli] | --sina  (ortak: --json --oyun --veri)"); process.exitCode = 2; }
    if (r && JSON_CIKTI) console.log("JSON " + JSON.stringify(r));
  } catch (e) {
    if (JSON_CIKTI) console.log("JSON " + JSON.stringify({ tamam: false, hata: e.message }));
    else console.error(`⛔ ${e.message}`);
    process.exitCode = 1;
  }
}
