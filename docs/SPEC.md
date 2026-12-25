# Officommand: ne yapacak

Bu belge ürünün **ne yaptığını** anlatır, **nasıl yazılacağını** değil. İçinde kod, dosya düzeni ya da
hazır metin yoktur. Mimari, görünüm ve bütün metinler bu projede baştan tasarlanır.

- Sahibi ve tek telif sahibi: **Jirainumi**. Lisans: MIT, yalnız bu adla.
- Sürüm: **v0.10.0** (SemVer): yeni özellik ortadaki sayıyı, düzeltme son sayıyı artırır. Kod numarayı yalnız
  `package.json` içinden okur; ne zaman ne geldiği `CHANGELOG.md` içindedir.

## 0. Bağımsızlık kuralı

Kod bu projede sıfırdan yazılır, başka projelerden kopyalanmaz. Proje boş bir klasörde başladı.

- Kod, metin, renk, çizim, dosya düzeni ve testler yalnız bu belgeden, resmî belgelerden ve kütüphanelerin kendi
  belgelerinden yola çıkarak yazılır.
- Benzer projelerin koduna bakılmaz.
- npm kütüphaneleri normal bağımlılık olarak kullanılabilir; lisansları MIT, ISC, BSD, Apache-2.0, Zlib ya da
  OFL olmalıdır. Kütüphane kodu projeye kopyalanmaz.
- Derlenmiş sayfaların yanında, içlerine giren her kütüphanenin ve yazı tipinin adı, sürümü ve lisans metni tek bir
  dosyada durur. Metni bulunamayan bir kütüphane varsa derleme durur.

## 1. Ürün

Claude Code ile aynı anda birkaç iş yürüten biri, hangi ajanın çalıştığını, hangisinin bittiğini ve en önemlisi
**hangisinin kendisini beklediğini** görmek ister. Officommand her Claude Code oturumunu ve her alt ajanı
3 boyutlu bir ofiste çalışan bir karakter olarak gösterir.

- Kullanıcının kendi bilgisayarında çalışır, tarayıcıda açılır.
- Bulut, hesap ve telemetri yoktur. Yazı tipleri dahil her şey yerelden gelir. Kullanıcı izin vermeden internete istek
  yapılmaz; izin istenen yalnız iki şey vardır: yeni sürüm denetimi (4. bölüm) ve ajanla konuşma (7. bölüm).
- Claude Code'u yavaşlatmaz, engellemez, çıktısına karışmaz.
- Windows birinci hedeftir; macOS ve Linux da desteklenir. Node.js 20.19 ve üstü yeterlidir.

## 2. Ajanların durumu

Bilgi kaynağı Claude Code'un resmî hook olaylarıdır (https://code.claude.com/docs/en/hooks). Olay adları ve
alanlar resmî belgeden doğrulanır.

Kullanıcının ayırt edebilmesi gereken durumlar:

| Durum | Anlamı |
| --- | --- |
| Müsait | Oturum açık, iş yok |
| Çalışıyor | Bir istek üzerinde çalışıyor |
| Seni bekliyor | Sıra sende: izin, cevap, plan onayı ya da karar bekliyor. En göze çarpan durum budur |
| Bitti | İşini az önce tamamladı; kısa süre sonra müsait olur |
| Hata | Gerçek bir hata olayı geldi |
| Bağlantı kesildi | Oturum kapandı; kısa süre sonra ofisten ayrılır |
| Bilinmiyor | Çalışırken uzun süre haber gelmedi |

- **Dürüstlük:** hata yalnız gerçek hata olayından çıkar. Sessizlik hata değildir.
- Olaylar geç, sırasız ya da iki kez gelebilir; durum yine doğru kalır. Program sonradan açılırsa ortasından
  yakalanan oturum da görünür.
- **Seni bekliyor yalnız izin penceresi değildir.** Ana ajan işini sana bir şey sorarak ya da senden bir karar, onay
  veya seçim isteyerek bitirdiyse de "Seni bekliyor" olur; "Bitti" ya da "Müsait" görünmez. Buna sohbette yazıyla
  sorulan soru, uygulamanın düğmeli sonraki adım sorusu ve "bunu ayrı oturumda mı yapayım" gibi öneri kartları
  girer. Sen o sohbete yazınca, oturum kapanınca ya da süresi dolunca biter. Hiçbir şey sormadan biten iş eskisi
  gibi "Bitti", sonra "Müsait" olur. Alt ajanın sorusu üst ajanınadır, seni bekletmez.
