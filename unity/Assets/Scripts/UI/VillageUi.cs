using System;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using LordsOfTheValley.Input;
using LordsOfTheValley.Session;
using LordsOfTheValley.World;

namespace LordsOfTheValley.UI
{
    // In-game UI only: all actions are bound to the actual account/session controller.
    // No preview-server, fake account, store, resources or warfare shortcuts.
    public sealed class VillageUi:MonoBehaviour
    {
        private static readonly Color Panel=new Color32(30,26,22,244),Edge=new Color32(130,101,58,255),
            Ink=new Color32(244,231,199,255),Muted=new Color32(194,177,149,255),Accent=new Color32(111,81,43,255),
            Dark=new Color32(44,37,30,255);
        private Font font;private Canvas canvas;private RectTransform safe,screen,overlay;
        private Text notice,status,interaction,online;private Image stick,knob;private Button interactButton;
        private InputField email,password,nameField,family;
        private string language;private int face,hair,robe,crest;
        private VillageGame game;private VillageTouchInput touch;
        private string mode="";private bool lockUi;
        private readonly string[] faceIds={"face01","face02","face03"},hairIds={"hair01","hair02","hair03"},robeIds={"robe01","robe02","robe03"},crestIds={"palm","moon","spring","mountain"};
        public string Language=>language;
        private bool Arabic=>language=="ar";
        public string L(string ar,string en)=>Arabic?ArabicText.Shape(ar):en;
        public void Initialize(VillageGame controller,VillageTouchInput controls,Font typeface)
        {
            game=controller;touch=controls;font=typeface;
            language=PlayerPrefs.GetString("lotv_language",Application.systemLanguage==SystemLanguage.Arabic?"ar":"en");
            var go=new GameObject("LOTV interface",typeof(RectTransform),typeof(Canvas),typeof(CanvasScaler),typeof(GraphicRaycaster));
            go.transform.SetParent(transform,false);canvas=go.GetComponent<Canvas>();canvas.renderMode=RenderMode.ScreenSpaceOverlay;
            var scaler=go.GetComponent<CanvasScaler>();scaler.uiScaleMode=CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution=new Vector2(1280,720);scaler.matchWidthOrHeight=.5f;
            safe=Rect(go.transform,"Safe area",Vector2.zero,Vector2.one,Vector2.zero,Vector2.zero);
            if(!FindFirstObjectByType<EventSystem>())new GameObject("Input event system",typeof(EventSystem),typeof(StandaloneInputModule));
        }
        private RectTransform Rect(Transform parent,string title,Vector2 min,Vector2 max,Vector2 offsetMin,Vector2 offsetMax)
        {
            var go=new GameObject(title,typeof(RectTransform));var r=go.GetComponent<RectTransform>();
            r.SetParent(parent,false);r.anchorMin=min;r.anchorMax=max;r.offsetMin=offsetMin;r.offsetMax=offsetMax;return r;
        }
        private RectTransform Box(Transform parent,string title,float x,float y,float w,float h,Color color,bool raycast=true)
        {
            var r=Rect(parent,title,new Vector2(0,1),new Vector2(0,1),new Vector2(x,-y-h),new Vector2(x+w,-y));
            var i=r.gameObject.AddComponent<Image>();i.color=color;i.raycastTarget=raycast;return r;
        }
        private Text Label(Transform parent,string title,string value,int size,float x,float y,float w,float h,Color color,TextAnchor align=TextAnchor.MiddleCenter)
        {
            var r=Rect(parent,title,new Vector2(0,1),new Vector2(0,1),new Vector2(x,-y-h),new Vector2(x+w,-y));
            var text=r.gameObject.AddComponent<Text>();text.font=font;text.fontSize=size;text.text=value;text.color=color;
            text.alignment=align;text.raycastTarget=false;text.horizontalOverflow=HorizontalWrapMode.Wrap;text.verticalOverflow=VerticalWrapMode.Truncate;return text;
        }
        private Button Button(Transform parent,string title,string value,float x,float y,float w,float h,Action click,bool primary=false)
        {
            var r=Box(parent,title,x,y,w,h,primary?Accent:Dark);
            var b=r.gameObject.AddComponent<Button>();b.targetGraphic=r.GetComponent<Image>();
            var colors=b.colors;colors.normalColor=Color.white;colors.highlightedColor=new Color(.92f,.85f,.72f);colors.pressedColor=new Color(.76f,.65f,.47f);b.colors=colors;
            Label(r,title+" text",value,20,8,0,w-16,h,Ink);
            if(click!=null)b.onClick.AddListener(()=>{if(!lockUi)click();});
            return b;
        }
        private InputField Field(Transform parent,string title,string hint,float x,float y,float w,bool secret=false)
        {
            var r=Box(parent,title,x,y,w,52,Dark);
            var input=r.gameObject.AddComponent<InputField>();
            var value=Label(r,title+" value","",21,12,0,w-24,52,Ink,TextAnchor.MiddleLeft);
            var placeholder=Label(r,title+" hint",hint,19,12,0,w-24,52,Muted,Arabic?TextAnchor.MiddleRight:TextAnchor.MiddleLeft);
            input.textComponent=value;input.placeholder=placeholder;input.targetGraphic=r.GetComponent<Image>();
            input.lineType=InputField.LineType.SingleLine;input.characterLimit=secret?128:100;
            input.contentType=secret?InputField.ContentType.Password:InputField.ContentType.Standard;
            input.shouldHideMobileInput=false;
            return input;
        }
        private RectTransform CenterPanel(string name,float w,float h,bool right=false)
        {
            var p=Rect(screen,name,right?new Vector2(1,.5f):new Vector2(.5f,.5f),right?new Vector2(1,.5f):new Vector2(.5f,.5f),
                right?new Vector2(-w-28,-h/2):new Vector2(-w/2,-h/2),right?new Vector2(-28,h/2):new Vector2(w/2,h/2));
            p.gameObject.AddComponent<Image>().color=Panel;Box(p,"Top border",0,0,w,3,Edge,false);return p;
        }
        private void Reset(string next)
        {
            mode=next;lockUi=false;if(screen)Destroy(screen.gameObject);if(overlay)Destroy(overlay.gameObject);
            overlay=null;screen=Rect(safe,"View "+next,Vector2.zero,Vector2.one,Vector2.zero,Vector2.zero);
            notice=status=online=interaction=null;interactButton=null;stick=knob=null;touch.SetBlocked(next!="world");touch.SetMovementBlocked(next!="world");
        }
        private void ToggleLanguage()
        {
            language=Arabic?"en":"ar";PlayerPrefs.SetString("lotv_language",language);
            if(mode=="login")Login();else if(mode=="verify")Verify();else if(mode=="creation")Creation();else game.RefreshHud();
        }
        public void Loading(string ar,string en)
        {
            Reset("loading");var p=CenterPanel("Connection",440,130);
            Label(p,"Title",L(ar,en),24,14,19,412,92,Ink);
        }
        // A real disconnect is visible; no fake player state is granted.
        // Keep the 3D camera available after a prior successful admission.
        public void Reconnecting(bool hasAvatar,bool restoringAccount,bool attempting)
        {
            Reset("reconnect");
            var p=Rect(screen,"Reconnect panel",new Vector2(.5f,1),new Vector2(.5f,1),new Vector2(-230,-200),new Vector2(230,-16));
            p.gameObject.AddComponent<Image>().color=Panel;
            Label(p,"Status",attempting?L("جارٍ الاتصال بالوادي","Connecting to the valley"):L("الاتصال غير متاح","Connection unavailable"),24,16,12,428,40,Ink);
            Label(p,"Authority",hasAvatar?L("الحركة محفوظة حتى يعود الاتصال","Movement paused until connection returns"):L("لم يتم فقدان حسابك بسبب الشبكة","Your account is not lost due to a network error"),17,16,58,428,44,Muted);
            var retry=Button(p,"Retry",L("إعادة الاتصال","Retry connection"),20,116,204,48,restoringAccount?(Action)game.RetryAccount:game.RetryConnection,true);
            retry.interactable=!attempting;
            Button(p,"Sign out",L("تسجيل خروج","Sign out"),236,116,204,48,game.SignOut).interactable=!attempting;
            touch.SetMovementBlocked(true);touch.SetBlocked(!hasAvatar);
        }
        public void Login(string reason=null)
        {
            Reset("login");var p=CenterPanel("Welcome",492,490);
            Label(p,"Game name",L("سادة الوادي","Lords of the Valley"),36,20,22,452,51,Ink);
            Label(p,"Account",L("ادخل بحسابك في الوادي","Enter your valley account"),19,24,82,444,32,Muted);
            email=Field(p,"Email",L("البريد الإلكتروني","Email"),36,127,420);
            email.contentType=InputField.ContentType.EmailAddress;
            password=Field(p,"Password",L("كلمة المرور","Password"),36,190,420,true);
            Button(p,"Sign in",L("تسجيل الدخول","Sign in"),36,263,420,54,()=>game.SignIn(email.text,password.text,false),true);
            Button(p,"Create",L("إنشاء حساب","Create account"),36,328,202,48,()=>game.SignIn(email.text,password.text,true));
            Button(p,"Reset",L("نسيت كلمة المرور","Reset password"),250,328,206,48,()=>game.ResetPassword(email.text));
            Button(p,"Language",Arabic?"English":ArabicText.Shape("العربية"),155,429,182,40,ToggleLanguage);
            notice=Label(p,"Message",reason??"",17,32,380,428,44,Muted);
        }
        public void Verify()
        {
            Reset("verify");var p=CenterPanel("Email verification",490,340);
            Label(p,"Title",L("تحقق من بريدك","Verify your email"),30,20,28,450,45,Ink);
            Label(p,"Message",L("افتح رسالة التفعيل في بريدك ثم عد إلى القرية","Open the verification email, then return to the valley."),21,30,82,430,72,Muted);
            Button(p,"Verified",L("لقد تحققت","I verified my email"),35,168,420,54,game.CheckVerification,true);
            Button(p,"Resend",L("إعادة إرسال الرسالة","Resend email"),35,231,200,45,game.ResendVerification);
            Button(p,"Sign out",L("خروج","Sign out"),250,231,205,45,game.SignOut);
            notice=Label(p,"Notice","",17,20,281,450,50,Muted);
        }
        public void Creation()
        {
            Reset("creation");var p=CenterPanel("Family creation",470,638,true);
            Label(p,"Title",L("أسّس عائلتك","Found your family"),29,18,17,434,46,Ink);
            nameField=Field(p,"Player name",L("اسم الشخصية","Character name"),25,76,420);
            family=Field(p,"Family name",L("اسم العائلة","Family name"),25,138,420);
            nameField.characterLimit=28;family.characterLimit=28;
            Cycle(p,"Face","الوجه","Face",204,()=>face=(face+1)%3,()=>face+1);
            Cycle(p,"Hair","غطاء الرأس","Headwear",261,()=>hair=(hair+1)%3,()=>hair+1);
            Cycle(p,"Robe","الثوب","Clothing",318,()=>robe=(robe+1)%3,()=>robe+1);
            var sig=Button(p,"Crest",L("شعار العائلة: النخلة","Family crest: Palm"),25,375,420,46,()=>{
                crest=(crest+1)%4;var labelsAr=new[]{"النخلة","الهلال","النبع","الجبل"};var labelsEn=new[]{"Palm","Crescent","Spring","Mountain"};
                p.transform.Find("Crest").GetComponentInChildren<Text>().text=L("شعار العائلة: "+labelsAr[crest],"Family crest: "+labelsEn[crest]);});
            Button(p,"Confirm",L("الدخول إلى الوادي","Enter the valley"),25,446,420,55,()=>{
                var creation=new VillageCreation{playerName=nameField.text,familyName=family.text,language=language,
                    face=faceIds[face],hair=hairIds[hair],clothing=robeIds[robe],crest=crestIds[crest]};
                game.CreateFamily(creation);
            },true);
            Button(p,"Exit",L("تسجيل خروج","Sign out"),25,518,202,42,game.SignOut);
            Button(p,"Language",Arabic?"English":ArabicText.Shape("العربية"),243,518,202,42,ToggleLanguage);
            notice=Label(p,"Notice","",17,20,567,430,62,Muted);
            game.PreviewAppearance(faceIds[face],hairIds[hair],robeIds[robe]);
        }
        private void Cycle(RectTransform p,string title,string ar,string en,float y,Action next,Func<int> value)
        {
            Label(p,title,L(ar,en),20,25,y,220,46,Muted,Arabic?TextAnchor.MiddleRight:TextAnchor.MiddleLeft);
            var b=Button(p,title+" Choice",value().ToString()+" / 3",276,y,169,46,()=>{
                next();p.transform.Find(title+" Choice").GetComponentInChildren<Text>().text=value().ToString()+" / 3";
                game.PreviewAppearance(faceIds[face],hairIds[hair],robeIds[robe]);
            });
        }
        public void World(VillageMembership member)
        {
            Reset("world");
            var top=Rect(screen,"Village header",new Vector2(0,1),new Vector2(0,1),new Vector2(16,-92),new Vector2(340,-16));
            top.gameObject.AddComponent<Image>().color=new Color(Panel.r,Panel.g,Panel.b,.78f);top.GetComponent<Image>().raycastTarget=false;
            Label(top,"Village",Arabic?ArabicText.Shape(member.villageName.ar):member.villageName.en,25,12,4,300,37,Ink,TextAnchor.MiddleLeft);
            Label(top,"Family",L("عائلة "+member.familyName,member.familyName+" family"),17,12,42,216,28,Muted,TextAnchor.MiddleLeft);
            online=Label(top,"Presence","",17,234,42,82,28,Ink);
            var actions=Rect(screen,"Right HUD",Vector2.one,Vector2.one,new Vector2(-186,-88),new Vector2(-16,-16));
            Button(actions,"Settings",L("الإعدادات","Settings"),0,0,170,48,Settings);
            status=Label(top,"Status","",15,4,76,316,32,Muted);
            var bottom=Rect(screen,"Actions",new Vector2(1,0),new Vector2(1,0),new Vector2(-270,18),new Vector2(-16,158));
            interactButton=Button(bottom,"Interact","",0,0,254,60,game.InteractNearest,true);interaction=interactButton.GetComponentInChildren<Text>();
            var run=Button(bottom,"Run",L("ركض","Run"),0,75,119,55,null);
            var t=run.gameObject.AddComponent<EventTrigger>();t.triggers=new System.Collections.Generic.List<EventTrigger.Entry>();
            var down=new EventTrigger.Entry{eventID=EventTriggerType.PointerDown};down.callback.AddListener(_=>touch.SetSprint(true));t.triggers.Add(down);
            var up=new EventTrigger.Entry{eventID=EventTriggerType.PointerUp};up.callback.AddListener(_=>touch.SetSprint(false));t.triggers.Add(up);
            var exit=new EventTrigger.Entry{eventID=EventTriggerType.PointerExit};exit.callback.AddListener(_=>touch.SetSprint(false));t.triggers.Add(exit);
            Button(bottom,"Center",L("الكاميرا","Camera"),134,75,120,55,game.CenterCamera);
            var j=Rect(screen,"Joystick base",Vector2.zero,Vector2.zero,new Vector2(44,42),new Vector2(194,192));
            stick=j.gameObject.AddComponent<Image>();stick.sprite=Circle();stick.color=new Color(1,.90f,.73f,.19f);stick.raycastTarget=false;
            var k=Rect(j,"Handle",new Vector2(.5f,.5f),new Vector2(.5f,.5f),new Vector2(-29,-29),new Vector2(29,29));
            knob=k.gameObject.AddComponent<Image>();knob.sprite=stick.sprite;knob.color=new Color(1,.90f,.73f,.62f);knob.raycastTarget=false;
            SetInteraction("",false);
        }
        private static Sprite circle;
        private static Sprite Circle()
        {
            if(circle)return circle;var t=new Texture2D(128,128,TextureFormat.RGBA32,false);
            for(int y=0;y<128;y++)for(int x=0;x<128;x++){
                float d=Vector2.Distance(new Vector2(x,y),new Vector2(63.5f,63.5f));t.SetPixel(x,y,new Color(1,1,1,Mathf.Clamp01(64-d)));
            }
            t.Apply();circle=Sprite.Create(t,new Rect(0,0,128,128),new Vector2(.5f,.5f));return circle;
        }
        public void SetPresence(int count){if(online)online.text=count+" / 4";}
        public void SetInteraction(string label,bool enabled){if(interactButton){interactButton.gameObject.SetActive(enabled);interaction.text=label;}}
        public void Busy(bool value){lockUi=value;}
        public void Message(string ar,string en){if(notice)notice.text=L(ar,en);else if(status)status.text=L(ar,en);}
        public void Merchant()
        {
            CloseOverlay();touch.SetBlocked(true);
            overlay=Rect(safe,"Merchant dialogue",Vector2.zero,Vector2.one,Vector2.zero,Vector2.zero);
            var p=Rect(overlay,"Dialogue",new Vector2(.5f,.5f),new Vector2(.5f,.5f),new Vector2(-270,-135),new Vector2(270,135));p.gameObject.AddComponent<Image>().color=Panel;
            Label(p,"Merchant",L("تاجر القرية","Village merchant"),28,18,18,504,48,Ink);
            Label(p,"Greeting",L("مرحبًا بك في سوق الوادي. هنا يجتمع أهل القرية وتُعرض بضائعهم.","Welcome to the valley market. The villagers gather here and display their goods."),22,30,77,480,103,Muted);
            Button(p,"Return",L("العودة إلى السوق","Back to the market"),145,195,250,52,CloseOverlay,true);
        }
        private void Settings()
        {
            CloseOverlay();touch.SetBlocked(true);overlay=Rect(safe,"Settings",Vector2.zero,Vector2.one,Vector2.zero,Vector2.zero);
            var p=Rect(overlay,"Panel",new Vector2(.5f,.5f),new Vector2(.5f,.5f),new Vector2(-230,-195),new Vector2(230,195));p.gameObject.AddComponent<Image>().color=Panel;
            Label(p,"Title",L("الإعدادات","Settings"),28,15,16,430,44,Ink);
            Button(p,"Language",Arabic?"English":ArabicText.Shape("العربية"),30,75,400,52,()=>{CloseOverlay();ToggleLanguage();});
            Button(p,"Quality",L("جودة متوازنة / عالية","Balanced / High graphics"),30,139,400,52,game.ToggleQuality);
            Button(p,"Sign out",L("تسجيل خروج","Sign out"),30,205,400,52,game.SignOut);
            Button(p,"Resume",L("متابعة اللعب","Resume"),30,271,400,52,CloseOverlay,true);
        }
        private void CloseOverlay(){if(overlay)Destroy(overlay.gameObject);overlay=null;if(mode=="world")touch.SetBlocked(false);}
        private void LateUpdate()
        {
            if(!safe)return;var a=Screen.safeArea;safe.anchorMin=new Vector2(a.xMin/Screen.width,a.yMin/Screen.height);
            safe.anchorMax=new Vector2(a.xMax/Screen.width,a.yMax/Screen.height);safe.offsetMin=safe.offsetMax=Vector2.zero;
            if(stick&&knob)
            {
                if(touch.HasMovementTouch&&RectTransformUtility.ScreenPointToLocalPointInRectangle(screen,touch.StickOrigin,null,out var p))
                    stick.rectTransform.localPosition=p;
                knob.rectTransform.anchoredPosition=touch.Move*51;
            }
        }
    }
}
