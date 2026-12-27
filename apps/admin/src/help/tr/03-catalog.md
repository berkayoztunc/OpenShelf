# Katalog: ürünler, kategoriler, stok

Bu bölümde mağazanızda sattığınız her şeyi nasıl tanımlayacağınızı öğrenirsiniz: ürün ve varyant ekleme, ürün adresi ([slug](term:slug)) ve stok kodu ([SKU](term:sku)), fiyatlar ve kanal fiyatları, stok ve stok düzeltme, görseller, kategoriler ve indirim kuponları. Örneklerde **Seramik Vazo** adlı bir ürünü, **VAZO-S-KREM** (küçük boy, krem rengi) stok koduyla kuracağız.

Katalog üç ekrandan yönetilir: **Ürünler**, **Kategoriler** ve **Kuponlar**. Hepsi sol menüde **Mağaza** grubundadır.

## Ürün ekleme

![Ürün listesi](help/tr/products-list.png)

**Ürünler** sayfası tüm ürünleri durumları, varyant sayıları, fiyatları ve stoklarıyla gösterir. Üstteki **Ara** kutusu ürün adı veya SKU ile arar; **Durum** ve **Kategori** filtreleriyle listeyi daraltabilirsiniz.

### Yeni ürün oluşturma (adım adım)

1. Sol menüden **Ürünler**'e, sağ üstten **Yeni ürün**'e tıklayın.
2. **Ayrıntılar** kartında **Ad**'ı yazın (örnek: `Seramik Vazo`). Ürün adresi (slug) siz yazdıkça otomatik oluşur.
3. **Açıklama** alanına ürünü anlatın: malzeme, ölçü, bakım bilgisi. Müşteri ve arama motorları bu metni okur.
4. **Varyantlar ve fiyatlar** kartında en az bir varyant tanımlayın (aşağıya bakın): **Başlık**, **Stok kodu (SKU)**, **Web sitesi fiyatı**, **Başlangıç stoku**.
5. **Görseller** kartından fotoğraf yükleyin ve her birine açıklama (alt metin) yazın.
6. **Durum ve kategori** kartından **Durum** (Taslak / Aktif / Arşivlenmiş) ve **Kategori** seçin.
7. **Arama ve sosyal medya (SEO)** kartında arama sonucu önizlemesine bakın; gerekirse başlık ve açıklamayı özelleştirin.
8. Sağ üstteki **Kaydet** düğmesine basın.

![Ürün düzenleme sayfası](help/tr/product-edit.png)

**Kaydet** düğmesi; ad, ürün adresi, en az bir varyant, her varyant için başlık, SKU ve web fiyatı dolu olmadan aktif olmaz.

### Alan alan açıklama

