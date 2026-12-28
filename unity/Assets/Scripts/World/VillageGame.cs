using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using LordsOfTheValley.Auth;
using LordsOfTheValley.Avatar;
using LordsOfTheValley.CameraSystem;
using LordsOfTheValley.Input;
using LordsOfTheValley.Session;
using LordsOfTheValley.UI;

namespace LordsOfTheValley.World
{
    public sealed class VillageGame:MonoBehaviour
    {
        public TextAsset layoutAsset;public GameObject avatarPrefab;public Font uiFont;
        public ThirdPersonOrbit orbit;public VillageTouchInput controls;public FamilyDoor[] familyDoors;
        public UnityEngine.Camera worldCamera;public AudioSource ambience;
        private VillageUi ui;private RuntimeConfig config;private FirebaseAccount account;private WorldLayout layout;
        private VillageMembership membership;private VillageSocketChannel room;
        private GameObject player,preview;private LocalAvatarMotor motor;
        private readonly List<(VillageResident resident,WorldNameplate label)> residents=new List<(VillageResident,WorldNameplate)>();
        private readonly WorldNameplate[] homes=new WorldNameplate[4];
        private readonly Dictionary<int,WorldNameplate> peerLabels=new Dictionary<int,WorldNameplate>();
        private readonly Dictionary<int,RemoteAvatar> peers=new Dictionary<int,RemoteAvatar>();
        private readonly CancellationTokenSource lifetime=new CancellationTokenSource();
        private bool busy,paused,closing,highQuality,connecting;private float reconnectAt;private int failedConnects,connectionEpoch;private CancellationTokenSource connectAttempt;private int nearestDoor=-1;private bool nearMerchant;
        private string previewFace="face01",previewHair="hair01",previewClothing="robe01";
        private async void Start()
        {
            Application.targetFrameRate=60;Screen.sleepTimeout=SleepTimeout.NeverSleep;
            layout=WorldLayout.Parse(layoutAsset);ui=gameObject.AddComponent<VillageUi>();ui.Initialize(this,controls,uiFont);
            orbit.Configure(controls,(1<<0)|(1<<9));controls.SetBlocked(true);
            int npcIndex=0;
            foreach(var resident in FindObjectsByType<VillageResident>(FindObjectsSortMode.None)){
                resident.GetComponent<AvatarAppearance>()?.Apply(resident.merchant?"face02":npcIndex++%2==0?"face03":"face01",resident.merchant?"hair02":"hair03",resident.merchant?"robe02":"robe03");
                residents.Add((resident,WorldNameplate.Create(resident.transform,new Vector3(0,2.06f,0),worldCamera,uiFont)));
            }
            foreach(var door in familyDoors)if(door)homes[door.seat]=WorldNameplate.Create(door.leaf,new Vector3(0,2.55f,0),worldCamera,uiFont,11);
            worldCamera.transform.SetPositionAndRotation(new Vector3(-7,-.0f+2.1f,-7),Quaternion.LookRotation(new Vector3(-3,.0f,14)));
            await RestoreAccount();
        }
        private async Task RestoreAccount()
        {
            if(busy||closing||paused)return;busy=true;
            try{
                config=RuntimeConfig.Load();if(account==null)account=new FirebaseAccount(config);
                ui.Reconnecting(false,true,true);
                if(await account.Restore()){await AccountReady();}else ui.Login();
            }catch{ui.Reconnecting(false,true,false);}
            finally{busy=false;}
        }
        public async void RetryAccount()=>await RestoreAccount();
        public void RetryConnection(){if(!connecting&&membership!=null)reconnectAt=0;}
        private async Task AccountReady()
        {
            if(!account.Verified){ui.Verify();return;}
            var m=await VillageAdmission.EnterAsync(new Uri(config.callableUrl),await account.GetIdToken(),null);
            if(m.needsCreation){ui.Creation();return;}
            membership=m;await Connect();
        }
        private async Task Run(Func<Task> action)
        {
            if(busy||closing)return;busy=true;ui.Busy(true);
            try{await action();}
            catch(Exception e){
                var code=e.Message;
                if(code=="EMAIL_EXISTS")ui.Message("البريد مسجل بالفعل","Email already registered");
                else if(code.Contains("INVALID_LOGIN")||code.Contains("INVALID_CREDENTIAL")||code.Contains("INVALID_PASSWORD"))ui.Message("البريد أو كلمة المرور غير صحيحة","Email or password is invalid");
                else if(code.Contains("WEAK_PASSWORD"))ui.Message("اختر كلمة مرور أقوى","Choose a stronger password");
                else if(code.Contains("ALREADY_EXISTS"))ui.Message("اسم العائلة موجود داخل القرية","Family name already used in this village");
                else if(code.Contains("INVALID_ARGUMENT"))ui.Message("تحقق من الاسم والاختيارات","Check your name and appearance");
                else if(code.Contains("OPERATION_NOT_ALLOWED"))ui.Message("مزود تسجيل الدخول غير مفعل في Firebase","Sign-in provider is not enabled");
                else ui.Message("تعذر إكمال الطلب، حاول مجددًا","Request unavailable. Try again.");
            }finally{busy=false;ui.Busy(false);}
        }
        public async void SignIn(string email,string password,bool create)=>await Run(async()=>{
            if(account==null){config=RuntimeConfig.Load();account=new FirebaseAccount(config);}
            await account.SignIn(email,password,create);await AccountReady();
        });
        public async void ResetPassword(string email)=>await Run(async()=>{if(account==null){config=RuntimeConfig.Load();account=new FirebaseAccount(config);}await account.ResetPassword(email);ui.Message("إن وُجد الحساب ستصلك رسالة الاستعادة","If the account exists, a reset message will arrive.");});
        public async void CheckVerification()=>await Run(async()=>{await account.Lookup(true);if(!account.Verified)ui.Message("لم يكتمل التحقق بعد","Email is not verified yet");else await AccountReady();});
        public async void ResendVerification()=>await Run(async()=>{await account.SendVerification();ui.Message("تم إرسال طلب التحقق","Verification requested");});
        public async void CreateFamily(VillageCreation creation)=>await Run(async()=>{
            membership=await VillageAdmission.EnterAsync(new Uri(config.callableUrl),await account.GetIdToken(),creation);
            if(membership.needsCreation)throw new InvalidOperationException("INVALID_ARGUMENT");
            await Connect();
        });
        public void PreviewAppearance(string face,string hair,string clothing)
        {
            previewFace=face;previewHair=hair;previewClothing=clothing;
            if(!preview){preview=Instantiate(avatarPrefab,new Vector3(-6,0,-5),Quaternion.Euler(0,180,0));worldCamera.transform.SetPositionAndRotation(new Vector3(-6,1.28f,-8.2f),Quaternion.LookRotation(new Vector3(0,-.12f,1)));}
            preview.GetComponentInChildren<AvatarAppearance>()?.Apply(face,hair,clothing);
        }
        private async Task Connect()
        {
            if(connecting||closing||paused||membership==null)return;
            connecting=true;int epoch=connectionEpoch;var expected=membership;
            using var attempt=CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);connectAttempt=attempt;
            VillageSocketChannel joined=null;
            SuspendRoom();ui.Reconnecting(player!=null,false,true);
            try{
                joined=await VillageSocketChannel.ConnectAsync(new Uri(config.roomUrl),await account.GetIdToken(true),layout.sceneRevision,expected,0,attempt.Token);
                if(closing||paused||epoch!=connectionEpoch||membership!=expected)return;
                if(!joined.TryReadCorrection(out var initial))throw new InvalidOperationException("SPAWN_NOT_RECEIVED");
                if(preview)Destroy(preview);preview=null;
                var p=initial.Position;
                if(Physics.Raycast(p+Vector3.up*4,Vector3.down,out var hit,6,1<<0,QueryTriggerInteraction.Ignore))p.y=hit.point.y+.025f;
                if(!player){
                    player=new GameObject("My family avatar");player.layer=8;player.transform.position=p;
                    var cc=player.AddComponent<CharacterController>();cc.height=1.78f;cc.radius=.32f;cc.center=new Vector3(0,.89f,0);cc.stepOffset=.29f;cc.slopeLimit=48;
                    var visual=Instantiate(avatarPrefab,player.transform);visual.transform.localPosition=Vector3.zero;SetLayer(visual,8);
                    visual.GetComponentInChildren<AvatarAppearance>()?.Apply(expected.face,expected.hair,expected.clothing);
                    motor=player.AddComponent<LocalAvatarMotor>();motor.Configure(controls,orbit,visual.GetComponentInChildren<Animator>());
                    orbit.Bind(player.transform,initial.Yaw);
                }else{
                    var cc=player.GetComponent<CharacterController>();cc.enabled=false;
                    player.transform.SetPositionAndRotation(p,Quaternion.Euler(0,initial.Yaw,0));cc.enabled=true;
                }
                room=joined;joined=null;motor.Bind(room);failedConnects=0;
                ui.World(expected);UpdateWorldLabels();controls.SetMovementBlocked(false);controls.SetBlocked(false);
                if(ambience&&!ambience.isPlaying)ambience.Play();
            }catch(Exception e){
                if(closing||paused||epoch!=connectionEpoch||membership!=expected)return;
                if(FirebaseAccount.SessionInvalid(e)){SignOut();ui.Message("انتهت جلسة الحساب، سجّل الدخول من جديد","Account session ended; sign in again");return;}
                SuspendRoom();failedConnects=Math.Min(failedConnects+1,4);reconnectAt=Time.unscaledTime+Mathf.Min(20,2*Mathf.Pow(2,failedConnects-1));
                ui.Reconnecting(player!=null,false,false);
            }finally{
                joined?.Dispose();if(connectAttempt==attempt)connectAttempt=null;connecting=false;
            }
        }
        private static void SetLayer(GameObject go,int layer){foreach(var t in go.GetComponentsInChildren<Transform>(true))t.gameObject.layer=layer;}
        private async void Update()
        {
            if(closing||paused||membership==null||busy||connecting)return;
            if(room==null||!room.CanPredict){
                if(room!=null){SuspendRoom();ui.Reconnecting(player!=null,false,false);reconnectAt=Time.unscaledTime+1;}
                if(Time.unscaledTime>=reconnectAt){busy=true;try{await Connect();}finally{busy=false;}}return;
            }
            if(!player)return;
            var poses=room.ReadPlayers();ui.SetPresence(poses.Length==0?1:poses.Length);
            var active=new HashSet<int>();
            foreach(var p in poses){
                if(p.seat==membership.ownSeat)continue; active.Add(p.seat);
                if(!peers.TryGetValue(p.seat,out var remote)){
                    var go=Instantiate(avatarPrefab,new Vector3(p.x,0,p.z),Quaternion.Euler(0,p.yaw,0));SetLayer(go,8);
                    go.GetComponentInChildren<AvatarAppearance>()?.Apply(p.appearance?.face,p.appearance?.hair,p.appearance?.clothing);
                    remote=go.AddComponent<RemoteAvatar>();remote.animator=go.GetComponentInChildren<Animator>();peers[p.seat]=remote;
                    peerLabels[p.seat]=WorldNameplate.Create(go.transform,new Vector3(0,2.05f,0),worldCamera,uiFont);
                }
                remote.Push(p);
                var plate=peerLabels[p.seat];plate.SetText(ArabicText.Shape(p.playerName));plate.Show(true);
                if(homes[p.seat]){homes[p.seat].SetText(ui.L("عائلة "+p.familyName,p.familyName+" family"));homes[p.seat].Show(true);}
            }
            var gone=new List<int>();foreach(var entry in peers)if(!active.Contains(entry.Key))gone.Add(entry.Key);
            foreach(int seat in gone){Destroy(peers[seat].gameObject);peers.Remove(seat);peerLabels.Remove(seat);}
            var doors=room.ReadDoors();foreach(var door in familyDoors)if(door)door.SetOpen(doors[door.seat]);
            var d=layout.doors[membership.ownSeat];nearestDoor=Vector2.Distance(new Vector2(player.transform.position.x,player.transform.position.z),new Vector2(d.point.x,d.point.z))<1.9f?d.seat:-1;
            nearMerchant=Vector2.Distance(new Vector2(player.transform.position.x,player.transform.position.z),new Vector2(layout.merchant.x,layout.merchant.z))<layout.merchant.radius;
            if(nearestDoor>=0)ui.SetInteraction(doors[nearestDoor]?ui.L("إغلاق الباب","Close door"):ui.L("فتح الباب","Open door"),true);
            else ui.SetInteraction(ui.L("تحدث إلى التاجر","Speak to merchant"),nearMerchant);
            if(room.TryReadInteraction(out var code,out var ok)){
                if(ok&&code=="merchant-greeting")ui.Merchant();
                else if(!ok)ui.Message(code=="door-obstructed"?"الباب محجوب":"تعذر التفاعل",code=="door-obstructed"?"Door is obstructed":"Interaction unavailable");
            }
        }
        public void InteractNearest(){if(room==null)return;if(nearestDoor>=0)room.TryInteract("door",nearestDoor);else if(nearMerchant)room.TryInteract("merchant",-1);}
        public void CenterCamera()=>orbit.CenterBehindPlayer();
        private void UpdateWorldLabels(){
            foreach(var item in residents){
                item.label.SetText(item.resident.merchant?ui.L("تاجر القرية","Village merchant"):ui.L("من أهل القرية","Village resident"));item.label.Show(true);
            }
            if(membership?.occupants!=null)for(int i=0;i<4;i++){
                if(!homes[i])continue;var occupant=membership.occupants[i];
                homes[i].SetText(occupant==null||string.IsNullOrWhiteSpace(occupant.familyName)?ui.L("منزل غير مأهول","Unoccupied home"):ui.L("عائلة "+occupant.familyName,occupant.familyName+" family"));
                homes[i].Show(true);
            }
        }
        public void RefreshHud(){if(membership!=null){ui.World(membership);UpdateWorldLabels();}}
        public void ToggleQuality(){highQuality=!highQuality;Application.targetFrameRate=highQuality?60:30;if(UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline is UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset urp){urp.renderScale=highQuality?1f:.85f;urp.shadowDistance=highQuality?40:24;}ui.Message(highQuality?"جودة عالية":"جودة متوازنة",highQuality?"High graphics":"Balanced graphics");}
        private void SuspendRoom()
        {
            controls?.SetMovementBlocked(true);motor?.Bind(null);room?.Dispose();room=null;nearestDoor=-1;nearMerchant=false;
            foreach(var p in peers.Values)if(p)Destroy(p.gameObject);peers.Clear();peerLabels.Clear();
        }
        private void ReleaseAvatar()
        {
            SuspendRoom();controls?.SetBlocked(true);if(player)Destroy(player);player=null;motor=null;
            foreach(var item in residents)if(item.label)item.label.Show(false);foreach(var plate in homes)if(plate)plate.Show(false);
        }
        public void SignOut(){connectionEpoch++;connectAttempt?.Cancel();membership=null;ReleaseAvatar();if(preview)Destroy(preview);preview=null;account?.SignOut();ui.Login();}
        private void OnApplicationPause(bool pause){
            paused=pause;
            if(pause){connectionEpoch++;connectAttempt?.Cancel();SuspendRoom();controls?.SetBlocked(true);if(ambience)ambience.Pause();}
            else reconnectAt=Time.unscaledTime+1;
        }
        private void OnDestroy(){closing=true;connectionEpoch++;lifetime.Cancel();ReleaseAvatar();lifetime.Dispose();}
    }
}
