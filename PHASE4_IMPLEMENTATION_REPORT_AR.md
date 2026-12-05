> **ملاحظة تاريخية:** الجداول التالية تسجل حالة مرحلة سابقة قبل التغييرات اللاحقة، ولا تمثل حالة الشجرة الحالية. المرجع الحالي هو `FINAL_IMPLEMENTATION_STATUS_AR.md` و`TEST_MATRIX.md` و`RELEASE_READINESS.md`.

# تقرير تنفيذ المرحلة الرابعة — كسر العروش

## الحالة العامة

تم استكمال جزء هندسي وفني فوق مشروع المرحلة الثالثة دون البدء من الصفر. أصبحت المدينة الرئيسية تستخدم تعريفات عالم ثابتة، ورسمًا مرتبًا حسب العمق، وتحويلًا عكسيًا للنقرات، وأطالس حركة محلية لأعمال الحدادة والزراعة والتنقيب والرعاية والحراسة. وصل القصر والنافورة إلى `PalaceActivity`، وأضيف اختيار جودة رسومات محلي. هذه ليست لعبة مكتملة، ولا يوجد APK/AAB أو تشغيل Android مصور في هذه البيئة.

## مصفوفة متطلبات المرحلة الرابعة

| # | المجال | ما تغير فعليًا والملفات | نتيجة الاختبار | المتبقي والعائق المحدد |
|---:|---|---|---|---|
| 1 | بيئة البناء | `.github/workflows/android.yml` يتحقق من JDK21 و`javac` عبر Temurin | ترجمة Kotlin نجحت | JRE المحلي يفتقد مشغّل `javac` و`jlink`؛ Android JavaCompile/build لم ينجح، وCI لم يُشغل بعيدًا |
| 2 | تنظيف التسليم | `.gitignore` يحظر node_modules/caches/build/logs/temp/secrets؛ package-lock موجود | `npm ci` نجح للجذر وFunctions | ملفات node_modules ومخرجات البناء والسجلات مستثناة من ZIP؛ Node المحلي 24 بدل 22 |
| 3 | محرك العالم | `scene/WorldScene.kt`, `WorldSceneView.kt` يحددان فضاء 900×1600 وعقد مبانٍ مستقلة | Kotlin compile | تعريف المراكز يطابق نسب فتحات XML الحالية؛ لا اختبار بصري فعلي |
| 4 | اللمس والكاميرا | مصفوفة تحويل MotionEvent من العناصر، `SceneCamera.toWorld`, `HitTestManager` | أضيفت اختبارات وحدة للمس/التحويل | اختبارات Gradle لا تعمل بسبب JDK؛ لا اختبار سحب/نقر جهاز |
| 5 | رسم الإطارات/الأداء | كل `onDraw` يرسم المشهد؛ cadence يحدد الطلب القادم؛ stop يوقف الحركة | فحص مصدر + Kotlin compile | FPS وذاكرة وبطارية غير مقاسة على أجهزة |
| 6 | الخامات والذاكرة | إطارات الأطالس تقص مباشرة من Bitmap المصدر؛ RectF والعقد/الترتيب يعاد استخدامها | ترجمة Kotlin | لا Memory profiler أو Leak test |
| 7 | الفن/البيئة | `city_terrain_base` مستخدمة؛ ظلال تماس وأسماء برمجية؛ تسعة مبانٍ سابقة محفوظة | فحص ملفات WebP ومراجع المشهد | لا تزال معظم صور اللعبة/الخلفيات والساحة كما كانت؛ لا مراجعة مرئية جهازية |
| 8 | الحدادة والمزرعة | أطلس حداد ومزارع مع توقيت محلي؛ أصل `city_forge` ملحق غير تفاعلي داخل بصمة المنجم | Kotlin compile | لا تحقق تزامن حركة العامل/الأداة بالعين؛ لا ماء ري فعلي |
| 9 | الذهب والقلعة والثكنات والشفاء | أطالس منقّب/حراس/معالجة؛ راية قماشية متحركة | Kotlin compile | أطالس أربعة إطارات pre-rendered وليست Skeletal؛ لم تختبر طبقات الإخفاء بصريًا |
| 10 | القصر والماء | `PalaceActivity.kt` يعرض `city_palace` و`palace_fountain.webp` مع تموج محلي | Kotlin compile (نتيجة المهمة النهائية مدرجة أدناه) | لا اختبار بصري/أداء على جهاز؛ قلاع Battlefield/Arena لم تُنقل |
| 11 | حركة الجيش | لم تتغير GameState أو أوقات المسير؛ الحركات المحلية لا تُرسل للسحابة | مراجعة المصدر | لا أطلس مسير أو ربط مرئي بحالات ActiveMarch |
| 12 | الساحة والعالم | دون تغيير في `ArenaActivity` و`BattlefieldActivity` | لم يختبر | استخدام الأصول القديمة مستمر؛ لا محرك مشترك هناك |
| 13 | CitySkin | تثبيت مواقع المباني مستمر؛ الزينة الحالية تغيّر wash/لون الراية | Kotlin compile | لا خامات/عمارة منفصلة لكل زينة، ولا ترحيل منطقي كامل لمعرفات R.drawable |
| 14 | الصور الأصلية | `ASSET_MANIFEST.md` جرد مقاس آليًا لكل صور موارد Android مع أبعاد/حجم ومراجع نصية | 109 صورة موارد و6 أطالس WebP بمجلد assets؛ جرد ملفات ناجح | الجرد لا يعادل إعادة تصميم؛ معظم صور الواجهات القديمة باقية، وبعض المراجع قد تكون ديناميكية |
| 15 | جودة الرسومات | `DialogManager.kt`, `dialog_settings.xml`, `MainActivity.kt`: Low/Medium/High تحفظ محليًا وتؤثر cadence/الجسيمات | Kotlin compile | لا خفض دقة خامات/تحليل عتاد تلقائي؛ لا قياس FPS لكل فئة |
| 16 | Firebase Auth | لم يتغير المستودع أو شاشة الدخول | لا اختبار Auth UI | لا Firebase حقيقي/Google Sign-In UI |
| 17 | حفظ GameState | `GameState.kt` لم يتغير؛ تقرير يذكر ذلك | لم يختبر | الاقتصاد والتقدم لا يزالان محليين؛ لا Snapshot شامل سحابي |
| 18 | Spark والبيانات | تحريك المشهد محلي ولا رسائل شبكة منه؛ `DATA_USAGE_REPORT.md` يصف الوضع | Firestore Rules Emulator PASS | لا حفظ Firebase موصول ولا قياس قراءة/كتابة/Quota |
| 19 | صور/ملفات اللاعبين | دون تغيير في المستودعات والواجهات | لا اختبار | Photo Picker / moderation / directory غير موصولة |
| 20 | Functions / Blaze | المصدر/القواعد السابقة محفوظة دون نشر | Function unit tests 2/2 PASS | Emulator callable تعذر: sandbox يمنع Unix socket (`EPERM`)، ولا Blaze/نشر |
| 21 | LevelPlay | لم يتغير `RewardedAdsManager.kt` في هذه المرحلة | لا اختبار SDK/جهاز | معرفات وحساب وجهاز غير متاحة؛ لا دورة Ad جديدة مُختبرة |
| 22 | إعدادات الإعلان | إعدادات Demo/Production المركزية باقية | لا Integration Test Suite | لا حساب/معرفات حقيقية؛ لم تُخترع إعدادات |
| 23 | Analytics/Crashlytics | لا تغييرات جديدة | لم يختبر | لم تُضف أحداث اللعبة/لا Firebase project |
| 24 | Edge-to-Edge | لم يتغير تطبيق `EdgeToEdge` الشامل | لا اختبار | اختبارات cutout/IME/fold/landscape غير متاحة |
| 25 | الترجمة | أسماء المباني ومستوياتها cached حسب اللغة، وإعداد الرسوم مترجم AR/EN | Kotlin compile | التدقيق الكامل لكل موارد اللعبة غير منجز |
| 26 | المعادلات | لا تعديل للاقتصاد أو أوقات التدريب/المسيرات | مراجعة الملفات التي تغيرت | Golden Master وتشغيل الوحدة غير متاحين بسبب JDK |
| 27 | R8/16KB/64-bit | Workflow القديم ما زال يملك فحوصًا بعد بناء الحزم | لا artifacts جديدة | لا Release/AAB، لذلك لا R8 أو zipalign/ELF/16KB لهذه المرحلة |
| 28 | سياسات Play/Production | لا إعداد حساب أو أسرار | غير قابل للاختبار هنا | لا google-services.json/مفاتيح/معلومات Console |
| 29 | حجم الأصول | `SIZE_AND_PERFORMANCE.md` يسجل 17 WebP مورد Android، و1,469,188 B من إضافات التشغيل الست | أحجام الملفات محسوبة؛ مصادر الفن الستة 9,623,339 B | لا AAB/bundletool أو حجم تنزيل أو قياس ضغط صوت |
| 30 | لقطات/تسجيل | لا صور تخيلية وُصفت بأنها من اللعبة | لا Android device/emulator | لا Screenshots/recording أو proof بصري؛ البيئة تفتقد runtime Android |
| 31 | ZIP والتوثيق | تقرير المرحلة 4 وChangelog وأصول PNG/WebP/Wrapper/Actions داخل المصدر | npm ci، اختبارات Node/Rules، Kotlin compile | ZIP يتضمن المصدر فقط؛ لا APK، ويظل المشروع غير جاهز للنشر |

