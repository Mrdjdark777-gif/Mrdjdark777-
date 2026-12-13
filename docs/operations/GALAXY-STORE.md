# Galaxy Store

How the Android app is published in Samsung Galaxy Store, what the store
requires, and what to repeat on every release. Prepared on 12 December 2026,
before the first submission. Re-check the store rules before each submission:
they change independently of this file.

## Owner's decisions (12 December 2026)

- Publish in Galaxy Store as an individual commercial seller. The Samsung
  account and Seller Portal country is **Italy**; the bank or PayPal account is
  Italian and in the same name as the passport.
- Countries: Russian-speaking countries **including Russia**, plus **Italy** (so
  the owner can see and install the app from his own Galaxy Store).
- The privacy policy has an English translation for the store reviewers:
  `https://truethrills.com/privacy?lang=en` (`lib/legal/en.ts`).
- The listener community (profiles and live comments) stays off.

## What the store requires, and where we stand

| Requirement | Status |
|---|---|
| Commercial seller status, even for free apps; name matching ID and bank account; documents in English | owner registers himself |
| Seller name, representative, phone, address and support email are shown publicly on the app page | owner is aware |
| Seller Portal country cannot be changed later and must match the bank country | Italy |
| Target API level 33 or higher | 36 (`android/app/build.gradle`) |
| At least one 64-bit binary | the APK has no native code (`lib/` is absent), so it runs on any ABI |
| No self-update, no downloading apps or APKs inside the app (Distribution Guide 1.1.8, 1.2.8, 3.2.2) | the manifest has no `REQUEST_INSTALL_PACKAGES`; the APK download link is hidden inside the app (`hasNativeClient()` in `app/studio.tsx`) |
| Privacy policy shown in the app and its URL given at registration (3.1.2) | `/privacy` in the app; `?lang=en` for the listing |
| Login not required, or a test account for reviewers (1.1.5) | no login |
| English as the default listing language when there are two or more countries (1.3.2) | listing below |
| Store name and icon identical to those on the device | name "True Thrills"; `docs/design/galaxy-store/icon-512.png` is the same original as the launcher icon (`public/brand/true-thrills-original.png`, pixel-identical at 192 px) |
| Screenshots and description must show the real app (1.3.3) | screenshots taken by the owner on his phone |
| Metadata must not promote other app stores (1.3.7) | the listing does not mention them |

## Release rule

Galaxy Store and the website distribute **the same APK**: the same package
name (`com.truethrills.listener`), the same signing key and the same
`versionCode`. On every Android release:

1. Raise `versionCode` and `versionName` in `android/app/build.gradle`.
2. Build and publish the APK to the site as before (`android-build.yml`,
   `lib/app-release.ts`).
3. Upload the same APK file to Seller Portal as a new binary and submit it
   for review. Do not upload a differently signed build: devices refuse to
   update across signing keys.

The web content (episodes, stories, the interface) is served by the server and
needs no new APK; only changes under `android/` do.

## Listing

Category: Entertainment (to be confirmed against the Seller Portal list).
Age rating: chosen in Seller Portal; not lower than the policy's 13+, since the
stories describe real disasters, injuries and deaths (no graphic imagery).

### English (default)

**Title:** True Thrills

**Description:**

> True Thrills is the app of the True Thrills channel: true survival stories
> told in Russian. Real events where people found themselves on the edge — and
> how they got through it.
>
> • Audio stories and podcasts with background playback and lock-screen
>   controls, playback speed, a sleep timer and "Continue" from where you
>   stopped.
> • Written stories in a book-style reader with pages, themes, font sizes and
>   bookmarks.
> • The channel's videos.
> • Live audio streams, with an archive of past streams.
> • Optional notifications about live streams and new episodes, by topic.
>
> No registration, no ads and no subscriptions: everything is free. The channel
> is supported by voluntary donations.
>
> The stories are in Russian. The app interface is available in Russian,
> Ukrainian, Romanian and Italian and follows your phone's language.

**Tags:** survival, true stories, podcast, audio stories, documentary, live
stream, Russian

### Russian

**Название:** True Thrills

**Описание:**

> True Thrills — приложение канала True Thrills: реальные истории выживания.
> Настоящие события, в которых люди оказались на грани, — и то, как они
> выбрались.
>
> • Аудиоистории и подкасты: слушайте в фоне и с заблокированным экраном,
>   меняйте скорость, ставьте таймер сна и продолжайте с того места, где
>   остановились.
> • Истории для чтения — как в книге: страницы, темы, размер шрифта, закладки.
> • Видео канала.
> • Прямые аудиоэфиры и архив прошедших эфиров.
> • Уведомления об эфирах и новых выпусках — по желанию и по темам.
>
> Без регистрации, рекламы и подписок: всё бесплатно. Канал живёт на
> добровольную поддержку слушателей.
>
> Интерфейс — на русском, украинском, румынском и итальянском, по языку
> телефона.

**Теги:** выживание, реальные истории, подкаст, аудиоистории, документальные
истории, прямой эфир

### Comments to the review team

> • No login is required. All content is free; there are no ads and no in-app
>   purchases.
> • Content: documentary storytelling about real survival events (accidents,
>   disasters, expeditions), narrated in Russian. No graphic imagery.
> • The interface follows the device language (Russian, Ukrainian, Romanian,
>   Italian); any other device language shows the Russian interface.
> • Notifications are optional and are used only for live streams and new
>   episodes.
> • Live streams happen at scheduled times; outside a stream the Live tab shows
>   the archive of past streams.
> • Embedded videos are the channel's own videos on YouTube (privacy-enhanced
>   mode), Rutube, VK and TikTok.
> • Privacy policy in English: https://truethrills.com/privacy?lang=en

## Countries

Russia, Italy, Moldova, Ukraine, Belarus, Kazakhstan, Kyrgyzstan, Uzbekistan,
Tajikistan, Armenia, Georgia, Azerbaijan, Latvia, Lithuania, Estonia, Israel —
whichever of these Seller Portal offers. Galaxy Store in Russia removes apps at
government request (AdGuard VPN, May 2025) and for sanctions reasons (VK,
Odnoklassniki and Max, July 2026); the owner accepted this.

## Sources

- [Galaxy Store: Prepare](https://developer.samsung.com/galaxy-store/prepare.html)
- [App Distribution Guide](https://developer.samsung.com/galaxy/distribute/distribution-guide)
- [Galaxy Self-Check List](https://developer.samsung.com/galaxy-store/self-check-list-galaxy.html)
- [Galaxy Store FAQ](https://developer.samsung.com/galaxy-games/faq.html)
