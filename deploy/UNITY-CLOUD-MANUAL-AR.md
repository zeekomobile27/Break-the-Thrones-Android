# تشغيل سادة الوادي 001 يدويًا عبر Unity Build Automation

## سبب إيقاف المسار السابق

الترخيص Personal مرتبط بالآلة، وحاويات CI المؤقتة لا توفر تفعيلًا دائمًا. انتهت جلسة OAuth الرسمية للمحاولة الأخيرة دون إتمام تسجيل الدخول؛ لم ينتج APK. لا يُعاد استخدام هذا المسار، ولا تُحفظ كلمة مرور Unity أو رمز OAuth شخصي أو ملف ترخيص من آلة أخرى.

خدمة Unity Build Automation الرسمية جزء من DevOps، وهي تبني على بنية Unity. خطة DevOps **Free** تمنع استعمال الخدمة عند تجاوز الحصة؛ لا تُفعل خطة Pay as you go. هذا منفصل عن مشروع Firebase أو متجر التطبيقات. إذا تعذر التحقق من الخطة المجانية أو توفر الإصدار المطلوب، توقف.

## إعداد مرة واحدة

1. سجّل الدخول إلى https://cloud.unity.com/ بحساب الشركة. من إدارة المنظمة > Usage allowance تحقق أن DevOps هي Free، لا Pay as you go. لا تُضف بطاقة ولا تضغط Upgrade.
2. اختر أو أنشئ مشروع Unity Cloud باسم Lords of the Valley (هذا ليس مشروع Firebase الجديد ولا مستودعًا جديدًا). ابدأ Build Automation على الخطة المجانية فقط.
3. اربط المستودع العام الموجود `https://github.com/zeekomobile27/Break-the-Thrones-Android.git`، الفرع `main`، مجلد Unity `unity`. لا يحتاج المستودع العام إذن وصول إلى مستودعات أخرى. خصص هدف Android باسم معرّفه `lotv-android-001`، إصدار المحرك `6000.3.31f1`، إيقاف fallback، Bundle ID `com.zeekoltd.breakthethrones`، APK لا AAB، Release/non-development، بلا Auto Build ولا schedule، بلا مشاركة عامة. اترك قائمة المشاهد من المشروع. عيّن Pre-Export Method إلى `LordsOfTheValley.Editor.CloudBuildIntermediate.PreExport`. هدف Unity يحتفظ فقط بمفتاح وسيط تلقائي، وليس مفتاح الشركة.
4. من Manage organization > Service Accounts، أنشئ حسابًا مخصصًا للمشروع، مثل LOTV-001-CI، بمنح أقل صلاحية خاصة بـBuild Automation تسمح بقراءة الهدف وتشغيله وتحميل ناتجه وتحديث متغيراته. لا تمنح صلاحية الفوترة أو مدير المنظمة. أنشئ مفتاحًا له. انسخ **Authorization header** مباشرة إلى GitHub Actions Secret باسم `UNITY_UBA_AUTH_HEADER` من صفحة https://github.com/zeekomobile27/Break-the-Thrones-Android/settings/secrets/actions ؛ لا تضع المفتاح أو كلمة المرور في الرسائل أو الملفات.
5. من GitHub Actions Variables، أضف بعد التحقق الفعلي `UNITY_UBA_ORG_ID` (المعرّف الرقمي UBA orgFk وليس UUID)، `UNITY_UBA_PROJECT_ID` (Unity project GUID)، `UNITY_UBA_FREE_PLAN_CONFIRMED` بالقيمة `true` فقط عند التأكد من خطة Free. لا تغيّر متغيرات أو أسرار توقيع الشركة الحالية. إن لم تظهر المعرّفات أو الأدوار، اكتفِ بصورة الشاشة بدون الأسرار وتوقف عن أي تفعيل مدفوع.

يمكن إتمام ربط الهدف بواسطة حساب الخدمة بعد إنشائه. أول تشغيل هو **preflight** (تحقق قراءة فقط)، ولن يستهلك دقائق بناء Unity. يجب تصحيح أي إعداد مرفوض من لوحة Unity وليس تجاوز حاجز التحقق.

## تشغيل كل بناء بعد الإعداد

GitHub > Actions > **Lords of the Valley 001 - Unity Cloud - manual signed Android** > Run workflow. اختر main وmode=build، وأكد أن المنظمة لا تزال DevOps Free. حدد version_code غير مستخدم، مثل 133 لأول قبول. لا يتطلب إدخال Unity password أو تفويض OAuth مؤقت. افتراضياً mode=preflight لا يشغّل بناءً. كل بناء يستخدم SHA نفسه، ويختبر الخادم الفعلي ومصادر 3D.

Unity يصنع APK وسيطًا غير مخصص للتوزيع، بطور Release؛ GitHub يسترجعه عبر API ثم يعيد توقيعه بالمفتاح الحالي المحفوظ في GitHub Secrets فقط. يتأكد من الحزمة والإصدار والشهادة الأصلية و16KB ومن عدم وجود debuggable. لا يُرفع الوسيط ولا تُنشر مفاتيح أو رموز أو روابط تنزيل موقعة مؤقتة في السجلات. إذا توقف GitHub أثناء انتظار Unity، أدخل رقم بناء Unity الموجود في resume_build_number بدلاً من تكرار الحجز؛ لا إعادة تشغيل تلقائية أو اشتراك مدفوع. لا تعتبر نجاح preflight أو وجود APK غير موقّع إنجازًا للدفعة.

## مصادر رسمية

- https://docs.unity.com/en-us/devops/pricing/free-plan
- https://docs.unity.com/en-us/cloud/accounts/create-service-account
- https://docs.unity.com/en-us/build-automation/build-automation-api
- https://docs.unity.com/en-us/oas-build-automation-client/2.0.0
- https://docs.unity.com/en-us/build-automation/sign-build-artifacts/sign-an-android-application
- https://developer.android.com/tools/apksigner

الوضع الحالي: المسار معدّ برمجيًا؛ لا يوجد بعد حساب خدمة Unity صالح ولا هدف مهيأ تم اختباره حيًا. لا APK موقّع تم إنشاؤه بعد.
