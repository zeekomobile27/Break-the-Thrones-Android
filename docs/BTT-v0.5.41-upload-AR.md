# Break the Thrones — دفعة v0.5.41

حزمة الملفات الجديدة والمعدلة فقط فوق v0.5.40. إذا كان المستودع ما زال v0.5.38، طبّق v0.5.39 ثم v0.5.40 ثم هذه الحزمة بالترتيب. انسخ إلى جذر المستودع بنفس المسارات. لا تحذف أي ملف. رقم الدفعة ليس versionName الإنتاجي. لا APK ولا إعدادات Firebase ولا صور معاد رسمها.

## بوابات التحقق
1. شغّل BTT Backend Deep Strategy (Local Emulator). يجري check:directory وجميع اختبارات وعروض المحاكي السابقة وdemo:directory الجديد.
2. شغّل BTT Android Deep Strategy (Local Emulator)، اختر preview_ui=true لتجميع APK المعاينة واختبار واجهة التحالف والمحول. وضع false يحافظ على فحص Android transport المعتاد. المطلوب BTT_DIRECTORY_ANDROID_PASS، وفي preview_ui=true أيضًا BTT_SHARED_ALLIANCE_UI_PASS. اختبار UI الإضافي يفترض محاكي CI جديدًا (لا يمسح السكربت حفظ المستخدم).
3. شغّل BTT Installable Offline Strategy APK لاختبار المعاينة المحلية. من الإعدادات اختر مجلس التحالف المشترك (محاكي). يتطلب محاكي Firebase مع Auth وFirestore وFunctions، وربط منفذي loopback على جهاز الاختبار عبر adb reverse في بيئة التطوير، لا يعمل دون المحاكي. جرب A وB، إنشاء تحالف والبحث والانضمام، تمويل، عمل بناء وطلب ومساعدة؛ جرّب قطع الاتصال وإعادة الطلب المحفوظ. لا تنقل الحالة إلى حساب إنتاجي ولا تفعّل Blaze.
4. اعتمد الترجمة والقص والتداخل والمؤقتات على جهاز فعلي. لا تغيير لمشهد المدينة أو الخريطة أو أسعارها.

نجح تجميع السيرفر و281 نتيجة PASS محلية؛ لم يُبن APK ولم تُشغّل معاملات Firebase أو واجهة Android الفعلية هنا. التفاصيل في ملحق GDD وسجل validation.

## الملفات
- .github/workflows/android-backend-local.yml
- .github/workflows/backend-local.yml
- app/src/androidTest/java/com/zeekoltd/breakthethrones/BackendSmokeRunner.kt
- app/src/debug/AndroidManifest.xml
- app/src/debug/java/com/zeekoltd/breakthethrones/BackendDemoClient.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/EmulatorStrategyGateway.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt
- app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt
- backend/functions/package.json
- backend/functions/scripts/check-directory41.cjs
- backend/functions/scripts/demo-directory41.cjs
- backend/functions/src/alliance.ts
- backend/functions/src/index.ts
- backend/scripts/android-smoke.sh
- backend/scripts/check-android-bridge-report.sh
- backend/scripts/test-android-bridge-report.sh
- docs/BTT-v0.5.41-upload-AR.md
- docs/CONTINUATION-MASTER-PLAN-AR.md
- docs/GDD-v0.3-UPDATE-v0.5.41-AR.md
- docs/PRODUCTION-BRIDGE-AR.md
- docs/ROADMAP-AR.md
- docs/validation/v0.5.41-local.txt

الإجمالي: 22 ملفًا؛ 16 معدلة و6 جديدة.
