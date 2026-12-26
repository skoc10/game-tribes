# game-tribes

**Boylar: Kadim Miras** (çalışma adı) — 10–15 yaş için fantastik Orta Çağ temalı, tek oyunculu, duraklatılabilir gerçek zamanlı strateji oyunu.

Dört halktan birini seç, barış süresinde üssünü kur ve haritayı keşfet; ardından farklı kişiliklere sahip üç yapay zekâ komşunla savaşarak ya da anlaşarak kazan. Oyun; kaynak yönetimi, uzun vadeli planlama, kriz çözme, diplomasi ve neden-sonuç ilişkisi kurma becerilerini ders vermeden, kararların sonucunu göstererek geliştirmeyi amaçlar.

- 4 asimetrik ama eşit güçte halk: Sancaklılar, Yaprakdiller, Taşocaklılar, Külboyları
- 4 çağ, 4 kaynak, savaş üçgeni, seviye atlayan kahramanlar
- Ticaret, saldırmazlık ve ittifak anlaşmaları; ihanetin bedelini belirleyen Güvenilirlik Puanı
- 3 kazanma yolu: Fetih, Kadim Kalıntılar, Büyük Anıt

## Durum

Dijital MVP'nin beş geliştirme adımının ([GDD bölüm 6.4](docs/GDD.md)) kodu yazıldı. Harita simetrisi, koltuk adaleti ve Harabe kuralı düzeltildi; iki halk yapay zekâ maçlarında hedefe yakın, ancak son değerler taze tohumlarda doğrulanmadı ([rapor](docs/denge-raporu.md)); çocuklarla oyun testi yapılmadı. Şu an çalışan: harita, ekonomi, bina ve birim üretimi, savaş üçgeni, savaş sisi, izciyle otomatik keşif, tarafsız kamplar, kahraman seviyesi, Külboyları ganimeti, barış süresi, Kale Çağı, Demirci geliştirmeleri, Kadim Harabe, iki zafer yolu, iki kişilikli yapay zekâ (Tüccar, Yayılmacı), Saldırmazlık Paktı, Güvenilirlik Puanı, ihanet ve koalisyon, "Neden?" günlüğü, Sancak Kervanı, Askeri İttifak, duruşlar, düzenler, planlı harekâtlar, savaş raporları ve Strateji Karnesi.

Komşular da düzen kurar ve harekât yapar: oyuncuyla aynı komutları verir, düzenlerini yalnızca gördükleri rakibe göre seçerler. Bunun maçlara etkisi yapay zekâ maçlarıyla ölçüldü ([rapor](docs/denge-raporu.md)); gerçek oyuncularla denenmedi.

## Oyunu okumak