## نتائج الاختبارات المنفذة

| الاختبار | النتيجة |
|---|---|
| `npm ci` في المشروع و`functions/` | PASS — اكتمال التثبيت. ظهرت ملاحظة توافق لأن البيئة Node 24 بينما المشروع يتطلب Node 22. |
| `npm --prefix functions test` | PASS — بناء TypeScript واختبارات Functions الوحدوية 2/2. |
| Firestore Rules Emulator (`npm run test:rules` داخل emulators:exec) | PASS — 1/1. |
| Functions Emulator callable | BLOCKED — `EPERM` عند محاولة Runtime فتح Unix domain socket؛ أوقف التشغيل دون الادعاء بنجاحه. |
| `./gradlew compileDemoDebugKotlin` بعد تعديلات الفن والمحرك | PASS — `BUILD SUCCESSFUL` بعد آخر أطالس وتعديلات اللمس. هذه ترجمة Kotlin فقط. |
| `lintDemoDebug`, `testDemoDebugUnitTest`, assemble Debug/Release, AAB | محاولة المجموعة توقفت عند `compileDemoDebugJavaWithJavac`: Android Gradle احتاج `jlink` لبناء صورة API 37. لم تُنتج APK/AAB ولم تصل المهام اللاحقة للتنفيذ. |
| Production build | NOT RUN — لا `google-services.json` أو معرفات إنتاج/توقيع. |
| جهاز Android/R8/16KB/لقطات | NOT RUN — لا APK/AAB أو emulator/device. |

