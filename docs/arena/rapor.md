# Dört Halk Arenası — Denge Değerlendirmesi

Dört halk aynı maçta, her biri **ayrı bir haiku agent'ın yazdığı stratejiyle** oynatıldı. Agent'lar birimleri tek tek yönetmedi; yapay zekânın izleyeceği stratejiyi yazdı ([biçim](../arena.md)), sonuçları görüp iki kez düzeltti.

Bu belge ikinci sürümdür. İlk ölçümde oturma düzeni sabitti (her maçta aynı halklar komşuydu) ve oyunun asıl oynandığı üç oyunculu düzen ölçülmemişti; bağımsız inceleme ikisini de yakaladı. Betik düzeltildi (komşuluk, liste sırası ve köşe her maçta rastgele), üç tur ve denemeler baştan oynatıldı, üç oyunculu düzen ayrıca ölçüldü. Agent'lar stratejilerini ilk ölçümün sonuçlarına bakarak düzeltmişti; stratejiler aynı kaldı, sayılar yenidir. Aşağıdaki sayılar yalnızca yeni ölçümdendir: 2.688 arena maçı (7 çalıştırma × 4 dizi × 96) ve 960 üç oyunculu maç. Seviye Komutan.

## Sonuç

1. **Yerleşik yapay zekâda Sancaklılar fazla güçlü ve bunun nedeni kervan değil, Tüccar oyun tarzı.** Kervan geliri ne olursa olsun sonuç değişmiyor.
2. **Kervan yalnızca herkes herkesle pakt yaptığında belirleyici.** O düzende Sancaklılar'ı %57–66'ya taşıyor. Pakt başına gelir 12'den 6'ya indirildi; oyundaki varsayılan düzende ölçülebilir etkisi yok.
3. **Yerleşik yapay zekâ Yaprakdiller'i oynayamıyor** (%5–10). Aynı halk agent stratejileriyle %18–29 alıyor.
4. **Taşocaklılar yerleşik yapay zekâyla en sık ilk elenen halk** (%27–37); oturma düzeninden bağımsız.
5. **Oyun "herkesle pakt yap, Harabe'ye yürü" planına çöküyor.** Dört yazar birbirinden habersiz aynı plana vardı; o düzende fetih hiç görülmüyor.

## Dört oyunculu arena

Beklenen pay %25. Parantez içi %95 güven aralığıdır. Agent stratejili sütunlar üç turun toplamıdır (halk başına 288 maç) ve üç ayrı strateji takımını birlikte ortalar; yerleşik yapay zekâ sütunları dört çalıştırmanın toplamıdır (384 maç, kervan 12).

| Halk | Kendi stratejisiyle | Stratejiler rastgele dağıtılınca | Yerleşik, rastgele kişilik | Yerleşik, oyundaki kişilikler | İlk elenen (oyundaki kişilikler) |
|---|---|---|---|---|---|
| Sancaklılar | %51 (45–56) | %42 (36–48) | %34 (30–39) | %49 (45–54) | %5 |
| Külboyları | %17 (13–21) | %25 (20–30) | %35 (30–40) | %24 (20–29) | %2 |
| Taşocaklılar | %20 (16–25) | %15 (12–20) | %19 (15–23) | %20 (17–25) | %37 |
| Yaprakdiller | %13 (9–17) | %18 (14–23) | %10 (7–13) | %5 (3–8) | %3 |

"Stratejiler rastgele dağıtılınca" sütunu halkın payına en yakın olandır: her strateji her halkı yaklaşık eşit sayıda oynar. "Oyundaki kişilikler": Sancaklılar ve Taşocaklılar Tüccar, Külboyları ve Yaprakdiller Yayılmacı.

### Tur tur

Halkın payı (stratejiler rastgele dağıtılarak, 96 maç; aralık yaklaşık ±10 puan) ve aynı dizide Harabe / fetih sayısı:

| Tur | Stratejiler | Sancaklılar | Külboyları | Taşocaklılar | Yaprakdiller | Harabe / Fetih |
|---|---|---|---|---|---|---|
| 1 | iki Tüccar, iki Yayılmacı; biri herkesle pakt | %26 | %30 | %20 | %24 | 85 / 11 |
| 2 | üç Tüccar; üçü herkesle pakt | %34 | %23 | %23 | %20 | 95 / 1 |
| 3 | dört Tüccar; hepsi herkesle pakt | %66 | %21 | %3 | %10 | 96 / 0 |

