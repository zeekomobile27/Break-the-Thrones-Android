# كسر العروش — 0.5.115 | الخادم الحقيقي المفتوح لحسابات Google

## 1. الرفع أولاً (لا تنشر Firebase الآن)
- الأساس: 114 المصحح. الحزمة تراكمية للملفات المعدلة والجديدة منذ 111، وتحتفظ باختبارات 112–114. رقم نسخة Android هو 115، معرف الحزمة com.zeekoltd.breakthethrones، اسم الإصدار العام 1.0.0 كما كان.
- فك ZIP وادمج محتوياته مباشرة في جذر المستودع. ارفع كل الملفات والمسارات، بما فيها .github وdocs/ci-archive. لا ترفع ZIP نفسه، لا تغير google-services.json الموجود ولا أسرار التوقيع الأربعة.
- **احذف هذه الملفات الأربعة فقط من .github/workflows في GitHub** (لقد نقلنا نسخها إلى docs/ci-archive لحفظ تاريخها واختباراتها؛ ZIP لا يحذف ملفات من مستودعك تلقائياً):
  - android-backend-local.yml
  - android-offline-council.yml
  - android-offline-preview.yml
  - android-stage-release.yml
- من GitHub Code افتح كل ملف قديم واضغط قائمة الملف ثم Delete file واحفظ التغيير. إن كنت تعمل على نسخة Git محلية، استخدم:
```sh
git rm --ignore-unmatch .github/workflows/android-backend-local.yml .github/workflows/android-offline-council.yml .github/workflows/android-offline-preview.yml .github/workflows/android-stage-release.yml
```
- تبقى .github/workflows/backend-local.yml وandroid.yml فقط. لا تحذف شيفرة اللعبة أو الاختبارات أو أي ملفات أخرى. الفحص الجديد يرفض ملفات Workflow القديمة، وكذلك أي ملف مطلوب مفقود.
- شغّل **BTT Backend Deep Strategy (Local Emulator)** عبر Run workflow من آخر commit، وليس Re-run jobs من إصدار سابق. ثم **Android Production APK and AAB** من نفس commit. الاختبارات داخل مسار البناء؛ لا APK تجريبي أو عالم تدريب أو مسار نشر آلي. أعطنا نتيجة الخطأ إن وجد. ملف APK/AAB لا يرفع إذا فشلت بوابة التحقق.

## 2. ما تغيّر
- منطقة كل الوظائف القابلة للاستدعاء وعامل المواعيد والاتصال في Android والمحاكي: europe-west1، قاعدة Firestore (default) في الموقع نفسه وفق إفادتك.
- التسجيل تلقائي من Firebase Google Auth موثّق (email_verified + google.com + audience/issuer/UID الأصلية). لا UID list ولا bttLive ولا خطوة اعتماد لاعب؛ حساب محذوف أو قيد الحذف ممنوع. لا تمنح claims صلاحية إدارة. أدوات الإدارة الأصلية غير مكشوفة كـ Callable؛ وظائف المشغل التجريبية تبقى خارج إنتاج اللاعب. النشر نفسه يتطلب صلاحية مالك المشروع/IAM، وهذا مختلف عن اعتماد لاعب.
- syncState ينشئ ملف الحساب وحالة اللاعب ومدينة المملكة في معاملة واحدة عند أول دخول إن لم يوجد ملف؛ إعادة الطلب أو تزامن الطلبات لا يعيد الرصيد. getLiveProfile يحتفظ بإمكانية إنشاء ملف شخصي قبل دخول المدينة. تقرأ حالة اللعبة من livePlayers/liveRealms، لا من users/saves أو demoPlayers. الرصيد القديم يبقى دون استيراد. لا قبول لنتائج أو أرصدة/توقيت/جوائز يرسلها الهاتف. توقيت الواجهة فقط لعرض العد التنازلي، وليس للتسوية.
- المشتريات بالذهب الافتراضي من كتالوج الخادم. المشتريات النقدية وإعلانات الموارد لا تُمنح حاليًا (لا تكامل Google Play أو SSV موثق بعد)، فلا معالجة شراء مزور من الهاتف. App Check/Play Integrity والحذف الكامل النهائي والإدارة الفعلية ومزيد من مراقبة الإنتاج مراحل لازمة قبل النشر العام.
- يوجد حد مضاد للإساءة لكل حساب: 90 قراءة و30 كتابة في الدقيقة، مع سقف مجمع 400/120. هذه ليست حصة حسابات (لا حصر عدد اللاعبين) ولا ضمان ضد الفوترة؛ قابل لمراجعة الحمل لاحقاً. حساب Google غير موثّق أو طلبات من مشروع آخر، أي Emulator mix، عمليات مكررة أو مدخلات خاطئة، تمنع. الجدولة اختيار صريح عند الإعداد؛ نوصي بتفعيلها لأن اللعبة تحتاج العمل في غياب اللاعب، وقد تسبب تكاليف Scheduler وFunctions وFirestore حتى عند غياب اللعب.
- كل الوظائف القديمة في محرك الاستراتيجية بقيت؛ لم نضف وظائف إدارية منشورة للاعب. مجلد functions في جذر المشروع هو تجربة قديمة وليس خادم 115؛ لا تنشر منه.

