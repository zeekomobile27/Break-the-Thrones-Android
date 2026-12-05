# تقرير حالة التنفيذ — كسر العروش

**تاريخ المراجعة: 5 ديسمبر 2026**  
**الحالة: حزمة عمل غير مكتملة؛ ليست جاهزة للنشر ولا تسمى Final.** هذا التقرير يصف شجرة المصدر الحالية بعد آخر تعديلات هذه الدورة. تقارير المراحل السابقة محفوظة كسجل تاريخي، ولا تُعد نتائج اختبار لهذه الشجرة.

## الملخص

تم تنفيذ وربط تغييرات فعلية في الحفظ السحابي غير التنافسي، مسار تسجيل الحساب، قواعد Firestore، دليل اللاعبين العام، إعدادات LevelPlay، القياس الاختياري، التحقق من أطالس الحركة، وCI. وأضيف الآن `GameAnalytics.kt` ونكهة `cloudTest` واختيار أهداف البناء في GitHub Actions، وفصل callbacks للحفظ بحسب دفعة/حساب، ومحاولة تهيئة LevelPlay برقم محاولة حتى لا يبقى مانع التهيئة عالقًا بعد المهلة. اجتازت اختبارات الأطالس، اختبارات TypeScript/domain، واختبار Firestore Rules Emulator سابقًا. لم ينجح بناء Android: البيئة تحتوي JRE 21 فقط ولا يتوفر `javac` أو `jlink`، Wrapper 9.6.0 موجودة في cache؛ لكن task listing يثبت غياب Java Compiler، وبعد ضبط Android SDK لم يجد Gradle في وضع offline ملفات Credential Manager/Google ID التابعة للـMaven. لذلك لا يوجد APK/AAB حديث، ولا توجد نتائج R8 أو 16KB أو تشغيل على جهاز.

هذه نتيجة تنفيذ جزئي ملموس، وليست إغلاقًا لكل متطلبات اللعبة. الساحة والعالم والمسيرات والزينة المعمارية والفن الشامل ما زالت غير مكتملة. يجب تشغيل البناء ومراجعة الواجهة واختبارات Firebase Android قبل اعتبار الوظائف المرتبطة صالحة للإصدار.

## التحقق المنفذ في هذه الدورة

| الفحص | النتيجة الفعلية | الحد |
|---|---|---|
| `tools/prepare_banner_atlas.py --check` | PASS: أطلس الراية الناتج يطابق المصدر، 1828×291 | فحص أصل/ملف فقط، وليس تشغيلًا بصريًا في اللعبة. |
| `tools/validate_sprite_atlases.py` | PASS: 6 أطالس × 4 إطارات؛ 24 إطارًا غير فارغ واجتازت حدود القص/التغطية | لا يثبت سلاسة الحركة أو جودة الإطارات على الجهاز. |
| `npm --prefix functions test` | PASS: بناء TypeScript و3 اختبارات Node | لا يثبت تشغيل Callable Emulator أو نشر Functions. |
| Firestore Rules Emulator عبر `npx firebase-tools emulators:exec --only firestore "npm run test:rules"` | PASS: 1/1 مجموعة اختبار، وتُرفض عمليات الوصول السلبية كما هو متوقع | لا يثبت تكامل Android مع مشروع إنتاج. |
| Android Gradle | BLOCKED: JRE 21 بلا `javac` و`jlink`، ومحاولة Wrapper لم تتمكن من الوصول إلى `services.gradle.org` | لم تنفذ مهام lint أو unit test أو APK/AAB. |
| Functions Emulator الكامل | BLOCKED في البيئة عند فتح Unix socket (`EPERM`) | اختبارات domain المحلية نجحت؛ اختبار Callable Emulator غير ناجح/غير مثبت. |
| Android device/emulator | NOT RUN | لا صور تشغيل أو فيديو أو FPS/ذاكرة/بطارية فعلية. |

## مصفوفة متطلبات الإغلاق

