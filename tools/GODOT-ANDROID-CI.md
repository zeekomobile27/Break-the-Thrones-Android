# LOTV-001 Android release workflow

Use a standard Linux GitHub Actions runner with .github/workflows/lotv-android.yml. The push trigger is restricted to lotv-godot-001; manual dispatch can be used from lotv-godot-001 or the eventual main branch when this workflow is on it. It does not use Unity, paid runner labels, editor login or Unity API keys. Standard GitHub Actions free quotas apply; the public repository and ordinary runner do not require a paid build service. No production deployment happens here.

The official Godot 4.8 release Android template uses SDK 36 and AGP 8.13.2 out of the box. The CI template adapter overrides the compile/target SDK to 37, AGP to 9.1.1, Gradle to 9.3.1, and Kotlin to 2.4.20, preserving the rest of the official template and Java 17. This is a compatibility change, not proof of a working SDK 37 build. Sources:
* https://docs.godotengine.org/en/4.8/tutorials/export/android_gradle_build.html
* https://developer.android.com/build/releases/about-agp
* https://kotlinlang.org/docs/gradle-configure-project.html
* https://raw.githubusercontent.com/godotengine/godot/4.8-stable/platform/android/java/app/config.gradle

The original company signer is mandatory. The keystore is decoded only to the runner's temporary directory and verified against the previously registered public certificate. Its store password and key password can differ. No credentials file or unsigned APK is uploaded. The release client config includes the public Firebase API client values, not an admin credential. The workflow exports only ARM64, versionName 1.1, package com.zeekoltd.breakthethrones, and versionCode at least 134. Automatic versionCode is 134 + workflow run number; manual must be higher than a previously installed release. The signed APK and AAB are uploaded only if the verifier confirms package, SDK, signer, 16 KiB ELF segment alignment, APK zip alignment, AAB alignment metadata, and the native Android Keystore Java helper in DEX.

The source and patch fixtures were checked locally; actual Android signing, export and artifact verification are performed by GitHub Actions. Neither CI success nor static verification proves visual quality, online session behavior or frame rate on a physical phone. Test these on a real device before proceeding.
