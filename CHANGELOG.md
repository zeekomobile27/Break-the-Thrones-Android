# سجل التغييرات

## نقطة التطوير الأولى — 5 ديسمبر 2026

- تغيير اسم الحزمة إلى `com.zeekoltd.breakthethrones` واسم العرض إلى «كسر العروش / Break the Thrones».
- إضافة نسختي `demo` و`production`، وحجب تجميع الإنتاج دون إعداد Firebase حقيقي للحزمة الجديدة.
- حذف ملف Firebase القديم من نسخة التسليم، وإضافة استثناءات تمنع إدخال ملفات إعداد Firebase ومفاتيح التوقيع إلى Git.
- إزالة AppMetrica وYandex وHuawei SDKs والملفات التعريفية القديمة من المشروع. أضيف محول إعلانات مؤقت لا يمنح مكافأة قبل دمج LevelPlay.
- استبدال التحديث القسري من رابط خارجي بتحديث Google Play داخل التطبيق، مع فشل مفتوح عند فشل فحص المتجر.
- إزالة الصلاحيات غير اللازمة للصور والمنبهات الدقيقة وإشعارات الإقلاع، وتحويل التنبيهات المحلية إلى منبهات غير دقيقة.
- تعطيل نسخ بيانات التطبيق احتياطيًا، وإزالة مكوّنات قديمة من Manifest.
- تفعيل R8 وتصغير الموارد وإضافة قواعد احتفاظ للأصول التي يجري تحميلها بأسمائها.
- رفع compileSdk/targetSdk إلى 36 وAGP إلى 8.13.2، وإضافة مكتبة Play In-App Updates 2.1.0.

## خارج النطاق المنجز

لم يتم بعد تحويل الحفظ إلى Firestore، أو بناء تسجيل الدخول، أو دمج LevelPlay، أو إعادة رسم المدينة وأصولها، أو إعداد وظائف backend. لم تتغير معادلات الاقتصاد نفسها، لكن مكافآت الإعلانات متوقفة مؤقتًا في هذه النسخة.

## المرحلة الثالثة — 5 ديسمبر 2026

- ربط `WorldSceneView` فعليًا بمشهد `MainActivity`: رسم `city_terrain_base.webp` والأصول الشفافة للقلعة والمزرعة ومنجمي الحديد/الذهب والثكنتين ودار الشفاء في مواقع `MapPlot` الأصلية.
- إبقاء نقرات المباني ومؤشرات الموارد/الترقية الأصلية فوق طبقة الرسم؛ تحريك الكاميرا يطبق تكبير/تحريكًا متطابقًا على المشهد وعناصر النقر.
- إضافة تسع صور مبانٍ فنية منفصلة، وقصّات عامل حدادة بأربع وضعيات تُعرض بالتوقيت، مع راية متحركة وشرر محلي.
- إضافة أسماء المباني ومستوياتها المرسومة برمجيًا، وتفعيل اختيار زينة المدينة كتلوين للأرض والراية مع تثبيت مواقع المباني.
- أضيفت اختبارات وحدة للكاميرا وتوقيت الإطارات، لكن لم يتسن تشغيلها في هذه البيئة بسبب وجود JRE فقط بلا `javac`. `compileDemoDebugKotlin` نجح؛ APK جديد وتشغيل الجهاز غير متاحين.
- ما زالت إعادة رسم كل الأصول، القصر والساحة، Firebase/GameState، والاختبار المرئي الكامل غير مكتملة.

## المرحلة الرابعة — 5 ديسمبر 2026

- توسيع تعريف المشهد إلى عالم 900×1600 مستقل عن أبعاد الشاشة، وتحويل موحد للرسم والنقرات، والتقاط إيماءات السحب/التكبير دون نقرة زائفة.
- إصلاح تجاوز `onDraw` الذي كان قد يترك الإطار دون رسم، وتحسين إعادة استخدام العقد والمستطيلات ورسم إطارات الأطالس مباشرة من المصدر.
- إضافة أطالس WebP للزراعة والتنقيب والعلاج والحراسة والراية وخامة نافورة، وربط القصر والنافورة في `PalaceActivity`؛ جميعها حركات محلية محسوبة بالوقت.
- إضافة Low/Medium/High في إعدادات الجهاز محليًا، دون تغيير اقتصاد اللعبة أو مدد التدريب والمسير.
- تحديث جرد الصور والأحجام وتقارير الجاهزية. بقي معظم مخزون الرسومات القديم كما هو.
- نجحت ترجمة Kotlin واختبارات Functions (2/2) وFirestore Rules Emulator (1/1). لم يكتمل بناء Android الكامل: المضيف لا يحتوي `jlink` في JRE 21، ولذلك لم ينتج APK/AAB ولم تُنفذ اختبارات Gradle أو R8/16KB لهذه النسخة.
- لم يُختبر المشهد على جهاز أو محاكي ولم تُنشأ لقطات تشغيل. Firebase Auth/GameState وArena/Battlefield ما زالت غير موصولة بمحرك المرحلة الرابعة.

## تحديث الإغلاق الحالي — 5 ديسمبر 2026

