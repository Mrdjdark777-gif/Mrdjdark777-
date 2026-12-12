# Working rules for True Thrills

A file for Claude Code and other AI assistants. Short and mandatory. The owner
writes in Russian; answer him in Russian. Start with `docs/owner/HANDOFF.md`.

## Ask before changing, do not report after

If, while carrying over someone else's package, editing a screen or cleaning up
code, the question **what to keep and what to replace** comes up, ask the owner
before the change. Do not decide for him and do not present him with a fait
accompli.

Always ask when:

- someone else's package brings back something the owner asked to remove;
- something he saw and used disappears from a screen (a block, a button, a
  list);
- a rule he set himself stops being followed;
- there is a choice between two looks and both seem reasonable.

Do not ask, just do it:

- fixing an obvious breakage;
- what he has already said in words in this conversation;
- internal structure of the code that is not visible on screen.

Ask before the work, not after: redoing costs more than asking.

## Checks

A check that finds nothing is not a check. Run new checks by mutation: break
the code, make sure the run names the breakage in words, put it back.
Mandatory for logic and for the checks themselves, not for cosmetics.

Check selectors are matched against the sources
(`tests/guards/selectors-alive.mjs`): if you rename a class, fix the check
instead of leaving it blind.

## Where things are

The map is `README.md`. In short:
- server code — `server/`;
- Windows programs — `tools/windows/`;
- development tools — `tools/dev/`;
- `scripts/` holds only forwarders from old paths; do not put new files there;
- assistant roles and the workflow — `.claude/agents/` and
  `.claude/skills/tt-ecc-workflow/` (details: `docs/owner/ECC-SETUP.md`).

Checks live in `tests/<kind>/`:
- `unit` — logic;
- `integration` — database, server, ffmpeg;
- `browser` — Chromium;
- `sweeps` — walkthroughs with screenshots;
- `guards` — repository order.

Each check runs from its folder's script (`test:unit` and so on); this is
guarded by `tests/guards/suite-complete.mjs`.

Documents live in `docs/<section>/`: `owner`, `releases`, `operations`,
`audits`, `legal`, `design`. Documentation is written in English with English
file names. Links and paths in documents are guarded by
`tests/guards/doc-links.mjs`.

## Phone and studio

`tests/fixtures/layout-lock.json` holds the coordinates of anchor elements of
the home page, the catalogue, the live screen and the studio. Work on the PC
site must not move them. If you change the phone layout deliberately, re-take
the lock and say so in the commit message:

```
TT_LOCK_WRITE=1 npm run test:design
```

## Never

- Never publish the SSH key, the server `.env`, `firebase-service-account.json`
  or the APK signing key — neither in an archive nor in a conversation.
- Never switch the community on without the "data controller" and the contact
  address filled in: it is the owner's decision, not a setting.
- Never present something unverified as verified. If you did not run it, say
  so.