## 3. Google Cloud Shell — بعد نجاح GitHub فقط
انتقل إلى https://shell.cloud.google.com/ من متصفحك وسجّل بحساب مالك مشروع break-the-thrones. لا ترسل بيانات الاعتماد أو مفاتيح الخدمة أو رموز Google إلى المحادثة. هذا الإجراء يتطلب Blaze وصلاحية نشر فعلية؛ لا نحتاج اعتماد أي لاعب. إذا كانت صلاحية IAM ناقصة أو طلبت الخدمة تغيير مشروع/تمكين خدمة غير متفق عليها أو حذف وظيفة، توقف وراجع الرسالة.

### أ — قراءة والتحقق قبل أي نشر أو تعديل
افتح Shell في مجلد جديد، ثم (لا تستخدم رمز وصول داخل رابط استنساخ؛ إذا كان المستودع خاصاً أنجز مصادقة GitHub الرسمية):
```sh
git clone https://github.com/zeekomobile27/Break-the-Thrones-Android.git btt115
cd btt115
git rev-parse HEAD
git status --short
python3 backend/scripts/check-release-upload115.py
gcloud projects describe break-the-thrones --format='value(projectNumber)'
gcloud firestore databases describe --project=break-the-thrones --database='(default)' --format=json > "$HOME/btt115-database.json"
cat "$HOME/btt115-database.json"
```
قارن HEAD بالـ commit الناجح في GitHub. تأكد الرقم 695103021887 وموقع locationId=europe-west1، type=FIRESTORE_NATIVE. لا تنشئ قاعدة جديدة أو تنقلها. اضبط Node.js على 24 في Cloud Shell، إن لم يكن موجوداً (إذا لم يكن nvm متوفراً استخدم تثبيت Node 24 الرسمي أو بيئة Cloud Shell تدعمه):
```sh
node --version
# إذا لم يكن v24:
nvm install 24
nvm use 24
node --version
npx --yes firebase-tools@15.39.0 --version
npx --yes firebase-tools@15.39.0 functions:list --project break-the-thrones
```
إذا كانت Functions الموجودة غير فارغة خلافاً لما تحققت منه، لا توافق على حذفها. لا تستعمل --force أو firebase deploy بدون --only. إذا كان CLI يطلب مصادقة، استخدم مصادقة الحساب الرسمية من Cloud Shell (gcloud auth application-default login عند الحاجة) ولا تنشئ مفاتيح خدمة. تحقق من Google Auth Enabled ومن SHA-1/SHA-256 الخاصة بمفتاح المالك الحالي. لا تعدّل التوقيع. إذا كان app/google-services.json غائباً من نسخة Shell:
```sh
npx --yes firebase-tools@15.39.0 apps:sdkconfig ANDROID 1:695103021887:android:b0395c33bde3d222f9e98a --project break-the-thrones --out app/google-services.json
```
لا ترفع هذا الملف من Shell إلى GitHub دون قصد، ولا تستبدل الموجود بلا سبب. لا تطبع محتواه.
```sh
npm --prefix backend/functions install --no-audit --no-fund
npm --prefix backend/functions run build
python3 backend/scripts/live-preflight115.py --project break-the-thrones --database-json "$HOME/btt115-database.json"
node backend/functions/scripts/inspect-live-rules115.cjs --project=break-the-thrones --backup="$HOME/btt115-rules-before.rules"
npx --yes firebase-tools@15.39.0 firestore:indexes --project break-the-thrones > "$HOME/btt115-indexes-before.json"
```
أداة inspect-live-rules115 تقرأ القواعد المنشورة فقط عبر Admin SDK وتحفظ نسخة خاصة خارج المستودع. إذا ظهر BACKUP SAVED مع اختلاف القواعد، توقف ولا تنشر Functions أو قواعد قبل مراجعة الفرق الخاص (قد تحتوي قواعد أوسع أو مسارات أخرى). لا تغير القواعد مباشرة. في حال عدم توفر قراءة Admin SDK استخدم Firebase Console → Firestore → Rules لنسخ القواعد إلى ملف محلي خاص ومقارنتها مع firestore.rules يدوياً. راجع قائمة الفهارس وإعفاءات الحقول الحالية من Console أيضاً؛ إذا اختلفت لا تمسحها. اعتمد فقط القواعد التي تحظر كل live* من وصول SDK المباشر. القواعد القديمة المرفقة firestore.rules تمنع هذه المسارات افتراضياً وتبقي الحفظ القديم مستقلاً؛ هي تكفي لمرحلة انتقال 115 إذا طابقت المنشور. backend/firestore.transition115.rules يضيف رفضاً صريحاً لمسارات live* مع إبقاء الحقوق القديمة. backend/firestore.live.rules إغلاق نهائي لكل وصول مباشر بعد قبول الانتقال فقط.