- إصلاح أطلس الراية إلى أربع خلايا غير فارغة، مع تثبيت أبعاد الخلية ونقطة اتصال القماش بالعمود، وإضافة فاحص للأطالس إلى GitHub Actions.
- بدء ربط حسابات Production بشاشة AccountActivity: Google Credential Manager/ضيف، قراءة Firestore من الخادم، ترحيل آمن من الحفظ المحلي أو `playerSaves` القديمة، إيقاف شاشة اللعبة عند فشل القراءة، وإدارة ربط/تسجيل خروج/حذف البيانات والحساب.
- ربط GameState بالـSnapshot المضغوط وإصدارات revision، وتخزين اختيار الزينة ومستوى تدريب المبنى وفتح الصور الرمزية. Production لا يستخدم تفضيلات الاقتصاد الدائمة ويعطل Firestore disk cache.
- إضافة ملفات عامة محدودة بأسماء مولّدة وصور جاهزة فقط، وربط قائمة ملفات الساحة بقراءة صفحات حقيقية؛ ترتيب الساحة في Production موصوف بأنه محاكاة فردية.
- إضافة تنفيذ Cloud Function مستقبلي بمعاملة idempotent لمكافأة أقرها الخادم؛ المنافسة لا تزال معطلة ولا تُنشر الوظيفة.
- تصحيح LevelPlay: فصل معرفات Demo/Production، foreground Activity، error 509 فقط كـNo Fill، وتوحيد رسائل العربية/الإنجليزية. لم يُختبر SDK على جهاز.
- إضافة أحداث Analytics وتقارير Crashlytics اختيارية يديرها اللاعب، ومعايير CI للإنتاج والتوقيع من GitHub Secrets.
- الاختبارات الممكنة: أطالس 24/24، قواعد Firestore 1/1، وظائف Node 3/3، XML 54 ملفًا. Android build وFunctions Emulator لم يكتملَا بسبب الشبكة/JDK وقيود Unix socket.
- هذا تحديث عمل غير مكتمل وليس جاهزًا للنشر.

## تصحيحات عوائق البناء والاختبار — 5 ديسمبر 2026

- إضافة `GameAnalytics.kt` بواجهة `log` و`recordException`، مع قائمة أسماء أحداث ثابتة، منع المعلمات الحساسة، وتفعيل الجمع فقط بعد موافقة المستخدم. Demo أو غياب Firebase لا يسببان فشلًا.
- إضافة نكهة `cloudTest` ذات المعرف `com.zeekoltd.breakthethrones.cloudtest` وApp Check Debug provider لهذه النكهة فقط. Production يبقى على Play Integrity ولا يستخدم إعداد Debug.
- جعل Workflow يدويًا يختار هدفًا واحدًا: Demo Debug APK أو Cloud Test APK أو Demo Release مع R8 أو Production Release AAB. مهمة Production مشروطة بالاختيار الصريح، وتُرفع APK وتقارير البناء منفصلة.
- توثيق GitHub وFirebase Spark وGoogle Sign-In وSHA وApp Check وأسرار البناء من الهاتف دون إضافة إعدادات حساب مخترعة.
- فصل جلسات حفظ Firestore حسب UID وربط نتيجة الكتابة بالدفعة نفسها، الاحتفاظ بأحدث snapshot المعلق في الذاكرة عند الفشل، إضافة retry/conflict UI، وتعطيل فهرسة `payload` وBase64. أضيف انتظار التسوية قبل حذف الحساب كي لا تعيد كتابة متأخرة إنشاء وثيقة بعد الحذف.
- إضافة اختبارات وحدة لـGameSnapshotCodec. لم تُشغل اختبارات Android لأن JRE المضيف بلا `javac`؛ Gradle يقرأ إعداد المشروع لكنه يتوقف عند نقص اعتماديات Credential Manager في وضع offline.
- علاج timeout التهيئة في LevelPlay واستبعاد callbacks القديمة، ومنع بدء أكثر من تحميل واحد للطلب نفسه. أضيفت محاكاة مكافأة اختبارية اختيارية في Demo Debug فقط.

## Production APK/AAB and integration test path — 2026-12-05

- Added the explicit `Production Release APK + AAB` workflow choice and made it the manual Run workflow default; push and pull request builds never start a Production job.
- Production release now runs lint, unit tests, signed APK assembly, and signed AAB bundling. Added signing verification, public certificate fingerprints, bundletool validation and universal APK generation, zipalign, native ELF/16KB checks, dependency report, R8 mapping, and merged-manifest report artifacts.
- Added a separate `Production Integration Test APK` build type using the production package and owner settings but only for device tests. It uses the App Check Debug provider and official LevelPlay integration suite, disables Demo reward simulation, and Gradle refuses to create a bundle from this build type.
- Kept production secrets unchanged; temporary config, keystore, and password files are removed by always-run cleanup steps.
- Updated Firebase, ads, test, readiness, and implementation documents. Static workflow checks pass; the actual Android/production build remains blocked by the local runtime-only Java and unavailable network/dependencies and requires the owner's GitHub secrets.
