import type {LegalPack} from './types';

/*
 * Английская политика конфиденциальности (12 декабря 2026, владелец: «политику
 * делай на английском»). Нужна для Galaxy Store: проверяющие Samsung читают
 * политику по ссылке из карточки, а сервис на английском не говорит. Поэтому
 * английский есть только у политики и открывается только явно, по
 * /privacy?lang=en, — язык телефона его не выбирает, интерфейс остаётся на
 * четырёх языках. Правил на английском нет: владелец просил только политику.
 *
 * Это перевод того же документа, а не отдельный текст: устройство, даты и
 * подстановки сверяет с русским tests/guards/legal-docs.mjs.
 */
export const en: Pick<LegalPack,'updated'|'privacy'> = {
  "updated": "2026-12-13",
  "privacy": {
    "title": "Privacy Policy",
    "intro": "This policy explains what personal data is processed when you use the website {site} and the True Thrills apps for Android and Windows (the “service”), why it is processed, how long it is kept and what rights you have. It follows the requirements of the EU General Data Protection Regulation (GDPR) and the data protection laws of the countries where the service operates.",
    "sections": [
      {
        "heading": "1. Who is responsible for your data",
        "paragraphs": [
          "The controller is {controller}. For any question about personal data, and for requests and complaints, write to {contact}.",
          "The service is a non-commercial author project: podcasts, videos, stories and live streams of the True Thrills channel. It has no listener registration, no advertising and no paid subscriptions. We do not sell or rent out personal data and do not use it for advertising."
        ]
      },
      {
        "heading": "2. What data we process",
        "paragraphs": [
          "We collect as little as possible. The service does not ask listeners for their name, email address, phone number or payment details. The following is processed:"
        ],
        "bullets": [
          "Technical request data: IP address, date and time, the requested page address, browser and device type. The web server log records them on every request to the service.",
          "Abuse-protection data: the IP address in the form of an irreversible hash, used to limit how often requests can be made. The address itself is not stored in the database.",
          "Publication counters: the identifier of an episode or story and a random code of the current session. They are used to count story opens and audio plays. The session code is not linked to your identity and is not written to your device.",
          "Notification data — only if notifications are turned on: the browser subscription address or the Android device token, the chosen language, the chosen notification topics and the time of subscription. On Android 12 and earlier the system does not show a separate permission prompt, so the app turns notifications on at first launch; you can turn them off with one tap in the app settings.",
          "Live stream data: a temporary listener key for the duration of the stream. It is deleted after the stream.",
          "Community data — only if the author has turned on comments and you have created a profile yourself: a nickname, a hash of your personal sign-in code, your comments and reports.",
          "Messages you send to {contact} yourself, and the data you include in them."
        ]
      },
      {
        "heading": "3. Purposes and legal bases",
        "bullets": [
          "Showing episodes, videos, stories and live streams at your request — performing your request to use the service (Art. 6(1)(b) GDPR).",
          "Operating the service, keeping it secure and protecting it from attacks, failures and abuse (the server log, request rate limiting) — the controller's legitimate interest in a working and secure service (Art. 6(1)(f) GDPR).",
          "Counting opens and plays so that the author understands what interests the audience — the controller's legitimate interest (Art. 6(1)(f) GDPR). The counters are anonymous and do not show who exactly listened.",
          "Notifications about live streams and new episodes — your consent (Art. 6(1)(a) GDPR). You can withdraw it at any time by turning notifications off in the service or phone settings.",
          "Community profile and comments — your consent (Art. 6(1)(a) GDPR), given when you create a profile. Deleting the profile withdraws it.",
          "Answering your requests and fulfilling your rights — the controller's legal obligation (Art. 6(1)(c) GDPR)."
        ]
      },
      {
        "heading": "4. Cookies and device storage",
        "paragraphs": [
          "The service does not use advertising or analytics cookies and does not set third-party cookies. It sets no cookies at all for listeners. A technically necessary session cookie appears only for the channel author when signing in to the studio, and for a community member after signing in to their profile, if the community is turned on.",
          "So that you do not have to start over each time, the service keeps a few entries in the local storage of your browser or app. These entries are not sent to the server or to third parties, and you can delete them by clearing the site or app data:"
        ],
        "bullets": [
          "the point where you stopped in an episode, and its length;",
          "which publications you have already opened, to remove the “new” label;",
          "which cards you removed from the home screen and which “Continue” row you hid;",
          "your reading position and text settings in stories, the chosen language and the volume."
        ]
      },
      {
        "heading": "5. Embedded videos and links to other sites",
        "paragraphs": [
          "Some videos are embedded from external platforms: YouTube (in youtube-nocookie.com mode), Rutube, VK or TikTok. When you open such a video, your browser connects directly to that platform and sends it your IP address and browser data. Further processing is governed by that platform's privacy policy.",
          "Links to the channel's social media pages and to voluntary support services lead to websites of other companies. When you follow them, their rules apply. Support payments are made on those services' side: card and payment details never reach us."
        ]
      },
      {
        "heading": "6. Who else receives data",
        "paragraphs": [
          "We share data only with those without whom the service cannot work. These are processors acting on our instructions and under their contractual data protection obligations:"
        ],
        "bullets": [
          "Oracle (Oracle Cloud Infrastructure) — hosting of the server that runs the website, the app and the database.",
          "Google (Google Drive) — storage of encrypted backups off the server. Google has no key to decrypt them: they are encrypted on the server before they are sent.",
          "Google (Firebase Cloud Messaging) — delivery of notifications on Android. At launch the app obtains a device token from Google; it reaches our server only when notifications are turned on. Google receives the token and the notification text.",
          "Browser push services (Google, Mozilla, Apple, Microsoft) — delivery of notifications to the browser. The notification text is encrypted with your device's keys, and the push service cannot read it.",
          "Public authorities — only where the law expressly requires it, and only to the extent required."
        ]
      },
      {
        "heading": "7. Transfers to other countries",
        "paragraphs": [
          "The service's server and processors may be located outside your country. Google may process data in the United States. Such transfers are based on the European Commission's adequacy decision (EU–US Data Privacy Framework) or on standard contractual clauses approved by the European Commission. You can request a copy of the applicable safeguards at {contact}."
        ]
      },
      {
        "heading": "8. How long data is kept",
        "bullets": [
          "Web server log — up to 14 days, then deleted by the server's automatic log rotation.",
          "Hashes for request rate limiting — until the limit window ends, then deleted automatically.",
          "Session code for the counters — 24 hours. The counters themselves are kept as anonymous totals for as long as the publication exists.",
          "Notification subscription — until you turn it off or until the device stops accepting notifications.",
          "Live stream listener key — until the end of the stream.",
          "Community comments, reports and blocks — up to thirty days, then deleted automatically. The nickname and the sign-in code hash — for as long as the profile exists.",
          "Correspondence with you — as long as needed to answer your request, and no longer than three years.",
          "Backups — created on the server once a day; the last five are kept, older ones are deleted automatically. Once a day an encrypted copy is also sent to the controller’s Google Drive; there the newest copies that fit in the allotted space are kept and older ones are deleted automatically. Copies that the controller moves off the server to his own computer are encrypted too; the controller keeps them as long as they are needed to restore the service and deletes outdated ones."
        ]
      },
      {
        "heading": "9. How we protect data",
        "paragraphs": [
          "Connections to the service are protected by HTTPS. Only the controller has access to the server. The service software runs as a separate system user without administrator rights. Backups are encrypted before they leave the server. Sign-in codes are stored only as an irreversible hash.",
          "No method of storing or transmitting data gives an absolute guarantee. If a breach occurs that may affect your rights, we will notify the supervisory authority within the time limits set by law, and you — in the service and on {site}."
        ]
      },
      {
        "heading": "10. Your rights",
        "paragraphs": [
          "You have the right:"
        ],
        "bullets": [
          "to find out whether your data is processed and to receive a copy of it (right of access);",
          "to have inaccurate data corrected;",
          "to have your data erased (the “right to be forgotten”);",
          "to restrict processing;",
          "to receive the data you provided in a machine-readable form and to transfer it to another controller (right to data portability);",
          "to object to processing based on legitimate interest;",
          "to withdraw your consent at any time. This does not make processing carried out before the withdrawal unlawful;",
          "to lodge a complaint with the data protection supervisory authority in the country where you live or work, or where you believe your rights were infringed."
        ]
      },
      {
        "heading": "11. How to exercise your rights",
        "paragraphs": [
          "Write to {contact}. We will reply without undue delay and no later than one month (thirty days) after receiving the request. If the request is complex, this period may be extended by two more months, and we will let you know. The reply is free of charge. To avoid disclosing someone else's data, we may ask you to confirm that the request comes from you.",
          "You can delete most data yourself: turn off notifications, clear the site or app data, and, as a community member, export and delete your profile directly in the app."
        ]
      },
      {
        "heading": "12. Do you have to provide data",
        "paragraphs": [
          "No. You can use the service without registering and without giving any information about yourself. Technical request data is sent by your browser automatically; without it the service cannot show a page. Notifications and a community profile are optional."
        ]
      },
      {
        "heading": "13. Automated decisions",
        "paragraphs": [
          "We do not make decisions based solely on automated processing, including profiling, that produce legal effects for you or similarly significantly affect you."
        ]
      },
      {
        "heading": "14. Children",
        "paragraphs": [
          "The service is not intended for children under 13. A community profile can be created from the age of 16, or from the age of digital consent set by the law of your country. We do not collect information about age. If you learn that a child has given us their data, write to {contact} and we will delete it."
        ]
      },
      {
        "heading": "15. Changes to this policy",
        "paragraphs": [
          "We may update this policy when the service or the law changes. The date of the last change is shown at the top of the page. We will announce significant changes in the service in advance."
        ]
      }
    ]
  }
};
