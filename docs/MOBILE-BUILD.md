# Building the Android apps here

Status: the seller app is written and the Android project is generated. The APK
build fails on this machine for a memory reason, not a code reason. Details below.

## What is in this environment now

| Piece | Path | Version |
| --- | --- | --- |
| JDK | `/home/sandbox/jdk17` | Temurin 17.0.21 |
| Android SDK | `/home/sandbox/android-sdk` | cmdline-tools latest |
| SDK packages | platform-tools, platforms;android-34, build-tools;34.0.0 | installed |
| Licences | accepted | yes |

Environment for any build command:

```bash
export JAVA_HOME=/home/sandbox/jdk17
export ANDROID_HOME=/home/sandbox/android-sdk
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
```

RN 0.76 needs JDK 17; the machine's default JDK is 11, which is why the JDK is
downloaded rather than used in place.

## What is already done

- `apps/merchant-app/App.tsx`: sign-in, orders, products, pricing preview and
  documents, all reading from the API. The pricing preview renders what
  `/merchant/pricing-preview` returns and computes nothing itself.
- `npx expo prebuild --platform android` has run; `android/` exists, no `ios/`.
- Two real build defects found and fixed on the way:
  1. Expo SDK 52 pins Kotlin 1.9.24 while the bundled Compose compiler needs
     1.9.25. Fixed by pinning the classpath in `android/build.gradle` to
     `kotlin-gradle-plugin:1.9.25`.
  2. A killed Kotlin daemon left `:expo-modules-core:compileDebugKotlin`
     marked up-to-date with no classes, so the Java step could not find
     `ExpoModulesPackage`. Fixed by deleting that module's `android/build` and
     rebuilding.

## Why there is no APK from this machine

The machine has about 2 GB of RAM, and the Android build needs more. The kernel
log records it plainly:

```
oom-kill: ... global_oom ... task=java
Out of memory: Killed process ... (java) total-vm:2497220kB, anon-rss:1023780kB
```

Tried and still killed: `-Xmx900m`, then `-Xmx768m` with
`kotlin.compiler.execution.strategy=in-process`, `--max-workers=1` and
`org.gradle.parallel=false`. This is an environment limit, not a project one.

## How to get the APK, in order of least effort

1. Any machine with 8 GB or more: run the commands above; it is the same tree.
2. EAS Build on the owner's own Expo account: `npx eas build -p android
   --profile preview`. His account, his build, no store account needed.

## What is still missing before an APK exists

1. The apps have no source. `apps/merchant-app` and `apps/driver-app` hold only
   `app.json`, `index.js`, `babel.config.js`, `tsconfig.json` and an empty `src`.
2. `expo` and `react-native` are not installed in the workspace.
3. No `android/` project has been generated, so there is no Gradle wrapper yet.

## The path, once source exists

```bash
pnpm install
cd apps/merchant-app
npx expo prebuild --platform android --no-install
cd android && ./gradlew assembleDebug
# output: apps/merchant-app/android/app/build/outputs/apk/debug/app-debug.apk
```

Android only: iOS was dropped by the owner, so no `ios/` directory is generated.

## What an APK from here would and would not be

A debug APK, signed with the debug key, pointing at the API URL compiled into it.
It would run on a phone that can reach that URL, which means the API has to be
reachable from the phone (same network, or a tunnel), not just on this machine.
It is not a release build, not signed for a store, and not distributed.

## Pointing a build at a server

The API address is not in the code. `app.config.js` reads `GARI_API_URL` and
writes it into `extra.apiUrl`; the sign-in screen also lets a tester change it
before signing in. Set it per build profile in `eas.json`:

```json
"env": { "GARI_API_URL": "https://130-61-12-34.sslip.io/api/v1" }
```

Then rebuild. A build made without it falls back to the placeholder in
`app.json` and will not connect. Deployment itself is covered in
`docs/DEPLOY-ORACLE-VM.md`.
