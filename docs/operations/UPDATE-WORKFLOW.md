# Updating from Windows — the agreed procedure

Agreed on 28 September 2026 for assistants that hand the owner an archive
instead of pushing to GitHub themselves (see the chat-assistant section of
`docs/owner/HANDOFF.md`). Give the owner a ready archive and a single
PowerShell block to run. Do not edit code by hand.

- Base: the latest version the owner accepted; keep Claude's changes.
- On Windows, for isolated reader checks use
  `npm ci --ignore-scripts --include=optional`. The server-side
  `better-sqlite3` is not needed for these tests. Do not require Visual Studio
  because of Node 24.
- On the server `npm ci` stays standard, with install scripts.
- Push to GitHub through `credential.helper=manager`, clearing the previous
  helper list for that command. Use the saved authorisation; sign in again only
  if GitHub rejected access.
- Before replacing files, compare checksums of the target files. Do not
  overwrite new, unknown changes.
- Only an ordinary push, never force. Do not add the whole directory with
  `git add -A`.
- Update the server with the standard `TrueThrills-Server.ps1` and
  `ExpectedCommit`. Both lines "Deployed commit" and "Build matches the code"
  must appear (the program prints them in Russian: «Выложен коммит» and
  «Сборка совпадает с кодом»).
- If the push fails, keep the finished local commit and continue from the same
  folder; do not make the owner repeat all the checks.
- The SSH key never leaves the owner. Web-only changes do not need a new APK.
- Always state separately which checks were done on Windows or a phone and
  which in a test environment.
