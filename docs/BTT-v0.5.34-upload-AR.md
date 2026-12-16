# مسارات رفع v0.5.34 — سلامة الحسابات والمعاملات

هذه حزمة تحديث غير تراكمية فوق v0.5.33. انسخ الملفات إلى المسارات نفسها واستبدل الموجودة. لا تحذف ملفات أخرى. لا تغير إعدادات Firebase ولا تنشر الآن.

## طريقة التجربة
1. من Actions شغّل BTT Backend Deep Strategy (Local Emulator). يشغّل الاختبارات المتراكمة والاختبارات الجديدة ثم Firebase Emulator مع حسابات معزولة. يجب مراجعة أي فشل.
2. شغّل BTT Android Deep Strategy (Local Emulator) لتجربة الاتصال. نجاحه لا يثبت نجاح واجهة المدينة أو الإنتاج.
3. شغّل BTT Installable Offline Strategy APK لبناء نسخة الهاتف المعتادة. جرّب الوظائف. لا تغيير مطلوب في حساب Firebase أو Blaze.

## حدود التحقق
محليًا: 226 سطر PASS في سجل الفحوص البرمجية (ليست 226 اختبارات جهاز أو اختبارات مستقلة بالضرورة)، منها 24 مجموعة integrity وفحص المعالجات الجديد. نجحت فحوص محلل تقرير Android على ملفات اختبارية. Firebase Emulator وAPK لم يشغلا هنا. لا ضمان خلو الأخطاء؛ احتلال القصر والدمج الإنتاجي واختبار واجهة المدينة لا تزال متبقية. الحزمة لا تعدل الأسعار أو الصور.

## الملفات
- `.github/workflows/backend-local.yml` — معدل
- `.github/workflows/android-backend-local.yml` — معدل
- `backend/functions/package.json` — معدل
- `backend/functions/src/index.ts` — معدل
- `backend/functions/src/engine.ts` — معدل
- `backend/functions/src/integrity.ts` — جديد
- `backend/functions/scripts/check-integrity34.cjs` — جديد
- `backend/functions/scripts/check-reliability-api34.cjs` — جديد
- `backend/functions/scripts/demo-reliability34.cjs` — جديد
- `backend/scripts/android-smoke.sh` — معدل
- `backend/scripts/check-android-bridge-report.sh` — جديد
- `backend/scripts/test-android-bridge-report.sh` — جديد
- `app/src/main/assets/btt/strategy.js` — معدل
- `docs/GDD-v0.3-UPDATE-v0.5.34-AR.md` — جديد
- `docs/ROADMAP-AR.md` — معدل
- `docs/PRODUCTION-BRIDGE-AR.md` — معدل
- `docs/validation/v0.5.34-local.txt` — جديد
- `docs/BTT-v0.5.34-upload-AR.md` — جديد
