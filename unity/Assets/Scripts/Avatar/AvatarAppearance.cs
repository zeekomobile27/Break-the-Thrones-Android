using UnityEngine;
using LordsOfTheValley.Session;
namespace LordsOfTheValley.Avatar
{
    public sealed class AvatarAppearance:MonoBehaviour
    {
        private float blinkAt,blinkEnd;
        private SkinnedMeshRenderer[] meshes;
        private MaterialPropertyBlock props;
        private void Awake(){meshes=GetComponentsInChildren<SkinnedMeshRenderer>(true);props=new MaterialPropertyBlock();blinkAt=Time.time+Random.Range(2f,5f);}
        public void Apply(string face,string hair,string clothing)
        {
            if(meshes==null)Awake();
            foreach(var r in meshes)
            {
                var m=r.sharedMesh;if(!m)continue;
                for(int i=0;i<m.blendShapeCount;i++){
                    var n=m.GetBlendShapeName(i);
                    if(n.EndsWith("Face02"))r.SetBlendShapeWeight(i,face=="face02"?100:0);
                    else if(n.EndsWith("Face03"))r.SetBlendShapeWeight(i,face=="face03"?100:0);
                }
                var name=r.gameObject.name;
                if(name.Contains("Headwrap_tail"))r.gameObject.SetActive(hair=="hair01");
                if(name.Contains("Wrapped_linen_pleat"))r.gameObject.SetActive(hair!="hair03");
                if(name.Contains("Folded_headwrap")||name.Contains("Headwrap_tail")||name.Contains("Wrapped_linen_pleat"))
                    Tint(r,hair=="hair02"?new Color(.79f,.84f,.81f):hair=="hair03"?new Color(.76f,.57f,.40f):Color.white);
                if(name.Contains("merchant_vest")||name.Contains("Long_folded_robe")||name.Contains("Long_linen_tunic"))
                    Tint(r,clothing=="robe02"?new Color(.63f,.83f,.80f):clothing=="robe03"?new Color(.78f,.71f,.50f):Color.white);
            }
        }
        private void Tint(Renderer r,Color c){r.GetPropertyBlock(props);props.SetColor("_BaseColor",c);r.SetPropertyBlock(props);}
        private void Update()
        {
            if(Time.time>=blinkAt){blinkEnd=Time.time+.18f;blinkAt=Time.time+Random.Range(3f,7f);}
            float w=Time.time<blinkEnd?Mathf.Sin((blinkEnd-Time.time)/.18f*Mathf.PI)*100:0;
            foreach(var r in meshes)if(r&&r.sharedMesh)
                for(int i=0;i<r.sharedMesh.blendShapeCount;i++)if(r.sharedMesh.GetBlendShapeName(i).EndsWith("Blink"))r.SetBlendShapeWeight(i,w);
        }
    }
    public sealed class RemoteAvatar:MonoBehaviour
    {
        public Animator animator;private Vector3 target;private float yaw;private bool initialized;
        public void Push(PlayerPose p)
        {
            target=new Vector3(p.x,transform.position.y,p.z);yaw=p.yaw;
            if(!initialized){transform.SetPositionAndRotation(target,Quaternion.Euler(0,yaw,0));initialized=true;}
        }
        private void Update()
        {
            if(!initialized)return;
            var prev=transform.position;
            if(Physics.Raycast(new Vector3(target.x,4,target.z),Vector3.down,out var hit,5,1<<0,QueryTriggerInteraction.Ignore)) target.y=hit.point.y;
            transform.position=Vector3.Lerp(prev,target,1-Mathf.Exp(-12*Time.deltaTime));
            transform.rotation=Quaternion.Slerp(transform.rotation,Quaternion.Euler(0,yaw,0),1-Mathf.Exp(-14*Time.deltaTime));
            if(animator)animator.SetFloat("MovingSpeed",Mathf.Min(3.4f,Vector3.Distance(prev,transform.position)/Mathf.Max(.001f,Time.deltaTime)),.14f,Time.deltaTime);
        }
    }
    // Residents are NPCs, visibly labelled by role and never counted as players.
    public sealed class VillageResident:MonoBehaviour
    {
        public Vector3[] route;public Animator animator;public float speed=1.0f;public bool merchant;
        private int index;private float stopUntil;
        private void Update()
        {
            if(route==null||route.Length<2){if(animator)animator.SetFloat("MovingSpeed",0);return;}
            if(Time.time<stopUntil){if(animator)animator.SetFloat("MovingSpeed",0,.15f,Time.deltaTime);return;}
            Vector3 d=route[index]-transform.position;d.y=0;
            if(d.magnitude<.12f){index=(index+1)%route.Length;stopUntil=Time.time+2.5f;return;}
            transform.rotation=Quaternion.RotateTowards(transform.rotation,Quaternion.LookRotation(d),260*Time.deltaTime);
            transform.position+=d.normalized*Mathf.Min(speed*Time.deltaTime,d.magnitude);
            if(animator)animator.SetFloat("MovingSpeed",speed,.15f,Time.deltaTime);
        }
    }
}
