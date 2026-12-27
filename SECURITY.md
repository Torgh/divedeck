# Security

## Report a problem privately

Please don't open a public issue for a security problem. Use
[**Report a vulnerability**](https://github.com/Torgh/divedeck/security/advisories/new) instead: only
the maintainer sees it. Say what an attacker could do, how to reproduce it, and which version you use
(web app or phone app). Leave out your real dive log, API keys and tokens.

DiveDeck is a spare-time project, so there is no promised response time. You will be credited in
the advisory if you like.

## Supported versions

Fixes go to `main` and the [latest release](https://github.com/Torgh/divedeck/releases/latest).
Older releases don't get them.

## What counts

DiveDeck is a personal app that runs on your own computer and is not meant to be exposed to the
internet. The [security page](https://github.com/Torgh/divedeck/wiki/Security) of the wiki says what
it protects and how. Of most interest is anything that lets a web page, an imported file or another
app on the phone read or change the dive log, the API keys or the Google sign-in.

A wrong figure or a missing warning about a dive is not a security problem, but it matters just as
much: please open a [bug report](https://github.com/Torgh/divedeck/issues/new/choose).
