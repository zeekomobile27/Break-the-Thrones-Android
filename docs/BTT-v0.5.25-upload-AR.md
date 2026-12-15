# Break the Thrones — v0.5.25

هذه الحزمة المصححة بصريًا تستبدل الإصدار 25 السابق المرفوض. وهي حزمة ملفات تراكمية فوق مشروع Break-the-Thrones-Android-main (3).zip. تتضمن إصلاح 23–24 كاملًا، ثم ملفات 25. يمكن تطبيقها فوق المشروع الأصلي المذكور أو فوق الإصلاح 23–24، دون تنزيل أي حزمة إضافية بينهما.

1. فك الضغط في جهازك. ارفع محتويات `app/` و`backend/` إلى المجلدين المقابلين في جذر مستودع GitHub، مع استبدال الملفات ذات الاسم نفسه، وإضافة الملفات الجديدة. لا تحذف الملفات الأخرى.
2. ملفات `docs/` للتوثيق والتحقق ومصدر الصور وأداة تجهيزها، ويمكن رفعها أيضًا. لا تحتاج مكتبات تجهيز الصور أو Python في Android أو في GitHub Actions لبناء اللعبة؛ صور WebP النهائية داخل `app/src/main/res/drawable-nodpi/`.
3. شغّل بناء المعاينة المعتاد: `./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug`.
4. بعد التثبيت، افتح خريطة المملكة، ثم المعالم، ثم دليل المعالم من المزيد. جرّب التكبير والسحب ولمس جسم المعلم وكذلك لوحة الاسم. من الإحداثيات جرّب التبديل بين محيط القلعة وكل المملكة، ثم الانتقال. تحقق من القوافل الحالية وعدم تغيير حفظ اللعبة. لا تمسح بيانات التطبيق عند الاختبار.

لم يُبنَ APK هنا بسبب غياب Android SDK. تمت اختبارات المحرك والهندسة المحلية وتجميع العارض والمحول ببدائل اختبار. المعالم الثمانية صور تاريخية ثابتة مفصلة، بمنظور علوي مائل متقارب بصريًا مع القلعة والمناجم المعتمدة. لا يمكن إثبات تطابق زاوية الكاميرا رقميًا من صور ثنائية الأبعاد مولدة. أسماء المعالم ومعرفاتها ووظائفها لم تتغير. لا تغيير لمدينة الإنتاج ولا تفعيل Blaze ولا تعديل للإعلانات أو الاقتصاد.

## مسارات الحزمة

- `app/src/main/assets/btt/strategy.js`
- `app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt`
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
- `backend/functions/scripts/check-offline.cjs`
- `backend/functions/scripts/check-strategy.cjs`
- `backend/functions/src/engine.ts`
- `backend/functions/src/strategy.ts`
- `backend/functions/src/world.ts`
- `docs/BTT-v0.5.25-upload-AR.md`
- `docs/PRODUCTION-BRIDGE-AR.md`
- `docs/ROADMAP-AR.md`
- `docs/art/render-landmarks-v0.5.25.py`
- `docs/art/landmarks-historical-source.png`
- `docs/validation/v0.5.25-historical-art.txt`
- `docs/validation/WorldPresentationCheck.kt`
- `docs/validation/v0.5.23-local.txt`
- `docs/validation/v0.5.24-cumulative-local.txt`
- `docs/validation/v0.5.24-local.txt`
- `docs/validation/v0.5.25-local.txt`
