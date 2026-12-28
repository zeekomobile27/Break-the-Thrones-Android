using UnityEngine;
using LordsOfTheValley.Input;
using LordsOfTheValley.CameraSystem;
using LordsOfTheValley.Session;

namespace LordsOfTheValley.Avatar
{
    // Client prediction only. No gameplay actions, ownership, economy, or teleport
    // can originate from this motor. It will not start moving without a bound room.
    [RequireComponent(typeof(CharacterController))]
    public sealed class LocalAvatarMotor: MonoBehaviour
    {
        [SerializeField] private VillageTouchInput touch;
        [SerializeField] private ThirdPersonOrbit orbit;
        [SerializeField] private Animator animator;
        [SerializeField] private float walkSpeed=1.65f, runSpeed=3.4f;
        [SerializeField] private float acceleration=9f, deceleration=12f, gravity=19.6f;
        [SerializeField] private float turnSpeed=520;
        private CharacterController controller;
        private IVillageMovementChannel channel;
        private Vector3 horizontal;
        private float vertical;
        private float sendAt;
        private uint sequence,lastAck;
        public void Configure(VillageTouchInput controls,ThirdPersonOrbit camera,Animator animation){touch=controls;orbit=camera;animator=animation;}
        private static readonly int MovingSpeed=Animator.StringToHash("MovingSpeed");
        public void Bind(IVillageMovementChannel authenticatedRoom)
        {
            channel=authenticatedRoom;sequence=lastAck=0;
            horizontal=Vector3.zero;vertical=0;sendAt=0;
            if(animator)animator.SetFloat(MovingSpeed,0);
        }
        private void Awake()=>controller=GetComponent<CharacterController>();
        private void OnDisable(){channel=null;horizontal=Vector3.zero;}
        private void Update()
        {
            if(!touch || !orbit || channel==null) return;
            float dt=Mathf.Min(Time.deltaTime,.05f);
            if(channel.TryReadCorrection(out var pose) && pose.LastInputSequence>=lastAck)
            {
                lastAck=pose.LastInputSequence;
                Vector3 difference=pose.Position-transform.position;difference.y=0;
                if(difference.sqrMagnitude>2.25f)
                {
                    controller.enabled=false;
                    transform.SetPositionAndRotation(new Vector3(pose.Position.x,transform.position.y,pose.Position.z),Quaternion.Euler(0,pose.Yaw,0));
                    controller.enabled=true;horizontal=Vector3.zero;
                }
                else if(difference.sqrMagnitude>.04f)
                    controller.Move(Vector3.ClampMagnitude(difference,3f*dt));
            }
            Vector2 input=channel.CanPredict?touch.Move:Vector2.zero;
            Vector3 targetDirection=Quaternion.Euler(0,orbit.Yaw,0)*new Vector3(input.x,0,input.y);
            Vector3 target=targetDirection*(touch.Sprint?runSpeed:walkSpeed);
            if(targetDirection.sqrMagnitude>.001f)
                transform.rotation=Quaternion.RotateTowards(transform.rotation,Quaternion.LookRotation(targetDirection),turnSpeed*dt);
            horizontal=Vector3.MoveTowards(horizontal,target,(target.sqrMagnitude>.001f?acceleration:deceleration)*dt);
            vertical=controller.isGrounded ? -.9f : Mathf.Max(-14f,vertical-gravity*dt);
            controller.Move((horizontal+Vector3.up*vertical)*dt);
            if(animator) animator.SetFloat(MovingSpeed,horizontal.magnitude,.10f,dt);
            if(channel.CanPredict && Time.unscaledTime>=sendAt)
            {
                sendAt=Time.unscaledTime+.05f;
                // send normalized WORLD direction, never a claimed client position.
                if(channel.TrySendInput(sequence+1,new Vector2(targetDirection.x,targetDirection.z),touch.Sprint))sequence++;
            }
        }
    }
}
