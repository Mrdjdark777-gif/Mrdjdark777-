# Legal: what is done, what remains

For the channel owner and for a lawyer. Describes what the app already has,
what the owner has to fill in, and what switching on the community means.

> To be clear and honest: this text and the documents themselves were written
> from what the code does and from the general structure of the GDPR. This is
> not legal advice. Before relying on them in a dispute or in commercial
> contracts, have a lawyer review them. A mistake here costs more than an hour
> of their time.

## Already in the app

| What | Where |
|---|---|
| Privacy policy | `/privacy`, four languages by the phone language; English only at `/privacy?lang=en` (`lib/legal/en.ts`, for Galaxy Store) |
| Rules and terms | `/rules`, four languages, `?lang=ru\|uk\|ro\|it` for an explicit choice; there is no English text |
| Document text | `lib/legal/{ru,uk,ro,it}.ts` |
| Links for listeners | site footer and the settings screen in the app |
| Links for the author | the "Data controller" panel in the studio |

The document language is the phone's language, as everywhere in the app; the
"Language" button at the top of the page changes it for these two documents
only.
`tests/guards/legal-docs.mjs` makes sure the four translations do not drift
apart in structure: the same sections, the same number of items, the same
placeholders. A paragraph lost in translation is a different promise to a
different person, and nobody catches that by eye. The same guard checks that
the number of backup copies the policy promises matches what the server
keeps (`server/backup-service.sh`).

## No date on the page

On 29 December 2026 the owner asked to take the date of the last change off
both pages, and the sentences that pointed to it were removed from all five
texts. GDPR Article 13 does not list such a date among the required
information. The promise to announce significant changes in the service in
advance stays. The history of the texts is in git: the last edition of the
content is 13 December 2026. `tests/guards/legal-docs.mjs` fails if a text
refers to a date again.

## Edition of 14 October 2026, updated 12 December 2026

The owner asked for "standard documents, as the law requires". The policy
follows the structure of GDPR Article 13 — applied in Romania and Italy — and
the laws of Moldova (133/2011) and Ukraine (2297-VI) require the same set of
information: controller and contact, which data, purposes and legal bases,
cookies and device storage, embedded videos, recipients, transfers abroad,
retention periods, security, the full list of rights and the right to
complain to a supervisory authority, whether providing data is required,
automated decisions, children, changes. The rules are ordinary terms of use:
rights to the material, acceptable use, comments, moderation, voluntary
support, "not advice", third-party services, disclaimer of warranties,
limitation of liability, termination, changes, governing law, contacts.

A standard form does not mean borrowed text: every item describes what the
service actually does (source: `docs/legal/PRIVACY-DATA.md`). A policy that
promises something other than what the code does is worse than none.

On 12 December 2026 the retention of backups was corrected in all four
languages: the server makes one copy a day and keeps the last five; copies
the operator takes off the server are encrypted. The earlier text promised
"the last thirty encrypted copies", which the server never did.

Two places where the policy honestly describes behaviour that is not ideal;
better to fix them in the next APK build and then update the text:

- on Android 12 and older the app turns notifications on by itself at first
  launch (there is no system prompt there). For GDPR consent it is better to
  ask with our own dialog;
- the app obtains a Firebase token at launch, before notifications are turned
  on. Better: disable Firebase auto-initialisation and request the token only
  when notifications are switched on.

The web-server log retention stated in the policy is 14 days: nginx's default
rotation on Ubuntu (`/etc/logrotate.d/nginx`, `rotate 14`). This has not been
verified on the server itself; if the setting was changed, the policy must
change too.

## What the owner fills in

Studio → Settings → "Data controller":

- **name** — who is responsible for processing the data;
- **contact address** — the email that receives deletion requests and
  complaints.

Both were filled in by the owner on 11 December 2026. While they are empty,
the pages open with a warning and show the unfilled places as they are —
`{contact}`. That is deliberate: a policy without a responsible person and a
channel for requests is not a document but a mock-up of one, and it should
look like it.

The same two fields are the condition for switching on the community. Without
them the module will not start, however you set `COMMUNITY_ENABLED=true`.

## What switching on the community changes

It is a decision, not a setting. After it:

1. **User content appears.** With it comes the duty to moderate it and answer
   complaints. The rules are already written (`/rules`), and the studio has a
   moderation tool.
2. **Google Play's UGC rules start to apply.** The app will need: a way to
   report a message (exists), a way to block a member (exists), a way to
   contact a moderator (the address from settings), and a description of all
   this in the app's Play Console listing.
3. **Personal data appears in the database**: nickname, a hash of the sign-in
   code, session hashes, comment texts. Comments delete themselves after
   thirty days; everything else goes with the profile.
4. **The policy has to be kept up to date.** Its community section is already
   written and allows for the module being off.

## How to switch it on, when you decide

```bash
cd /opt/truethrills
# 1. Community tables (idempotent, safe to repeat):
sudo -u truethrills node --env-file=.env server/community-db.mjs
# 2. Secret for the rate-limit counters — 32+ random characters:
#    COMMUNITY_RATE_SECRET=... in .env
# 3. Switch on:
#    COMMUNITY_ENABLED=true in .env
sudo systemctl restart truethrills
```

Daily cleanup (deletes comments older than thirty days and expired sign-ins)
is the same script with `--prune`; it belongs in `server/server-cleanup.sh`
next to the rest of the cleanup.

It can be switched off at any time: `COMMUNITY_ENABLED=false`. Members can
still export and delete their own data after that — deliberately, otherwise a
person would be left with data in someone else's database and no way to take
it back.

## Outside the app

- **Age rating and the Data Safety form** in Google Play Console: filled in by
  hand, and they must be filled in from this policy, not from memory.
- **Review by a lawyer** — see the warning at the top.
- **Register of rights to media**: other people's music, sounds and images in
  episodes. The policy does not cover this: it is about people's data, not
  about rights to material.
