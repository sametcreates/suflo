## Suflo 3.7.1 — Panelden alışverişte ölçüm tercihi

- Pro satın alma ekranına ve lisans ayarlarına isteğe bağlı reklam ölçümü seçeneği eklendi. Varsayılan olarak kapalıdır. İzin vermeden de aynı fiyatla ödeme yapabilirsiniz.
- İzin yalnızca o ödeme bağlantısı için geçerlidir. Ödeme tamamlandığında Meta ile paylaşılacak bilgiler kutunun yanında açıklanır.

## Suflo 3.7.0 — Yazarak kurgu, yeni yapay zekâ modelleri ve ücretsiz VFX

### Yeni
- **Suflo Asistan (Pro, 3 ücretsiz deneme):** Yapay Zekâ sekmesinde ne yapmak istediğini yaz, Suflo kendi araçlarıyla yapsın: altyazı oluşturma ve kanala ekleme, hazır görünüm seçme, sessizlikleri kopya sekansta kesme, bölüm marker'ları. Kesim gibi geri alınması zor adımlarda her zaman onay sorar. Yalnız metin gider; ses ve görüntü bilgisayarından çıkmaz. Soru sormak ve başarısız denemeler hak düşürmez.
- **Yapay zekâ sağlayıcısı seçimi:** Ayarlar › Yapay zekâ'da Groq (ücretsiz), Google Gemini (ücretsiz katman), OpenRouter (ücretsiz modeller), OpenAI ya da **Ollama** (bilgisayarında, internetsiz) seçilebilir. Model listesi sağlayıcıdan alınır; bir model kaldırılırsa Suflo kendiliğinden yenisine geçer. Viral anlar, çeviri, bölümler, B-roll önerileri ve kanca başlığı bu ayarı kullanır. Mevcut ayarın değişmez.
- **VFX (ücretsiz, herkese):** Kütüphanede yeni VFX bölümü: patlama, toz, duman, kıvılcım, ateş ve namlu ateşi efektleri tek tıkla playhead'e yerleşir. Efektler Make Big Films'in izniyle dağıtılır; 4K ve saydam sürümler makebigfilms.com'da.

### Bilmen gerekenler
- **Asistan ücretsiz yapay zekâ katmanlarının hız sınırına takılabilir.** Sınır dolarsa panel söyler; birkaç dakika sonra dene ya da başka sağlayıcı seç.
- **VFX efektleri siyah zeminlidir.** Suflo karışım modunu Screen (Ekran) yapmayı dener; efekt görünmezse Effect Controls › Opacity › Blend Mode'dan Screen seç.
- Fiyatlar ve mevcut özelliklerin ücretsiz / Pro sınırı değişmedi.

## Suflo 3.6.0 — Yeni altyazı efektleri bir tık uzağında

### İyileştirildi
- **Yenilikler penceresi:** güncellemeden sonra ilk açılışta yeni altyazı efektleri en başta; **Göster**'e basınca Altyazı Efektleri › **Yeni** bandına gider. Yeni şablon ve başlıklar da kütüphanede tek tıkla açılır.
- **Yeni efektlere özel Pro penceresi:** yeni bir efekti önizleyip eklemek istediğinde pencere o efektlerin örneklerini, kaç yeni efekt, animasyon ve şablon olduğunu gösterir. Altyazı Efektleri'ni eklerken açılan pencere de artık önizlemede gördüğün katmanı anlatır. Önizleme her zaman ücretsiz.
- **Ödeme sayfası açılmazsa:** satın al düğmesi tarayıcıyı açamazsa (kurumsal bilgisayar, varsayılan tarayıcı yok) ödeme adresi panoya kopyalanır ve panel ne yapacağını söyler; açılırsa kısa bir yol bildirimi görünür.

### Düzeltildi
- **Konuşmadan kes › Dinle:** ffmpeg 8 kullanan bilgisayarlarda önizleme kesimleri atlayıp sesi olduğu gibi çalıyordu. Önizleme artık kesimleri ffmpeg sürümünden bağımsız, örnek hassasiyetinde uygular.

### Değişmeyenler
- Fiyatlar, ücretsiz / Pro sınırı, deneme hakları, stil kodları ve kayıtlı stiller değişmedi.

## Suflo 3.5.1 — Yeni efektler öne çıktı

### İyileştirildi
- **Yeniler en üstte:** Yazı Animasyonları, Altyazı Şablonları ve Premiere Şablonları'nda yeni eklenenler listenin başında ve **YENİ** rozetiyle görünür.
- **Yeni sekmesi ve bant:** Altyazı Efektleri'nde Tümü'nün hemen yanında **Yeni** sekmesi var; galerinin üstündeki **19 yeni altyazı efekti** bandına tıkla, birini seç, altyazın doğrudan o efektle yazılsın. Animasyon seçiminde yeni animasyonlar **Klasik**'in hemen ardından gelir. Önizleme ücretsiz, eklemek Pro (deneme hakkı yok).
- **Yeni altyazı şablonları Yazı Animasyonları'nda da:** 14 yeni altyazı şablonu playhead'e başlık gibi de eklenebilir (Pro).
- **Daha sade adlar:** yeni görünümler ve şablonlar kısa adlarıyla görünür (ör. **Aura**, **Azul**).

### Düzeltildi
- Pro'da yeni başlık MOGRT'lerinden bazıları (ör. Comment Your Word) Diğer Animasyonlar'a düşüyordu; artık Yazı Animasyonları'nda.
- Ayarlar › Suflo Doctor: logo ve **Taramayı başlat** kart kenarına yapışıktı, alttaki düğmeler ile "Panel menüde görünmüyor mu?" bağlantısı dip dibeydi.
- Fiyatlar, ücretsiz / Pro sınırı, stil kodları ve kayıtlı stiller değişmedi.

## Suflo 3.5.0 — Altyazı yenilemesi, sesle senkron doğrulama ve After Effects (deneysel)

### Yeni
- **Üç adımda altyazı:** Altyazı sekmesi artık **1 Oluştur · 2 Stil seç · 3 Uygula**. Üstteki adım çubuğu her adımın durumunu gösterir (bekliyor / hazır ✓ / şu an), tıklayınca o adıma gider. Tek bir **Timeline'a uygula** düğmesi var; kelime sınırı, DTW, yazım biçimi gibi seçenekler katlı **Gelişmiş ayarlar**'da, çeviri, çok dilli paket, B-roll gibi araçlar **Diğer araçlar**'da.
- **25 özgün yazı animasyonu:** Altyazı Efektleri'nin başında yeni **Animasyon** seçimi, beş kategoride: Kelime kelime, Harf harf, Kart girişi, Konuşulan kelime (Karaoke dolgu, Biriken vurgu, Vurgu kutusu, Vurgu çizgisi, Parlama, İki ton…) ve Sürekli. Önizlemede canlı görünür; eski stil kodları ve .suflo-stil dosyaları aynen açılır.
- **30 hazır görünüm ve galeri:** Altyazı Efektleri'nde 30 özgün görünüm altı kategoride (Viral · Shorts, Minimal, Podcast, Eğitim, Sinematik, Marka); galeriden önizleyerek seç, sonra istediğin gibi değiştir.
- **AutoCaptions koleksiyonu (yalnız Pro, deneme hakkı yok):** ClashiVFX'in AutoCaptions stilleri yazarın izniyle Suflo'ya geldi: Altyazı Efektleri'nde **19 görünüm** ve **12 yazı animasyonu**, Premiere şablonlarında **14 AutoCaptions altyazı MOGRT'i**. Pro vitrini artık **31 altyazı şablonu** gösteriyor (17 Suflo + 14 AutoCaptions). Galeride PRO rozetiyle işaretli; önizleme ücretsiz.
- **5 yeni başlık MOGRT'i (Pro):** Highlighted Text, Money Text Pro, Cinematic Duo, Comment Your Word ve Apple Selection (ClashiVFX, izinli). Animasyon kütüphanesi 267 MOGRT'e çıktı.
- **Ses dalgasıyla senkron doğrulama (ücretsiz):** Altyazı oluşturulunca kelimeler ve kartlar sesin kendisine bakılarak gerçek konuşmanın başına ve sonuna oturtulur (**Gelişmiş ayarlar › Sesle senkron doğrulama**, varsayılan açık). Tek satırlık rapor kaç kelimenin oturtulduğunu ve emin olunamayanları söyler; Caption Editor'da ses dalgası şeridinde sınırları sürükleyip **Dinle** ile kontrol edebilirsin, **Geri al** tek adımda eski zamanlara döner. Düzeltilmiş zamanlar her çıktıya gider: altyazı izi, stilli katman, MOGRT, After Effects, SRT / VTT / TXT, Shorts Paketi ve kesimden sonra uyarlama. Hızı değiştirilmiş, ters çevrilmiş ya da iç içe sekanstaki kliplerde zamanlara dokunulmaz, rapor nedenini söyler.
- **After Effects desteği (deneysel):** Panel After Effects 2020 (17.0) ve üstünde de açılır; yalnız altyazı araçları görünür. Seçili katmanın sesinden altyazı çıkar, **yerel metin katmanları** olarak ekle (düz: ücretsiz). **Altyazı Efektleriyle ekle** (Pro, deneme hakkı yok) yazı tipi, renk, kontur, gölge, konum ve yazı animasyonlarını After Effects'in kendi **metin animatörleriyle** yazar; arka plan kutusu yazıya bağlı bir şekil katmanıdır. Bazı animasyonlar yaklaşık karşılıkla kurulur, panel hangileri olduğunu adıyla söyler. **Suflo altyazılarını kaldır** yalnız Suflo'nun eklediği katmanları siler.

### İyileştirildi
- **Türkçe-duyarlı satır ve kart kırılımı:** Soru eki fiilinden kopmaz, "bir, bu, ve, ama…" satır sonunda asılı kalmaz, "gibi, kadar, için, değil, de / da" satır başına düşmez; sayı biriminden ("10 bin", "1.250 TL"), unvan addan ("Dr. Ayşe") ayrılmaz. Kadraja sığmayan uzun kelime kendi kartına geçer.
- **Kadraja göre satır uzunluğu:** Satır uzunluğu menüsünde yeni **Otomatik (kadraja göre)**: yatayda 2 × 42, kare ve 4:5'te 2 × 32, 9:16'da 2 × 24 karakter.
- **Anahtar kelime vurgusu ve otomatik emoji daha isabetli:** birimler, yazıyla sayılar, olumsuzluk ve Türkçe ekler doğru tanınır.
- **Metin temizliği (isteğe bağlı, varsayılan kapalı):** **Dolgu seslerini altyazıdan çıkar** ııı, eee, hmm gibi tek başına dolguları altyazıdan atar; **Küfürleri maskele** yalnız çıktıda ilk harfi bırakarak gizler ("s****"), transkriptin değişmez.
- **Katman render'ı:** Stilli altyazı katmanı çizilirken yüzde ve kalan süre görünür; **İptal** render'ı hemen durdurur, yarım dosyaları siler, timeline'a dokunmaz ve deneme hakkı düşürmez. Uzun katmanlar 3 ve daha çok çekirdekli bilgisayarlarda paralel parçalarla daha hızlı çizilir; hata mesajları ne olduğunu anlaşılır dille söyler.
- **Pro düzeltmeleri:**
  - B-roll önerileri artık kendi Pro kapısında (deneme hakkı yok); Sahne algılama kendi 3 deneme hakkıyla çalışır, tarama hak düşürmez.
  - Güncelleme: SHA-256 özeti olmayan sürüm dosyası indirilmez ve kurulmaz.
  - whisper.cpp motor arşivi açılmadan önce sabit SHA-256 özetiyle doğrulanır.
  - Lisans etkinleştirirken bilgisayarının adı gönderilmez.
  - Kaldırma, kurucunun açtığı `PlayerDebugMode` ayarını yalnız Suflo değiştirdiyse eski hâline döndürür; kurulum ZIP'inde artık `Suflo-Kaldir.bat` / `Suflo-Kaldir.command` var.
- Fiyatlar ve ücretsiz / Pro sınırı değişmedi; eski stil kodları, .suflo-stil dosyaları, Marka Kiti ve Şablonum aynen açılır.

