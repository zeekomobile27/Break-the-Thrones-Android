# إعداد الإعلانات — LevelPlay

تنفيذ الشبكة الحالي يستخدم LevelPlay Rewarded فقط مع Unity Ads وPangle adapters. لا يوجد Banner أو Interstitial أو App Open. الطلب يبدأ عند ضغط اللاعب ولا يوجد تحميل مسبق أو إعادة تحميل تلقائية.

`RewardedAdsManager.kt` يتحقق من Activity في المقدمة، يمنع الطلب المتزامن، يضع مهلة للتهيئة والتحميل/العرض، ويمنع تكرار المكافأة. لا يمنح مكافأة عند No Fill أو فشل أو Timeout أو إغلاق بلا callback استحقاق. المحاكاة التجريبية منفصلة ومشروطة بـ`demoDebug` و`-PdemoRewardedSimulation=true`، ولا تُبنى في Cloud Test أو Production.

## المعرفات من لوحة الحساب

لا توجد معرفات مفترضة في المشروع. قيم Demo تقرأ من Gradle properties `demoLevelPlayAppKey` و`demoRewardedAdUnitId`. قيم Production تقرأ من `productionLevelPlayAppKey` و`productionRewardedAdUnitId` ولا تُضمّن افتراضيًا. Unity/Pangle setup وIntegration Test Suite يتطلبان حسابًا ومعرفات رسمية من مالك اللعبة.

لإضافة معرفات Demo محليًا استخدم `~/.gradle/gradle.properties` ولا تضعها في Git. لا يحتاج Cloud Test إلى LevelPlay. للإنتاج أضف أسرار GitHub:

- `LEVELPLAY_PRODUCTION_APP_KEY`
- `LEVELPLAY_PRODUCTION_REWARDED_UNIT_ID`

يشغّل GitHub بناء المتجر عند اختيار **Production Release APK + AAB** فقط، ويوقف البناء إذا كانت أي قيمة مطلوبة ناقصة. إعدادات Unity وPangle في لوحة LevelPlay لا تستبدل App Key أو Rewarded Unit ID.

## اختبار الدورة دون حساب إعلان

في قائمة **Run workflow** اختر **Demo Debug APK**. وضع الاختبار يحاكي تأخيرًا بسيطًا، بدء العرض ثم المكافأة والإغلاق بعد ضغطة المستخدم فقط. هذه محاكاة واجهة/منطق ولا تمثل إعلانًا فعليًا أو استحقاق شبكة؛ لا توجد في Demo Release أو Cloud Test أو Production. لا تفعّل `-PdemoRewardedSimulation=true` عند بناء Release.

لاختبار الشبكة الفعلية استخدم Demo أو Cloud Test مع إعدادات شبكة اختبار رسمية من لوحة LevelPlay، ثم استخدم Integration Test Suite بعد توفير الحسابات والمعرفات. لا تُسجل نجاح اختبار شبكة دون جهاز وcallback فعلي.

## اختبار الإنتاج على الجهاز

اختر **Production Integration Test APK**. يستخدم هذا الهدف الحزمة الإنتاجية والتوقيع الثابت وملف Firebase الإنتاجي ومفتاح LevelPlay، ويضيف Debug App Check وLevelPlay Test Suite لهذا الـAPK فقط. لا يبني AAB، والمحاكاة التجريبية للمكافآت معطلة. لا ترفع هذا الـAPK إلى Play Console. بعد تسجيل SHA-1/SHA-256 لشهادة التوقيع في Firebase، شغّله على الجهاز وسجّل Debug App Check token في قائمة Debug tokens، ثم اضغط زر مشاهدة الإعلان لفتح Test Suite. لا يمنح مسار Test Suite مكافأة اللعبة.

بحسب وثائق Unity الرسمية، تُفعّل مجموعة الاختبار بـ`LevelPlay.setMetaData("is_test_suite", "enable")` قبل التهيئة، ثم `LevelPlay.launchTestSuite(applicationContext)` بعد نجاحها. تتطلب الشبكات المهيأة ومعرفات الحساب الفعلية. لم أعثر على معرّفات عامة ثابتة صالحة بدل حساب التطبيق؛ لم تُخترع أي معرفات. لإضافة جهاز اختبار، افتح LevelPlay → Settings → Test devices وأضف Advertising ID للجهاز وفق الدليل الرسمي. Pangle يتطلب Test Mode أو Test Device من حساب Pangle.

المراجع الرسمية:

- [LevelPlay Integration Test Suite for Android](https://docs.unity.com/en-us/grow/levelplay/sdk/android/integration-test-suite)
- [LevelPlay Integration Testing and Test Devices](https://docs.unity.com/en-us/grow/levelplay/platform/get-started/integration-testing)
- [Pangle: How to Test Ads](https://www.pangleglobal.com/knowledge/test-ads/)