### ب — تهيئة البيئة الخاصة (بعد التحقق الصريح)
هذا لا ينشر شيئاً ولا يطلب حسابات/UIDs. خيار --enable-scheduler مطلوب لتسوية الأعمال تلقائياً دون دخول. وافق عليه فقط بعد مراجعة التكلفة (جدولة كل دقيقة). لا تضع ميزانية باعتبارها سقف إيقاف تلقائي. إذا لم توافق بعد، احذف هذا الخيار؛ سيبقى تسوية وقت الخادم متاحة عند الدخول ولن تعمل المهام تلقائياً عند غياب الجميع.
```sh
python3 backend/scripts/live-preflight115.py --project break-the-thrones --database-json "$HOME/btt115-database.json" --prepare --confirm-project break-the-thrones --enable-scheduler
```
ينشئ .env.break-the-thrones مرة واحدة داخل backend/functions (مستبعد من Git). إذا كانت موجودة لا يستبدلها تلقائياً. يجب أن تحمل BTT_LIVE_ENABLED=true وBTT_LIVE_PROJECT=break-the-thrones وBTT_LIVE_SCHEDULER_ENABLED=true (أو false إن لم توافق). لا BTT_LIVE_UIDS؛ لا تشغيل live-approve-accounts114. لا تخلط مع متغيرات المحاكي أو Stage.

### ج — النشر الأول للوظائف فقط
إذا تطابق المشروع والمنطقة وقواعد الوصول، نجح البناء، وافقت على تكاليف Blaze، واستكملت IAM:
```sh
cd backend
set -a
. functions/.env.break-the-thrones
set +a
export GCLOUD_PROJECT=break-the-thrones
export GOOGLE_CLOUD_PROJECT=break-the-thrones
(cd functions && node -e 'const a=require("./lib/index.js");const f=Object.values(a).filter(v=>v?.__endpoint);if(!f.length||f.some(v=>!v.__endpoint.region?.includes("europe-west1")))process.exit(1);if(Boolean(a.stageMaintenance)!==(process.env.BTT_LIVE_SCHEDULER_ENABLED==="true"))process.exit(1);console.log("Region and scheduler discovery PASS")')
npx --yes firebase-tools@15.39.0 deploy --project break-the-thrones --config firebase.live.json --only functions
npx --yes firebase-tools@15.39.0 functions:list --project break-the-thrones
gcloud scheduler jobs list --project=break-the-thrones --location=europe-west1
```
نتوقع وظائف Callable في europe-west1، وعامل stageMaintenance في نفس المنطقة إذا فُعّل. الاسم stageMaintenance تاريخي ولكنه في LIVE يستخدم liveRealms. إذا ظهر function في منطقة أخرى أو طلب حذف شيء، لا توافق على حذف وظيفة؛ توقف. لا يوجد نشر من GitHub. لا تستخدم إعداد Firebase للـ Emulator أو جذر المشروع لنشر الخادم. لا تحذف أي وثائق أو قواعد أو وظائف. Node.js 24 محدد في backend/firebase.live.json وفي engines؛ تحقق من نتيجة النشر نفسها.

