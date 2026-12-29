# AGENT_HANDOFF.md — Ortak Arayüz & İkon Birleştirme

Bu turda `index.html`, `archive.html`, `texts.html`, `lobby.html` ve `imager.html` tek bir üst şerit, renk paleti, tema yönetimi ve Lucide ikon setiyle birleştirildi.

## Yedek
Değişiklik öncesi kopyalar `site/` dışında tutulmaktadır:
`C:\Users\serhat eren\.gemini\antigravity\brain\4f573245-f8ad-41ac-8e56-f1f81284b34e\scratch\backup-2026-12-28\` (`site/` dosyaları ve `track.yml`).

## Eklenen Dosyalar
- `site/common.css`: Ortak açık/koyu tema değişkenleri (`--bg`, `--surface`, `--text`, `--sub`, `--line`, `--track`, `--blue`, `--green`, `--red`, `--amber`, `--ease`, `--font`), `.ico` temel stili ve `.topbar` (logo, sayfa başlığı, `.hotel-switch`, `.pages` / mobil `#pageMenu`, `#theme`). Sayfa CSS'lerini ezmek için en az iki sınıf özgüllüğünde yazıldı.
- `site/common.js`: Lucide `window.ICONS` ve `window.icon(name)`, `window.syncNav(hotel)`, `window.moveSlider(bar)`, ortak tema geçişi (`localStorage.theme`), gizli `select#hotel` + `#hotels` (`TR` / `COM` / `SB`) senkronizasyonu ve mobil `.pages-toggle` menüsü.

## Değişen Dosyalar
- `site/index.html`, `site/style.css`, `site/app.js`:
  - Ortak `<head>` tema betiği (`prefers-color-scheme` + `localStorage.theme`), `"common.css"` ve `"common.js"` bağlandı.
  - Eski `.bar` yerine `.topbar` konuldu; `<nav id="tabs">` şeridin altında kaldı.
  - `Sandbox` etiketi arayüzde `SB` olarak gösteriliyor (değer hâlâ `Sandbox`).
  - `style.css`'ten taşınan palet ve tema düğmesi kuralları silindi; arama `label` `36px / 8px` yapıldı.
  - `app.js`'teki tema bloğu kaldırıldı; link güncelleme `syncNav(hotel)` ile değiştirildi.
  - `#goTop`, `#newer`, `#older`, `#pick` oku ve `#furniClose` Lucide SVG'ye çevrildi.
- `site/archive.html`, `site/archive.css`, `site/archive.js`:
  - `<html class="dark">` kaldırıldı; ortak tema betiği ve `.topbar` eklendi; alt içerik genişliği (`min(1340px, 95%)`) korundu.
  - `#search` ve `#find` inputları büyüteçli `.search-box` ile sarıldı.
  - 7 filtre grup başlığına (`Kayıtlı filtreler` + 6 dinamik grup) Lucide ikon eklendi (`GROUP_ICONS`); `refresh()` içinde `d.firstChild.querySelector('span')` güncelleniyor.
  - `#sortBtn` (`arrow-up-down` + `span`), `#mobile` (`sliders-horizontal` + `span`), `#grid` (`layout-grid`), `#list` (`list`) ve `#close` (`x`) güncellendi.
  - `archive.css` `--soft:var(--sub);--accent:var(--blue)` takma adlarıyla ortak palete bağlandı (döngüsel referans yok); `input,button,select` `36px`, `dialog` `16px / #080b10aa`.
- `site/texts.html`:
  - Başlık `Metin gezgini · Gamedata Tracker` yapıldı; ortak tema betiği, `"common.css"`, `"common.js"` ve `.topbar` eklendi.
  - `main` genişliği `min(1080px, 94%)` olarak ana sayfayla eşitlendi; eski `updateTheme` ve `☼/☾` kaldırıldı.
- `site/lobby.html`:
  - Favicon (`favicon.svg?v=3`), ortak tema betiği, `"common.css"`, `"common.js"` ve `.topbar` eklendi.
  - Habbo önizleme alanı (`#frame`, `#stage`, `#art`, `#slots`, `article`, `strong`, `span.cta`, `u`, `Ubuntu` fontu, `@media(min-width:841px)`, `fit/draw/load`) **dokunulmadan** korundu.
  - Tarih/tam ekran kontrolleri `.lobby-tools` satırına alındı ve `chevron-left`, `chevron-right`, `maximize` ikonlarıyla güncellendi.
