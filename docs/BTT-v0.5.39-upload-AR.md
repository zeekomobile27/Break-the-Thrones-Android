# Break the Thrones — دفعة v0.5.39
حزمة مستقلة من الملفات الجديدة والمعدلة فقط، فوق آخر مشروع مرفق مجرّب Break-the-Thrones-Android-main (4).zip (v0.5.38). انسخ محتوياتها مباشرة إلى جذر المستودع، مع الاستبدال في المسار نفسه. لا تحذف أي ملف آخر. الحزمة لا تحوي APK ولا node_modules ولا إعدادات Firebase ولا صورًا معاد رسمها.
1. شغّل BTT Backend Deep Strategy (Local Emulator)؛ يبني السيرفر مع SDK ثم يجري check:dashboard (كل فحوص 0.5.38 + الجديدة) وكل عروض Firebase السابقة والجديدة.
2. شغّل BTT Android Deep Strategy (Local Emulator)؛ يتضمن marker جديد BTT_DASHBOARD_ANDROID_PASS ولا يزيل أي علامة سابقة.
3. شغّل مسار APK المعاينة المعتاد BTT Android Offline Preview، أو ./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug.
4. على الهاتف افتح التحالف التدريبي. تحقق من البطاقة والرصيد والمراحل والإنجليزية والعربية، ثم انضم وتبرع مرة واحدة؛ يجب ظهور التقدم بعد التأكيد وعدم تغيير المدينة. جرّب العودة والإغلاق والحفظ بعد إعادة التطبيق.
لا تفعّل Blaze، لا نشر. لم يُختبر APK داخل هذه البيئة. نجحت الفحوص المحلية وTypeScript مع SDK؛ بدء Firebase Emulator نجح حتى تحميل الدوال، لكن تشغيلها تعذر بسبب EPERM على socket. انظر سجل التحقق والخطة الموحّدة.

## الملفات المرفقة
- .github/workflows/backend-local.yml
- app/src/androidTest/java/com/zeekoltd/breakthethrones/BackendSmokeRunner.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/BackendDemoClient.kt
- app/src/debug/java/com/zeekoltd/breakthethrones/EmulatorStrategyGateway.kt
- app/src/main/java/com/zeekoltd/breakthethrones/OfflineStrategyActivity.kt
- backend/functions/package.json
- backend/functions/scripts/check-dashboard39.cjs
- backend/functions/scripts/demo-dashboard39.cjs
- backend/functions/src/alliance.ts
- backend/functions/src/index.ts
- backend/scripts/check-android-bridge-report.sh
- backend/scripts/test-android-bridge-report.sh
- docs/BTT-v0.5.39-upload-AR.md
- docs/CONTINUATION-MASTER-PLAN-AR.md
- docs/GDD-v0.3-UPDATE-v0.5.39-AR.md
- docs/PRODUCTION-BRIDGE-AR.md
- docs/ROADMAP-AR.md
- docs/validation/v0.5.39-local.txt

الإجمالي: 18 ملفًا؛ 12 معدلة و6 جديدة.
