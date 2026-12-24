#!/usr/bin/env node
// Oyunun DDS (BC7) resimlerini PNG'ye çevirir.
import fs from "node:fs";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const P2 = [
  "0011001100110011", "0001000100010001", "0111011101110111", "0001001100110111", "0000000100010011", "0011011101111111",
  "0001001101111111", "0000000100110111", "0000000000010011", "0011011111111111", "0000000101111111", "0000000000010111",
  "0001011111111111", "0000000011111111", "0000111111111111", "0000000000001111", "0000100011101111", "0111000100000000",
  "0000000010001110", "0111001100010000", "0011000100000000", "0000100011001110", "0000000010001100", "0111001100110001",
  "0011000100010000", "0000100010001100", "0110011001100110", "0011011001101100", "0001011111101000", "0000111111110000",
  "0111000110001110", "0011100110011100", "0101010101010101", "0000111100001111", "0101101001011010", "0011001111001100",
  "0011110000111100", "0101010110101010", "0110100101101001", "0101101010100101", "0111001111001110", "0001001111001000",
  "0011001001001100", "0011101111011100", "0110100110010110", "0011110011000011", "0110011010011001", "0000011001100000",
  "0100111001000000", "0010011100100000", "0000001001110010", "0000010011100100", "0110110010010011", "0011011011001001",
  "0110001110011100", "0011100111000110", "0110110011001001", "0110001100111001", "0111111010000001", "0001100011100111",
  "0000111100110011", "0011001111110000", "0010001011101110", "0100010001110111",
].map((s) => [...s].map(Number));
const P3 = [
  "0011001102212222", "0001001122112221", "0000200122112211", "0222002200110111", "0000000011221122", "0011001100220022",
  "0022002211111111", "0011001122112211", "0000000011112222", "0000111111112222", "0000111122222222", "0012001200120012",
  "0112011201120112", "0122012201220122", "0011011211221222", "0011200122002220", "0001001101121122", "0111001120012200",
  "0000112211221122", "0022002200221111", "0111011102220222", "0001000122212221", "0000001101220122", "0000110022102210",
  "0122012200110000", "0012001211222222", "0110122112210110", "0000011012211221", "0022110211020022", "0110011020022222",
  "0011012201220011", "0000200022112221", "0000000211221222", "0222002200120011", "0011001200220222", "0120012001200120",
  "0000111122220000", "0120120120120120", "0120201212010120", "0011220011220011", "0011112222000011", "0101010122222222",
  "0000000021212121", "0022112200221122", "0022001100220011", "0220122102201221", "0101222222220101", "0000212121212121",
  "0101010101012222", "0222011102220111", "0002111200021112", "0000211221122112", "0222011101110222", "0002111211120002",
  "0110011001102222", "0000000021122112", "0110011022222222", "0022001100110022", "0022112211220022", "0000000000002112",
  "0002000100020001", "0222122202221222", "0101222222222222", "0111201122012220",
].map((s) => [...s].map(Number));
const A2 = [15,15,15,15,15,15,15,15, 15,15,15,15,15,15,15,15, 15,2,8,2,2,8,8,15, 2,8,2,2,8,8,2,2,
  15,15,6,8,2,8,15,15, 2,8,2,2,2,15,15,6, 6,2,6,8,15,15,2,2, 15,15,15,15,15,2,2,15];
const A3a = [3,3,15,15,8,3,15,15, 8,8,6,6,6,5,3,3, 3,3,8,15,3,3,6,10, 5,8,8,6,8,5,15,15,
  8,15,3,5,6,10,8,15, 15,3,15,5,15,15,15,15, 3,15,5,5,5,8,5,10, 5,10,8,13,15,12,3,3];
const A3b = [15,8,8,3,15,15,3,8, 15,15,15,15,15,15,15,8, 15,8,15,3,15,8,15,8, 3,15,6,10,15,15,10,8,
  15,3,15,10,10,8,9,10, 6,15,8,15,3,6,6,8, 15,3,15,15,15,15,15,15, 15,15,15,15,3,15,15,8];
