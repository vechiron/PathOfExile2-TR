# Path of Exile 2 – Türkçe Yerelleştirme

Path of Exile 2'nin Türkçesini baştan ele alan kapsamlı bir yerelleştirme çalışması. İngilizce kalmış metinleri çevirmekle kalmıyor; oyunun kendi Türkçesindeki anlam ve mantık hatalarını gideriyor, yetenek ve eşya açıklamalarını ilk okuyuşta anlaşılacak bir dille yeniden yazıyor, yazı tiplerini onarıyor, sayıları anlamına göre renklendiriyor. Tek pencereden kurulur, aynı pencereden kaldırılır.

<p align="center">
  <img src="gorseller/pencere.png" width="620" alt="Türkçe Yama penceresi">
</p>

<p align="center">
  <a href="https://github.com/vechiron/PathOfExile2-TR/releases/latest/download/PoE2-Turkce-Yama.zip"><img src="gorseller/dugme-indir.png" width="210" alt="Yamayı indir"></a>
  <a href="ESYA-FILTRESI.md"><img src="gorseller/dugme-filtre.png" width="210" alt="Eşya filtresi nasıl kurulur?"></a>
</p>

<p align="center">
  PoE2-Turkce-Yama.zip, 85 MB · <a href="https://github.com/vechiron/PathOfExile2-TR/releases">Tüm sürümler</a>
</p>

<p align="center">
  Oyuna yeni mi başlıyorsunuz? <a href="https://pathofexile2.com/referral/dMsV2Kbg"><b>Referans bağlantımla kayıt olun</b></a>
</p>

<p align="center">
  Hazırlayan: <b>Vechiron</b>
</p>

<p align="center">
  <a href="https://kick.com/vechiron"><img src="gorseller/dugme-kick.png" width="104" alt="Kick"></a>
  <a href="https://www.youtube.com/@vechiron"><img src="gorseller/dugme-youtube.png" width="134" alt="YouTube"></a>
  <a href="https://discord.gg/pGhysmFGEE"><img src="gorseller/dugme-discord.png" width="128" alt="Discord"></a>
</p>

> **Hesap riski – kurmadan önce okuyun.** Bu yama oyunun dosyalarını değiştirir. Grinding Gear Games yetkilileri oyun dosyalarını değiştirmenin kurallara aykırı olduğunu ve hesabın kapatılabileceğini söylemiştir. Yalnızca görünüşü değiştiren (yazı tipi, çeviri) bir yama yüzünden kapatılmış bir hesap bilmiyorum, ama güvence de veremem. Kullanma kararı ve sorumluluğu sizindir.

## Neler yapıldı?

- **Yaklaşık 60 bin metin İngilizceden çevrildi:** görevler, konuşmalar, eşyalar, yetenekler, arayüz ve mağaza.
- **Oyunun kendi Türkçesinde yaklaşık 22 bin metin düzeltildi ya da yeniden yazıldı.** Yanlış bilgi veren, ne yaptığı anlaşılmayan ya da aynı kavrama yerine göre başka ad veren satırlar elden geçti.
- **Anlam, oyunun işleyişine göre kuruldu.** 900'e yakın oyun kavramı, oyundaki açıklama penceresiyle karşılaştırılarak denetlendi. Satırların neyi, kime, hangi şartla yaptığını açıkça söylemesi gözetildi.
- **Terimler birleştirildi.** Bir yeteneğin, pasifin ya da etkinin farklı yerlerde farklı adla geçmemesi için adlar eşitlendi; altı çizili sözler açtıkları pencerenin adına uyduruldu.
- **Yazı tipleri onarıldı.** ğ, ı, İ, ş gibi harflerin eksik ya da bozuk çizimleri düzeltildi, menü yazısında harf aralıkları yeniden ayarlandı.
- **Sayılar anlamına göre renklendirildi (isteğe bağlı).** Renk "artar" ya da "azalır" sözüne değil, sonuca göre seçilir. Mana bedelinizin azalması yeşil, canavarın hasarının artması kırmızıdır.
- **İki ayrı dil düzeni hazırlandı.** İsteyen her şeyi Türkçe oynar; isteyen eşya, yetenek ve pasif adlarını, cümlelerin içinde geçenler dahil, İngilizce bırakır.
- **Güncellemelere uyum düşünüldü.** Oyun güncellenince çeviri, yeni dosyalara sizin bilgisayarınızda yeniden uygulanır.

