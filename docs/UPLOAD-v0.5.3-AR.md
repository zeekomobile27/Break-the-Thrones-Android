# رفع v0.5.3 فوق v0.5.2

ارفع الملفات التالية فقط إلى المسارات كما هي، دون حذف ملفات أخرى. ثم شغّل BTT Installable Offline Strategy APK وحمّل BTT-Offline-Strategy-APK. ثبت تحديث المعاينة فوق الإصدار السابق (نفس التوقيع ومعرف .preview). لا تحذف التطبيق ولا تمسح بياناته. لا ترفع ملفات v0.5/v0.5.1 القديمة.

- `app/src/main/assets/btt/strategy.js` — استبدال
- `app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt` — استبدال
- `app/src/main/java/com/zeekoltd/breakthethrones/OfflineWorldMap.kt` — جديد
- `app/src/main/res/drawable-nodpi/btt_icon_alliance.webp` — جديد
- `app/src/main/res/drawable-nodpi/btt_icon_camp.webp` — جديد
- `app/src/main/res/drawable-nodpi/btt_icon_equipment.webp` — جديد
- `app/src/main/res/drawable-nodpi/btt_icon_events.webp` — جديد
- `app/src/main/res/drawable-nodpi/btt_icon_heroes.webp` — جديد
- `app/src/main/res/drawable-nodpi/btt_icon_mail.webp` — جديد
- `app/src/main/res/drawable-nodpi/btt_icon_research.webp` — جديد
- `app/src/main/res/drawable-nodpi/btt_icon_shield.webp` — جديد
- `app/src/main/res/drawable-nodpi/btt_icon_vip.webp` — جديد
- `app/src/main/res/drawable-nodpi/btt_icon_world.webp` — جديد
- `app/src/main/res/drawable-nodpi/btt_royal_header.webp` — جديد
- `app/src/main/res/drawable-nodpi/city_building_archery.webp` — جديد
- `app/src/main/res/layout/activity_offline_strategy.xml` — استبدال
- `backend/functions/package.json` — استبدال
- `backend/functions/scripts/bundle-offline.cjs` — استبدال
- `backend/functions/scripts/check-offline.cjs` — استبدال
- `backend/functions/src/activities.ts` — جديد
- `backend/functions/src/engine.ts` — استبدال
- `backend/functions/src/practice.ts` — جديد
- `backend/functions/src/strategy.ts` — استبدال
- `docs/ROADMAP-AR.md` — استبدال
- `docs/validation/v0.5.3-local.txt` — جديد
- `docs/UPLOAD-v0.5.3-AR.md` — جديد

لا حاجة إلى Firebase أو Blaze. الحزمة لا تشمل APK مبنيًا ولا تدعي نجاح تجميع Android.
