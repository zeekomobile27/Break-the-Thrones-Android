# خطة تشغيل النسخة المتصلة — 0.5.113
## 1. حدود المعرفة الحالية
من ملف Firebase الموجود محليًا: project ID = break-the-thrones؛ project number = 695103021887؛ Android app ID = 1:695103021887:android:b0395c33bde3d222f9e98a؛ package = com.zeekoltd.breakthethrones. رابط Realtime Database في europe-west1 ولا يثبت موقع Firestore. Cloud Functions الموجودة تستخدم us-central1. يلزم تحقق المالك من موقع Firestore الفعلي في Firebase Console → Firestore Database → Database location، ومن منطقة الوظائف في Cloud Console. لا ننقل قاعدة قائمة ولا ننشئ قاعدة جديدة عشوائيًا.
الخطة المرفقة تقول إن Blaze ظاهر والتفويض Mandate pending والرصيد غير مؤكد. لا يوجد إذن بإنشاء فوترة لمشروع آخر أو نشر مدفوع بعد. لا يُستخدم مشروع الإنتاج الحالي كاختبار. لا نطلب مفاتيح التوقيع أو بيانات الدخول.

## 2. ما يمكن فعله الآن دون نشر
1. ارفع جميع الملفات المعدلة في الحزمة على أساس 112، ولا تغيّر أسرار التوقيع.
2. شغّل BTT Backend Deep Strategy (Local Emulator) على GitHub وراجع كل خطوة بما فيها emulators:exec. الاختبار المحلي الذي اجتاز ليس بديلًا عن هذا.
3. تحقّق من Billing → Payments overview وCredits ووسيلة الدفع وMandate، وأرسل فقط حالة الموافقة وأرقام الميزانية التي توافق عليها، لا بيانات البطاقة.
4. بعد موافقتك الصريحة على تكلفة Stage وحدودها، نستخدم مشروعًا منفصلًا يبدأ ID بـ btt-stage- (حتى 30 حرفًا). لا تستخدم ID الإنتاج أو مشروع Setat. لإنشاء Stage من Firebase Console، Add project ثم ربط حساب فوترة الشركة بعد الموافقة فقط. حدد موقع Firestore بناءً على الموقع المطلوب وتكاليف ومناطق خدمات المشروع؛ موقع قاعدة Firestore لا يتغير بحرية بعد الإنشاء. راجع القاعدة الموجودة أولًا.
5. أنشئ Budget alerts بمبالغ توافق عليها في Google Cloud Billing مع تنبيهات 50/90/100% مثلًا حسب ميزانيتك. التنبيهات ليست سقفًا تلقائيًا للإنفاق. لا تفعّل Scheduler دائمًا قبل حساب التكاليف. وظائف Stage maxInstances=2 وallowlist 20 مستخدمًا؛ معدل 150 قراءة و45 كتابة/دقيقة للحساب، لكنه ليس سقف تكلفة إجماليًا.

## 3. التسجيل الحقيقي وعزل الهوية
- في مشروع Stage فقط: Project settings → Your apps → Android. سجّل com.zeekoltd.breakthethrones.stagepreview.
- أضف بصمة SHA-1/SHA-256 الصحيحة لشهادة المالك إن احتاجها مزود تسجيل الدخول. إصدارات Stage الموقعة الآن تستخدم مفتاح المالك نفسه، ولا تحتاج إنشاء مفتاح. لا تغير package الإنتاج.
- Authentication → Sign-in method → Email/Password. شاشة Stage الحالية تدعم الدخول بالبريد وكلمة المرور؛ Google provider ليس موصلًا بتلك الشاشة بعد. استخدم حسابين مخصصين للاختبار لا حسابات الإنتاج. يجب أن يكون البريد verified فعليًا قبل السماح به. يمكن لمسؤول موثوق إنشاء الحسابات في Authentication أو إرسال رابط تحقق عبر أداة حسابات خاصة معتمدة. لا تجعل كل الحسابات verified تلقائيًا.
- انسخ ملف google-services.json الخاص بـ Stage إلى app/btt-stage-google-services.json محليًا. لا ترفع الملف أو قيم البيئة إلى Git. في GitHub Settings → Secrets and variables → Actions: أضف Variable باسم BTT_STAGE_PROJECT مع ID الحقيقي، وSecret باسم BTT_STAGE_GOOGLE_SERVICES_JSON يحتوي JSON الخاص بـ Stage. هذه قيمة إعداد إضافية وليست مفتاح توقيع. لا تضف أسرار توقيع جديدة: KEYSTORE_BASE64 وKEYSTORE_PASSWORD وKEY_ALIAS وKEY_PASSWORD الحالية فقط؛ إذا كان BTT_PRODUCTION_CERT_SHA256 موجودًا سيُتحقق منه.
- Actions → BTT Connected Stage Release APK / AAB → Run workflow → confirm_project = ID Stage نفسه. ينتج ملفات Stage فقط بعد نجاح التجميع والفحوص. لا عمليات نشر من هذا workflow.

