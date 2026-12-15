# v0.5.29 — شروط القلعة والحزم وT10
حزمة غير تراكمية، فوق v0.5.28 المثبت. ارفع الملفات إلى المسارات الأصلية مع الاستبدال؛ لا تحذف ملفات سابقة.

## المسارات
- `app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt`
- `app/src/main/assets/btt/strategy.js`
- `backend/functions/src/engine.ts`
- `backend/functions/src/strategy.ts`
- `backend/functions/src/realm.ts`
- `backend/functions/src/heritage.ts`
- `backend/functions/scripts/check-strategy.cjs`
- `backend/functions/scripts/check-development.cjs`
- `backend/functions/scripts/check-realm.cjs`
- `backend/functions/scripts/audit-realm-economy.cjs`
- `backend/functions/scripts/check-progression29.cjs`
- `backend/functions/scripts/simulate-progression29.cjs`
- `backend/functions/package.json`
- `docs/GDD-v0.3-UPDATE-v0.5.29-AR.md`
- `docs/ROADMAP-AR.md`
- `docs/validation/v0.5.29-local.txt`

## الاختبار
- `./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug`
- `cd backend/functions && npm run check:progression`
- `cd backend/functions && npm run simulate:progression`
- افحص القلعة مستويات 3 و4 و5، ودرجات الجنود عند 28 و30 وحزم 9/10. تحقق من شروط الحزم والأبحاث والعجز والتخزين بعد اكتمال المؤقت.

## حدود الفحص
143 فحصًا يحمل PASS في سجل المحرك، وصياغة Kotlin بلا أخطاء. لم يُبنَ APK الكامل أو يُختبر الهاتف أو Firebase في البيئة الحالية؛ المنظومة محلية، وأرقام الاقتصاد تجريبية. المحاكاة لا تشمل اللعب الكامل. لا تغيير للصور أو الإعلانات أو Gradle.