- **Cevabın hemen görülür.** İzni, soruyu ya da planı yanıtladığında ajan işin bitmesini beklemeden "Çalışıyor"a döner.
  Hook bunu bildirmez; servis yalnız bekleyen varken `claude agents --json` komutuna sorar. Ajan ancak listede beklerken
  görülüp sonra beklemekten çıktıysa cevaplanmış sayılır: sarıyı erken kaldırmak, geç kaldırmaktan kötüdür. Komut yoksa,
  çalışmazsa ya da ilk iki üç saniyede cevap verildiyse ajan izin verilen adım bitene kadar bekliyor görünür. Listeden
  yalnız kimlik ve durum kullanılır, bu soru internete çıkmaz.
- **Arka planda süren iş de iştir.** Ajan yanıtını bitirse bile arka planda testi, derlemesi, kurulumu, kod denetimi, git
  işi ya da iş akışı sürüyorsa "Çalışıyor" kalır ve ne yaptığı yazılır. İş bitip ajan devam edince olağan durumuna döner.
  Geliştirme sunucusu, izleme gibi kendiliğinden bitmeyen komutlar iş sayılmaz. Ne olduğu anlaşılmayan komut yalnız kısa
  bir süre iş sayılır. Ajan bu arada sana bir şey sorduysa "Seni bekliyor" öne geçer.
- Alt ajanlar üst ajanlarına bağlı görünür, görev başlıklarını taşır, işleri bitince ayrılır. Bazılarının bittiği
  ayrıca haber verilmez; sonucu üst ajanına dönen alt ajan da bitmiş sayılır. Arka plana gönderilen alt ajan ise
  çağrı hemen döndüğü hâlde çalışmayı sürdürür.
- **1 saat** ses çıkmayan oturum listeden kalkar. Kullanıcıyı bekleyen varsa **4 saat** kalır, çünkü sorusu daha
  görülmemiş olabilir. O sohbette yeni bir şey olunca yine görünür.

**Ne yaptığı düz cümleyle yazılır**, araç adıyla değil: kod yazıyor, dosya okuyor, kodda arıyor, test yapıyor,
derliyor, paket kuruyor, web'de araştırıyor, alt ajanlarını bekliyor, seni bekliyor gibi. Kabuk komutlarının
türü (test, derleme, git, kurulum…) hook'un içinde sabit bir kelimeye çevrilir; komutun kendisi gönderilmez.

**Yeniden başlayınca**
- Servis kapanıp açılınca ajanlar, adları ve görünümleri, sohbet adları, alt ajan ilişkileri ve son hareketler geri
  gelir. Bir ajan yeniden başlatma yüzünden başka bir ada ya da görünüme geçmez.
- Beklenmedik kapanmada (bilgisayarın kapanması, sürecin öldürülmesi) en çok birkaç saniyelik bilgi kaybolur.
- **Süreler gerçek saatle işler:** kapalı geçen zaman da sayılır. Süresi dolanlar geri gelmez.
- **Bilmediğini söylemez:** kapalıyken olanlar kaçmış olabilir. Kapalı kalma kısaysa son durum gösterilir; uzunsa çalışan
  ya da seni bekleyen bir ajan "bilinmiyor" olur, ilk yeni olayla düzelir.
- Dosya bozuk, eksik, eski biçimde ya da okunamaz ise ofis boş başlar, hata vermez ve çalışmayı sürdürür. Yazılamazsa
  da çalışmayı sürdürür.
- Dosya adları kapatılmışsa daha önce yazılmış dosya adları geri getirilmez.
- Sahte olay komutunun ajanları hatırlanmaz.

## 3. Gizlilik ve güvenlik

- Hook, izin verilen alanlardan oluşan kısa bir liste dışında **her şeyi** süreçten çıkmadan atar. İstekler,
  komutlar, araç girdileri, çıktılar, dosya içerikleri, mesajlar ve ham hata metinleri yerel servise bile
  gitmez.
- Gidebilenler: olay adı, oturum ve ajan kimliği, projenin klasör adı (tam yol değil), araç adı, komut türü (arka planda
  sürenlerinki de), alt ajanın türü, kısa açıklaması ve sonucunu verip vermediği, hata türü, sohbetin adı, zaman.
