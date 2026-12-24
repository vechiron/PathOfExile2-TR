# Eşya filtresi nasıl kurulur?

Path of Exile 2'de yere çok fazla eşya düşer. Eşya filtresi değerli olanların yazısını büyütüp renklendirir, sesle ve ışıkla belli eder; işinize yaramayacakların yazısını gizler. Oyunun dosyalarına dokunmaz, oyunun kendi desteklediği bir özelliktir.

Burada anlatılan filtre **NeverSink**'in hazırladığı ücretsiz filtredir. Bana ait değil; kendi sayfasından indirilir. Türkçe yamayla birlikte çalışır.

**Hangisini seçmeliyim?** NeverSink'in yedi basamağı var: 0 en az, 6 en çok eşyayı gizler. Yeni başlayanlara önerdiği **2-SEMI-STRICT**. Seviye atlarken 4 ve üstünü kullanmayın, giyebileceğiniz eşyaları da gizleyebilir.

## 1. yol: Hesaptan takip etmek (önerilen)

Filtre yenilendikçe sizde de kendiliğinden yenilenir. Takip, Path of Exile hesabınızda durur.

1. [Path of Exile 2'nin filtre listesini](https://pathofexile2.com/tr/item-filter/ladder) açın. Eski oyunun sitesi (pathofexile.com) ayrıdır, karıştırmayın.
2. Sağ üstteki **Sign In** bağlantısından, **oyunda kullandığınız hesapla** giriş yapın. Başka bir hesapla girerseniz filtre oyunda çıkmaz.
3. Listeden [**NeverSink-2semistr-PoE2**](https://pathofexile2.com/tr/item-filter/ER174xSj) filtresine tıklayın. 2-SEMI-STRICT filtresinin sitedeki adı budur.
4. Açılan sayfada **Follow** düğmesine basın. Düğmenin yazısı **Unfollow** olursa filtreyi takip ediyorsunuz demektir. **Follow** düğmesini göremiyor, yalnızca **Copy** görüyorsanız giriş yapmamışsınızdır.
5. [Filtreyi oyunda seçin](#filtreyi-oyunda-seçmek). Oyunu kapatmanız gerekmez.

## 2. yol: Dosyayı indirmek

Bu yolda filtre kendiliğinden yenilenmez. Oyun güncellenince dosyayı yeniden indirmeniz gerekir.

1. [NeverSink'in GitHub sayfasını](https://github.com/NeverSinkDev/NeverSink-Filter-for-PoE2) açın, listeden **NeverSink's filter 2 - 2-SEMI-STRICT.filter** dosyasına tıklayın.

   <img src="gorseller/filtre-1-dosya.png" width="700" alt="Dosya listesinde 2-SEMI-STRICT satırı">

2. Açılan sayfada sağ üstteki indirme düğmesine basın.

   <img src="gorseller/filtre-2-indir.png" width="700" alt="Dosya sayfasındaki indirme düğmesi">

3. İnen dosyayı şu klasöre taşıyın:

   ```
   %userprofile%\Documents\My Games\Path of Exile 2
   ```

   Bu satırı kopyalayıp Dosya Gezgini'nin adres çubuğuna yapıştırırsanız klasör açılır. Dosyayı içindeki `OnlineFilters` klasörüne değil, doğrudan buraya koyun. Klasörü bulamazsanız oyunun ayarlarında **Eşya Filtresi** satırının yanındaki klasör simgesi de aynı yeri açar.
4. [Filtreyi oyunda seçin](#filtreyi-oyunda-seçmek).

## Filtreyi oyunda seçmek

1. Oyunda **Esc**'e basın, **Ayarlar**'ı açın.
2. **Oyun** sekmesine geçin, **Eşya Filtresi** satırındaki listeden filtreyi seçin. Filtre listede yoksa yanındaki yeniden yükleme simgesine (dönen ok) basın.
3. **Kaydet**'e basın. Sohbette "Eşya filtresi başarıyla yüklendi." yazısını görürseniz filtre çalışıyor demektir.

Gizlenen eşyaları da görmek isterseniz **Z** tuşuna basın.

## Renkler ne anlatıyor?

2-SEMI-STRICT filtresinde para birimleri değerine göre ayrılır. Değerler oyunun ekonomisiyle değiştiği için örnekler zamanla yer değiştirebilir (24 Aralık 2026).

| ne görürsünüz | anlamı | örnek |
|---|---|---|
| en büyük yazı, kırmızı ışık | çok değerli | İlahi Küre, Kalandra'nın Aynası, Şans Küresi |
| sarı ışık | değerli | Kaos Küresi, Üstün Yüce Küre |
| beyaz ışık | her zaman işe yarar | Yüce Küre, Simya Küresi, Vaal Küresi |
| parlak pembe kutu | filtre bu eşyayı tanımıyor | Filtreniz eski olabilir, yenileyin. |

Seviyesi 65 ve üstü olan bölgelerde normal, sihirli ve nadir ekipmanın çoğu gizlenir; iyi olanlar görünmeye devam eder.

---

Filtrenin yapımcısı: [NeverSink](https://github.com/NeverSinkDev/NeverSink-Filter-for-PoE2) (MIT lisansı). Renkleri ve sesleri kendinize göre değiştirmek isterseniz yapımcının [FilterBlade](https://www.filterblade.xyz) sitesini kullanabilirsiniz.

[← Türkçe yamanın sayfasına dön](README.md)
