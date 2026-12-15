# BTT v0.5.28 — حزم وتقدم المملكة

تحديث غير تراكمي فوق v0.5.27 المصحح. لا تحذف الملفات السابقة.

## ملفات الرفع
- `app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt` — معدل
- `app/src/main/assets/btt/strategy.js` — معدل
- `backend/functions/src/engine.ts` — معدل
- `backend/functions/src/strategy.ts` — معدل
- `backend/functions/src/realm.ts` — جديد
- `backend/functions/scripts/bundle-offline.cjs` — معدل
- `backend/functions/scripts/check-realm.cjs` — جديد
- `backend/functions/scripts/audit-realm-economy.cjs` — جديد
- `backend/functions/package.json` — معدل
- `docs/GDD-v0.3-ADDENDUM-AR.md` — جديد
- `docs/Break-the-Thrones-GDD-v0.3-AR.docx` — جديد
- `docs/ROADMAP-AR.md` — معدل
- `docs/validation/v0.5.28-local.txt` — جديد

## التجربة
1. ارفع الملفات إلى مساراتها الأصلية.
2. نفذ `./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug`.
3. افتح المعسكر، واختبر الترقية من درجة أقل إلى أعلى درجة مفتوحة. افتح مجلس المملكة ثم مستوى المملكة والحزم.
4. على حساب اختبار متقدم: افحص شروط حزم القلعة والمباني، والموارد والمدة وحالة الإلغاء والتسريع.
5. اختبار المحرك محليًا: `cd backend/functions && npm run check:realm`.

## الحدود
المملكة المعروضة محاكاة مساهمة شخصية، ليست سيرفرًا جماعيًا. القصر جدول أسبوعي محلي فقط؛ لا نتيجة حكم فعلية. بقية البوابات أهداف مخططة. T11–T20 ومشتريات الإنتاج غير مفعلة. لا Blaze، لا تغييرات على الصور أو الإعلانات أو إعدادات البناء. الفحص البرمجي لا يغني عن بناء APK على GitHub واختبار الهاتف. التدقيق المالي لا يمثل زمن اللعب الطبيعي.
