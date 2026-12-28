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
- Mobi Arşivi arama/filtreleme titremesi (flicker) giderildi: `site/swf-viewer.js` (`v16`) `createListLoader` içine 500 öğelik bellek içi LRU `urlCache` eklendi ve `reset()` artık aktif `blob:` URL'lerini iptal etmiyor; `site/archive.js` (`show()`) görünür liste imzası (`lastCardsSig`) değişmediyse kartları yeniden çizmiyor ve önbellekte hazır olan SWF küçük görsellerini senkron uygulayıp küçük `_icon.png` flaşını engelliyor.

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
