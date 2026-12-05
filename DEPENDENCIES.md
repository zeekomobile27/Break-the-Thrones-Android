# الاعتماديات وإعدادات البناء الحالية

هذه القائمة تعكس الإصدارات المعلنة في ملفات البناء، ولا تعني أن Gradle استطاع تنزيلها أو بناء APK في بيئة التنفيذ الحالية.

| المكوّن | النسخة المعلنة | أين/ملاحظة |
|---|---:|---|
| Gradle Wrapper | 9.6.0 | `gradle/wrapper/gradle-wrapper.properties` |
| Android Gradle Plugin | 9.5.1 | `build.gradle.kts` |
| Kotlin Gradle plugin | 2.4.20 | buildscript plugin classpath؛ AGP built-in Kotlin |
| Java toolchain/bytecode | 21 | يحتاج JDK كاملًا، لا JRE فقط |
| Android SDK | compile/target 37، min 26 | `app/build.gradle.kts` |
| Firebase BOM | 35.2.0 | Auth, Firestore, Analytics, Crashlytics, App Check, Remote Config |
| Credential Manager | 1.6.0 | Google Sign-In عبر Android Credential Manager |
| Google ID | 1.1.1 | Google ID token credential |
| LevelPlay | mediation-sdk 9.8.0 | Rewarded فقط في التطبيق |
| Unity Ads adapter | 5.17.0 | لا يوجد إعلان مستقل خارج LevelPlay |
| Pangle adapter | 5.29.0 | مع استثناء optional module المحدد في Gradle |
| AndroidX | Core 1.17.0, AppCompat 1.7.1, Material 1.13.0, ConstraintLayout 2.2.1, Browser 1.9.0, Lifecycle 2.10.0 |
| Kotlin coroutines | 1.10.2 | Android runtime |
| Play In-App Updates | 2.1.0 | استخدام التطبيق الحالي |
| Desugaring | 2.1.4 | Core library desugaring |
| App Check Debug | Firebase BOM | `cloudTestImplementation` فقط؛ غير مضاف إلى Production |

لم تُحدّث هذه الاعتماديات عشوائيًا في هذا التكليف. يلزم إعادة حل الشجرة الفعلية من Google Maven/Maven Central وتشغيل البناء في GitHub Actions. حاول Gradle في هذه البيئة العمل دون اتصال، لكنه افتقد نسخ `androidx.credentials:credentials:1.6.0` و`googleid:1.1.1` واعتماديات أخرى. لم يكتمل dependency report أو Merged Manifest.

## تأكيد JDK

Workflow يتحقق من `java`, `javac`, `jlink` باستخدام Eclipse Temurin 21. مضيف الاختبار الحالي يوفر Java Runtime 21 فقط ولا يحتوي `javac` أو `jlink`؛ لذلك لم يُجرَ Android compile.