### Bilmen gerekenler
- **After Effects desteği deneysel ve gerçek After Effects'te henüz denenmedi.** Yalnız sahte After Effects nesneleriyle test edildi; ilk sürümde hata çıkabilir. Suflo'nun yazı tipleri After Effects'te kurulu değilse o katmanlar Arial'a geçer, panel eksik fontları adlarıyla söyler.
- **Senkron doğrulama sentetik sesle test edildi.** Gerçek kayıtlarda (özellikle müzik altında ya da gürültülü seste) emin olamadığı kelimelere dokunmaz ve raporda "emin değil" diye gösterir; sonucu Dinle ile kontrol etmeni öneririz.
- **AutoCaptions altyazı MOGRT'lerinin "Texto" metin alanı düzeltmesi gerçek Premiere'de henüz denenmedi.** Bir şablonda yazı değişmezse Essential Graphics'ten elle düzenleyebilirsin.
- **Yeni Pro içerikleri (14 AutoCaptions MOGRT'i ve 5 başlık MOGRT'i) içerik bulutu güncellendikten sonra panele iner.** O zamana kadar vitrinde önizlemeleri görünür.
- **Bazı MOGRT'ler Suflo ile gelmeyen yazı tipleri kullanır** (ör. Tempting, Apple Garamond Italic, Tactic Sans Bold). Bilgisayarında yoksa Premiere benzer bir yazı tipiyle değiştirir; Essential Graphics'ten başka yazı tipi seçebilirsin.

## Suflo 3.4.2 — Yapay Zekâ sol menüde, menü daraltılabilir

### İyileştirildi
- **Yapay Zekâ artık sol menüde:** Claude ile çalışma (yapay zekâ köprüsü, MCP) Ayarlar'ın içinden çıktı; Altyazı ve Otomatik Kesim gibi sol menüde kendi **Yapay Zekâ** bölümü var (Pro). Köprüyü açma, bağlantı göstergesi, Düzenlemeye izin ver ve onay kartı bu bölümde. Büyük bir işlem onay beklediğinde panel bu bölüme geçer.
- **Sol menüyü daralt / genişlet:** Menünün üstündeki ok düğmesiyle araç listesi ikon rayına iner, böylece çalışma alanı genişler; yeniden basınca açılır. Tercih bu bilgisayarda hatırlanır; dar modda simgenin üstüne gelince aracın adı görünür.
- Araç ara (Ctrl+K / ⌘K): "mcp" ya da "claude" araması Yapay Zekâ bölümünü bulur.

## Suflo 3.4.1 — Söyle, Suflo uygulasın: yapay zekâ köprüsü artık deneysel değil

### Yeni
- **Premiere'de yeni bir çalışma biçimi: söyle, Suflo uygulasın (Pro).** Claude'a ne yapmak istediğini söyle; Suflo, desteklenen işlemleri Premiere'de uygulasın: sekans bilgilerini oku, marker ekle, altyazı işlerini başlat ve kurgu akışını hızlandır. Yapay zekâ köprüsü (MCP) artık "Deneysel" etiketi taşımıyor.
- **Kontrol sende:** **Düzenlemeye izin ver** kapalıyken asistan yalnız okur, hiçbir şeyi değiştiremez. Kesim gibi büyük işlemler varsayılan olarak panelde **Onayla / Reddet** kartıyla senin onayına gelir ve her zaman kopya sekansta yapılır. Köprü varsayılan olarak kapalıdır; kapattığın anda erişim kesilir. Genel bir Premiere kumandası değildir: yalnız Suflo'nun kendi işlerini yapar.
- **"Claude bağlı" göstergesi:** Ayarlar › Yapay zekâ köprüsü kartı artık üç durumu ayırır: "Köprü açık, Claude henüz bağlanmadı", "Claude bağlı" (son iletişim saatiyle; Claude Desktop ya da Claude Code adı yalnız istemci kendini tanıttığında gösterilir) ve "bağlantı kesildi". Claude kapanınca ya da 75 saniye haber gelmeyince eski bilgi "bağlı" diye gösterilmez.
- **Yerel oturum gerekir:** Bağlanmak için bu bilgisayarda çalışan Claude Desktop ya da Claude Code gerekir; claude.ai web sohbetleri ve bulut oturumları bu bilgisayardaki Premiere'e bağlanamaz. Kart ve güvenlik sayfası bunu açıkça söyler.

