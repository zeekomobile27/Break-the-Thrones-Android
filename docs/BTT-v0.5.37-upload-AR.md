# تحديث v0.5.37 — مشاريع التحالف

حزمة غير تراكمية فوق v0.5.36. ارفع الملفات بمساراتها كما هي، مع استبدال الموجودة. لا تحذف أي ملف من مشروعك. لا تحتاج إلى Blaze.

- بناء APK المعتاد: `./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug`؛ لا تظهر واجهة مشاريع التحالف في المعاينة الحالية.
- لاختبار السيرفر: شغّل workflow `BTT Backend Deep Strategy (Local Emulator)` من Actions. لا تُنشر الوظائف إلى الإنتاج.
- محليًا من backend/functions بعد تثبيت التبعيات: `npm run build` ثم `npm run check:projects`.
- تم تنفيذ 251 نتيجة PASS محليًا. لم يتم تشغيل Firebase Emulator أو بناء APK الكامل في هذه البيئة.

## مسارات الملفات
- `.github/workflows/backend-local.yml` — معدل
- `app/src/debug/java/com/zeekoltd/breakthethrones/BackendDemoClient.kt` — معدل
- `app/src/debug/java/com/zeekoltd/breakthethrones/EmulatorStrategyGateway.kt` — معدل
- `backend/functions/package.json` — معدل
- `backend/functions/scripts/check-projects-api37.cjs` — جديد
- `backend/functions/scripts/check-projects37.cjs` — جديد
- `backend/functions/scripts/demo-projects37.cjs` — جديد
- `backend/functions/src/alliance.ts` — معدل
- `backend/functions/src/allianceProjects.ts` — جديد
- `backend/functions/src/index.ts` — معدل
- `docs/BTT-v0.5.37-upload-AR.md` — جديد
- `docs/GDD-v0.3-UPDATE-v0.5.37-AR.md` — جديد
- `docs/PRODUCTION-BRIDGE-AR.md` — معدل
- `docs/ROADMAP-AR.md` — معدل
- `docs/validation/v0.5.37-local.txt` — جديد

الإجمالي: 15 ملفًا، 7 جديدة و8 معدلة.