const W = { 2: [0, 21, 43, 64], 3: [0, 9, 18, 27, 37, 46, 55, 64], 4: [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64] };
const MOD = [
  [3, 4, 0, 0, 4, 0, 1, 0, 3, 0], [2, 6, 0, 0, 6, 0, 0, 1, 3, 0], [3, 6, 0, 0, 5, 0, 0, 0, 2, 0], [2, 6, 0, 0, 7, 0, 1, 0, 2, 0],
  [1, 0, 2, 1, 5, 6, 0, 0, 2, 3], [1, 0, 2, 0, 7, 8, 0, 0, 2, 2], [1, 0, 0, 0, 7, 7, 1, 0, 4, 0], [2, 6, 0, 0, 5, 5, 1, 0, 2, 0],
];

const ara = (a, b, w) => (((64 - w) * a + w * b + 32) >> 6);
const genislet = (v, n) => (n >= 8 ? v : ((v << (8 - n)) | (v >> (2 * n - 8))));

export function bc7Blok(b, o, cikti) {
  let bit = 0;
  const oku = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++, bit++) v |= ((b[o + (bit >> 3)] >> (bit & 7)) & 1) << i;
    return v;
  };
  let mod = 0;
  while (mod < 8 && !oku(1)) mod++;
  if (mod === 8) { cikti.fill(0); return -1; }
  const [NS, PB, RB, ISB, CB, AB, EPB, SPB, IB, IB2] = MOD[mod];
  const bolum = oku(PB), don = oku(RB), sec = oku(ISB);
  const uc = Array.from({ length: NS * 2 }, () => [0, 0, 0, 255]);
  for (let k = 0; k < 3; k++) for (let e = 0; e < NS * 2; e++) uc[e][k] = oku(CB);
  if (AB) for (let e = 0; e < NS * 2; e++) uc[e][3] = oku(AB);
  const pb = [];
  if (EPB) for (let e = 0; e < NS * 2; e++) pb.push(oku(1));
  if (SPB) for (let s = 0; s < NS; s++) { const p = oku(1); pb.push(p, p); }
  for (let e = 0; e < NS * 2; e++) {
    for (let k = 0; k < 4; k++) {
      const n = k < 3 ? CB : AB;
      if (!n) continue;
      let v = uc[e][k], m = n;
      if (pb.length) { v = (v << 1) | pb[e]; m = n + 1; }
      uc[e][k] = genislet(v, m);
    }
  }
  const tablo = NS === 1 ? null : NS === 2 ? P2[bolum] : P3[bolum];
  const capa = NS === 1 ? [0] : NS === 2 ? [0, A2[bolum]] : [0, A3a[bolum], A3b[bolum]];
  const ix1 = new Array(16), ix2 = new Array(16);
  for (let i = 0; i < 16; i++) {
    const alt = tablo ? tablo[i] : 0;
    ix1[i] = oku(capa[alt] === i ? IB - 1 : IB);
  }
  if (IB2) for (let i = 0; i < 16; i++) ix2[i] = oku(i === 0 ? IB2 - 1 : IB2);
  for (let i = 0; i < 16; i++) {
    const alt = tablo ? tablo[i] : 0, e0 = uc[alt * 2], e1 = uc[alt * 2 + 1];
    let ri, rb, ai, ab;
    if (!IB2) { ri = ai = ix1[i]; rb = ab = IB; }
    else if (sec === 0) { ri = ix1[i]; rb = IB; ai = ix2[i]; ab = IB2; }
    else { ri = ix2[i]; rb = IB2; ai = ix1[i]; ab = IB; }
    const px = [ara(e0[0], e1[0], W[rb][ri]), ara(e0[1], e1[1], W[rb][ri]), ara(e0[2], e1[2], W[rb][ri]), ara(e0[3], e1[3], W[ab][ai])];
    if (don) { const t = px[3]; px[3] = px[don - 1]; px[don - 1] = t; }
    cikti.set(px, i * 4);
  }
  return mod;
}

