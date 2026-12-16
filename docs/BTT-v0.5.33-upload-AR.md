# v0.5.33 — دورة القصر والحكم التجريبية

حزمة غير تراكمية فوق v0.5.32 فقط. انسخ الملفات إلى جذر المشروع مع الاستبدال. لا حذف ولا تفعيل Blaze.

عدد الملفات: 15 (7 جديدة و8 معدلة).

## المسارات

- `.github/workflows/backend-local.yml` — معدل
- `app/src/androidTest/java/com/zeekoltd/breakthethrones/BackendSmokeRunner.kt` — معدل
- `app/src/debug/java/com/zeekoltd/breakthethrones/BackendDemoClient.kt` — معدل
- `app/src/debug/java/com/zeekoltd/breakthethrones/EmulatorStrategyGateway.kt` — معدل
- `backend/functions/package.json` — معدل
- `backend/functions/src/index.ts` — معدل
- `backend/functions/src/palace.ts` — جديد
- `backend/functions/scripts/check-palace33.cjs` — جديد
- `backend/functions/scripts/check-palace-api33.cjs` — جديد
- `backend/functions/scripts/demo-palace33.cjs` — جديد
- `docs/GDD-v0.3-UPDATE-v0.5.33-AR.md` — جديد
- `docs/ROADMAP-AR.md` — معدل
- `docs/PRODUCTION-BRIDGE-AR.md` — معدل
- `docs/validation/v0.5.33-local.txt` — جديد
- `docs/BTT-v0.5.33-upload-AR.md` — جديد

## الاختبار

- بناء المعاينة كما سبق: `./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug`
- من backend/functions بعد تثبيت الاعتمادات: `npm run check:palace`
- GitHub Actions: BTT Backend Deep Strategy (Local Emulator)، يتضمن `demo:palace`.
- 201 سطر PASS محليًا (184 من السلسلة السابقة و17 جديدًا). فحص SDK الكامل وFirebase Emulator وAPK لم ينفذ هنا.
- لا تغيير لمحرك Android المضمن أو الأصول أو الاقتصاد. القصر الجديد على محاكي السيرفر؛ لا تظهر شاشة جديدة في APK المعاينة، ومحولات Android debug غير مربوطة بالواجهة. المنافسة الحالية إنجازات وليست حصارًا أو حكمًا إنتاجيًا.
