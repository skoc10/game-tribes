# Dört Halk Arenası

Dört halkın aynı maçta, her biri **farklı bir yazarın stratejisiyle** oynadığı ekransız deneme düzeni. Amaç, tek bir yerleşik yapay zekânın alışkanlıklarına bağlı kalmadan dengeye bakmaktır: bir halk yalnızca yerleşik yapay zekâ onu iyi oynadığı için mi kazanıyor, yoksa kim oynarsa oynasın mı?

```bash
npx tsx scripts/arena.ts stratejiler.json [maç=96] [tohum=20000] [çıktı.json]
```

## Strateji dosyası

Her halk için bir kayıt: kişilik ve yerleşik yapay zekânın alışkanlıklarını değiştiren alanlar. Yazılmayan alan yerleşik değerinde kalır.

```json
{
  "sancak": { "author": "…", "personality": "trader", "policy": { "villagers": 22, "mix": { "infantry": 1, "archer": 1, "cavalry": 2 } }, "notes": "…" },
  "kul": { "personality": "expander", "policy": {} },
  "yaprak": { "personality": "expander", "policy": {} },
  "tasocak": { "personality": "trader", "policy": {} }
}
```

| Alan | Anlamı | Yerleşik | Sınır |
|---|---|---|---|
| `personality` | `trader`: yalnızca Harabe'ye yürür, kendisine savaş açanla dövüşür, pakt teklif eder. `expander`: gücü yetince bir komşunun üssüne yürür, yetmezse Harabe'ye | halka göre | — |
| `villagers` | Kaç köylüde duracağı | 22 | 5–30 |
| `ageUpVillagers` | Kale Çağı için gereken köylü sayısı | 12 | 5–30 |
| `armyPeace` / `armyWar` | Barışta ve sonrasında tutulan asker sayısı | 6 / 30 | 0–20 / 4–45 |
| `mix` | Hedeflenen sınıf payları | sırayla üçü | 0–10 |
| `counter` | Görünen düşman askerine karşı üstün sınıfı üret | açık | — |
| `attackArmy`, `attackEdge` | Üsse yürümek için gereken asker ve güç üstünlüğü | 10, 1,2 | 3–45, 0,5–3 |
| `relicArmy` | Harabe'ye yürümek için gereken asker | 14 | 3–45 |
| `research` | Demirci geliştirmeleri | açık | — |
| `hunt` | Boşta kamp avla | açık | — |
| `target` | Yayılmacının hedefi: `weakest` ya da `strongest` | weakest | — |
| `pacts` | `never`: teklif etmez, kabul etmez. `always`: herkese teklif eder, kabul eder | kişiliğe göre | — |

Yapay zekânın taktik becerisi (`tactics`) arenada stratejiye bağlı değildir: herkes Komutan'ın becerisiyle oynar. Ayrı ölçmek için `scripts/duel.ts`.

Betik sınır dışı değerleri sınıra çeker, tanımadığı alanları atar.

## Dört dizi

Bir halkın kazanma payı tek başına "halk güçlü" ile "iyi oynanmış" arasındaki farkı göstermez. Bu yüzden:

1. **Kendi stratejisiyle:** her halk kendi yazarının stratejisiyle.
2. **Rastgele dağıtılarak:** her maçta dört strateji dört halka rastgele dağıtılır. Halk tablosu halkın payını, strateji tablosu stratejinin payını verir.
3. **Yerleşik yapay zekâ, rastgele kişilik:** her halka her maçta rastgele Tüccar ya da Yayılmacı. Yalnızca halkların farkı.
4. **Yerleşik yapay zekâ, oyundaki kişilikler:** Sancaklılar ve Taşocaklılar Tüccar, Külboyları ve Yaprakdiller Yayılmacı.

Kimin kimin yanında oturduğu, liste sırası ve başlangıç köşesi her maçta rastgele çekilir (çekiliş tohumdan türetilir, yani yinelenebilir). Dört oyunculu bir maçta beklenen pay %25'tir.

## Sınırlar

- Stratejiler yerleşik yapay zekânın düğmeleridir: yazar ne zaman, nereye, hangi askerle gideceğini seçer; askerleri tek tek yönetmez. Elle oynayan bir insanın yapabileceği pek çok şey (pusu, geri çekilip yeniden toplanma, hedef seçme) burada yoktur.
- Yapay zekâ ihanet etmez; paktı haber vererek bitirir.
- Seviye her zaman Komutan'dır.