- Ajanın turu sana bir şey sorarak bitirip bitirmediğine hook kendi içinde bakar ve yalnız **evet ya da hayır**
  gönderir. Sorunun ve mesajın metni gitmez.
- Dosya adları varsayılan olarak gitmez. Kullanıcı ayardan açarsa yalnız dosyanın adı gider, yolu gitmez.
- Servis yalnız `127.0.0.1` dinler. Olay göndermek rastgele üretilmiş yerel bir anahtar ister. Başka sitelerden
  gelen istekler ve yabancı `Host` başlıkları reddedilir. Boyut, hız ve bağlantı sınırları vardır.
- Canlı ofis, ajanla konuşma ve sohbet açma bir **tarayıcı anahtarı** ister; aynı bilgisayardaki başka hesaplar ofisi
  böylece göremez. Anahtarı `npm start` verir: sayfayı bir kez kullanılan, kısa ömürlü bir kodla açar. Her tarayıcıda
  bir kez yeter. Anahtarı olmayan tarayıcı ne yapması gerektiğini görür. Demo ve ana sayfa anahtar istemez.
- Hook ve komutlar, karşılarındaki servisin bu veri klasörüne ait olduğunu doğrulamadan ne olay ne de anahtar gönderir.
- Portta başkasının ofisi çalışıyorsa program onu açmaz ve durdurmaz, ne yapılacağını söyler.
- Servis çalışırken her şeyi bellekte tutar. Yeniden başlayınca kaldığı yerden sürsün diye son durumun küçük bir
  kopyasını veri klasöründeki tek bir dosyaya yazar. Dosyada yalnız ofiste zaten görünebilen bilgiler olur; hook'un
  servise göndermediği hiçbir şey orada da olmaz.
- Hook her koşulda hızlı ve sessizdir: servis kapalıyken, bozuk veri gelince ya da bir şey ters gidince de `0` ile
  çıkar, hiçbir şey yazdırmaz.
- Sayfalar sıkı bir içerik güvenlik politikasıyla sunulur.

## 4. Kurulum ve komutlar

- Tek komutluk rehberli kurulum: Node sürümüne bakar, derler, ayarı ve anahtarı üretir, hook'ların nereye
  kurulacağını **sorar** (tüm projeler, tek proje, atla).
- Hook'ları ayrı ayrı kurma, kaldırma ve durumunu görme komutları. Değişiklik yapmadan gösterme seçeneği.
- Claude Code ayar dosyasına dokunmadan önce yedek alınır. Yalnız bu programın kendi kayıtları eklenir ve
  çıkarılır; kullanıcının diğer hook'ları ve ayarları aynen kalır. Bozuk ayar dosyasına dokunulmaz.
- Başlatma komutu gerekirse derler, servisi açar, tarayıcıyı açar. Program zaten açıksa bunu söyler. Port başka
  bir programdaysa anlaşılır bir mesaj verir.
- **Bilgisayarla birlikte başlama:** başta kapalıdır; tek komutla açılır, kapatılır ve durumu görülür. Açıkken
  kullanıcı oturum açınca ofis arka planda, pencere göstermeden ve tarayıcı açmadan başlar. Yönetici izni istemez.
  Açma komutu ofisi hemen de aynı yolla başlatır, böylece bir sorun varsa o an görülür. Şimdilik yalnız Windows'ta
  vardır; başka sistemde komut bunu açıkça söyler.
- **Durdurma komutu** vardır, çünkü arka planda çalışan ofisin Ctrl+C basılacak penceresi yoktur. Son durumu
  kaydettirip kapatır. Yalnız bu programı durdurur, aynı porttaki başka bir programa dokunmaz.
- Arka planda çalışırken yazdıkları tek ve küçük bir dosyada durur. Ajan bilgisi içermez.
- Proje klasörü ya da Node taşınmışsa durum komutu bunu ve çözümünü söyler.
- Tam kaldırma komutu vardır; kendiliğinden başlamayı da kapatır. Veri klasörünü silmek ayrıca onay ister.
- Gerçek Claude Code olmadan denemek için sahte olay gönderen bir komut vardır.
- **Çakışma olmaz:** programın kendi veri klasörü (`~/.officommand`), portu (`47615`) ve hook işareti
  (`--officommand-hook`) vardır; ortam değişkenleri `OFFICOMMAND_` ile başlar. Benzer programlarla yan yana çalışabilir.

### Yeni sürümler

