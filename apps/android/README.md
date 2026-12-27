# Marco for Android, Android TV, Google TV and Fire TV

A small app that shows a Marco screen full screen: a wall tablet, a phone in a stand or a TV. One APK for all of them,
Android 5 or later. It has no trackers, no accounts and no third-party libraries: Android's own web engine shows the
server's display page, so every layout and card looks as in a browser and nothing in the app has to be updated when
Marco gets new ones.

What it adds to a browser:

- finds the Marco server on your network, or takes its address (home server, your own domain or Marco Cloud)
- keeps the screen on, hides the system bars, and can open by itself when the device turns on
- starts with the last page and data when the server is down, on plain `http` too, and goes on by itself when it is back
- comes back by itself when the web engine crashes or hangs, and when the network returns
- everything can be done with a remote control
- cannot leave the server's display pages: no admin, no other sites

## Install

There is no store listing. Copy the APK to the device and open it, or from a computer on the same network:

```bash
adb connect 192.168.1.50        # the device's address, with "ADB debugging" on
adb install marco-android-1.0.0.apk
```

On Fire TV: *Settings → My Fire TV → Developer options*, turn on *ADB debugging* and *Install unknown apps*. On Android
TV and Google TV: *Settings → System → About*, press *Build* seven times, then *Developer options → USB or network
debugging*. Apps like *Downloader* or *Send files to TV* also work.

## Set up

1. Open **Marco**. It lists the servers it finds on your network (port 3000). Choose yours by its address, type one
   (`192.168.1.20`, `marco.example.com`, or a screen's private link), or choose Marco Cloud. A name outside your home is
   only tried over `https`; for a server without it, type `http://` in front.
2. The screen shows a code. In the admin, open *Connected devices → Pair a screen*, type it and pick a screen or a
   carousel. The admin asks whether the address it shows is the screen's: it is in the network settings of the TV or tablet.

*Connected devices* then shows the app ("Android TV · Marco 1.0.0"), and *Revoke* there disconnects it.

**Remote and keys:** *Back* opens a small menu (load again, settings, exit). Holding *Back* exits at once.

**Open when the device turns on** is off until you turn it on in the settings. Android 10 and later ask for the
permission *Display over other apps* for that. Some TVs have no page for it; from a computer:

```bash
adb shell appops set app.marcohome.screen SYSTEM_ALERT_WINDOW allow
```

**Too old:** the web engine must be Chromium 93 or later (Android 5 can have 95, Android 6 can have 106). On Android it
is updated through the store (*Android System WebView* or *Google Chrome*), on Fire TV with the system. The app says so
when it is too old.

## With the server down

A browser can start a page without its server only with a service worker, and browsers allow one only over `https` or on
the same computer. A Marco server at home is usually plain `http`, so there a browser on a TV shows an error page after
a restart. The app does not depend on that:

- While the server answers, the page comes from the server, as in any browser. In the background the app keeps the
  display's own files of the server's current version (`GET /offline.json` lists them, about 3.5 MB) and the photos the
  screen showed last (at most 80, 80 MB).
- Before each load it asks `GET /api/health`. When the server does not answer, it hands the page and its files to the
  web engine itself, under the server's own address. The page finds the data it kept there from the last visit, shows it
  with a note of how old it is, and goes on when the server is back.
- A new version on the server replaces what is kept. A revoked screen, or another server in the settings, deletes all
  of it; private mode deletes the photos. `MARCO_OFFLINE=0` on the server turns it off.

**Why this way.** The other known design is to ship the page inside the app and serve it from an invented local `https`
address (Android's `WebViewAssetLoader`). Then the page would live at another address than the server: the server would
have to accept requests from other origins, the web engine would have to allow `http` requests from an `https` page, and
the page in the app and the server would get out of step with every update. Answering at the server's own address needs
none of that: the server stays as closed as it is, the pairing and the data stay in one place, and the page is always
the server's own.

What the app keeps is in its private storage, where other apps cannot read it, and is not included in backups. The page
can call one function of the app, `MarcoApp.forget()`, which only deletes, and only with a random value the app gives to the
page itself and not to the web pages inside its widgets. The device's key is never written to the kept
files. Pages in web widgets load inside the display as in a browser and cannot open anything else.

## Build

With JDK 17 or later and an Android SDK (`ANDROID_HOME`; the licences accepted with `sdkmanager --licenses`, missing
parts are downloaded):

```bash
cd apps/android && ./gradlew assembleDebug
```

The APK is `app/build/outputs/apk/debug/app-debug.apk`. `./gradlew testDebugUnitTest` runs the tests.

Gradle compares everything it downloads with the checksums in `gradle/verification-metadata.xml` and stops when one is
different or missing. After changing a version, write them again with an empty Gradle folder (a full one hides files a
new machine downloads), look at what changed, and add the `osx` and `windows` files of a new `aapt2` by hand:

```bash
GRADLE_USER_HOME=$(mktemp -d) ./gradlew --no-configuration-cache --write-verification-metadata sha256 \
  testDebugUnitTest assembleDebug assembleRelease lintDebug
```

The signed release is built by `.github/workflows/android.yml`: run it by hand, or push a tag `android-v1.0.0` that
matches `versionName` in `app/build.gradle.kts` (raise `versionCode` too). The top of that file says how to make the key
and which secrets the `android-release` environment needs.

## Code

| File | What it does |
|---|---|
| `ScreenActivity.kt` | The full-screen page: loading and retrying, crashes, the menu, what may be opened |
| `SetupActivity.kt` | Choosing the server, opening at start |
| `Server.kt` | The search on the network and `GET /api/health` |
| `Home.kt` | Addresses: what a typed one may mean, which pages are the display's |
| `Keeper.kt` | What is kept for a start without the server |
| `BootReceiver.kt` | Opening when the device turns on |

On the page's side: `web/display/offline/keeper.ts` (the app instead of the worker) and `web/display/heartbeat.ts` (what
the app says it is).
