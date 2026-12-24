#!/usr/bin/env node
// Pencereyi Windows'un kendi C# derleyicisiyle derler: derle.mjs [çıktı.exe] [--sanat] [--oyun <oyun klasörü>]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { sanatHazirla } from "./sanat.mjs";
import { KOK, PAKETLI, VERI } from "../tools/yollar.mjs";

const BURA = path.dirname(fileURLToPath(import.meta.url));
const ARAC = path.resolve(BURA, "../tools/kurulum.mjs");
const CSC = "C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe";
const arg = process.argv.slice(2);
const oyunSira = arg.indexOf("--oyun");
const OYUN = oyunSira >= 0 ? arg.splice(oyunSira, 2)[1] : undefined;
const CIKTI = arg.find((a) => !a.startsWith("--")) || (PAKETLI ? path.join(KOK, "TurkceYama.exe") : path.join(VERI, "uygulama/TurkceYama.exe"));
const SANAT = PAKETLI ? path.join(BURA, "sanat") : path.join(VERI, "uygulama/sanat");
if (arg.includes("--sanat") || !fs.existsSync(path.join(SANAT, "optimus-tr.ttf"))) for (const s of sanatHazirla(SANAT, OYUN)) console.log(`sanat: ${s}`);
const SIMGE = path.join(BURA, "simge");
const gomulu = [SANAT, SIMGE].flatMap((k) => fs.readdirSync(k).filter((a) => /\.(png|ttf)$/.test(a)).map((a) => `/resource:${path.join(k, a)},${a}`));
if (!gomulu.some((g) => g.endsWith(",logo.png"))) throw new Error(`sanat klasöründe logo yok: ${SANAT}`);

const g = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "turkceyama-")), "Yollar.g.cs");
fs.writeFileSync(g, `namespace TurkceYama { static class Yollar { public const string ARAC = @"${ARAC.replace(/"/g, '""')}"; } }\n`);
fs.mkdirSync(path.dirname(CIKTI), { recursive: true });
try {
  const c = execFileSync(CSC, ["/nologo", "/target:winexe", "/codepage:65001", "/optimize+", "/platform:anycpu", `/win32icon:${path.join(SIMGE, "vechiron.ico")}`,
    "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll", "/r:System.Web.Extensions.dll", "/r:System.Core.dll", ...gomulu,
    `/out:${CIKTI}`, path.join(BURA, "TurkceYama.cs"), g], { encoding: "utf8" });
  if (c.trim()) console.log(c.trim());
  console.log(`derlendi: ${CIKTI} (araç: ${ARAC} · gömülü ${gomulu.length} dosya)`);
} catch (e) {
  console.error(`⛔ derleme hatası:\n${e.stdout || ""}${e.stderr || ""}`);
  process.exitCode = 1;
} finally { fs.rmSync(path.dirname(g), { recursive: true, force: true }); }