- `site/imager.html`:
  - `.state-pill` ve `#swfZoom` seçili durumu mavi dolgu yerine nötr `--surface` / `--track` stiline çekildi.
- `.github/workflows/track.yml`:
  - Mevcut asset döngülerine dokunulmadan `common.css` ve `common.js` için 4 HTML dosyasında `?v=<hash>` güncelleme döngüsü eklendi.

## İnce Ayarlar (Sonrası)
- `#lobbyNav` ("Ana ekran önizlemesi") bağlantısı 4 sayfanın üst şeridinden kaldırıldı; Lobby'ye yalnızca External Variables ("Ana sayfa takvimi") içindeki `#lobbyLink` üzerinden erişiliyor.
- Mobi Arşivi arama/filtreleme titremesi (flicker) giderildi: `site/swf-viewer.js` (`v17`) `createListLoader` içine 500 öğelik bellek içi LRU `urlCache` eklendi ve `reset()` artık aktif `blob:` URL'lerini iptal etmiyor; `site/archive.js` (`show()`) görünür liste imzası (`lastCardsSig`) değişmediyse kartları yeniden çizmiyor ve önbellekte hazır olan SWF küçük görsellerini senkron uygulayıp küçük `_icon.png` flaşını engelliyor.
- **6 Premium UX İyileştirmesi:**
  1. `site/archive.html` / `archive.js` / `archive.css`: Detay popup'ına `#prevItem` / `#nextItem` (önceki/sonraki mobi geçişi) ve `dialogIn` açılış animasyonu eklendi.
  2. `site/common.js` & `site/swf-viewer.js` (`v17`): Her sayfada `/` ile `#search` odaklama (`Escape` ile çıkış); mobi popup'ında `Space` (oynat/durdur), `R` (döndür), `C` (görsel kopyala), `↑`/`↓` (durum değiştir), `←`/`→` (önceki/sonraki mobi).
  3. `site/common.css` / `common.js` / `archive.js`: Global `window.toast()` bildirimi; popup başlığında `classname` ve `ID` tıklanabilir `.copy-chip` ile tek tık kopyalama (`Görsel kopyalandı` toast'ı dahil).
  4. `site/archive.css` / `archive.js`: Otel/ilk yüklemede ızgara ve liste uyumlu parıldayan iskelet kartlar (`.skel` shimmer).
  5. `site/archive.js` / `archive.css` & `site/texts.html`: Arama/filtre 0 sonuç verdiğinde ikonlu `.empty-state` ve tek tık **"Filtreleri ve aramayı temizle"** / **"Aramayı temizle"** butonu.
  6. `site/common.css` / `common.js`: Mobi Arşivi ve Metin Gezgini'nde aşağı kaydırınca çıkan yüzen **"En üste dön (`↑`)"** düğmesi (`#backTop`, reduced-motion uyumlu).
- **Kalıcı Popup İskeleti + 1:1 Keskin Kart Önizlemeleri:**
  1. `site/imager.html` (`swf-viewer.js?v=19`, `imager.js?v=swf9`), `site/imager.js`, `site/archive.js`: Popup açıldığında ve `←`/`→` ile mobi değiştirildiğinde iframe yeniden yüklenmez; izometrik arka plan, zoom şeridi, kontrol butonları (`#swfControls` `height: 57px`, `.state-pill` `height: 36px` sabit — mobilde `49px`/`32px`) ve sol taraftaki parametre etiketleri (`ensurePropsShell()`) sabit kalır. Bilinen alanlar `0 ms`'de `showItem(r, h, true)` ile dolar, ek alanlar (`description`, `partcolors` vb.) `updateProps(raw, true)` ile yerinde güncellenir. Sıradaki ve önceki mobinin SWF dosyası arka planda `SwfViewer.prefetchSwf()` ile önden yüklenir.
  2. `site/swf-viewer.js` (`v19`, `IDB_VERSION = 7`), `site/archive.css`: Izgara küçük görselleri artık `180×112` sabit kutuya sıkıştırılmak yerine **1:1 piksel oranında** kırpılıp `{ blob, dx, dy }` olarak kaydedilir (`renderSceneCropped` + `trimCanvasTransparent`); her kartın `64×32` izometrik karosu `backgroundPosition: calc(50% + dx) calc(50% + dy)` ile mobinin tam Habbo `(0,0)` merkezine hizalanır (popup ile birebir aynı).
  3. `site/common.css` & `site/common.js`: `#siteToast` artık `popover="manual"` + `showPopover()` ile Top Layer'da açılır; açık `<dialog>` ve gri arka planının her zaman en üstünde görünür.
- **Yükleme Stabilitesi ve Kayma Düzeltmeleri:**
  1. `site/common.css`: `html{scrollbar-gutter:stable}` eklendi; dikey kaydırma çubuğu gelip gittiğinde (F5, kısa arama sonucu, popup) tüm sayfanın yatay kayması engellendi.
  2. `site/archive.css` & `site/archive.js`: Grid `.skel` iskelet kartları `.grid .row` ile birebir hizalandı (`.skel-img` alt çizgisi, `.skel-body` boşlukları, yeni `.skel-specs` / `.skel-meta` alt şeridi, mobilde aynı padding'ler); liste `.skel` padding'i `10px 16px` yapıldı.
  3. `site/archive.js`: `buildFilterShell()` ve `renderSortLabel()` eklenerek ilk yükleme anında (veri gelmeden önce) sol paneldeki 6 filtre grup başlığı ve `#sortBtn` sıralama etiketi hemen görünür hale getirildi (`#panel` yüklenirken `inert` kalır).
- **2 Aşamalı Temiz Yükleme (5 Durum → 2 Durum: Dolu İskelet → 3D SWF):**
  1. `site/archive.html` (`swf-viewer.js?v=20`): İlk ham kare boşluğunu kaldırmak için logo (`decoding="sync" fetchpriority="high"`), `TR/COM/SB` butonları, `#theme` ikonu, 6 kapalı filtre başlığı, `#sortBtn` (`Mobi ID ↓`), `60 / sayfa` ve 12 `.skel` kart doğrudan HTML içinde ön-çizildi.
  2. `site/swf-viewer.js` (`v20`): `createListLoader` artık tile üzerinde `.swf-loading` shimmer sınıfını yönetiyor (`observe(tileEl, imgEl, item, fallbackUrl)`); küçük `_icon.png` yalnızca SWF başarısız olursa `applyFallback` ile devreye giriyor. `preloadCached(items)` önbellekteki (IndexedDB) ilk kartları `Image.decode()` ile önceden hazırlar.
  3. `site/archive.css` & `site/archive.js`: `.grid .icon.swf-loading` shimmer stili eklendi (`img` gizli). `load()` içinde `refresh(false, true)` sonrası ilk 16 kart `Promise.race([swfThumbs.preloadCached(...), 250ms])` ile ısıtılıp `#count` ve `#rows` aynı anda güncelleniyor.
- **Son İnce Ayarlar (4 Küçük Düzeltme):**
  1. `site/archive.css`: `.grid .skel .skel-body` `gap:5px` → `3px` yapılarak iskelet kart yüksekliği gerçek kartla tam eşitlendi (`-2px`).
  2. `site/common.css` & `site/common.js`: `.hotel-switch` kayma geçişi ilk yüklemeden sonra `.ready` sınıfıyla (`requestAnimationFrame`) açılıyor; F5'te slider kaymadan doğrudan yerinde duruyor.
  3. `site/common.css` & `site/common.js`: Tema ikonu animasyonu yalnızca tıklamada (`.theme-btn.animating svg`) çalışıyor; ilk yüklemede sabit duruyor.
  4. `site/archive.html`: `#size` içine 5 sayfa boyutu seçeneği (`25/30/50/60/100 / sayfa`) baştan yazıldı; `100 / sayfa` genişliği ilk kareden rezerve edilip sağa-sola oynama giderildi.
- **Ana Sayfa ve Metin Gezgini İçin Aynı 2 Aşamalı Yükleme:**
  1. `site/index.html`, `site/style.css`, `site/app.js`: Üst bar (`TR/COM/SB`, logo, tema ikonu), 5 kaynak sekmesi (`#tabs`), `#views` ve `#filters` düğmeleri doğrudan HTML içinde ön-çizildi; `#list` içine 1 tarih satırı + 6 satırlı shimmer iskelet kartı (`.skel-stamp`, `.skel-card`, `.skel-row`) eklendi. `switch`/`nav` kayma animasyonu `.ready` sınıfına bağlanarak ilk açılışta kaymadan oturuyor (`controls()` `data-wired` ile ön-çizili düğmelere tıklama bağlar).
  2. `site/texts.html`: Üst bar (`TR/COM/SB`, logo, tema ikonu), `#status` (`Metinler yükleniyor…`) ve 10 satırlık `.skel-tree-row` shimmer ağaç iskeleti HTML içinde ön-çizildi; otel değiştirirken `renderTreeSkeleton()` devreye giriyor.
- **Genel İlk Yükleme Geçiş Kilidi (`html.preload`):**
  1. 4 HTML sayfasında (`index.html`, `archive.html`, `texts.html`, `lobby.html`) `<head>` tema betiğine `document.documentElement.classList.add("preload")` eklendi.
  2. `site/common.css`: `.preload *,.preload *::before,.preload *::after{transition:none!important}` eklendi (iskelet parıldama animasyonunu etkilemeden tüm kayma/renk geçişlerini ilk açılışta kilitler).
  3. `site/common.js` & `site/app.js`: Geçişler ve slider `.ready` sınıfı yalnızca `load` + `document.fonts.ready` + çift `rAF` (+ ana sayfada ilk `draw()` sonrası) tamamlandığında açılır.
- **Mobil Detay Popup Düzeltmesi:**
  1. `site/archive.css`: `@media(max-width:640px)` içinde `dialog .bar` kompakt 2 satırlı grid düzenine alındı (üstte 32px ikon + başlık + sağ üstte hizalı 30px `×`; altta 32×28 `<` `>` okları + 28px `JSON`), böylece mobi görseline daha fazla alan açıldı.
  2. `site/imager.html`: `@media(max-width:640px)` içinde `#swfControls` / `#swfStates` için `height:auto` (sabit `57px`/`49px` çakışmasını giderir), mobil kaydırma çubuğu görsel olarak gizlendi (`scrollbar-width:none` / `::-webkit-scrollbar{display:none}`), tüm mobil kontroller kompaktlaştırıldı (zoom `26px`, butonlar `32px`, state pill `32px`/`26px`, ikonlar `15px`, `#props` padding `12px`), `.state-step` / `.state-select` / `.state-pill button` için `min-height:0` ve `@media(max-width:800px)` içinde `#stage` için `min-height:0` eklendi.
  3. `site/common.css`: `scrollbar-gutter:stable` yalnızca masaüstüne (`@media(min-width:641px)`) alındı; mobilde sağ kenardaki boş şerit kaldırıldı.
- **Yüklenme Hızı ve Akış Optimizasyonları:**
  1. `site/archive.html`, `site/index.html`, `site/texts.html`: `<head>` içinde erken paralel veri çekimi başlatıldı (`__earlyIndex`, `__earlyArchive` son bilinen `localStorage.archVer_{hotel}` sürümüyle, `__earlyHome`, `__earlyTexts`). `archive.html` için CDN/proxy/images `preconnect` eklendi; harici script'lere `defer` konuldu (`texts.html`'de satır içi script nedeniyle `common.js` senkron kaldı).
  2. `site/archive.js`, `site/app.js`, `site/texts.html`: Erken fetch vaatleri ilk yüklemede tüketilip temizleniyor; `archive.js` içinde `norm()` için ASCII hızlı yolu eklendi ve `preloadCached` sınırı `16 / 250ms` → `8 (mobil) / 12 (masaüstü) / 90ms` yapıldı.
  3. **Arşiv Kaydırma & Thumbnail Hızlandırma (`swf-viewer.js?v=21`, `archive.js`, `archive.css`):** `MAX_CONCURRENT_REQUESTS` `4` → `8`, `IntersectionObserver` `rootMargin` `200px` → `900px 0px`, `ThumbCache.getMany(keys)` ile tek IndexedDB işleminde toplu okuma, `hydrateCached()` ile sayfadaki tüm önbellekli kartların anında doldurulması, `pickNextJob()` ile ekrana en yakın kartlara öncelik, IndexedDB yazımının çizimden sonra arka plana alınması ve `.grid .row` için `content-visibility:auto` eklendi (`IDB_VERSION = 7` korundu).
- **Mobil Popup Dikey Sekme Düzeltmesi (`site/imager.html`):** `@media(max-width:640px)` içinde `#swfCanvas` `grid-row:1`, `#swfZoom` `grid-row:2` olarak sabitlendi (yüklenirken `#swfZoom`'un 1. satıra sıçrayıp `#props`'u aşağı itmesi giderildi) ve `#swfStates` `height:32px;min-height:32px;padding:2px` ile kilitlendi.
- **Özel Tür (`specialtype`) Facet'i ve `dir = 6` Önceliği:**
  1. `site/swf-viewer.js` (`v22`, `archive.html` ve `imager.html`): `pickInitialDirection` öncelik sırası `defaultdir > 4` → `4` → `2` → `6` → `defaultdir` → `dirs[0]` olarak güncellendi (`IDB_VERSION = 7` korundu).
  2. `site/archive.js`: `specialtype` (`Özel tür`) **Teknik bilgiler**'den **Genel bilgiler**'e (`Ortam` altına) taşındı ve işaretlenebilir `facet` yapıldı; `specialTypes` (1–25) etiket sözlüğü eklendi, bilinmeyen gelecek değerler (örn. `28`) ham sayı olarak gösteriliyor.
  3. `site/imager.js` (`v=swf10`): Detay popup'ındaki `Özel tür` satırı aynı `SPECIAL_TYPES` sözlüğüyle biçimlendiriliyor (bilinmeyenler ham sayı olarak kalır).
- **Gelişmiş Arama Operatörleri ve İpucu Düğmesi (`archive.html/css/js`, `texts.html`):**
  1. `parseSearch` / `matchSearch`: Çift tırnaklı kapalı ifadeler (`"taht"` → tam kelime/ifade regex'i; kapanmamış tek `"` düz karakter olarak kalır), kelime başı `-` hariç tutma (`-tahta`; kelime içi `-` korunur), tırnak dışı `|` / ` OR ` (VEYA). `*` karakterine dokunulmaz (`prizetrophy*1` vb. korunur).
  2. `site/archive.js`: Düz aramada `searchScore` ile otomatik alaka sıralaması (birebir ad/kod/ID eşleşmesi → ad başında tam kelime → ad/kod içinde tam kelime → önek → alt dize), sonra kullanıcının seçili sıralaması uygulanır.
  3. Arama çubuğu sağ içine yuvarlak `?` ipucu düğmesi (`#searchHelp`, `22×22px`) ve `?` düğmesinden açılan kompakt `#searchTip` balonu (`244px`, üst-sağ ok işaretli, `tipIn` animasyonlu) eklendi (tıklayınca açılır/kapanır, dışarı tıklayınca veya `Escape` ile kapanır).
- **Grid Kartlarında 1:1 Köşe İkon Rozeti (`archive.css`, `archive.js`, `swf-viewer.js`):**
  1. SWF önizleme aktif olan ızgara kartlarının sol üst köşesine 1:1 doğal piksel boyutunda, tüm kartlarda sabit kare (`34×34px`, mobilde `30×30px`) ortalanmış `.mini-icon` (`_icon.png`) eklendi (`loading="lazy"`, `fetchPriority="low"`, `IntersectionObserver`).
  2. `swf-viewer.js` fallback'e düştüğünde `.swf-fallback` sınıfını ekler; böylece ortada zaten küçük ikon gösteriliyorsa sol üstteki rozet gizlenir (çift ikon olmaz). Yükleme sırasında (`.swf-loading`) görünmez, hazır olunca yumuşakça belirir.
- **Dinamik Boolean Filtre (Slider) Pasifleştirme (`site/archive.js`):** `boolRefs` ve `updateBoolCounts(k, extras)` eklendi; aktif filtreler ve arama ile 0 mobi eşleşen `Evet` / `Hayır` / `Tanımsız` düğmeleri tıpkı checkbox facet'ler gibi tek tarama (`extra`) içinde otomatik pasifleştiriliyor (`Tümü` ve seçili düğme tıklanabilir kalır). `updateCounts` da yeni `matchSearch` ile eşitlendi.
- **Detay Popup Temizliği (`site/imager.js`, `site/imager.html`, `site/archive.js`):** İç alanlar `nameNorm`, `codeNorm` ve `crafting` `skip` listesine eklendi (`imager.html?embed=1&v=swf12`, `imager.js?v=swf12`).
- **Üretim Masası ve Parametre Biçimi Ayrımı (`site/archive.js`):** `Parametre biçimi` içindeki *"Metin veya karma"* seçeneği **`Tek kelime`** ve **`Karma metin`** olarak ikiye bölündü; ayrıca **Teknik bilgiler** altına dinamik pasifleştirmeli **`Üretim masası`** (`crafting`: `Tümü / Evet / Hayır`) boolean filtresi eklendi (`/^[a-z]+\d{2}[a-z]?$/i` veya `ccreator`, `crackable` hariç).
- **Genişletilmiş SWF Meta Verileri (9 Alanlı Tarama + Arşiv & Detay):**
  1. `build_swf_states.py` (`ENTRY_LEN = 9`): Tek indirmede `[main_states, trans_states, anim_bits, directions, visual_bits, layer_count, max_frames, tags, swf_kb]` çıkarıyor (`VIS_SHADOW=1`, `VIS_GLOW=2`, `VIS_ALPHA=4`, `VIS_COLOR=8`). `14.175` SWF sıfır hatayla tarandı (`state/furnistatedata.json`, `815 KB`). Eski 3 elemanlı kayıtlar bir kez yükseltilir; güncel 9 elemanlı kayıtlar tekrar indirilmez.
  2. `build_archive.py`: `columns`'a `dircount dirs layercount maxframes tags swfkb`, `flags`'a `hasshadow hasglow hasalpha hascolor` eklendi (eski 3 elemanlı girdilerle geriye uyumlu).
  3. `site/common.js`, `site/archive.html`, `site/archive.js`: Yeni **`Katmanlar ve efektler`** grubu (`sparkles` ikonuyla) eklendi; `dircount`/`dirs` (`Boyut ve görünüm`), `maxframes` (`Durumlar ve animasyon`), `layercount`/`tags`/`hasshadow`/`hasglow`/`hasalpha`/`hascolor` (`Katmanlar ve efektler`), `swfkb` (`Teknik bilgiler`) bağlandı. `multiFacets = ['states','dirs','tags']`, arşiv önbellek öneki `6-`.
  4. `site/imager.js` & `site/imager.html` (`v=swf13`): Detay popup'ına **`SWF ve katmanlar`** grubu eklendi (`archive.js` `updateProps({...r, ...raw}, true)` ile veriyi korur).
- **Hatalı Yön ID Temizliği & Özel Katman Kontrolleri (`swf-viewer.js?v=27`, `IDB_VERSION = 8`, `imager.html`, `imager.js?v=swf14`, `archive.js?v=swf18`):**
  1. `build_swf_states.py` ve `state/furnistatedata.json`: Sadece `0–7` arası geçerli yön ID'leri kabul edildi; Sulake XML hatalı 36 kayıt (`32`/`64`) yeniden tarama yapmadan temizlenip `site/archive/{TR,COM,Sandbox}.json` yeniden üretildi.
  2. `site/swf-viewer.js` (`v27`, `IDB_VERSION = 8`), `site/imager.html`, `site/imager.js` (`v=swf14`): Detay sahnesinin sağ üstüne yalnızca özel katmanlı mobilerde çıkan tek bir küçük kare `#swfExtraBtn` ve yüzen mobil uyumlu `#swfExtraPanel` eklendi: **`COLOR1`/`COLOR2`** (resmi Habbo grup paleti 18×9 / 18×6 + sıfırla), **`BADGE`** (doğrudan `images.habbo.com/c_images/album1584/` CDN'inden CORS ile çekiliyor; küçük harf yazıldığında büyük harf yedekli; rozet yokken yer tutucu kare gizlenir; başarı/hedef heykellerinde `state === 2` dışında gizlenir; `<layer x="..." y="..."/>` üzerinden 40×40 kutuda ortalanır ve ters yöne dönünce rozet görseli düz kalarak X konumu aynalanır), **`wired_emblem`** ("W" amblemi göster/gizle) ve **`*_sprite`** sayı/süre seçici (`hundreds_sprite`/`tens_sprite`/`ones_sprite` için 0–9 sayı; `ten_minutes_sprite`/`minutes_sprite`/`ten_seconds_sprite`/`seconds_sprite` için 0–9 `dk:sn` süre + sıfırla; `buildScene` içinde `opts.tagFrames` ile tek kare sabitleme). `BADGE` dalındaki `fxOff`/`fyOff`/`dirOffX`/`dirOffY` TDZ hatası ofset hesapları öne alınarak düzeltildi.
- **Filtre Paneli Kaydırma Rahatlatması (`site/archive.css`):** `#filters{padding-bottom:42dvh}` eklendi.
- **Havai Fişek Parçacık Motoru (`swf-viewer.js?v=31`, `imager.html`, `archive.html`, `archive.js?v=swf22`):** SWF içindeki `<particlesystems>` ayarlarını okuyup oynatan hafif bir `createParticleRunner` eklendi (`sphere`, `plane` izometrik halka, `cone` geniş yayılma, `is_emitter` alt kıvılcımlar, `fuse_time` roket fırlaması ve `blend < 1` kuyruk izi). Yalnızca parçacık sistemli mobilerin ateşleme durumunda çalışır.
- **6 Özellik Paketi + UI İnce Ayarları (Yerel Demo, henüz commitlenmedi):**
  1. **Otel farkı (`Oteller`) kaldırıldı:** Çoğu mobi tüm otellerde aynı olduğundan kullanıcı isteğiyle `build_archive.py`, `archive.js` (`archVer = '8-'`), `imager.js` ve `imager.html`'den geri alındı.
  2. **Aynı seri / aynı revizyon mobileri (`archive.js`, `imager.js?v=swf16`, `imager.html`):** Detay popup'ı altında **`Aynı seri | Aynı revizyon`** sekmeli yatay kaydırılabilir mini kart şeridi (`#related`, sabit eşit kart genişliği `108px` / mobilde `92px`, uzun isimler `…` ile kesilir, alt boşluk daraltıldı).
  3. **Kolaj PNG indirici (`swf-viewer.js?v=34`):** Ekstra buton olmadan mevcut `#swfDlMenu` içine **`Tüm yönler kolaj`** ve **`Tüm durumlar kolaj`** (maks. 24) eklendi (`exportCollageBlob`).
  4. **3 durumlu filtre kutucukları (`archive.js`, `archive.css`):** Tüm çoklu filtre kutucukları `Boş → ✓ (Dahil) → ✕ (Hariç, !value) → Boş` döngüsünde çalışır (`e.preventDefault()` kaldırılarak 1. tıklama bug'ı düzeltildi; `✓` ve `✕` ikonları ortalı inline SVG ile çiziliyor); aktif hariç çipleri kırmızı `.chip-ex` olarak ayrılır.
  5. **Gelişmiş arama kalıpları (`archive.js`, `archive.html`, `texts.html`):** `#` (tek rakam), `?` (tek karakter), `%` (arada herhangi yazı), `^` / `$` (başlangıç/bitiş), `kod:` / `ad:` (`metin:`) eklendi; `*` karakteri düz kalır ve `?` ipucu balonları güncellendi.
  6. **Metin Gezgini TR ↔ COM karşılaştırma (`texts.html`):** Tek bir `#compare` seçicisiyle `Tek otel`, `TR ↔ COM yan yana` ve `TR'de eksik (COM'da var)` modları eklendi (mobil `<=620px`'de alt alta `TR`/`COM` etiketli).
  7. **SWF tüm katmanları aç/kapa (`swf-viewer.js?v=34`, `imager.html`):** `#swfExtraBtn` / `#swfExtraPanel` içinde `Ayarlar | Katmanlar` sekmesiyle 2+ katmanlı mobilerde tüm katmanlar tek tek gizlenip açılabilir (`hiddenLayers`, PNG/APNG indirme ve kopyalamaya yansır). İlgili durum/yönde çizilmeyen katmanlar `.is-inactive` ile soluklaşır, son kalan aktif katmanın kutucuğu kilitlenir ve iç çift kaydırma çubuğu kaldırılıp tüm kaydırma çubukları modern oksuz ince stile geçirildi.
- **COLOR2 Varsayılanı, THUMBNAIL / branded_image Görsel Yükleme & Renk Varyantları (Yerel Demo, henüz commitlenmedi):**
  1. `site/swf-viewer.js` (`v35`, `IDB_VERSION = 9`): `COLOR2` etiketli grup mobileri varsayılan olarak koyu antrasit (`#383838`) boyanır; kullanıcı paletten renk seçince normal değişir.
  2. `site/swf-viewer.js` (`v35`), `site/imager.html`: `THUMBNAIL` (15 mobi) ve `branded_image` (4 mobi) katmanları için `#swfExtraPanel` içine **`Görsel seç`** (cihazdan resim yükleme) eklendi; `renderCustomLayerSprite` yer tutucunun eğimini algılayıp TV/çerçevelerde otomatik izometrik eğme + `destination-in` maskeleme yapar, reklam panolarında düz çizer.
  3. `site/archive.js`, `site/imager.js` (`v=swf17`): `#related` şeridine aynı temel kodu (`classname.split('*')[0]`) paylaşan mobiler için ilk sekme olarak **`Renkler (N)`** eklendi.

## Doğrulama Özeti
- `node --check`: `common.js`, `app.js`, `archive.js` hatasız (`exit 0`).
- Statik kontrol: `class="dark"` (html), `☼`, `⊞`, `☰`, `--sub:var(--soft)` kalmadı; 4 sayfada da literal `"common.css"` ve `"common.js"` mevcut.
- Tarayıcı kontrolü (`site/` doğrudan `http://127.0.0.1:8036/` üzerinden):
  - Masaüstü (`1280px` / `1440px`) ve mobil (`390px`) görünümlerde 4 sayfanın üst şeridi birebir aynı hizada (`.topbar-in` masaüstünde `64px`, mobilde tek satır `56px`).
  - Açık/koyu tema geçişi sayfalar arası korunuyor; `lobby.html` içindeki Habbo önizlemesi temadan etkilenmiyor.
  - `TR | COM | SB` geçişi tüm sayfalarda içeriği yeniliyor (not: `lobby.html`'de mevcut tasarımda olduğu gibi adres çubuğuna `?hotel=` yazılmıyor, sadece üst menü linkleri güncelleniyor).
  - Mobil `.pages-toggle` menüsü (`#pageMenu`) 4 sayfayı ikon + adla açıyor ve dışarı tıklayınca kapanıyor.
  - `archive.html` arama ikonları, 7 filtre grubu ikonu, `#sortBtn`, `#grid`/`#list`, `#mobile` ve `#detail` (`imager.html`) popup'ı çalışıyor; `state-pill` ve `swfZoom` nötr kayan kutu stilinde.

## Kapsam Dışı Bırakılanlar
- `swf-viewer.js` içi ikonlar (zaten aynı çizgi tarzında), `art.js` küçük simgeleri, arşiv sayfa numarası `‹ ›`, `texts.html` dış bağlantı `↗` oku, diğer mobil kırılım noktalarının birleştirilmesi.
- `samples/preview.py` eski `samples/v2/` klasörünü sunar; yerel kontrol için doğrudan `site/` klasörü (ör. `python -m http.server 8036 --directory site --bind 127.0.0.1`) kullanılabilir.
