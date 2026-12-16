# Break the Thrones — دفعة v0.5.42

ملفات معدلة وجديدة فقط فوق v0.5.41. إن ظل المستودع على v0.5.38 فطبّق v0.5.39 وv0.5.40 وv0.5.41 ثم هذه الحزمة بالترتيب. فك الملفات إلى جذر المستودع مع المسارات؛ لا تحذف أي ملف. رقم حزمة التطوير ليس versionName الإنتاجي. لا APK ولا صور معاد رسمها.

## الاختبار
1. شغّل BTT Backend Deep Strategy (Local Emulator). يشمل جميع المراحل السابقة وcheck:world-sector (فحص محلي)، وdemo:world-sector (محاكي حقيقي).
2. شغّل BTT Android Deep Strategy (Local Emulator) مع preview_ui=true؛ يجب أن ينجح BTT_WORLD_SECTOR_ANDROID_PASS وBTT_SHARED_WORLD_UI_PASS وعلامات الاختبار السابقة. عند false تبقى اختبارات النقل دون معاينة الواجهة.
3. شغّل BTT Installable Offline Strategy APK وفحص المدينة المعتادة. للمعاينة المشتركة فقط، افتح مجلس التحالف من إعدادات APK المعاينة واتصل بمحاكي Auth/Firestore/Functions عبر loopback (adb reverse في بيئة الاختبار). جرّب العالم وتخصيص الموقع وإعادة الطلب، تنقل القطاعات، القافلة والعودة والإلغاء، المعالم والأبحاث، المملكة والموسم. اختبر كلاً من الحسابين واللغة العربية والإنجليزية، وعلى جهاز فعلي تحقق من عدم قص النصوص أو تشوه الأصول.
4. لا تفعّل Blaze أو حسابات الإنتاج. لا تدمج حفظ المدينة الفعلي مع الحساب التجريبي.

نجح تجميع TypeScript واختبار 290 حالة PASS محلية وتحليل تقرير Android. لم تُشغل اختبارات Firebase الحقيقي أو Android الفعلي هنا. سجل الفحص والملحق داخل الحزمة.

## الملفات

- .github/workflows/backend-local.yml
- app/src/androidTest/java/com/zeekoltd/breakthethrones/BackendSmokeRunner.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/BackendDemoClient.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/SharedSectorMap.kt
- app/src/main/java/com/zeekoltd/breakthethrones/WorldSceneView.kt
- backend/functions/package.json
- backend/functions/scripts/check-world-sector42.cjs
- backend/functions/scripts/demo-world-sector42.cjs
- backend/functions/src/index.ts
- backend/functions/src/integrity.ts
- backend/functions/src/worldSector.ts
- backend/scripts/android-smoke.sh
- backend/scripts/check-android-bridge-report.sh
- backend/scripts/test-android-bridge-report.sh
- docs/BTT-v0.5.42-upload-AR.md
- docs/CONTINUATION-MASTER-PLAN-AR.md
- docs/GDD-v0.3-UPDATE-v0.5.42-AR.md
- docs/PRODUCTION-BRIDGE-AR.md
- docs/ROADMAP-AR.md
- docs/validation/v0.5.42-local.txt

الإجمالي: 21 ملفًا؛ 14 معدلة و7 جديدة.
