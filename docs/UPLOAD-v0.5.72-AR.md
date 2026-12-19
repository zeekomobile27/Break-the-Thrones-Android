# رفع 0.5.72
1. الأساس 0.5.71 كاملة. فك الحزمة وانقل الملفات الجديدة والمعدلة إلى مساراتها في جذر مشروع GitHub. لا تحذف بقية المشروع.
2. شغّل BTT Backend Deep Strategy. أصبح check:operations يشمل سلسلة الاختبارات السابقة والجديدة. أضيف demo:operations إلى مرحلة Firebase المعزولة الموجودة أصلًا، لا محاكي Android جديد.
3. يمكن بناء BTT Installable Offline Strategy APK إذا أردت اختبار الواجهة؛ في مجلس التدريب > المناسبات الملكية > الجدول يظهر تاريخ التغطية عند وجود تقويم منشور. الجدول الافتراضي لا يحتاج هذا السطر. لا صلاحيات إدارية داخل التطبيق.
4. أدوات الخادم المحلي (بعد البناء، في backend/functions) — لا تنشر أو تتصل بمشروع حقيقي:
   - npm run admin:operations -- health
   - npm run admin:operations -- tick 4 8
   - npm run admin:operations -- serve 5000
   - npm run admin:operations -- calendar-draft demo-realm-1 calendar-review-72-001 0 future.json
   - npm run admin:operations -- calendar-approve demo-realm-1 calendar-review-72-001
   - npm run admin:operations -- calendar-inspect demo-realm-1 calendar-review-72-001
   الأدوات تتطلب GCLOUD_PROJECT=demo-break-the-thrones وFUNCTIONS_EMULATOR=true وFIRESTORE_EMULATOR_HOST=127.0.0.1:8080 وFIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099. أدوار المحتوى في BTT_DEMO_CONTENT_ROLES (JSON يربط أسماء مشرفين محليين بدور ISSUER أو REVIEWER أو AUDITOR)، وهوية المشرف المحلي في BTT_DEMO_CONTENT_ACTOR. غيّر المراجعة 0 إلى المراجعة النشطة عند وجود تقويم سابق. لا تستخدم حساب اللعبة. الأداة القديمة set-royal-calendar46 لا تقبل الكتابة بعد الآن.
5. future.json مصفوفة مرتبة من {template,startAtMs,endAtMs} فقط، بتوقيت Unix milliseconds. اختر مواعيد بعد أكثر من 24 ساعة لتظل قابلة للمراجعة، دون تداخل أو مساس بالأحداث المحمية، ومدد 24 ساعة إلى 7 أيام. مثال القوالب: HARVEST_FAIR_V1 وBUILDERS_CONGRESS_V1 وSCHOLARS_FORUM_V1. لا تعني أدوار البيئة مصادقة مشرف إنتاجية.
6. أوقف serve عبر Ctrl+C؛ ينتظر إنهاء الدورة الحالية. عند تعطل العملية يُستعاد الحجز بعد انتهائه. راجع وثيقة التصميم وسجل validation/v0.5.72-local.txt. لا APK داخل ZIP، ولا نشر أو تشغيل سحابي حقيقي لهذه الدفعة.