### Oyunda nasıl görünüyor?

Aşağıdaki görüntüler oyundan, renkli sayılar seçeneği açıkken alındı.

<p align="center">
  <img src="gorseller/ornek-esya.png" width="620" alt="Türkçe yamayla bir gövde zırhının özellikleri">
</p>

<p align="center">
  <img src="gorseller/ornek-pasif.png" width="500" alt="Türkçe yamayla pasif ağacından bir yetenek">
</p>

### Birkaç örnek

| oyunun kendi Türkçesi | bu çalışmada | ne değişti |
|---|---|---|
| Kilit taşı pasif yeteneklerin **orta yarıçapındaki** kilit taşı olmayan pasif yetenekler ağacına bağlı olmadan dağıtılabilir | Açtığın Kilit Pasiflerin **çok geniş çevresindeki** pasifleri yol çekmeden açabilirsin (Kilit Pasifler hariç) | İngilizcesi "çok geniş" diyor; oyunun Türkçesi yanlış mesafe veriyordu. |
| Önceki saniye içinde zamanla hasar almaya başladıysan %50 daha az zamanla hasar alırsın | Zamana yayılan bir hasar başlayınca 1 saniye boyunca bu tür hasarı %50 daha az alırsın | Etkinin ne zaman başlayıp ne kadar sürdüğü anlaşılıyor. |
| … dağıtır | … pasifini kazandırır | Eşya pasifi dağıtmıyor, size veriyor. |
| %10 hareket hızı artışı | Hareket hızını %10 artırır | Satır, neyi değiştirdiğini açıkça söylüyor. |

## Neden yapıldı?

Path of Exile 2 derin bir oyun; bir yeteneğin ne yaptığını yanlış anlamak bütün karakteri etkileyebiliyor. Türkçe oynayanlar açıklamaları okuyup doğru karar verebilsin, bunun için oyunu İngilizceye almak zorunda kalmasın istedim.

Arkasında ciddi bir emek var ve ücretsiz olarak herkesin kullanımına açık.

## Gereksinimler

- Path of Exile 2, **Steam** ya da **Epic Games** sürümü, Windows 10 ya da 11 (64 bit). Ben Steam sürümünde ve Windows 10'da denedim; Epic Games sürümünde de çalıştığını bir oyuncu bildirdi.
- Kurulum sırasında yaklaşık 5 GB boş bellek (RAM). Az belleğiniz varsa kurarken tarayıcı gibi ağır programları kapatın.
- Oyunun kendi istemcisi (`Content.ggpk`) desteklenmiyor.
- Oyunun dil ayarı **Türkçe** olmalı: yama oyunun Türkçe dosyalarını değiştirir.

Başka bir program kurmanız gerekmez; gerekenlerin hepsi zip'in içinde.

## Kurulum

