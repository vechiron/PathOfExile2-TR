# Paket (.bundle.bin) çözücü köprüsü: Oodle sıkıştırmasını oo2core.dll açar.
# Node doğrudan DLL çağıramadığı için tools/paket.mjs bunu çağırır.
# Biçim: LibGGPK3/LibBundle3/Bundle.cs (Header + parça boyları + parçalar).
# Kullanım: powershell -File paket-ac.ps1 -Dll <oo2core.dll> -Liste <dosya>
#   Liste dosyasının her satırı: <girdi paketi>\t<çıktı dosyası>
# Yalnızca okur: girdi paketine yazmaz.
param([Parameter(Mandatory)][string]$Dll, [Parameter(Mandatory)][string]$Liste)
$ErrorActionPreference = 'Stop'

$kod = @"
using System;
using System.IO;
using System.Runtime.InteropServices;
public static class PaketAc {
  [DllImport(@"$Dll", CallingConvention = CallingConvention.Cdecl)]
  static extern long OodleLZ_Decompress(byte[] buf, long bufSize, byte[] outBuf, long outSize,
    int fuzzSafe, int checkCRC, int verbosity, IntPtr dictBase, long dictSize,
    IntPtr cb, IntPtr cbData, IntPtr decMem, long decMemSize, int threadPhase);

  public static string Ac(string girdi, string cikti) {
    using (var f = File.OpenRead(girdi)) {
      var r = new BinaryReader(f);
      int acik = r.ReadInt32();     // uncompressed_size
      int sikisik = r.ReadInt32();  // compressed_size
      int bas = r.ReadInt32();      // head_size
      int sikistirici = r.ReadInt32();
      r.ReadInt32(); r.ReadInt64(); r.ReadInt64();
      int parca = r.ReadInt32();
      int parcaBoy = r.ReadInt32();
      r.ReadInt32(); r.ReadInt32(); r.ReadInt32(); r.ReadInt32();
      var boylar = new int[parca];
      for (int i = 0; i < parca; i++) boylar[i] = r.ReadInt32();
      f.Position = 12 + bas;
      var sonuc = new byte[acik];
      var gecici = new byte[parcaBoy + 65536];
      var tmpCikti = new byte[parcaBoy];
      int yer = 0;
      for (int i = 0; i < parca; i++) {
        int hedef = (i == parca - 1) ? acik - parcaBoy * (parca - 1) : parcaBoy;
        var oku = r.ReadBytes(boylar[i]);
        long n = OodleLZ_Decompress(oku, oku.Length, tmpCikti, hedef, 1, 0, 0,
          IntPtr.Zero, 0, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, 0, 3);
        if (n != hedef) throw new Exception("parca " + i + " acilamadi: " + n + " != " + hedef);
        Buffer.BlockCopy(tmpCikti, 0, sonuc, yer, hedef);
        yer += hedef;
      }
      File.WriteAllBytes(cikti, sonuc);
      return "TAMAM " + girdi + " sikistirici=" + sikistirici + " parca=" + parca + " acik=" + acik;
    }
  }
}
"@
Add-Type -TypeDefinition $kod

$hata = 0
foreach ($satir in Get-Content -LiteralPath $Liste -Encoding UTF8) {
  if (-not $satir.Trim()) { continue }
  $p = $satir -split "`t"
  try { [PaketAc]::Ac($p[0], $p[1]) }
  catch { Write-Output ("HATA " + $p[0] + " : " + $_.Exception.InnerException.Message + $_.Exception.Message); $hata++ }
}
exit $hata
