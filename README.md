# Habbo Gamedata Tracker

## Yayınlama

Windows üzerinde bu yerel Git deposundaki Yayinla.cmd dosyasını çalıştır. Gerekiyorsa GitHub CLI kurulumunu ve serhat193 hesabıyla tarayıcı girişini tamamla. Komut herkese açık habbo-gamedata-tracker deposunu oluşturur, main dalını gönderir, Pages için Actions kaynağını açar ve elle tetiklediği çalışmayı izler. İlk push Pages ayarından önce tamamlanırsa ilk otomatik yayın hata verebilir. Sonraki manuel çalışma yeniden yayınlar. Giriş bilgilerini projeye ekleme.

[Actions](https://github.com/serhat193/habbo-gamedata-tracker/actions) üzerinden son çalışmayı kontrol et. Başarılı yayından sonra [siteyi](https://serhat193.github.io/habbo-gamedata-tracker/) paylaşabilirsin. Yayın testi, canlı index.json ve sürüm dosyasını yerel çıktıyla karşılaştırır. GitHub erişim kısıtlaması varsa Settings → Pages → Source altında GitHub Actions seçildiğini ve main dalına Actions yazma izni verildiğini denetle.

## Yerel kullanım

Python 3.11+ ve standart kütüphane yeterli. Proje klasöründe çalıştır.

```powershell
python -m unittest
python tracker.py
python -m http.server 8032 --bind 127.0.0.1 --directory site
```

http://127.0.0.1:8032/ adresini aç. Tarayıcıdaki Yenile yalnızca yayımlanan veriyi okur. Yerel tarama tek seferliktir. Yayından sonra güncel referans GitHub'dadır. Yerel kopyada değişiklik yapmadan önce temiz çalışma dizininde git pull --ff-only çalıştır. Aynı klasörde iki yerel tarama başlatma.

## İşleyiş

- HOTELS sözlüğüne otel kodunu ve alan adını ekle. Yeni format için tracker.py içindeki PARSERS ve site/app.js içindeki names alanını genişlet. Tema renkleri style.css başında.
- hashes2 listesindeki hash değişirse ilgili URL sonuna hash eklenerek indirilir. Figuredata için yalnızca JSON kullanılır. Mobiler tür ve ID, ürünler kod, metinler anahtar, figur kayıtları grup ve ID ile eşleştirilir. Tekrarlı anahtarlar sıralı liste olarak saklanır. Sayılar benzersiz kayıt anahtarlarını gösterir.
- state son referansları içerir. site/history altında yalnızca değişiklikler 100 kayıtlık JSON sayfaları halinde tutulur. Geçmiş otomatik silinmez. Depo ve Pages boyutunu izle. Arama seçili otel ve kaynak geçmişinde gerekirse tüm sayfaları sırayla okur.
- İlk tarama değişiklik oluşturmaz. Eksik kaynaklar sonraki çalışmada tekrar denenir. Beşten fazla ve önceki toplamın yüzde 20'sinden çok kayıt silinecekse kaynak durdurulur. Gerçek bir toplu kaldırma halinde changes içindeki eşiği inceleyerek güncelle. Diğer başarılı kaynaklar kaydedilir. Hata günlüğü Actions içinde görünür.
- Son başarılı kontrol canlı sitede GitHub API üzerinden son başarılı iş akışının bitişidir. API sınırında bilgi alınamayabilir. Yerelde son tam taramanın başlangıcı gösterilir. Saatler Türkiye saatidir.
- Standart Linux çalıştırıcılı açık depo kullan. Zamanlama beş dakikadır. [GitHub zamanlayıcısı](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) gecikebilir veya çalışmayı atlayabilir. Açık depoda 60 gün etkinlik olmazsa zamanlama kapanabilir. Actions bölümünden yeniden etkinleştir. [Pages iş akışı](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) yalnızca site klasörünü sunar. Açık depodaki referanslar da herkes tarafından okunabilir.

## Otomatik tarama ve kurtarma

Gamedata timer (timer.yml), gamedata-timer ortamının 5 dakikalık bekleme kuralından sonra yeni zamanlayıcıyı ve Gamedata taramasını başlatır. Yeni bir depoda Settings → Environments altında gamedata-timer oluşturup Wait timer değerini 5 dakika olarak ayarla. Bu kural yoksa erken başlayan görev döngüyü durdurur. Bekleme süresine GitHub kuyruk süresi eklenebilir.

Actions sayfasında zamanlayıcının waiting durumunda olması normaldir. Otomatik taramalar workflow_dispatch olarak görünür. Son kontrol saati yalnızca başarıyla tamamlanan Gamedata taramasından alınır. Site açıkken kontrol bilgisi yaklaşık iki dakikada bir yenilenir.

Ana dala kod gönderildiğinde ve saatlik yedek zamanlama çalıştığında recover adımı aktif zamanlayıcı yoksa yeni bir tane başlatır. İki iş akışını da durdurmak için Actions üzerinden ikisini de devre dışı bırak ve bekleyen çalışmayı iptal et. Sadece elle tarama için Gamedata → Run workflow kullan. Bekleyen zamanlayıcı yoksa Gamedata timer → Run workflow ile tekrar başlatabilirsin.

## Önemli değişiklikler

Ana görünüm ve Discord aynı filtrelenmiş geçmişi kullanır. Tüm değişiklikler görünümü site/history altındaki ham kayıtları gösterir. Teknik kaynak bağlantıları important.py içindeki TECH listesiyle ayrılır. Furnidata için her mobi türü ve ID bazında offerid, bcofferid, bc ve buyout birlikte değerlendirilir. İlk değişim ve yeni bir değer hemen gösterilir. Bir önceki duruma dönüş ancak üç başarılı kaynak kontrolünde doğrulanır. Aradaki başarısız kontroller sayılmaz. İlk kurulumda yalnızca kaydedilmiş geçmiş taramalar kullanılabilir.

External Texts içinde rozetler kodlarına, görev ve zincirler ortak anahtarlarına göre gruplanır. Geçmişteki alanlar güncel referanstan geriye gidilerek tamamlanır. site/important.json, site/important ve state/filter.json birlikte saklanır. Doğrulama bekleyen bir kayıt, kaynak hash değeri sabit olsa bile üçüncü başarılı kontrolde bildirilebilir. Discord için tarama öncesi ve sonrası özetler karşılaştırılır.
