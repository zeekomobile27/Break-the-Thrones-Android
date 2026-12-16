# تحديث v0.5.38 — مساعدات التحالف واستعادة العمليات

حزمة غير تراكمية فوق v0.5.37. انسخ الملفات إلى مساراتها الأصلية مع استبدال الموجود. لا تحذف أي ملف آخر.

- بناء المعاينة: `./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug`.
- شغّل مساري GitHub Actions: `BTT Backend Deep Strategy (Local Emulator)` و`BTT Android Deep Strategy (Local Emulator)` لاختبار السيرفر والجسر.
- محليًا: `npm run build` ثم `npm run check:help` من `backend/functions` بعد تثبيت التبعيات.
- 258 سطر PASS محليًا من lib نظيف، وتجميع Kotlin ببدائل الاختبار ناجح. لم يُشغل محاكي Firebase أو Android أو بناء APK أو تجميع السيرفر مع SDK الحقيقي هنا.
- لا Blaze، لا تغيير للاقتصاد أو أصول المدينة. المساعدة وسجل الاستعادة اختياريان في السيرفر والجسر التجريبيين، ولا توجد واجهة تحالف جديدة في APK المعاينة.

## مسارات الملفات
- `.github/workflows/backend-local.yml` — معدل
- `app/src/androidTest/java/com/zeekoltd/breakthethrones/BackendSmokeRunner.kt` — معدل
- `app/src/debug/java/com/zeekoltd/breakthethrones/BackendDemoClient.kt` — معدل
- `app/src/debug/java/com/zeekoltd/breakthethrones/DemoSessionJournal.kt` — جديد
- `app/src/debug/java/com/zeekoltd/breakthethrones/EmulatorStrategyGateway.kt` — معدل
- `backend/functions/package.json` — معدل
- `backend/functions/scripts/check-help-api38.cjs` — جديد
- `backend/functions/scripts/check-help38.cjs` — جديد
- `backend/functions/scripts/demo-help38.cjs` — جديد
- `backend/functions/src/allianceHelp.ts` — جديد
- `backend/functions/src/index.ts` — معدل
- `backend/scripts/check-android-bridge-report.sh` — معدل
- `backend/scripts/test-android-bridge-report.sh` — معدل
- `docs/BTT-v0.5.38-upload-AR.md` — جديد
- `docs/GDD-v0.3-UPDATE-v0.5.38-AR.md` — جديد
- `docs/PRODUCTION-BRIDGE-AR.md` — معدل
- `docs/ROADMAP-AR.md` — معدل
- `docs/validation/v0.5.38-local.txt` — جديد

الإجمالي: 18 ملفًا؛ 8 جديدة و10 معدلة.