**İzin.** Denetim başta kapalıdır. Canlı ofis bir kez sorar: yeni sürümler denetlensin mi? Soru neyin gittiğini söyler:
günde bir kez GitHub'a sorulur, GitHub IP adresini görür, ajanlar hakkında hiçbir şey gitmez. Cevap ayarlardan değişir.
"Hayır" denirse bir daha sorulmaz.

**Denetim.** İzin varsa servis açılışta ve sonra günde bir kez bu projenin GitHub'daki son sürümünü sorar. Taslaklar ve
ön sürümler sayılmaz. İnternet yoksa sessiz kalır, sonra yine dener. İndirme başarısız olursa kısa süre sonra bir kez daha
sorar, çünkü sürüm değişmiş ya da geri çekilmiş olabilir. İsteği servis yapar, sayfa hiçbir dış adrese bağlanmaz.

**Haber.** Daha yeni bir sürüm varsa ofisin üst çubuğunda küçük bir düğme çıkar. Tıklayınca sürümün numarası, neyin
değiştiği (düz metin olarak), GitHub sayfasının bağlantısı ve "Güncelle" düğmesi görünür.

**Güncelleme.** Yalnız kullanıcı onaylayınca başlar, hiçbir zaman kendiliğinden olmaz.
- Sürümle birlikte yayınlanan hazır, derlenmiş tek dosya indirilir. Kullanıcının bilgisayarında paket kurulmaz ve derleme
  yapılmaz. Dosyanın özeti GitHub'ın bildirdiğiyle aynı değilse kullanılmaz. Hazır dosyası ya da özeti olmayan sürüm
  güncelleme olarak sunulmaz.
- Yeni sürüm veri klasöründe kendi klasörüne açılır. **Proje klasöründeki hiçbir dosyaya dokunulmaz.**
- Önce çalıştığı denenir. Sonra ofis son durumunu kaydedip kapanır, yenisi arka planda, pencere göstermeden açılır. Açık
  sayfalar kendiliğinden bağlanır ve yenilenir. Ajanlar ve Claude Code bu sırada çalışmayı sürdürür.
- Yeni sürüm açılmazsa ya da açıldıktan birkaç saniye içinde kapanırsa eskisi geri açılır ve sayfa bunu söyler. Hiçbir
  adımda ofissiz ya da yarım kalınmaz. Ofis çalışırken ayar dosyası bozulmuş ya da kapı numarası değişmiş olsa da bu
  geçerlidir: yeni sürüm, çalışan ofisin kapısını ve veri klasörünü devralır.
- Güncellemeden sonra bütün komutlar ve bilgisayarla birlikte başlama yeni sürümü çalıştırır. Proje klasöründeki sürüm
  aynı ya da daha yeniyse o çalışır.
- **Programı değiştirenin değişikliği kaybolmaz:** proje klasörü git ile indirilmişse ve içinde kullanıcının kendi
  değişikliği varsa düğme yerine çalıştırılacak komutlar gösterilir ve hep proje klasöründeki sürüm çalışır. Başka bir
  depodan (örneğin kullanıcının kendi çatalından) indirilen kopya ve Git'in yanıt vermediği kopya da böyle sayılır.
- Eskiyen sürümler sonraki güncellemede silinir. Tam kaldırma hepsini siler.

**Güvenlik.** Güncellemeyi yalnız anahtarı olan bir tarayıcı, ofisin kendi sayfasından ve bu bilgisayardan başlatır; hook'un
anahtarı bu isteklerde kabul edilmez. Sayfa adres, sürüm ya da dosya seçemez: yalnız servisin bulduğu sürümü onaylar. Yalnız bu projenin GitHub
adresinden, yalnız daha yeni sürüm kurulur. Dosyanın boyutu ve içindeki yollar denetlenir, kendi klasörünün dışına yazamaz.

## 5. Ofis (3D)

Yukarıdan, eğik açıyla görünen sıcak bir ofis. Bütün modeller kodla üretilir; hazır model, doku ya da ses dosyası
yoktur.

**Bölümler:** çalışma masaları, toplantı odası, dinlenme köşesi, mutfak, masa tenisi, giriş kapısı.

**Karakterler**
- Her ajan bir karakterdir. Görünümü ajanın kimliğinden türer, her açılışta aynıdır.
- **Ad ve görünüm uyumludur:** kadın adı kadın karakterde, erkek adı erkek karakterde olur ve bu uzaktan
  anlaşılır.