| # | المتطلب | تنفيذ الملفات وما تغير | الاختبار/الحالة | المتبقي أو العائق المحدد |
|---:|---|---|---|---|
| 1 | إصلاح أطلس الراية وفحص كل الأطالس | `app/src/main/assets/scene/flags/royal_banner_frames.webp`, `art/source/phase4/royal_banner_animation_strip_v2.png`, `tools/prepare_banner_atlas.py`, `tools/validate_sprite_atlases.py` | PASS: 24 إطارًا اجتازت الفحص | يلزم اختبار عرض مرئي على Android؛ فحص البكسلات لا يثبت جودة الحركة. |
| 2 | JDK كامل وGradle Wrapper والبناء القابل للاختيار | `gradlew`, `gradle/wrapper/*`, `.github/workflows/android.yml` | Workflow يتيح Demo Debug APK وCloud Test APK وDemo Release مع R8 وProduction Integration Test APK وProduction Release APK + AAB؛ هدفي الإنتاج منفصلان ومشروطان بالاختيار الصريح | لم ينجح بناء Android محليًا: JRE فقط بلا `javac/jlink`، وتنزيل Gradle محجوب؛ Workflow الجديد لم يُشغّل بعد على GitHub. |
| 3 | تنظيف الحزمة | `.gitignore`, `package.json`, `package-lock.json`, `functions/package-lock.json` | `npm ci`/الاختبارات متاحة | ملفات node_modules ومخلفات emulator/البناء تُستبعد من ZIP؛ يعتمد الاسترجاع على `npm ci`. |
| 4 | Firebase Auth وربطه بالدخول | `AccountActivity.kt`, `FirebaseRepositories.kt`, إعدادات التطبيق والـManifest | تنفيذ مصدر موجود، غير مبني أو مختبر على Android | Google Credential Manager يحتاج إعداد OAuth/SHA وFirebase حقيقي؛ تدفق واجهة الحساب والربط والحذف يتطلب اختبار جهاز. |
| 5 | تحميل الحساب الموجود ومنع البدء الفارغ عند فشل القراءة | `AccountActivity.kt`, `GameState.kt`, `GameSnapshotStore.kt` | المصدر يرفض فشل التحميل وبيانات JSON التالفة | سلوك الشبكة/الدورة الكاملة لم يختبر فعليًا بسبب عدم بناء التطبيق. |
| 6 | Snapshot GameState شامل وربطه بالسحابة | `GameState.kt`, `data/GameSnapshotStore.kt`, `app/src/test/.../GameSnapshotCodecTest.kt` | ربط المصدر؛ codec لديه اختبارات round-trip وحدود/حمولة تالفة مضافة، لكن Gradle لم يشغّلها | لم يثبت اختبار جميع حقول الحفظ القديمة أو تعارض جهازين. Queue يحفظ الطلب المعلق في الذاكرة عند الفشل؛ لا تخزين محلي دائم للطلب غير المؤكد. |
| 7 | إزالة الحفظ المحلي الدائم للإنتاج | `GameState.kt`, `GameSnapshotStore.kt`, تهيئة Firestore | مسار Production يرسل snapshot ولا يكتب اقتصادًا جديدًا إلى SharedPreferences؛ إعداد Firestore cache غير الدائم موجود | لا اختبار استعادة/ترحيل حساب كامل؛ يلزم التحقق من كل مسارات الحفظ القديمة الإضافية. |
| 8 | ترشيد Firestore وقياس القراءة/الكتابة | `GameSnapshotStore.kt`, `firestore.indexes.json` | debounce للكتابات؛ كل callback مرتبط بدفعة؛ الجلسات مفصولة حسب UID؛ فهرسة `payload` و`base64` معطلة | لا قياس جلسة فعلية أو محاكاة quotas/أجهزة متعددة. لا تستخدم أرقام افتراضية كقياس إنتاجي. |
| 9 | Security Rules وخصوصية البيانات | `firestore.rules`, `firestore.indexes.json`, `firestore-tests/rules.test.cjs` | Rules Emulator PASS 1/1 | لا اختبار Android App Check إنتاجي؛ قواعد Spark لا تثبت شرعية أرصدة اللاعب. |
| 10 | App Check | `MobsApplication.kt`, `app/build.gradle.kts`, Workflow | Cloud Test فقط يستخدم Debug provider، Production فقط يستخدم Play Integrity؛ Workflow لا يمرر test config للإنتاج | إعداد Debug token في Firebase واختبار Play Integrity الحقيقي مطلوبان من المالك. |
| 11 | طبقة مستقبلية موثوقة لـBlaze | `functions/src/index.ts`, `functions/src/domain/reward.ts`, `functions/test/*`, `SPARK_TO_BLAZE_AR.md` | 3 اختبارات domain ناجحة؛ وظيفة المكافأة تعتمد على سجل server-side موثوق وتستخدم idempotency | Callable Emulator فشل بسبب EPERM؛ لا نشر ولا فوترة. نتائج المنافسات باقية معطلة. |
| 12 | ملفات عامة للاعبين حقيقيين | `FirebaseRepositories.kt`, `ArenaDialogManager.kt`, `ArenaActivity.kt`, `firestore.rules` | واجهة المصدر تقرأ ملفات عامة محدودة بصفحات؛ تختار أسماء نظام وصورًا جاهزة؛ الساحة تسميها محاكاة فردية | لا Firebase Project ولا اختبار واجهة/استعلام؛ لا يمكن إثبات وجود لاعبين فعليين قبل تسجيل حسابات. |
| 13 | صور شخصية ورفع آمن | `MainActivity.kt`, قواعد Firestore | الصورة الرمزية الجاهزة تستخدم معرفًا؛ رفع الصور المخصصة معطل في Production لعدم وجود إشراف | Photo Picker/ضغط WebP/Base64/إبلاغ وحظر غير مطبقة كمسار عام؛ الصور المخصصة غير متاحة. |
| 14 | محرك المدينة | `scene/WorldScene.kt`, `scene/WorldSceneView.kt`, `MainActivity.kt` | أساس المحرك السابق باقٍ؛ لا اختبار Gradle/جهاز جديد | المدينة الرئيسية فقط؛ الأداء، التدوير واستعادة الكاميرا واختبارات النقر الشاملة غير مثبتة في هذه الدورة. |
| 15 | Battlefield/Arena والعالم | `ArenaActivity.kt`, `BattlefieldActivity.kt`, `ArenaDialogManager.kt` | ربط دليل عام/تسمية المحاكاة في بعض واجهات الساحة | لا مشهد مشترك جديد ولا إعادة بناء فنية متكاملة للقلاع/الخريطة؛ بقية العرض القديم قائم. |
| 16 | مسيرات وجيش متحرك | مصادر ActiveMarch و`GameState.kt` لم يثبت إضافة حركة جديدة | NOT IMPLEMENTED/NOT TESTED | لا حركة مشي متصلة بحالات المسيرة الأصلية؛ لا تُدّعى. |
| 17 | CitySkin معماري | إعدادات الزينة القديمة والمشهد | جزئي/قديم | تبديل العمارة لكل زينة والترحيل الكامل لمعرف ثابت غير مكتمل. |
| 18 | الإنتاج الفني الشامل | `art/source/`, `app/src/main/assets/scene/`, `ASSET_MANIFEST.md` | أصل الراية أصلح؛ توجد أصول المراحل السابقة | 90 من 95 PNG أصلية بقيت مطابقة في التدقيق السابق؛ الأبطال/المخزون/الساحة/الخلفيات ليست معاد تصميمها بالكامل. لا تُعد الأصول الحالية إغلاقًا لهذا البند. |
| 19 | جودة الرسومات | `SceneQuality*`, `DialogManager.kt`, `MainActivity.kt` | إعدادات الجودة السابقة باقية | قياس FPS والذاكرة والبطارية، وخفض دقة الخامات بحسب المستوى، غير مقاس أو مكتمل. |
| 20 | LevelPlay lifecycle | `RewardedAdsManager.kt`, `DialogManager.kt`, `ArenaActivity.kt` | فصل محاولات التهيئة برقم، تنظيف `initializing` عند timeout، منع تكرار تحميل الطلب، عدم preload، تأكيد يبقى حتى بدء العرض | لم يترجم المشروع ولم يختبر SDK على جهاز؛ callbacks الحقيقية/التدوير والخلفية تحتاج Integration Test. |
| 21 | Demo/Production للإعلانات | `app/build.gradle.kts`, `RewardedAdsManager.kt`, Workflow | مفاتيح البيئة منفصلة؛ معرفات اختبار الشبكة اختيارية؛ محاكاة مكافأة صريحة Demo Debug فقط | لا معرفات حقيقية ولا LevelPlay Integration Test Suite؛ لا اختبار manifest بعد R8. |
| 22 | Analytics/Crashlytics | `GameAnalytics.kt`, `MobsApplication.kt`, `DialogManager.kt`, `ArenaActivity.kt`, `MainActivity.kt` | الواجهة موجودة، event allowlist فقط، جمع opt-in، safe no-op في Demo/دون Firebase، والأخطاء تُسجل دون الرسالة العشوائية | لا Firebase project ولا DebugView؛ لم يثبت وصول الأحداث. |
| 23 | ترجمة الواجهات | موارد Android و`LanguageManager.kt` وواجهات الحساب/الإعلان | ترجمات جديدة بالعربية والإنجليزية في الوظائف المعدلة | لا تدقيق شامل لكل سلاسل Kotlin/XML ولا اختبار تبديل لغة على جهاز. |
| 24 | Edge-to-Edge وسائر الشاشات | `EdgeToEdge.kt` وبقية Activities | لا مراجعة/إكمال شامل مثبت لهذه الدورة | portrait/landscape/fold/IME/cutout/fontScale غير مختبرة؛ يظل الإغلاق ناقصًا. |
| 25 | المعادلات وGolden Master | `GAME_LOGIC_COMPARISON.md`, اختبارات Functions domain | اختبارات منطق مكافأة مستقبلية محدودة نجحت | Golden Master شامل لمعادلات GameState الأصلية غير مكتمل/غير مشغل. |
| 26 | المكتبات وR8 وManifest | `app/build.gradle.kts`, `DEPENDENCIES.md`, CI | لا تغييرات عشوائية للمكتبات بحسب هذه الدورة | لا dependency tree أو Merged Manifest جديد؛ Release لم يُبنَ. |
| 27 | 16KB و64-bit وzipalign | `.github/workflows/android.yml`, `PAGE_SIZE_16KB_REPORT.md` | توجد خطوات CI مكتوبة للفحص | لا APK/AAB، لذا لا نتيجة جديدة لـELF أو ZIP alignment أو تشغيل 16KB. |
| 28 | سياسات Google Play | `PLAY_COMPLIANCE.md`, سياسة الخصوصية وشروط الاستخدام إن وجدت | قائمة مراجعة توثيقية | المراجعة النهائية وData Safety/حذف الحساب/الجمهور تحتاج مالك Play وبيانات الإنتاج. لا ادعاء قبول. |
| 29 | Workflows | `.github/workflows/android.yml`, `.gitignore`, أدلة الإعداد | خمسة أهداف؛ Release APK+AAB وIntegration APK لكل منهما بوابة يدوية؛ مهام emulator منفصلة؛ JDK21/`chmod +x` وأرشفة مخرجات وتقارير | YAML وShell اجتازا فحصًا ساكنًا؛ Workflow لم يُشغّل خارجيًا. أسرار Firebase/LevelPlay والتوقيع مطلوبة لهدفي Production. |
| 30 | أدلة مرئية وأداء | لا ملفات لقطة تشغيل أو فيديو جديدة | NOT AVAILABLE | لا Android Emulator/جهاز متصل؛ لم تُختلق صور شاشة أو قياسات. |
| 31 | تقارير وتسليم | التقارير المذكورة و`FINAL_IMPLEMENTATION_STATUS_AR.md` | هذا التقرير يحدّث الحالة الفعلية ويلخص الاختبارات | الأجزاء غير المكتملة أعلاه تمنع تسمية الحزمة Final أو اعتبار اللعبة جاهزة للنشر. |