Birinci turda halklar dengeli (%20–30). Sancaklılar'ın payı, pakt yapan oyuncu sayısıyla birlikte artıyor.

## Üç oyunculu düzen

Oyunun oynandığı düzen: üç koltuk, yerleşik yapay zekâ ([ham çıktı](uc-oyunculu.md)). Her diziliş 120 maç.

| Diziliş | Sancaklılar (kervan 12 → 6) | Külboyları | Üçüncü halk | Harabe ile biten |
|---|---|---|---|---|
| Sancaklılar T, Külboyları Y, Taşocaklılar T | %76 → %69 | %9 → %10 | %15 → %21 | %96 |
| Taşocaklılar T, Külboyları Y, Sancaklılar T | %68 → %77 | %8 → %5 | %24 → %18 | %97 |
| Sancaklılar T, Külboyları Y, Yaprakdiller Y | %42 → %42 | %36 → %36 | %23 → %23 | %44 |
| Sancaklılar T, Yaprakdiller Y, Külboyları Y | %38 → %38 | %37 → %37 | %25 → %25 | %44 |

Tek Tüccar'lı dizilişlerde sonuç kervan değerinden bağımsız ve birebir aynı: Yayılmacı pakt yapmadığı için kervan hiç çalışmıyor. İki Tüccar'lı dizilişlerde Sancaklılar %70 civarında ve kervanla değişmiyor (iki ölçüm ters yönde oynadı; fark gürültü).

## Bulgular

### 1. Sancaklılar'ın yerleşik yapay zekâdaki üstünlüğü Tüccar oyun tarzından

