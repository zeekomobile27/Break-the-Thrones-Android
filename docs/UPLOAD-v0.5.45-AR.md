# رفع v0.5.45 فوق v0.5.44

فك الضغط في جذر مشروعك وأضف/استبدل الملفات المذكورة. لا حذف لملفات المشروع؛ لا تغيير لـ Gradle. شغّل BTT Installable Offline Strategy APK، ثم backend-local وAndroid backend smoke. إذا لم تكن v0.5.44 مرفوعة، ارفع حزم المراحل السابقة أولًا. احتفظ بنسخة احتياطية.

عدد الملفات: 33

- .github/workflows/backend-local.yml
- app/src/androidTest/java/com/zeekoltd/breakthethrones/BackendSmokeRunner.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/BackendDemoClient.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/EmulatorStrategyGateway.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt
- app/src/main/assets/btt/strategy.js
- app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt
- app/src/main/java/com/zeekoltd/breakthethrones/ProvincePresentation.kt
- app/src/main/java/com/zeekoltd/breakthethrones/WorldSceneView.kt
- backend/functions/package.json
- backend/functions/scripts/bundle-offline.cjs
- backend/functions/scripts/check-civic-integrity45.cjs
- backend/functions/scripts/check-provinces45.cjs
- backend/functions/scripts/check-shared-realm32.cjs
- backend/functions/scripts/demo-provinces45.cjs
- backend/functions/src/civic.ts
- backend/functions/src/court.ts
- backend/functions/src/engine.ts
- backend/functions/src/index.ts
- backend/functions/src/integrity.ts
- backend/functions/src/protocol.ts
- backend/functions/src/provinces.ts
- backend/functions/src/realm.ts
- backend/functions/src/strategy.ts
- backend/functions/src/worldSector.ts
- backend/scripts/check-android-bridge-report.sh
- backend/scripts/test-android-bridge-report.sh
- docs/CONTINUATION-MASTER-PLAN-AR.md
- docs/GDD-v0.3-UPDATE-v0.5.45-AR.md
- docs/PRODUCTION-BRIDGE-AR.md
- docs/ROADMAP-AR.md
- docs/UPLOAD-v0.5.45-AR.md
- docs/validation/v0.5.45-local.txt