## إعدادات المالك الخارجية

- Firebase Project و`google-services.json` الحقيقي، OAuth Client وSHA، Auth providers، App Check وبيانات Analytics.
- LevelPlay App Key وRewarded Unit للإنتاج، وإعداد شبكات Unity/Pangle في لوحة الحساب. لا توجد معرفات مخترعة داخل المصدر.
- مفاتيح توقيع الإصدار داخل GitHub Secrets، لا في ملفات المصدر.
- مراجعة Play Console: الجمهور، Data Safety، حذف الحساب والبيانات، تصنيف المحتوى، SDK Index والسياسات.

## اسم الحزمة ومخرجاتها

اسم هذه الحزمة المصدرية ليس Final. لا يوجد APK أو AAB ضمنها، ولا يجوز وصفها بأنها جاهزة للنشر أو كتجربة مثبتة قبل تشغيل Workflow وبناء الحزم. لا توجد لقطات لعب فعلية.

## تحديث نتائج تكليف Build Ready

- إضافة `GameAnalytics.kt` عالجت الاستدعاءات الـ13 عبر `log` و`recordException`؛ ملف المصدر يسمح فقط بأسماء أحداث محددة، لا يعمل في Demo، ويحترم `DIAGNOSTICS_ENABLED` وغياب Firebase.
- في الحزمة الأولى من Build Ready كانت الخيارات أربعة وبناء الإنتاج AAB فقط؛ ذلك الوصف تاريخي واستُبدل في تحديث Production APK/AAB أدناه بخمسة خيارات ومخرجَي APK وAAB موقعين.
- Cloud Test package هو `com.zeekoltd.breakthethrones.cloudtest` ويتطلب Firebase Android App منفصلًا وإعداد JSON حقيقيًا. لا يحتاج LevelPlay أو مفتاح نشر. Debug App Check فيه فقط؛ Production يستخدم Play Integrity.
- تعديل `GameSnapshotSync` يفرّق جلسات UID والدفعات ونتائج callbacks، يحتفظ باللقطة المعلقة في الذاكرة عند الفشل، يقدم إعادة المحاولة، يعزل التعارض حتى إعادة تحميل الخادم، وينتظر انتهاء الكتابة قبل حذف الحساب.
- أضيفت استثناءات Firestore للفهرسة عن `gameSnapshots.payload` و`playerAvatars.base64`، واختبارات unit للـcodec.
- آخر الاختبارات: الأطالس 24/24 PASS، Functions 3/3 PASS، قواعد Firestore Emulator 1/1 PASS، فحص YAML/Shell PASS. Gradle قرأ بناء المشروع لكن لا يوجد نجاح ترجمة أو APK: JRE 21 بلا `javac/jlink`، وبعد ضبط Android SDK أوقفه عدم توفر اعتماديات غير مخزنة في وضع offline.
- تبقى تجربة Cloud Test على Firebase المالك، Google Sign-In/SHA، App Check Debug، الجهازين والحذف، إضافة إلى APK حقيقي، غير منفذة حتى يشغّل المالك Workflow بإعداداته. لا لقطات تشغيل فعلية.


