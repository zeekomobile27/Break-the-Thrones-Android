# Break the Thrones — v0.5.26 | مجلس المملكة

حزمة تراكمية فوق المشروع Break-the-Thrones-Android-main (3).zip، تشمل 23 و24 و25 المصحح تاريخيًا و26. لا تتطلب تثبيت أي إصدار وسيط. انسخ app/ وbackend/ وdocs/ إلى المسارات المناظرة في جذر المستودع مع الاستبدال، ولا تحذف باقي المشروع. لم يتم تعديل gradle أو Firebase أو معرف التطبيق أو ملفات التوقيع أو الإعلانات. لا تمسح بيانات APK المعاينة.

## البناء
`./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug`

## اختبار يدوي على الهاتف
1. افتح المجلس من الشريط الصغير فوق شريط التنقل أو القلعة أو القصر. افتح الخزينة من عدادات الموارد في أعلى المدينة.
2. دع الإنتاج يتراكم، اجمع القمح وحده وتحقق من بقاء مخزون الحديد والذهب. ثم اجمع الجميع. افتح إحدى البطاقات من المبنى نفسه.
3. افتح العمران: راجع المباني التسعة، مرشح الجاهز، التكلفة، العجز بعد الجمع، المدة والمتطلبات. ثبّت هدفًا، أغلق الشاشة وأعد فتحها. التثبيت لا يحجز الموارد ولا ينفذ الترقية تلقائيًا.
4. ابدأ ترقية وافتح مركز العمليات: تحقق من المؤقت وشريط التقدم، الفئات، التسريع/الإلغاء من الإجراءات الأصلية. جرب إنهاء العمل أثناء فتح المركز، ثم افتح السجل.
5. افتح التوقعات بعد 1 و6 و24 ساعة. هذه حسابات افتراضية على نسخ من الحالة دون منح موارد أو إنشاء أعمال؛ ليست رصيدًا قابلًا للإنفاق.
6. اختبر الخروج/الدخول أثناء عملية محلية، تدوير/إعادة إنشاء النشاط، وتأكد من عدم تكرار العملية. معالجة تعارض التخزين الجديدة تحتاج اختبار Android فعليًا.
7. افتح الرحلات والمهام من الشريط. تحقق من أن كل الخيارات الأصلية موجودة وأن أسماء وأيقونات المعالم تتفق مع الأصول التاريخية. صور المعالم الثمانية هي ذاتها في حزمة 25 المصححة دون إعادة توليد.

## التحقق المحلي
`cd backend/functions && npm run check:administration`
- 108 أسطر PASS (82 للمحرك الأساسي والاستراتيجي، 18 لحزمة offline، 8 للمجلس).
- 54 مجموعة هندسة عرض في الاختبار JVM السابق الذي أعيد تشغيله؛ ملفات الهندسة نفسها لم تتغير عن 25.
- فحص صياغة 8 ملفات Kotlin (لا يعادل التجميع ضد Android SDK). 128 مرجع drawable و57 مرجع id موجودة.
- إعادة بناء strategy.js والأطلس تعطي نفس البايتات. الأصول التاريخية الثمانية لم تتغير.

## الحدود
لم تتوفر Android SDK أو بيئة Firebase Emulator الكاملة، لذلك لا يوجد APK مبني أو اختبار UI حقيقي أو اختبار تنافس SharedPreferences على جهاز. دالة الإدارة مشتركة بين محرك المعاينة وعقود Emulator، لكن تعديل index.ts لم يختبر عبر Firebase. لا يزال الحارس Emulator-only فعالًا. شاشة MainActivity الإنتاجية القديمة ما زالت منفصلة عن محرك المعاينة؛ لا تنقل رصيد المعاينة إلى الحساب الحقيقي. هذا الإصدار ليس جاهزًا للنشر العام. نظام المعالم ثابت بصريًا، وتطابق زاوية الكاميرا هندسيًا غير مثبت.

## المسارات
- `app/src/main/assets/btt/strategy.js`
- `app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt`
- `app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyClient.kt`
- `app/src/main/java/com/zeekoltd/breakthethrones/OfflineWorldMap.kt`
- `app/src/main/java/com/zeekoltd/breakthethrones/WorldAtlasOverviewView.kt`
- `app/src/main/java/com/zeekoltd/breakthethrones/WorldLandmarkArt.kt`
- `app/src/main/java/com/zeekoltd/breakthethrones/WorldLandmarks.kt`
- `app/src/main/java/com/zeekoltd/breakthethrones/WorldPresentation.kt`
- `app/src/main/java/com/zeekoltd/breakthethrones/WorldSceneView.kt`
- `app/src/main/res/drawable-nodpi/btt_landmark_celestial_gate.webp`
- `app/src/main/res/drawable-nodpi/btt_landmark_crown_archive.webp`
- `app/src/main/res/drawable-nodpi/btt_landmark_crystal_cave.webp`
- `app/src/main/res/drawable-nodpi/btt_landmark_dragon_sanctuary.webp`
- `app/src/main/res/drawable-nodpi/btt_landmark_eternal_atlas.webp`
- `app/src/main/res/drawable-nodpi/btt_landmark_moon_garden.webp`
- `app/src/main/res/drawable-nodpi/btt_landmark_phoenix_library.webp`
- `app/src/main/res/drawable-nodpi/btt_landmark_star_temple.webp`
- `backend/functions/package.json`
- `backend/functions/scripts/bundle-offline.cjs`
- `backend/functions/scripts/check-administration.cjs`
- `backend/functions/scripts/check-offline.cjs`
- `backend/functions/scripts/check-strategy.cjs`
- `backend/functions/src/engine.ts`
- `backend/functions/src/index.ts`
- `backend/functions/src/strategy.ts`
- `backend/functions/src/world.ts`
- `docs/BTT-v0.5.25-upload-AR.md`
- `docs/BTT-v0.5.26-upload-AR.md`
- `docs/PRODUCTION-BRIDGE-AR.md`
- `docs/ROADMAP-AR.md`
- `docs/art/landmarks-historical-source.png`
- `docs/art/render-landmarks-v0.5.25.py`
- `docs/validation/WorldPresentationCheck.kt`
- `docs/validation/v0.5.23-local.txt`
- `docs/validation/v0.5.24-cumulative-local.txt`
- `docs/validation/v0.5.24-local.txt`
- `docs/validation/v0.5.25-historical-art.txt`
- `docs/validation/v0.5.25-local.txt`
- `docs/validation/v0.5.26-local.txt`