- Kapıdan girer, masasına yürür, çalışırken oturup yazar. Beklerken dikkat çeker, bitince ve hata alınca bunu
  bedeniyle belli eder, oturum kapanınca kapıdan çıkar.
- Mobilyaların ve duvarların içinden geçmez.
- **Boşta ayakta dururken kolları yanda sarkar.** Eller havada ya da başın arkasında durmaz.
- Boştayken dinlenme köşesine, mutfağa gider, oturur, dolaşır. İş gelince hemen masasına döner.
- **Masa tenisi yalnız iki kişiyle oynanır:** ancak iki boş ajan varsa birlikte giderler, birbirlerini beklerler,
  gerçekten top oynarlar. Oyun bitince ya da birine iş gelince ikisi de ayrılır. Tek başına kimse masaya gitmez.
- **Masalar yetmezse** fazla ajanlar toplantı odası ve dinlenme köşesindeki oturma yerlerinden çalışır. Kimse
  kaybolmaz.

**Ajan başına etiket:** ad ve durum rengi. Etiketler kapatılabilir.

**Kamera**
- **Açılış görünümü:** izometrik bir maket gibi. Kamera süslü iki duvarın karşısındaki köşeden, tam çapraz ve ufkun
  yaklaşık 30 derece üstünden bakar; perspektif neredeyse hissedilmez. Açı her pencere biçiminde aynıdır. Geniş
  pencerede ofis yakın durur, yalnız köşelerin boş uçları taşabilir. Dik pencerede bütün genişlik sığar.
- **Fare:** sol tuşla sürüklemek döndürür, sağ tuşla sürüklemek kaydırır, tekerlek imlecin olduğu yere yaklaştırır.
  Hareket yumuşak durur. Dokunmada bir parmak döndürür, iki parmak kaydırır ve yaklaştırır.
- **Sınırlar:** ne tam tepeden ne de zemin hizasından bakılır (ufkun yaklaşık 18 ile 72 derece üstü). Açılış
  görünümünün yarısı kadar uzaklaşılır, beş katına kadar yaklaşılır. Bakılan nokta ofisin içinde kalır.
- **Düğmeler:** ofisin sağ alt köşesinde dört yöne kaydırma ve ortasında başa dönme, yakınlaştırma, uzaklaştırma, sola
  ve sağa döndürme, seçili ajanı takip etme ve içeri girme. Telefonda kaydırma düğmeleri gizlenir. Her düğme
  kısayolunu gösterir. Ofisin içindeyken bu düğmeler görünmez.
- **Adım:** bir düğmeye ya da tuşa bir kez basmak kısa, yumuşak bir hareket yapar: üçte bir kadar yakınlaşma, 45 derece
  dönüş, görünen genişliğin beşte biri kadar kayma. Tuş basılı tutulunca sürer.
- **Odaklanma ve takip** kullanıcının baktığı açıyı korur, yalnız yaklaşır. Takipte döndürmek ve yakınlaştırmak
  serbesttir.
- **Kendiliğinden dönme:** ayarlarda açılıp kapanır, başta kapalıdır. Çok yavaştır; "hareketi azalt" açıksa durur.

**Kısayollar** (sayfanın her yerinde çalışır; yazı yazarken ve Ctrl, Alt ya da Cmd ile birlikte çalışmaz)

| Tuş | Ne yapar |
| --- | --- |
| F | İçeri girer, içerideyken çıkar |
| Shift+F | Tam ekran |
| R | Kamerayı başa alır, takibi bırakır |
| + ve - | Yakınlaştırır, uzaklaştırır |
| Q ve E | Sola, sağa döndürür |
| Ok tuşları | Kaydırır (bir liste ya da panel odaktayken onun kendi işini yapar) |
| Esc | Kapatır, seçimi kaldırır, takibi bırakır |

Kısayolların listesi ayarlarda görünür.

**İçeriden gezme:** F ile ofise göz hizasından girilir. Geçiş yarım saniye kadar sürer ve yukarıdan göze iner. Çıkınca
kamera girmeden önceki görünümüne döner. Duvar, mobilya ve insanlar durdurur.
- W A S D yürütür, Shift koşturur, fare baktırır. Sol ve sağ ok döndürür, yukarı ve aşağı ok başı kaldırıp indirir.
- F ya da Esc ofisten çıkar.
- Bir ajanın yanındayken **V: gözünden bak.** Kamera ajanın gözüne geçer, monitöründe o an ne yaptığı ve son
  hareketleri görünür (yalnız 3. bölümde izin verilen bilgiler). Fareyle biraz sağa sola bakılabilir. V yine geri
  döndürür.
