# إعداد Firebase Spark من الهاتف — Cloud Test

هذه الخطوات تستخدم خطة Spark المجانية. لا تربط حساب فوترة ولا ترقِّ إلى Blaze. لا تُنشر Cloud Functions في هذه المرحلة.

## 1) إنشاء مشروع واختيار تطبيق Cloud Test

1. من Firebase Console أنشئ مشروعًا جديدًا، واختر Spark. فعّل Analytics فقط إذا رغبت به؛ التطبيق لا يجمعه حتى تفعّل الخيار من الإعدادات.
2. من **Project settings → Your apps → Add app → Android** سجّل هذا المعرف حرفيًا:

   `com.zeekoltd.breakthethrones.cloudtest`

   هذه نكهة Cloud Test، وهي Android App مختلفة عن Production `com.zeekoltd.breakthethrones`. لن تحتاج إلى إعادة كتابة الكود عند إضافة `google-services.json` لاحقًا؛ يوضع الملف تحت `app/src/cloudTest/`.
3. فعّل **Authentication → Sign-in method → Anonymous** و**Google**. أضف بريد الدعم/المشروع حسب نموذج Firebase. لا تنشئ Web Client ID يدويًا إن أنشأته Firebase ضمن إعداد Google.
4. أنشئ Cloud Firestore في وضع Production. لا تختَر قواعد عامة.
5. نزّل القواعد والفهارس من المستودع. بعد تسجيل الدخول إلى Firebase CLI باستخدام جهاز موثوق، اربط المشروع وانشر القواعد والفهارس فقط:

   ```sh
   firebase use --add
   firebase deploy --only firestore:rules,firestore:indexes
   ```

   لا تنفذ `firebase deploy --only functions` ولا تفعّل الفوترة.

## 2) توقيع Cloud Test وبصمات SHA

Google Sign-In يتطلب تسجيل بصمة SHA لشهادة توقيع التطبيق. لا تستخدم مفتاح Production لهذا الاختبار.

لإنشاء شهادة اختبار مستقرة محليًا في Termux بعد توفر JDK فيه:

```sh
keytool -genkeypair -v -keystore cloud-test.jks -alias cloud-test -keyalg RSA -keysize 2048 -validity 10000
keytool -list -v -keystore cloud-test.jks -alias cloud-test
```

انسخ SHA-1 وSHA-256 الظاهرتين إلى صفحة Android App ذات المعرف `.cloudtest` في Firebase. لا ترفع `cloud-test.jks` للمستودع ولا ترسله في محادثة. إذا استخدمت توقيع Debug الافتراضي المؤقت من GitHub بدل المفتاح الثابت، استخرج البصمات من Artifact عبر `apksigner verify --print-certs app-cloudTest-debug.apk` وسجّلها في Firebase؛ لكن أي بناء جديد من runner جديد قد يحمل شهادة مختلفة. الأفضل للتجارب المتكررة إعداد مفتاح Cloud Test خاص وثابت في Secrets.

## 3) تنزيل JSON وتجهيزه من الهاتف

بعد تسجيل التطبيق وإضافة SHA:

1. نزّل `google-services.json` للتطبيق `.cloudtest`.
2. احتفظ بنسخة محلية آمنة، ولا ترفعها إلى GitHub.
3. في Termux داخل المجلد الذي يحتوي الملف، أنشئ النص المشفر محليًا:

   ```sh
   base64 -w 0 google-services.json > google-services.base64.txt
   ```

4. افتح النص وانسخه إلى **Settings → Secrets and variables → Actions → New repository secret** بالاسم `CLOUD_TEST_FIREBASE_JSON_BASE64`.
5. شغّل GitHub Actions واختر **Cloud Test APK**. يقوم Workflow بفك الملف إلى `app/src/cloudTest/google-services.json` وقت البناء ثم لا يرفعه ضمن Artifact.
6. اسم الحزمة النهائي هو `com.zeekoltd.breakthethrones.cloudtest`. استخدم التطبيق المسجل بهذا الاسم في Firebase، وأعد تنزيل JSON بعد تغيير بصمات SHA.

## 4) App Check في الاختبار

Cloud Test يستخدم `DebugAppCheckProviderFactory` الخاص بنكهة الاختبار فقط. عند أول تشغيل، ابحث في سجل الجهاز عن سجل Firebase Debug App Check الذي يعرض debug token. أضفه في **Firebase Console → App Check → Apps → Manage debug tokens** للتطبيق `.cloudtest`. أبقِ هذا الرمز خاصًا ولا تضعه في المستودع.

Production لا يشمل Debug provider ويستخدم Play Integrity. لا تسجّل token الاختبار أو إعدادات Debug في تطبيق Production. يلزم اختبار Play Integrity بعد إعداد Play Console ومشروع Firebase الحقيقي.

## 5) أسرار GitHub

### مطلوبة لـCloud Test

- `CLOUD_TEST_FIREBASE_JSON_BASE64`: محتوى JSON الحقيقي بعد تحويله Base64. هذا الإعداد خاص بتطبيق `.cloudtest`.

### اختيارية لتوقيع Cloud Test بشهادة ثابتة

