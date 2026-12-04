# skymail-frontend

SkyMail'in ön yüzü: YK üyelerinin kulüp adresleri (`ad.soyad@yildizskylab.com`) ve ortak `info@` kutusu, `mail.yildizskylab.com` (sandbox `sandbox-mail.`). Karar: e-skylab ADR-0100. Arka uç: [skymail-backend](https://github.com/skylab-kulubu/skymail-backend).

Next.js + Auth.js (next-auth v5) + `@skylab-kulubu/skylcn-ui` 0.3.0-onizleme.1 (skylcn-ui'nin tek yayımlanmış sürümü, GitHub sürüm paketi). Görünen ad her yerde **SkyMail**.

Bu sürümde giriş, çıkış, sağlık ucu, posta kabuğu (menü, yetki, rotalar), "Benim postalarım" (liste, okuma, durumlar, arama; DK'nın salt okur görünümü), yazma (yeni posta, yanıt, ilet, taslak, imza), info@ / Sahipsiz ve Adresler var.

## Kabuk ve yetki

Kim neyi görür tek yerde: `src/lib/access.ts` (yetenek listesi). Bileşenler rol okumaz, ona sorar. Kişinin rolleri `GET /v1/me`'den, adresi `GET /v1/me/address`'ten gelir (ikisi de sunucudan).

| Kim | Menü |
|---|---|
| Etkin kulüp adresi olan (rolü olsun olmasın) | Benim postalarım |
| `skymail:use`, adresi yok ya da henüz etkin değil | Benim postalarım: "Adresin henüz atanmadı." |
| YK (`skymail:manage`) | info@ / Sahipsiz, Adresler; Yeni posta, Ayarlar |
| DK (`skymail:read`) | Kişiler (`GET /v1/people`: etkin adresi olan herkes, salt okur), info@ / Sahipsiz ve Adresler (salt okur); üstte "Salt okur" |
| Ne rolü ne adresi olan | 403 sayfası |

DK'ya hiçbir yazma düğmesi çizilmez (Yeni posta, Yanıtla, Tümünü yanıtla, İlet, Ata, Arşivle, Çöp, Yıldız, Okundu/Okunmadı, toplu seçim, taslak, imza, adres işlemleri): sayfalar `canWrite(access, kapsam)` yanlışsa bu düğmelerin işleyicilerini parçalara hiç vermez.

Rotalar: `/inbox|starred|sent|drafts|archive|junk|trash` (Benim postalarım), `/team/open|assigned|starred|sent|drafts|archive|junk|trash` (info@ / Sahipsiz), `/people` ve `/people/:sub/:görünüm` (DK), `/threads/:id`, `/compose`, `/addresses`, `/settings`. `/` kişinin ilk kutusunu açar. Üst çubuktaki arama ekrandaki görünüme `?q=` ile gider.

## Benim postalarım

Bir görünüm (`/inbox`, `/people/:sub/inbox`…) konuşma listesi ve yanında açık konuşmadır; dar ekranda (lg altı) ikisi sırayla ekranı kaplar. Ekrandaki her seçim adreste: `q` (tam metin arama, ekrandaki görünümde), `unread`, `starred`, `has_attachments`, `from`, `to`, `after`, `before`, `page`, `thread` (açık konuşma). Adlar skymail-backend'inkilerle aynı (`src/lib/mail-query.ts`).

- Okuma GET'tir ve hiçbir durumu değiştirmez. Kişinin kendi konuşmasını açması onu okundu yapar: ayrı bir POST (server action, `src/lib/mail-actions.ts`, yalnız `/v1/me`). Yıldız, arşiv, çöp, geri alma ve "Çöpü boşalt" da öyle; toplu seçim konuşmalarla çalışır.
- DK (ve yazamayan herkes) için sayfa server action'ları bileşene hiç vermez: yazma düğmesi çizilmez, açmak okundu yapmaz; konuşmada "Salt okur" yazar. Kişinin çöpü boşaltarak gizlediği ileti DK'ya "Gizlendi" diye görünür.
- `/threads/:id` kutu söylemez: yazma izni arka ucun yanıtından (`writable`) gelir; gelmezse yazma düğmesi çizilmez ("Postalarımda aç" kişinin kendi görünümüne götürür).
- Gövde yalnız `SafeHtmlFrame`'in sandbox çerçevesinde; konu, ön izleme, adresler ve ek adları düz metin. Uzak görseller arka ucun görsel vekilinden gelir (`data-skymail-remote-src`), "Görselleri göster"e basılınca ve aynı anda en çok 8 tane; çerçevenin politikası `img-src`'yi dışarı hiç açmaz.
- Dosya yolu `/api/mail/v1/…`: tarayıcı arka uca gitmez; bu yol yalnız bir iletinin gövdesini, bir eki ve bir uzak görseli geçirir (`src/lib/api/mail.ts` `fileRequest`), oturumun token'ıyla. Ekin türü, `Content-Disposition`'ı ve `sandbox`'ı arka ucun koyduğu gibidir. PDF sayfada ön izlenmez, indirilir; görseller ön izlenir.
- Klavye: `j`/`k` sonraki/önceki konuşma, `e` arşiv, `#` çöp, `s` yıldız, `/` arama, `?` liste.

## Yazma

Yazma penceresi (`ComposeWindow`) `/compose`'ta tam sayfa, listenin yanında (okuma bölmesinin yerinde) yanıt, ilet ve Taslaklar'dan açılan taslak için açılır. Aynı pencere ve aynı çağrılar ekip kutusunda da çalışır (`box`: `personal` → `/v1/me`, `team` → `/v1/team`). `/compose`'ta kutu Kimden'e göre seçilir: info@ ekip taslaklarına, kişinin adresi kendi taslaklarına; taslak yapılınca Kimden ve kutu değişmez.

## info@ / Sahipsiz ve Adresler (bilet 25)

- Ekip kutusu `/team/...` (`GET /v1/team/threads`, `…/search`, `…/counts`): Açık'ta süzgeç (Tümü / info@ / Sahipsiz, `?source=`), okuma bölmesinde ipucu (Bcc ile geldi, Bırakılmış adres, info@'ya geldi) ve "Atanan: …". Durum bütün YK için tek: okundu, yıldız, arşiv, çöp `POST /v1/team/messages/batch`, `…/trash/empty` (server action). DK salt okur: yazma düğmesi yok, açmak okundu yapmaz; ekip taslaklarını salt okur görür.
- Ata: etkin adreslerden çoklu seçim (`GET /v1/addresses?state=active`); yeni kişiye konuşmanın son iletisi atanır (`POST …/assign`), çıkarılan kişi onu taşıyan her iletiden geri alınır (`POST …/unassign`).
- Adresler (YK yazar, DK bütün ekranı salt okur görür; DK'nın yazma action'ı arka uca gitmez): bütün adresler, özet şeridi, süzgeçler (Karar bekleyen, YK'da değil, durumlar), satırda Exchange'te eklendi, Atamayı geri al, Bırak, YK'dan çıkış sorusu (Bırak / Kalsın), Geri ver, Exchange'ten kaldırılsın / kaldırıldı, İletileri devret (`POST /v1/team/reassign`, hemen "Geri al"), Kulüp e-postası eşitleme durumu; "Exchange planını indir" (JSON). Yeni kişiye adres atamak için üye araması arka uçta yok (açık iş).

- Taslak (SPEC §7.3): yeni postada ilk değişiklikte yapılır, sonra değişen alanlar 5 sn'de bir `PATCH …/drafts/{id}` ile, gördüğü `revision` ile kaydedilir. Başka pencere kaydetmişse (409 `mail.draft_changed`) pencere söyler: "Son hâlini aç" ya da "Benimkini kaydet". Ekler seçildiği an taslağa yüklenir (ilerlemeyle). Gönder, kaydedilmemişi kaydedip `POST …/drafts/{id}/send?revision=` yapar.
- Yanıtla, Tümünü yanıtla, İlet: pencere `GET …/messages/{id}/compose` varsayılanlarıyla açılır (Kimden, alıcılar, konu, iletinin ekleri); imza bu Kimden'e göre konur. Taslak ilk yazışta `answers` ile yapılır; hiç yazılmadan kapatılan pencere taslak bırakmaz. Alıntı editörde değil: altta katlanmış, salt okunur "Önceki ileti" (ileti okuma ucu, sandbox çerçeve); arka uç gönderimde ekler (taslağın `quote` ve `original_id` alanları). Kısayollar `r`, `a`, `f`.
- Sayfadan çıkarken (pagehide) kaydedilmemiş değişiklik `fetch keepalive` ile gider. Yapıştırılan HTML editörün izin listesinden geçer. Son gönderimi başarısız taslak bunu listede ve pencerede söyler.
- Taslak tutulamazsa (200 taslak dolu) pencere yine gönderir: `POST …/messages` ya da `POST …/messages/{id}/reply|reply-all|forward`, ekleriyle (alıntıyı arka uç ekler).
- Her gönderimde yeni `Idempotency-Key`; aynı anahtar yalnız aynı iletinin geçici hatası ya da yanıtsızlığından sonra. Sonuç `GET …/sends/{id}` ile yoklanır, POST tekrarlanmaz.
- İmza (SPEC §7.2): Ayarlar'da kişinin imzası, YK'ya ayrıca info@ imzası (kalın, italik, altı çizili, bağlantı, satır; 10 000 karakter). Yazma penceresi Kimden'e göre metnin altına koyar. Bildirim tercihi arka uç ucu gelince (bilet 19) eklenir.
- Tarayıcının yazma çağrıları `src/lib/api/data-routes.ts`'teki biçimlerle sınırlı; değişiklik yalnız `Sec-Fetch-Site: same-origin` ile. Gövdesinde dosya olabilenler (gönderim, yanıt, ilet, taslağa ek) proxy'den geçmez, akışla 32 MB'ta kesilir.

## BFF

SkyMail bir BFF'tir: Keycloak'ın `skymail` istemcisi gizli (confidential) istemcidir; kod değişimi ve token yenileme istemci sırrıyla bu sunucudan yapılır. Token'lar Auth.js'in şifreli oturum çerezinde durur; tarayıcının okuyabildiği oturumda (`/api/auth/session`) token yoktur. skymail-backend'i yalnız bu sunucu çağırır (`API_URL`, Docker ağında); tarayıcı yalnız kendi kökenine istek atar (CSP `connect-src 'self'`). Oturum çerezi https'te `__Host-` öneklidir. Süresi dolmak üzere olan token proxy'de ve sunucunun okuduğu yerde aynı yenileme deposuyla yenilenir, böylece uzun aradan sonraki ilk sayfa da geçerli token'la çağırır. Oturum başka bir yerde biterse (başka bir kulüp sitesinde çıkış, yönetici, devre dışı ya da silinen hesap) Keycloak çıkış token'ını `<AUTH_URL>/api/auth/backchannel-logout`'a gönderir (OIDC Back-Channel Logout 1.0; istemcide `backchannel.logout.url` ve `backchannel.logout.session.required`, e-skylab-keycloak'ın uzlaştırıcısı kurar); token doğrulanır (imza, `iss`, `aud`, `iat`, `events`, `jti` tekrarı, `sid`/`sub`) ve o oturumun çerezi bir sonraki okumada düşer, posta yolları 401 verir (`src/lib/auth/backchannel-logout.ts`). Bellek süreçtedir: birden çok süreçte diğerleri oturumu en geç erişim token'ı bitince düşürür.

## Ortam değişkenleri

Hepsi çalışma anında okunur; sandbox ve production aynı imajı kullanır. Örnek: `.env.example`.

| Değişken | Zorunlu | Açıklama |
|---|---|---|
| `AUTH_SECRET` | evet | Auth.js çerez şifrelemesi; Keycloak'a gitmez. |
| `AUTH_URL` | production'da | Sitenin genel adresi (`https://mail.yildizskylab.com`); Keycloak dönüş adresi bundan kurulur. |
| `KEYCLOAK_ISSUER` | evet | Realm adresi. |
| `KEYCLOAK_CLIENT_ID` | | Varsayılan `skymail`. |
| `KEYCLOAK_CLIENT_SECRET` | evet | `skymail` istemcisinin sırrı; Dokploy'da OpenBao referansı. |
| `API_URL` | evet | skymail-backend'in sunucudan erişilen adresi. |
| `ACCOUNT_URL` | | Hesap merkezi adresi; hesap menüsünde "Hesap merkezi" satırı. Boşsa satır çıkmaz. |
| `CSP_MODE` | | Varsayılan engeller; `report-only` yalnız raporlar (teşhis için). |

Eksik zorunlu değişkenle production süreci başlamaz (`src/instrumentation-node.ts`).

## Yerelde çalıştırma

Node 22; Yarn depodaki sürümdür (`.yarn/releases`).

```bash
cp .env.example .env.local   # AUTH_SECRET ve KEYCLOAK_CLIENT_SECRET'ı doldur
yarn install
yarn dev                      # http://localhost:3000
```

Arka uç için skymail-backend'i yerelde `SKYMAIL_GRAPH=fake` ile çalıştır ve `API_URL`'yi ona ver.

## Posta parçaları

Posta arayüzünün parçaları `src/components/mail/` altında, skylcn-ui'nin var olan parçalarıyla yazıldı (ADR-0100 karar 11; skylcn-ui'ye posta parçası eklenmez): klasör menüsü (`MailFolderNav`), ileti satırı ve listesi (`MessageRow`, `MessageList`), konuşma (`ThreadView`), okuma bölmesi ve komut çubuğu (`ReadingPane`), gövde çerçevesi (`SafeHtmlFrame`: `sandbox`, betik yok, uzak görseller istenene kadar kapalı), adres rozeti (`AddressChip`), alıcı kutusu (`RecipientInput`), yazma penceresi (`Composer`), ek (`AttachmentChip`) ve klavye kısayolları (`useMailShortcuts`, `ShortcutHelp`).

Sahte veriyle önizleme yalnız `yarn dev`'de: `/onizleme/posta?ekran=liste|okuma|ekip|yazma|kisayollar` (`page.dev.tsx`; `next.config.ts` `pageExtensions`, production derlemesine girmez).

## Testler

- `yarn typecheck`, `yarn lint`, `yarn test` (birim, `src/**/*.test.ts` ve `*.test.tsx`; parçalar `react-dom/server` ile çizilip denetlenir).
- `yarn test:e2e`: Playwright; site production derlemesiyle koşar, sunucusu sahte bir skymail-backend'i çağırır (`tests/e2e/fixtures/fake-backend.mjs`, postalar `fake-mail.mjs`), oturum Keycloak'sız üretilir. Keycloak ya da gerçek Graph'a hiç gidilmez.

## CI ve yayın

- `checks.yml`: scope (fast/full/tested) → verify (typecheck, lint, birim), e2e, image (itmeden `docker build`) → `checks` (zorunlu denetim).
- `release.yml`: main'e push → `ghcr.io/skylab-kulubu/skymail-frontend:latest`, `:sandbox`, `:sha-<sha>` ve sandbox Dokploy kancası. `production`'a push (main'in tek squash commit'i, ADR-0089) → main'de test edilmiş aynı ağacın imajı yeniden derlenmeden `:production` olur. Kanca sırları yoksa adım atlanır.
- `dependabot.yml`: yalnız `@skylab-kulubu/*` ve Actions, haftalık (ADR 0055 / 0064).