## 4. التشغيل المحدود بعد إذن المالك بالفوترة والنشر فقط
استخدم محطة عمل المالك ومسار repo، Firebase CLI الرسمي وتسجيل دخول الشركة. لا تستخدم أوامر مع مشروع الإنتاج. أوامر الاستعداد:
```sh
export BTT_STAGE_PROJECT='ضع-ID-Stage-الحقيقي-هنا'
# BTT_STAGE_UIDS قيمة بيئة خاصة: JSON يحتوي UID لحسابين موثّقين ومصرّح بهما (2–20)
python3 backend/scripts/stage-preflight.py --project "$BTT_STAGE_PROJECT"
npm --prefix backend/functions install --no-audit --no-fund
npm --prefix backend/functions run build
```
تحضير claims عبر أداة مالك منفصلة: استخدم Application Default Credentials لحساب الشركة صاحب صلاحية Firebase Auth في Stage فقط (مثل gcloud auth application-default login في بيئة المالك).
```sh
node backend/functions/scripts/stage-approve-accounts.cjs "$BTT_STAGE_PROJECT"
# بعد التأكد من نتيجة فحص الحسابين، ومن صلاحية المشروع وإذن المالك:
node backend/functions/scripts/stage-approve-accounts.cjs "$BTT_STAGE_PROJECT" --apply
```
تهيئة بيئة الخادم دون نشر (رفض أي إعادة كتابة لملف بيئة موجود):
```sh
python3 backend/scripts/stage-preflight.py --project "$BTT_STAGE_PROJECT" --prepare-server --confirm-project "$BTT_STAGE_PROJECT"
```
تنتج backend/functions/.env.<STAGE_PROJECT> محليًا. هذه المرحلة لا تنشر. يبقى BTT_STAGE_SCHEDULER_ENABLED=false افتراضيًا. إذا وافقت صراحةً على تشغيل الجدولة الدورية من البداية استخدم --enable-scheduler في أمر إنشاء الملف الأول؛ في حال وجود ملف سابق لا تستبدله تلقائيًا، راجع التغيير وعطّل أي جدولة غير مقصودة.
قاعدة Firestore Stage: backend/firestore.rules ترفض مباشرة أي قراءة أو كتابة من العميل، والوصول عبر وظائف المصادقة فقط. الفهرس الافتراضي في backend/firestore.indexes.json لا يعطل فهارس قواعد بيانات أخرى؛ لا تستخدم هذا الإعداد على مشروع لديه فهارس إنتاج، ولا توافق على حذف فهارس قائمة دون مراجعة. إذا ظهر طلب فهرس مركب في Stage، سجّل الاستعلام وأنشئ الفهرس اللازم فقط.
بعد مراجعة Stage في Console والتحقق من الهوية وموقع القاعدة والفوترة والميزانية، وبإذن المالك:
```sh
cd backend
npx --yes firebase-tools@15.39.0 deploy --project "$BTT_STAGE_PROJECT" --only firestore:rules,firestore:indexes,functions
```
المرجع الرسمي: https://firebase.google.com/docs/functions/config-env و https://firebase.google.com/docs/firestore/security/get-started . لا تنشر لأي Project آخر. اتبع سجل فحص الخلفية في GitHub قبل النشر. لا تفعّل Cloud Tasks أو FCM أو App Check الإجباري الآن على حساب المالك بلا مراجعة.

## 5. قبول الاختبار المتصل
- ثبّت APK Stage Release موقّع على هاتفين. سجّل الدخول بالحسابين المختلفين (أعد الدخول بعد إضافة claim). افحص جلسة صحيحة، حالة خادم واضحة، مدينتين في المملكة نفسها وإحداثيات مختلفة، وقت سيرفر، الموارد والجيش.
- اختبار قراءة HTTPS اختياري لمطور المالك فقط: بعد توفير ID tokens حديثة خاصة بالحسابين في BTT_STAGE_TOKEN_A وBTT_STAGE_TOKEN_B محليًا، لا في المحادثة أو GitHub، نفذ:
```sh
node backend/functions/scripts/stage-smoke113.cjs "$BTT_STAGE_PROJECT" --verify
```
هذا يستهلك طلبات سحابية ويختبر عقد الاتصال ورفض قراءة بيانات الحساب الآخر مباشرة؛ لم يُنفّذ على خادم حقيقي هنا. --exercise بدل --verify ينشئ/يغيّر تقدم حسابين جديدين مخصصين لاختبار اللعب؛ لا يشغّل تلقائيًا ولا يعيد ضبط الحسابات. استخدمه فقط بإذن.
- اختبر تطوير القلعة والتدريب وتكرار الإرسال/فقد الشبكة وتبديل الحساب. تأكد من عدم دفع مرتين، وعدم إنجاز عمل محليًا، وعدم اختلاط حسابين. اجعل الهاتفين مغلقين حتى موعد انتهاء العمل، ثم تحقّق من سجلات الخادم ومن رجوع الجيش والموارد. اختبار التسوية بدون جهاز يتطلب تشغيل الجدولة المصرح بها، وإلا نختبر الاسترجاع عند المزامنة فقط.
- حزمة Stage لا تُرفع في صفحة إنتاج حزمة com.zeekoltd.breakthethrones. بعد اجتياز منظومة الاختبار، يبقى نقل/فصل الشاشات المتصلة إلى مسار الإنتاج الأصلي ومراجعة بياناته تحت حماية منفصلة. لا إصدار عام الآن.