### Bilmen gerekenler
- Gerçek Premiere'de Windows'ta denendi: Claude ile sekans bilgisi okuma ve marker ekleme. macOS'ta henüz gerçek Premiere denemesi yapılmadı. Bilgisayarda Node 18+ gerekir.
- Köprüyü açmak Pro (köprü için deneme hakkı yok); her eylem ayrıca kendi Pro kapısından geçer. Güvenlik modeli: [suflo.app/mcp-guvenlik](https://suflo.app/mcp-guvenlik).

## Suflo 3.4.0 — Eğri, canlı sessizlik kesimi ve Araç ara

### Yeni
- **Eğri (Pro):** Sol menüde yeni **Eğri** sekmesi: Effect Controls'te bir özelliğe (Konum, Ölçek, Döndürme, Opaklık, efekt parametreleri) iki anahtar kare koy, playhead'i aralarına getir, eğriyi seç ve **Uygula**. 15 hazır eğri ya da düzenleyicide kendi çizdiğin eğri (en çok 8 nokta, Değer ve Hız görünümü, `cubic-bezier()` alanı, Yönü çevir / Ters çevir), canlı önizleme ve kendi önayarların. Premiere'in betikleri Bezier tutamaçlarını yazamadığı için Suflo eğriyi her kareye (ya da 2 / 4 karede bir) anahtar kare olarak yazar; uçlardaki iki anahtar karen değişmez. Seçili birden çok klibe birlikte uygulanır. **Geri al** yalnız Suflo'nun yazdığı ve hâlâ duran anahtar kareleri siler. Düzenlemek, önizlemek ve geri almak ücretsiz; anahtar karelerine uygulamak Pro (3 deneme hakkı).
- **Varışta yaylan (Pro):** Eğri sekmesinde yeni kart: hareket iniş anahtar karesine vardıktan sonra hedefi varış hızıyla orantılı biraz aşar, salınıp oturur (follow-through). Genlik, Frekans ve Sönüm canlı önizlenir; playhead'deki inişe ya da **Tüm varışlar** ile klipteki her inişe yazılır, sonraki anahtar kareyi ve klibin sonunu geçmez. Konum, Ölçek, Döndürme ve Opaklık'ta çalışır. Ayarlar ve önizleme ücretsiz; yazmak Eğri ile aynı Pro kapısından ve ortak 3 deneme hakkından.
- **Geçiş, Zoom ve Hareket önayarlarında eğri (Pro):** Üç sekmede küçük resimli **Eğri** seçicisi. Varsayılan **Otomatik** eskisiyle aynı sonucu verir; 15 hazır eğri, Eğri sekmesindeki eğri ya da kendi önayarların seçilebilir. Eğri seçmek ücretsiz; uygulamak aracın kendi Pro kapısından (Geçişler ve Zoom'da 3 deneme hakkı).
- **Hız Rampası'nda Özel eğri (Pro):** Yeni **Özel eğri** kartında kendi hız eğrini çiz (%10–%1000, en çok 8 nokta, sert basamak); hazır kartlardaki **Düzenle** (Ritme Rampa hariç) o eğriyi düzenleyiciye kopyalar. En çok 12 adlı özel rampa bu bilgisayarda saklanır. Düzenlemek ücretsiz; uygulamak Hız Rampası'nın kapısından (aynı 3 deneme hakkı).
- **Eğri paylaşım kodları:** **Kodu kopyala** eğriyi tek satırlık `SFC1.` koduna ve `suflo.app/egri` bağlantısına çevirir; kutuya bir kod, bağlantı ya da düz `cubic-bezier(a, b, c, d)` yapıştırıp **Yükle**. Önayarlar `.suflo-egri` dosyasına dışa / içe aktarılır, yeniden adlandırılır, sürükleyerek sıralanır; bir eğri aracının JSON dışa aktarmasındaki eğriler de alınır. Hız Rampası'nın özel rampaları da aynı kodla paylaşılır. Paylaşmak, içe / dışa aktarmak ücretsiz; uygulamak her aracın kendi kapısından geçer.
- **Otomatik Kesim: canlı eşik (Pro):** Sessizlikleri bul sesi bir kez çözer; **Eşik**, **Min. sessizlik**, **Tampon** ve yeni **Min. konuşma** kaydırıcıları kesim haritasını anında günceller, ffmpeg yeniden çalışmaz. Kesim çubuğunun altında ses dalgası ve eşik çizgisi var; **Otomatik** düğmesi eşiği klibin kendi sesinden önerir. **Kesimleri uygula** son ayarlarla bir kez doğrular, önizlemeden farklı kesim bulursa sormadan uygulamaz. Analiz ve kaydırıcılar hak düşürmez; hak yalnız başarılı Uygula'da düşer.
- **Sekans ve In/Out kesimi, korunan katmanlar (Pro):** Otomatik Kesim artık **Seçili klip**, **In → Out** ya da tüm **Sekans** üzerinde çalışır; seçtiğin ses katmanlarının karışımı dinlenir. **Kesilmeyecek katmanlar** bölünmez, silinmez, kaymaz: arka plan müziği kurgu kısalırken kesintisiz sürer. Adı müzik / music / bgm olan ses katmanı önceden işaretli gelir. Hiçbir katman kilitlenmez.
- **Kesimden sonra altyazı yeni kurguya uyar:** Otomatik Kesim ya da Konuşmadan kes uygulandıktan sonra kartta **Altyazıyı yeni kurguya uyarla**: paneldeki altyazı yeniden yazıya dökülmeden yeni kurgunun zamanlarına taşınır, kesilen kelimeler satırdan çıkar. Konuşmadan kes'te ayrıca **Altyazıya aktar**. Premiere'e daha önce eklenmiş altyazı izi kendiliğinden güncellenmez: uyarlanan belgeyi yeniden uygula. Eylem ücretsiz (kesimler Pro).
- **Güvenli kaldırma:** Geçişler › **Geçişi kaldır**, Hareket önayarları › **Önayarı kaldır** ve Zoom › **Zoom'u kaldır** yalnız Suflo'nun yazdığı ve hâlâ yerinde duran anahtar kareleri siler; sonradan eklediğin anahtar kare kalır, özellik Suflo'dan önceki değerine döner. Uygulamadan sonraki bildirimde **Geri al**. Kaldırmak her zaman ücretsiz.
- **Araç ara (Ctrl+K / ⌘K):** Üst çubuktaki büyüteç ya da Ctrl+K (macOS'ta ⌘K) tek bir arama kutusu açar: her araç ve sık eylemler ("Sessizlikleri bul", "Eğri uygula", "Ayarlar › Motor"…). Arama Türkçe karakter duyarsız; favoriler ve son kullanılan 8 araç başta. Eylemi seçmek düğmeyi bulup gösterir, kendiliğinden çalıştırmaz. Panel odaktayken Ctrl+K Premiere'in Kes kısayoluna gitmez; timeline'a tıklayınca Premiere'inki çalışır. Ücretsiz.
- **Model dosyası içe aktar:** Ayarlar › Motor: şirket ağı ya da internetsizlik model indirmeyi engelliyorsa modeli başka bir bilgisayarda indirip buradan seç. Dosya imzası ve boyutu denetlenir; katalog modeli SHA-256 ile doğrulanır, çevrimdışıysa "doğrulanmadı" diye sorulur; var olan model onaysız ezilmez. Ücretsiz.
- **Yapay zekâ köprüsü (MCP) · Deneysel (Pro):** Claude Desktop, Claude Code ya da başka bir MCP istemcisi Suflo'nun kendi üst düzey işlerini çalıştırabilir: bağlamı ve altyazıyı okuma, marker, altyazı oluşturma, sessizlik analizi; kesimler her zaman kopya sekansta, panelde Onayla / Reddet kartıyla (onay varsayılan olarak açık). Genel bir Premiere uzaktan kumandası değildir. **Köprü varsayılan olarak kapalı**; Ayarlar'dan sen açarsın. Yalnız bu bilgisayardan (127.0.0.1) ve her açılışta yeni bir jetonla bağlanılır; 30 dakika boşta kalınca kapanır. Açmak Pro (köprü için deneme hakkı yok); her eylem ayrıca kendi Pro kapısından geçer. Bilgisayarda Node 18+ gerekir. Güvenlik modeli: [suflo.app/mcp-guvenlik](https://suflo.app/mcp-guvenlik) (repoda `docs/mcp-guvenlik.html`).
- **Yenilikler penceresi:** 3.4'ü ilk açışta yeni özellikler tek ekranda; her biri tek tıkla ilgili bölümü ya da Araç ara'yı açar.

### İyileştirildi
- **Kurumsal ağlar:** HTTPS denetleyen şirket ağlarında sertifika hatası alan indirme bir kez de işletim sisteminin sertifika deposundaki köklerle yeniden denenir (Windows'ta HTTPS için güvenilen kökler, macOS'ta System.keychain; açıkça reddedilenler hariç); sertifika doğrulaması hiçbir zaman kapatılmaz. Ad bir DNS filtresine çözülüyorsa hata bunu söyler; ağ filtresinin döndürdüğü engel sayfası model diye kaydedilmez. Suflo Doctor › **Model kaynaklarını sına** model ve motor sunucularına ulaşılıp ulaşılmadığını gösterir.
- **Zoom'u kaldır** artık kayıtla çalışır: yalnız Suflo'nun zoom anahtar kareleri gider, senin Ölçek anahtar karelerin kalır. Kaydı olmayan (3.3'te uygulanmış) zoom'da eski yöntem önce onay sorar.

### Düzeltildi
- Otomatik Kesim: analizden sonra Premiere'de taşınan ya da kırpılan klipte, yeniden analiz etmeden **Kesimleri uygula**'ya basınca kesimler eski konuma düşüyor ve deneme hakkı gidiyordu; artık uygulanmaz, hak düşmez, "Sessizlikleri yeniden bul" denir.
- Konuşmadan kes: yazıya döktükten sonra taşınan ya da kırpılan klipte kesimler eski konuma gönderilmez; klibi yeniden yazıya dökmen istenir.
- Konuşmadan kes: **Kesimleri uygula**'ya çift tıklamak kesimleri iki kez gönderebiliyordu; artık uygulama sürerken ikinci tık yok sayılır.

### Geliştirici
- Yeni modüller (testli): `sessizlik`, `kesim-esle`, `kesim-altyazi`, `ease-curve`, `key-records`, `egri-model`, `egri`, `egri-secim`, `kayit-kaldir`, `arac-ara`, `ag-dayanim`, `model-ice-aktar`, `otomasyon`, `otomasyon-sunucu`, `otomasyon-panel`; bağımlılıksız MCP shim'i `mcp/suflo-mcp.js`. Host'ta `KS_easePeek / Scan / Bake / Undo`, `KS_removeSufloKeys` ve `KS_applyCuts`'ta korunan katmanlar ile kesim eşleme raporu; Eğri ve kaldırma sahte Premiere ile test ediliyor.
- Teşekkürler: Yumuşatma motoru (`js/ease-curve.js`) ve Hareket önayarı eğri tablosunun host tarafı (`KS_egriTabloDeger` / `KS_egriYogun`, `jsx/host.jsx`) Rebound'dan (MIT, Copyright (c) 2026 Rebound contributors) uyarlandı. Ayrıntılar `THIRD_PARTY_NOTICES.md`'de.

## Suflo 3.3.0 — Altyazı Efektleri ve YouTube indirici

### Yeni
- **Altyazı Efektleri:** Altyazı sekmesindeki 12 kartlık Suflo Stilleri galerisinin yerine kendi altyazı görünümünü kurduğun bir oluşturucu geldi. Altı hazır görünümden (Temiz, Vurucu, Canlı, Zarif, Glitch, Kutulu) biriyle başla, sonra istediğini değiştir: giriş animasyonu (Pop, Belirme, Yukarı kay, Aşağı kay, Zıpla), konuşulan kelimenin animasyonu (Zıpla, Titre, Glitch), kelime vurgusu ve rengi, yazı ve kontur rengi, kalın / italik, boyut, satır sayısı ve ekranda en çok kaç kelime görüneceği. Büyük önizleme Suflo'nun gerçek stil motorunun çıktısıdır, her ayarda tazelenir. Stil kodu, Marka Kiti, Şablonum ve Shorts Paketi aynı ayarı taşır. Eski kayıtlı stiller ve 3.2 stil kodları en yakın görünüme taşınır (yazı tipi, renk ve konum korunur). Premiere Şablonları (17 MOGRT) olduğu gibi duruyor. Düzenlemek ve önizlemek ücretsiz; timeline'a eklemek Pro (3 deneme hakkı, denemede küçük filigran).
- **Gölge, arka plan kutusu ve serbest konum:** Altyazı Efektleri'nde gölge (renk, opaklık, mesafe, yumuşaklık) ve her satırın arkasında arka plan kutusu. Yazıyı önizlemede sürükleyerek istediğin yere koy; hazır konumlara (Alt, Alt sol, Orta, Üst) kendiliğinden yapışır, ok tuşlarıyla ince ayar, çift tıkla hazır konuma dön.
- **7 yeni yazı tipi:** Bangers, Inter, Nunito, Poppins, Libre Caslon Display, Chakra Petch ve Exo 2. Yazı tipi listesi artık 13 font ve dört kategori (Kalın · iddialı, Modern · sade, Zarif · serif, Teknik · fütüristik); her seçenek kendi yüzüyle görünür. Yedi yeni fontun hepsi Türkçe ve Azerbaycanca harflerin tamamını içerir.
- **YouTube indirici (Pro):** Sol menüde yeni YouTube İndir. Bağlantıyı yapıştır, Bilgi al ile başlığı, kanalı ve süreyi gör (ücretsiz), sonra MP3, 720p, 1080p ya da 4K seç. Video Premiere'in doğrudan açtığı H.264 MP4 olarak gelir (4K gerekirse dönüştürülür) ve dosya projende **Suflo İndirilenler** kutusuna girer; timeline'a dokunulmaz. İlerleme, kalan süre ve İptal var. yt-dlp ilk kullanımda iner ve SHA-256 ile doğrulanmadan çalıştırılmaz. Yalnızca indirme hakkın olan içerik için: kendi videoların, izin aldığın ya da lisanslı içerik (ilk indirmede bir kez onay istenir). 3 deneme hakkı.
- **Premiere yerel çıktı (Pro) · Beta:** Altyazı Efektleri › Çıktı'da "Premiere yerel (render yok) · Beta" seçersen altyazı render beklemeden Premiere'in kendi klibi olarak eklenir; yazı ve zamanlar Premiere'de düzenlenebilir. Bu yol henüz gerçek Premiere'de denenmedi, bu yüzden varsayılan çıktı denenmiş **Video katmanı**. Premiere 2022 ve üstü; deneme hakkı her zaman filigranlı video katmanını ekler.
- **Yenilikler penceresi:** 3.3'ü ilk açışta yeni özellikler tek ekranda; her biri tek tıkla ilgili bölümü açar.

### İyileştirildi
- **Shorts Paketi altyazısı:** Short'lar Altyazı sekmesindeki efekti ya da bir hazır görünümü kullanır; noktalama, gölge, kutu ve serbest konum da gelir. Kapanış çağrısı sürüklenen altyazının karşı tarafına geçer.
- **Altyazı Efektleri sınırları:** Boyut 36–180, kontur 0–16 aralığına kırpılır; önizleme, stil kodu ve Shorts Paketi aynı değeri çizer. Kayıtlı Premiere şablonu bulunamazsa seçim boş kalmaz, Altyazı Efektleri'ne dönülür.
- **Uzun yerel transkripsiyon:** Yerel motorun süre sınırı sesin uzunluğuyla büyür; yavaş bilgisayarda 2–3 saatlik ses artık 2 saatte kesilmez.
- **Vekil sunucu:** Bulut altyazı, çeviri, yapay zekâ istekleri ve Pro lisansı da ayarlardaki vekilden geçer; açıkça yazılan :80 portu 8080'e çevrilmez.
- **Motor kurulumu:** Açılmayan motor yeniden indirilip onarılır; Hızlandırma kapatılınca CUDA dosyaları silinir (yaklaşık 600 MB boşalır). Doctor'un "Motoru onar"ı CPU derlemesini değiştirmez.

### Düzeltildi
- Hız Rampası: Dengeli kaynakta bazı klip uzunluklarında çıkan "Medya yetmedi" hatası; kayıtsız (seçimden) rampa kaldırmada %100 platonun ve bitişik rampanın yanlış ayrılması; L-cut / J-cut sesin uygulama ve kaldırmadan sonra kendi video parçasına yeniden bağlanmaması; iç içe sekans ve multicam kliplerin "grafik" diye reddedilmesi.
- Pro lisansı: Lemon Squeezy'nin geçici hatası (429 / 5xx) lisansı kaldırmıyor, çevrimdışı gibi sayılıyor. Lisans ve deneme hakkı kayıtları yazılırken eski dosya önce silinmiyor; yazma başarısız olursa eski kayıt yerinde kalıyor.
- Shorts Paketi: "Altyazı sekmesindeki efekt" Marka Kiti'yle yeniden birleştirilip elle yaptığın ayarları ezmiyor.
- macOS: libass'siz Homebrew ffmpeg'i varken Ayarlar Suflo'nun ffmpeg'ini kuruyor; Premiere Rosetta'da açıksa Homebrew doğru mimariyle çağrılıyor. Mac kurucusu, adında yıl olan açık Premiere'i (ör. Adobe Premiere Pro 2025) de fark edip uyarıyor.
- Windows yerel motor: Türkçe (ASCII dışı) sözlük ve dolgu ipucu bozuk karakterle gitmiyor.
- Karaoke ve kelime kelime altyazı: aynı anda başlayan kelimeler üst üste binmiyor.
- Caption Editor araması İngilizce "I" harfini de buluyor (I / ı / İ); kelime kelime belgede Çevir, kelime salatası üretmek yerine uyarıyor.
- Premiere 2020–2021'de anahtarlarda klavye odağı görünüyor.

### Geliştirici
- Yeni saf modüller (testli): `altyazi-efekt`, `caption-mogrt-json`, `youtube-indir`; YouTube indirici ve Premiere yerel yerleştirme sahte Premiere ile test ediliyor. Köprüde `K.run` süreç grubu: İptal ve zaman aşımı tüm süreç ağacını durdurur.
- Teşekkürler: Premiere yerel çıktının şablonu TranscriptAI'ın (Aktuğ Antika) altyazı şablonudur, yazarın izniyle pakette. yt-dlp (açık kaynak) pakette yok, ilk kullanımda GitHub'dan iner. Yeni fontlar Google Fonts'tan, SIL Open Font License 1.1 ile; lisans metinleri `fonts/` klasöründe. Ayrıntılar `THIRD_PARTY_NOTICES.md`'de.

## Suflo 3.2.0 — Hız rampası ve daha iyi altyazı

### Yeni
- **Hız Rampası (Pro):** Sol menüde yeni Hız Rampası. Klibi ya da In/Out aralığını seç, 11 eğriden birini seç (Ağır Çekim Dalışı, Darbe, Hızlı Giriş, Hızlı Çıkış, Doruk Anı, Atılım, Zaman Bükümü, Nabız, Vites, Süzülme ve müziğin vuruşlarında yavaşlayan Ritme Rampa) ve uygula. Premiere, Zaman Yeniden Eşleme'yi eklentilere açmadığı için Suflo aralığı kısa parçalara böler ve her parçaya kendi hızını yazar; hızları Hız/Süre'den değiştirebilirsin. Klibin yeri ve süresi değişmez: altyazı, müzik, marker ve sonraki klipler kaymaz. Yumuşak, Doğrusal ya da Basamaklı geçiş, yoğunluk ve parça sayısı, yavaş parçalarda kare harmanlama ya da optik akış, darbe anını playhead'e hizalama; ilk denemede sekans önce kopyalanır. Ctrl+Z yerine **Rampayı kaldır** klibi tam %100 hızlı tek klibe, boşluk bırakmadan döndürür (panel kapanıp açılsa da). Eğri kartları ve önizleme ücretsiz; uygulamak Pro (3 deneme hakkı).
- **Canlı altyazı, İptal ve kalan süre:** Yerel motor çalışırken bulduğu satırlar Altyazı oluştur'un altında akarak görünür; durum satırı yüzdeyi ve kalan süreyi söyler. İş sürerken **İptal** her şeyi anında durdurur ve geçici dosyaları siler; ekrandaki altyazı olduğu gibi kalır. Motor, model ve ffmpeg indirmeleri ile Otomatik Kesim'in sessizlik analizi de iptal edilebilir; yarım indirme yeniden başlatınca kaldığı yerden sürer.
- **Okunabilir altyazı düzeni:** Yeni **2 satır × 42 (YouTube/TV)** seçeneği. Satırlar duraklamada ve cümle sonunda kırılır, "mi?" gibi tek kelimelik artık satır kalmaz, iki satır dengeli bölünür. İsteğe bağlı kelime sınırı; Ayarlar › Altyazı'da en kısa / en uzun ekran süresi ve "Kısa parçaları birleştir". Caption Editor'da Shift+Enter satırın içinde alt satıra geçer; metni düzeltince kelime zamanları kaybolmaz.
- **Ölçülmüş kelime zamanları:** Yerel motor artık her kelimenin gerçek zamanını ölçer. Kelime kelime ve karaoke altyazı tek transkripsiyonla gelir (ikinci tur yok); kelime stillerinde vurgu, sözcük söylendiği anda yanar. Yerel motorda "Motor bu metinden emin değil" uyarısı geri geldi.
- **Hızlı ya da En doğru:** Ayarlar › Çözme ile yerel motorda hız ile doğruluk arasında seç (varsayılan En doğru). Kelime tabanlı altyazıda isteğe bağlı **Hassas kelime zamanlaması (DTW)**; model ya da motor derlemesi desteklemiyorsa kendiliğinden kapanır.
- **Çevrimdışı İngilizce çeviri (Pro):** Dil satırında "İngilizceye çevir (çevrimdışı)": konuşma internetsiz İngilizce altyazıya döner (Small ve Large modeller). 3 deneme hakkı.
- **Yenilikler penceresi:** 3.2'yi ilk açışta yeni özellikler tek ekranda; her biri tek tıkla ilgili bölümü açar.

### İyileştirildi
- **Ses etiketleri altyazıya girmez:** [Müzik], (alkış), ♪ ve [BLANK_AUDIO] gibi konuşma dışı etiketler atılır; konuşmalı satırda yalnız etiket silinir. Erişilebilirlik için Ayarlar › Altyazı › Ses etiketlerini koru.
- **Sessiz ses uyarısı:** Ses neredeyse tamamen sessizse (kapalı ya da sessize alınmış ses katmanı) Suflo motor çalışmadan önce sorar; boşa transkripsiyon ve API kotası harcanmaz.
- **Suflo Doctor:** Premiere, Altyazı motoru, Pro Cloud ve Presetler çipleri taramadan önce nötr, taramadan sonra gerçek sonucu gösterir (yeşil / sarı / kırmızı). Yeni satırlar: etkin çözme modu, DTW desteği ve Hız Rampası'nın kullandığı Premiere yetenekleri.
- **Dışa aktarma:** SRT ve VTT iki satırlı altyazıyı tek altyazı bloğuna yazar; satır modunda ASS karaoke (Pro) gerçek kelime zamanlarından.

### Düzeltildi
- Dar panelde sol menü adları kelime ortasından bölünmüyor ("Diğer Animasyonla / r"); uzun açıklama alttaki öğenin üstüne taşmıyor.
- Suflo Doctor'da Premiere çipi her zaman yeşil, ötekiler gri görünüp "sorun var" gibi okunuyordu.
- Uzun altyazı satırı bölünürken bir parça satır uzunluğunu aşabiliyordu; artık aşmıyor.

### Geliştirici
- Yeni saf modüller (testli): `speedramp`, `whisper-words`, `whisper-akis`, `whisper-args`, `caption-layout`, `sessiz-ses`; Hız Rampası host işlevleri sahte Premiere + QE ile test ediliyor.
- `tools/motor-kiyas.js`: Hızlı / En doğru / DTW için gerçek zaman çarpanı ve kelime hata oranı kıyası.
- Testler Windows CRLF checkout'ta ve ffmpeg 9'da da kararlı; paket `LICENSE` ve `THIRD_PARTY_NOTICES.md`'yi içeriyor, yayın doğrulaması ikisini de arıyor.
- Kelime zamanı ayrıştırma, ses etiketi kalıpları ve dengeli satır sarma Raunen'den (MIT, © 2026 Jacob Szczepaniak) uyarlandı; ayrıntılar `THIRD_PARTY_NOTICES.md`'de.

## Suflo 3.1.0 — Shorts, podcast ve marka

### Yeni
- **İlk altyazın 2 dakikada:** İlk açılışta 4 adımlı rehber: hızlı küçük model, örnek klipte deneme, stil önizlemesi ve ücretsiz Groq anahtarı sihirbazı (panodan al, doğrula). AI düğmelerinde "anahtar gerekli · 1 dk" kısayolu.
- **Tek Tık Shorts Paketi (Pro):** Viral anlar kartlarında "Pakete al", sonra **Paketi oluştur**: her an için 9:16 sekans, seçtiğin Suflo Stilinde altyazı (yeniden yazıya dökmeden), kanca başlığı, ilerleme çubuğu, kapanış çağrısı ve Marka Kiti logosu. Her Short için YouTube Shorts, TikTok ve Reels başlığı, açıklaması ve hashtag'leri; paylaşım paketi proje klasörüne `.txt` ve `.csv` olarak yazılır. Yarım kalan paket **Devam et** ile kaldığı yerden sürer.
- **Podcast Modu (Pro):** Yeni Podcast sekmesi. Her konuşmacının kendi mikrofonu varsa konuşan kişiye kamera kesimini kendiliğinden yapar (2–4 konuşmacı, isteğe bağlı geniş plan). Ritim ayarları canlı önizlenir, kopya sekansta uygulanır; ses katmanlarına dokunulmaz. Suflo Stillerinde her konuşmacının altyazısı kendi renginde.
- **Viral Skor 2.0:** Viral anlara açıklamalı 0–100 puan (kanca, bağımsızlık, duygu, değer, kapanış), tür, adet ve "ne arıyorsun?" odağı. Klipler cümle ortasında başlamaz ya da bitmez; kartta ±1 cümle düğmeleri ve 3 kanca başlığı önerisi.
- **Tek tık temizlik:** Konuşmadan kes artık **tekrar çekimleri** ve yarım başlangıçları gruplar, her grupta bir çekim bırakır (son, en uzun ya da en akıcı; elle de seçilir). İsteğe bağlı senaryo hizalaması, AI ile benzer anlatımlar, Ayarlar'da ek dolgu sözcükleri. Transkript önbelleği aynı klibi yeniden yazıya dökmez.
- **Marka Kiti ve stil kodları:** Suflo Stillerinde ince ayar (yazı tipi, renkler, punto, konum, 9:16'da platform arayüzünden kaçınma). Ayarlar'daki **Marka Kiti** yazı tipini, renklerini ve köşe logonu her stile ve kanca başlığına uygular. **Stili paylaş** tek satırlık bir kod ve `suflo.app/stil` bağlantısı verir; kodu yapıştıran aynı görünümü alır.
- **Pro'yu dene:** Kodla çalışan her Pro aracına kendi videonda 3 deneme hakkı; süresi dolmaz, hak yalnız işlem başarıyla bitince düşer. Deneme stilli katmanlarında küçük bir suflo.app filigranı olur; Pro'yu alınca temiz yeniden oluşturulur. Shorts Paketi ve Podcast Modu denemeye açık değil.
- **Davet et, kazan:** Ayarlar'da davet kartı. Pro sahibine kişisel kod (arkadaşına indirim), 1 ve 3 davette panele kendiliğinden inen ödül paketleri. Ücretsiz sürümde kişisel bilgi taşımayan paylaşım bağlantısı.
- **English (beta):** Arayüz artık İngilizce de; Ayarlar › Destek › Arayüz dili. Yeniden yüklemeden geçer; Premiere'deki bin ve marker adları değişmez.
- **Yenilikler penceresi:** 3.1'i ilk açışta yeni özellikler tek ekranda; her biri tek tıkla ilgili bölümü açar.

### İyileştirildi
- **Paylaşım metni:** YouTube açıklamasına isteğe bağlı "Suflo ile yapıldı" kredi satırı (karakter sınırına takılınca ilk o düşer).
- **Stil adları:** Clean Pill ve Bold Box olarak yenilendi; kayıtlı tercihler aynen çalışır, render çıktısı değişmedi.
- **Kurulum:** Suflo-Kur.bat / .command Türkçe ve İngilizce yazar; onayda E/e ve Y/y kabul edilir.
- **Premiere hata metinleri** İngilizce arayüzde İngilizce; onay ve klasör seçme pencereleri arayüz dilinde.
- **Konuşmadan kes:** "Otomatik" dilde dolgu ipucu arayüz diline göre seçilir; "Yalnız kesilecekleri dinle" ile yalnız kesilecek parçalar çalar.
- **Panel görünmüyor** rehberi sitede (Extensions (Legacy) yolu dahil).

### Düzeltildi
- Kurulum onayında **Y** (Yes) artık kurulumu iptal etmiyor.
- Viral anlarda eski sekans bağlamı Önizle / Shorts düğmelerini yanlışlıkla kilitlemiyor; etkin sekans bilinmiyorsa Premiere'e yazılmıyor.
- Rehberin stil adımında ücretsiz kullanıcının denediği stil, kapatınca önceki görünüme dönüyor.
- Deneme hakları geçici dosya okuma hatasında silinmiyor.

### Geliştirici
- Yeni saf modüller (testli): `retakes`, `transcript-cache`, `shorts-paket-plan`, `shorts-ekler`, `multicam`, `marka-kiti`, `style-share`, `deneme`, `filigran`, `overlay-render`, `referral-core`, `davet`, `pricing`, `diller`, `onboarding-steps`.
- Stil motoru varsayılan çıktısı 144 durumluk özetle bayt bayt korunuyor; Shorts Paketi ve Podcast Modu gerçek ffmpeg'li uçtan uca testlerle denetleniyor.
- Davet ödülleri sunucu kanalı yalnız 3.1.0 ve üstü istemcilere açılır; eski istemciler etkilenmez.

## Suflo 3.0.0 — Yapay zekâ ile kurgu

### Yeni
- **Viral anlar (Shorts bulucu):** Uzun videonun altyazısından yapay zekâ, kancayla başlayan ve tek başına anlaşılan 15–60 sn'lik anları puanlayarak bulur. Tek tıkla In/Out ayarla ya da kırmızı, süreli marker olarak ekle.
- **Konuşmadan kes:** Kesim sekmesinde klibi kelime kelime yazıya döker; *ııı, eee, hmm* gibi dolgu seslerini, *"ben ben"* tekrarlarını ve uzun duraksamaları işaretler. Bir kelimeye tıkla, videodan da çıksın. Kopya sekansta uygulanır, orijinal bozulmaz. Türkçe, Azerice, İngilizce ve Rusça. **▶ Dinle** ile sonucu uygulamadan önce panelde duy (Otomatik Kesim'de de var).
- **Suflo Stilleri:** Kendi stil motorumuzla **12 animasyonlu altyazı stili** — yeni Hormozi, Neon, Daktilo, Zıplayan ve Karaoke Dolgu dahil. MOGRT gerekmez; seçince canlı önizleme oynar, "ile ekle" altyazıyı şeffaf video katmanı olarak timeline'a koyar. Premiere şablonları da yanında durur.
- **Geçişler:** Yeni sekme. Playhead'i kesime getir, tek tıkla 13 geçişten birini uygula: zoom, whip (4 yön), itme, zıplama, punch, sarsıntı, karartma, yumuşak geçiş. Eklenti veya ayar katmanı gerekmez; keyframe'ler Premiere'de düzenlenebilir.
- **Bölümler (YouTube):** Altyazıdan bölüm önerir, istersen AI ile başlık atar, YouTube kurallarını (0:00, en az 3 bölüm, 10 sn) denetler. Açıklamaya kopyala ya da timeline'a Chapter marker'ı olarak ekle.
- **B-roll önerileri:** Yapay zekâ konuşmada ara görüntü konacak anları ve stok sitelerinde aranacak İngilizce kelimeleri bulur; yeşil süreli marker olarak eklenir, Pexels / Pixabay araması tek tıkla açılır.
- **Paylaşım metni (YouTube / Instagram Reels / TikTok):** YouTube için transkriptten 5 başlık önerisi, bölümleri içeren hazır açıklama, 500 karakter sınırına uygun etiketler ve 3 hashtag; Reels ve TikTok için kanca ilk satırı, açıklama ve 5 hashtag (2200 karakter). Bölümler kutusunda, ücretsiz; Groq anahtarı gerekir.
- **Çok dilli SRT paketi:** Altyazıyı seçtiğin dillere (EN, DE, AR, ES, FR, RU, PT, IT…) tek seferde çevirip her dil için ayrı SRT yazar — YouTube'da çok dilli altyazı için. Ekrandaki altyazı değişmez; büyük harf kuralı her dilin kendi kuralıyla.
- **Otomatik emoji:** Altyazı satırlarına anlamına göre seyrek emoji ekler; Türkçe eklerini tanır, art arda ve tekrar emoji koymaz. Ctrl+Z ile geri alınır.
- **Anahtar kelime vurgusu:** Altyazıda `*kelime*` yazdığın ya da **Otomatik vurgu**nun seçtiği kelimeler (sayılar, para, yüzde ve satırın en önemli kelimesi) tüm Suflo Stillerinde sürekli vurgu renginde görünür. SRT, VTT ve normal caption izinde yıldızlar otomatik temizlenir. Vurgulu kelimeler **Otomatik Zoom**'da punch-in, **Akıllı SFX**'te efekt noktası olur.
- **Kanca başlığı:** Shorts/Reels açılışı için animasyonlu başlık kartı (Kutu, Şerit, Sade, Neon, Etiket). Playhead'e ya da Viral anlar kartından o anın başına tek tıkla şeffaf katman olarak eklenir; `*kelime*` vurgu renginde; **AI ile öner** transkriptten 5 başlık yazar. Önizleme ücretsiz.
- **Shorts sekansları:** Viral anlardan tek tıkla her an için ayrı sekans (Proje panelinde "Suflo Shorts" kutusu); istersen Premiere Auto Reframe ile 9:16 dikey kopyası da çıkar. Orijinal sekansa dokunulmaz. Bir Shorts sekansını açınca altyazısı ana videonun transkriptinden tek tıkla gelir — yeniden yazıya dökmek gerekmez.
- **Sesi iyileştir:** Seçili klipte uğultu ve oda gürültüsünü azaltır, sesi YouTube (−14), podcast (−16) ya da yayın (−23 LUFS) seviyesine getirir. Temiz ses klibin altına yeni kanala gelir; gürültü azaltıcının gecikmesi ölçülüp telafi edildiği için dudak senkronu kaymaz. Orijinal ses silinmez, kapatılır.
- **9:16 için ayarlı stiller:** Dikey sekansta altyazılar TikTok/Reels/Shorts arayüzünün üstünde kalır, uzun kelimeler kadraja sığar; önizleme sekans oranında oynar ve **Shorts güvenli alanı** kırmızıyla gösterilir.
- **Sahne algılama:** Kesim sekmesinde. Uzun kayıtlarda ve hazır videolarda sahne değişimlerini görüntüden bulur; marker at ya da seçili klibi sahnelerde böl — müzik katmanına dokunulmaz.
- **Vuruşlarda böl:** Ritim sekmesinde müziği analiz et, B-roll'u seç, tek tıkla vuruşlarda kes.
- **Çift dilli altyazı:** Çeviriden sonra "çift dilli" anahtarıyla SRT/VTT ve altyazı izi orijinal + çeviriyi alt alta yazar.
- **Yenilikler penceresi:** 3.0'ı ilk açışta yeni özellikler tek ekranda; her biri tek tıkla ilgili bölümü açar.
- **Yeni diller:** Konuşma dili ve çeviri için Almanca, Arapça, İspanyolca, Fransızca, Portekizce, İtalyanca; çeviride ayrıca Felemenkçe ve Japonca.

### Düzeltildi
- Bulut altyazı ve çeviride **Türkçe harflerin (ş, ğ, ü…) "�" olarak bozulması** giderildi.
- **Montserrat kullanan altyazı stilleri** (CapCut Clean, SaaS Glass, Premium) libass'te yanlış fontla (DejaVu) çiziliyordu; artık gerçek Montserrat Bold kullanılıyor.
- "Konuşma bulunamadı" hatasında editör ekranı ile altyazı listesi ayrışmıyor; önceki iş korunuyor.
- Çeviri sürerken elle düzeltilen satırların üzerine artık yazılmıyor.
- Zamanı bozuk gelen bulut altyazı satırları SRT'ye sızmıyor.
- Uzun Premiere işlemleri (ses dışa aktarımı) sırasında arka plan sorguları birikmiyor.
- "#", "%" veya "'" içeren klasör/kullanıcı adlarında önizlemeler bozulmuyor; klip adındaki görünmez karakterler panel yanıtını bozmuyor.
- Aynı adlı iki sekans artık birbirine karışmıyor.
- Eski geçici render ve önizleme klasörleri otomatik temizleniyor.

### Güvenlik
- Pro içerik indirme izni artık cihaza bağlı; dosya indirmeye istek sınırı eklendi.
- Pro lisans önbelleği ve yapılandırması kolay atlatılamayacak şekilde sıkılaştırıldı.
- Güncelleme dosya adı komut satırına güvenli biçimde veriliyor; yayın kontrolü preset ve video dosyası sızıntısını da yakalıyor.
- **Otomatik güncelleme** indirilen dosyayı GitHub'ın SHA-256 özetiyle doğruluyor; uyuşmazsa kurmuyor.
- **Whisper modelleri** indirildikten sonra HuggingFace'in SHA-256 değeriyle doğrulanıyor; bozuk model kurulu sayılmıyor.

### Geliştirici
- Testler her push'ta Windows, macOS ve Linux'ta GitHub Actions ile çalışıyor (`node tools/test.js`).
- Yeni saf modüller (testli): `caption-text`, `textcut`, `chapters`, `auto-emoji`, `transitions`.

## Suflo 2.9.9 — Türkçe karakterli kullanıcı adı düzeltmesi

- **Düzeltildi:** Windows kullanıcı adında Türkçe/aksanlı karakter olan makinelerde (örn. `C:\Users\BASIN TEKNİK\...`) yerel motor model yolunu bozuk okuyor ve `kod=3221226505` ile çöküyordu (#7). Whisper'a giden model, ses, çıktı ve VAD yolları artık ASCII-güvenli 8.3 kısa yol olarak veriliyor; 8.3 adlarının kapalı olduğu disklerde girdi bir kez ProgramData altındaki ASCII önbelleğe kopyalanıyor.
- ffmpeg bu sorundan etkilenmiyordu; koruma yalnızca whisper-cli argümanlarına uygulanır. Gerçek Türkçe adlı klasörle çalışan 13 sınamalık regresyon testi eklendi.

## Suflo 2.9.8 — Pro vitrini artık gerçekten dolu

- Ücretsiz kullanıcılar Pro içerikleri bilgisayarlarında kurulu olmasa bile tüm premium kütüphaneyi dolu ve kilitli görür: **84 yazı animasyonu, 17 altyazı stili, 123 grafik/sahne animasyonu ve 35 CTA butonu**.
- **1.076 SFX**, **30 Motion BG** ve **290 preset** sayıları Suflo açıldığı anda görünür. SFX koleksiyonları ile Motion BG kartları da satın almadan önce güvenli önizleme olarak incelenebilir.
- Her kategori kendi içeriğini ve faydasını anlatan ayrı satış başlığına kavuştu; kullanıcı doğrudan ilgili Pro özelliği için **749 TL tek ödeme** ekranına gider.
- Ücretli MOGRT, ses ve video kaynakları public pakete eklenmedi. GitHub sürümünde yalnız küçük WEBP/WEBM önizlemeleri bulunur; gerçek Pro içerikleri lisans etkinleşince özel içerik bulutundan gelir.
- Büyük yerel arşiv taramaları açılıştan kaldırıldı. Sayaçlar ve vitrin anında gelir; gerçek dosyalar yalnız ilgili bölüm açıldığında tembel yüklenir.

## Suflo 2.9.7 — Premiere 26.3 bağlantı düzeltmesi

- Premiere Pro 26.3.2'de, özellikle macOS CEP panelinde ilk `pointerdown` olayının kaybolmasıyla üst çubuğun sürekli **bağlanıyor** kalması düzeltildi.
- Bağlantı yokken paneldeki tıklama ve klavye etkileşimleri güvenli bir anlık yeniden deneme başlatıyor; proje açılışındaki ağır arka plan yoklaması geri getirilmiyor.
- Suflo Doctor Premiere bağlantısını doğruladığında ana Altyazı ekranının klip/sekans bağlamı da hemen yenileniyor. Doctor yeşilken **Altyazı oluştur** düğmesinin pasif kalması giderildi.

## Suflo 2.9.6 — Normal veya stilli, karar senin

- Caption Editor sonucunda iki bağımsız ekleme yolu artık aynı anda görünüyor: **Normal altyazı izi ekle** ve **Stil seçerek ekle**.
- Bir MOGRT stili seçmek normal Premiere caption yolunu artık değiştirmiyor veya gizlemiyor. Kullanıcı aynı altyazıyı düzenlenebilir normal caption izi olarak her zaman ekleyebiliyor.
- Stil seçildiğinde ikinci düğme seçilen şablonun adıyla açılıyor ve yalnız animasyonlu MOGRT yerleştirme yolunu çalıştırıyor.
- Kalite uyarıları ve tekrar uygulama onayları normal ve stilli yollar için ayrı tutuluyor; bir yolun onayı diğerini yanlışlıkla tetiklemiyor.
- Dar Premiere panellerinde iki seçenek alt alta, geniş panellerde yan yana ve okunaklı biçimde yerleşiyor.

## Suflo 2.9.5 — Tek altyazı motoru ve Suflo Caption Editor

- Kullanıcının karşısındaki yerel/bulut motor karmaşası kaldırıldı. Yeni **Suflo Altyazı Motoru** en doğru kurulu modeli ve GPU'yu kullanır; yerel çekirdek çalışmazsa yalnız önceden ayarlanmış güvenli bulut yedeğine geçer.
- Yerel transkripsiyonda daha isabetli sonuç için beam search ve en güçlü kurulu model önceliği getirildi. Proje sözlüğündeki isimler, markalar ve özel terimler artık motorun ilk dinleme yönlendirmesine de ekleniyor.
- Yeni **Suflo Caption Editor**; kalite puanı, kelime ve okuma hızı istatistiği, düşük güvenli metinler, çakışan zamanlar, aşırı hızlı ve uzun satırlar için canlı uyarılar gösteriyor.
- Arama, yalnız sorunlu satırları gösterme, tek tıkla nizami metin/zaman düzeltme, zaman koduna tıklayıp playhead'i götürme, 50 adımlı geçmiş ve otomatik taslak kaydı eklendi.
- Kullanıcının yaptığı tek kelimelik düzeltmeler proje sözlüğüne öğretilebiliyor; sonraki altyazılarda hem transkripsiyon öncesi hem sonrasında kullanılıyor.
- İsteğe bağlı **AI metin kontrolü** zaman kodlarını ve satır sayısını değiştirmeden yalnız yazım, noktalama ve bariz konuşma tanıma hatalarını denetliyor.
- Enter ile böl, Alt+Enter ile yeni satır ekle, Ctrl+Enter ile sonraki satıra geç gibi hızlı düzenleme kısayolları eklendi.
- Kritik okuma hızı, zaman veya güven sorunu bulunan altyazılar timeline'a uygulanmadan önce Suflo açıkça uyarıyor; sorunlu sonuç artık fark edilmeden sekansa gitmiyor.

## Suflo 2.9.4 — Hızlı açılış ve yeni Suflo Doctor

- Premiere projesi açılırken büyük MOGRT, SFX, emoji ve Motion BG arşivleri artık aynı anda taranmıyor. Suflo önce hafif arayüzünü açıyor; kütüphaneler yalnız ilgili bölüme girildiğinde yükleniyor.
- Panel, proje veya çalışma alanı açılışında Premiere'e aralıksız bağlam sorgusu göndermiyor. Canlı klip/sekans takibi kullanıcı panelle etkileşince başlıyor.
- Yüzlerce MOGRT önizlemesi aynı anda oynatılmıyor; hareketli önizleme kartın üzerine gelince yükleniyor. Büyük kütüphanelerde ilk açılış ve kaydırma belirgin biçimde hafifledi.
- **Suflo Doctor** baştan tasarlandı: yabancı kalkan simgesi ve uzun banner görünümü kaldırıldı; gerçek Suflo amblemi, kompakt kontrol kapsamı ve tek satırlık tarama aksiyonu getirildi.
- Doctor'ın tarama, güvenli onarım ve rapor kopyalama mantığı korundu. Tarama sırasında buton griye düşmek yerine markalı işlem durumunu gösteriyor; sonuçlar daha okunaklı bir tanı kartında açılıyor.

## Suflo 2.9.3 — Pro vitrini ve daha kısa satın alma yolu

- Ücretsiz kullanıcılar artık Pro dosyaları bilgisayarlarında olmasa bile **17 gerçek altyazı stilini** Stil bölümünde kilitli olarak görüyor; 17 kartın tamamında MOGRT'ın kendi hareketli önizlemesi oynuyor.
- Creator Punch, Karaoke, Glitch, Typewriter ve diğer stiller satın almadan önce incelenebiliyor. Pro etkinleşince vitrin kartları kayboluyor ve aynı alanda gerçek 9:16, 16:9 veya 1:1 dosyaları kullanıma açılıyor.
- Stil kartı ve altyazı sonucu, genel bir satış mesajı yerine **17 stil · 3 oran · 51 MOGRT** değerini anlatan özelliğe özel Pro penceresini açıyor.
- Suflo.app'te altyazı stilleri Pro galerisinin ilk sekmesine taşındı; masaüstü ve mobilde sekiz gerçek animasyon örneği gösteriliyor, eski 7 stil metni güncel 17 stil iş akışıyla değiştirildi.
- Web ödeme akışı Lemon Squeezy'nin sayfa içi güvenli penceresiyle açılıyor. Panel ve web siparişleri, kişisel veri toplamadan siparişe kaynak/özellik/sürüm bilgisi ekliyor; böylece hangi Pro özelliğinin satış getirdiği ölçülebiliyor.
- Public kurulumda yalnız yaklaşık 0,36 MB'lık WEBP/WEBM önizlemeleri bulunuyor; ücretli MOGRT dosyaları GitHub paketine girmiyor ve lisanslı Pro Bulutu'nda kalıyor.

## Suflo 2.9.2 — 17 gerçek altyazı stili

- **Stil** bölümü geri geldi; artık Suflo'nun eski sentetik stil kartlarını değil, Pro İçerik Bulutu'ndan lisanslı kullanıcıya otomatik inen gerçek altyazı MOGRT'larını kullanıyor.
- Captioneer koleksiyonundaki 51 dosya arayüzde tekrarlanmıyor: **17 stil tek kart** olarak görünüyor; Suflo sekansa göre 9:16, 16:9 veya 1:1 varyantını arka planda otomatik seçiyor.
- Typewriter, Tiktok, Spinning, Slide, Slant, Obviously, Mr Beast, Motion Blur, Marker, Karaoke, Glitch, Emphasis, Comic, Clean, Block, Arch ve Akira stilleri destekleniyor.
- Seçilen şablon her altyazı cümlesine gerçek MOGRT klibi olarak yerleşiyor; metin düzenleniyor, başlangıç/bitiş süreleri korunuyor ve yarım kalan işlem güvenle geri alınıyor.
- Stil kartları ücretsiz kullanıcıda **Pro kilitli** görünür; etkin Pro lisansıyla tek tıkla tüm altyazılara uygulanır.
- Pro kullanıcı paketi yeniden kurmaz: 51 yeni MOGRT yalnızca bir kez, yaklaşık 99 MB'lık delta güncelleme olarak otomatik eşitlenir. Premiere'e önceden kurulmuş uyumlu yerel şablonlar da kullanılmaya devam eder.
- Uyumlu şablon bulunmayan sistemlerde boş ekran yerine açık bir kurulum durumu gösterilir.

## Suflo 2.9.1 — Creator Studio, Suflo Doctor ve güvenilir Pro araçları

- Arayüz baştan sona daha sakin, minimal ve marka moruna uyumlu bir **Creator Studio** diline geçirildi; dar Premiere panellerinde ikon rayına dönüşerek yatay taşmayı önlüyor.
- Yeni **Suflo Doctor**; Premiere bağlantısını, FFmpeg'i, yerel motor/modeli, GPU'yu, Pro içeriklerini ve kütüphaneleri tek taramada denetliyor, güvenli onarım seçenekleri sunuyor.
- **Smart SFX 2.0**; Sade/Dengeli/Enerjik yoğunluk, güven puanı, üç alternatif, toplu timeline ekleme ve sarılabilir gerçek dalga önizlemesi getiriyor.
- **Auto Zoom**, altyazıdaki cümle dönüşleri, duraklamalar, sayılar ve vurgulardan AutoCut benzeri karar noktaları çıkarıyor; hızlandırılmış ve yavaşlatılmış kliplerin timeline süresini doğru kullanıyor.
- Stil Motoru v3'e gerçek katman ve hareket üreten **Creator Punch**, **CapCut Clean** ve **SaaS Glass** eklendi; gömülü Türkçe fontlarla render hattında doğrulandı.
- Premiere'in yerel Graphic Templates klasöründeki Captioneer altyazıları ayrı ve açıkça **Pro** işaretli **Altyazı Şablonları** bölümünde tutuluyor. Ücretsiz kullanıcılar şablonları görebiliyor; timeline'a ekleme lisans kapısından geçiyor.
- Premiere'de hata veren eski `Subtitle 01–05` kalıntıları Suflo kütüphanesinde gösterilmiyor; gerçek Captioneer 16:9, 9:16 ve 1:1 şablonları korunuyor.
- Karışıklık yaratan **Stil Katmanı** bölümü ve eski katman uygulama düğmesi Altyazı ekranından kaldırıldı. Düzenlenebilir Premiere caption izi için tek ve net **Sekansa uygula** akışı kaldı.
- Büyük `.prfpset` efektlerinde değişmeyen değerler tekrar yazılmıyor ve Effect Controls paneli yalnız son anahtar karede yenileniyor. İlk uygulamada dakikalar süren bekleme kaldırıldı; motor yalnız doğruladığı klip ve parametreler için başarı bildiriyor.

## Suflo 2.9.0 — Creator Studio

- Arayüz baştan sona daha sakin, minimal ve marka moruna uyumlu bir **Apple tarzı creator studio** diline geçirildi; 560 px altındaki Premiere panellerinde ikon rayına dönüşerek yatay taşmayı önlüyor.
- Altyazı Stil Motoru v3'e gerçek katman ve hareket üreten **Creator Punch**, **CapCut Clean** ve **SaaS Glass** eklendi. Yedi stilin tamamı gömülü Türkçe fontlarla gerçek libass render hattında doğrulandı.
- Premiere'in yerel Graphic Templates klasörü otomatik taranıyor; kurulu Captioneer altyazı MOGRT'ları taşınmadan **Altyazı Şablonları** bölümünde görünür. Logo, yorum, lower third, liste, ikon ve podcast şablonları artık yanlışlıkla Yazı Animasyonları'na düşmüyor.
- **Smart SFX 2.0**, daha geniş anlamsal vurgu kuralları, Sade/Dengeli/Enerjik yoğunluk, güven puanı, üç alternatif, toplu timeline ekleme ve sarılabilir gerçek dalga önizlemesi getiriyor. Analiz yerelde kalıyor.
- **Auto Zoom**, altyazıdaki cümle dönüşleri, duraklamalar, sayılar ve vurgulardan AutoCut benzeri karar noktaları çıkarıyor; hızlandırılmış/yavaşlatılmış kliplerde timeline süresini doğru kullanıyor.
- `.prfpset` motoru `AE.` matchName farklarını ve normal timeline/QE klip dizini kaymalarını gideriyor; efekt Premiere tarafından listenin arasına eklense bile doğru bileşeni bulup yalnız gerçek parametre yazıldıysa başarı bildiriyor.

## Suflo 2.8.7 — Suflo Doctor

- Yeni **Suflo Doctor**, Premiere bağlantısını, FFmpeg'i, yerel motor/modeli, GPU'yu, Pro içerikleri, gerçek `.prfpset` paketini ve tüm kütüphaneleri tek taramada kontrol eder.
- Eksik FFmpeg/motor, yarım Pro eşitlemesi ve artık bulunamayan harici klasör bağlantıları için güvenli tek tık onarım sunar; timeline'a ve medya dosyalarına dokunmaz.
- Pro manifestindeki her dosyanın varlığı ve boyutu denetlenir; preset paketi açılarak efekt sayısı ile doğrudan/uyumluluk modları doğrulanır.
- 2.8.6'da grafik/emoji yerleştirmesine yanlışlıkla taşınan Motion BG dönüş alanı düzeltildi; Motion BG artık kaldırdığı bağlı ses sayısını panele doğru bildirir.

## Suflo 2.8.6 — Motion BG ses düzeltmesi

- **Düzeltildi:** Motion BG eklerken kaynak videonun **ses izi de timeline'a düşüyordu.** Motion BG görsel bir katmandır — artık yalnızca görüntü eklenir, bağlı ses klibi otomatik temizlenir.
- Güvenli temizlik: yalnızca **aynı medyadan, aynı konuma** düşen ses klibi silinir — timeline'daki kendi ses klipleriniz etkilenmez.

## Suflo 2.8.5 — Baştan düzenlenen 1.076 SFX

- SFX kütüphanesi 14 anlaşılır koleksiyonda 1.076 benzersiz sese çıktı; panelde arama, ön dinleme ve timeline'a ekleme aynı akışta çalışıyor.
- Kökte duran 495 dağınık sesin tamamı doğru koleksiyonlara ayrıldı; kökte başıboş ses kalmadı.
- `seni seçtim` koleksiyonu `sametcreates Essentials` adıyla yenilendi ve panelde her zaman ilk sırada gösteriliyor.
- 20+ GB arşivdeki ana SFX kütüphanesinden uygun sesler seçildi; birebir aynı 512 kopya ile müzik dosyaları Pro paketinden çıkarıldı.
- Mevcut Pro kullanıcıları paketi yeniden kurmaz: Suflo açıldığında yalnız yeni ve değişen içerikler güvenli içerik bulutundan otomatik iner.

## Suflo 2.8.4 — Presetler seçili klibe güvenilir biçimde uygulanıyor

- Essential Graphics ve yazı kliplerinde Premiere efekti listenin arasına yerleştirse bile Suflo yeni bileşeni gerçek kimliğiyle buluyor.
- `.prfpset` içindeki sabit değerler artık Adobe'nin doğru `StartKeyframe` alanından okunuyor.
- 64-bit renk değerleri kayıpsız ARGB kanallarına çevrilip Premiere'in renk API'siyle uygulanıyor.
- Canlı Premiere testinde `SUFLO Cyan Dropshadow` seçili Graphic klibine 6/6 parametreyle uygulandı ve renk doğrulandı.

## Suflo 2.8.3 — 290 preset artık panelden uygulanıyor

- **Suflo Native Preset Motoru:** 278 efektlik Suflo Smooth `.prfpset` paketi artık panel içinde gerçek kartlara ayrılıyor; arama, kategori ve favorilerle geziliyor.
- **270 preset doğrudan timeline'a:** Klibi seç, kartta **Uygula**'ya bas. Suflo efekti ve anahtar kareleri klibin gerçek kaynak in/out aralığına yazar; elle dosya gösterme ve Import Presets adımları yok.
- **8 özel preset için dürüst uyumluluk modu:** Adobe'nin opak Lumetri/özel veri yapısını kullanan kartlar yanlış sonuç veya sahte “uygulandı” mesajı üretmez; yalnız bu kartlarda Premiere içe aktarma rehberi açılır.
- **Sürüm ve dil uyumu:** Efektler önce Premiere'in efekt motorunda ad/matchName ile, gerekirse katalog taramasıyla bulunur; eksik üçüncü taraf efekt varsa anlaşılır hata ve güvenli fallback gösterilir.
- Gerçek 8,2 MB paket 278/278 kart, 270 doğrudan + 8 uyumluluk olarak doğrulandı; 32 test dosyasının tamamı geçti.

## Suflo 2.8.2 — Suflo Smooth preset paketi + yeni SFX

- **278 efektlik Suflo Smooth Editing Pack:** Shake, Slide, Zoom, Transition ve Look aileleri Pro İçerik Bulutundan otomatik iner.
- **Gerçek kurulum akışı:** Adobe `.prfpset` dosyalarını eklenti API'sinden sessizce içe aktarmadığı için Suflo dosyayı seçili olarak açar ve Premiere'deki tek seferlik üç adımı gösterir; yanıltıcı “uygulandı” mesajı vermez.
- **9 yeni Suflo whoosh:** SFX kütüphanesi 760'tan 769'a çıktı.
- Eski istemciler uyumlu, filtrelenmiş kataloğu almaya devam eder; 2.8.2 yalnız yeni preset dosyasını ve değişen içerikleri indirir.

## Suflo 2.8.1 — Motion BG senkron düzeltmesi (hotfix)

- **Düzeltildi:** 2.8.0'da Pro içerik eşitleme motionbg (mp4/mov) dosyalarını “desteklenmeyen içerik türü” diye reddedip **tüm senkronu durduruyordu** — artık Motion BG videoları da (yeni MOGRT/SFX ile birlikte) sorunsuz iniyor.
- 2.8.0 kullanıyorsan bu sürüme güncelle; panel Pro içeriği otomatik tamamlar.

## Suflo 2.8.0 — Dev icerik guncellemesi (Motion BG + 3 kat MOGRT + SFX)

- **Yeni “Motion BG” kategorisi:** 30 hareketli zemin & overlay (light leak, film grain, gradient, grid, VHS, glitch...). Kartta canli on izleme; tek tıkla playhead’de üst video katmanına düşer. Kendi arşivini de bağlayabilirsin.
- **MOGRT kütüphanesi 3 katına:** +116 yazı animasyonu, +51 element/particle/screen, +20 geçiş. Yazı / Diğer Animasyonlar / Butonlar kategorilerine dağılır.
- **SFX kütüphanesi ~3 katına:** 265 → 760 seçilmiş ses efekti.
- Tüm Pro içerik lisansla otomatik, delta olarak iner — sadece yeni dosyalar.

## Suflo 2.7.7 — Butonlar kütüphanesi

- **Yeni “Butonlar” kategorisi:** 35 hazır animasyonlu buton (Abone Ol, Takip Et, İndir, Sepete Ekle, Beğen, Paylaş, Kaydol…) — hepsi Türkçe adla. Sol menüde ayrı sekme.
- Lisansla Pro İçerik Bulutundan otomatik iner; panelden aranır, ön izlenir, tek tıkla playhead’e eklenir.

## Suflo 2.7.6 — Stil katmanı yeniden: 10 tanınır stil

- **Motor-tabanlı 4 eski stil (Viral Vurgu/Pop/Belgesel/Premium) kaldırıldı.** Yerine 10 keskin, tanınır stil: Sarı Vurgu, Yeşil Kontur, Kutu, Neon, Temiz, Zarif, Beyaz Kalın, Mor Vurgu, Sticker, Daktilo.
- Her stil panelde **gerçek örnek kelimeyle** görünür (AutoCut topluluk-preset tarzı) — hangi stilin ne olduğu bir bakışta belli.
- Başlık sadeleşti: "Bir görünüm seç — altyazın o stille gelir."

## Suflo 2.7.5 — Sürüm senkronu düzeltmesi

- **Kritik düzeltme:** panel kendi sürümünü (bridge.js) manifest ile senkronsuz raporluyordu (2.6.5te kalmıştı) — bu yüzden güncel kullanıcılara bile "Güncelle" şeridi çıkıyordu. Artık build sırasında sürüm manifestten otomatik yazılıyor; güncel olan güncel görünür.

## Suflo 2.7.4 — Kaçırılmaz güncelleme hatırlatıcısı

- Yeni sürüm şeridi artık ✕ ile **kalıcı gizlenmiyor** — yalnız o oturum kapanır, panel yeniden açılınca yumuşakça tekrar hatırlatır. Amaç: eski sürümdeki kullanıcılar yeni Pro özelliklerini kaçırmasın.
- Şerit mesajı iştah açıcı: "Güncelle — yeni özellikler var" + ne geldiği.
- İndir düğmesi artık **Güncelle**.

## Suflo 2.7.3 — "Güncel misin?" denetimi

- **Ayarlar → Güncelleme** grubu: mevcut sürüm + tek tıkla "Güncel misin? Denetle" butonu. Güncelsen "Güncelsin ✓" der, yeni sürüm varsa üstte indir şeridi çıkar.
- Üstteki **sürüm rozeti artık tıklanabilir** — tıklayınca güncellemeleri denetler.
- Amaç: eski sürümdeki ücretsiz kullanıcılar yeni Pro özelliklerini (otomatik zoom, yeni stiller, kesim) kaçırmasın.

## Suflo 2.7.2 — 6 yeni imza altyazı stili

- **Keskin, tanınır stiller** (AutoCut topluluk presetleri tarzı, %100 özgün): **Sarı Vurgu** (Hormozi — okunan kelime sararır), **Yeşil Kontur** (MrBeast — kalın kontur), **Kutu** (kelime dolu kutunun içinde), **Neon** (parlak camgöbeği/magenta, oyun-gece), **Temiz** (Montserrat yayın alt bandı), **Zarif** (Lora serif, lifestyle).
- Her stilin panel kartı artık gerçek örnek kelimeyle görünür — hangi stilin ne olduğu bir bakışta belli.
- Stil sayısı 4ten 10a çıktı; hepsi mevcut motorla uyumlu, aile: custom parametreleriyle.

## Suflo 2.7.1 — Otomatik Zoom: stiller + sabit nokta

- **Üç zoom stili (AutoCut tarzı):** Yumuşak (uçlarda içe/dışa yumuşama), Jump Cut (anahtar karesiz sert kesme), Snap-In (hızlı kademeli oturma).
- **Zoom merkezi / sabit nokta:** 3×3 ızgaradan seç — dikey (Reels) videoda üst-orta seçilince yüz kadrajda sabit kalır; zoom yüze kilitlenir.
- Merkez dışı seçimde pozisyon, zoomla senkron kayar; merkeze dönünce eski kayma otomatik geri alınır.
- 24 birim testi (stiller + sabit nokta dahil), tüm takım 30/30 yeşil.

## Suflo 2.7.0 — Otomatik Zoom

- **Yeni Pro özelliği: Otomatik Zoom.** Konuşmanı dinler, her konuşma başlangıcında yumuşak punch-in / punch-out ritmi kurar — elle keyframe’le saatler süren iş tek tık. Yoğunluk (%6–25) ve hız senin kontrolünde; "Ritmik" modda sabit aralıkla da çalışır.
- Anahtar kareler klibin kendi Scale değeriyle çarpan olarak yazılır: küçültülmüş/kadrajlanmış kliplerde de doğru sonuç.
- **"Zoom’u kaldır"** ile tek tıkla temizlenir; yeniden uygulamak güvenlidir (eski anahtarlar otomatik silinir).
- Plan üretici saf ve test edilebilir: 16 yeni birim testi (toplam takım 30 dosya, tümü yeşil).

## Suflo 2.6.6 — Otomatik Kesim, daha keşfedilebilir

- **Kesim sekmesinde net anlatım:** ne yaptığını, kazancını (elle ~40 dk jump-cut → ~2 dk) ve "orijinalin bozulmaz" güvencesini gösteren boş-durum kartı + 1-2-3 adım.
- **Ana akıştan keşif:** altyazı uygulandıktan sonra "Konuşma videon mu? Otomatik Kesim ile ölü anları temizle" ipucu çıkar; tek tıkla Kesim sekmesine götürür.
- **Doğru terim:** "Duraksamaları bul" → "Sessizlikleri bul"; menüde "sessizlik · jump cut".

## Suflo 2.6.5 — Motion Preset düzeltmesi

- Motion preset anahtar kareleri artık timeline'ın mutlak saniyesine değil, seçili klibin gerçek kaynak in/out zamanına yazılır.
- Kesilmiş, timeline'ın ilerleyen bölümünde duran ve hızlandırılmış kliplerde Slide, Zoom, Fade, Pop ve vurgu hareketleri görünür klip aralığına doğru uygulanır.
- Premiere anahtar kareleri gerçekten yazmadıysa Suflo artık yanlışlıkla “uygulandı” mesajı göstermez; anlaşılır hata verir.
- Aynı preset farklı hızla yeniden uygulandığında önceki denemeden kalan fazla anahtar kareler temizlenir.

## Suflo 2.6.4 — Motion Presetleri

- **12 yeni yerleşik Motion preseti:** Simple Zoom In/Out, Pop In, dört yönlü Slide In, Fade In/Out, Focus Punch, Micro Shake ve Slide Out Right.
- Timeline'da bir veya birden fazla klip seçip tek tıkla uygulanır; harici `.prfpset` paketi kurmak gerekmez.
- Preset kartlarında canlı hareket önizlemesi, arama, Slide/Zoom/Fade/Vurgu filtreleri ve favoriler bulunur.
- Hızlı, Dengeli ve Sinematik süre seçenekleriyle Yumuşak, Normal ve Güçlü hareket seviyeleri eklendi.
- Ücretsiz kullanıcı bütün presetleri canlı önizlemeli ve kilitli görür; Suflo Pro etkinleşince kartlar anında açılır.
- Pro MOGRT klasörleri artık Text ve Diğer Animasyonlar olarak doğru kategorilenir; hakları doğrulanmış yeni paketler sonradan karışıklık yaratmadan eklenebilir.

## Suflo 2.6.3 — Emoji Cloud bağlantı onarımı

- Önceki sürümlerden kalan boş Emoji CDN ayarı artık Suflo Cloud adresini ezmiyor; yerel emoji klasörü kullanılmıyorsa 169 öğelik canlı katalog otomatik bağlanıyor.
- Kullanıcı Emoji CDN'i bilerek kapatırsa bu tercih korunuyor; eski bozuk ayarla bilinçli tercih birbirinden ayrılıyor.
- Yerel emoji klasörü kaldırıldığında, kullanıcı bulut kataloğunu ayrıca kapatmadıysa Suflo Cloud otomatik geri geliyor.
- Sunucudaki katalog, önizleme ve dosya özetleri yeniden doğrulandı.
- Hostinger'ın PNG optimizasyonunun dosya özetini değiştirmesi engellendi; asıl emoji dosyası byte-koruyan güvenli akıştan gelirken hafif önizlemeler CDN'de kalıyor.

## Suflo 2.6.2 — Pro İçerik Bulutu + premium vitrin

- **Bir kez etkinleştir, sürekli güncel kal:** 40 MOGRT ve 265 SFX lisans doğrulandıktan sonra otomatik kurulur; yeni kataloglarda yalnız değişen dosyalar indirilir.
- **Güvenli ve kesintiye dayanıklı eşitleme:** yarım indirme kaldığı yerden sürer, her dosya SHA-256 ile doğrulanır, bozuk yerel içerik otomatik onarılır ve çalışan son sürüm korunur.
- **Hızlı başlangıç:** değişmeyen 300+ MB içerik her Premiere açılışında yeniden hashlenmez; değişiklikte anında, en geç yedi günde bir tam bütünlük kontrolü yapılır.
- **Ücretsizden Pro'ya gerçek vitrin:** ücretsiz kullanıcı 40 yazı efektinin gerçek önizlemesini ve 11 kategorideki 265 SFX'i görür; timeline eylemleri net biçimde kilitlidir.
- **Yeni Pro penceresi:** özelliğe özel örnekler, 749 TL tek seferlik fiyat, satın alma, canlı demo ve mevcut lisansı etkinleştirme yolları tek premium akışta sunulur.
- **Güçlendirilmiş lisans ve dağıtım:** Lemon Squeezy store/product sahipliği yeniden doğrulanır; ücretli dosyalar public pakete girmez ve canlı Pro API hazır değilse GitHub yayını otomatik durur.
- **Daha erişilebilir panel:** stil, MOGRT ve SFX kilitleri klavye ve ekran okuyucu için anlamlı etiketler taşır; modal kapanınca odak kullanıcının kaldığı karta döner.

## Suflo 2.6.1 — Stil Motoru v2 + Suflo Cloud Emoji

- Emoji Assets artık Hostinger gibi statik bir sunucudaki güvenli `catalog.json` kataloğuna bağlanabiliyor.
- Kartlarda hafif WEBP önizlemeler açılıyor; asıl PNG, WEBP, GIF veya JPG yalnızca kullanıcı seçtiğinde indiriliyor.
- İndirilen dosya boyut ve SHA-256 özetiyle doğrulanıyor, yerel önbelleğe alınıyor ve mevcut güvenli Premiere timeline akışıyla playhead'e ekleniyor.
- CDN paketleyici CORS/cache ayarlarını, katalog dosyasını ve Hostinger kurulum notunu otomatik üretiyor; dağıtım hakkı onayı olmadan çalışmıyor.

- Viral Vurgu artık iki satırlı, aktif kelimeli ve katmanlı creator kompozisyonu üretiyor.
- Pop stili renkli sticker kutuları, beyaz çerçeve, gölge ve confetti katmanlarıyla yeniden çizildi.
- Belgesel ve Premium stilleri editoryal panel, altın cetvel ve sinematik reveal sistemiyle yenilendi.
- Stil kartları gerçek 16:9 demo sahneleri, okunaklı yakın plan ve kesintisiz animasyon döngüsü kullanıyor.

## Suflo 2.6.0 — Stil Motoru, sıfırdan

- **Dört bağımsız stil ailesi:** Viral Vurgu, Pop, Belgesel ve Premium artık aynı efektin renk/font varyasyonu değil; her birinin satır yapısı, hareket eğrisi, vurgu kuralı ve kompozisyonu ayrı.
- **Gerçek motor önizlemeleri:** Stil kartları temsili CSS animasyonu yerine dağıtımdaki motorun render ettiği hareketli örnekleri gösterir.
- **Gerçek canlı önizleme:** Premiere içinde “Oynat”, seçili ayarlarla kısa bir render üretir; “Kare al” kullanıldıysa sonucu kullanıcının kendi görüntüsünde gösterir.
- **Yeni lisanslı fontlar:** Belgesel için Lora, Premium için Montserrat eklendi. Türkçe karakterler ve gerçek libass renderları test edildi.
- **Tek kaynaklı motor:** Stil üretimi altyazı editöründen ayrıldı; ASS dışa aktarımı ve timeline katmanı aynı yeni motoru kullanır.

## Suflo 2.5.8 — Dümdüz, doğru altyazı

- **Kelime kelime ve birikimli satır modları artık ücretsiz** — kelime zamanlı altyazı için Pro gerekmez.
- **Emoji Assets'te WEBP düzeltmesi:** animasyonlu WebP dosyaları da artık tek tıkla timeline'a eklenir (dönüşüm panelin içinde yapılır, ffmpeg şart değil).
- **Emoji Assets tamamen ücretsiz:** kalan PRO rozetleri de kaldırıldı.
- **Stil/animasyon arayüzü kaldırıldı:** panel dümdüz, doğru altyazıya odaklanır — stilini Premiere'in kendi caption aracından seçersin.

## Suflo 2.5.7 — Emoji Assets artık ücretsiz

- **Emoji Assets herkese açıldı:** Kendi PNG / WEBP / GIF arşivini bağla, büyük kartlarda ara, tek tıkla timeline'a ekle — artık Pro gerekmez. (Emoji görselleri hiçbir zaman paralı pakete girmez.)
- **Suflo Pro Paketi tek tıkla:** Satın aldıktan sonra indirdiğin paketi Ayarlar → Suflo Pro Paketi'nden göster; `mogrt/`, `sfx/` ve varsa `emoji/` klasörleri otomatik bağlanır.
- Küçük panel iyileştirmeleri ve metin düzeltmeleri.

## Suflo 2.5.6 — Lisans düzeltmesi + hafif kurulum

- **Lisans doğrulaması düzeltildi:** Suflo Pro satın alan herkes anahtarını sorunsuz etkinleştirir (ürün bağlantısı canlı mağazaya güncellendi).
- **Çok daha hafif indirme:** Kurulum paketi artık birkaç MB. İçerik kütüphanesi (hazır yazı animasyonları + SFX) ayrı **Suflo Pro Paketi** olarak gelir — satın alınca Lemon Squeezy'den indirip Ayarlar → Suflo Pro Paketi'nden tek tıkla yüklersin.
- **Panel "Pro'yu Al" bağlantısı** canlı ödeme sayfasına güncellendi.
- Tüm Pro özellikleri (animasyonlu altyazı, otomatik kesim, ritim, çeviri, ASS, sözlük) kuruluma ihtiyaç duymadan çalışır.

## Suflo 2.5.5 — Hazır SFX Kütüphanesi

- **820 hazır SFX:** SUFLO Main SFX Library artık kurulumla birlikte gelir.
- **Klasör klasör kullanım:** Önce kategori kartını aç, sesi ön dinle ve timeline'a ekle; tek tıkla klasörlere dön.
- **Daha büyük MOGRT önizlemeleri:** Yazı animasyonları daha net ve anlaşılır görünür.
- **Kompakt Emoji Assets:** Aynı ekranda daha fazla emoji kartı görünür.
- SFX dosyaları Pro lisansı etkinleşince klasör seçmeden otomatik kullanıma açılır.

## Suflo 2.5.4 — Emoji Assets

- Yeni Pro **Emoji Assets** kütüphanesi: kendi PNG, WEBP, GIF ve JPG klasörünü bağla.
- **Yazı Animasyonları boş görünme sorunu giderildi:** kart adları anında çizilir, thumbnail'lar arkadan yüklenir.
- MOGRT'lar klasör yapısına göre ayrıldı: saf text efektleri **Yazı Animasyonları**'nda; logo, ikon, lower third, liste ve diğer paketler **Diğer Animasyonlar**'da.
- 172 görsellik yerel arşivde büyük ve net kartlar, arama, favoriler ve son kullanılanlar.
- DRAG veya tek tıkla playhead'deki güvenli boş video katmanına yerleştirme.
- WEBP görseller Premiere uyumlu şeffaf PNG'ye yerelde otomatik hazırlanır; GIF hareketi korunur.
- Dosya adlarındaki indirme sitesi/iOS etiketleri arayüzde temizlenir; dosyanın kendisine dokunulmaz.
- Ücretsiz Unicode emoji seçici aynen ücretsiz kalır. Pro, görselleri değil yerel arşiv iş akışını açar.

## Suflo 2.5.3 — Studio arayüzü

- Suflo, daha profesyonel ve Adobe uyumlu **Studio UI** tasarımına geçti.
- MOGRT kartları büyütüldü; önizlemeler kırpılmadan ve daha net gösteriliyor.
- Aktif kartlarda **DRAG**, Pro kartlarında belirgin **LOCKED** durumu bulunuyor.
- MOGRT kartları sürüklenip bırakıldığında mevcut playhead'e güvenli biçimde yerleştiriliyor.
- Sol menüdeki emoji karakterleri tutarlı çizgi ikonlarla değiştirildi.
- Panelin başlangıç alanı genişletildi; büyük ekranda daha fazla kart rahatça görülebiliyor.

---

## Suflo 2.5.2 — Yazı Animasyonları düzeltmesi

- 2.5.1'in ilk paketini kuran kullanıcılara düzeltmenin otomatik ulaşması için sürüm numarası yükseltildi.
- **Yazı Animasyonları** artık yalnızca tam 40 seçilmiş Suflo Original gösterir.
- Bağlı klasörlerdeki diğer şablonlar ayrı **Bağlı MOGRT'lar** bölümüne taşındı.
- Vault'taki aynı Suflo efektinin farklı ad veya klasördeki kopyası otomatik elenir.
- 40 MOGRT'ın tamamı kurulum paketine dahil edildi.

---

## Suflo 2.5.1 — Akıllı SFX, kütüphane sağlık kontrolü, içerik paketi altyapısı

- **Yazı Animasyonları temizlendi:** bölüm artık tam 40 seçilmiş Suflo Original gösterir; bağlı klasörlerdeki diğer MOGRT'lar ayrı **Bağlı MOGRT'lar** bölümünde tutulur.
- Vault'ta farklı klasör veya dosya adıyla bulunan Suflo Original kopyaları otomatik ayıklanır; aynı efekt ikinci kez görünmez.
- **40 adet sametcreates yapımı Suflo Originals Text Animation** doğrudan Pro paketine eklendi ve klasör bağlamadan hazır görünür.
- **Akıllı SFX araması:** çok kelimeli arama puanlamayla sıralanır; favoriler ve son kullanılanlar ayrı görünümler.
- **Kütüphane Sağlık Kontrolü:** Ayarlar'dan tek bakışta MOGRT/SFX kaynaklarının durumu; kopyalanabilir tanı raporu.
- **İçerik paketi altyapısı:** panel, `content/` klasöründeki paketlenmiş MOGRT'leri katalogla birlikte otomatik listeler.
- Kullanıcının kendi MOGRT/SFX klasörlerini bağlama özelliği aynen duruyor; derin alt klasör taraması iyileştirildi.
- Paketleme araçları `content/` klasörünü tanıyor.

---

## Suflo 2.3.0 — Emoji seçici büyüdü: 3770 emoji, Apple görünümü

51 emojilik mini seçici, tam bir kataloğa dönüştü:

- **3770 emoji** — 9 kategori (Suratlar, İnsanlar, Doğa, Yiyecek, Seyahat, Aktivite, Nesneler, Semboller, Bayraklar), sayaçlı kategori çipleri, ten rengi çeşitleri dahil.
- **Apple görünümü** — Windows'ta bile. Görsel set ilk kullanımda tek dosya olarak (~20 MB) senin makinene iner; ffmpeg ve Whisper modeliyle aynı model. İstersen Twemoji setine geçebilirsin.
- **Türkçe arama** — "ateş", "kalp", "para", "gülme", "köpek"… 200'e yakın Türkçe sözcük İngilizce kataloğa köprülenir; İngilizce arama da çalışır.
- **Sahneye bırak akıllandı** — Mac'te gerçek Apple çizimi her boyutta net (sistem fontundan render); eski CEF'lerde otomatik yedek yollar devreye girer.
- İnternet yoksa 51 emojilik yerleşik Twemoji yedeği açılır — seçici asla boş kalmaz.

Telif notu: Apple'ın ve Twitter'ın emoji çizimleri pakete ve depoya konmaz (Apple'ın telifli eseri); panel görselleri herkese açık CDN'den doğrudan kullanıcının diskine indirir. Depoda yalnız MIT lisanslı metadata (adlar, kategoriler, koordinatlar) taşınır.

---

## Suflo 2.2.1 — Kesim düzeltmeleri

2.2.0'daki "Duraksamaları bul" bazı kurulumlarda sonuçsuz görünüyordu. Üç düzeltme:

- **Kesimleri uygulama onarıldı**: razor zamankodu, Premiere API'sinde bulunmayan bir alandan (`videoFrameRate`) türetilmeye çalışılıyordu ve sessizce başarısız oluyordu — artık sekansın kendi zaman tabanından hesaplanıyor.
- **Hatalar artık görünür**: ffmpeg ses analizinde hata verirse (ses akışı yok, dosya okunamıyor…) eskiden yanıltıcı "duraksama yok" mesajı çıkıyordu, üstelik durum satırı hatayı anında sildiği için çoğu zaman hiçbir şey görünmüyordu. İkisi de düzeldi; gerçek hata mesajı ekranda kalıyor.
- Kesim analizi artık tanı günlüğüne yazıyor (Ayarlar → Destek → "Günlüğü kopyala" ile paylaşabilirsin).

---

## Suflo 2.2 — Kesim geri döndü, ritim geldi, emoji geldi

"Altyazının baronu" olduk; şimdi baronun çevresini kuruyoruz. Bu sürüm panele iki sekme ve altyazı düzenleyiciye bir emoji seçici ekliyor — üçü de tamamen makinede çalışıyor, hiçbir şey internete gitmiyor.

### Otomatik kesim geri döndü (Kesim sekmesi)

Seçili klibin sesindeki duraksamaları bulur, turuncu şeritte gösterir, istemediğin kesimi tek tıkla kapatırsın, "Kesimleri uygula" ile timeline'da keser. Hassasiyet ayarları (eşik dB, en kısa sessizlik, pay) ince ayar başlığının altında. Jump-cut'lı konuşma videosu kurgulayanlar için dakikalar kazandırır.

### Ritim sekmesi — vuruşa marker

Seçili klibin müziğindeki vuruşları bulur ve timeline'a **sequence marker** olarak atar; kesimlerini markerlara hizalarsın. İki bant var: **Bas** (kick/808) ve **Tiz** (snare/hi-hat) — spektral akı analiziyle ayrılıyor, "her vuruş / 2'de 1 / 4'te 1" sıklık seçenekli. BPM tahmini de gösteriliyor. Pazarlama cilası değil, gerçek sinyal işleme: FFT + uyarlanır eşik + parabolik tepe interpolasyonu.

### Emoji seçici

Altyazı düzenleyicinin üstünde 😊 düğmesi: 51 emojilik seçilmiş set, Türkçe arama ("ateş", "para", "gülme"…). İki mod:

- **Metne ekle** — emoji karakteri seçili satıra, imlecin olduğu yere girer. "Sekansa uygula" yolunda Premiere kendi motoruyla renkli çizer.
- **Sahneye bırak** — emoji, playhead'e şeffaf bir **grafik klip** olarak iner; Motion'la büyütüp konumlandırırsın. Viral kurgudaki "kocaman 🔥 pat diye girer" görünümü.

Dürüstlük notu: stilli katman motoru (libass) emoji çizemiyor — emojili satırla stilli katman istersen panel seni uyarır ve doğru yola yönlendirir; sessizce emoji yutmaz.

Panel içindeki emoji görselleri [Twemoji](https://github.com/jdecked/twemoji)'den (CC-BY 4.0). Apple'ın emoji çizimleri Apple'ın telifli eseri olduğu için hiçbir eklenti onları yasal olarak paketleyemez; "Metne ekle" modunda eklenen karakterler Premiere'de sistemin (Windows/macOS) kendi emojileriyle çizilir — Mac'te Apple emojileri olarak görünür.

### Ayrıca

- BPM tahmini kare kuantalamasından etkilenmiyor artık (120 BPM'lik parçada 115 gösterme hatası giderildi)
- Marker zamanları alt-kare hassasiyetinde (parabolik interpolasyon)
- 19 + 11 + 23 yeni otomatik test (ritim, kesim, emoji hattı)

### Kurulum

1. [Kurulum ZIP'ini indir](https://github.com/sametcreates/suflo/releases/latest), aç
2. Kur dosyasına çift tıkla (Windows: `Suflo-Kur.bat`, Mac: `Suflo-Kur.command`)
3. Premiere'i yeniden başlat → **Window > Extensions > Suflo**

---

### 2.1'de gelenler (hatırlatma)

Görsel stil kartları: altı canlı kart, her biri kendi animasyonunu kendi fontuyla oynatıyor. İnce ayar katlandı, kelime girişlerine easing geldi, sitede gerçek fontlar.
## Suflo 2.6.2 — Pro İçerik Bulutu + premium vitrin

- **Bir kez etkinleştir, hep güncel kal:** 40 yazı animasyonu ve 265 SFX lisans doğrulandıktan sonra otomatik kurulur; yeni içerik sürümünde yalnız değişen dosyalar indirilir.
- Kesilen indirme kaldığı yerden devam eder. Yeni paket tamamen SHA-256 doğrulanmadan çalışan kütüphane değişmez; aktif sürümle birlikte bir önceki geri dönüş kopyası korunur.
- Ücretsiz kullanıcılar artık 40 MOGRT'ın gerçek önizlemesini ve 11 kategorideki 265 SFX'i kilitli vitrin olarak görebilir; ücretli dosyaların hiçbiri açık pakete girmez.
- Yazı stili kartları canlı önizlemeye açık kalırken Pro timeline çıktısı her kartta belirgin kilitle anlatılır.
- Özelliğe özel yeni Pro penceresi gerçek MOGRT örnekleri, SFX vitrini, net fiyat ve ayrı satın alma / demo / lisans yolları sunar.
- Lisans doğrulaması hem istemcide hem private içerik servisinde store + product sahipliğini kontrol eder; yanlış ürün aktivasyonu koltuğu geri bırakır.
- Public paketleyiciler ücretli `content/` klasörünü gömmeyi reddeder. Yayın aracı, private Pro API canlı ve lisans kapısı çalışır durumda değilse sürümü yayınlamaz.
