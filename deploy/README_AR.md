# نشر سادة الوادي 001 على مشروع Firebase الموجود
المشروع الثابت: break-the-thrones. الحزمة: com.zeekoltd.breakthethrones.
لا تحتاج إلى ربط إضافة Firebase، أو تنزيل مفتاح خدمة، أو نسخ أسرار إلى المحادثة.
## حالة النشر المؤكدة
تم النشر في 28 ديسمبر 2026 بعد تفويض المالك وتأكيد الفوترة Blaze الموجودة.
وظيفة الدخول lotvEnterVillage نُشرت ورفضت طلبًا بلا توثيق (401) ونجحت مع حساب
Firebase مؤقت موثق للبريد/كلمة المرور (دون تخصيص منزل). حُذف حساب الاختبار فقط.
خدمة lotv-room-v1 نُشرت بنجاح ورقم نسختها lotv-room-v1-00001-5gb، مع نجاح
فحص بدء الحاوية وReady و100% من الحركة، وحد أقصى نسخة واحدة على مستوى الخدمة
والنسخة؛ صفر عند الخمول. لكن فحص الرابط العام /healthz أعاد HTTP 404 من بوابة
Google، بما في ذلك فحص من Cloud Build نفسه. لذلك لا تعتبر قناة الغرف صالحة
للاستخدام حتى ينجح الوصول العام الآمن. لا تعديل لقواعد Firestore أو بيانات اللعبة
السابقة. لا تعطّل فحص IAM لحل مشكلة الوصول.
راجع audit/live-deployment.json. لا تحفظ إعداد API العام أو أسرار OAuth في Git.
## إجراءات إعادة النشر عند الحاجة فقط
افتح https://shell.cloud.google.com بحساب الشركة المخول إذا تعذر استخدام بيئة
العمل. إن كان المستودع خاصًا سجّل الدخول إلى GitHub CLI. ثم:
```bash
gh repo clone zeekomobile27/Break-the-Thrones-Android lotv-001
cd lotv-001
bash deploy/cloud-shell.sh --preflight
```
هذا يفحص المشروع والخدمات دون نشر. المنطقة المؤكدة europe-west1.
لا تبدل القواعد أو تحذف بيانات اللعبة القديمة. لا تنفّذ إعادة النشر بلا داع.
```bash
export LOTV_REGION=europe-west1
export LOTV_RULES_REVIEWED=yes
export LOTV_COST_APPROVED=yes
bash deploy/cloud-shell.sh --deploy-functions
bash deploy/cloud-shell.sh --deploy-room
```
بعد نجاح اختبار /healthz على عنوان الخدمة الفعلي فقط:
```bash
export LOTV_REGION=europe-west1
bash deploy/cloud-shell.sh --client-config
gh secret set LOTV_RUNTIME_CONFIG_JSON --repo zeekomobile27/Break-the-Thrones-Android < lotv-client-config.json
rm -f lotv-client-config.json
```
يتحقق السكربت من تسجيل Android الحالي ومفتاح Auth المقيّد المنشأ لسادة الوادي
فقط، ومن تطابق بصمة شهادة Android المسجلة. لا يصدّر حساب خدمة أو يغير
مفتاح التطبيق السابق. يبقى بناء Android موقّعًا بمفتاح الشركة الحالي ويتطلب
ترخيص Unity صالحًا وأسرار GitHub الحالية ورقم versionCode أحدث.
لا يصدر APK قبل فحص صحة الاتصال العام ونجاح بناء Unity وفحص التوقيع.