## ملفات التنفيذ الأساسية

- مشهد/كاميرا/تعريف المدينة/الرسوم المتحركة: `app/src/main/java/com/zeekoltd/breakthethrones/scene/WorldScene.kt`, `WorldSceneView.kt`.
- ربط جودة المدينة والقصر: `MainActivity.kt`, `DialogManager.kt`, `dialog_settings.xml`, `PalaceActivity.kt`.
- الأصول: `app/src/main/assets/scene/` و`app/src/main/res/drawable-nodpi/`، ومصادر التصميم في `art/source/phase4/`.
- CI وتنظيف: `.github/workflows/android.yml`, `.gitignore`.
- الحالة التقنية/الأحجام: `ART_STYLE_GUIDE.md`, `ASSET_MANIFEST.md`, `DATA_USAGE_REPORT.md`, `SIZE_AND_PERFORMANCE.md`, `RELEASE_READINESS.md`.

## النتيجة

المرحلة الرابعة حسّنت المشهد الرئيسي بشكل واضح: إحداثيات مستقلة، مسار لمس صحيح، عدم إفراغ الإطارات بسبب throttling، أطالس متنوعة، وارتباط فعلي للقصر والنافورة. لكنها لا تستوفي هدف العالم الحي المتكامل: لا حركة مسيرات أو ساحات/لاعبين أو مزامنة GameState مع Firebase، ولم يثبت الأداء أو الظهور على جهاز. يلزم JDK كامل وتشغيل Workflow، ثم اختبار جهاز/Emulator للحصول على APK/AAB ولقطات حقيقية.
