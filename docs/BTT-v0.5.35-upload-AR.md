# رفع v0.5.35 — فوق v0.5.34 فقط

فك ضغط الحزمة في جذر المشروع واستبدل الملفات المطابقة؛ لا تحذف أي ملف. المسارات داخل ZIP هي مسارات المشروع. ملفات التطبيق والصور لم تتغير. لا تحتاج إلى Blaze.

## مسارات الكود وCI
- `.github/workflows/backend-local.yml`
- `backend/functions/package.json`
- `backend/functions/src/index.ts`
- `backend/functions/src/palace.ts`
- `backend/functions/scripts/check-cutoff35.cjs` (جديد)
- `backend/functions/scripts/check-cutoff-api35.cjs` (جديد)
- `backend/functions/scripts/demo-palace33.cjs`

## مسارات الوثائق
- `docs/GDD-v0.3-UPDATE-v0.5.35-AR.md`
- `docs/ROADMAP-AR.md`
- `docs/PRODUCTION-BRIDGE-AR.md`
- `docs/validation/v0.5.35-local.txt`
- `docs/BTT-v0.5.35-upload-AR.md`

## الاختبار
من Actions شغل BTT Backend Deep Strategy (Local Emulator). يتضمن بناء TypeScript الكامل وفحص المحرك واختبارات المعالجات بمحاكي ذاكرة، ثم اختبار اتصال بمحاكي Firebase. محليًا تم تنفيذ `cd backend/functions && npm run check:cutoff` بنجاح (238 سطر PASS، منها 12 جديدًا). تجميع المصدر الأساسي نجح؛ لم يجر بناء SDK الكامل أو تشغيل محاكي Firebase الحقيقي هنا، والاختبار الزمني للنتائج يستخدم ساعة اختبار داخل محاكي المعاملات في الذاكرة. لم يتغير محرك Android المضمن على مستوى البايتات. لا تتوقع شاشة جديدة أو اختلافًا في APK المعاينة بسبب هذه الحزمة. لا تنشر النسخة قبل اختبارات الإنتاج.
