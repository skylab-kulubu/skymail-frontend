<div align="center">
  <a href="https://yildizskylab.com">
    <img src="https://raw.githubusercontent.com/skylab-kulubu/skylab-assets/main/logos/skylab/skylab-colored.svg" alt="SKY LAB Logosu" width="120" />
  </a>

  <h1>SkyMail</h1>

  <p>
    SKY LAB'ın Kulüp adresleri ve ortak <code>info@</code> kutusu için<br />
    posta okuma ve yazma arayüzü.
  </p>

  <p>
    <a href="https://github.com/skylab-kulubu/skymail-frontend/actions/workflows/checks.yml"><img src="https://img.shields.io/github/actions/workflow/status/skylab-kulubu/skymail-frontend/checks.yml?branch=main&style=flat-square&label=checks" alt="Checks" /></a>
    <img src="https://img.shields.io/badge/Next.js-16.4-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16.4" />
    <img src="https://img.shields.io/badge/React-19.3-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19.3" />
    <img src="https://img.shields.io/badge/Auth.js-5.0%20beta-7C3AED?style=flat-square" alt="Auth.js 5.0 beta" />
    <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.9" />
    <img src="https://img.shields.io/badge/Tailwind%20CSS-4.3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4.3" />
    <img src="https://img.shields.io/badge/Node.js-26-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 26" />
    <a href="https://github.com/skylab-kulubu/skymail-frontend/pkgs/container/skymail-frontend"><img src="https://img.shields.io/badge/GHCR-skymail--frontend-2496ED?style=flat-square&logo=docker&logoColor=white" alt="GHCR" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/Lisans-MIT-green?style=flat-square" alt="MIT" /></a>
  </p>
</div>

