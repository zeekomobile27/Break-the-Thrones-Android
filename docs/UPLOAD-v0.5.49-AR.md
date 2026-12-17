# رفع v0.5.49 فوق المشروع المرسل (5) / v0.5.48
هذه حزمة الملفات الجديدة والمعدلة فقط، لا مشروع كامل ولا APK مبني. فكها فوق جذر المشروع الموجود مع المسارات الأصلية. احتفظ بنسخة احتياطية؛ لا تحذف ملفات أخرى.
1. شغل BTT Backend Deep Strategy (Local Emulator). يضم check:frontier السلسلة السابقة واختبارات إقليمية، ثم demo:frontier عبر Firebase emulators.
2. شغل BTT Installable Offline Strategy APK. افتح العالم ← المزيد ← المهام الميدانية، أو افتح موقع مورد ثم مهام الإقليم. تحقق من شروط القلعة والمملكة والتشكيل. عند القلعة 3 ومملكة 1، جهّز تشكيلاً يحقق 200 نقطة على الأقل، اختر إقليم القلعة، عاين المهمة الأولى ثم أكد. افحص الحجز والوقت والعودة والاستحقاق وتحرير الوحدات.
3. اختبر BTT Android Deep Strategy (Local Emulator) مع preview_ui إن أمكن. في العالم المشترك افتح المهام الميدانية؛ جرّب حسابًا مستقلًا ورفض توثيق الإنجاز غير المكتمل، وأكمل المهمة مع أكثر من حساب لتجربة عدادات المدن واستحقاقات التعاون.
4. بناء Android والمحاكي الحقيقي ليسا مثبتين بالحزمة؛ يلزم نجاح CI وتجربة الهاتف. لا تشغيل إنتاج أو Blaze.

عدد الملفات: 31

- .github/workflows/backend-local.yml
- app/src/androidTest/java/com/zeekoltd/breakthethrones/BackendSmokeRunner.kt
- app/src/debug/AndroidManifest.xml
- app/src/debug/java/com/zeekoltd/breakthethrones/BackendDemoClient.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/EmulatorStrategyGateway.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt
- app/src/main/assets/btt/strategy.js
- app/src/main/java/com/zeekoltd/breakthethrones/FrontierPresentation.kt
- app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt
- backend/functions/package.json
- backend/functions/scripts/bundle-offline.cjs
- backend/functions/scripts/check-frontier-api49.cjs
- backend/functions/scripts/check-frontier49.cjs
- backend/functions/scripts/demo-frontier49.cjs
- backend/functions/src/adventures.ts
- backend/functions/src/engine.ts
- backend/functions/src/frontier.ts
- backend/functions/src/index.ts
- backend/functions/src/integrity.ts
- backend/functions/src/military.ts
- backend/functions/src/protocol.ts
- backend/functions/src/strategy.ts
- backend/functions/src/trials.ts
- backend/scripts/check-android-bridge-report.sh
- backend/scripts/test-android-bridge-report.sh
- docs/CONTINUATION-MASTER-PLAN-AR.md
- docs/GDD-v0.3-UPDATE-v0.5.49-AR.md
- docs/PRODUCTION-BRIDGE-AR.md
- docs/ROADMAP-AR.md
- docs/UPLOAD-v0.5.49-AR.md
- docs/validation/v0.5.49-local.txt
