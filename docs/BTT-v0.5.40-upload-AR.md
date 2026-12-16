# Break the Thrones — v0.5.40

هذه حزمة **تعديلات فقط** فوق v0.5.39. إذا كان مشروعك ما زال v0.5.38 كما في آخر ZIP اختبرته، ارفع حزمة v0.5.39 أولًا ثم هذه الحزمة. استخرج إلى جذر المستودع مع الاستبدال بنفس المسارات دون حذف ملفات أخرى. لا APK ضمن الحزمة ولا إعدادات Firebase أو صور جديدة. v0.5.40 رقم دفعة تطوير وليس versionName الإنتاجي.

## التحقق بعد الرفع
1. شغّل BTT Backend Deep Strategy (Local Emulator) — الفحوص السابقة والجديدة + demo:season الحقيقي في Firebase Emulator.
2. شغّل BTT Android Deep Strategy (Local Emulator)؛ يجب أن يظهر BTT_SEASON_ANDROID_PASS بالإضافة إلى العلامات السابقة.
3. شغّل BTT Installable Offline Strategy APK أو ./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug.
4. في APK افتح الأحداث ← ديوان المهام الموسمية؛ قبل المملكة 25 يجب عرض قفل المشاركة. اختبر حساب معاينة متقدمًا من خلال التقدم الطبيعي، ولا تضع حالة اختبار في الإنتاج. تحقق من شروط القلعة، تأكيد المسار، تقدم الشرطين بعد اكتمال العمل، الخزينة، الاستلام مرة واحدة، الحفظ بعد الإغلاق وإعادة فتح التطبيق، الترجمتين ومقاسات مختلفة.
5. لا تنشر ولا تفعّل Blaze. حالة الموسم في المحاكي لا تُدمج مع حسابات المعاينة أو الإنتاج. الأرقام الموسمية الجديدة مقترحة لقياس التوازن، لا تغيّر القيم المعتمدة.

نجح التجميع الفعلي لـ TypeScript مع SDK و277 سطر PASS؛ 13 فحصًا موسميًا جديدًا. لم يبن APK ولم تُشغّل اختبارات Firebase وAndroid الحقيقية هنا. راجع سجل التحقق.

## قائمة الملفات
- .github/workflows/backend-local.yml
- app/src/androidTest/java/com/zeekoltd/breakthethrones/BackendSmokeRunner.kt
- app/src/main/assets/btt/strategy.js
- app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt
- backend/functions/package.json
- backend/functions/scripts/bundle-offline.cjs
- backend/functions/scripts/check-season-api40.cjs
- backend/functions/scripts/check-season40.cjs
- backend/functions/scripts/demo-season40.cjs
- backend/functions/src/activities.ts
- backend/functions/src/court.ts
- backend/functions/src/engine.ts
- backend/functions/src/integrity.ts
- backend/functions/src/protocol.ts
- backend/functions/src/realm.ts
- backend/functions/src/season.ts
- backend/functions/src/strategy.ts
- backend/scripts/check-android-bridge-report.sh
- backend/scripts/test-android-bridge-report.sh
- docs/BTT-v0.5.40-upload-AR.md
- docs/CONTINUATION-MASTER-PLAN-AR.md
- docs/GDD-v0.3-UPDATE-v0.5.40-AR.md
- docs/PRODUCTION-BRIDGE-AR.md
- docs/ROADMAP-AR.md
- docs/validation/v0.5.40-local.txt

الإجمالي: 25 ملفًا؛ 18 معدلة و7 جديدة.
