extends RefCounted
## Player-visible first episode only. Unreleased plot is not packaged.
const CHAPTER=["عهد الوريث • العهد الجديد","The Heir’s Oath • A New Covenant"]
const WEEK=["الفصل الأول • الأسبوع الأول","Chapter One • Week One"]
const BEATS={
	"return":{
		"title":["عند باب الدار","At the Gate"],
		"dialogue":[
			["الراوي","Narrator","بعد أعوامٍ من الغياب، يظهر الوادي بين الجبال من جديد. ارتفع غبار الدرب، وعاد صوت الماء إلى مسامعك. لا يحمل بيت أبيك سوى اسمه ومفتاحٍ قديم؛ أما عرشه فلا يزال خاليًا.","After years away, the valley emerges between the mountains once more. Dust rises from the road, and the sound of water returns. Your father’s house bears little more than his name and an old key; the valley’s throne remains vacant."],
			["عمّ سالم، حارس الدار","Salem, keeper of the gate","مرحبًا بابن الدار. كنت أخشى أن يطوي الزمن وعد أبيك. هذه أمانته، وماؤها لأهلها، وبابها للجار قبل صاحبها.","Welcome home. I feared time would bury your father's promise. This is his trust. Its water is for its people, and its door opens for a neighbor before its master."],
			["عمّ سالم، حارس الدار","Salem, keeper of the gate","لك أرضٌ لا يغتصبها أحد، لكن الحجر يحتاج إلى يدٍ تبنيه. ابدأ بمسكنٍ صغير؛ ثم دع أعمالك، لا لقبك، تعرّف الناس بك.","The land is yours, but stone needs a hand to raise it. Begin with a modest dwelling. Let your deeds, not your title, introduce you to the people."]
		],
		"choices":{"listen":["أستمع لوصية أبي","Listen to my father's counsel"],"ask":["أسأل عن حال أهل الوادي","Ask about the valley's people"]},
		"reactions":{"listen":["أومأ سالم برأسه: «ذلك ما كان يرجوه أبوك؛ أن تسمع قبل أن تأمر».","Salem nods. “That was your father's hope: that you would listen before you command.”"],"ask":["أشار سالم إلى الطريق: «الناس يحملون همومًا لا تراها من أسوار الدار. اخرج إليهم حين تستوي أمورك».","Salem points toward the road. “People carry burdens you cannot see from behind these walls. Go among them once your house is in order.”"]}
	},
	"first-home":{
		"title":["الأرض التي تستحق العناء","Land Worth the Toil"],
		"dialogue":[
			["الراوي","Narrator","عندما تُقام أول لبنة، تتبدّل الأرض التي ورثتها. تستقر فيها الأسرة، ويصبح لك موضع تحمي فيه المؤونة وتدير أعمالك.","When the first stones are laid, the land you inherited changes. Your household can settle here, and you have somewhere to store provisions and oversee your work."],
			["عمّ سالم","Salem","لا نحتاج قصرًا اليوم. يكفينا سقفٌ ثابت وماءٌ عذب. إن خرجت إلى السوق، فاحرص على أن يعرفك أهل الوادي بما تفي به من وعد.","We need no palace today. A roof that holds and fresh water are enough. When you go to market, let the people know you by the promises you keep."],
			["أنت","You","سأبني الدار خطوةً خطوة، ولن أبيع ما ورثت لمجرد أن أبدو غنيًا أمام الناس.","I will build this house step by step. I will not sell my inheritance simply to look wealthy before others."]
		],
		"choices":{"repair":["أُعطي إصلاح الدار الأولوية","Put the dwelling first"],"welcome":["أتعاهد حسن الجوار","Commit to good neighborliness"]},
		"reactions":{"repair":["قال سالم: «من ثبت أساسه ثبت بناؤه. لا خجل في البداية المتواضعة».","Salem says, “A sound foundation holds the building. There is no shame in a modest beginning.”"],"welcome":["ابتسم سالم: «قد تسندك كلمة جارٍ في يومٍ تعجز فيه خزائن الذهب».","Salem smiles. “A neighbor’s word may sustain you on a day when chests of gold cannot.”"]}
	},
	"market-request":{
		"title":["أكياس القمح المفقودة","The Missing Grain"],
		"dialogue":[
			["الراوي","Narrator","من بين أخبار السوق يصل إلى دارك طلبٌ من ليان، ابنة إحدى الأسر التي تعتمد على الحبوب للتجارة والمعيشة. لم تأتِ تطلب صدقة، بل تريد حقًا مسلوبًا.","Among the market's news comes a request from Layan, whose family depends on grain for trade and livelihood. She does not ask for charity. She asks for what is owed."],
			["ليان","Layan","سلّم أهلي مؤونتهم إلى مخزن التاجر برهان، ووعدهم بإيصالها بعد جني القمح. مرّ الموسم، وأنكر الكمية التي تسلّمها. لدينا شهود، ولكن الناس يخافون أن يتكلموا أمامه.","My family entrusted their grain to the trader Burhan. He promised to return it after harvest. The season passed, and he denied the amount received. We have witnesses, but people fear speaking before him."],
			["أنت","You","لا أريد أن أظلم رجلًا وأنا أرفع الظلم عن غيره. هل بين أيديكم سجلّ أو علامةٌ على الأكياس؟","I do not wish to wrong a man while seeking justice for another. Is there a record or a mark on the sacks?"],
			["ليان","Layan","صاحب الميزان رأى التسليم، وعلى الصك ختم المخزن. ساعدنا في الطريق الذي يثبت حقنا؛ القرار ليس لك وحدك ولا لي وحدي.","The keeper of the scales witnessed the delivery, and the store's seal is on the receipt. Help us find a way to prove our claim. The decision is neither yours alone nor mine."]
		],
		"choices":{"hear-witnesses":["أبدأ بسماع الشهود","Begin by hearing witnesses"],"inspect-ledger":["أبدأ بطلب الصك والسجل","Begin with receipt and ledger"]},
		"reactions":{"hear-witnesses":["قالت ليان: «الشهادة أمانة، وسأحرص على ألا ندفع أحدًا إلى ما لا يريد».","Layan says, “Testimony is a trust. I will not press anyone to speak against their wishes.”"],"inspect-ledger":["قالت ليان: «إن اتفقت العلامات والأرقام، كان لنا قولٌ نستند إليه بدل الشائعات».","Layan says, “If seals and figures agree, we can stand on something stronger than rumors.”"]}
	},
	"council-petition":{
		"title":["حقٌ لا يُشترى","A Right That Cannot Be Bought"],
		"dialogue":[
			["الراوي","Narrator","كبرت الدار بما صنعت يداك، وأصبح لاستضافة الناس فيها متسع. عاد إليك خبرٌ من السوق: شاهدٌ مستعدٌ للكلام، وصكٌّ قديمٌ ظهر في صندوق الأسرة. ما زال التاجر ينكر.","Your dwelling has grown through your work, and it now has room to receive neighbors. News comes from the market: a witness is willing to speak, and an old receipt has been found in the family's chest. The trader still denies the claim."],
			["عمّ سالم","Salem","إن دخلت الخصومة غضبانًا أضعت الحق وإن كان معك. اترك للناس كرامتهم، واطلب رأيًا يسمعه الطرفان.","If you enter the dispute in anger, you may lose the right even when it is yours. Leave people their dignity, and seek a hearing both sides can attend."],
			["ليان","Layan","لا أريد الانتقام. أريد أن يعود القمح إلى أصحابه، وأن لا يضطر أبي غدًا إلى بيع أرضه. إن اتفقنا على الطريق، فلنحمل القضـية بأسمائنا جميعًا.","I do not want revenge. I want the grain returned, so my father need not sell his land tomorrow. If we agree on a path, let us carry the claim in all our names."],
			["أنت","You","سنطلب الإنصاف، ونحفظ الأدلة. لن أعدكم بما لم يتحقق، لكنني لن أتجاهل ما سمعته اليوم.","We will seek justice and preserve the evidence. I promise no outcome that has not yet been achieved, but I will not ignore what I heard today."]
		],
		"choices":{"joint-petition":["أُعدّ طلبًا مشتركًا لمجلس القرية","Prepare a joint petition to the council"],"peaceful-mediation":["أطلب وساطة تحفظ حقوق الطرفين","Seek mediation that protects both sides"]},
		"reactions":{"joint-petition":["اتفقت ليان معك على إعداد طلبٍ بأسماء أصحابه. بقي سماع القضية؛ لم تُردّ المؤونة بعد.","Layan agrees to prepare a petition in the claimants' names. The case remains to be heard; the grain has not yet been returned."],"peaceful-mediation":["وافقت ليان على البحث عن وسيطٍ يلتزم بأدلة القضية. بقي قبول الطرف الآخر؛ لم تُحسم الخصومة بعد.","Layan agrees to seek a mediator bound by evidence. The other party must still agree; the dispute is not yet resolved."]}
	}
}
static func local(pair:Array,lang:String)->String:
	return str(pair[0] if lang=="ar" else pair[1])
static func reaction(beat:String,choice:String,lang:String)->String:
	if not BEATS.has(beat) or not BEATS[beat].reactions.has(choice):return ""
	return local(BEATS[beat].reactions[choice],lang)
