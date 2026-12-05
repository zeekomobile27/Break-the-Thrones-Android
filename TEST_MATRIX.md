# مصفوفة الاختبارات — إعداد Production APK/AAB ونسخة التكامل (5 ديسمبر 2026)

| الفحص | النتيجة | الدليل/الحد |
|---|---|---|
| تصحيح مصدر أطلس الراية | PASS | `python3 tools/prepare_banner_atlas.py --check`: WebP مطابق للمصدر، 1828×291. |
| فحص أطالس الحركة | PASS | `python3 tools/validate_sprite_atlases.py`: 6 أطالس × 4، مجموع 24 إطارًا غير فارغ وتحقق حدود القص والتغطية. ليس اختبار تشغيل بصري. |
| TypeScript/منطق Functions | PASS | `npm --prefix functions test`: TypeScript build و3 اختبارات Node ناجحة. |
| Firestore Rules Emulator | PASS | `npx firebase-tools emulators:exec --project demo-break-thrones --only firestore "npm run test:rules"`: 1/1. رسائل الرفض للطلبات غير المصرح بها متوقعة. |
| YAML وShell في GitHub Actions | PASS (static) | تحقق parser من خمسة خيارات، وفصل بوابتي Production Release وIntegration، و`bash -n` لجميع كتل `run`. لم يُشغّل Workflow على GitHub بعد. |
| GameSnapshotCodec unit tests المضافة | NOT_RUN | `GameSnapshotCodecTest.kt` يحتوي round-trip وحدود وcorrupt payload؛ Gradle لم يصل إلى ترجمة/اختبار Kotlin. |
| Android Gradle project configuration | PARTIAL | Wrapper 9.6.0 قرأ ملفات المشروع وإعدادات النكهات. تعداد المهام فشل لأن JDK يفتقد `JAVA_COMPILER`؛ لا يثبت ترجمة Kotlin أو Java. |
| Demo/CloudTest Kotlin compile | BLOCKED | بعد ضبط Android SDK، Gradle في وضع offline تعذر عن إيجاد نسخ محلية من `androidx.credentials:1.6.0` و`googleid:1.1.1` واعتماديات أخرى. الشبكة الحالية لا تصل إلى مستودعات Maven المطلوبة. |
| JDK كامل | BLOCKED | المضيف يحتوي OpenJDK Runtime 21 فقط؛ `javac` و`jlink` غير موجودين. Workflow يطلب Eclipse Temurin JDK 21 الكامل. |
| Lint | NOT_RUN | لم تبدأ مهام lint. |
| `assembleDemoDebug` / APK | NOT_BUILT | لم ينتج APK ولا Artifacts محلية. |
| `assembleCloudTestDebug` / APK | NOT_BUILT | لم ينتج APK. يلزم سر Firebase في GitHub لتجربة Cloud Test الفعلية. |
| `assembleDemoRelease` / R8 | NOT_BUILT | لم ينتج Release APK. |
| Production APK + AAB / توقيع الرفع | NOT_BUILT | لا أسرار Firebase أو LevelPlay أو keystore إنتاج في مساحة العمل؛ لا توجد حزم موقعة. |
| Production Integration APK | NOT_BUILT | يحتاج أسرار الإنتاج وجهازًا لتجربة Google Sign-In وDebug App Check وLevelPlay Test Suite. |
| bundletool/توقيع APK وAAB/ELF | WORKFLOW_ONLY | أضيفت خطوات `bundletool validate/build-apks`, `jarsigner`, `apksigner`, `keytool`, `zipalign` وفحص ELF/16KB في مسار الإنتاج؛ لم تنفذ على Artifact بعد. |
| Merged Manifest / dependency report | NOT_RUN | تتطلب مهام Android Gradle كاملة. |
| ELF/16KB/64-bit/zipalign | NOT_RUN | لا APK/AAB جديد للفحص. |
| Firebase Auth / Google Sign-In على جهاز | NOT_RUN | لا Firebase Project للمالك/جهاز Android متصل. |
| Functions Emulator | BLOCKED | عند تشغيل Auth/Firestore/Functions Emulator تعذر فتح Unix socket محليًا (`listen EPERM /tmp/fire_emu_*.sock`)، ثم أوقفنا الاختبار العالق. اختبارات domain بقيت PASS. يلزم تشغيله على GitHub Actions. |
| LevelPlay Integration Test Suite | NOT_RUN | يتطلب حسابًا ومعرفات رسمية وجهازًا. لا يوجد ادعاء باختبار شبكة فعلي. |
| Android screenshots / motion / FPS / memory | NOT_RUN | لا جهاز أو محاكي؛ لا قياسات مختلقة. |

## خطوة البناء المسجلة

- `./gradlew --offline ... :app:compileDemoDebugKotlin :app:compileCloudTestDebugKotlin` دون `ANDROID_HOME`: توقف عند غياب مسار SDK.
- بعد تعيين `ANDROID_HOME` إلى SDK 37 المتاح، توقف حل dependencies لأن Credential Manager/Google ID ليست في cache المحلي ولا يمكن تنزيلها في هذه البيئة.
- `./gradlew --offline :app:tasks --all`: فشل عند `Toolchain installation ... does not provide [JAVA_COMPILER]`، مؤكّدًا أن المضيف JRE وليس JDK كاملًا.

لم يُستبدل أي من هذه الفحوص بترجمة Kotlin منفردة أو بادعاء بناء كامل.
