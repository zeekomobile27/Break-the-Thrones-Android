# رفع الإصدار 0.5.36 — التحالفات

حزمة تفاضلية فوق 0.5.35، وليست مشروعًا كاملًا. فك الضغط في جذر المستودع مع استبدال الملفات المطابقة وإضافة الجديدة. لا ترفع أي حزمة أقدم مرة أخرى. لا تغيير في Gradle أو Firebase الإنتاجي أو الأصول أو الميزانية.

## الملفات
- `.github/workflows/backend-local.yml`
- `backend/functions/package.json`
- `backend/functions/src/index.ts`
- `backend/functions/src/alliance.ts`
- `backend/functions/scripts/check-alliance36.cjs`
- `backend/functions/scripts/check-alliance-api36.cjs`
- `backend/functions/scripts/demo-alliance36.cjs`
- `app/src/debug/java/com/zeekoltd/breakthethrones/BackendDemoClient.kt`
- `app/src/debug/java/com/zeekoltd/breakthethrones/EmulatorStrategyGateway.kt`
- `docs/GDD-v0.3-UPDATE-v0.5.36-AR.md`
- `docs/ROADMAP-AR.md`
- `docs/PRODUCTION-BRIDGE-AR.md`
- `docs/validation/v0.5.36-local.txt`
- `docs/BTT-v0.5.36-upload-AR.md`

## الاختبار
1. نفّذ workflow `BTT Backend Deep Strategy (Local Emulator)` من Actions. يجب نجاح Compile backend وValidate engine وRun isolated backend on Firebase emulators، بما فيه BTT_ALLIANCE_EMULATOR.
2. ابنِ التطبيق بالطريقة المعتادة: `./gradlew --no-daemon -PbttOfflinePreview=true :app:assembleDebug`.
3. هذه الدفعة لا تعرض واجهة تحالف جديدة؛ تحقق من بقاء وظائف المعاينة المعتادة. إذا فشل أي اختبار أرسل السجل كاملًا ولا تعتمد الإصدار للنشر.

محليًا: 243 سطر PASS (5 مجموعات جديدة، تحتوي عدة assertions)، تجميع وحدة alliance.ts الصارم، محاكاة معالجات callable. لم ينفذ بناء APK أو تجميع SDK الكامل أو محاكي Firebase الفعلي. راجع سجل الفحص والملحق الاستراتيجي.
