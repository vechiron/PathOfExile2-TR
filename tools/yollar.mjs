// Veri, kayıt ve önbellek klasörlerinin yerleri.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PAKETLI = fs.existsSync(path.join(KOK, "paket.json"));
const GELISTIRME = "C:/poe2-tr-font";
const KULLANICI = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "PoE2TurkceYama");

export const VERI = process.env.POE_VERI || (PAKETLI ? path.join(KOK, "veri") : GELISTIRME);
export const KAYIT_KOKU = process.env.POE_KAYIT || (PAKETLI ? KULLANICI : GELISTIRME);
export const LIBGGPK3 = process.env.POE_LIBGGPK3 || (PAKETLI ? path.join(VERI, "LibGGPK3") : path.join(GELISTIRME, "indirilen/v2.7.5/win-x64"));
export const OO2CORE = process.env.POE_OO2CORE || path.join(LIBGGPK3, "oo2core.dll");
export const ONBELLEK = process.env.POE_ONBELLEK || path.join(PAKETLI ? KULLANICI : GELISTIRME, "onbellek");
export const DOTNET = PAKETLI && fs.existsSync(path.join(VERI, "dotnet")) ? path.join(VERI, "dotnet") : null;
