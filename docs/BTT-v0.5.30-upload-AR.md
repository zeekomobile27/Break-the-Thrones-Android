# رفع v0.5.30 — الأبطال والمعدات والزينات

حزمة غير تراكمية فوق v0.5.29. ارفع محتويات المجلدات إلى المسارات نفسها في جذر GitHub مع الاستبدال. لا تحذف الملفات الأخرى ولا ترفع `lib` أو `node_modules`. لا تغييرات في صور اللعبة أو إعدادات Gradle أو Firebase.

## التحقق بعد الرفع

- من مشروع Android: `./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug`
- اختبارات المحرك من `backend/functions`: `npm run check:character` بعد توفر TypeScript. يعيد توليد محرك المعاينة JavaScript من المصدر.
- افتح بطلًا غير مجند من الأبطال المتقدمين، افحص شرط القلعة والمملكة والشظايا. ارفع نجم بطل بعد تحقق شروطه، وافحص سقف مستواه. جرّب صناعة المعدات والصقل والزينات المملوكة وغير المملوكة. افحص الأوسمة من نافذتي البطلين 9 و10، ثم حفظ الحساب وإعادة فتحه. لا تستبدل حفظك الحقيقي ببيانات اختبارية.

الاختبارات البرمجية المحلية: 157 نتيجة PASS منها 14 مجموعة جديدة. فحص صياغة Kotlin: صفر أخطاء. لم يتوفر Android SDK لبناء APK كامل أو فحص الواجهة على الهاتف. التوازن الاقتصادي للإنجازات الجديدة لم يُختبر بلعب طويل طبيعي. لا تفعيل للسيرفر المشترك أو الدفع.

## الملفات
- `app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt`
- `app/src/main/assets/btt/strategy.js`
- `backend/functions/src/characterProgress.ts`
- `backend/functions/src/strategy.ts`
- `backend/functions/src/engine.ts`
- `backend/functions/src/decoration.ts`
- `backend/functions/src/realm.ts`
- `backend/functions/scripts/bundle-offline.cjs`
- `backend/functions/scripts/check-character30.cjs`
- `backend/functions/package.json`
- `docs/GDD-v0.3-UPDATE-v0.5.30-AR.md`
- `docs/ROADMAP-AR.md`
- `docs/validation/v0.5.30-local.txt`
- `docs/BTT-v0.5.30-upload-AR.md`
