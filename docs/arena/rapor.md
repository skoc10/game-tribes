# Dört Halk Arenası — Denge Değerlendirmesi

Dört halk aynı maçta, her biri **ayrı bir haiku agent'ın yazdığı stratejiyle** oynatıldı. Agent'lar birimleri tek tek yönetmedi; yapay zekânın izleyeceği stratejiyi yazdı ([biçim](../arena.md)), sonuçları görüp iki kez düzeltti. Her tur yeni tohumlarda üç dizi (80'er maç) oynandı: halklar kendi stratejileriyle, stratejiler halklar arasında döndürülerek ve hepsi aynı yerleşik yapay zekâyla. Toplam 720 maç, ardından aynı tohumlarda 5 deneme dizisi (1.200 maç). Seviye Komutan; dört oyunculu maçta beklenen pay %25.

## Sonuç

**Sancaklılar fazla güçlüydü ve nedeni Sancak Kervanı'ydı; pakt başına gelir 12'den 6'ya indirildi.** Yaprakdiller ve Taşocaklılar zayıf görünüyordu, ama bu büyük ölçüde Sancaklılar'ın baskınlığının yansımasıydı. Asıl yapısal sorun başka: stratejiyi kim yazarsa yazsın oyun "herkesle pakt yap, Harabe'ye yürü" planına çöküyor ve fetih ortadan kalkıyor.

## Üç turun toplamı

Halk başına 240 maç; ± değeri %95 güven aralığıdır.

| Halk | Kendi stratejisiyle | Stratejiler döndürülünce | Hepsi yerleşik yapay zekâyla | İlk elenen (yerleşik) |
|---|---|---|---|---|
| Sancaklılar | %54 ±6 | %38 ±6 | %39 ±6 | %8 |
| Külboyları | %12 ±4 | %28 ±6 | %36 ±6 | %2 |
| Taşocaklılar | %20 ±5 | %19 ±5 | %15 ±4 | %32 |
| Yaprakdiller | %12 ±4 | %15 ±4 | %10 ±4 | %1 |

"Döndürülünce" sütunu halkın payıdır: her strateji her halkı eşit sayıda oynadığı için oyuncunun etkisi ortalamada silinir.

## Stratejiler nasıl değişti

| Tur | Sancaklılar | Külboyları | Yaprakdiller | Taşocaklılar | Harabe / Fetih (ilk iki dizi) |
|---|---|---|---|---|---|
| 1 | Tüccar, herkesle pakt | Yayılmacı, piyade | Yayılmacı, okçu | Tüccar, savunma | 132 / 26 |
| 2 | aynı | **Tüccar, herkesle pakt** | Yayılmacı, daha çok okçu | Tüccar, **herkesle pakt** | 157 / 2 |
| 3 | aynı, daha çok piyade | aynı | **Tüccar, herkesle pakt** | aynı | 160 / 0 |

Dört yazar birbirinden habersiz aynı plana vardı. Üçüncü turda 160 maçın tamamı Harabe ile bitti ve kimse elenmedi. Yerleşik yapay zekâda fetih hâlâ var (üç turda 141 Harabe, 96 fetih), çünkü yerleşik Yayılmacı pakt yapmaz.

## Bulgular

### 1. Sancak Kervanı pakt sayısıyla ölçekleniyordu

Üçüncü turda dört strateji neredeyse aynıydı ve stratejilerin payı eşitlendi (%23–28). Halkların payı ise eşitlenmedi: Sancaklılar %51. Herkes herkesle pakt yapınca Sancaklılar üç pakttan birden kristal alıyor (dakikada 36), bu da süvari ağırlıklı bir orduyu besliyor.

Aynı tohumlarda (23000–23079), son tur stratejileriyle, yalnızca kervan geliri değiştirilerek:

| Pakt başına kristal/dk | Sancaklılar | Külboyları | Taşocaklılar | Yaprakdiller |
|---|---|---|---|---|
| 12 (eski) | %54 | %26 | %11 | %9 |
| 6 (**yeni**) | %36 | %25 | %20 | %19 |
| 4 | %31 | %23 | %26 | %20 |
| 0 | %14 | %25 | %23 | %39 |

(Stratejiler döndürülerek; 80'er maç, ± yaklaşık 10 puan.) Kervan tamamen kapanınca Sancaklılar en zayıf halk oluyor: halkın gücü neredeyse yalnızca bu mekanikten geliyor. 4 değeri dört oyunculu maçta daha düz bir dağılım verdi; 6 seçildi, çünkü oyunun asıl oynandığı üç oyunculu maçta en fazla iki pakt olur ve 6 orada eski tek paktın gelirine denk gelir. **Seçilen değer ölçüldüğü tohumlarda seçildi; ayrı tohumlarda doğrulanmadı.**

### 2. Yaprakdiller ve Taşocaklılar'ın zayıflığı büyük ölçüde yansımaydı

Kervan 0–6 arasındayken ikisi de %19–39 aralığına çıkıyor. Kendi cezalarını hafifletmek (Yaprakdiller birim canı −%10 → 0, Taşocaklılar hız −%10 → −%5) kervan 12 iken hiçbir şey değiştirmedi (Yaprakdiller %9 → %11, Taşocaklılar %11 → %6; gürültü içinde).

Yerleşik yapay zekâyla ise Yaprakdiller kervan ne olursa olsun %13–15'te kalıyor. Yani zayıflığın bir kısmı gerçek, bir kısmı yerleşik yapay zekânın bu halkı iyi oynayamamasından: okçu ağırlıklı ordu kurmuyor. Yazarı okçu ağırlıklı Yayılmacı oynadığında strateji birinci turun en çok kazananıydı (%38, 18'i fetihle).

Taşocaklılar yerleşik yapay zekâyla maçların %32'sinde ilk elenen. Yazarı herkesle pakt yapınca bu %57'den %3'e düştü: halk, saldırıya uğramadığı sürece idare ediyor; yavaş birimleri üssüne zamanında dönemiyor.

### 3. Külboyları yaklaşık adil

%28 (döndürülerek) ve %36 (yerleşik). Birinci turdaki %5 stratejidendi: erken ve düşük üstünlükle (1,25) saldıran Yayılmacı. Yazarının gözlemi yerinde: ganimet ve ucuz birimler Harabe yarışında işe yarıyor, kırılgan binalar ve pahalı geliştirmeler orada pek bedel ödetmiyor.

### 4. Harabe tek kazanma yolu oluyor

Pakt bedava bir sigorta: saldırıya uğramazsın, karşılığında hiçbir şey vermezsin. Herkes herkesle pakt yapınca üsse yürümek olanaksızlaşıyor ve geriye yalnızca Harabe kalıyor. Külboyları'nın yazarı bunu kendi sözleriyle söyledi: sonucu oyun değil, Harabe'ye ilk varan belirliyor.

Bu bir sayı ayarıyla düzelmez; paktın bir bedeli ya da sınırı olmalı. Bu değerlendirmeden sonra eklenen **Askeri İttifak** (en fazla bir müttefik, yardım yükümlülüğü) bu yönde bir adım; arena onunla yeniden oynatılmadı. Ayrıca düşünülebilecekler: aynı anda en fazla bir ya da iki pakt; Harabe sahibiyle pakt yapılamaması kuralının (bugün yalnızca yapay zekânın kabulünde var) herkes için geçerli olması.

## Yazarların kendi hükümleri

| Halk | Hüküm | Önerdiği tek değişiklik | Deneme ne gösterdi |
|---|---|---|---|
| Sancaklılar | Adil ya da biraz güçlü | Kristal toplama cezasını kaldır | Tersine: halk fazla güçlüydü |
| Külboyları | Adil | Harabe kuralını değiştir | Bulgu 4 ile aynı yönde |
| Taşocaklılar | Biraz zayıf ya da adil | Hız cezası %10 → %5 | Tek başına etkisi görülmedi |
| Yaprakdiller | Fazla zayıf | Birim canı cezasını kaldır | Tek başına etkisi görülmedi |

## Bu çalışmanın sınırları

- **Stratejiler düğme ayarıdır.** Yazarlar ne zaman, kime, hangi orduyla gidileceğini seçti; askerleri yönetmedi. Elle oynayan bir insanın yapacağı şeyler (pusu, geri çekilme, hedef seçme) yok.
- **Yapay zekâ ihanet etmez.** "Herkesle pakt" planını cezalandıracak tek şey ihanet; bir insan bunu yapabilir.
- **Dört yazar aynı modeldi** ve aynı sonuç tablosunu gördü; aynı plana varmaları kısmen bundan olabilir.
- **Dört oyunculu harita** üç oyunculu kadar sınanmadı; kamplar birbirine yakın.
- **Seviye Komutan'dı.** Çırak ve Kâşif ölçülmedi.
- Kervan değeri dışında hiçbir denge değeri değiştirilmedi. Yeni değerle üç oyunculu maçlar yeniden ölçülmedi.

## Dosyalar

- Stratejiler: [tur1.json](tur1.json), [tur2.json](tur2.json), [tur3.json](tur3.json)
- Sonuçlar: [tur1](tur1-sonuc.md), [tur2](tur2-sonuc.md), [tur3](tur3-sonuc.md)
- Denemeler: [taban](deneme-taban.md), [kervan 0](deneme-kervan0.md), [kervan 4](deneme-kervan4.md), [kervan 6](deneme-kervan6.md), [Yaprakdiller ve Taşocaklılar cezaları](deneme-yaprak-tasocak.md)