- Bir ajanın yanındayken **E: konuş.** 7. bölümdeki sohbet açılır, ajan sana döner.
- O an çalışan tuşlar ekranın altında yazar.

**Duvar panosu:** yol haritasının "Sırada" maddelerini seçili dilde gösterir.

**Ad tabelası:** panonun yanında asılıdır. Logo ile iri harflerle "Officommand" tek satırda, yan yana durur; başka ikon
yoktur. Ad, açılış görünümünde yaklaşmadan okunur. Pano adı ayrıca küçük yazıyla tekrarlamaz.

**Temalar:** altı tema, menüden seçilir ve hatırlanır. Tema bütün ofisi değiştirir: duvar, zemin, mobilya, ışık,
pencerenin dışı.
1. **Gece Stüdyosu** (varsayılan): koyu lacivert, neon çizgi, akşam ışığı
2. **Lacivert & Deri:** lacivert duvar, ceviz, taba deri, pirinç
3. **Akdeniz:** beyaz badana, toprak rengi, mavi ayrıntı, güneş
4. **Nordik:** açık meşe, gri, sade
5. **Pastel:** yumuşak, neşeli renkler
6. **Klasik:** nötr, bildik ofis

**Hız:** grafik kalitesi seçilebilir. Sıradan bir dizüstünde akıcıdır, sekme gizliyken boşuna çalışmaz. WebGL
yoksa sayfa bozulmaz, liste kullanılmaya devam eder. İşletim sisteminde "hareketi azalt" açıksa buna uyulur.

## 6. Arayüz

- **Üst çubuk:** canlı/demo seçimi, kaç ajan çalışıyor, tema menüsü, dil menüsü, tam ekran, ayarlar.
- **Ajan listesi:** projeye göre gruplu; alt ajanlar üst ajanlarının altında. Her satırda ad, durum, ne yaptığı ve ne
  zamandır. Projeye ve oturuma göre süzme. Seni bekleyenler hemen fark edilir.
- **Adın yanındaki işaret** uzaktan okunur: işi biten ("Bitti" ve "Müsait") yeşil kutu, seni bekleyen sarı kutu,
  hata kırmızı çarpıdır; çalışan yeşil görünmez. Her durumun ayrıca kendi şekli vardır.
- **Etkinlik listesi:** son olaylar, düz cümleyle.
- **Ajan ayrıntısı:** durum, ne yaptığı, görev, proje, süre, alt ajanlar, son hareketler, **bağlı olduğu sohbetin
  adı**, odaklan, takip et, gözünden bak, konuş.
- **Ayarlar:** kalite, hareketler, etiketler, kameranın kendiliğinden dönmesi, tema, dil, kısayol listesi. Hatırlanır.
- **Bağlantı yoksa** ne yapılacağını söyleyen bir ekran çıkar, servis gelince kendiliğinden bağlanır.
- **Yeni sürüm:** izin sorusu, "çıktı" düğmesi, sürüm penceresi ve ayarlardaki açma kapama 4. bölümdeki "Yeni sürümler"
  kurallarına uyar. Bunların hiçbiri demoda ve tanıtım sayfasında görünmez.
- Klavye ile kullanılabilir, odak görünür, renk tek başına bilgi taşımaz.
- Telefon boyutunda da kullanılır: 320 px genişlikten başlayarak, dik ve yan. Yan tutulunca ofis ile liste yan yana
  durur. Hiçbir şey kesilmez, yana kaydırma olmaz, dokunulacak yerler en az 44 px yüksektir.

**Sohbete geçiş**
- Her ana ajanın yanında Claude masaüstü uygulamasındaki sohbetini açan bir bağlantı vardır. Bilinen gerçekler:
  `claude://resume?session=<oturum kimliği>` adresi var olan sohbeti açar (belgelenmemiştir). Claude uygulamasının içindeki
  tarayıcı bölmesi sayfaların başka uygulama açmasını engeller; bölmenin kullanıcı aracısı metninde `Claude/` geçer.
  Bu yüzden orada bağlantıyı yerel servis işletim sistemi üzerinden açar. Servis yalnız o an ofiste olan gerçek bir
  oturumun geçerli kimliğiyle bunu yapar, serbest adres kabul etmez.
