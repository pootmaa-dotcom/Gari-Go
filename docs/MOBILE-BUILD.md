# Building the Android apps here

Status: toolchain installed and verified, no app source yet, no APK yet.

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