1. Oyunu kapatın.
2. [PoE2-Turkce-Yama.zip](https://github.com/vechiron/PathOfExile2-TR/releases/latest/download/PoE2-Turkce-Yama.zip) dosyasını indirip bir klasöre **çıkarın**. Zip'in içinden çalıştırmayın.
3. `TurkceYama.exe`'yi açın. Oyunun klasörünü Steam'den ya da Epic Games'ten kendisi bulur; bulamazsa **Göz At** ile gösterin (içinde `Bundles2` klasörü olan).
4. İsterseniz seçenekleri işaretleyin, **Kur**'a basın. Birkaç dakika sürer; bu sırada oyunu açmayın.

### Windows neden "güvenli değil" diyor?

Programı ilk açışınızda Windows "Bilgisayarınızı korudu" ya da "Bilinmeyen yayımcı" uyarısı gösterebilir. **Ek bilgi > Yine de çalıştır** deyin.

Bu uyarı programda zararlı bir şey bulunduğu için değil, program dijital olarak imzalı olmadığı için çıkar. İmza sertifikası her yıl yenilenen, ücretli bir belge. Ücretsiz dağıtılan bu çalışma için böyle bir belge alınmadı. Programın kaynak kodu bu depoda, indirdiğiniz dosyayı da [Güvenlik](#güvenlik) bölümündeki kodla doğrulayabilirsiniz.

### Seçenekler

| seçenek | ne yapar |
|---|---|
| **Eşya İsimleri ve Yetenekler İngilizce Kalsın** | Eşya, yetenek ve pasif ağaç adları İngilizce kalır, geri kalan her şey Türkçe olur. Wiki, rehber ve ticaret sitesindeki adla aynı adı görmek isteyenler için. |
| **Eşya Değerleri Renkli Olsun** | Açıklamalarda size yarayan sayılar yeşil, zarar verenler kırmızı, ötekiler sarı görünür. |

Seçimi değiştirmek için kutuyu işaretleyip yeniden **Kur**'a basmanız yeter.

### Kaldırma

Oyunu kapatın, pencerede **Kaldır**'a basın: oyun özgün hâline döner. Pencere açılmıyorsa Steam'de oyuna sağ tıklayın > **Özellikler > Yüklü Dosyalar > Oyun dosyalarının bütünlüğünü doğrula**. Epic Games'te Kütüphane'de oyunun yanındaki üç noktaya basın > **Yönet > Doğrula**.

### Oyun güncellenince

Pencereyi açın, "Oyun güncellendi" yazıyorsa **Kur**'a basın. Çeviri, oyunun yeni dosyalarına sizin bilgisayarınızda yeniden uygulanır; yamayı yeniden indirmeniz gerekmez. Güncellemede oyunun değiştirdiği metinler, yamanın yeni sürümüne kadar oyunun kendi hâliyle kalır.

## Oyuna yeni başlayanlara

Path of Exile 2'ye yeni başlıyorsanız **[referans bağlantımla](https://pathofexile2.com/referral/dMsV2Kbg)** kayıt olabilirsiniz. Yeni açtığınız bir karakter 10. seviyeye ulaşınca siz kozmetik bir miğfer parçası kazanırsınız, ben de kozmetik bir pelerin. Bağlantıyı kullanmak zorunlu değildir, yama onsuz da çalışır.

## Eşya filtresi isteyenlere

Yere düşen eşyalar arasında değerli olanı kolayca görmek için ücretsiz bir eşya filtresi kullanabilirsiniz. Bu sayfadaki yamanın parçası değildir, NeverSink adlı yapımcının kendi sayfasından alınır ve Türkçe yamayla birlikte çalışır.

**[Eşya filtresi nasıl kurulur? Adım adım anlatım](ESYA-FILTRESI.md)**

## Güvenlik

- Programın kodunda internete bağlanan hiçbir şey yoktur; yönetici izni istemez. Alttaki Kick, YouTube ve Discord düğmeleri yalnızca siz tıklarsanız sayfayı tarayıcınızda açar.
- Oyunun oynanışına, sunucuyla konuşmasına, programına (`.exe`) ya da hesabınıza dokunmaz: yalnızca metin, yazı tipi ve yazı ayarı değişir.
- Kurmadan önce oyunun özgün dizin dosyasının kopyasını alır (`%LOCALAPPDATA%\PoE2TurkceYama`, yaklaşık 140 MB), Kaldır düğmesi bununla çalışır.
- Oyun açıkken hiçbir şey yazmaz.
- İmzasız olduğu ve içinde Node.js ile .NET taşıdığı için bazı antivirüsler de uyarı verebilir.

İndirdiğiniz dosyayı PowerShell'de `Get-FileHash .\PoE2-Turkce-Yama.zip` ile doğrulayabilirsiniz:

| dosya | SHA-256 |
|---|---|
| `PoE2-Turkce-Yama.zip` (program sürümü 2026.12.25) | `56ece341c669556b1721b5f8ade46b2de170bd295545969f50852ea9628795a2` |

## Sorun bildirme

Yanlış, tuhaf ya da İngilizce kalmış bir metin görürseniz [Discord sunucumdan](https://discord.gg/pGhysmFGEE), mümkünse ekran görüntüsüyle bildirin. Kurulum sorununda pencerenin günlüğüne sağ tıklayıp **Günlüğü kopyala** deyin ve metni ekleyin. Bu depo yorumlara ve bildirimlere kapalı.

**Pazar penceresindeki bazı süzgeç başlıkları İngilizce görünür.** Bu yazılar oyunun dosyalarında yok, büyük ihtimalle oyunun sunucusundan geliyor. Bu yüzden yama onları değiştiremiyor, bildirmenize gerek yok.

## Destek

Bu çalışmayı beğenip destek olmak isteyenler [Kick kanalıma](https://kick.com/vechiron) abone olabilir. Yaptığım öteki Türkçe yamalar [GitHub sayfamda](https://github.com/vechiron?tab=repositories).

Çeviri yapay zekâ desteğiyle (Claude) yapıldı.

<details>
<summary><b>Geliştiriciler ve meraklılar için</b></summary>

### Nasıl çalışır?

- Oyun metinlerini `Bundles2` paketlerindeki tablolarda (`.datc64`, `.datcl64`) ve açıklama dosyalarında (`.csd`) tutar.
- `veri/fark/` altındaki kayıtlar yalnızca Türkçe çeviriyi ve yerini taşır. Oyunun İngilizce metni ile eski Türkçesinin kendisi değil, 16 haneli karması durur: bir metin yalnızca karması tutuyorsa değiştirilir.
- Kurulumda oyunun o anki dosyaları okunur, çeviri uygulanır, sonuç [LibGGPK3](https://github.com/aianlinb/LibGGPK3)'ün `PatchBundle3` programıyla yeni bir pakete yazılır. Oyunun kendi paketlerine dokunulmaz, yalnızca dizin dosyası (`_.index.bin`) yenilenir.
- Yazıldıktan sonra dosyalar oyundan geri okunup karşılaştırılır.

### Depo düzeni

| yer | ne |
|---|---|
| `uygulama/TurkceYama.cs` | pencere (C#, WinForms) |
| `uygulama/simge/` | penceredeki Kick, YouTube ve Discord simgeleri |
| `uygulama/derle.mjs`, `sanat.mjs` | pencereyi derler; içindeki resimleri sizin oyununuzdan çıkarır |
| `tools/kurulum.mjs` | işin kendisi: durum, kur, geri al, deneme |
| `tools/` öteki dosyalar | kurulumun kullandığı modüller (oyun paketini okuma, fark kaydını uygulama, metin biçimleri) |
| `veri/fark/*.json.gz` | çevirinin dört bileşimi: `tam`, `ad` (adlar İngilizce) ve renkli eşleri; sıkıştırılmış JSON |

Oyundan türeyen dosyalar (onarılmış yazı tipleri, pencerenin resimleri) ve başka projelerin programları (Node.js, .NET, LibGGPK3) bu depoda yoktur, yalnızca indirilen zip'tedir.

### Kaynaktan derleme

1. Sürüm zip'ini bir klasöre çıkarın ve bu depoyu üstüne kopyalayın.
2. O klasörde, oyununuzun yolunu vererek:

```
node\node.exe uygulama\derle.mjs --oyun "C:\Program Files (x86)\Steam\steamapps\common\Path of Exile 2"
```

Windows'un kendi C# derleyicisi (.NET Framework 4) kullanılır. Oyuna dokunmadan denemek için: `node\node.exe tools\kurulum.mjs durum --oyun "<oyun klasörü>"`.

</details>

## İletişim

**Ahmet Gürkan** (Vechiron) · [vechiron@gmail.com](mailto:vechiron@gmail.com)

### Grinding Gear Games'e

Bu çalışmanın amacı oyuna yardımcı olmak: Türkçe oynayanlar Path of Exile 2'yi daha iyi anlasın, daha çok kişi oyuna başlasın. Oyunun resmî Türkçesini iyileştirmek için benimle iletişime geçerseniz seve seve yardımcı olurum; bulduğum hataları ve önerdiğim düzeltmeleri paylaşmaya hazırım. Yamayla ilgili her türlü isteğinizi de, kaldırılması dahil, yukarıdaki adrese yazabilirsiniz.

**To Grinding Gear Games:** This is a free, non-commercial fan project, made to help Turkish-speaking players understand and enjoy Path of Exile 2 and to bring more people to the game. If you would like to improve the official Turkish localization, please get in touch: I would be glad to help and to share the errors I found and the fixes I suggest. If you would like anything in this project changed or removed, please write to the address above.

## Lisans

- Kod (`uygulama/`, `tools/`): MIT, bkz. `LICENSE`.
- Türkçe çeviri (`veri/fark/`): CC BY-NC 4.0, bkz. `LICENSE-CEVIRI`.
- Zip'in içindeki başka projelerin lisansları zip'teki `lisanslar` klasöründe: Node.js, .NET, LibGGPK3 (AGPL-3.0) ve onunla gelen Oodle (`oo2core.dll`), Visual C++ çalışma kitaplığı.

Path of Exile 2, metinleri, yazı tipleri ve görselleri Grinding Gear Games'e aittir. Bu yama resmî değildir ve Grinding Gear Games ile bir bağı yoktur.