- Alt ajanların kendi sohbeti yoktur; ayrıntı panelinde üst ajanın sohbeti görünür, listede bağlantı olmaz.
- Sohbet adı hook olaylarının verdiği oturum başlığıdır. Henüz bilinmiyorsa bu söylenir.

**Dil**
- Türkçe ve İngilizce, menüden seçilir, hatırlanır. İlk açılışta tarayıcının dili esas alınır.
- Karakter adları da dile göre değişir: Türkçede Türkiye'de kullanılan adlar, İngilizcede İngilizce adlar. Dil
  değişince ad değişir, karakterin görünümü ve cinsiyeti aynı kalır.
- İki dilde metin eksiği olamaz; bunu bir test denetler.

**Demo**
- Hiçbir şey kurmadan, tamamen tarayıcıda çalışan sahte ajanlar. Bütün durumları, alt ajanları ve masa tenisini
  gösterir. Demo olduğu her an açıkça yazar. Sahte ve gerçek veri asla karışmaz.

## 7. Ajanla konuşma (kapalı gelir)

Kullanıcı ayar dosyasından açarsa bir ajana "ne yapıyorsun, neden, sırada ne var" diye sorabilir. Cevabı, o Claude Code
oturumunun **salt okunur, geçici bir kopyası** verir (Claude Code'un belgelenmiş devam ettirme ve çatallama
seçenekleriyle). Asıl ajana hiçbir şey ulaşmaz, dosya değişmez, komut çalışmaz.

- Cevap yazıldıkça görünür: panelde ve ajanın başındaki balonda. Seçili dilde cevap verir.
- Token harcadığı ve mesajın Claude Code üzerinden Anthropic'e gittiği konuşmadan önce söylenir.
- Uzaktan erişimde hiç açılmaz. Aynı kaynaktan gelme, hız, uzunluk, süre ve eşzamanlılık sınırları vardır.
- Demoda cevaplar hazırdır ve bunu söyler.

## 8. Tanıtım sayfası

Servisin ana adresinde açılır, iki dildedir: ürünün ne olduğu, canlı demo, özellikler, durumlar, nasıl çalıştığı,
hangi verinin gittiği ve gitmediği, kurulum, sık sorulanlar, yol haritası. Yalnız gerçekten var olan özellikleri
anlatır. Yalnız Claude Code'un desteklendiğini açıkça söyler. Anthropic'le bağlantısı olmadığını belirtir.
Geliştiren: Jirainumi.

**Dil: "Komuta sende"**
- Başlık adı açıklar: "Ajanların ofiste. Komuta sende." Sayfa "Ofis senin, komuta sende." ile biter.
- Bölüm başlıkları kısa ve kendinden emindir, kararı verenin kullanıcı olduğunu vurgular. Altlarındaki metin yalnız
  bugün yapılabileni söyler: ofis gösterir ve doğru sohbete götürür, izin ve cevap henüz ofisten verilmez.
- Kurulum, sorular ve gizlilik listeleri sadedir.

**Görünüm: "Ofisin içinde"**
- Canlı 3D ofis çerçevesizdir, sayfanın zemininde durur ve ilk ekranı doldurur. Başlık ve düğmeler boş kalan yerdedir,
  kişilerin ve adların üstüne gelmez. Demo ajanlarının gerçek olmadığı hep yazar.
- Aşağı inildikçe ofis yerinde kalır, kamera anlatılan yere gider: seni bekleyen ajan, alt ajanlarıyla çalışan ajan, boş
  olanlar, omuz üstünden bakış, ajana soru sorma. Kaydırma her zamanki gibidir, kamera durağa kendi hızıyla varır.
- Altı ofisten biri seçilince ofisle birlikte bütün sayfa o ofisin renklerine boyanır. İlk açılışta Gece Stüdyosu gelir.
- Ofis yüklenene kadar yerinde duran bir resmi görünür. Hareket azaltma açıksa kamera gezmez, yerine geçer.

**Yol haritası** (tarih ve söz verilmez)
- **Sırada:** bir ajan seni beklediğinde masaüstü bildirimi · ajanlarla sohbetin tamamını ofisten yürütme · izin, soru
  ve kararları ofisten yanıtlama · her projeye kendi ofisi ya da katı · Danışma: isteğini yaz, doğru ofise geç
  · aynı oturumun alt ajanları toplantı odasında
