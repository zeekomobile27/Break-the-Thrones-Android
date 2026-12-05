# جاهزية الإصدار — الحالة الحالية

**الحالة العامة: غير جاهز للنشر.** أضيف مسار بناء Production APK + AAB موقع، وAPK تكامل منفصل، مع بوابات أسرار وفحوص توقيع وbundletool وELF/16KB. لا يوجد APK/AAB جديد ولم يُشغّل التطبيق على جهاز.

| البوابة | الحالة | الدليل أو العائق |
|---|---|---|
| هوية الحزمة | SOURCE_PRESERVED | `com.zeekoltd.breakthethrones` محفوظة. |
| JDK كامل / Gradle | BLOCKED_BY_ENVIRONMENT | تم تشغيل Wrapper من التوزيعة المخزنة؛ المهام تحتاج JDK كاملًا (`javac/jlink` مفقودان). بعد ضبط SDK توقف offline عند اعتماديات غير مخزنة. |
| Lint/Unit/APK/AAB | NOT_BUILT | Gradle tasks فشلت قبل الترجمة؛ لا APK/AAB. اختبارات Kotlin الجديدة لم تُشغّل. |
| Firebase Auth UI | IMPLEMENTED_NOT_ANDROID_TESTED | `AccountActivity.kt`, `FirebaseRepositories.kt`; Cloud Test يتطلب `CLOUD_TEST_FIREBASE_JSON_BASE64` وتسجيل app `.cloudtest` وSHA. |
| GameState cloud save | IMPLEMENTED_NOT_ROUNDTRIP_TESTED | `GameState.kt`, `data/GameSnapshotStore.kt`; لم يثبت اختبار كل حقول اللعبة أو تعارض جهازين. |
| Firestore Rules | EMULATOR_TESTED | اختبار القواعد 1/1 ناجح؛ Spark لا يثبت نزاهة رصيد عميل. |
| وظائف Blaze المستقبلية | DOMAIN_TESTED / EMULATOR_BLOCKED | 3 اختبارات domain ناجحة؛ Runtime حمّل تعريفات الدوال لكنه تعذر بفتح Unix socket (`EPERM`)؛ لا نشر ولا فوترة. |
| الملفات العامة | PARTIAL | تنفيذ قائمة محدودة/صفحات وصور جاهزة؛ لم تختبر ضد مشروع حقيقي ولا تثبت وجود مستخدمين. |
| مستوى اللعب الفردي | SIMULATION | الواجهات تسمي المحاكاة؛ نتائج PvP الموثوقة غير مفعلة. |
| LevelPlay | SOURCE_UPDATED_NOT_DEVICE_TESTED | لا preload، tap-to-load، مهلة تهيئة معزولة ومحاكاة Demo Debug اختيارية؛ لا جهاز/حساب اختبار. |
| الأطالس | STATIC_VALIDATION_PASS | 24 إطارًا من 6 أطالس اجتازت فحص المصدر. |
| GitHub Actions | STATIC_VALIDATED | خمسة اختيارات؛ Production Release APK + AAB وProduction Integration APK يعملان فقط بالاختيار الصريح. لم يُشغّل Workflow على GitHub بعد. |
| العالم/الساحة/الزينات والفن | PARTIAL | محرك المدينة السابق مستمر؛ الساحة/المسيرات/العمارة البديلة وإعادة التصميم الشامل غير مكتملة. |
| اللغات وEdge-to-Edge | PARTIAL / NOT_DEVICE_TESTED | لا تدقيق أو اختبار شامل لكل Activity وحالة نافذة. |
| R8/16KB/64-bit | NOT_RUN | يلزم بناء APK/AAB جديد أولًا. |
| Google Play | NEEDS_OWNER_REVIEW | بيانات وسياسات وحساب المالك مطلوبة؛ لا ضمان قبول. |
| ZIP المصدر | SOURCE_ONLY | لا توجد حزمة جديدة موقعة؛ يجب إدخال إعدادات المالك وتشغيل GitHub Actions. |

التفاصيل والاختبارات التي تمت فعلًا في [FINAL_IMPLEMENTATION_STATUS_AR.md](FINAL_IMPLEMENTATION_STATUS_AR.md). لا تستخدم تقارير المرحلة الثانية أو الثالثة أو الرابعة كدليل بناء لهذه النسخة.
