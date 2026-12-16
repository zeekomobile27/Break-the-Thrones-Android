# Break the Thrones — دفعة v0.5.43
حزمة جديدة ومعدلة فقط فوق v0.5.42 بعد تصحيح Kotlin. يجب تطبيق الحزم المتتابعة إن لم تكن رفعتها. انسخ إلى جذر المستودع نفس المسارات واستبدل الملفات الموجودة، لا تحذف الملفات الأخرى. الملف SharedAllianceActivity.kt يحتوي أيضًا على التصحيح السابق؛ لا ترفع تصحيح v0.5.42 بعد تطبيق هذه الدفعة.

1. شغّل BTT Installable Offline Strategy APK. أُضيف فحص literal/else قبل البناء، لا يغني عن تجميع Kotlin. أعد اختبار المدينة الأساسية والانتقالات.
2. شغّل BTT Backend Deep Strategy (Local Emulator): check:military يحافظ على الاختبارات السابقة؛ demo:military يختبر حسابين معزولين في المحاكي الحقيقي.
3. شغّل BTT Android Deep Strategy (Local Emulator) مع preview_ui=true. يتطلب BTT_MILITARY_ANDROID_PASS وBTT_MILITARY_UI_PASS بجانب العلامات السابقة. UI الاختبار يفتح سجل المعسكر، النقل يختبر التدريب والتشكيل وعزل الحسابين.
4. في معاينة مجلس التحالف اختر أعمال المدينة ثم القوات، جرّب التدريب والتسوية والتشكيلات وتعيين البطل والرحلات بعد فتحها وإلغاء العمليات، وكرر بالعربية والإنجليزية. للاختبار الحقيقي يلزم محاكي Firebase المحلي والربط المحلي، وليس Blaze.
5. لا ترفع إلى الإنتاج أو تنقل حفظ المدينة إلى التجربة. لم يُبن APK أو يُنفذ Android أو Firebase الحقيقي في بيئتنا؛ نجحت 297 نتيجة PASS محلية للسيرفر.

## الملفات

- .github/workflows/android-backend-local.yml
- .github/workflows/android-offline-preview.yml
- .github/workflows/backend-local.yml
- app/src/androidTest/java/com/zeekoltd/breakthethrones/BackendSmokeRunner.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt
- app/src/main/assets/btt/strategy.js
- backend/functions/package.json
- backend/functions/scripts/check-military43.cjs
- backend/functions/scripts/demo-military43.cjs
- backend/functions/src/engine.ts
- backend/functions/src/index.ts
- backend/functions/src/integrity.ts
- backend/functions/src/military.ts
- backend/functions/src/strategy.ts
- backend/scripts/android-smoke.sh
- backend/scripts/check-android-bridge-report.sh
- backend/scripts/check-kotlin-keyword-spacing.py
- backend/scripts/test-android-bridge-report.sh
- docs/BTT-v0.5.43-upload-AR.md
- docs/CONTINUATION-MASTER-PLAN-AR.md
- docs/GDD-v0.3-UPDATE-v0.5.43-AR.md
- docs/PRODUCTION-BRIDGE-AR.md
- docs/ROADMAP-AR.md
- docs/validation/v0.5.43-local.txt

الإجمالي: 24 ملفًا، منها 17 معدلة و7 جديدة.