- **Sonra:** günlük özet ve oturum geçmişi · bir sohbetten açılan ayrı oturumları (kendi sohbeti olanlar, alt ajanlar
  değil) ona bağlı gösterme · ajan başına token ve maliyet

Planda olmayanlar: Claude Code dışındaki ajanlar, yeni haritalar, karakter ve yerleşim özelleştirme (ofisin görünümü
temalarla değişir).

## 9. Bitti sayılması için

- Durum hesabı, hook'un veri ayıklaması, ayar dosyası düzenleme, servis güvenliği, güncelleme ve geri dönüşü, dil
  eksikleri, ad/görünüm uyumu ve masa tenisi kuralı testlidir.
- Tip denetimi, kod denetimi, testler ve derleme temizdir; Windows'ta hepsi geçer.
- README, kurulum, gizlilik ve sorun giderme belgeleri kodla aynı şeyi söyler.

## 10. Plandaki büyük adım: işi ofisten yürütmek

Henüz yapılmadı. Yapılana kadar 1. ve 7. bölümdeki "karışmaz" ve "asıl ajana hiçbir şey ulaşmaz" sözleri geçerlidir;
tanıtım sayfası bunları var olan özellik gibi anlatmaz.

**Amaç:** ofis açıkken Claude uygulamasına geçmek gerekmez. Geçmek isteyene de engel yoktur.

**Ofisten sohbet.** Bir ajana tıklayınca sohbetinin tamamı açılır: geçmiş, yazıldıkça akan yanıt, mesaj kutusu, durdurma.
Yeni oturum da ofisten başlar.

**Seni bekleyeni yanıtlama.** "Seni bekliyor" durumundaki ajana tıklayınca beklediği şey ekrana gelir ve orada biter:
izin ver ya da reddet, seçenekli soruyu yanıtla, planı onayla ya da düzelttir, kararını yaz.

**Her projeye kendi ofisi ya da katı.** Ofisler arasında geçilir. Çalışanı olmayan projenin ofisi de açılabilir.

**Danışma.** Girişte duran, hiç çalışan yokken de orada olan bir karakterdir; yeni sohbet ekranının ofisteki karşılığıdır.
- İsteğini ona yazarsın. İstek hangi projeyle ilgiliyse o ofisi bulur, yoksa açar ve seni oraya götürür. Yazdığın istek
  orada başlayan yeni oturumun ilk mesajı olur.
- Hangi proje olduğu belli değilse tahmin etmez, sorar.
- Örnek: API ve mağaza ofisleri açıkken onboarding için bir istek yazılır; Danışma onboarding ofisini açar.

**Bilinen sınırlar** (resmî belgelere 24 Aralık 2026'da bakıldı)
- Ofisin kendi başlattığı oturumlar Claude Agent SDK ile tam yönetilir: mesaj, akış, izin, seçenekli soru, durdurma, model
  seçimi. https://code.claude.com/docs/en/agent-sdk/user-input
- Claude uygulamasında ya da terminalde açık bir oturuma dışarıdan mesaj göndermenin belgelenmiş yolu yoktur. İzin ve
  seçenekli soru hook ile yanıtlanabilir görünüyor; o sırada uygulamadaki pencerenin ne yaptığı belgede yazmaz, denenmelidir.
  https://code.claude.com/docs/en/hooks
- Böyle bir oturum kimliğiyle ofiste sürdürülebilir. Aynı oturum iki yerde birden açık kalırsa mesaj kaybolabilir; bu yüzden
  devralmadan önce öteki taraf kapanmış olmalıdır. https://code.claude.com/docs/en/sessions
- Anthropic, önceden onay vermedikçe başka geliştiricilerin ürünlerinde claude.ai girişi sunmasına izin vermez. Program
  başkalarına dağıtılacaksa bu özellik API anahtarıyla çalışmalı ya da onay alınmalıdır.
  https://code.claude.com/docs/en/agent-sdk/overview

**Güvenlik:** bu adımla ofis ilk kez iş yaptırabilir hale gelir. Yalnız aynı bilgisayardan ve ofisin kendi sayfasından
çalışır, uzaktan erişimde açılmaz. İzin gerektiren hiçbir iş kendiliğinden onaylanmaz.

**Sıra:** önce ofisten sohbet, sonra bekleyeni yanıtlama; ikisi aynı temele oturur. Ofisler ve Danışma onların üstüne gelir.
Masaüstü bildirimi bunlardan bağımsızdır.
