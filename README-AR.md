# كسر العروش — دليل البناء والتجربة

هذا مشروع Android Native بـKotlin. توجد نكهتا Demo وCloud Test، ويُبنى إنتاج التطبيق من flavor `production`. كما يوجد build type اختباري `integration` لإخراج APK مؤقت بالمعرف الإنتاجي نفسه، لكنه يستخدم App Check Debug وLevelPlay Integration Test Suite، لذلك لا يُرفع إلى Google Play.

| النكهة | applicationId | الاستخدام | Firebase | الإعلانات |
|---|---|---|---|---|
| Demo | `com.zeekoltd.breakthethrones.demo` | تجربة محلية/Debug | غير مطلوب | معرفات اختيارية؛ المحاكاة فقط إذا طُلبت صراحة في Demo Debug |
| Cloud Test | `com.zeekoltd.breakthethrones.cloudtest` | اختبار Firebase Spark على جهاز | إعداد Firebase مطلوب | لا مفاتيح LevelPlay مطلوبة؛ App Check Debug فقط لهذه النكهة |
| Production | `com.zeekoltd.breakthethrones` | إصدار لاحق | إعداد إنتاج مطلوب | App Check Play Integrity، ومعرفات LevelPlay وتوقيع إنتاج مطلوبة للإصدار |

`GameAnalytics.kt` واجهة تحليلات موحدة، لكنها لا ترسل أحداثًا أو أعطالًا حتى يفعّل اللاعب خيار التحليلات من الإعدادات، ولا تعمل في Demo أو عند غياب Firebase. لا تُرسل الأرصدة أو أسماء اللاعبين أو الصور إلى Analytics.

هدف **Production Integration Test APK** يستخدم الحزمة `com.zeekoltd.breakthethrones` وشهادة التوقيع المحفوظة في أسرار الإنتاج، لكنه يستبدل Play Integrity بـDebug Provider داخل هذا الـAPK وحده ويفعّل Test Suite. لا يحتوي محاكاة مكافآت Demo. احتفظ به للاختبار ولا ترفعه إلى المتجر. أما **Production Release APK + AAB** فكلاهما يستخدم إعدادات الإنتاج نفسها، من دون Debug Provider أو Test Suite أو المحاكاة.

## البناء من الهاتف عبر GitHub Actions

1. نزّل ZIP وفك ضغطه محليًا على الهاتف. لا ترفع ملف ZIP وحده كمستودع؛ ارفع محتويات مجلد المشروع.
2. أنشئ مستودع GitHub فارغًا، ولا ترفع `google-services.json` أو ملفات keystore أو أسرارًا.
3. من Termux (أو بيئة Git موثوقة على الهاتف)، انتقل لمجلد المشروع ونفذ:

   ```sh
   pkg install git
   cd /مسار/Break-the-Thrones-Android
   git init -b main
   git add .
   git commit -m "Import Android project"
   git remote add origin https://github.com/USERNAME/REPOSITORY.git
   git push -u origin main
   ```

   استبدل `USERNAME/REPOSITORY` بعنوان مستودعك. أدخل بيانات المصادقة عندما يطلبها Git؛ لا تضع Personal Access Token في سطر الأوامر أو رابط remote.
4. افتح المستودع على GitHub من المتصفح أو التطبيق، ثم **Actions → Android build and verification → Run workflow**.
5. اختر هدفًا واحدًا من القائمة. إنتاج AAB لا يعمل عند اختيار Demo أو Cloud Test.
6. بعد نجاح التشغيل، نزّل Artifact المطابق. APK التجريبي يأتي كملف Artifact مستقل وقابل للتثبيت. لا يُعد Demo Release إصدار متجر.

إذا رفع الهاتف الملفات دون صلاحيات تنفيذ، يعيد Workflow تطبيق `chmod +x` على `gradlew` وأدوات الفحص.

## خيارات البناء

- **Demo Debug APK**: يبني `assembleDemoDebug` ويجري Lint واختبارات Kotlin. لا يحتاج Firebase أو مفاتيح إعلان أو keystore نشر. في تشغيل Run workflow فقط، يفعّل محاكاة المكافأة الاختبارية داخل هذا الـDebug flavor؛ المحاكاة غير مدمجة في Demo Release أو Cloud Test أو Production.
- **Cloud Test APK**: يحتاج السر `CLOUD_TEST_FIREBASE_JSON_BASE64` فقط لإعداد Firebase، ولا يحتاج LevelPlay أو توقيع إنتاج. افتراضيًا يوقع بمفتاح Debug المؤقت للـrunner؛ للتوقيع الثابت أضف مجموعة أسرار Cloud Test الاختيارية المذكورة في [دليل Firebase](FIREBASE_SETUP_AR.md).
- **Demo Release مع R8**: ينفذ Release مع `minifyEnabled` و`shrinkResources`، وقد يكون غير موقع لعدم وجود مفتاح نشر. استخدمه لفحص R8، لا للتثبيت/النشر.
- **Production Integration Test APK**: يتطلب أسرار Firebase وLevelPlay والتوقيع نفسها. يوقّع بالمفتاح الثابت، ويستخدم App Check Debug ويفتح Integration Test Suite الرسمي. ليس ملفًا للنشر.
- **Production Release APK + AAB**: يشغّل `lintProductionRelease` و`testProductionReleaseUnitTest` و`assembleProductionRelease` و`bundleProductionRelease`. يوقّع APK وAAB بمفتاح الرفع نفسه، ويضمّن تحقق التوقيع وbundletool وفحوص ELF/16KB. لا يبدأ إلا عند اختياره صراحة، ويتوقف إذا نقص أي سر إنتاج.

## إعداد Firebase Spark

راجع [خطوات Firebase من الهاتف](FIREBASE_SETUP_AR.md). لا تفعّل الفوترة أو Blaze. نكهة Cloud Test لها package مستقل وتحتاج Android App منفصلًا داخل Firebase. قواعد Firestore تحصر الوصول بمستخدم الحساب، وتتعامل مع اللقطة كبيانات كتبها العميل وليست مصدرًا موثوقًا لمنافسة أو مكافأة تنافسية.

## الإعلانات

الإعلانات من نوع Rewarded فقط. يبدأ الطلب بعد ضغط المستخدم، ولا يوجد تحميل مسبق. مفاتيح Demo وProduction منفصلة. راجع [دليل الإعلانات](ADS_SETUP_AR.md).

## الاختبارات وحدود هذه الحزمة

- فحص الأطالس واختبارات Node/Firestore Rules موصولة بالـWorkflow.
- البناء المحلي غير مضمون؛ نجاح Android يظهر فقط عند نجاح مهام Gradle ووجود APK/AAB كـArtifact.
- بناء Production الفعلي يتطلب إعداد أسرار المالك؛ لا يمكن اختبار إعدادات Firebase وLevelPlay الحقيقية قبل إدخالها.
- Cloud Test يتطلب إعداد المالك وFirebase على الإنترنت، واختبار تسجيل Google على جهاز فعلي.
- محاكاة Demo ليست إعلان شبكة ولا تثبت تكامل LevelPlay.
- المدينة ومحركها وأصولها موجودة، لكن الساحة والعالم والمسيرات والزينات والإنتاج الفني الشامل ما زالت تحتاج مراجعة بعد تجربة الهاتف؛ انظر `FINAL_IMPLEMENTATION_STATUS_AR.md`.