| Alan | Ne yazılır | Örnek | Dikkat |
|---|---|---|---|
| **Ad** (zorunlu) | Müşterinin gördüğü ürün adı | Seramik Vazo | En fazla 300 karakter. |
| **Ürün adresi (slug)** | Ürünün web adresindeki kısa ad | `seramik-vazo` | Sadece küçük harf, rakam ve tire. Ayrıntı için [aşağıdaki bölüme](/help/catalog#urun-adresi-slug) bakın. |
| **Açıklama** | Ürün tanıtımı | El yapımı, 22 cm… | Dolu açıklama arama motoru görünümünü iyileştirir. |
| **Durum** | **Taslak**: yalnızca yönetimde görünür. **Aktif**: vitrinde satışta. **Arşivlenmiş**: satıştan kaldırılmış, kayıtlar saklanır | Aktif | Yeni ürün **Taslak** başlar. Hazır olunca **Aktif** yapın. |
| **Kategori** | Ürünün bulunacağı kategori | Vazolar | Boş bırakılabilir ("Yok"). |

> [!TIP]
> Henüz hazır olmayan bir ürünü silmek yerine **Taslak** bırakın. Satışı durdurmak istediğiniz ürünü silmek yerine **Arşivlenmiş** yapın: geçmiş siparişler ve faturalar o ürüne bağlıdır ve korunur.

### Sık yapılan hatalar (ürün ekleme)

- **Ürünü Aktif yapmayı unutmak:** Taslak ürün vitrinde görünmez.
- **Fiyatı boş bırakmak:** Web fiyatı olmayan varyant kaydedilemez.
- **Stok girmeden aktif etmek:** Ürün vitrinde "stokta yok" görünür ve satılamaz.
- **Görselsiz yayınlamak:** Hem satışı hem arama sonucu görünümünü zayıflatır.

## Ürün adresi (slug)

**Slug**, ürünün web adresinde görünen kısa addır: `magazaniz.com/product/seramik-vazo` adresindeki `seramik-vazo` kısmı. Ürün adını yazdıkça otomatik üretilir; Türkçe karakterler sadeleştirilir ("Çiçek Saksısı" → `cicek-saksisi`). İsterseniz **Arama ve sosyal medya (SEO)** kartındaki adres alanından elle düzenleyebilirsiniz.

Kurallar:

- Yalnızca küçük harf (a–z), rakam ve tire (-) kullanılabilir.
- Her ürünün adresi benzersiz olmalıdır; aynı adres ikinci kez kullanılırsa "zaten var" hatası alırsınız.
- Kısa, anlaşılır ve ürünü anlatan olsun (`seramik-vazo`, `vazo-1234` değil).

### Slug'ı sonradan değiştirirseniz

Yayındaki bir ürünün adresini değiştirdiğinizde ekranda sarı bir uyarı çıkar. Sistem eski adresi yeni adrese otomatik olarak **kalıcı yönlendirir** ([301 yönlendirmesi](term:redirect301)). Böylece eski bağlantıyı paylaşmış müşteriler ve Google, yeni sayfaya ulaşır; "sayfa bulunamadı" görmezler. Yönlendirme zincirleri ve döngüler sistem tarafından temiz tutulur.

> [!WARNING]
> Çok sık slug değiştirmeyin. Yönlendirme olsa bile arama motorunun yeni adresi tanıması zaman alır; sıralamanızda geçici düşüş olabilir. Reklam bağlantılarınız, QR kodlarınız ve basılı malzemelerinizdeki adresler de eski adresi kullanmaya devam eder. Yönlendirmeleri [SEO bölümünde](/help/seo#adres-yonlendirmeleri) yönetebilirsiniz.

## Varyantlar ve stok kodu

Bir **ürün**, müşterinin satın aldığı farklı **seçenekleri** (varyant) barındırır. Seramik Vazo'yu küçük ve büyük boy, krem ve mavi renkle satıyorsanız her kombinasyon ayrı bir varyanttır. Her varyantın kendi stoğu, fiyatı ve stok kodu vardır. Sistem, stoğu ve siparişi her zaman **varyant düzeyinde** takip eder. Ayrıntı için sözlükte [Varyant](term:variant) tanımına bakın.

Ürününüz tek çeşitse yine de **bir** varyant tanımlarsınız (örneğin başlık: "Standart").

| Alan | Ne yazılır | Örnek | Dikkat |
|---|---|---|---|
| **Başlık** (zorunlu) | Varyantı ayırt eden ad | Küçük / Krem | Müşteri ve sipariş satırlarında görünür. |
| **Stok kodu (SKU)** (zorunlu) | Sizin verdiğiniz benzersiz stok kodu | `VAZO-S-KREM` | Her varyantta farklı olmalıdır. Aynı SKU iki kez kullanılırsa kayıt reddedilir. |
| **Barkod** | Ürünün barkodu (EAN-13, UPC) | 8691234567890 | Trendyol entegrasyonu için **gereklidir**. Bkz. [barkod](term:barcode). |
| **Seçenekler** | Anahtar=Değer çiftleri, virgülle ayrılmış | `Renk=Krem, Boy=S` | Varyantı tanımlayan özellikler. |
| **Web sitesi fiyatı** (zorunlu) | Vitrindeki satış fiyatı | 349,90 | Virgüllü yazın. Fiyat **Genel** ayarındaki KDV dahil/hariç seçimine göre yorumlanır. |
| **Trendyol fiyatı** | Pazaryerindeki fiyat | 379,90 | Bkz. [Kanal fiyatları](/help/catalog#kanal-fiyatlari). |
| **Başlangıç stoku** | Yeni varyant için başlangıç stoğu | 12 | Yalnızca yeni varyantta görünür; sonradan **Stoku düzenle** kullanılır. |

### SKU nasıl seçilir?

[SKU](term:sku) bir ürünün envanterinizdeki "kimlik numarası"dır. İyi bir SKU kısa, okunabilir ve değişmez olur:

- `VAZO-S-KREM` = Vazo, Small, Krem. `VAZO-L-MAVI` = Vazo, Large, Mavi.
- Büyük harf, rakam ve tire kullanın; boşluk ve Türkçe karakterden kaçının.
- SKU'yu sipariş verildikten sonra değiştirmekten kaçının. Trendyol'daki ürün eşleşmesi ve faturalar bu koda dayanır.

### Varyant ekleme ve çıkarma

- **Varyant ekle** düğmesi yeni bir satır açar.
- Henüz kaydedilmemiş bir varyantı **Kaldır** ile silebilirsiniz.
- Kaydedilmiş bir varyantı ürün formundan çıkarırsanız silinmez, **pasif** hale getirilir; çünkü geçmiş siparişler ona bağlıdır.

### Sık yapılan hatalar (varyantlar)

- **Aynı SKU'yu iki varyantta kullanmak.**
- **Seçenekleri yanlış biçimde yazmak:** `Renk=Krem, Boy=S` biçimini kullanın.
- **Barkodsuz Trendyol'da satmaya çalışmak:** Barkodu olmayan varyant Trendyol'a gönderilemez ("eksik barkod" hatası kaydedilir).
- **KDV dahil/hariç karışıklığı:** Fiyat girerken **Mağaza ayarları → Genel → Fiyatlara KDV dahil** seçimini bilin.

## Stok ve stok defteri

Sistem her varyant için üç sayı tutar:

| Kavram | Anlamı |
|---|---|
| **Toplam stok** | Rafta fiziksel olarak bulunan adet. |
| **Ayrılmış (rezerve)** | Ödemeye geçmiş ama henüz ödemesi tamamlanmamış sepetler için geçici olarak ayrılan adet. |
| **Güvenlik stoğu** | Satışa kapalı tuttuğunuz tampon adet (**Mağaza ayarları → Ödeme ve sipariş**). |

**Satılabilir stok = toplam − ayrılmış − güvenlik stoğu.** Müşteri vitrinde bu sayıyı görür/bu sayıya kadar satın alabilir. Örneğin toplam 5, ayrılmış 1, güvenlik stoğu 1 ise vitrinde en fazla 3 adet satılabilir.

### Stok nasıl hareket eder?

| Olay | Stoğa etkisi |
|---|---|
| Müşteri ödemeye geçer | Satılabilir stok düşer (ayrılmış artar). Süre dolarsa geri döner. |
| Ödeme başarılı | Ayrılan adet kalıcı olarak **toplam stoktan düşülür** ("satış"). |
| Süre dolar / ödeme öncesi iptal | Ayrılan adet serbest kalır. Stok değişmez (zaten düşülmemişti). |
| Ödenmiş siparişi iptal etme (kargolanmadan) | Adetler stoğa **geri eklenir** ("iade/geri alma"). |
| Siparişi **İade edildi** yapma | Stok **otomatik artmaz**; ürün size döndüyse stoğu elle düzeltmeniz gerekir. |
| Trendyol'dan gelen sipariş | Toplam stoktan düşer ("Trendyol satışı"). |
| Trendyol siparişi iptal ya da iade edildi | Adetler stoğa bir kez **geri eklenir** ("Trendyol iptali" / "Trendyol iadesi"). |
| Elle düzeltme | Yaptığınız artış/azalış kadar değişir. |

> [!NOTE]
> Kargolanmış siparişi iptal edemezsiniz; geri dönüş için **İade** akışını kullanırsınız. İade sonrası ürünü yeniden satışa koymak istiyorsanız stoğu elle artırın.

### Stoğu elle düzeltme (adım adım)

1. **Ürünler** → ilgili ürünü açın.
2. **Varyantlar ve fiyatlar** kartında varyantın **Stok: 12 (1 ayrılmış)** satırının yanındaki **Stoku düzenle** düğmesine tıklayın.
3. Açılan pencerede **Değişiklik (+/-)** alanına artış için `10`, azalış için `-3` yazın.
4. **Gerekçe** alanına kısa bir açıklama yazın ("Sayım farkı", "Kırık ürün", "Yeni mal girişi").
5. **Uygula**'ya basın.

Toplam stok, ayrılmış adetin altına düşürülemez: "Stok, ayrılmış miktarın altına inemez" hatası alırsınız; ayrılmış sepetler bitince tekrar deneyin. Değişiklik `0` olamaz ve neden yazmak zorunludur.

### Stok defteri nedir?

Her stok hareketi (satış, geri alma, elle düzeltme, Trendyol satışı, iptali ve iadesi, Trendyol'dan alınan stok) sistemde **değiştirilemez bir kayıt** olarak tutulur: hangi varyant, kaç adet, hangi nedenle, ne zaman. Buna [stok defteri](term:ledger) denir. Sayımda "stok neden böyle?" sorusunu cevaplamak içindir. Elle düzeltmeleriniz ayrıca **Denetim kaydı**'nda (kim, ne zaman, neden) görünür.

**Stok hareketleri ekranı.** **Katalog** menüsünden **Stok hareketleri**'ni açın (ya da ürün sayfasında varyant stoğunun yanındaki **Stok hareketleri** bağlantısını kullanın). Her satırda değişikliğin zamanı, ürün ve SKU, değişim (yeşil `+`, kırmızı `−`), değişiklikten **sonraki stok**, neden ve değişikliğe yol açan sipariş (tıklayınca açılır) ya da elle değişikliğin notu görünür. Ürüne, nedene, yöne (giriş / çıkış) ve tarihe göre filtreleyin. Listenin üstündeki kutular filtrenizdeki giren, çıkan ve net değişimi toplar; bir ürün seçtiğinizde o ürünün şu anki stoğu da görünür. **Sonraki stok** sütununu aşağıdan yukarı okuyarak stoğun bugünkü sayıya nasıl geldiğini izleyebilirsiniz.

**Genel bakış** ekranında **Azalan stok** kartı, satılabilir adedi 5 ve altına düşen varyantları listeler. Ayrıca bir **Stok sapması** kartı, ayrılmış adedin kayıtlarla uyuşmadığı durumları gösterir; böyle bir kayıt görürseniz destek ekibinize/geliştiricinize bildirin.

### Sık yapılan hatalar (stok)

- **Fiziksel sayımı sisteme yansıtmamak.** Aylık sayım yapın; fark varsa **Stoku düzenle** ile nedenini yazarak düzeltin.
- **Negatif stok bekleyip beklememek:** Sistem satılabilir stoğun altında satışa izin vermez; fazla satış (oversell) engellenir.
- **İade sonrası stoğu artırmayı unutmak.**
- **Trendyol ve web stoklarını ayrı yönetmek:** Stok tek yerden (bu sistemden) yönetilmelidir.

## Kanal fiyatları

Aynı ürünü farklı satış kanallarında farklı fiyata satabilirsiniz. Her varyantın her **kanal** için ayrı bir fiyatı olur ([kanal fiyatı](term:channelprice)). Şu an iki kanal vardır:

| Kanal | Alan | Ne için |
|---|---|---|
| Web sitesi | **Web sitesi fiyatı** (zorunlu) | Vitrinde müşterinin ödediği fiyat |
| Trendyol | **Trendyol fiyatı** | Trendyol'a gönderilen satış fiyatı (komisyonu hesaba katarak farklı belirleyebilirsiniz) |

**Trendyol fiyatı** boş bırakılırsa o varyant için Trendyol fiyatı tanımlanmamış olur (alanı sildiğinizde kayıt da silinir). Ürünü kaydettiğinizde ve stoğu değiştirdiğinizde sistem arka planda Trendyol'a stok/fiyat gönderimi işi ekler (dakikada bir birleştirilir).

> [!WARNING]
> Trendyol fiyatları ve stokları, yalnızca Trendyol entegrasyonu açıkken ve ilgili varyantın barkodu olduğunda gönderilir. Bu sürümde ürün ekranında "Trendyol'da listele" gibi bir anahtar yoktur; gönderimin gerçekten yapıldığını **Entegrasyon olayları** ekranından ve Trendyol satıcı panelinizden doğrulayın. Ayrıntı ve uyarılar için [Trendyol](/help/integrations#trendyol) bölümüne bakın.

Kargo ücreti ve ücretsiz kargo eşiği kanal fiyatından bağımsızdır; **Mağaza ayarları → Ödeme ve sipariş**'ten ayarlanır.

## Ürün listesi ve toplu işlemler

**Ürünler** sayfası fiyat ve stok durumunu tek listede gösterir ve çoğu düzeltmeyi ürünü açmadan yapmanızı sağlar.

- **Sütunlar:** Ürün (görsel, ad, marka, tek varyantlıysa stok kodu), kategori, durum, kanallar (Web / Trendyol), varyant sayısı, fiyat, satılabilir stok, son güncelleme. Birden çok varyantı olan ürünün yanındaki oka basınca varyantlar, stok kodları ve stokları açılır.
- **Satır içi düzenleme:** Fiyatın ya da stoğun üzerine tıklayın, yeni değeri yazıp Enter'a basın (Esc vazgeçer). Stok düzenlemesi **toplam** stoğu değiştirir ve stok defterine yazılır; rezerve adet düşülerek gösterilen satılabilir stok ayrıca görünür. Fiyat düzenleme yalnızca yönetici (admin) ve sahip rolündedir. Üstü çizili fiyat, yeni fiyatın üzerinde kaldığı sürece korunur.
- **Filtreler ve sıralama:** Durum sekmeleri, kategori (Kategorisiz dahil), stok (tükendi / az kaldı / stokta), kanal (Trendyol'da / yalnızca web), "yalnızca görseli olmayanlar". Ada, fiyata, stoğa ve güncelleme tarihine göre sıralayabilirsiniz. Arama ad, marka, stok kodu ve barkodu kapsar.
- **Toplu işlemler (yönetici):** Satırları işaretleyince alt çubuktan **durum değiştirme**, **kategori atama** ve **yüzde ile fiyat değiştirme** (örn. 10 = %10 zam, -15 = %15 indirim; tüm aktif varyantların web fiyatına ve üstü çizili fiyata uygulanır, Trendyol'a otomatik gönderilir) yapılır. Fiyat değişikliği geri alınamaz; geri almak için ters yüzde uygulanır (yuvarlama nedeniyle küçük farklar olabilir).

## Ürün görselleri

**Görseller** kartından ürününüze en fazla 30 fotoğraf ekleyebilirsiniz. Birinci görsel ürünün kapak fotoğrafıdır; vitrinde ve sosyal medya paylaşımında ilk o görünür. Ürün listelerinde müşteri ilk 6 fotoğrafı kartın üzerinde parmağıyla kaydırarak görebilir.

### Görsel ekleme

1. **Yükle** düğmesine tıklayıp bilgisayarınızdan dosya seçin (PNG, JPEG, WebP, GIF veya AVIF; varsayılan olarak en fazla 1,5 MB). **veya**
2. **Adresle ekle** alanına `https://…` ile başlayan bir görsel adresi yazıp **Adresi ekle**'ye basın.
3. Her görselin yanındaki **Alternatif metin: görseli tarif edin** alanını doldurun (aşağıya bakın).
4. **Yukarı** / **Aşağı** düğmeleriyle sırayı değiştirin; **Kaldır** ile silin.
5. Ürünü **Kaydet**'in.

### Alt metin neden önemlidir?

[Alt metin](term:alttext), görseli göremeyen ziyaretçiler (ekran okuyucu kullananlar) ve arama motorları için görselin yazılı tarifidir. Boş bırakılan alanın kenarlığı sarı görünür. İyi alt metin kısa ve somut olur: "Krem renkli, 22 cm yüksekliğinde seramik vazo". "Resim1" veya "vazo vazo vazo" gibi yazmayın.

### Görsel ipuçları

- Tüm ürünlerde aynı en-boy oranını kullanın (örneğin kare).
- Arka plan sade ve ışık yeterli olsun; ürünü farklı açılardan gösteren 3–5 fotoğraf idealdir.
- Dosyaları yüklemeden önce küçültün. 1,5 MB'ı aşan dosyalar reddedilir.
- Başkasının sitesinden URL ile görsel eklemek, o site görseli kaldırırsa görselin kaybolmasına yol açar; mümkünse dosyayı yükleyin.

### Medya kütüphanesi ve yapay zekâ ile görsel ekleme

**Katalog → Medya** sayfasından görselleri toplu yükleyebilirsiniz: dosyaları sürükleyin, seçin ya da panodan yapıştırın (Ctrl/Cmd+V). Önce "Ne için?" alanından türü (ürün fotoğrafı, afiş, logo…) seçin; yüklemeden sonra ölçü uygun değilse uyarı görürsünüz. Kütüphanede alt metni yerinde düzenleyebilir, kimliği kopyalayabilir ve dosyayı silebilirsiniz (silinen dosya kullanıldığı yerde kırık görünür, geri alınamaz).

MCP ile bağlı bir yapay zekâya “son yüklediğim görselleri şu ürüne ekle” demeniz yeterlidir: dosya baytları konuşmaya girmediği için kredi harcanmaz. Yapay zekânın elinde herkese açık bir bağlantı varsa doğrudan o bağlantıyı da verebilir; bir kabuğu varsa dosyayı `/mcp/upload` adresine gönderir. Ayrıntı: MCP belgesinde "Görsel ve dosya yükleme".

## Kategoriler

![Kategoriler sayfası](help/tr/categories.png)

Kategoriler, ürünlerinizi vitrinde gruplamanızı sağlar (Vazolar, Tabaklar, Hediyelik…). Bir kategori başka bir kategorinin altında olabilir (üst kategori).

### Kategori oluşturma

1. Sol menüden **Kategoriler**'e, ardından **Yeni kategori**'ye tıklayın.
2. **Ad**'ı yazın (örnek: `Vazolar`); kategori adresi (slug) otomatik oluşur.
3. İsterseniz **Üst kategori** seçin ("Yok" bırakırsanız ana kategori olur).
4. İsterseniz **Açıklama** (Türkçe/İngilizce) ve **Kart görseli** ekleyin. Kart görseli, **Vitrin → Ana sayfa → Kategori kartları** "Resimli" seçildiğinde kartta görünür (önerilen 1200×900, 4:3).
5. **Kaydet**'e basın.

Tabloda her kategorinin adı, adresi ve üst kategorisi görünür; **Düzenle** ve **Sil** düğmeleri satırın sonundadır.

| Alan | Ne yazılır | Dikkat |
|---|---|---|
| **Ad** | Kategori adı | En fazla 200 karakter. |
| **Üst kategori** | Bağlı olduğu kategori | Kendisini üst kategori seçemezsiniz. |
| **Adres (slug)** | `vazolar` | Ürün adresi kuralları geçerlidir. Değiştirirseniz eski adres otomatik yönlendirilir. |

> [!WARNING]
> Bir kategoriyi sildiğinizde içindeki ürünler silinmez; **kategorisiz** kalır ve vitrinde o kategoride artık görünmez. Silmeden önce ürünleri başka kategoriye taşıyın.

## Ürün aileleri

Aynı tasarımın renkleri ya da modelleri ayrı ürünler olarak kayıtlıysa onları bir **ürün ailesinde** toplayın. Ürün sayfasında, fotoğrafın hemen altında ailenin diğer ürünleri küçük görsel, kısa ad ve fiyatla görünür; müşteri tek dokunuşla diğer renge geçer.

1. Sol menüden **Ürün aileleri**'ne girin.
2. **Önerilen aileler** listesinde adları aynı kelimeyle başlayan ürünler hazır gelir. **İncele ve ekle**'ye basın; kaydetmeden hiçbir şey değişmez.
3. Kendiniz kurmak için **Yeni aile**'ye tıklayın, bir ad yazın ve en az 2 (en fazla 40) ürün ekleyin.
4. **Kısa adlar** bölümünde her ürünün etiketini yazın, örn. `Siyah`. Boşsa ürün adı gösterilir.
5. **Kaydet**'e basın.

- Bir ürün **tek bir ailede** olabilir.
- Taslak ve arşivdeki ürünler sitede gösterilmez. Tükenenler soluk görünür ama açılabilir.
- Aileyi silmek ürünleri silmez, yalnızca aralarındaki bağlantıyı kaldırır.

> Aynı ürünün beden gibi seçenekleri için aile değil, [varyant](/help/catalog#varyantlar-ve-stok-kodu) kullanın.

## Kuponlar

![Kuponlar sayfası](help/tr/coupons.png)

Kuponlar, müşterinin sepette girdiği indirim kodlarıdır. Müşteri kodu üç yerden girebilir: **sepet sayfası**, sağdan açılan **sepet çekmecesi** ve **ödeme sayfasındaki** sipariş özeti. Uygulanan kod "Kupon: KOD" olarak görünür; yanındaki **Kaldır** ile müşteri kodu geri alabilir. Kodu herkese duyurmak için **Vitrin → Duyuru barı**nı kullanabilirsiniz.

### Kupon oluşturma

1. Sol menüden **Kuponlar**'a, ardından **Yeni kupon**'a tıklayın.
2. **Kod**'u yazın (örnek: `HOSGELDIN10`) ya da **Kod üret**'e basarak tahmin edilmesi zor rastgele bir kod oluşturun. Otomatik büyük harfe çevrilir; harf, rakam, tire ve alt çizgi kullanılabilir (2–40 karakter).
3. **Tür**'ü seçin: **Yüzde**, **Sabit tutar** veya **Kargo bedava**.
4. **Yüzde** veya **Tutar** alanına değeri yazın (örnek: `10` = %10; sabit tutarda `50` = 50 ₺). **Kargo bedava** türünde değer alanı yoktur.
5. İsterseniz **Asgari sepet tutarı**, **En çok kullanım** ve **Bitiş tarihi** girin.
6. **Aktif** anahtarını açık bırakın ve **Kaydet**'e basın.

| Alan | Anlamı | Örnek |
|---|---|---|
| **Kod** | Müşterinin gireceği kod | `HOSGELDIN10` |
| **Tür** | Yüzde: sepet ara toplamının yüzdesi. Sabit tutar: düz indirim. Kargo bedava: yalnızca kargo ücreti sıfırlanır | Yüzde |
| **Yüzde / Tutar** | İndirim değeri; yüzde en fazla 100 | 10 |
| **Asgari sepet tutarı** | Kuponun geçerli olması için gereken en az ara toplam | 500 |
| **En çok kullanım** | Toplam kaç siparişte kullanılabileceği (boş = sınırsız) | 100 |
| **Bitiş tarihi** | Bu tarihten sonra geçersiz | 31.12.2026 |
| **Aktif** | Kapatırsanız kupon çalışmaz ama silinmez | Açık |

### Kupon nasıl işler?

- İndirim, **sepet ara toplamından** düşülür; sepet tutarından fazla olamaz. Kargo ücreti indirimden sonraki tutara göre hesaplanır (ücretsiz kargo eşiği indirimli tutara bakar).
- **Kargo bedava** kuponu ürün fiyatlarına dokunmaz; kod kullanıldığında siparişin kargo ücreti 0 olur. Asgari sepet tutarı, kullanım sınırı ve bitiş tarihi bu türde de geçerlidir. Kargo bedava kodu üretirken **Kod üret** `KARGO-` ile başlayan bir kod verir.
- Sipariş oluşturulduğunda kuponun "kullanım sayısı" artar. Ödenmemiş sipariş iptal olursa veya rezervasyon süresi dolarsa kullanım hakkı **geri verilir**.
- **Aynı e-posta adresi bir kuponu varsayılan olarak yalnızca bir kez kullanabilir.** İptal edilmemiş bir siparişte o kuponu zaten kullanmış müşteri, ikinci denemede "Bu kupon bu e-posta ile zaten kullanıldı" uyarısı alır. (Müşteri başına limit sistemde ayarlanabilir bir alandır; bu panelde şu an düzenlenmez.)
- Geçersiz, süresi dolmuş, kullanım limiti dolmuş veya asgari tutara ulaşmamış kupon girildiğinde müşteri neden belirten bir uyarı görür.

> [!TIP]
> Yeni bir kuponu önce kendiniz denemek için düşük bir "En fazla kullanım" (örneğin 1) ve yakın bir son kullanma tarihiyle başlayın; çalıştığını görünce limitleri artırın.

### Sık yapılan hatalar (kuponlar)

- **%100'den büyük yüzde yazmak:** Kayıt reddedilir.
- **Sabit tutar ile yüzdeyi karıştırmak:** `50` yazıp türü **Yüzde** bırakırsanız %50 indirim verirsiniz.
- **Süresi dolmuş kuponu etkin sanmak:** Tarihi geçen kupon çalışmaz, listede **Aktif** görünse bile.
- **Kuponu silmek:** Geçmiş siparişler korunur; ancak kod artık kullanılamaz. Geçici durdurmak için **Aktif**'i kapatın.

## Kasa önü fırsatları

Kasa önü fırsatı, bir ürünü alan müşteriye başka ürünleri **aynı sepette indirimli** sunar. Örnek: çanta alan müşteri makrome askıyı %20 indirimli alır. Müşterinin kod girmesi gerekmez. Sepette tetikleyici ürün varsa, **sepet sayfasında**, **sepet çekmecesinde** ve **ödeme sayfasında** bir "Kasa önü fırsatı" kutusu açılır. Kutuda indirimli ürünler üstü çizili eski fiyat ve yeni fiyatla görünür; müşteri **Ekle** ile tek tıkla sepete ekler. İndirim sepet satırında ve özette fırsat metniyle ayrı bir satır olarak gösterilir.

### Fırsat oluşturma

1. Sol menüden **Kasa önü fırsatları**'na, ardından **Yeni fırsat**'a tıklayın.
2. **İç ad** (yalnızca panelde görünür) ve **Müşteriye görünen metin**'i yazın. Örnek: `Çantanıza makrome askı %20 indirimli`.
3. **1. Bu ürünlerden birini alan…** bölümünde tetikleyici ürünleri arayıp ekleyin (ör. tüm çantalar).
4. **2. …bu ürünleri indirimli alır** bölümünde indirimli ürünleri ekleyin (ör. makrome askılar). Fırsat kutusunda bu sırayla gösterilirler.
5. **İndirim türü**'nü ve değerini girin, gerekirse başlangıç ve bitiş tarihi seçin, **Kaydet**'e basın.

| Alan | Anlamı | Örnek |
|---|---|---|
| **İndirim türü: Yüzde** | İndirimli ürünün fiyatından yüzde düşülür | %20 |
| **Adet başına tutar indirimi** | Her indirimli üründen sabit tutar düşülür | 50 ₺ |
| **Sabit fiyat** | İndirimli ürün bu fiyattan satılır | 199 ₺ |
| **Tetikleyici başına indirimli adet** | 1 ise 1 çanta = 1 indirimli askı, 2 çanta = 2 indirimli askı | 1 |
| **Başlangıç / Bitiş** | Fırsat bu tarihler arasında kendiliğinden açılır ve kapanır | 01.01.2027 – 15.01.2027 |
| **Aktif** | Kapatırsanız fırsat silinmeden durur | Açık |

### Fırsat nasıl işler?

- Sepette birden fazla uygun indirimli ürün varsa **en ucuzu** indirimli olur.
- Bir ürün aynı fırsatta hem tetikleyici hem indirimli olamaz. Bir ürün adedine en fazla bir fırsat uygulanır; birden fazla fırsat aynı ürünü kapsıyorsa listede üstteki geçerli olur.
- **İndirim kodlarıyla birleşmez.** Müşteri kod girerse o sepette fırsat indirimi uygulanmaz; kod alanının altında "kodu kaldırırsanız kampanya X ₺ indirim sağlar" notu görünür.
- Yalnızca **web sitesi siparişlerinde** geçerlidir; Trendyol fiyatlarına ve siparişlerine dokunmaz.
- İndirim, siparişin indirim toplamına eklenir. Ödeme sağlayıcısına giden sepet, fatura ve KDV hesabı indirimli tutara göre yapılır. Sipariş detayında ve yazdırılan belgede fırsatın adı görünür.

### Sık yapılan hatalar (kasa önü fırsatları)

- **Aynı ürünü iki tarafa eklemek:** Kayıt reddedilir; tetikleyici ve indirimli ürünler ayrı olmalıdır.
- **Kuponla birlikte çalışacağını sanmak:** Kupon girilen sepette fırsat uygulanmaz.
- **Tükenen ürünler:** Stokta olmayan indirimli ürünler fırsat kutusunda gösterilmez.