- **Yaklaştıkça ayrıntı artar.** Harita, binalar ve insanlar 3B'dir. Köylüler taşıdıkları yükle, baltayla ya da çekiçle görülür; binalar iskeleyle kat kat yükselir; her halkın mimarisi, giysisi ve silahı farklıdır.
- **Yabancı birliklerin altındaki halka** niyeti gösterir: savaşta kırmızı ve dişli, pakt ya da ittifakta yeşil ve çift çizgili, anlaşma yokken beyaz ve noktalı. Ağaç ya da bina arkasında kalanlar kendi renklerinde siluet olarak görünür.
- **Diplomasi (T):** her komşunun ruh hâli, İlişki çubuğu, bir teklife şu an ne yanıt vereceği ve ilişkinin neden değiştiği. Paktlar ve savaş ilanları ekranda bir törenle duyurulur; savaşı başlatacak ya da sözünü bozacak emirler önce sorulur.
- **Duruş ve düzen:** askerler seçiliyken Saldır, Savun, Yerini koru; Saf, Kama, Kalkan duvarı, Dağınık. Panel, düzenin kaç askerde etkin olduğunu yazar.
- **Harekât masası (G):** meydan hücumu, kıskaç, akın, kuşatma, savunma hattı ve devriye. Yol haritada çizilir, görülen rakibe göre tahmin ve nedeni yazar, kaç kayıpta dönüleceği baştan seçilir.
- **Savaşlar (B):** süren savaşta kimin neden üstün olduğu ekranın üstünde; rakip bir düzene girmişse o da yazar; biten her savaşın raporunda en çok üç neden ve bir soru.
- **Strateji Karnesi:** maç sonunda kaynak ve ordu grafikleri, dönüm noktaları ve tek bir düşündürücü soru. Not vermez; "aynı haritada yeniden dene" seçeneği vardır.
- **Rehber ve danışman (J):** ilk maç için on adım; danışman emir vermez, soru sorar. Ayarlardan kapatılır.
- **Sesli ve yazılı ikazlar:** üssüne yaklaşan birlikler, savaş ilanı, pakt teklifi, saldırı altındaki bina, barışın bitişi ve Harabe'nin el değiştirmesi üstte belirir ve mini haritada yanıp söner. Efekt, müzik ve sesli okuma ayrı ayrı ayarlanır.
- **Kale Çağı** okçuyu, süvariyi ve Demirci'yi açar. Üst çubuktaki düğme ne eksik olduğunu söyler; kilitli binalar kilit işaretiyle görünür.
- **Üç zorluk:** Çırak (varsayılan), Kâşif, Komutan. Kolay seviyelerde komşular daha yavaş gelişir ve küçük ordu tutar (kaynak hilesi yok, yalnızca ağırdan alırlar), düzenlerini geç değiştirir ve daha az harekât bilir; oyuncunun köylüleri kendiliğinden üretilir ve işe gider. Çırak'ta barış 10 dakikadır.
- **Askeri İttifak:** paktınız olan ve ilişkiniz iyi olan bir komşuyla müttefik olabilirsiniz (en fazla bir müttefik). Saldırıya uğrarsanız müttefikiniz saldırana savaş açar ve ordusunun yarısını yardıma gönderir; o saldırıya uğrarsa sizden de aynısı beklenir. Biriniz kazanırsa ikiniz kazanırsınız.
- **Dört halk** seçilebilir. Yaprakdiller ve Taşocaklılar deneyseldir: özel birimleri ve binaları yoktur, dengeleri ölçülmemiştir.

Fare: sol tık/sürükle seçer, sağ tık emir verir, Shift + sağ tık saldırarak ilerletir, tekerlek yakınlaştırır, orta tuş kamerayı sürükler. Bütün tuşlar oyundaki Ayarlar ekranında yazar. Görüntü ayarı (Hızlı, Dengeli, Güzel) da oradadır; seçilmezse oyun yavaş bilgisayarda kendisi düşürür.

## Çalıştırma

```bash
npm install
npm run dev     # oyunu tarayıcıda açar
npm test        # testler
npm run build   # tip denetimi + üretim derlemesi
npm run simulate  # ekransız yapay zekâ maçları ve kazanma oranları
```

## Yapı

- `src/data/` — birim, bina, halk ve denge değerleri (JSON). Denge ayarı kod değiştirmeden buradan yapılır.
- `src/sim/` — deterministik oyun simülasyonu; görüntüden bağımsızdır ve ekransız çalıştırılabilir.
- `src/gfx/` — Three.js ile 3B çizim: arazi, bina ve insan modelleri (hepsi kodla üretilir, dış dosya yoktur), animasyon, efektler, kamera.
- `src/ui/` — arayüz: üst çubuk, seçim paneli, diplomasi, harekât masası, raporlar, karne, menü.
- `src/game/` — maç döngüsü, girdi, savaş raporları, maç kaydı, rehber, metinler, ses.
- `tests/` — simülasyon, model, rapor ve rehber testleri.
- `scripts/fingerprint.ts` — bir değişikliğin yapay zekâ maçlarını etkileyip etkilemediğini gösterir (önce/sonra çıktısı aynı olmalı).
- `scripts/duel.ts` — yapay zekânın taktik becerisini ölçer: iki ayarı birbirine karşı ya da oyuncunun yerine oynatır.
- `scripts/simulate.ts` — yapay zekâ–yapay zekâ maçlarıyla denge ölçümü.
- `scripts/lineup.ts` — belirli dizilişleri (ör. `"sancak/t kul/e tasocak/t"`) yerleşik yapay zekâyla ölçer; ortak zaferi iki müttefike de yazar.
- `scripts/arena.ts` — dört halkın, farklı yazarların stratejileriyle aynı maçta oynadığı arena.

## Dokümanlar

- [Oyun Tasarım Dokümanı (GDD)](docs/GDD.md)
- [Kâğıt Prototip Kiti](docs/kagit-prototip.md)
- [Denge Raporu (MVP)](docs/denge-raporu.md)
- [Dört Halk Arenası](docs/arena.md) ve [arena denge değerlendirmesi](docs/arena/rapor.md)
