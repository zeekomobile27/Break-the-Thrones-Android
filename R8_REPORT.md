# تقرير R8 وتقليص الموارد

- Release: `isMinifyEnabled=true` و`isShrinkResources=true`.
- أزيلت قواعد keep المتبقية لمكتبات Huawei/Yandex بعد إزالة تلك الاعتماديات.
- أضيف `res/raw/keep.xml` لحفظ الموارد التي يتم تحميلها بواسطة اسم ديناميكي من بيانات قديمة.
- لم يُنفّذ release build؛ لا يوجد mapping.txt أو تقرير R8 أو تحقق من أن جميع الصور الديناميكية ظلت موجودة.
