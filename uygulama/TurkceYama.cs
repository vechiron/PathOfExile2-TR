// Path of Exile 2 Türkçe yama penceresi. İşi tools/kurulum.mjs yapar; pencere onu --json ile çağırır,
// "ADIM …" satırlarını günlüğe yazar, son "JSON {…}" satırından sonucu okur.
// Derleme: node uygulama/derle.mjs (Windows'un kendi csc'si, C# 5; ARAC sabiti Yollar.g.cs'ten gelir).
// Görünüş: kurulum programı yerleşimi (solda oyunun Atziri yükleme resminden şerit, sağda durum ve seçenek, altta imza
// ve düğmeler). Resimler ve başlık yazı tipi oyunun kendi dosyalarından (uygulama/sanat.mjs), exe'ye gömülü; gövde
// metni Segoe UI (oyunun Fontin'i küçük boyda zor okunuyordu). Öğeler elle çizilir: Windows'un hazır denetimleri koyu
// zeminde düzgün çizmiyor.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace TurkceYama {
  static class Renk {
    public static readonly Color
      Panel = Color.FromArgb(21, 16, 19), PanelAlt = Color.FromArgb(15, 11, 14), Serit = Color.FromArgb(10, 8, 9),
      Cizgi = Color.FromArgb(58, 47, 50),
      Altin = Color.FromArgb(226, 184, 104), AltinAcik = Color.FromArgb(250, 222, 160), AltinKoyu = Color.FromArgb(176, 126, 60),
      Krem = Color.FromArgb(240, 232, 218), Soluk = Color.FromArgb(184, 172, 158), Silik = Color.FromArgb(128, 116, 106),
      Yesil = Color.FromArgb(118, 214, 146), Sari = Color.FromArgb(240, 182, 92), Kirmizi = Color.FromArgb(236, 108, 92),
      Vurgu = Color.FromArgb(168, 106, 38), VurguAcik = Color.FromArgb(188, 122, 46), VurguKoyu = Color.FromArgb(146, 90, 32);
  }

  // Küçük ekranda pencere orantılı küçülür: yerleşim mantıksal birimde (860×672), çizim ScaleTransform ile,
  // parça konumları Fiz ile ekran pikseline çevrilir
  static class Olcek {
    public static float S = 1f;
    public static int F(float v) { return (int)Math.Round(v * S); }
    public static Rectangle Fiz(Rectangle r) { int x = F(r.X), y = F(r.Y); return new Rectangle(x, y, F(r.Right) - x, F(r.Bottom) - y); }
  }

  // Gömülü yazı tipleri ve resimler (derle.mjs /resource ile koyar)
  static class Sanat {
    static readonly PrivateFontCollection fontlar = new PrivateFontCollection();
    static readonly Dictionary<string, FontFamily> aileler = new Dictionary<string, FontFamily>();
    static readonly List<IntPtr> bellek = new List<IntPtr>();

    public static Stream Akis(string ad) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(ad); }
    public static Image Resim(string ad) { var s = Akis(ad); return s == null ? null : Image.FromStream(s); }

    // gömülü yazı tipi (yalnızca başlık); yoksa Windows'un yakın yazı tipine düşer
    public static Font Yazi(string ad, float boy, FontStyle stil, string yedek) {
      FontFamily aile;
      if (!aileler.TryGetValue(ad, out aile)) {
        aile = null;
        var s = Akis(ad);
        if (s != null) {
          var b = new byte[s.Length]; s.Read(b, 0, b.Length);
          var p = Marshal.AllocCoTaskMem(b.Length); Marshal.Copy(b, 0, p, b.Length); bellek.Add(p);
          var onceki = fontlar.Families.Select(f => f.Name).ToList();
          fontlar.AddMemoryFont(p, b.Length);
          aile = fontlar.Families.FirstOrDefault(f => !onceki.Contains(f.Name));
        }
        aileler[ad] = aile;
      }
      if (aile != null) foreach (var st in new[] { stil, FontStyle.Regular, FontStyle.Bold })
        if (aile.IsStyleAvailable(st)) return new Font(aile, boy, st, GraphicsUnit.Pixel);
      return new Font(yedek, boy, stil, GraphicsUnit.Pixel);
    }
    // gövde metni: Windows'un kendi yazı tipi (Türkçe harfleri tam, küçük boyda okunaklı)
    public static Font Govde(float boy) { return new Font("Segoe UI", boy, FontStyle.Regular, GraphicsUnit.Pixel); }
    public static Font Kalin(float boy) { return new Font("Segoe UI Semibold", boy, FontStyle.Regular, GraphicsUnit.Pixel); }
  }

  static class Cizim {
    public static GraphicsPath Yuvarlak(RectangleF r, float y) {
      var p = new GraphicsPath(); float d = y * 2;
      p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
      p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
      p.CloseFigure(); return p;
    }
    public static void Hazirla(Graphics g) {
      // resim ölçeklemede bilinear: bicubic'in eksi lobu saydam kenarda alfayı renkten küçük bırakıyor (geçersiz
      // önçarpımlı piksel), zemine binince tek tük tam beyaz nokta oluyordu (logo kenarı)
      g.SmoothingMode = SmoothingMode.AntiAlias; g.InterpolationMode = InterpolationMode.HighQualityBilinear;
      g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
    }
    public static SizeF Olc(Graphics g, string s, Font f) { return g.MeasureString(s, f, PointF.Empty, StringFormat.GenericTypographic); }
    public static void Yaz(Graphics g, string s, Font f, Color c, float x, float y) {
      using (var b = new SolidBrush(c)) g.DrawString(s, f, b, x, y, StringFormat.GenericTypographic);
    }
    public static void Yaz(Graphics g, string s, Font f, Color c, RectangleF r) {
      using (var b = new SolidBrush(c)) g.DrawString(s, f, b, r, StringFormat.GenericTypographic);
    }
    // harf aralıklı yazı (başlık, bölüm etiketi); döner: genişlik
    public static float Aralikli(Graphics g, string s, Font f, Brush b, float x, float y, float aralik, bool yalnizOlc) {
      float x0 = x;
      foreach (char c in s) {
        var w = Olc(g, c.ToString(), f).Width; if (c == ' ') w = f.Size * 0.32f;
        if (!yalnizOlc) g.DrawString(c.ToString(), f, b, x, y, StringFormat.GenericTypographic);
        x += w + aralik;
      }
      return x - x0 - aralik;
    }
  }

  // Zemini pencerenin önceden çizilmiş arka resminden alan, kendi üstünü çizen parça
  class Parca : Control {
    public Parca() {
      SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
        ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
      SetStyle(ControlStyles.Selectable, false);
    }
    // mantıksal boyut (çizim ScaleTransform altında)
    protected float W { get { return Width / Olcek.S; } }
    protected float H { get { return Height / Olcek.S; } }
    protected override void OnPaintBackground(PaintEventArgs e) {
      var p = Parent as Pencere;
      if (p != null && p.Arka != null) e.Graphics.DrawImage(p.Arka, new Rectangle(0, 0, Width, Height), Bounds, GraphicsUnit.Pixel);
    }
  }

  // Düğme: kurulum programlarındaki gibi düz, köşeleri az yuvarlak. Tür: birincil (dolu), olağan, bağlantı (yalnızca yazı)
  class Dugme : Parca {
    public enum Tur { Olagan, Birincil, Bag }
    public Tur Cesit; public bool Pasif; bool uzerinde, basili;
    public Dugme(string yazi, Tur tur) { Text = yazi; Cesit = tur; Cursor = Cursors.Hand; }
    public void Ayarla(bool pasif) { Pasif = pasif; Cursor = pasif ? Cursors.Default : Cursors.Hand; Invalidate(); }
    protected override void OnMouseEnter(EventArgs e) { uzerinde = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { uzerinde = basili = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnMouseDown(MouseEventArgs e) { basili = true; Invalidate(); base.OnMouseDown(e); }
    protected override void OnMouseUp(MouseEventArgs e) { basili = false; Invalidate(); base.OnMouseUp(e); }
    protected override void OnClick(EventArgs e) { if (!Pasif) base.OnClick(e); }
    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics; Cizim.Hazirla(g); g.ScaleTransform(Olcek.S, Olcek.S);
      bool canli = !Pasif && uzerinde, bas = canli && basili;
      if (Cesit == Tur.Bag) {
        using (var f = Sanat.Govde(12.5f)) {
          var o = Cizim.Olc(g, Text, f); float x = W - o.Width - 1, y = (H - o.Height) / 2f;
          Color c = Pasif ? Renk.Silik : canli ? Renk.AltinAcik : Renk.Altin;
          Cizim.Yaz(g, Text, f, c, x, y);
          if (canli) using (var k = new Pen(c, 1f)) g.DrawLine(k, x, y + o.Height + 1, x + o.Width, y + o.Height + 1);
        }
        return;
      }
      Color dolgu, kenar, yazi;
      if (Pasif) { dolgu = Color.FromArgb(30, 25, 28); kenar = Color.FromArgb(62, 54, 54); yazi = Color.FromArgb(112, 102, 96); }
      else if (Cesit == Tur.Birincil) { dolgu = bas ? Renk.VurguKoyu : canli ? Renk.VurguAcik : Renk.Vurgu; kenar = Color.FromArgb(214, 158, 80); yazi = Color.FromArgb(255, 249, 238); }
      else { dolgu = bas ? Color.FromArgb(32, 25, 28) : canli ? Color.FromArgb(56, 45, 49) : Color.FromArgb(40, 32, 36); kenar = canli ? Color.FromArgb(160, 128, 92) : Color.FromArgb(98, 82, 78); yazi = Renk.Krem; }
      var r = new RectangleF(0.5f, 0.5f, W - 1, H - 1);
      using (var yol = Cizim.Yuvarlak(r, 3)) {
        using (var b = new SolidBrush(dolgu)) g.FillPath(b, yol);
        using (var k = new Pen(kenar, 1f)) g.DrawPath(k, yol);
      }
      using (var f = Sanat.Kalin(15f)) {
        var o = Cizim.Olc(g, Text, f);
        Cizim.Yaz(g, Text, f, yazi, (W - o.Width) / 2f, (H - o.Height) / 2f);
      }
    }
  }

  // Kanal bağlantısı: çizim simgesi + ad; tıklanınca sayfa kullanıcının tarayıcısında açılır (pencere internete bağlanmaz)
  class Kanal : Parca {
    const float SIMGE = 24, ARA = 7;
    public readonly string Adres; readonly Image simge; bool uzerinde;
    public Kanal(string ad, string dosya, string adres) { Text = ad; Adres = adres; simge = Sanat.Resim(dosya); Cursor = Cursors.Hand; }
    // mantıksal genişlik: simge + ara + yazı
    public int Genislik() {
      using (var b = new Bitmap(1, 1)) using (var g = Graphics.FromImage(b)) using (var f = Sanat.Govde(13f))
        return (int)Math.Ceiling(SIMGE + ARA + Cizim.Olc(g, Text, f).Width) + 3;
    }
    protected override void OnMouseEnter(EventArgs e) { uzerinde = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { uzerinde = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnClick(EventArgs e) {
      base.OnClick(e);
      try { using (Process.Start(new ProcessStartInfo(Adres) { UseShellExecute = true })) { } }
      catch (Exception) { MessageBox.Show(FindForm(), "Tarayıcı açılamadı. Adres: " + Adres, FindForm().Text, MessageBoxButtons.OK, MessageBoxIcon.Information); }
    }
    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics; Cizim.Hazirla(g); g.ScaleTransform(Olcek.S, Olcek.S);
      if (simge != null) g.DrawImage(simge, 0, (H - SIMGE) / 2f, SIMGE, SIMGE);
      using (var f = Sanat.Govde(13f)) {
        var o = Cizim.Olc(g, Text, f); float x = SIMGE + ARA, y = (H - o.Height) / 2f; Color c = uzerinde ? Renk.AltinAcik : Renk.Soluk;
        Cizim.Yaz(g, Text, f, c, x, y);
        if (uzerinde) using (var k = new Pen(c, 1f)) g.DrawLine(k, x, y + o.Height + 1, x + o.Width, y + o.Height + 1);
      }
    }
  }

  class Kutu : Parca {
    public bool Isaretli, Pasif; bool uzerinde;
    public Kutu(string yazi) { Text = yazi; Cursor = Cursors.Hand; }
    public void Ayarla(bool pasif) { Pasif = pasif; Cursor = pasif ? Cursors.Default : Cursors.Hand; Invalidate(); }
    protected override void OnMouseEnter(EventArgs e) { uzerinde = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { uzerinde = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnClick(EventArgs e) { if (Pasif) return; Isaretli = !Isaretli; Invalidate(); base.OnClick(e); }
    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics; Cizim.Hazirla(g); g.ScaleTransform(Olcek.S, Olcek.S);
      float k = 18, y = (H - k) / 2f;
      var kare = new RectangleF(0.5f, y, k, k);
      bool dolu = Isaretli && !Pasif;
      using (var yol = Cizim.Yuvarlak(kare, 2)) {
        using (var f = new SolidBrush(dolu ? Renk.Vurgu : Color.FromArgb(14, 11, 13))) g.FillPath(f, yol);
        using (var c = new Pen(Pasif ? Renk.Silik : dolu ? Color.FromArgb(214, 158, 80) : uzerinde ? Renk.Altin : Color.FromArgb(150, 132, 114), 1f)) g.DrawPath(c, yol);
      }
      if (Isaretli) using (var t = new Pen(Pasif ? Renk.Soluk : Color.White, 2f) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
        g.DrawLines(t, new[] { new PointF(4.5f, y + 9.5f), new PointF(8f, y + 13f), new PointF(14f, y + 5f) });
      using (var f = Sanat.Govde(16.5f)) {
        var o = Cizim.Olc(g, Text, f);
        Cizim.Yaz(g, Text, f, Pasif ? Renk.Soluk : Renk.Krem, k + 10, (H - o.Height) / 2f);
      }
    }
  }

  // Oyun klasörü kutusu: yolu gösterir (uzunsa ortadan kısaltılır); tıklanınca Göz At ile aynı iş
  class YolKutusu : Parca {
    public string Yol = "", Bos = "Oyun bulunamadı. Göz At ile oyunun klasörünü seçin."; public bool Pasif; bool uzerinde;
    public YolKutusu() { Cursor = Cursors.Hand; }
    public void Ayarla(bool pasif) { Pasif = pasif; Cursor = pasif ? Cursors.Default : Cursors.Hand; Invalidate(); }
    protected override void OnMouseEnter(EventArgs e) { uzerinde = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { uzerinde = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnClick(EventArgs e) { if (!Pasif) base.OnClick(e); }
    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics; Cizim.Hazirla(g); g.ScaleTransform(Olcek.S, Olcek.S);
      var r = new RectangleF(0.5f, 0.5f, W - 1, H - 1);
      using (var yol = Cizim.Yuvarlak(r, 3)) {
        using (var f = new SolidBrush(Color.FromArgb(12, 9, 11))) g.FillPath(f, yol);
        using (var c = new Pen(uzerinde && !Pasif ? Color.FromArgb(160, 128, 92) : Renk.Cizgi)) g.DrawPath(c, yol);
      }
      bool bos = Yol == "";
      using (var f = Sanat.Govde(13.5f)) using (var b = new SolidBrush(bos ? Renk.Sari : Pasif ? Renk.Soluk : Renk.Krem))
      using (var sf = new StringFormat(StringFormat.GenericTypographic) { Trimming = StringTrimming.EllipsisPath, FormatFlags = StringFormatFlags.NoWrap, LineAlignment = StringAlignment.Center }) {
        g.DrawString(bos ? Bos : Yol, f, b, new RectangleF(11, 0, W - 20, H), sf);
      }
    }
  }

  // Oyunun klasörü: önce kullanıcının seçtiği (kayıtlı), yoksa Steam kütüphanelerinde, sonra Epic'in kayıtlarında aranır
  static class OyunYolu {
    static readonly string AYAR = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "TurkceYama", "oyun-klasoru.txt");
    public static bool OyunMu(string y) { return !string.IsNullOrEmpty(y) && File.Exists(Path.Combine(y, "Bundles2", "_.index.bin")); }
    // kullanıcı Bundles2'yi ya da oyunun exe'sinin bulunduğu klasörün içini seçmiş olabilir
    public static string Duzelt(string y) {
      if (string.IsNullOrEmpty(y)) return y;
      y = y.TrimEnd('\\', '/');
      if (Path.GetFileName(y).Equals("Bundles2", StringComparison.OrdinalIgnoreCase)) y = Path.GetDirectoryName(y);
      return y;
    }
    public static string Kayitli() { try { return File.Exists(AYAR) ? File.ReadAllText(AYAR, Encoding.UTF8).Trim() : null; } catch { return null; } }
    public static void Kaydet(string y) { try { Directory.CreateDirectory(Path.GetDirectoryName(AYAR)); File.WriteAllText(AYAR, y, Encoding.UTF8); } catch { } }
    // Epic her oyun için bir .item dosyası (JSON) tutar; 25.12.2026'da bir oyuncu yamanın Epic sürümünde çalıştığını bildirdi
    public static string Epic() { return Epic(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "Epic", "EpicGamesLauncher", "Data", "Manifests")); }
    public static string Epic(string kayitlar) {
      try {
        if (!Directory.Exists(kayitlar)) return null;
        foreach (var d in Directory.GetFiles(kayitlar, "*.item")) {
          try {
            var m = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(d, Encoding.UTF8));
            object ad, yer; m.TryGetValue("DisplayName", out ad); m.TryGetValue("InstallLocation", out yer);
            // Path of Exile 1'in klasör düzeni de aynı: adına bakılır
            if (!Regex.IsMatch(ad as string ?? "", "Path of Exile 2", RegexOptions.IgnoreCase) || string.IsNullOrEmpty(yer as string)) continue;
            var y = Path.GetFullPath((string)yer); if (OyunMu(y)) return y;
          } catch { }
        }
      } catch { }
      return null;
    }
    public static string Steam() {
      var kokler = new List<string>();
      foreach (var a in new[] { new[] { "HKEY_CURRENT_USER\\Software\\Valve\\Steam", "SteamPath" }, new[] { "HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\Valve\\Steam", "InstallPath" } }) {
        try { var s = Microsoft.Win32.Registry.GetValue(a[0], a[1], null) as string; if (!string.IsNullOrEmpty(s)) kokler.Add(s); } catch { }
      }
      var kutuphaneler = new List<string>();
      foreach (var k in kokler) {
        kutuphaneler.Add(k);
        try {
          var vdf = Path.Combine(k, "steamapps", "libraryfolders.vdf");
          if (File.Exists(vdf)) foreach (Match m in Regex.Matches(File.ReadAllText(vdf), "\"path\"\\s+\"([^\"]+)\""))
            kutuphaneler.Add(m.Groups[1].Value.Replace("\\\\", "\\"));
        } catch { }
      }
      foreach (var k in kutuphaneler) {
        try { var y = Path.GetFullPath(Path.Combine(k, "steamapps", "common", "Path of Exile 2")); if (OyunMu(y)) return y; } catch { }
      }
      return null;
    }
  }

  // Günlük: son satırlar; tekerlekle kaydırılır, sağ tık → kopyala
  class Gunluk : Parca {
    readonly List<string> satirlar = new List<string>(); int kaydir;
    public Gunluk() {
      var m = new ContextMenuStrip();
      m.Items.Add("Günlüğü kopyala", null, delegate { if (satirlar.Count > 0) Clipboard.SetText(string.Join(Environment.NewLine, satirlar)); });
      ContextMenuStrip = m;
    }
    public void Ekle(string s) { satirlar.Add(s); kaydir = 0; Invalidate(); }
    public string Hepsi { get { return string.Join(Environment.NewLine, satirlar); } }
    protected override void OnMouseWheel(MouseEventArgs e) {
      kaydir = Math.Max(0, Math.Min(Math.Max(0, satirlar.Count - 1), kaydir + (e.Delta > 0 ? 1 : -1))); Invalidate();
    }
    protected override void OnMouseEnter(EventArgs e) { Focus(); base.OnMouseEnter(e); }
    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics; Cizim.Hazirla(g); g.ScaleTransform(Olcek.S, Olcek.S);
      var r = new RectangleF(0.5f, 0.5f, W - 1, H - 1);
      using (var yol = Cizim.Yuvarlak(r, 2)) {
        using (var f = new SolidBrush(Color.FromArgb(12, 9, 11))) g.FillPath(f, yol);
        using (var c = new Pen(Renk.Cizgi)) g.DrawPath(c, yol);
      }
      using (var f = Sanat.Govde(12.5f)) {
        float sat = 18, y = Math.Min(H - 8 - sat, 8 + sat * (satirlar.Count - 1 - kaydir)); // az satır üstten başlar
        int son = satirlar.Count - 1 - kaydir;
        g.SetClip(new RectangleF(10, 4, W - 20, H - 8));
        for (int i = son; i >= 0 && y > -sat; i--, y -= sat) {
          var s = satirlar[i]; int ara = s.IndexOf("  ");
          if (ara == 8) { Cizim.Yaz(g, s.Substring(0, 8), f, Renk.Silik, 12, y); Cizim.Yaz(g, s.Substring(10), f, i == satirlar.Count - 1 ? Renk.Soluk : Renk.Silik, 74, y); }
          else Cizim.Yaz(g, s, f, Renk.Soluk, 12, y);
        }
        g.ResetClip();
        if (kaydir > 0) Cizim.Yaz(g, "▼", f, Renk.Altin, W - 22, H - 22);
      }
    }
  }

  // Klasör seçici: Dosya Gezgini görünümlü olağan pencere (IFileOpenDialog, FOS_PICKFOLDERS). .NET Framework'ün
  // FolderBrowserDialog'u yalnızca klasör ağacı gösteriyor, adres çubuğu ve arama yok; o yalnızca bu açılamazsa kullanılır.
  static class KlasorSec {
    [ComImport, Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")] class DosyaAc { }
    [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItem {
      void BindToHandler(IntPtr a, IntPtr b, IntPtr c, out IntPtr d);
      void GetParent(out IShellItem a);
      void GetDisplayName(uint tur, [MarshalAs(UnmanagedType.LPWStr)] out string ad);
    }
    // sıra Windows'un tanımındaki sıra: kullanılmayanlar da yerinde durmalı
    [ComImport, Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFileDialog {
      [PreserveSig] int Show(IntPtr sahip);
      void SetFileTypes(uint n, IntPtr a); void SetFileTypeIndex(uint i); void GetFileTypeIndex(out uint i);
      void Advise(IntPtr a, out uint b); void Unadvise(uint a);
      void SetOptions(uint o); void GetOptions(out uint o);
      void SetDefaultFolder(IShellItem a); void SetFolder(IShellItem a); void GetFolder(out IShellItem a);
      void GetCurrentSelection(out IShellItem a);
      void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string a); void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string a);
      void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string a);
      void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string a);
      void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string a);
      void GetResult(out IShellItem a);
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHCreateItemFromParsingName(string yol, IntPtr bc, [In] ref Guid iid, out IShellItem oge);
    const uint KLASOR = 0x20, DOSYA_SISTEMI = 0x40, YOL_VAR = 0x800, DOSYA_YOLU = 0x80058000;
    const int VAZGECILDI = unchecked((int)0x800704C7);

    public static string Sor(IntPtr sahip, string baslik, string bas) {
      try {
        var d = (IFileDialog)new DosyaAc();
        try {
          uint o; d.GetOptions(out o); d.SetOptions(o | KLASOR | DOSYA_SISTEMI | YOL_VAR);
          d.SetTitle(baslik); d.SetOkButtonLabel("Bu klasörü seç");
          if (!string.IsNullOrEmpty(bas) && Directory.Exists(bas)) {
            var iid = typeof(IShellItem).GUID; IShellItem b; SHCreateItemFromParsingName(bas, IntPtr.Zero, ref iid, out b); d.SetFolder(b);
          }
          int s = d.Show(sahip);
          if (s == VAZGECILDI) return null;
          if (s != 0) Marshal.ThrowExceptionForHR(s);
          IShellItem r; string yol; d.GetResult(out r); r.GetDisplayName(DOSYA_YOLU, out yol);
          return yol;
        } finally { Marshal.FinalReleaseComObject(d); }
      } catch (Exception) {
        using (var e = new FolderBrowserDialog { Description = baslik, ShowNewFolderButton = false }) {
          if (!string.IsNullOrEmpty(bas)) e.SelectedPath = bas;
          return e.ShowDialog() == DialogResult.OK ? e.SelectedPath : null;
        }
      }
    }
  }

  public class Pencere : Form {
    // yerleşim: solda resim şeridi, sağda başlık · durum · seçenek · günlük, altta imza, kanallar ve düğmeler
    const int GEN = 860, YUK = 672, AFIS = 340, SERIT = 60, SOL = AFIS + 32, ICG = GEN - SOL - 32;
    const string IMZA = "Hazırlayan:";
    const float LOGO_X = 9, LOGO_H = 36; // imzanın sağında Vechiron logosu (vechiron.png)
    // durum bölümü olağan mesajlara göre (iki satır açıklama ya da açıklama + ayrıntı/çubuk); uzun mesajda altındakiler
    // kay kadar iner, günlük o kadar kısalır
    static readonly Rectangle DURUM = new Rectangle(SOL, 216, ICG, 90);
    const int KAY_COK = 54;
    int kay; float aciklamaBoy;
    public Bitmap Arka;
    readonly Kutu adlarIngilizce = new Kutu("Eşya İsimleri ve Yetenekler İngilizce Kalsın");
    readonly Kutu renkli = new Kutu("Eşya Değerleri Renkli Olsun");
    readonly Dugme kurDugme = new Dugme("Kur", Dugme.Tur.Birincil), geriDugme = new Dugme("Kaldır", Dugme.Tur.Olagan),
      kapatDugme = new Dugme("Kapat", Dugme.Tur.Olagan), yenileDugme = new Dugme("↻ Yenile", Dugme.Tur.Bag);
    readonly Kanal[] kanallar = {
      new Kanal("Kick", "kick.png", "https://kick.com/vechiron"),
      new Kanal("YouTube", "youtube.png", "https://www.youtube.com/@vechiron"),
      new Kanal("Discord", "discord.png", "https://discord.gg/pGhysmFGEE"),
    };
    readonly ToolTip ipucu = new ToolTip();
    readonly Gunluk gunluk = new Gunluk();
    readonly YolKutusu yolKutusu = new YolKutusu();
    readonly Dugme gozAtDugme = new Dugme("Göz At", Dugme.Tur.Olagan);
    string oyunYolu = "", yolKaynagi = "";
    // yüzde: araç "ILERLEME şimdi hedef sn" der; çubuk şimdi'den hedef'e zamanla yaklaşır (hedefi geçmez, geri gitmez)
    float ilerBas, ilerSon, ilerSn = 1, ilerGoster; DateTime ilerZaman;
    static readonly string[] KURULAMAZ = { "yol", "ggpk", "hazirliksiz", "bilinmeyen" };
    readonly System.Windows.Forms.Timer canlandir = new System.Windows.Forms.Timer { Interval = 33 };
    string durumYazi = "", aciklamaYazi = "", ayrintiYazi = ""; Color durumRenk = Renk.Soluk;
    bool calisiyor; int evre;
    // sınama: pencere ekran dışında açılır, ilk durum gelince resmi kaydedilip kapanır
    public static string ResimYolu, Ornek;
    Dictionary<string, object> sonDurum;

    public Pencere() {
      Text = "Path of Exile 2 — Türkçe Yama";
      FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false;
      Olcek.S = OlcekBul();
      ClientSize = new Size(Olcek.F(GEN), Olcek.F(YUK));
      StartPosition = FormStartPosition.CenterScreen;
      BackColor = Renk.Panel;
      SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint, true);
      try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

      ArkaKur();
      AltYerles();

      Yerles(yolKutusu, SOL, 148, ICG - 104, 34);
      Yerles(gozAtDugme, SOL + ICG - 96, 148, 96, 34);
      Yerles(yenileDugme, GEN - 32 - 90, 192, 90, 22);
      int dy = YUK - SERIT + 14, dw = 100, dh = 32;
      Yerles(kapatDugme, GEN - 20 - dw, dy, dw, dh);
      Yerles(kurDugme, GEN - 20 - 2 * dw - 10, dy, dw, dh);
      Yerles(geriDugme, GEN - 20 - 3 * dw - 20, dy, dw, dh);
      kurDugme.Click += delegate {
        var a = new List<string> { "kur" };
        if (adlarIngilizce.Isaretli) a.Add("--ad-ingilizce");
        if (renkli.Isaretli) a.Add("--renkli");
        Calistir(a.ToArray());
      };
      geriDugme.Click += delegate {
        if (MessageBox.Show(this, "Yama kaldırılacak, oyun özgün hâline dönecek. Devam edilsin mi?", Text,
          MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes) Calistir(new[] { "geri-al" });
      };
      yenileDugme.Click += delegate { Calistir(new[] { "durum" }); };
      gozAtDugme.Click += delegate { GozAt(); };
      yolKutusu.Click += delegate { GozAt(); };
      kapatDugme.Click += delegate { Close(); };
      Controls.AddRange(new Control[] { yolKutusu, gozAtDugme, yenileDugme, adlarIngilizce, renkli, gunluk, geriDugme, kurDugme, kapatDugme });

      // imzanın sağında kanallar
      float kx = 20 + 24;
      using (var b = new Bitmap(1, 1)) using (var g = Graphics.FromImage(b)) using (var f = Sanat.Govde(12f)) kx += Cizim.Olc(g, IMZA, f).Width;
      using (var l = Sanat.Resim("vechiron.png")) if (l != null) kx += LOGO_X + LOGO_H * l.Width / l.Height;
      foreach (var k in kanallar) {
        int kw = k.Genislik();
        Yerles(k, (int)kx, dy, kw, dh); kx += kw + 16;
        ipucu.SetToolTip(k, k.Adres); Controls.Add(k);
      }

      canlandir.Tick += delegate {
        evre++;
        double t = (DateTime.Now - ilerZaman).TotalSeconds, k = 1 - Math.Exp(-2.3 * t / Math.Max(0.1, ilerSn));
        float hedef = ilerBas + (ilerSon - ilerBas) * (float)Math.Min(0.97, k);
        if (hedef > ilerGoster) ilerGoster = hedef;
        Invalidate(DurumAlani());
      };
      Shown += delegate {
        // sınama: --ornek <json dosyası> aracı koşmadan o durumu gösterir (her durumun resmi oyuna dokunmadan alınır)
        YolBul();
        if (Ornek != null) { Yaz("▶ Durum kontrolü"); Bitti("durum", File.ReadAllText(Ornek, Encoding.UTF8), null); return; }
        Calistir(new[] { "durum" });
        // sınama: meşgul hâlin resmi de alınır (<ad>-mesgul.png)
        if (ResimYolu != null) {
          var z = new System.Windows.Forms.Timer { Interval = 1500 };
          z.Tick += delegate { z.Stop(); if (calisiyor) Resim(Path.ChangeExtension(ResimYolu, null) + "-mesgul.png"); };
          z.Start();
        }
      };
      FormClosing += (s, e) => {
        if (calisiyor && MessageBox.Show(this, "İşlem sürüyor. Yarıda kesmek oyunun dosyalarını bozabilir. Yine de kapatılsın mı?", Text,
          MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) e.Cancel = true;
      };
    }

    // durum bölümünün altındaki parçalar
    void AltYerles() {
      Yerles(adlarIngilizce, SOL, 338 + kay, ICG, 26);
      Yerles(renkli, SOL, 444 + kay, ICG, 26);
      Yerles(gunluk, SOL, 504 + kay, ICG, YUK - SERIT - 10 - 504 - kay);
    }

    // mesajın boyunu ölçer; olağandan uzunsa alttakileri iter (değişmediyse yalnızca durum bölümü yenilenir)
    void DurumOlc() {
      float boy;
      using (var b = new Bitmap(1, 1)) using (var g = Graphics.FromImage(b)) using (var f = Sanat.Govde(17f)) using (var f2 = Sanat.Govde(13f)) {
        Cizim.Hazirla(g);
        aciklamaBoy = Math.Min(70, g.MeasureString(aciklamaYazi, f, new SizeF(DURUM.Width, 1000), StringFormat.GenericTypographic).Height);
        boy = 38 + aciklamaBoy + (calisiyor ? 28 : ayrintiYazi == "" ? 0 : 4 + g.MeasureString(ayrintiYazi, f2, new SizeF(DURUM.Width, 1000), StringFormat.GenericTypographic).Height);
      }
      int yeni = Math.Max(0, Math.Min(KAY_COK, (int)Math.Ceiling(boy - DURUM.Height)));
      if (yeni == kay) { Invalidate(DurumAlani()); return; }
      kay = yeni;
      var eski = Arka; ArkaKur(); if (eski != null) eski.Dispose();
      AltYerles(); Invalidate(true);
    }
    Rectangle DurumAlani() { return Olcek.Fiz(new Rectangle(DURUM.X, DURUM.Y, DURUM.Width, DURUM.Height + kay + 8)); }

    void Yerles(Control c, int x, int y, int w, int h) { c.Bounds = Olcek.Fiz(new Rectangle(x, y, w, h)); }

    // ekranın çalışma alanına sığacak ölçek (en çok 1; sınama: --alan GxY o boyda ekran varsayar)
    public static Size? ZorlaAlan;
    float OlcekBul() {
      var alan = ZorlaAlan ?? Screen.FromPoint(Cursor.Position).WorkingArea.Size;
      var dis = SizeFromClientSize(new Size(GEN, YUK));
      float s = Math.Min((alan.Height - (dis.Height - YUK) - 8f) / YUK, (alan.Width - (dis.Width - GEN) - 8f) / GEN);
      return Math.Max(0.5f, Math.Min(1f, s));
    }

    // Değişmeyen her şey bir kez çizilir: resim şeridi, panel, başlık, bölüm etiketleri, alt şerit, imza
    void ArkaKur() {
      Arka = new Bitmap(Olcek.F(GEN), Olcek.F(YUK), PixelFormat.Format32bppPArgb);
      using (var g = Graphics.FromImage(Arka)) {
        Cizim.Hazirla(g); g.ScaleTransform(Olcek.S, Olcek.S);
        using (var f = new LinearGradientBrush(new Rectangle(0, 0, GEN, YUK), Renk.Panel, Renk.PanelAlt, 90f)) g.FillRectangle(f, 0, 0, GEN, YUK);

        // sol şerit: Atziri (oyunun yükleme ekranı), sağ kenarında panele doğru gölge
        int ust = YUK - SERIT;
        using (var afis = Sanat.Resim("afis.png")) if (afis != null) {
          float oran = (float)AFIS / ust, kw = Math.Min(afis.Width, afis.Height * oran), kh = kw / oran;
          g.DrawImage(afis, new RectangleF(0, 0, AFIS, ust), new RectangleF((afis.Width - kw) / 2, (afis.Height - kh) / 2, kw, kh), GraphicsUnit.Pixel);
        }
        using (var f = new LinearGradientBrush(new Rectangle(AFIS, 0, 18, ust), Color.FromArgb(110, 0, 0, 0), Color.FromArgb(0, 0, 0, 0), 0f)) g.FillRectangle(f, AFIS, 0, 18, ust);
        using (var k = new Pen(Color.FromArgb(70, Renk.Altin))) g.DrawLine(k, AFIS - 0.5f, 0, AFIS - 0.5f, ust);

        // başlık: logo + "TÜRKÇE YAMA" (onarılmış menü yazı tipi) + alt başlık
        using (var logo = Sanat.Resim("logo.png")) if (logo != null) {
          float lh = 76, lw = logo.Width * lh / logo.Height;
          g.DrawImage(logo, SOL - 6, 24, lw, lh);
        }
        float bx = SOL + 92;
        using (var f = Sanat.Yazi("optimus-tr.ttf", 29f, FontStyle.Regular, "Georgia")) {
          float w = Cizim.Aralikli(g, "TÜRKÇE YAMA", f, null, 0, 0, 3f, true);
          using (var golge = new SolidBrush(Color.FromArgb(160, 0, 0, 0))) Cizim.Aralikli(g, "TÜRKÇE YAMA", f, golge, bx + 1, 36 + 2, 3f, false);
          using (var b = new LinearGradientBrush(new RectangleF(bx, 36, w, 32), Renk.AltinAcik, Renk.AltinKoyu, 90f)) Cizim.Aralikli(g, "TÜRKÇE YAMA", f, b, bx, 36, 3f, false);
        }
        using (var f = Sanat.Govde(12f)) Cizim.Yaz(g, "Path of Exile 2 için Türkçe yazı tipi ve çeviri", f, Renk.Silik, bx + 1, 75);
        using (var k = new Pen(Renk.Cizgi)) g.DrawLine(k, SOL, 116.5f, SOL + ICG, 116.5f);

        // bölüm etiketleri
        using (var f = Sanat.Kalin(10.5f)) using (var b = new SolidBrush(Renk.AltinKoyu)) {
          Cizim.Aralikli(g, "OYUN KLASÖRÜ", f, b, SOL, 130, 1.8f, false);
          Cizim.Aralikli(g, "DURUM", f, b, SOL, 198, 1.8f, false);
          Cizim.Aralikli(g, "SEÇENEKLER", f, b, SOL, 320 + kay, 1.8f, false);
        }
        using (var f = Sanat.Govde(12f))
          Cizim.Yaz(g, "Bu seçenek oyundaki eşya, yetenek ve pasif ağaç isimlerini İngilizce hâlleriyle bırakır. Geri kalan her şeyi Türkçe yapar. İnternette PoE2'ye yönelik kaynakların çoğu İngilizce olduğundan bu seçenek tercih edilebilir. Yerelleştirme sebebiyle Türkçe hâlleri, İngilizce karşılıklarıyla birebir aynı olmayabilir.", f, Renk.Silik,
            new RectangleF(SOL + 28, 366 + kay, ICG - 28, 76));
        using (var f = Sanat.Govde(12f))
          Cizim.Yaz(g, "Size yarayan sayılar yeşil, zarar verenler kırmızı, ötekiler sarı görünür.", f, Renk.Silik,
            new RectangleF(SOL + 28, 472 + kay, ICG - 28, 24));

        // alt şerit: imza solda, düğmeler sağda (kanallar ve düğmeler ayrı parça)
        using (var b = new SolidBrush(Renk.Serit)) g.FillRectangle(b, 0, ust, GEN, SERIT);
        using (var k = new Pen(Renk.Cizgi)) g.DrawLine(k, 0, ust + 0.5f, GEN, ust + 0.5f);
        using (var f = Sanat.Govde(12f)) {
          var o = Cizim.Olc(g, IMZA, f);
          Cizim.Yaz(g, IMZA, f, Renk.Silik, 20, ust + (SERIT - o.Height) / 2f);
          using (var l = Sanat.Resim("vechiron.png")) if (l != null) g.DrawImage(l, 20 + o.Width + LOGO_X, ust + (SERIT - LOGO_H) / 2f, LOGO_H * l.Width / l.Height, LOGO_H);
        }
      }
    }

    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics;
      g.DrawImage(Arka, e.ClipRectangle, e.ClipRectangle, GraphicsUnit.Pixel);
      Cizim.Hazirla(g); g.ScaleTransform(Olcek.S, Olcek.S);
      // durum: renkli nokta + başlık, açıklama, ayrıntı
      float x = DURUM.X, y = DURUM.Y;
      using (var b = new SolidBrush(durumRenk)) g.FillEllipse(b, x + 1, y + 11, 12, 12);
      using (var f = Sanat.Kalin(24f)) Cizim.Yaz(g, durumYazi, f, durumRenk, x + 22, y - 1);
      using (var f = Sanat.Govde(17f)) Cizim.Yaz(g, aciklamaYazi, f, Renk.Krem, new RectangleF(x, y + 38, DURUM.Width, aciklamaBoy + 1));
      if (!calisiyor) using (var f = Sanat.Govde(13f)) Cizim.Yaz(g, ayrintiYazi, f, Renk.Soluk, new RectangleF(x, y + 42 + aciklamaBoy, DURUM.Width, 60));
      // iş sürerken yüzdelik çubuk
      if (calisiyor) {
        float cy = y + 38 + aciklamaBoy + 14, cw = DURUM.Width - 64;
        var zemin = new RectangleF(x, cy, cw, 8);
        using (var yol = Cizim.Yuvarlak(zemin, 4)) using (var b = new SolidBrush(Color.FromArgb(44, 36, 38))) g.FillPath(b, yol);
        float w = cw * ilerGoster / 100f;
        if (w >= 8) using (var yol = Cizim.Yuvarlak(new RectangleF(x, cy, w, 8), 4))
          using (var b = new LinearGradientBrush(new RectangleF(x, cy, Math.Max(w, 1), 8), Renk.AltinKoyu, Renk.Altin, 0f)) g.FillPath(b, yol);
        using (var f = Sanat.Kalin(16f)) {
          string t = "%" + (int)Math.Floor(ilerGoster);
          var o = Cizim.Olc(g, t, f);
          Cizim.Yaz(g, t, f, Renk.AltinAcik, x + DURUM.Width - o.Width, cy + 4 - o.Height / 2f);
        }
      }
      // oyun klasörü etiketinin sağında nereden bulunduğu
      if (yolKaynagi != "") using (var f = Sanat.Govde(12f)) {
        var o = Cizim.Olc(g, yolKaynagi, f);
        Cizim.Yaz(g, yolKaynagi, f, Renk.Silik, SOL + ICG - o.Width, 128);
      }
    }

    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint bayrak);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int deger, int boy);

    // başlık çubuğu Windows'un çizdiği hâliyle (PrintWindow), içerik DrawToBitmap'ten: ekran dışındaki pencerenin
    // içeriğini Windows boş çiziyor
    void Resim(string yol) {
      using (var b = new Bitmap(Width, Height)) using (var ic = new Bitmap(Width, Height)) {
        DrawToBitmap(ic, new Rectangle(0, 0, Width, Height));
        var ust = PointToScreen(Point.Empty); var alan = new Rectangle(ust.X - Left, ust.Y - Top, ClientSize.Width, ClientSize.Height);
        using (var g = Graphics.FromImage(b)) {
          var h = g.GetHdc(); bool oldu = PrintWindow(Handle, h, 2); g.ReleaseHdc(h);
          if (oldu) g.DrawImage(ic, alan, alan, GraphicsUnit.Pixel); else g.DrawImage(ic, 0, 0);
        }
        b.Save(yol);
      }
    }

    // koyu başlık çubuğu: Windows 10 20H1+ öznitelik 20, daha eskisi 19; desteklemeyen sistemde sessizce açık kalır
    protected override void OnHandleCreated(EventArgs e) {
      base.OnHandleCreated(e);
      int bir = 1;
      try { if (DwmSetWindowAttribute(Handle, 20, ref bir, 4) != 0) DwmSetWindowAttribute(Handle, 19, ref bir, 4); } catch { }
    }

    // oyun klasörü: kayıtlı seçim geçerliyse o, değilse Steam kütüphaneleri (sınama: --oyun-klasoru <yol>, "" = bulunamadı)
    public static string ZorlaYol;
    void YolBul() {
      var k = OyunYolu.Duzelt(OyunYolu.Kayitli());
      if (ZorlaYol != null) { oyunYolu = ZorlaYol; yolKaynagi = ""; }
      else if (OyunYolu.OyunMu(k)) { oyunYolu = k; yolKaynagi = "Seçtiğiniz klasör"; }
      else { string st = OyunYolu.Steam(), ep = st == null ? OyunYolu.Epic() : null; oyunYolu = st ?? ep ?? ""; yolKaynagi = st != null ? "Steam'de bulundu" : ep != null ? "Epic Games'te bulundu" : ""; }
      YolGoster();
    }
    void YolGoster() { yolKutusu.Yol = oyunYolu; yolKutusu.Invalidate(); Invalidate(Olcek.Fiz(new Rectangle(SOL, 120, ICG, 26))); }
    void GozAt() {
      if (calisiyor) return;
      string secilen = KlasorSec.Sor(Handle, "Path of Exile 2 klasörünü seçin (içinde Bundles2 klasörü olan)", oyunYolu);
      if (secilen == null) return;
      oyunYolu = OyunYolu.Duzelt(secilen); yolKaynagi = "Seçtiğiniz klasör";
      if (OyunYolu.OyunMu(oyunYolu)) OyunYolu.Kaydet(oyunYolu);
      YolGoster();
      Yaz("Oyun klasörü: " + oyunYolu);
      Calistir(new[] { "durum" });
    }

    void Yaz(string s) { gunluk.Ekle(DateTime.Now.ToString("HH:mm:ss") + "  " + s); }

    void Durum(string yazi, Color renk, string aciklama, string ayrinti) {
      durumYazi = yazi; durumRenk = renk; aciklamaYazi = aciklama ?? ""; ayrintiYazi = ayrinti ?? ""; DurumOlc();
    }

    void Durumla(bool mesgul) {
      calisiyor = mesgul;
      bool oyunAcik = false;
      if (sonDurum != null && sonDurum.ContainsKey("oyunAcik")) { var a = sonDurum["oyunAcik"] as System.Collections.ArrayList; oyunAcik = a != null && a.Count > 0; }
      bool kurulamaz = oyunYolu == "" || (sonDurum != null && KURULAMAZ.Contains((string)sonDurum["durum"]));
      kurDugme.Ayarla(mesgul || oyunAcik || kurulamaz); geriDugme.Ayarla(mesgul || oyunAcik || kurulamaz); yenileDugme.Ayarla(mesgul || oyunYolu == "");
      gozAtDugme.Ayarla(mesgul); yolKutusu.Ayarla(mesgul);
      adlarIngilizce.Ayarla(mesgul); renkli.Ayarla(mesgul);
      if (mesgul) canlandir.Start(); else canlandir.Stop();
      UseWaitCursor = mesgul;
      DurumOlc();
    }

    void Calistir(string[] arg) {
      if (calisiyor) return;
      string komut = arg[0];
      if (oyunYolu == "") {
        sonDurum = null;
        Durum("Oyun bulunamadı", Renk.Sari, "Göz At ile Path of Exile 2'nin kurulu olduğu klasörü seçin.", "Steam'de ve Epic Games'te bulunamadı.");
        Durumla(false);
        if (ResimYolu != null) { Resim(ResimYolu); Close(); }
        return;
      }
      ilerBas = 0; ilerSon = komut == "durum" ? 90 : 12; ilerSn = 2; ilerZaman = DateTime.Now; ilerGoster = 0;
      string ilk;
      if (komut == "durum") { ilk = "Durum kontrolü"; Durum("Kontrol ediliyor …", Renk.Soluk, "Oyun dosyalarına bakılıyor, yarım dakika kadar sürebilir.", ""); }
      else if (komut == "kur") { ilk = "Kurulum: " + (adlarIngilizce.Isaretli ? "Adlar İngilizce" : "Tam Türkçe") + (renkli.Isaretli ? ", renkli değerler" : ""); Durum("Kuruluyor …", Renk.Altin, "Bir buçuk dakika kadar sürer. Bu sırada oyunu açmayın.", ""); }
      else { ilk = "Yamayı kaldırma"; Durum("Kaldırılıyor …", Renk.Altin, "Oyun özgün hâline döndürülüyor. Bu sırada oyunu açmayın.", ""); }
      Durumla(true);
      Yaz("▶ " + ilk);
      var t = new Thread(() => {
        string json = null, hata = null;
        try {
          var bas = new ProcessStartInfo(AracYollari.Node()) {
            UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
            WorkingDirectory = Path.GetTempPath(),
          };
          bas.Arguments = "\"" + AracYollari.Arac() + "\" " + string.Join(" ", arg) + " --oyun \"" + oyunYolu + "\" --json";
          using (var p = Process.Start(bas)) {
            var hataMetni = new StringBuilder();
            p.ErrorDataReceived += (s, e) => { if (e.Data != null) hataMetni.AppendLine(e.Data); };
            p.BeginErrorReadLine();
            string satir;
            while ((satir = p.StandardOutput.ReadLine()) != null) {
              if (satir.StartsWith("JSON ")) json = satir.Substring(5);
              else if (satir.StartsWith("ILERLEME ")) {
                var p3 = satir.Substring(9).Split(' '); float a, b2, sn;
                var ic = System.Globalization.CultureInfo.InvariantCulture;
                if (p3.Length == 3 && float.TryParse(p3[0], System.Globalization.NumberStyles.Float, ic, out a) && float.TryParse(p3[1], System.Globalization.NumberStyles.Float, ic, out b2) && float.TryParse(p3[2], System.Globalization.NumberStyles.Float, ic, out sn))
                  BeginInvoke((Action)(() => { ilerBas = Math.Max(a, ilerGoster); ilerSon = Math.Max(b2, ilerBas); ilerSn = sn; ilerZaman = DateTime.Now; if (a > ilerGoster) ilerGoster = a; }));
              }
              else { var s2 = satir.StartsWith("ADIM ") ? satir.Substring(5) : satir; BeginInvoke((Action)(() => Yaz(s2))); }
            }
            p.WaitForExit();
            if (json == null) hata = "Araç sonuç vermedi (çıkış " + p.ExitCode + "). " + hataMetni.ToString().Trim();
          }
        } catch (Exception e) { hata = "Araç çalıştırılamadı: " + e.Message + " (Node kurulu mu?)"; }
        BeginInvoke((Action)(() => Bitti(komut, json, hata)));
      });
      t.IsBackground = true; t.Start();
    }

    void Bitti(string komut, string json, string hata) {
      Dictionary<string, object> r = null;
      if (json != null) {
        try { r = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json); }
        catch (Exception e) { hata = "Sonuç okunamadı: " + e.Message; }
      }
      if (r != null && r.ContainsKey("tamam") && !(bool)r["tamam"]) hata = (string)r["hata"];
      if (hata != null) {
        Yaz("✗ " + hata);
        Durumla(false);
        if (komut != "durum") { Durum("İşlem tamamlanamadı", Renk.Kirmizi, hata, ""); MessageBox.Show(this, hata, Text, MessageBoxButtons.OK, MessageBoxIcon.Error); }
        else { Durum("Durum okunamadı", Renk.Kirmizi, hata, ""); if (ResimYolu != null) { Environment.ExitCode = 1; Resim(ResimYolu); Close(); } }
        return;
      }
      if (komut == "durum") {
        DurumGoster(r); Durumla(false);
        if (ResimYolu != null) { Resim(ResimYolu); Close(); }
        return;
      }
      Yaz("✓ " + r["mesaj"]);
      Durumla(false);
      MessageBox.Show(this, (string)r["mesaj"], Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
      Calistir(new[] { "durum" });
    }

    void DurumGoster(Dictionary<string, object> r) {
      sonDurum = r;
      string d = (string)r["durum"], ac = (string)r["aciklama"], ay = "";
      switch (d) {
        case "kurulu": {
          DateTime t; ay = (string)r["yamaAdi"] + (DateTime.TryParse((string)r["tarih"], null, System.Globalization.DateTimeStyles.RoundtripKind, out t) ? " · kuruldu: " + t.ToLocalTime().ToString("dd.MM.yyyy HH:mm") : "");
          string y = (string)r["yama"] ?? "";
          adlarIngilizce.Isaretli = y.StartsWith("ad"); adlarIngilizce.Invalidate();
          renkli.Isaretli = y.EndsWith("-renk"); renkli.Invalidate();
          var at = r["atlanan"] as System.Collections.ArrayList;
          bool eksik = at != null && at.Count > 0, ceviriYok = false;
          if (eksik) foreach (var a in at) { var ad = a as Dictionary<string, object>; if (ad != null && (ad["grup"] as string) == "ceviri") ceviriYok = true; }
          if (ceviriYok) Durum("Yama yarım kurulu", Renk.Sari, "Yalnızca yazı tipi kuruldu. Oyun güncellenmiş, çevirinin yeni sürümü gerekiyor.", ay);
          else if (eksik) Durum("Yama kurulu", Renk.Yesil, "Çeviri ve yazı tipi kuruldu. Giriş ekranının yazı tipi ayarı bu oyun sürümünde kurulamadı.", ay);
          else Durum("Yama kurulu", Renk.Yesil, ac, ay);
          break;
        }
        case "ozgun": Durum("Yama kurulu değil", Renk.Soluk, ac, "Birkaç dakika sürer. İstediğiniz zaman aynı pencereden kaldırabilirsiniz."); break;
        case "elle": Durum("Eski bir yama var", Renk.Sari, ac, ""); break;
        case "guncellendi": Durum("Oyun güncellendi", Renk.Sari, ac, ""); break;
        case "bilinmeyen": Durum("Oyun dosyaları tanınmadı", Renk.Kirmizi, ac, ""); break;
        case "yol": Durum("Oyun bulunamadı", Renk.Sari, ac, ""); break;
        case "ggpk": Durum("Desteklenmeyen kurulum", Renk.Sari, ac, ""); break;
        case "hazirliksiz": Durum("Başka bir yama kurulu", Renk.Sari, ac, ""); break;
        default: Durum("Durum anlaşılamadı", Renk.Kirmizi, ac, ""); break;
      }
      var acik = r.ContainsKey("oyunAcik") ? r["oyunAcik"] as System.Collections.ArrayList : null;
      if (acik != null && acik.Count > 0)
        Durum(durumYazi, durumRenk, aciklamaYazi, "Oyun açık. Kurmak ya da kaldırmak için önce oyunu kapatın, sonra Yenile'ye basın." + (ayrintiYazi != "" ? Environment.NewLine + ayrintiYazi : ""));
    }

    [STAThread]
    static void Main(string[] args) {
      bool isaretli = false, renkliIsaretli = false;
      for (int i = 0; i < args.Length; i++) {
        if (args[i] == "--resim" && i + 1 < args.Length) ResimYolu = args[++i];
        else if (args[i] == "--isaretli") isaretli = true;
        else if (args[i] == "--renkli-isaretli") renkliIsaretli = true;
        else if (args[i] == "--ornek" && i + 1 < args.Length) Pencere.Ornek = args[++i];
        else if (args[i] == "--oyun-klasoru" && i + 1 < args.Length) Pencere.ZorlaYol = args[++i];
        else if (args[i] == "--alan" && i + 1 < args.Length) { var g = args[++i].Split('x'); Pencere.ZorlaAlan = new Size(int.Parse(g[0]), int.Parse(g[1])); }
      }
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      var p = new Pencere();
      if (isaretli) p.adlarIngilizce.Isaretli = true;
      if (renkliIsaretli) p.renkli.Isaretli = true;
      if (ResimYolu != null) { p.StartPosition = FormStartPosition.Manual; p.Location = new Point(-10000, -10000); p.ShowInTaskbar = false; }
      Application.Run(p);
    }
  }

  // Dağıtılan pakette node ve kurulum aracı exe'nin yanında (node/node.exe · tools/kurulum.mjs; paket.json işaret);
  // yoksa geliştirme bilgisayarı: PATH'teki node ve derleme anında yazılan Yollar.ARAC.
  static class AracYollari {
    static string Kok() { return Path.GetDirectoryName(System.Reflection.Assembly.GetExecutingAssembly().Location); }
    static bool Paketli() { return File.Exists(Path.Combine(Kok(), "paket.json")); }
    public static string Node() {
      var n = Path.Combine(Kok(), "node", "node.exe");
      return Paketli() && File.Exists(n) ? n : "node";
    }
    public static string Arac() {
      var a = Path.Combine(Kok(), "tools", "kurulum.mjs");
      return Paketli() && File.Exists(a) ? a : Yollar.ARAC;
    }
  }
}