function bc1Blok(b, o, cikti, alfaVar) {
  const c0 = b.readUInt16LE(o), c1 = b.readUInt16LE(o + 2);
  const r = (c) => [genislet((c >> 11) & 31, 5), genislet((c >> 5) & 63, 6), genislet(c & 31, 5), 255];
  const p = [r(c0), r(c1)];
  if (c0 > c1 || !alfaVar) {
    p[2] = p[0].map((v, k) => (k === 3 ? 255 : ((2 * v + p[1][k]) / 3) | 0));
    p[3] = p[0].map((v, k) => (k === 3 ? 255 : ((v + 2 * p[1][k]) / 3) | 0));
  } else { p[2] = p[0].map((v, k) => (k === 3 ? 255 : (v + p[1][k]) >> 1)); p[3] = [0, 0, 0, 0]; }
  const ix = b.readUInt32LE(o + 4);
  for (let i = 0; i < 16; i++) cikti.set(p[(ix >> (2 * i)) & 3], i * 4);
}

function bc3Blok(b, o, cikti) {
  bc1Blok(b, o + 8, cikti, false);
  const a0 = b[o], a1 = b[o + 1], a = [a0, a1];
  if (a0 > a1) for (let i = 1; i < 7; i++) a.push((((7 - i) * a0 + i * a1) / 7) | 0);
  else { for (let i = 1; i < 5; i++) a.push((((5 - i) * a0 + i * a1) / 5) | 0); a.push(0, 255); }
  let bits = 0n;
  for (let i = 0; i < 6; i++) bits |= BigInt(b[o + 2 + i]) << BigInt(8 * i);
  for (let i = 0; i < 16; i++) cikti[i * 4 + 3] = a[Number((bits >> BigInt(3 * i)) & 7n)];
}

export function ddsCoz(b) {
  if (b.toString("latin1", 0, 4) !== "DDS ") throw new Error("DDS değil (imza yok)");
  const boy = b.readUInt32LE(12), en = b.readUInt32LE(16), fcc = b.toString("latin1", 84, 88);
  let veri = 128, bicim;
  if (fcc === "DX10") {
    const dxgi = b.readUInt32LE(128); veri = 148;
    bicim = { 98: "bc7", 99: "bc7", 71: "bc1", 72: "bc1", 77: "bc3", 78: "bc3", 28: "rgba", 29: "rgba", 87: "bgra", 91: "bgra" }[dxgi];
    if (!bicim) throw new Error(`desteklenmeyen DXGI biçimi ${dxgi}`);
  } else bicim = { DXT1: "bc1", DXT5: "bc3" }[fcc];
  if (!bicim) throw new Error(`desteklenmeyen biçim ${JSON.stringify(fcc)}`);
  const rgba = new Uint8Array(en * boy * 4);
  if (bicim === "rgba" || bicim === "bgra") {
    for (let i = 0; i < en * boy; i++) {
      const s = veri + i * 4;
      if (bicim === "rgba") rgba.set(b.subarray(s, s + 4), i * 4);
      else { rgba[i * 4] = b[s + 2]; rgba[i * 4 + 1] = b[s + 1]; rgba[i * 4 + 2] = b[s]; rgba[i * 4 + 3] = b[s + 3]; }
    }
    return { en, boy, rgba, bicim };
  }
  const bx = Math.ceil(en / 4), by = Math.ceil(boy / 4), bb = bicim === "bc1" ? 8 : 16;
  if (veri + bx * by * bb > b.length) throw new Error(`veri kısa: ${b.length} < ${veri + bx * by * bb}`);
  const blok = new Uint8Array(64);
  for (let y = 0; y < by; y++) for (let x = 0; x < bx; x++) {
    const o = veri + (y * bx + x) * bb;
    blok.fill(255);
    if (bicim === "bc7") bc7Blok(b, o, blok); else if (bicim === "bc1") bc1Blok(b, o, blok, true); else bc3Blok(b, o, blok);
    for (let py = 0; py < 4; py++) for (let px = 0; px < 4; px++) {
      const X = x * 4 + px, Y = y * 4 + py;
      if (X < en && Y < boy) rgba.set(blok.subarray((py * 4 + px) * 4, (py * 4 + px) * 4 + 4), (Y * en + X) * 4);
    }
  }
  return { en, boy, rgba, bicim };
}