Oyundaki kişiliklerle dört oyunculu arenada Sancaklılar kervan 12'de %57, 6'da %54, 4'te %42, 0'da %50 aldı (96'şar maç, aynı tohumlar): kervanla ilişkili bir düşüş yok. Üç oyunculu ölçüm aynısını söylüyor. İki Tüccar aynı maçta olunca birbirleriyle pakt yapıp Harabe'ye yürüyor; maçların %96'sı Harabe ile bitiyor ve yarışı Sancaklılar kazanıyor. Yayılmacı Külboyları bu dizilişte %5–10'da kalıyor.

Sancaklılar'ın Taşocaklılar'ı Harabe yarışında neden yendiği ölçülmedi. Adaylar: Taşocaklılar'ın −%10 hızı, Sancaklılar'ın çiftlik bonusu, ucuz süvari. Bu bir sonraki ölçümün konusu; bu çalışmada değer değiştirilmedi.

Oyuncu açısından: Sancaklılar'ı seçen oyuncunun karşısına Taşocaklılar (Tüccar) ve Külboyları (Yayılmacı) çıkar, yani yukarıdaki ilk diziliş. Başka bir halkı seçen oyuncunun karşısındaki Tüccar Sancaklılar olur.

### 2. Kervan, pakt sayısıyla ölçekleniyor

Son tur stratejileriyle (dördü de herkesle pakt), aynı tohumlarda, yalnızca kervan değiştirilerek; stratejiler rastgele dağıtılarak, 96'şar maç:

| Pakt başına kristal/dk | Sancaklılar | Külboyları | Taşocaklılar | Yaprakdiller |
|---|---|---|---|---|
| 12 (eski) | %57 | %22 | %8 | %12 |
| 6 (**yeni**) | %30 | %30 | %10 | %29 |
| 4 | %20 | %27 | %28 | %25 |
| 0 | %19 | %36 | %14 | %31 |

12 ile 0 arasındaki fark gürültünün çok dışında; 6 ile 4 birbirinden ayırt edilemiyor (aralıklar ±10 puan). 6 seçildi, çünkü üç oyunculu maçta en fazla iki pakt olur ve 6 orada eski tek paktın gelirine denk gelir; bu bir ölçüm değil, hesap. **Değer ölçüldüğü tohumlarda seçildi ve ayrı tohumlarda doğrulanmadı.** Bu düzen (herkesin herkesle paktı) yerleşik yapay zekâyla oluşmaz; bir insan oyuncunun ya da ileride daha pakt düşkünü bir yapay zekânın yapabileceği şeydir. Değişikliğin bedeli: Sancaklılar'ı seçip pakt yapan oyuncunun kervan geliri yarıya indi.

### 3. Yaprakdiller: halk değil, onu oynayan yapay zekâ zayıf

Yerleşik yapay zekâyla %10 (rastgele kişilik) ve %5 (oyundaki kişilik, Yayılmacı); üç oyunculu düzende %23–25. Agent stratejileriyle halkın payı %18, kervan 6 ve altında %25–31. Hangi strateji alanının farkı yarattığı ayrıştırılmadı; adaylar okçu ağırlıklı karışım, daha çok köylü ve pakt. İlk sürümde denenen "birim canı cezasını kaldır" yeni düzenle yeniden ölçülmedi.

### 4. Taşocaklılar erken eleniyor

Yerleşik yapay zekâyla ilk elenen halk: rastgele kişilikte %27, oyundaki kişilikte %37 (diğer halklar %2–6). Oturma düzeni rastgeleyken de böyle, yani komşuluktan değil. Yazarı herkesle pakt yapınca kendi stratejisiyle ilk elenme %45'ten %1'e düştü. Herkesin pakt yaptığı son turda ise halkın payı %3–10: saldırıya uğramıyor ama Harabe yarışını kaybediyor.

### 5. Külboyları yaklaşık adil

%25 (stratejiler dağıtılınca), %35 (yerleşik, rastgele kişilik). İki Tüccar'ın arasında kaldığında düşüyor (bulgu 1).

### 6. Harabe tek kazanma yolu oluyor

Pakt bedava bir sigorta: saldırıya uğramazsın, karşılığında hiçbir şey vermezsin. Üçüncü turda iki agent dizisinin 192 maçının tamamı Harabe ile bitti ve kimse elenmedi. Yerleşik yapay zekâda fetih yaşıyor (rastgele kişilikte 82 fetih, 293 Harabe), çünkü yerleşik Yayılmacı pakt yapmaz.

Bu bir sayı ayarıyla düzelmez; paktın bir bedeli ya da sınırı olmalı. Bu değerlendirmeden sonra eklenen **Askeri İttifak** (en fazla bir müttefik, yardım yükümlülüğü) bu yönde bir adım; arena onunla yeniden oynatılmadı. Düşünülebilecek başka kurallar: aynı anda en fazla bir ya da iki pakt; Harabe sahibiyle pakt yapılamaması (bugün yalnızca yapay zekânın kabulünde var).

## Sonradan: iki sorunu düzeltme denemesi

Bu rapordan sonra bulgu 1 ve 3 için iki yapay zekâ değişikliği denendi ve `scripts/lineup.ts` ile ölçüldü (100'er maç, tohum 32000). **İkisi de ölçülebilir bir iyileşme vermedi ve geri alındı:**

| Değişiklik | Beklenen | Ölçülen |
|---|---|---|
| Komşuları kendi aralarında pakt yapmışken paktsız kalan Yayılmacı pakt arasın (gerekirse hediyeyle) | İki Tüccar'ın arasındaki Yayılmacı toparlansın | İki Tüccar'lı dizilişte Külboyları %5 → %4; dört oyunculuda %23 → %13 (daha kötü) |
| Yerleşik yapay zekâ Yaprakdiller'le okçu ağırlıklı ordu kursun (1:2:1) | Yaprakdiller toparlansın | Üç oyunculuda %17 → %21, dört oyunculuda %2 → %5; ikisi de gürültü içinde |

Bulgu 1'in nedeni ise ayrıştırıldı. Taşocaklılar'ın hız cezasını ya da Sancaklılar'ın çiftlik bonusunu kaldırmak iki Tüccar'lı dizilişi değiştirmedi (Sancaklılar %58–65, 100'er maç). Askeri İttifak eklendikten sonra o dizilişte asıl olan şuydu: iki Tüccar yapay zekâ hemen müttefik oluyor, birlikte Harabe'ye yürüyor ve maç 14. dakikada ortak zaferle bitiyordu (100 maçın 99'u); betik yalnızca Harabe sahibini kazanan saydığı için bu tek halkın üstünlüğü gibi görünüyordu.

Bunun için kalıcı bir değişiklik yapıldı: **iki yapay zekâ arasında ittifak yalnızca ikisinden biri üçüncü bir halkla savaştaysa kurulur.** Etkisi sınırlı: ortak zafer 99'dan 71'e indi, maç 14'ten 18 dakikaya uzadı, Yayılmacı Külboyları %2'den %5'e çıktı (önceki ve sonraki ölçüm farklı tohumlarda). Yayılmacı Tüccar'lardan birine saldırdığı an ittifak kuruluyor ve ikiye karşı bir kalıyor. İki Tüccar'ın olduğu diziliş oyunda kendiliğinden oluşmaz (oyuncunun karşısına her zaman bir Tüccar ve bir Yayılmacı çıkar); oluşan şey, oyuncunun Tüccar'la müttefik olup Yayılmacı'yı ikiye karşı bir bırakmasıdır.

Tek Tüccar'lı üç oyunculu diziliş (Sancaklılar T, Külboyları Y, Yaprakdiller Y) ittifakla birlikte: %47 / %36 / %17, ortak zafer yok. Dört oyunculu düzen son haliyle (iki deneme de geri alınmış) ayrıca ölçülmedi.

Açık kalanlar: iki Tüccar arasında kalan Yayılmacı (%5); Yaprakdiller yerleşik yapay zekâsı dört oyunculu düzende (%2–10); Taşocaklılar'ın erken elenmesi.

## Yazarların kendi hükümleri

İlk ölçümün sonuçlarına bakarak yazıldı.

| Halk | Hüküm | Önerdiği tek değişiklik |
|---|---|---|
| Sancaklılar | Adil ya da biraz güçlü | Kristal toplama cezasını kaldır |
| Külboyları | Adil | Harabe kuralını değiştir: sonucu oraya ilk varan belirliyor |
| Taşocaklılar | Biraz zayıf ya da adil | Hız cezası %10 → %5 |
| Yaprakdiller | Fazla zayıf | Birim canı cezasını kaldır |

## Bu çalışmanın sınırları

- **Stratejiler düğme ayarıdır.** Yazarlar ne zaman, kime, hangi orduyla gidileceğini seçti; askerleri yönetmedi.
- **Yapay zekâ ihanet etmez.** "Herkesle pakt" planını cezalandıracak tek şey ihanet; bir insan bunu yapabilir.
- **Dört yazar aynı modeldi** ve aynı sonuç tablosunu gördü; aynı plana varmaları kısmen bundan olabilir. Gördükleri tablo sabit oturma düzenli ilk ölçümdendi.
- **`pacts: always`** bu çalışmayla eklenen bir strateji alanıdır: Güvenilirlik eşiğini atlar ve Yayılmacı'ya pakt teklif ettirir. Oyundaki yapay zekâ bunu kullanmaz.
- **Oyuncu kimliği (liste sırası) nötr değil.** İnceleme, aynı tohum ve aynı köşelerde yalnızca liste sırası değişince üç maçtan ikisinin kazananının değiştiğini gördü. Sıra artık rastgele çekiliyor; yanlılığın büyüklüğü ölçülmedi.
- **"İlk elenen"** Ana Merkez'ini en erken kaybeden demektir, oyundan çıkarılma anı değil.
- **Toplam sütunlarındaki aralıklar** üç farklı strateji takımını birlikte ortalar; tek bir düzenin aralığı gibi okunmamalı.
- Seviye Komutan'dı; Çırak ve Kâşif ölçülmedi. Askeri İttifak bu ölçümlerde yoktu.

## Dosyalar

- Stratejiler: [tur1.json](tur1.json), [tur2.json](tur2.json), [tur3.json](tur3.json)
- Sonuçlar (kervan 12): [tur1](tur1-sonuc.md), [tur2](tur2-sonuc.md), [tur3](tur3-sonuc.md)
- Kervan denemeleri (tur 3 stratejileri, tohum 24000): [12](deneme-kervan12.md), [6](deneme-kervan6.md), [4](deneme-kervan4.md), [0](deneme-kervan0.md)
- [Üç oyunculu ölçüm](uc-oyunculu.md)

Sonuç dosyaları kervan değeri değişmeden önce üretildi; yeniden üretmek için `ARENA_SET="diplomacy.caravanPerMinute=12"` gerekir (her dosyanın başında yazar).
