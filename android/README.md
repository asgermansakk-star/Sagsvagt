# Sagsvagt på Google Play

Appen er Min avis fra sagsvagt.dk pakket som en Android-app (Trusted Web Activity, bygget med Bubblewrap).
Den åbner sagsvagt.dk/min/ i Chrome uden adresselinje, så alt, der ændres på sitet, er med i appen med det samme.
Der skal kun bygges en ny app, når ikon, navn, farver eller pakkens version skal ændres.

- `twa-manifest.json`: appens navn, pakke (`dk.sagsvagt.app`), farver, ikoner og genveje.
- `../.well-known/assetlinks.json`: beviser over for Android, at appen hører til sagsvagt.dk. Uden den viser appen en adresselinje øverst.
  Den skal indeholde fingeraftrykket af uploadnøglen og, når appen er lagt op, også af Googles appsigneringsnøgle
  (Play Console → Test og udgiv → Appintegritet → Appsignering → SHA-256-certifikatfingeraftryk).
- Mappen kommer ikke med op på webhotellet (robotten springer `android/` over).

## Nøglen

Uploadnøglen ligger uden for repoet: `~/Skrivebord-pc/Claude Code/Sagsvagt/android/sagsvagt-upload.p12` (alias `upload`).
Adgangskoden ligger i Nøglering under "Sagsvagt-android-upload". Mistes nøglen, kan Google nulstille uploadnøglen,
fordi appen bruger Play-appsignering; men læg en kopi et sikkert sted.

## Byg appen

Bygget første gang 9/12-2026 på Mac'en med Java 17 (`brew install openjdk@17`) og Androids kommandolinjeværktøjer
(`brew install --cask android-commandlinetools`, build-tools 36.1.0 og platform 36). `~/.bubblewrap/config.json` peger på
`/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk` og `/opt/homebrew/share/android-commandlinetools` (med et link
`tools` → `cmdline-tools/latest`, som Bubblewrap leder efter). Adgangskoden hentes fra Nøglering:

```bash
cd ~/Skrivebord-pc/Claude\ Code/Sagsvagt/android/byg
cp <repo>/android/twa-manifest.json .
npx @bubblewrap/cli update --skipVersionUpgrade
export BUBBLEWRAP_KEYSTORE_PASSWORD="$(security find-generic-password -s Sagsvagt-android-upload -w)"
export BUBBLEWRAP_KEY_PASSWORD="$BUBBLEWRAP_KEYSTORE_PASSWORD"
npx @bubblewrap/cli build --skipPwaValidation
```

Det giver `app-release-bundle.aab` (til Google Play) og `app-release-signed.apk` (til at prøve på en telefon).
Hæv `appVersionCode` med 1 og ret `appVersion` for hver ny udgave, der lægges op.
