# حزمة 23 + 24 التراكمية المصححة
الأساس: مشروع Break-the-Thrones-Android-main (3).zip المرسل مع سجل الفشل. لا حاجة لتحميل 23 أو 24 منفردتين. فك الضغط وانسخ مجلدات app وbackend وdocs إلى جذر مشروعك، مع استبدال الملفات الموجودة دون حذف أي ملفات أخرى. لا ترفع مجلدًا إضافيًا يحتوي على هذه المجلدات.

سبب الفشل: خلط واجهة v0.5.24 مع نموذج ومحوّل الرحلات v0.5.22؛ أصبحت Activity ترسل قائمة JSON بينما المحوّل القديم يتوقع JSONObject?، وأصبح المشهد يتوقع List<WorldMapJourney> بينما النموذج القديم لا يحتوي id. الحزمة تضم كل الملفات اللازمة من 23 و24.

## المسارات
- `app/src/main/assets/btt/strategy.js`
- `app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt`
- `app/src/main/java/com/zeekoltd/breakthethrones/OfflineWorldMap.kt`
- `app/src/main/java/com/zeekoltd/breakthethrones/WorldLandmarks.kt`
- `app/src/main/java/com/zeekoltd/breakthethrones/WorldPresentation.kt`
- `app/src/main/java/com/zeekoltd/breakthethrones/WorldSceneView.kt`
- `backend/functions/scripts/check-offline.cjs`
- `backend/functions/scripts/check-strategy.cjs`
- `backend/functions/src/engine.ts`
- `backend/functions/src/strategy.ts`
- `backend/functions/src/world.ts`
- `docs/BTT-v0.5.24-cumulative-upload-AR.md`
- `docs/PRODUCTION-BRIDGE-AR.md`
- `docs/ROADMAP-AR.md`
- `docs/validation/WorldPresentationCheck.kt`
- `docs/validation/v0.5.23-local.txt`
- `docs/validation/v0.5.24-cumulative-local.txt`
- `docs/validation/v0.5.24-local.txt`

## اختبار البناء
```bash
./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug
```

## اختبار الهاتف
- افتح المعاينة وخريطة المملكة وتحقق من مرشح المعالم. افتح «المزيد > دليل المعالم على الخريطة» واختر كل معلم.
- اختبر إطلاق القوافل حسب السعة المتاحة، وإلغاء قافلة محددة، والعودة إلى التطبيق أثناء رحلة جارية. تأكد أن القافلة المتبقية لا تتأثر.
- اترك رحلة معلم تنتهي في مرشح المعالم؛ تأكد من تحديث الحالة بعد التسوية، والمكافأة في البريد، وعدم تكرار منحها.
- راجع اتجاهات اللغة والشاشات والعودة إلى المدينة. لا تخلط هذا الإصدار بإصدارات أقدم بعد إطلاق رحلات إضافية.

## التحقق والحدود
101 فحصًا للمحرك والنسخة المضمنة والأطلس، 48 مجموعة هندسة Kotlin/JVM، 3 فحوص للمحوّل الفعلي مع بدائل للبيئة، و6 فحوص صياغة Kotlin. ليست هذه اختبارات تجميع Android كاملة. لم يتغير Gradle أو Firebase أو LevelPlay أو الأصول أو MainActivity الإنتاجية. المعالم شارات وأيقونات لا مباني ثلاثية الأبعاد نهائية. الإصدار تسمية دفعة تطوير وليست تغيير versionCode.