export function pngYaz(en, boy, rgba) {
  const parca = (tur, veri) => {
    const u = Buffer.alloc(4); u.writeUInt32BE(veri.length);
    const tv = Buffer.concat([Buffer.from(tur, "latin1"), veri]);
    const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(tv) >>> 0);
    return Buffer.concat([u, tv, c]);
  };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(en, 0); ih.writeUInt32BE(boy, 4); ih[8] = 8; ih[9] = 6;
  const ham = Buffer.alloc((en * 4 + 1) * boy);
  for (let y = 0; y < boy; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * en * 4, en * 4).copy(ham, y * (en * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), parca("IHDR", ih),
    parca("IDAT", zlib.deflateSync(ham, { level: 9 })), parca("IEND", Buffer.alloc(0))]);
}

function sina() {
  let hata = 0;
  const dene = (ad, kosul) => { console.log(`${kosul ? "✅" : "❌"} ${ad}`); if (!kosul) hata++; };
  dene("P2: 64 satır × 16", P2.length === 64 && P2.every((r) => r.length === 16));
  dene("P3: 64 satır × 16", P3.length === 64 && P3.every((r) => r.length === 16));
  dene("piksel 0 hep alt küme 0", P2.every((r) => r[0] === 0) && P3.every((r) => r[0] === 0));
  dene("A2 çapası alt küme 1'de", A2.every((a, i) => P2[i][a] === 1));
  dene("A3a çapası alt küme 1'de", A3a.every((a, i) => P3[i][a] === 1));
  dene("A3b çapası alt küme 2'de", A3b.every((a, i) => P3[i][a] === 2));
  const toplam = MOD.map(([NS, PB, RB, ISB, CB, AB, EPB, SPB, IB, IB2], m) =>
    m + 1 + PB + RB + ISB + NS * 2 * (3 * CB + AB) + (EPB ? NS * 2 : 0) + (SPB ? NS : 0) + (16 * IB - NS) + (IB2 ? 16 * IB2 - 1 : 0));
  dene(`her mod 128 bit (${toplam.join(",")})`, toplam.every((t) => t === 128));
  const yaz = (alanlar) => { const b = Buffer.alloc(16); let bit = 0;
    for (const [v, n] of alanlar) for (let i = 0; i < n; i++, bit++) if ((v >> i) & 1) b[bit >> 3] |= 1 << (bit & 7); return b; };
  const m6 = (i0, ix) => yaz([[64, 7], [0, 7], [127, 7], [0, 7], [127, 7], [0, 7], [127, 7], [0, 7], [127, 7], [0, 1], [1, 1], [i0, 3], ...Array(15).fill([ix, 4])]);
  const c = new Uint8Array(64);
  dene("mod 6 bloğu mod olarak okunuyor", bc7Blok(m6(7, 15), 0, c) === 6);
  dene("mod 6: indeks 15 → uç 1 (254|1=255)", c[4] === 255 && c[7] === 255);
  dene("mod 6: piksel 0 indeks 7 (çapa 3 bit) → ara değer", c[0] === ara(0, 255, W[4][7]));
  bc7Blok(m6(0, 0), 0, c);
  dene("mod 6: indeks 0 → uç 0 (0|0 → 0)", c[4] === 0 && c[7] === 0);
  const yedek = A2[17]; A2[17] = 0;
  const yakaladi = !A2.every((a, i) => P2[i][a] === 1); A2[17] = yedek;
  dene("karşı: bozulan çapa yakalanıyor", yakaladi);
  const p = pngYaz(2, 1, new Uint8Array([255, 0, 0, 255, 0, 0, 255, 128]));
  dene("png imzası ve IHDR", p.readUInt32BE(16) === 2 && p.readUInt32BE(20) === 1 && p.toString("latin1", 1, 4) === "PNG");
  console.log(hata ? `HÜKÜM: ${hata} HATA` : "HÜKÜM: TEMİZ");
  process.exitCode = hata ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const [a, b] = process.argv.slice(2);
  if (a === "--sina") sina();
  else if (a && b) {
    const r = ddsCoz(fs.readFileSync(a));
    fs.writeFileSync(b, pngYaz(r.en, r.boy, r.rgba));
    console.log(`${r.bicim} ${r.en}x${r.boy} → ${b}`);
  } else { console.error("kullanım: node tools/dds.mjs <girdi.dds> <çıktı.png> | --sina"); process.exitCode = 2; }
}
