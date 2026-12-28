# نشر سادة الوادي 001 على مشروع Firebase الموجود
المشروع الثابت: break-the-thrones. الحزمة: com.zeekoltd.breakthethrones.
لا تحتاج إلى ربط إضافة Firebase، أو تنزيل مفتاح خدمة، أو نسخ أسرار إلى المحادثة.
افتح https://shell.cloud.google.com بحساب الشركة المخول. إن كان المستودع خاصًا
سجّل الدخول إلى GitHub CLI عبر gh auth login، ثم:
```bash
gh repo clone zeekomobile27/Break-the-Thrones-Android lotv-001
cd lotv-001
bash deploy/cloud-shell.sh --preflight
```
هذا يفحص المشروع وموقع قاعدة البيانات والخدمات والتطبيقات الحالية دون نشر.
راجع القواعد الحية: يجب أن تمنع وصول العميل مباشرة إلى جميع مستندات
lotv_v1_* بما فيها قواعد wildcard. تحقق من تمكين Email/Password والتحقق من البريد.
لا تبدل القواعد أو تحذف بيانات اللعبة القديمة. اختر منطقة مدعومة مناسبة لقاعدة
البيانات بعد الفحص. بعد موافقة مالك المشروع الصريحة على تكاليف Blaze/Cloud Run:
```bash
export LOTV_REGION='<المنطقة التي تم التحقق منها>'
export LOTV_RULES_REVIEWED=yes
export LOTV_COST_APPROVED=yes
bash deploy/cloud-shell.sh --deploy-functions
bash deploy/cloud-shell.sh --deploy-room
```
لا يغير السكربت خطة الفوترة؛ يفشل إذا كانت غير مفعلة. ينشر فقط codebase lotv-v1
وخدمة lotv-room-v1، بحسابي خدمة مستقلين ومن دون مفاتيح خاصة. صلاحيات الوصول
الخادمي للمشروع مطلوبة. خدمة الغرف ذات نسخة واحدة للقبول الأولي، وليست توسعة
إنتاجية. اتصال WebSocket النشط قد يترتب عليه تكلفة حتى دون إرسال حركة.
بعد النشر الناجح خذ معرف تطبيق Android الحالي من نتيجة الفحص وعنوان HTTPS
الفعلي من نتيجة نشر Cloud Run، ثم:
```bash
export LOTV_ANDROID_APP_ID='<معرف تطبيق Android الموجود>'
export LOTV_ROOM_URL='<عنوان Cloud Run HTTPS الفعلي>'
bash deploy/cloud-shell.sh --client-config
gh secret set LOTV_RUNTIME_CONFIG_JSON --repo zeekomobile27/Break-the-Thrones-Android < lotv-client-config.json
rm -f lotv-client-config.json
```
يشتق CI بصمة الشهادة العامة من مفتاح الشركة الحالي. لا تنشر مفتاحًا خاصًا.
يتطلب بناء Android ترخيص Unity صالحًا (UNITY_LICENSE)، وأسرار التوقيع السابقة،
وversionCode أعلى من أعلى نسخة مثبتة. لا يتم نشر اللعبة على المتجر.
التحقق الفعلي من اتصال هاتفين وحسابات حقيقية غير منفذ قبل نشر السيرفر وبناء APK.
