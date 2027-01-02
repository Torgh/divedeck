# Contributing

Thank you for helping. Bug reports, dive computer files that import badly and small fixes are all welcome.

## Before you write code

- **Small fix** (a bug, a typo, a translation): open a pull request straight away.
- **Anything larger** (a feature, a new dependency, a redesign): open an
  [issue](https://github.com/Torgh/divedeck/issues/new/choose) first, so you don't spend time on
  something that doesn't fit.
- **Security problem**: report it privately, see [SECURITY.md](SECURITY.md).

## Set up

You need [Bun](https://bun.sh) and Node 20.9 or newer.

```bash
bun install
bun run dev      # http://localhost:3001
bun run check    # typecheck, lint, tests with coverage, both builds

bunx playwright install chromium   # once
bun run test:e2e                   # both apps in a browser, on a dive log of their own
```

The wiki has the rest: [development](https://github.com/Torgh/divedeck/wiki/Development) and
[how it works](https://github.com/Torgh/divedeck/wiki/How-it-works).

## What a pull request needs

- One change per pull request, from a branch in your fork. `main` only takes pull requests whose
  checks pass; for contributors the checks start once the maintainer approves the run.
- Tests for new behaviour. A bug fix comes with a test that failed before it.
- Text shown in the app in all three languages (English, Polish, Spanish), in `lib/i18n`. Say so if
  you can't write one of them.
- No secrets and no personal data: no API keys, tokens or OAuth client IDs, and no real dive log
  without its owner's consent.
- Used an AI tool? Fine, but read and understand what you submit; you answer for it.

## Changes that affect a diver's safety

Gas, decompression, ppO2, ascent rates, flying after diving, weighting: a wrong number here can hurt
someone. Such a change needs:

- a source for the formula or limit (an agency, DAN, a paper), linked in the pull request,
- tests, including the edge cases and missing data,
- no guessing: when the data isn't there, the app says so instead of showing a figure.

If the golden fixtures change, explain why each number moved.

## Releasing (maintainer)

1. *Actions → Release → Run workflow* on `main`, with the new version, such as 1.4.0.
2. It builds and signs `DiveDeck-1.4.0.apk`, without any keys or sign-ins, and puts it in a draft
   release. When only documents, tests or the repository's tooling changed since the last release with
   an APK, it stops there: nothing is built.
3. Install the APK from the draft, check it, edit the notes and publish. Publishing creates the tag.

Don't make a release by hand: it would come out without the APK.

### The signing key, once

Android only updates an app signed with the same key. Lose the key, and everyone has to uninstall
DiveDeck and lose what is only on their phone. Keep the file and its password in a safe place outside
the repository.

```bash
keytool -genkeypair -keystore divedeck-release.p12 -storetype PKCS12 -alias divedeck -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=DiveDeck"
```

In *Settings → Environments*, create `release`, allow it only for the branch `main`, and add two
environment secrets: `ANDROID_KEYSTORE_BASE64` (the `.p12` file in base64) and
`ANDROID_KEYSTORE_PASSWORD`. The workflow refuses any other key: the SHA-256 of its certificate is in
`release.yml`.

This is not the key of local builds (`bun run android:keystore`, in `~/.android`). A phone can't
replace an app signed with one by an app signed with the other without uninstalling it first.

## License

DiveDeck is under the [GNU AGPLv3](LICENSE), and by contributing you agree that your contribution is
published under it too.