## 6. تدقيق الخطة الجديدة — حالة فعلية وليست إعلان اكتمال
| النظام | ما هو موجود ومختبر محليًا | الناقص قبل الاعتماد النهائي |
|---|---|---|
| مصادقة وAuthority | StageAccess/StageCallableTransport، UID وclaim وقفل البيئة؛ إعداد Release وفحص التسجيل | إعداد Stage الحقيقي، حسابان، App Check تدريجي، اختبار جهازين، ترحيل إنتاج مصرح |
| اقتصاد/بناء/وقت | engine.ts؛ معاملات وتوقيت وتسويات وطوابير وميزانية واختبارات تقدم | لعب طويل واقعي وتوازن، تشغيل Scheduler بموافقة وتحقق مواعيد على سحابة |
| الجيش/الأبطال/المعدات | military/garrison/reinforcements/command؛ جاهزية دفاع جديدة؛ التشكيل والتدريب والعلاج والحجز | تجربة تفاعل فعلي وأداء، كل التقييمات والتسويات على حسابين حقيقيين |
| العالم/المسارات | worldSector/traffic/mobility؛ توجيه الفيلق آلي حسب الهدف؛ سجلات ومواعيد وخريطة | قبول بصري لكل الاتجاهات، كثافات وحركة وسلاسة على أجهزة حقيقية |
| المملكة والتحالف والقصر والأحداث | وظائف وعمليات وكتالوجات محمية وعزل الممالك واختبارات VM | لعب مشترك متصل، تسوية دون جهاز، أحداث فعلية وإدارة فعلية |
| البريد والتعويضات والتواصل | التقارير والبريد وإيصالات التعويضات، تذكيرات محلية اختيارية | الشات الحقيقي الكامل ومراجعة المحتوى وإبلاغ/حظر ودعم، FCM وتفضيلات وربط الجهاز بالحساب |
| المتجر والإعلانات وVIP | كتالوج محرك بعناصر افتراضية، VIP وتدقيق عناصر، مسار شراء مقفل | شراء Play والتحقق سيرفريًا وإقرار واسترجاع وإعلانات المكافآت دون تزوير، اختبار حقيقي |
| الإدارة والأمان | وظائف داخلية غير مكشوفة، قفل وقواعد وصول وسجل عمليات، نماذج التعويض | لوحة إدارة منفصلة وأدوار وتشغيل فعلي ومراقبة تكلفة وسجل ومراجعة أمن |
| واجهة اللعبة | المدينة المتصلة الحالية في OfflineStrategyActivity وغرف SharedAllianceActivity، أصول الحركة القائمة | فصل شاشات debug المستخدمة مؤقتًا في Stage ونقلها للبناء الإنتاجي، إتمام الرسومات والأزرار والترجمة وتجربة لمس سلسة، الاختبار البصري |
| الإصدار | مسار Stage Release مع توقيع موجود وبوابات 16KB وR8 | CI Android حقيقي وAPK/AAB موقّع وقياس الأداء وحجم الملفات واختبار تحديث، بناء الإنتاج النهائي |
| الإنتاج | لم يتغير main package أو بوابات الإنتاج | MainActivity وGameState القديمة وبعض CloudSaveRepository المحلي ليست مصدرًا إنتاجيًا سيرفريًا بعد. لا اعتماد للنشر إلى أن تزال هذه السلطة من الهاتف ويُراجع الترحيل والأمان. |

الجدول يعكس فحص الملفات في الأساس 112 مع إضافات 113 وليس فحصًا حيًا للـ Console أو GitHub. لا نعتبر أي نظام مكتملًا إنتاجيًا لمجرد نجاح اختبارات المصدر المحلية.
