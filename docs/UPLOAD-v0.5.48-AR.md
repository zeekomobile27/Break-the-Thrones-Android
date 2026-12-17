# رفع v0.5.48 فوق v0.5.47
حزمة فرق تراكمية جديدة فوق v0.5.47 المعتمد، لا مشروع كامل ولا APK مبني. احتفظ بنسخة احتياطية ثم فك الحزمة في جذر المستودع، مع الحفاظ على المسارات واستبدال الملفات المطابقة فقط. لا تحذف أي ملفات أخرى.
1. شغّل **BTT Backend Deep Strategy (Local Emulator)**: الاختبارات السابقة والجديدة ثم محاكيات Firebase الحقيقية.
2. شغّل **BTT Installable Offline Strategy APK**. في التطبيق التجريبي افتح العالم ← المزيد ← شبكة الإمداد. افحص الأقاليم والمستوى والشروط؛ اختر إقليم القلعة، أكمل ثلاث رحلات مع موردين مختلفين وإجمالي 600 على الأقل، ارفع القلعة إلى 3، وعاين تكلفة المحطة ثم أكد. انتظر أو استخدم تسريع البناء. تحقق من المدى الجديد 88 والحمولة +5% وزمن السير −5% للوجهة المطوّرة. جرّب أيضًا الإلغاء قبل الوصول وتأكد من عدم زيادة السجل.
3. في محاكي العالم المشترك افتح العالم ← شبكة الإمداد؛ تحقق أن الحساب الثاني له سجل مستقل. نفذ Android backend smoke حيث متاح؛ عامل الاختبار يتحقق من الكتالوج والشروط والإلغاء.
لا تنشر الإنتاج أو تفعّل Blaze. توازن الأرقام مبدئي، والبناء الفعلي على GitHub مطلوب.

عدد الملفات: 26

- .github/workflows/backend-local.yml
- app/src/androidTest/java/com/zeekoltd/breakthethrones/BackendSmokeRunner.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/SharedAllianceActivity.kt
- app/src/main/assets/btt/strategy.js
- app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt
- backend/functions/package.json
- backend/functions/scripts/bundle-offline.cjs
- backend/functions/scripts/check-logistics-api48.cjs
- backend/functions/scripts/check-logistics48.cjs
- backend/functions/scripts/demo-logistics48.cjs
- backend/functions/src/engine.ts
- backend/functions/src/integrity.ts
- backend/functions/src/logistics.ts
- backend/functions/src/protocol.ts
- backend/functions/src/provinces.ts
- backend/functions/src/strategy.ts
- backend/functions/src/world.ts
- backend/functions/src/worldSector.ts
- backend/scripts/check-android-bridge-report.sh
- backend/scripts/test-android-bridge-report.sh
- docs/CONTINUATION-MASTER-PLAN-AR.md
- docs/GDD-v0.3-UPDATE-v0.5.48-AR.md
- docs/PRODUCTION-BRIDGE-AR.md
- docs/ROADMAP-AR.md
- docs/UPLOAD-v0.5.48-AR.md
- docs/validation/v0.5.48-local.txt