### د — اختبار APK الأصلي قبل أي قطع للقواعد
في GitHub نزّل APK الإنتاج الموقّع من Run الناجح نفسه. راجع update-identity.txt (معرف الحزمة، SHA256، versionCode 115). ثبّته فوق النسخة الموقعة القديمة إذا طابق التوقيع. لا تحذف التطبيق لحل فشل التحديث. أدخل أي حساب Google موثّق؛ الحساب الثاني على جهازك أو هاتف آخر بدون موافقة UID. يجب أن يبدآ بمدينتين مستقلتين في نفس المملكة، لا يُستورد رصيد قديم.
1. اطور مبنى وأغلق اللعبة؛ عند موعده ومع الجدولة يتحقق الإنجاز من Firestore حتى قبل الدخول، دون رصيد مضاعف.
2. درّب جنوداً وأرسل فيلقاً لأي هدف؛ يتحرك الاتجاه تلقائياً ويعود بالتوقيت الواقعي. افتح الرسائل وسجل العمليات.
3. اختبر تبديل الحساب، وصول الخادم فقط للحالة الخاصة، قطع الإنترنت (لا فتح لعب محلي)، وإعادة الاتصال دون تكرار العملية.
4. لا تجرب طلب الحذف بحساب أساسي؛ الطلب يقفل الحساب وليس مسحاً نهائياً بعد.
5. لا تبدأ الدفع النقدي أو منح الإعلانات قبل تكامل التحقق الحقيقي.
6. راجع Firestore Console livePlayers/liveRealms/liveAccounts؛ لا مشاركة محتوى الحسابات في المحادثة. راقب Logs وBilling ونتيجة العامل. هذه اختبارات قبول مستقبلية وليست نتائج هاتف مؤكدة.

### هـ — قواعد Firestore والفهارس (ليس الآن)
لا ينشر أمر functions السابق القواعد أو الفهارس. إذا كانت القواعد الحالية تطابق القديمة، اتركها أثناء الاختبار لأنها تمنع جميع live* من الوصول المباشر. لو وافقت بعد مراجعة الفرق على القواعد الانتقالية، من backend:
```sh
npx --yes firebase-tools@15.39.0 deploy --project break-the-thrones --config firebase.transition115.json --only firestore:rules
```
لا تنفذ إلا بعد نسخة احتياطية ومراجعة واعتماد. لا تستخدم denials لتغطية allow أوسع؛ قواعد Firebase تتداخل (أي allow مطابق يكفي). القطع النهائي بعد ثبوت APK والخادم والحذف والملف الشخصي وجميع الخدمات القديمة، وموافقتك الصريحة:
```sh
npx --yes firebase-tools@15.39.0 deploy --project break-the-thrones --config firebase.live.json --only firestore:rules
```
القواعد النهائية تمنع كل العملاء حتى المالك؛ Admin SDK للوظائف يستخدم IAM ولا يعتمد على هذه القواعد. لا تمسح أي وثائق. الفهارس: backend/firestore.indexes.json يحفظ إعفاءي snapshot والصورة القديمة وإعفاء profile.avatarBase64. الاستعلامات الحالية بـ orderBy على حقل واحد ومسار collection أو closed==false مع ترتيب معرف المستند. قبل نشر الفهارس قارن Firebase Console واحفظ جميع الفهارس والإعفاءات الموجودة؛ إذا كانت هناك قيم إضافية ادمجها أولاً ولا توافق على حذف.
```sh
npx --yes firebase-tools@15.39.0 deploy --project break-the-thrones --config firebase.live.json --only firestore:indexes
```
الرجوع: استخدم النسخة الفعلية المحفوظة من القواعد المنشورة فقط بعد مراجعة، مع إيقاف بوابة الخادم إذا لزم؛ لا تستعيد اللعب المحلي كمصدر حقيقة ولا تحذف live* أو users أو Auth. لا نشر أو تعديل فعلي من جانبنا.

مراجع: https://firebase.google.com/docs/functions/locations ، https://firebase.google.com/docs/functions/config-env ، https://firebase.google.com/docs/rules/manage-deploy ، https://cloud.google.com/functions/docs/runtime-support .