## تحديث إعدادات Production APK/AAB والتكامل — 5 ديسمبر 2026

- `.github/workflows/android.yml` يتيح خمسة أهداف: Demo Debug APK، Cloud Test APK، Demo Release مع R8، Production Integration Test APK، وProduction Release APK + AAB. لا يعمل هدفي الإنتاج على push أو عند اختيار هدف آخر.
- هدف Production Release ينفذ حرفيًا `lintProductionRelease`, `testProductionReleaseUnitTest`, `assembleProductionRelease`, `bundleProductionRelease`. تم ضبط Release signing من أسرار صاحب المشروع مع نفس variant والحزمة لكلا المخرجين. حواجز الأسرار ترفض أي إعداد ناقص.
- أضيف build type `integration` في `app/build.gradle.kts`: الحزمة الإنتاجية نفسها، Firebase/LevelPlay الإنتاجيان، توقيع ثابت، وApp Check Debug + LevelPlay Integration Test Suite. هذا APK فقط ولا ينتج AAB؛ لا يضم محاكاة Demo ولا يجوز رفعه إلى المتجر.
- يخرج Workflow تقرير بصمات SHA العامة من الشهادة، ويتحقق من APK/AAB و`bundletool validate/build-apks` وAPK الناتج من AAB وzipalign وفحص مكتبات ELF/16KB. لم تنفذ هذه الفحوص على ملفات فعلية لأن لا APK/AAB إنتاج متاح.
- أسماء الأسرار السبعة التي طلبها المستخدم باقية حرفيًا. ملفات Firebase والـkeystore وكلمات مروره تخزن مؤقتًا في runner وتحذف في خطوة `always()`؛ لا تدخل حزمة Artifact.
- التحقق بعد التعديل: YAML صالح، الأهداف الخمسة والبوابات منفصلة، وجميع كتل Shell اجتازت `bash -n`. فحص الأطالس 24/24 وفحص تطابق أصل الراية PASS.
- البناء المحلي ما زال BLOCKED: لا توجد `javac` أو `jlink` في المضيف، وWrapper تعذر تنزيل Gradle 9.6.0 برسالة `Network is unreachable`. لا توجد نتيجة بناء Android.
- راجع [وثائق LevelPlay الرسمية](https://docs.unity.com/en-us/grow/levelplay/sdk/android/integration-test-suite) و[Firebase Play Integrity](https://firebase.google.com/docs/app-check/android/play-integrity-provider) و[توقيع Android](https://developer.android.com/studio/publish/app-signing). لا توجد معرفات إعلانات عامة ثابتة في الكود؛ يلزم حساب المالك.