> SkyMail'in ön yüzü: Member'ların Kulüp adresleri (`ad.soyad@yildizskylab.com`) ve ortak Kulüp kutusu `info@`, `mail.yildizskylab.com` (sandbox `sandbox-mail.`). Arka uç: [skymail-backend](https://github.com/skylab-kulubu/skymail-backend). Karar: [e-skylab ADR-0100](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0100-skymail-gives-yk-members-a-club-address-as-an-alias-of-info-and-runs-as-its-own-product.md). Bütün platformun birlikte kurulumu: [e-skylab](https://github.com/skylab-kulubu/e-skylab).

## İçindekiler

1. [Hızlı başlangıç](#hızlı-başlangıç)
2. [Amaç](#amaç)
3. [Platformdaki yeri](#platformdaki-yeri)
4. [Teknoloji](#teknoloji)
5. [Mimari](#mimari)
6. [Ana kavramlar](#ana-kavramlar)
7. [Kabuk ve yetki](#kabuk-ve-yetki)
8. [Ayrıntılı işleyiş](#ayrıntılı-işleyiş)
9. [API](#api)
10. [Olaylar](#olaylar)
11. [Yerel geliştirme](#yerel-geliştirme)
12. [Test](#test)
13. [CI](#ci)
14. [Dağıtım](#dağıtım)
15. [Güvenlik ve kişisel veri ilkeleri](#güvenlik-ve-kişisel-veri-ilkeleri)
16. [Katkı](#katkı)
17. [Ayrıntılı belgeler](#ayrıntılı-belgeler)

## Hızlı başlangıç

Hazır imaj GHCR'de ve herkese açık (giriş gerekmez): `ghcr.io/skylab-kulubu/skymail-frontend`. Sandbox ve production aynı imajı koşar; ortama özgü hiçbir şey imaja gömülmez, ayarlar kapsayıcı açılırken ortamdan okunur.

| Etiket | Ne |
|---|---|
| `vX.Y.Z` | bir yayın; değişmez (main'de bir kez derlenen imaja eklenir, yeniden derlenmez). İlk yayından sonra görünür |
| `vX.Y`, `vX`, `latest` | o dizideki son yayın / son kararlı yayın. İlk `vX.Y.Z` yayınından önce `latest`, main'in SemVer sürümlemesine geçişinden ([ADR 0103](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0103-products-are-versioned-with-semver-and-a-release-tags-the-image-built-once-on-main.md)) önceki son imajında durur ve ilerlemez; o zamana dek `sandbox` ya da `sha-<7>` kullanılır |
| `sha-<7>` | tek bir commit'in imajı |
| `sandbox` | main'in son hali (her main push'unda); dış kurulum için değil |
| `production` | platformun production'ında koşan; dış kurulum için değil |

İmaj iki platformludur (linux/amd64, linux/arm64). Sürümler SemVer'dir; her yayın bir `vX.Y.Z` GitHub Release'idir ve değişiklik notu oradadır ([ADR 0103](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0103-products-are-versioned-with-semver-and-a-release-tags-the-image-built-once-on-main.md)).

Site tek başına bir şey göstermez: her sayfa Keycloak oturumu ister ve her veriyi [skymail-backend](https://github.com/skylab-kulubu/skymail-backend)'den alır. En kolayı repodaki örnek compose: [`examples/docker-compose.yml`](examples/docker-compose.yml) (PostgreSQL 17 + skymail-backend imajı, sahte Graph + bu imaj). Keycloak içinde değildir; aşağıdaki istemciyi kendi realm'inde kurarsın.

```bash
POSTGRES_PASSWORD=yalnizharfverakam \
AUTH_SECRET="$(openssl rand -base64 33)" \
KEYCLOAK_ISSUER=https://keycloak.example.com/realms/ornek \
KEYCLOAK_CLIENT_SECRET=istemci-sirri \
docker compose -f examples/docker-compose.yml up -d
curl -s http://127.0.0.1:3000/api/health   # {"status":"ok"}
# Tarayıcıda: http://localhost:3000
```

```yaml
services:
  postgres:
    image: postgres:17-alpine
    environment:
      POSTGRES_USER: skymail
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?POSTGRES_PASSWORD gerekli}
      POSTGRES_DB: skymail
    volumes:
      - skymail-db:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U skymail -d skymail"]
      interval: 5s
      timeout: 3s
      retries: 20

  skymail-backend:
    image: ghcr.io/skylab-kulubu/skymail-backend:${SKYMAIL_BACKEND_TAG:-latest}
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      DATABASE_URL: postgres://skymail:${POSTGRES_PASSWORD:?POSTGRES_PASSWORD gerekli}@postgres:5432/skymail?sslmode=disable
      DATABASE_MIGRATIONS_MODE: apply
      KEYCLOAK_REALM_URL: ${KEYCLOAK_ISSUER:?KEYCLOAK_ISSUER gerekli}
      SKYMAIL_GRAPH: fake
      SKYMAIL_READER: "on"
    stop_grace_period: 30s

  skymail-frontend:
    image: ghcr.io/skylab-kulubu/skymail-frontend:${SKYMAIL_FRONTEND_TAG:-latest}
    depends_on:
      skymail-backend:
        condition: service_healthy
    environment:
      AUTH_SECRET: ${AUTH_SECRET:?AUTH_SECRET gerekli (openssl rand -base64 33)}
      AUTH_URL: ${AUTH_URL:-http://localhost:3000}
      KEYCLOAK_ISSUER: ${KEYCLOAK_ISSUER:?KEYCLOAK_ISSUER gerekli}
      KEYCLOAK_CLIENT_ID: ${KEYCLOAK_CLIENT_ID:-skymail}
      KEYCLOAK_CLIENT_SECRET: ${KEYCLOAK_CLIENT_SECRET:?KEYCLOAK_CLIENT_SECRET gerekli}
      API_URL: http://skymail-backend:3000
      ACCOUNT_URL: ${ACCOUNT_URL:-}
    ports:
      - "127.0.0.1:3000:3000"
    stop_grace_period: 15s

volumes:
  skymail-db:
```

Arka ucun zaten çalışıyorsa tek `docker run` yeter:

```bash
docker run --rm -p 127.0.0.1:3000:3000 \
  -e AUTH_SECRET="$(openssl rand -base64 33)" \
  -e AUTH_URL=http://localhost:3000 \
  -e KEYCLOAK_ISSUER=https://keycloak.example.com/realms/ornek \
  -e KEYCLOAK_CLIENT_SECRET=istemci-sirri \
  -e API_URL=http://skymail-backend.example.internal:3000 \
  ghcr.io/skylab-kulubu/skymail-frontend:latest   # son yayın; belirli sürüm için :vX.Y.Z (ilk yayına dek: :sandbox)
```

**Zorunlu ortam değişkenleri** (eksikse production süreci açılmaz ve hangisinin eksik olduğunu yazar; tam liste "[Ortam değişkenleri](#ortam-değişkenleri)"nde):

| Değişken | Anlamı | Örnek |
|---|---|---|
| `AUTH_SECRET` | Auth.js oturum çerezinin şifreleme anahtarı; Keycloak'a gitmez | `openssl rand -base64 33` çıktısı |
| `AUTH_URL` | Sitenin genel adresi; Keycloak dönüş adresi bundan kurulur. Yerine `AUTH_TRUST_HOST=true` da kabul edilir (vekilin `Host` başlıklarına güvenilir) | `http://localhost:3000` |
| `KEYCLOAK_ISSUER` | Realm adresi; hem tarayıcıdan hem kapsayıcının içinden aynı adresle erişilebilmeli | `https://keycloak.example.com/realms/ornek` |
| `KEYCLOAK_CLIENT_SECRET` | `skymail` istemcisinin sırrı | `istemci-sirri` |
| `API_URL` | skymail-backend'in sunucudan erişilen adresi (tarayıcı oraya gitmez) | `http://skymail-backend:3000` |

**Sağlık ucu:**

| Uç | Yanıt |
|---|---|
| `GET /api/health` | Canlılık: süreç cevap verdikçe `200 {"status":"ok"}`. Keycloak'a ve arka uca hiç gitmez, oturum istemez. İmajın `HEALTHCHECK`'i (BusyBox `wget`) bunu sorar |

**İlk giriş:**

1. Keycloak realm'inde `skymail` istemcisi olmalı (`src/auth.ts`, `src/lib/auth/`):
   - gizli (confidential) istemci, Standard flow açık, PKCE `S256` (site `pkce` ve `state` denetimi ister);
   - Valid redirect URI `<AUTH_URL>/api/auth/callback/keycloak`, Valid post logout redirect URI `<AUTH_URL>` (çıkışta Keycloak'ın `end_session`'ına `post_logout_redirect_uri` ve `id_token_hint` ile gidilir);
   - istemci rolleri `skymail:use`, `skymail:manage` (YK), `skymail:read` (DK); site rolleri erişim token'ının `resource_access.skymail.roles`'undan okur;
   - erişim token'ının `aud`'u `skymail`'i adlandırmalı (skymail-backend yoksa 401 döner).

   SKY LAB realm'inde bunları e-skylab-keycloak'ın uzlaştırıcısı kurar.
2. Girişte Keycloak'ın oturum açma ekranı gelir; dönüşte `/` kişinin ilk kutusunu açar. Ne rolü ne etkin Kulüp adresi olan biri 403 sayfasını görür; `skymail:use` rolü olan ama adresi atanmamış biri "Adresin henüz atanmadı." görür.
3. Kulüp adresi atamak ve gerçek posta akışı core, Keycloak, SkyNotify ve gerçek `info@` kutusuyla birlikte çalışır (skymail-backend README'si "Hızlı başlangıç"): tüm platform kurulumu [e-skylab](https://github.com/skylab-kulubu/e-skylab)'da.

## Amaç

SkyMail kulübün ortak posta ürünüdür ([ADR 0100](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0100-skymail-gives-yk-members-a-club-address-as-an-alias-of-info-and-runs-as-its-own-product.md)). Bir Member'a verilen Kulüp adresi ayrı bir kutu değil, tek Kulüp kutusu `info@`'nun takma adıdır. Bu repo ürünün web sitesidir: kişinin kendi postası ("Benim postalarım"), YK'nın ekip kutusu ("info@ / Sahipsiz"), DK'nın salt okur görünümü ("Kişiler"), yazma penceresi, imza ve adres ekranları. Görünen ad her yerde **SkyMail**. Postayı okuyan, gönderen ve kim neyi görür kararını veren skymail-backend'dir; bu site onun `/v1` uçlarını kişinin token'ıyla sunucudan çağıran bir BFF'tir ve hiçbir posta verisi saklamaz.

SkyNotify (bildirim ve toplu posta) ayrı bir üründür. 24 Kasım 2026'ya kadar "SkyMail" SkyNotify'ın adıydı ([ADR 0091](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0091-skymail-is-renamed-skynotify-and-the-name-skymail-goes-to-the-club-mailbox.md)): eski ADR'lerde SkyMail ya da `skymail-frontend` SkyNotify'ın konsolu demektir. Bu repodaki birçok dosya skynotify-frontend'den kopyalanmış ya da uyarlanmıştır; dosya başında kaynak commit yazar.

Bu sürümde giriş, çıkış, sağlık ucu, posta kabuğu (menü, yetki, rotalar), "Benim postalarım" (liste, okuma, durumlar, arama; DK'nın salt okur görünümü), yazma (yeni posta, yanıt, ilet, taslak, imza), info@ / Sahipsiz ve Adresler var.

## Platformdaki yeri

SkyMail, [e-skylab](https://github.com/skylab-kulubu/e-skylab) platformunun bir ürünüdür ([mimari](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/architecture.md), [repolar](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/repositories.md)). Tarayıcı yalnız bu sitenin kökenine istek atar; skymail-backend'in genel bir adresi yoktur ve onu yalnız bu sitenin sunucusu Docker ağından çağırır ([ADR 0100](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0100-skymail-gives-yk-members-a-club-address-as-an-alias-of-info-and-runs-as-its-own-product.md); token'ı sunucuda tutan BFF kalıbı [ADR 0058](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0058-admin-panel-keeps-tokens-on-its-server.md)).

```mermaid
flowchart LR
  B["Tarayıcı"] -->|"sayfalar, server action'lar,<br/>/api/mail/…"| FE["skymail-frontend (BFF)<br/>mail.yildizskylab.com"]
  B -->|"giriş, çıkış"| KC["Keycloak<br/>e-skylab realm"]
  FE -->|"kod değişimi, yenileme,<br/>istemci sırrıyla"| KC
  FE -->|"/v1, kişinin token'ı"| BE["skymail-backend<br/>(yalnız iç ağ)"]
  FE -->|"GET /v1/users/me/shell,<br/>kişinin token'ı"| CORE["core-backend<br/>api.yildizskylab.com"]
  FE -.->|"bağlantı: Hesap merkezi"| AC["Account Center<br/>my.yildizskylab.com"]
```

| Karşı taraf | Yön | Ne için |
|---|---|---|
| Tarayıcı | gelen | Sayfalar, server action'lar (okundu, yıldız, arşiv, çöp, imza…), yazma penceresinin `/api/mail/v1/…` çağrıları, gövde/ek/uzak görsel dosyaları |
| Keycloak | giden | `skymail` istemcisiyle giriş (Authorization Code + PKCE), token yenileme, çıkışta arka kanal oturum kapatma; tarayıcı yalnız giriş ve çıkış için gider |
| skymail-backend | giden | Bütün posta verisi: `/v1/me`, `/v1/me/address`, `/v1/me/…`, `/v1/team/…`, `/v1/people/…`, `/v1/addresses`; kişinin erişim token'ıyla |
| core-backend | giden | Sol üstteki uygulama geçişi ve sağ üstteki profil fotoğrafı: `GET /v1/users/me/shell`, kişinin erişim token'ıyla, kişi başına dakikada bir (`src/lib/shell-apps.ts`) |
| Medya CDN'i | tarayıcı | Profil fotoğrafı (`cdn.yildizskylab.com`, sandbox `sandbox-cdn.`); CSP `img-src`'nin dışarı açık tek kökeni |
| Account Center | bağlantı | Hesap menüsündeki "Hesap merkezi" satırı (`ACCOUNT_URL`); çağrı yok |

## Teknoloji

| Katman | Teknoloji |
|---|---|
| Çatı | Next.js 16.4 (App Router, `output: "standalone"`, `src/proxy.ts`), React 19.3 |
| Dil | TypeScript 5.9 |
| Kimlik | Auth.js (`next-auth` 5.0.0-beta.32), Keycloak sağlayıcısı, JWT oturumu şifreli çerezde |
| Arayüz | `@skylab-kulubu/skylcn-ui` ^0.3.0 (npm; [ADR 0055](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0055-skylcn-ui-is-the-shared-design-system.md), [ADR 0064](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0064-public-sites-take-only-tokens-and-interactive-components-from-skylcn-ui.md)), Tailwind CSS 4.3, lucide-react |
| Paket yöneticisi | Yarn 4.14.1 (depoda, `.yarn/releases`; `nodeLinker: node-modules`) |
| Çalışma ortamı | Node.js 26 (`node:26-alpine`) |
| Test | `node:test` + `tsx` (birim), Playwright 1.63 (uçtan uca, Chromium) |
| Kapsayıcı | Docker (çok aşamalı), GHCR, Dokploy |

## Mimari

```text
skymail-frontend/
├── src/
│   ├── auth.ts                 Auth.js + Keycloak (gizli istemci, PKCE), oturum çerezi
│   ├── proxy.ts                oturum kapısı, CSP nonce'u, oturum çerezi yazımının süzülmesi
│   ├── instrumentation*.ts     açılışta eksik ortam değişkeni denetimi
│   ├── app/
│   │   ├── (mail)/             posta sayfaları: [view], team/[view], people/…, threads/[id],
│   │   │                       compose, addresses, settings; layout.tsx kabuğu kurar
│   │   ├── login/              giriş ekranı
│   │   ├── api/auth/           Auth.js uçları
│   │   ├── api/health/         canlılık
│   │   ├── api/mail/[...path]/ yazma penceresi ve dosya yolu (arka uca vekil)
│   │   └── onizleme/posta/     sahte veriyle önizleme (yalnız `yarn dev`)
│   ├── components/
│   │   ├── mail/               posta parçaları (liste, konuşma, okuma bölmesi, yazma, çerçeve…)
│   │   ├── shell/              kabuk, menü, hesap menüsü, sayfa durumları
│   │   ├── settings/           Ayarlar, imza editörü
│   │   ├── auth/, layout/      giriş ekranı, tema eşitleme
│   └── lib/
│       ├── access*.ts          kim neyi görür (yetenek listesi)
│       ├── api/                arka uç istemcisi, izinli yazma biçimleri (data-routes.ts), dosya yolu
│       ├── auth/               token yenileme, çıkış, dönüş adresi, çerez yazımı
│       ├── mail-*.ts, send.ts, drafts.ts, signatures.ts …   posta işlemleri (server action'lar dahil)
│       ├── content-security-policy.ts, settings.ts, runtime-config.ts, features.ts
├── tests/e2e/                  Playwright testleri; fixtures/ sahte skymail-backend ve oturum
├── examples/                   docker-compose.yml: hazır imajlarla deneme
└── Dockerfile, next.config.ts, playwright.config.ts, .env.example, THIRD_PARTY_NOTICES.md
```

**Katmanlar ve bağımlılık yönü:** `src/proxy.ts` (oturum, CSP) → `app/` sayfaları ve rotaları (sunucu bileşenleri; veriyi sunucuda çeker, yetkiyi `lib/access` ile sorar) → `components/` (yalnız çizim; rol okumaz, eline verilen yetenek ve işleyicilerle çalışır) → `lib/` (arka uç çağrıları, server action'lar, saf kurallar). Arka uca giden her çağrı `lib/api/` üzerinden ve oturumun token'ıyla sunucudan gider; tarayıcıda token yoktur.

**Ana kalıplar:**

- **BFF:** token'lar Auth.js'in şifreli çerezinde, sunucuda; tarayıcı yalnız kendi kökenine istek atar (CSP `connect-src 'self'`).
- **Tek yetki yeri:** `src/lib/access.ts` yetenek listesi; sayfalar yazma işleyicilerini yetkisiz kişiye hiç vermez.
- **İzin listeli vekil:** `/api/mail/…` yalnız `data-routes.ts`'teki biçimleri ve dosya yollarını geçirir; gerisi reddedilir.
- **Tek imaj:** ortama özgü her ayar istek anında ortamdan okunur; `deploymentId` derleme başına (`SKYMAIL_BUILD_ID`), start-first dağıtımda iki derlemenin parçaları karışmaz.
- **Özellik anahtarları:** arka ucu ya da bileti gelmemiş düğmeler `src/lib/features.ts` ile hiç çizilmez (şu an `notificationSettings`).

## Ana kavramlar

Terimler e-skylab [CONTEXT.md](https://github.com/skylab-kulubu/e-skylab/blob/main/CONTEXT.md)'dekiyle ve skymail-backend README'sindekiyle aynıdır.

| Terim | Anlamı |
|---|---|
| Member | `UYELER` ağacındaki kullanıcı. Kulüp adresi yalnız Member'a verilir; YK üyeliği koşul değil |
| YK, DK | YK ekip kutusunu ve adresleri yönetir (`skymail:manage`); DK her şeyi salt okur, hiçbir şey yazmaz (`skymail:read`, [ADR 0077](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0077-dk-reads-everything-and-writes-nothing.md)) |
| Kulüp kutusu (Club mailbox) | Tek Exchange kutusu `info@yildizskylab.com`: bütün Kulüp adreslerinin ve `info@`'nun kendi postası. SkyMail hiçbir iletiyi silmez; "çöp" yalnız görünümden gizler |
| Kulüp adresi (Club address) | Kişinin `ad.soyad@yildizskylab.com` adresi: Kulüp kutusunun takma adı. Durumları `pending`, `active`, `released`, `available`, `removed` (`GET /v1/me/address`) |
| Kulüp e-postası (Club e-mail) | Etkin Kulüp adresinin kişinin Keycloak hesabındaki karşılığı (`clubEmail`); skymail-backend yazar, bu site göstermez ve değiştirmez |
| Benim postalarım | Etkin Kulüp adresi olan herkesin, rolü olsun olmasın, kendi görünümü |
| Ekip kutusu ("info@ / Sahipsiz", Team inbox) | YK'nın ortak görünümü: `info@`'ya gelen ve Sahipsiz iletiler; DK salt okur |
| Sahipsiz ileti (Unowned message) | Etkin bir Kulüp adresine bağlanamayan ileti; ekip kutusuna düşer |
| Kişiler | DK'nın, etkin adresi olan herkesin postasını salt okuduğu görünüm (`GET /v1/people`) |

## Kabuk ve yetki

Kim neyi görür tek yerde: `src/lib/access.ts` (yetenek listesi). Bileşenler rol okumaz, ona sorar. Kişinin rolleri `GET /v1/me`'den, adresi `GET /v1/me/address`'ten gelir (ikisi de sunucudan).

| Kim | Menü |
|---|---|
| Etkin Kulüp adresi olan (rolü olsun olmasın) | Benim postalarım; Yeni posta, Ayarlar |
| `skymail:use`, adresi yok ya da henüz etkin değil | Benim postalarım: "Adresin henüz atanmadı." |
| YK (`skymail:manage`) | info@ / Sahipsiz, Adresler, Yeni posta (Kimden: `info@` ya da kendi etkin adresi), Ayarlar (`info@` imzası) |
| DK (`skymail:read`) | Kişiler (`GET /v1/people`: etkin adresi olan herkes, salt okur), info@ / Sahipsiz ve Adresler (salt okur); üstte "Salt okur" |
| Ne rolü ne adresi olan | 403 sayfası |

Sol üstteki "SKY LAB / Mail" kulübün uygulama geçişidir: core'un `GET /v1/users/me/shell` yanıtındaki, kişinin açabildiği uygulamalar (Yönetim, Forms, Notify, Mail, Hesap merkezi; katalog core'da) tek tıkla açılır, Mail işaretlidir. Core listede Mail'i vermezse Mail kendi yerine eklenir; yalnız Mail kalırsa ad düz bağlantıdır. Sağ üstteki hesap düğmesi aynı yanıttaki fotoğrafı gösterir, yoksa baş harfler. Core yanıt vermezse (401, 403, 5xx, 2 sn zaman aşımı, bozuk yanıt) görünüm bugünkü gibidir: geçiş yok, baş harfler; sayfa hata vermez. Yanıt kişi başına 60 sn, hata 10 sn bellekte tutulur. Fotoğraf için `GET /v1/users/me` çağrılmaz (o uç token claim'lerinden kayıt eşitler). Core'u çağırabilmek için `skymail` istemcisinin token'ında core audience'ı olmalı (Keycloak mapper'ı).

DK'ya hiçbir yazma düğmesi çizilmez (Yeni posta, Yanıtla, Tümünü yanıtla, İlet, Ata, Arşivle, Çöp, Yıldız, Okundu/Okunmadı, toplu seçim, taslak, imza, adres işlemleri): sayfalar `canWrite(access, kapsam)` yanlışsa bu düğmelerin işleyicilerini parçalara hiç vermez.

Rotalar: `/inbox|starred|sent|drafts|archive|junk|trash` (Benim postalarım), `/team/open|assigned|starred|sent|drafts|archive|junk|trash` (info@ / Sahipsiz), `/people` ve `/people/:sub/:görünüm` (DK), `/threads/:id`, `/compose`, `/addresses`, `/settings`. `/` kişinin ilk kutusunu açar. Üst çubuktaki arama ekrandaki görünüme `?q=` ile gider.

## Ayrıntılı işleyiş

### Benim postalarım

Bir görünüm (`/inbox`, `/people/:sub/inbox`…) konuşma listesi ve yanında açık konuşmadır; dar ekranda (lg altı) ikisi sırayla ekranı kaplar. Ekrandaki her seçim adreste: `q` (tam metin arama, ekrandaki görünümde), `unread`, `starred`, `has_attachments`, `from`, `to`, `after`, `before`, `page`, `thread` (açık konuşma). Adlar skymail-backend'inkilerle aynı (`src/lib/mail-query.ts`).

- Okuma GET'tir ve hiçbir durumu değiştirmez. Kişinin kendi konuşmasını açması onu okundu yapar: ayrı bir POST (server action, `src/lib/mail-actions.ts`, yalnız `/v1/me`). Yıldız, arşiv, çöp, geri alma ve "Çöpü boşalt" da öyle; toplu seçim konuşmalarla çalışır.
- DK (ve yazamayan herkes) için sayfa server action'ları bileşene hiç vermez: yazma düğmesi çizilmez, açmak okundu yapmaz; konuşmada "Salt okur" yazar. Kişinin çöpü boşaltarak gizlediği ileti DK'ya "Gizlendi" diye görünür.
- `/threads/:id` kutu söylemez: yazma izni arka ucun yanıtından (`writable`) gelir; gelmezse yazma düğmesi çizilmez ("Postalarımda aç" kişinin kendi görünümüne götürür).
- Gövde yalnız `SafeHtmlFrame`'in sandbox çerçevesinde; konu, ön izleme, adresler ve ek adları düz metin. Uzak görseller arka ucun görsel vekilinden gelir (`data-skymail-remote-src`), "Görselleri göster"e basılınca ve aynı anda en çok 8 tane; çerçevenin politikası `img-src`'yi dışarı hiç açmaz.
- Dosya yolu `/api/mail/v1/…`: tarayıcı arka uca gitmez; bu yol yalnız bir iletinin gövdesini, bir eki ve bir uzak görseli geçirir (`src/lib/api/mail.ts` `fileRequest`), oturumun token'ıyla. Ekin türü, `Content-Disposition`'ı ve `sandbox`'ı arka ucun koyduğu gibidir. PDF sayfada ön izlenmez, indirilir; görseller ön izlenir.
- Son sayfadaki konuşmaların hepsi taşınınca (arşiv, çöp) liste kalan son sayfaya döner.
- Klavye: `j`/`k` sonraki/önceki konuşma (Taslaklar'da taslak; taslak açıkken yalnız odak listedeyken), `e` arşiv, `#` çöp, `s` yıldız, `/` arama, `?` liste.

### Yazma

Yazma penceresi (`ComposeWindow`) `/compose`'ta tam sayfa, listenin yanında (okuma bölmesinin yerinde) yanıt, ilet ve Taslaklar'dan açılan taslak için açılır. Aynı pencere ve aynı çağrılar ekip kutusunda da çalışır (`box`: `personal` → `/v1/me`, `team` → `/v1/team`). `/compose`'ta kutu Kimden'e göre seçilir: info@ ekip taslaklarına, kişinin adresi kendi taslaklarına; taslak yapılınca Kimden ve kutu değişmez.

- Taslak (SPEC §7.3): yeni postada ilk değişiklikte yapılır, sonra değişen alanlar 5 sn'de bir `PATCH …/drafts/{id}` ile, gördüğü `revision` ile kaydedilir. Başka pencere kaydetmişse (409 `mail.draft_changed`) pencere söyler: "Son hâlini aç" ya da "Benimkini kaydet". Yanıtı gelmeyen kayıttan sonra taslak okunur: o kayıt taslakta duruyorsa pencere onu kendi kaydı sayar, uyarı çıkmaz; taslaktaki HTML farklıysa metin bir kez daha yazılır. Ekler seçildiği an taslağa yüklenir (ilerlemeyle); yükleme yarıda kalırsa taslak yeniden okunur ve listede gerçekten duran ekler gösterilir. Gönder, kaydedilmemişi kaydedip `POST …/drafts/{id}/send?revision=` yapar; gönderim sürerken pencere kapatılamaz, taslak silinemez.
- Alıcı kutusu virgül, noktalı virgül ve satır sonunda böler; tırnak içindeki adın virgülü (`"Doğan, Ahmet" <a@ornek.com>`) bölmez. Adresteki büyük İ i olur; adıyla yazılmışsa çevrilen adres kutuda adın yanında görünür.
- Yanıtla, Tümünü yanıtla, İlet: pencere `GET …/messages/{id}/compose` varsayılanlarıyla açılır (Kimden, alıcılar, konu, iletinin ekleri); imza bu Kimden'e göre konur. Taslak ilk yazışta `answers` ile yapılır; hiç yazılmadan kapatılan pencere taslak bırakmaz. Alıntı editörde değil: altta katlanmış, salt okunur "Önceki ileti" (ileti okuma ucu, sandbox çerçeve); arka uç gönderimde ekler (taslağın `quote` ve `original_id` alanları). Kısayollar `r`, `a`, `f`.
- Sayfadan çıkarken (pagehide) kaydedilmemiş değişiklik `fetch keepalive` ile gider. Yapıştırılan HTML editörün izin listesinden geçer. Son gönderimi başarısız taslak bunu listede ve pencerede söyler.
- Taslak tutulamazsa (200 taslak dolu) pencere yine gönderir: `POST …/messages` ya da `POST …/messages/{id}/reply|reply-all|forward`, ekleriyle (alıntıyı arka uç ekler).
- Her gönderimde yeni `Idempotency-Key`; aynı anahtar yalnız aynı iletinin geçici hatası ya da yanıtsızlığından sonra. Sonuç `GET …/sends/{id}` ile yoklanır, POST tekrarlanmaz.
- İmza (SPEC §7.2): Ayarlar'da kişinin imzası, YK'ya ayrıca info@ imzası (kalın, italik, altı çizili, bağlantı, satır; 10 000 karakter). Yazma penceresi Kimden'e göre metnin altına koyar. Bildirim tercihi arka uç ucu gelince (bilet 19) eklenir.
- Tarayıcının yazma çağrıları `src/lib/api/data-routes.ts`'teki biçimlerle sınırlı; değişiklik yalnız `Sec-Fetch-Site: same-origin` ile. Gövdesinde dosya olabilenler (gönderim, yanıt, ilet, taslağa ek) proxy'den geçmez, akışla 32 MB'ta kesilir; JSON gövdeler 8 MB'ta.

### info@ / Sahipsiz ve Adresler

- Ekip kutusu `/team/...` (`GET /v1/team/threads`, `…/search`, `…/counts`): Açık'ta süzgeç (Tümü / info@ / Sahipsiz, `?source=`), okuma bölmesinde ipucu (Bcc ile geldi, Bırakılmış adres, info@'ya geldi) ve "Atanan: …". Durum bütün YK için tek: okundu, yıldız, arşiv, çöp `POST /v1/team/messages/batch`, `…/trash/empty` (server action). DK salt okur: yazma düğmesi yok, açmak okundu yapmaz; ekip taslaklarını salt okur görür.
- Ata: etkin adreslerden çoklu seçim (`GET /v1/addresses?state=active`); yeni kişiye konuşmanın son iletisi atanır (`POST …/assign`), çıkarılan kişi onu taşıyan her iletiden geri alınır (`POST …/unassign`). Arka uçtaki gibi bir seferde en çok 20 kişi.
- Adresler (YK yazar, DK bütün ekranı salt okur görür; DK'nın yazma action'ı arka uca gitmez): bütün adresler, özet şeridi, süzgeçler (Karar bekleyen, YK'da değil, durumlar), satırda Exchange'te eklendi, Atamayı geri al, Bırak, YK'dan çıkış sorusu (Bırak / Kalsın), Geri ver, Exchange'ten kaldırılsın / kaldırıldı, İletileri devret (`POST /v1/team/reassign`, hemen "Geri al"), Kulüp e-postası eşitleme durumu; "Exchange planını indir" (JSON). Yeni kişiye adres atamak için üye araması arka uçta yok (açık iş).

### BFF

SkyMail bir BFF'tir: Keycloak'ın `skymail` istemcisi gizli (confidential) istemcidir; kod değişimi ve token yenileme istemci sırrıyla bu sunucudan yapılır. Token'lar Auth.js'in şifreli oturum çerezinde durur; tarayıcının okuyabildiği oturumda (`/api/auth/session`) token yoktur. skymail-backend'i yalnız bu sunucu çağırır (`API_URL`, Docker ağında); tarayıcı yalnız kendi kökenine istek atar (CSP `connect-src 'self'`). Oturum çerezi https'te `__Host-` öneklidir. Süresi dolmak üzere olan token proxy'de ve sunucunun okuduğu yerde aynı yenileme deposuyla yenilenir, böylece uzun aradan sonraki ilk sayfa da geçerli token'la çağırır. Oturum başka bir yerde biterse (başka bir kulüp sitesinde çıkış, yönetici, devre dışı ya da silinen hesap) Keycloak çıkış token'ını `<AUTH_URL>/api/auth/backchannel-logout`'a gönderir (OIDC Back-Channel Logout 1.0; istemcide `backchannel.logout.url` ve `backchannel.logout.session.required`, e-skylab-keycloak'ın uzlaştırıcısı kurar); token doğrulanır (imza, `iss`, `aud`, `iat`, `events`, `jti` tekrarı, `sid`/`sub`) ve o oturumun çerezi bir sonraki okumada düşer, posta yolları 401 verir (`src/lib/auth/backchannel-logout.ts`). Bellek süreçtedir: birden çok süreçte diğerleri oturumu en geç erişim token'ı bitince düşürür.

Arka plan istekleri (prefetch, server action, RSC) oturum çerezini yalnız oturum değiştiyse (yenilenmiş ya da reddedilmiş token) yazar; yalnız süreyi uzatan yazımları süzülür (`src/lib/auth/session-cookie-writes.ts`). Böylece çıkıştan önce yola çıkmış bir istek eski oturumu tarayıcıya geri koyamaz. Çıkış hem Keycloak oturumunu (arka kanal, yenileme token'ıyla) hem çerezi kapatır, sonra tarayıcıyı Keycloak'ın `end_session`'ından geçirir.

### Posta parçaları

Posta arayüzünün parçaları `src/components/mail/` altında, skylcn-ui'nin var olan parçalarıyla yazıldı (skylcn-ui'ye posta parçası eklenmez; [ADR 0100](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0100-skymail-gives-yk-members-a-club-address-as-an-alias-of-info-and-runs-as-its-own-product.md)): klasör menüsü (`MailFolderNav`), ileti satırı ve listesi (`MessageRow`, `MessageList`), konuşma (`ThreadView`), okuma bölmesi ve komut çubuğu (`ReadingPane`), gövde çerçevesi (`SafeHtmlFrame`: `sandbox`, betik yok, uzak görseller istenene kadar kapalı), adres rozeti (`AddressChip`), alıcı kutusu (`RecipientInput`), yazma penceresi (`Composer`), ek (`AttachmentChip`) ve klavye kısayolları (`useMailShortcuts`, `ShortcutHelp`).

Sahte veriyle önizleme yalnız `yarn dev`'de: `/onizleme/posta?ekran=liste|okuma|ekip|yazma|kisayollar` (`page.dev.tsx`; `next.config.ts` `pageExtensions`, production derlemesine girmez).

## API

Bu repo bir API sunmaz; kendi rotaları yalnız bu sitenin sayfaları içindir:

| Rota | Ne |
|---|---|
| `GET /api/health` | Canlılık (oturumsuz) |
| `/api/auth/*` | Auth.js: giriş, dönüş (`/api/auth/callback/keycloak`), oturum (token'sız) |
| `/api/mail/v1/…` | Yazma penceresinin çağrıları ve gövde/ek/uzak görsel dosyaları; yalnız `src/lib/api/data-routes.ts` ve `src/lib/api/mail.ts`'teki biçimler, oturumun token'ıyla skymail-backend'e geçer. Oturumsuz istek 401 alır, yönlendirilmez |

Verinin kaynağı skymail-backend'in `/v1` API'sidir (OpenAPI 3.1: [`docs/swagger.yaml`](https://github.com/skylab-kulubu/skymail-backend/blob/main/docs/swagger.yaml), çalışan arka uçta `/docs`). Site onu kişinin token'ıyla çağırır; servis hesabı ya da uygulama izni ([ADR 0101](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0101-service-to-service-endpoints-are-public-v1-routes-guarded-by-application-permissions.md)) kullanmaz. Hatalar `application/problem+json` ([ADR 0010](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0010-rfc7807-not-dataresult.md)); site koda göre ileti gösterir (ör. 409 `mail.draft_changed`). Platformun ortak API belge sayfası (Scalar) `api.yildizskylab.com` kökünde hazırlanıyor, henüz yayında değil.

## Olaylar

Bu site RabbitMQ'ya bağlanmaz: olay yayımlamaz, tüketmez; AsyncAPI dosyası yoktur. Bildirimler (yeni posta, adres atandı…) skymail-backend'den SkyNotify'a gider.

## Yerel geliştirme

Node 26; Yarn depodaki sürümdür (`.yarn/releases`, Yarn 4.14.1).

```bash
cp .env.example .env.local   # AUTH_SECRET ve KEYCLOAK_CLIENT_SECRET'ı doldur
yarn install
yarn dev                      # http://localhost:3000
```

Arka uç için skymail-backend'i yerelde `SKYMAIL_GRAPH=fake` ve (bu site 3000'de olduğu için) `APP_PORT=3001` ile çalıştır, `API_URL`'yi ona ver (`.env.example`'daki `http://localhost:3001`). Keycloak'ta `skymail` istemcisine yerel dönüş adresi `http://localhost:3000/api/auth/callback/keycloak` eklenmiş olmalı.

### Ortam değişkenleri

Hepsi çalışma anında okunur; sandbox ve production aynı imajı kullanır. Örnek: `.env.example`.

| Değişken | Zorunlu | Açıklama |
|---|---|---|
| `AUTH_SECRET` | evet | Auth.js çerez şifrelemesi; Keycloak'a gitmez. Üretmek için `openssl rand -base64 33`. |
| `AUTH_URL` | production'da | Sitenin genel adresi (`https://mail.yildizskylab.com`, sandbox `https://sandbox-mail.yildizskylab.com`); Keycloak dönüş adresi bundan kurulur. https ise oturum çerezi `__Host-` önekli olur. Yerelde boş bırakılır. |
| `AUTH_TRUST_HOST` | | `AUTH_URL` yerine: Auth.js vekilin `Host` başlıklarına güvenir. İkisinden biri production'da zorunlu. |
| `KEYCLOAK_ISSUER` | evet | Realm adresi (`https://e.yildizskylab.com/realms/e-skylab`, sandbox `…/realms/e-skylab-sandbox`). CSP'nin `form-action`'ına da girer. |
| `KEYCLOAK_CLIENT_ID` | | Varsayılan `skymail`. |
| `KEYCLOAK_CLIENT_SECRET` | evet | `skymail` istemcisinin sırrı; Dokploy'da OpenBao referansı ([ADR 0049](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0049-secrets-live-in-openbao-and-services-hold-references.md)). |
| `API_URL` | evet | skymail-backend'in sunucudan erişilen adresi (ör. `http://skymail-backend:3000`). |
| `CORE_API_URL` | | core-backend'in adresi; uygulama geçişi ve profil fotoğrafı için `GET /v1/users/me/shell`. Boşsa realm'den: `e-skylab-sandbox` → `https://sandbox-api.yildizskylab.com`, değilse `https://api.yildizskylab.com`. |
| `PROFILE_PICTURE_ORIGIN` | | Fotoğrafların yüklenebildiği tek köken (CSP `img-src`); başka kökendeki fotoğraf gösterilmez. Boşsa realm'den: `https://cdn.yildizskylab.com`, sandbox `https://sandbox-cdn.yildizskylab.com`. |
| `ACCOUNT_URL` | | Hesap merkezi adresi (`https://my.yildizskylab.com`); hesap menüsünde "Hesap merkezi" satırı. Boşsa ya da http(s) değilse satır çıkmaz. |
| `CSP_MODE` | | Varsayılan engeller; `report-only` yalnız raporlar (teşhis için). |
| `SKYMAIL_BUILD_ID` | | Derleme argümanı (çalışma anı değil): Next.js `deploymentId`'si; `ghcr.yml` commit SHA'sını verir. |

Eksik zorunlu değişkenle production süreci başlamaz (`src/instrumentation-node.ts`); geliştirmede yalnız uyarır.

## Test

- `yarn typecheck`, `yarn lint`, `yarn test` (birim, `src/**/*.test.ts` ve `*.test.tsx`; parçalar `react-dom/server` ile çizilip denetlenir).
- `yarn test:e2e`: Playwright; site production derlemesiyle koşar, sunucusu sahte bir skymail-backend'i çağırır (`tests/e2e/fixtures/fake-backend.mjs`, postalar `fake-mail.mjs`), oturum Keycloak'sız üretilir. Keycloak ya da gerçek Graph'a hiç gidilmez. Varsayılan port 3023 (sahte arka uç 3024); `E2E_PORT` ile değişir, iki checkout aynı anda koşabilir.

## CI

- `checks.yml`: `scope` (fast/full/tested) → `verify` (typecheck, lint, birim), `e2e`, `image` (itmeden `docker build`) → `checks` (zorunlu denetim).
  - **fast:** main'e açılan PR. Yalnız belge değiştiyse (`docs/*`, `*.md`, `LICENSE`, `examples/*`) verify, e2e ve image koşmaz.
  - **full:** main'e push, elle koşu (`gh workflow run checks.yml --ref <dal>`), `full-ci` etiketli PR, main'in test etmediği bir ağaçla production'a PR.
  - **tested:** production'a PR'ın ağacını main'deki bir push zaten yeşil test etmişse hiçbir şey yeniden koşmaz.
- `dependabot.yml`: yalnız `@skylab-kulubu/*` ve Actions, haftalık ([ADR 0055](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0055-skylcn-ui-is-the-shared-design-system.md), [ADR 0064](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0064-public-sites-take-only-tokens-and-interactive-components-from-skylcn-ui.md)).

## Dağıtım

- İmaj: [`ghcr.yml`](.github/workflows/ghcr.yml) e-skylab'ın ortak iş akışını ([ADR 0103](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0103-products-are-versioned-with-semver-and-a-release-tags-the-image-built-once-on-main.md)) çağırır: main push'unda imajı iki platform için bir kez derler (`sandbox`, `sha-<7>`; SBOM ve provenance, Trivy taraması) ve sandbox Dokploy kancasını çağırır. `production`'a push (main'in tek squash commit'i, [ADR 0089](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0089-main-goes-to-sandbox-production-promotes-the-same-tree-from-a-squashed-branch.md)) → main'de aynı ağacı yeşil test etmiş imaj yeniden derlenmeden `:production` ve `:sha-<7>` olur; ağaç main'de var ama test edilmiş imaj yoksa iş durur, derlemez; yalnız main'in hiç görmediği ağaç (production'a doğrudan düzeltme) derlenir. production'ın Dokploy imaj alanı özete sabittir; dağıtımı yayın sihirbazı yapar.
- Sürüm: yayın sihirbazı production'da koşan özeti doğruladıktan sonra `vX.Y.Z` Release'ini açar; [`surum.yml`](.github/workflows/surum.yml) aynı imaja `vX.Y.Z` (ve `vX.Y`, `vX`, `latest`) ekler, derlemez. PR başlıkları Conventional Commits biçimindedir ([`pr.yml`](.github/workflows/pr.yml)); not ve sürüm bunlardan hesaplanır. [`tarama.yml`](.github/workflows/tarama.yml) `production` ve `latest`'i haftada bir Trivy ile tarar (yalnız rapor).
- Dal modeli: iş main'e PR'la girer, main sandbox'a gider; production'a geçiş main'in ağacının tek squash commit'idir ([ADR 0089](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0089-main-goes-to-sandbox-production-promotes-the-same-tree-from-a-squashed-branch.md)).
- Paket görünürlüğü **public**: Dokploy GHCR'dan anonim çeker.
- Sandbox kanca sırrı (`DOKPLOY_SANDBOX_DEPLOY_HOOK`) yoksa adım atlanır.
- Kapsayıcı 3000'de dinler, `nextjs` kullanıcısıyla koşar. Swarm'ın start-first dağıtımı yeni görev `/api/health`'e cevap verene dek eskisini tutar. `SIGTERM`'de Next.js yeni bağlantı almaz, yoldaki istekleri bitirir; stop grace period en az 10 sn.
- Dokploy ortamı: yukarıdaki değişkenler; `KEYCLOAK_CLIENT_SECRET` ve `AUTH_SECRET` OpenBao referansıdır ([ADR 0049](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0049-secrets-live-in-openbao-and-services-hold-references.md)), `API_URL` arka ucun Docker ağındaki adı.

## Güvenlik ve kişisel veri ilkeleri

- **Posta saklanmaz:** site hiçbir ileti, ek ya da adres saklamaz; her şey istek anında skymail-backend'den gelir. Veritabanı yoktur.
- **Token:** erişim, yenileme ve kimlik token'ı yalnız Auth.js'in şifreli, `HttpOnly`, `SameSite=Lax` oturum çerezinde (https'te `__Host-` önekli: `Secure`, `Path=/`, alan adı yok). Tarayıcının okuyabildiği oturum token taşımaz. Çerezin anahtarı `AUTH_SECRET`'tır ve Keycloak'a gitmez.
- **Giriş:** Authorization Code + PKCE ve `state`; girişten sonraki dönüş adresi yalnız bu sitede bir yoldur (`src/lib/auth/redirect.ts`, açık yönlendirme yok). Çıkış Keycloak oturumunu da kapatır.
- **İstek güvenliği:** yazma çağrıları yalnız `Sec-Fetch-Site: same-origin` ve izin listesindeki biçimlerle; gövde boyutu sınırlı (32 MB dosyalı, 8 MB JSON).
- **İçerik güvenliği:** istek başına nonce'lu Content-Security-Policy (`connect-src 'self'`, `img-src` dışarı yalnız profil fotoğraflarının medya CDN'ine açık, `frame-ancestors 'none'`); ileti gövdesi betiksiz sandbox çerçevede; uzak görseller varsayılan kapalı ve yalnız arka ucun vekilinden (okurun adresi göndericiye gitmez). Ek başlıklar: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin`, COOP/CORP `same-origin`. `Strict-Transport-Security`'yi kenar vekil gönderir.
- **Günlük:** site kendi istek günlüğünü tutmaz; yazdığı satırlar açılışta eksik değişkenlerin adları ve Keycloak yenileme/çıkış hatalarının durum kodu ile OAuth hata kodudur (token, IP, adres ya da posta içeriği yok).
- **Sırlar:** imajda sır yok; Dokploy'da OpenBao referansı.
- **Güvenlik açığı bildirimi:** açığı herkese açık issue olarak yazma; kulübe `info@yildizskylab.com` adresinden e-postayla bildir.

## Katkı

- Her değişiklik main'e PR'la girer; doğrudan push yok. Zorunlu denetim `checks`; kod sahibi `.github/CODEOWNERS`'ta. PR'lar squash ile birleşir.
- Dal adları işe göre: `bilet-<no>-<konu>`, `feat/<konu>`, `fix/<konu>`.
- Commit ve PR başlıkları Conventional Commits önekli, Türkçe ve kısadır; değişikliği düz anlatır (ör. "fix(liste): Taslaklar'da arama gösterilmez"). Bilet numarası başlığa yazılmaz; bilet bağlantısı PR gövdesine konur. Kod yorumları İngilizce, arayüz metni Türkçe.
- skynotify-frontend'den kopyalanan ya da uyarlanan dosyanın başındaki kaynak commit ve telif satırı korunur; yeni kopyada `THIRD_PARTY_NOTICES.md`'ye eklenir.
- Yeni ayar `.env.example`'a ve bu README'nin ortam değişkenleri tablosuna yazılır.

## Ayrıntılı belgeler

- [`examples/docker-compose.yml`](examples/docker-compose.yml): hazır imajlarla deneme.
- [`.env.example`](.env.example): yerel ayar örneği.
- [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md): skynotify-frontend'den gelen dosyalar ve lisansı.
- skymail-backend: [README](https://github.com/skylab-kulubu/skymail-backend#readme), [`docs/swagger.yaml`](https://github.com/skylab-kulubu/skymail-backend/blob/main/docs/swagger.yaml) (`/v1` API'si).
- e-skylab: [CONTEXT.md](https://github.com/skylab-kulubu/e-skylab/blob/main/CONTEXT.md), [ADR'ler](https://github.com/skylab-kulubu/e-skylab/tree/main/docs/adr) (SkyMail: 0100; BFF 0058; DK 0077; uygulama izni 0101; hatalar 0010; sırlar 0049; skylcn-ui 0055/0064; yayın modeli 0089; ad değişikliği 0091).

## Lisans

MIT — bkz. [LICENSE](LICENSE). skynotify-frontend'den kopyalanan ya da uyarlanan dosyalar kendi MIT lisansıyla gelir; liste ve tam metin [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)'de, her dosyanın başında da kaynak commit ve telif satırı var.
