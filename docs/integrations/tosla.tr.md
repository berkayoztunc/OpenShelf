# Tosla İşim (ödeme)

[English](tosla.md)

## Ne yapar

iyzico'ya alternatif olarak Tosla İşim sanal POS ile kartlı ödeme. Müşteri Tosla'nın ortak ödeme sayfasında 3D Secure ile öder (`threeDPayment` → `<base>/threeDSecure/<ThreeDSessionId>`); kart bilgisi OpenShelf'e hiç gelmez. Her zaman tek çekim (`installmentCount: 0`, taksit/komisyon yok). İadeler yönetim panelindeki sipariş sayfasından yapılır.

**Aynı anda yalnızca bir ödeme sağlayıcısı açık olabilir:** iyzico ya da Tosla. İkincisini açmak reddedilir (`409 payment_provider_conflict`). Tosla açıkken vitrin iyzico logolarını kaldırır, yalnızca Visa · Mastercard · Troy gösterir (`/api/store/config` → `paymentProvider`). Kapatılan sağlayıcıyla alınmış ödemeler (dönüş, yeniden sorgulama, iade) kayıtlı bilgileriyle çalışmaya devam eder.

## Gerekenler

Client ID, API User ve API Pass: Tosla İşim paneli → İşyeri Bilgileri → API Bilgileri → "Sanal POS API Bilgileri" → SMS ile gönder. Yönetim → Entegrasyonlar → Tosla İşim'e ortamla (Test/Canlı) birlikte girin. API Pass şifreli saklanır. "Bağlantıyı test et" `GetInstallmentOptions` çağırır.

## Ödeme nasıl doğrulanır

1. Her istek imzalanır: `hash = base64(SHA512(apiPass + clientId + apiUser + rnd + timeSpan))`, `timeSpan` Türkiye saatiyle `yyyyMMddHHmmss`, Tosla saatinden en fazla 1 saat farklı, her çağrıda yeni `rnd`.
2. Dönüş adresi bizim referansımızı (sipariş, Tosla sipariş no, tutar, para birimi) API Pass ile HMAC-SHA256 imzalı taşır.
3. Tosla 3D sonucunu `<API_ORIGIN>/api/store/payment/callback/tosla` adresine POST eder. `Hash` = `base64(SHA512(apiPass + ClientId + ApiUser + OrderId + MdStatus + BankResponseCode + BankResponseMessage + RequestStatus))` kontrol edilir.
4. Canlı: sunucudan sunucuya `inquiry` durum ve tutara karar verir; sipariş numaramız `ExtraParameters` ile geri gelir. Test: Tosla test ortamında `inquiry`/`history` yoktur; hash'i doğrulanmış dönüş ve imzalı referansımız karar verir.

Tosla panelinde tanımlanacak webhook yoktur.

## İade

Daha önce iade yapılmamış tam iade: önce `void` (aynı gün, banka gün sonundan önce); banka reddederse `refund`. Kısmi iade: `refund`. `void` ağ hatasıyla biterse ardından `refund` denenmez.

## Test ortamı

`https://prepentegrasyon.tosla.com/api/Payment/`, Tosla geliştirici merkezindeki herkese açık test üye işyeri ve test kartlarıyla. Ödemeyi yeniden sorgulama burada çalışmaz (inquiry yok). Canlı: `https://entegrasyon.tosla.com/api/Payment/`.

## Dikkat

Yalnızca TL. Onaylı Tosla İşim üye işyeri hesabı gerekir. Tosla test ortamına karşı (oturum, ödeme sayfası, iade hataları) ve birim testleriyle denendi; tam 3D tarayıcı akışı ve canlı inquiry yayından önce gerçek bir mağazada test edilmelidir.