- `CLOUD_TEST_SIGNING_KEYSTORE_BASE64`
- `CLOUD_TEST_SIGNING_STORE_PASSWORD`
- `CLOUD_TEST_SIGNING_KEY_ALIAS`
- `CLOUD_TEST_SIGNING_KEY_PASSWORD`

تحوّل GitHub keystore إلى ملف مؤقت وتستخدمه لنسخة Cloud Test Debug فقط. لا تعِد استخدام مفتاح النشر هنا.

### مطلوبة لهدفي Production Integration APK وProduction Release APK + AAB

- `FIREBASE_PRODUCTION_JSON_BASE64` لتطبيق Production ذي الاسم `com.zeekoltd.breakthethrones`.
- `LEVELPLAY_PRODUCTION_APP_KEY`
- `LEVELPLAY_PRODUCTION_REWARDED_UNIT_ID`
- `ANDROID_SIGNING_KEYSTORE_BASE64`
- `ANDROID_SIGNING_STORE_PASSWORD`
- `ANDROID_SIGNING_KEY_ALIAS`
- `ANDROID_SIGNING_KEY_PASSWORD`

لا يلزم أي سر توقيع إنتاج أو LevelPlay لبناء Demo Debug أو Cloud Test. إعداد Firebase الحقيقي لـProduction يتطلب تسجيل التطبيق ذي الحزمة `com.zeekoltd.breakthethrones` وإضافة شهادات التوقيع المطلوبة إلى Android App في Firebase قبل تنزيل JSON.

## APK الإنتاج التجريبي وApp Check

`Production Integration Test APK` يوقّع بمفتاح الرفع المحفوظ في أسرار GitHub، ويحافظ على package إنتاجي مطابق. سجّل شهادة هذا المفتاح في Firebase وإعداد Google Sign-In لاختبار الدخول. هذا الـbuild وحده يضم `firebase-appcheck-debug` ويفعّل Debug Provider؛ عند أول تشغيل انسخ Debug token من سجل Firebase إلى Firebase Console → App Check → Android App → Manage debug tokens. احتفظ به كسر، ولا تضعه في المستودع. هذا APK للاختبار فقط ولا يُرفع إلى Google Play.

إصدار `Production Release APK + AAB` يستخدم Play Integrity ولا يضم Debug Provider. APK الموقّع بمفتاح الرفع يمكن تثبيته يدويًا، لكن Play Integrity قد يعامل التوزيع الجانبي بشكل مختلف عن تثبيت Google Play. لا تفرض App Check على Firestore قبل مراجعة مقاييس الطلبات واختبار التثبيت من مسار Play مناسب.

إذا كان Play App Signing مفعّلًا، فهناك شهادتان مختلفتان: **Upload key** يوقّع APK/AAB قبل رفعهما، بينما **Play app-signing key** يوقّع APKs التي يقدمها Google Play للمستخدمين. نزّل الشهادتين من Play Console → App integrity، وأضف SHA-1/SHA-256 اللازمة إلى Android App نفسه في Firebase وإعداد Google Sign-In، ثم نزّل JSON المحدث. مراجع رسمية: [Android app signing](https://developer.android.com/studio/publish/app-signing)، [Firebase App Check وPlay Integrity](https://firebase.google.com/docs/app-check/android/play-integrity-provider)، [Debug provider](https://firebase.google.com/docs/app-check/android/debug-provider).

بعد بناء Production، Artifact الخاص بـGitHub يحتوي `production-apk-certificate-sha.txt` و`production-aab-certificate-sha.txt` (بصمات الشهادة العامة فقط). قارنها ببصمة Upload certificate في Play Console؛ لا تخلطها مع بصمة Play app-signing certificate. لا يحتوي Artifact على المفتاح الخاص.

## 6) ماذا تختبر Cloud Test

- إنشاء حساب ضيف وقراءة الوثائق التابعة له.
- Google Sign-In وربط الضيف بالحساب الحالي، مع كشف تعارض الحساب دون نقل البيانات بصمت.
- تحميل `gameSnapshots/{uid}` من الخادم، حفظ اللقطة بمراجعة transaction، واستعادة التقدم عند الدخول من جهاز آخر.
- صفحة ملفات عامة محدودة تعرض الاسم المولد ومعرف avatar فقط.
- تسجيل الخروج وحذف الوثائق والهوية بعد تأكيد المستخدم وإعادة المصادقة للحساب الدائم.
- تعارض المراجعات يظهر في الإعدادات. إعادة الدخول بعد اختيار تحميل أحدث نسخة قد تستبدل تغييرات الجلسة غير المحفوظة؛ لا تُعرض على أنها محفوظة.

اللقطة غير تنافسية وكتبها العميل. لا تستخدمها لترتيب رسمي أو نتائج PvP أو مكافآت تنافسية. في تعارض الحفظ، أعد تحميل أحدث Snapshot من الخادم؛ لا تُفعّل لعبًا تنافسيًا موثوقًا على Spark.

خيار الإنتاج يبني APK وAAB موقعين؛ خيار Production Integration يبني APK فقط بالإعدادات المذكورة أعلاه. لا يطبع Workflow قيم الأسرار، وينشئ JSON وkeystore داخل runner مؤقت ويحذفهما بعد الخطوات.
