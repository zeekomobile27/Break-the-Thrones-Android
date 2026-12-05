# Firebase schema والحالة الفعلية

## إعداد المشروع

- يظل Firebase Spark هو الهدف، دون تفعيل الفوترة أو نشر Cloud Functions.
- `cloudTest` معرفه `com.zeekoltd.breakthethrones.cloudtest` ويحتاج Android App منفصلًا في Firebase وملف `app/src/cloudTest/google-services.json` وقت البناء.
- Production يستخدم الحزمة `com.zeekoltd.breakthethrones` وملف إعداد مستقل `app/src/production/google-services.json`.
- لا توجد بيانات اعتماد حقيقية ضمن المستودع. أدلة الإعداد: `FIREBASE_SETUP_AR.md`.

## مجموعات Firestore

| المسار | الحقول والقيود | الصلاحيات / الغرض |
|---|---|---|
| `gameSnapshots/{uid}` | `schemaVersion=2`, `revision`, `codec=gzip+base64-v1`, `payload` (gzip JSON بحد 850,000 حرف), `trust=client_noncompetitive`, `updatedAt` | قراءة/إنشاء/تحديث/حذف للمالك فقط؛ التحديث يتطلب revision متتابعًا. `payload` لا يُبحث فيه وتُعطل فهرسته المفردة. كل المحتوى كتبه العميل ولا يثبت مشروعية رصيد أو نتيجة. |
| `playerSaves/{uid}` | الشكل القديم محدود: موارد/مستوى/tutorial/revision | مسار ترحيل/حذف قديم؛ لا يعتمد عليه كالمخزن الأساسي بعد الترحيل. الوصول للمالك فقط. |
| `publicProfiles/{uid}` | `schemaVersion`, اسم نظام `Ruler-xxxxxx`, avatar ID من قائمة داخل التطبيق، `updatedAt` | القراءة للمستخدمين المسجلين؛ الكاتب يحدّث ملفه فقط. لا تُعرض الأرصدة أو معلومات الحساب الخاصة. |
| `playerAvatars/{uid}` | `mimeType=image/webp`, `base64`, `updatedAt`، حد قاعدة البيانات 32,768 حرفًا، فهرسة Base64 معطلة | خاص بالمالك. الواجهة العامة للصور المخصصة غير مفعلة حتى وجود الإشراف/الإبلاغ والحظر. لا يستخدم Firebase Storage. |
| `matches`, `leaderboards`, `rewardClaims` | لا توجد كتابة من العميل | القراءة والكتابة ممنوعة؛ نتائج PvP وترتيب/مكافآت موثوقة ليست متاحة في Spark client-only. |

مخزن اللقطة يضغط JSON بـGZIP ثم Base64 مع حد 2 MiB قبل الضغط، وحد 850,000 حرفًا بعده. `GameSnapshotStore` يقرأ من `Source.SERVER` ويكتب باستخدام transaction وrevision متوقعة. `GameSnapshotSync` يجمع الدفعات لنحو 600ms، يقيس عمليات القراءة/الكتابة، يعزل الجلسات حسب UID، ولا يرسل إطارات حركة أو تحديثات المؤقت كل ثانية. Firestore persistent cache معطل في التطبيق.

اللقطة الحالية تجمع مفاتيح الحفظ المعروفة من `GameState.saveGameData`; وجود serializer لا يثبت اكتمال مطابقة كل حقول اللعبة أو نجاح استعادتها. أضيفت اختبارات codec، لكن Android Gradle لم يشغّلها. يجب إجراء round-trip ومقارنة كل مفاتيح الحفظ على جهاز/CI قبل نقل بيانات حسابات حقيقية.

## قواعد الأمان وApp Check

`firestore.rules` تمنع الوصول لحساب غير المالك، حقول snapshot الإضافية، المراجعات غير المتتابعة، المحتوى العام غير المتوافق، وكل الكتابات التنافسية من العميل. حدود الأرقام ليست إثباتًا لنزاهة الاقتصاد. اختبار Firestore Rules Emulator الحالي اجتاز 1/1. إعداد App Check في Cloud Test يستخدم Debug provider ويتطلب تسجيل token، بينما Production يستخدم Play Integrity. لا تفعّل Debug provider في Production.

## بيانات اللاعبين والصور

PlayerDirectoryRepository يقرأ ملفات عامة محدودة على صفحات، وواجهة الساحة توضح أن المنافسة محاكاة فردية. صورة avatar داخل التطبيق تحفظ كمعرف فقط. مخزن صورة WebP/Base64 الخاص موجود كطبقة بيانات مقيدة، لكن اختيار Photo Picker والضغط والنشر العام والإشراف ليست مفعلة في واجهة Production. لا تصف هذا كميزة صور عامة مكتملة.

## مسار Blaze مستقبلًا

`functions/src/domain/reward.ts` منطق domain اختُبر محليًا و`functions/src/index.ts` يعتمد سجل عمليات موثوقًا يكتبه الخادم. لا تُقبل مطالبات من العميل كمصدر حقيقة. اختبارات TypeScript 3/3 نجحت؛ Emulator الكامل لم يُثبت في هذه البيئة. خطة الترحيل في `SPARK_TO_BLAZE_AR.md`. لا نشر ولا فوترة.
