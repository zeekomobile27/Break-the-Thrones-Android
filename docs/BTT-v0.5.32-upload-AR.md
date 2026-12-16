# حزمة v0.5.32 — المملكة المشتركة

ترفع فوق v0.5.31 فقط. فك الضغط وانسخ محتوياتها إلى جذر GitHub مع استبدال الملفات الموجودة. لا حذف ولا تفعيل Blaze.

عدد الملفات: 24.

## مسارات الملفات

- `.github/workflows/backend-local.yml`
- `app/src/androidTest/java/com/zeekoltd/breakthethrones/BackendSmokeRunner.kt`
- `app/src/debug/java/com/zeekoltd/breakthethrones/BackendDemoClient.kt`
- `app/src/debug/java/com/zeekoltd/breakthethrones/EmulatorStrategyGateway.kt`
- `app/src/main/assets/btt/strategy.js`
- `app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt`
- `backend/functions/package.json`
- `backend/functions/scripts/bundle-offline.cjs`
- `backend/functions/scripts/check-shared-api32.cjs`
- `backend/functions/scripts/check-shared-realm32.cjs`
- `backend/functions/scripts/demo-shared-realm32.cjs`
- `backend/functions/src/characterProgress.ts`
- `backend/functions/src/charters.ts`
- `backend/functions/src/engine.ts`
- `backend/functions/src/heritage.ts`
- `backend/functions/src/index.ts`
- `backend/functions/src/protocol.ts`
- `backend/functions/src/realm.ts`
- `backend/functions/src/sharedRealm.ts`
- `docs/BTT-v0.5.32-upload-AR.md`
- `docs/GDD-v0.3-UPDATE-v0.5.32-AR.md`
- `docs/PRODUCTION-BRIDGE-AR.md`
- `docs/ROADMAP-AR.md`
- `docs/validation/v0.5.32-local.txt`

## الاختبارات

لبناء المعاينة: `./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug`

لفحص المحرك: من backend/functions بعد تثبيت الاعتمادات `npm run check:shared-realm`.

لتجربة Firebase دون نشر أو Blaze: شغّل GitHub Actions: BTT Backend Deep Strategy (Local Emulator).

التحقق المحلي: 184 سطر PASS (183 من سلسلة المحرك والكتالوج + اختبار واحد لمعالجات API ببديل ذاكرة)، وفحص صياغة 4 ملفات Kotlin. لا بناء APK أو Firebase Emulator فعلي. المحول الجديد debug فقط، ولم يُربط MainActivity.

راجع وثيقة التحديث وتقرير الاختبارات.
