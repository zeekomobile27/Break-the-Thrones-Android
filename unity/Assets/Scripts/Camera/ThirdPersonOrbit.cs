using UnityEngine;
using LordsOfTheValley.Input;

namespace LordsOfTheValley.CameraSystem
{
    // Third-person orbit with world collision. Avatar layer must be excluded from worldMask.
    [RequireComponent(typeof(UnityEngine.Camera))]
    public sealed class ThirdPersonOrbit : MonoBehaviour
    {
        [SerializeField] private Transform follow;
        [SerializeField] private VillageTouchInput touch;
        [SerializeField] private LayerMask worldMask;
        [SerializeField] private float shoulderHeight=1.48f;
        [SerializeField] private float minDistance=1.5f, maxDistance=4.5f, distance=3.1f;
        [SerializeField] private float sphereRadius=.17f;
        [SerializeField] private float returnSmoothTime=.12f;
        private Vector3 pivotVelocity;
        private Vector3 pivot;
        private float yaw, pitch=7f, actualDistance, distanceVelocity;
        private bool initialized;

        public float Yaw => yaw;
        public void Configure(VillageTouchInput controls,LayerMask mask){touch=controls;worldMask=mask;}
        public void Bind(Transform avatar, float initialYaw)
        {
            follow=avatar; yaw=initialYaw;initialized=false;
        }
        public void CenterBehindPlayer()
        {
            if(follow) yaw=follow.eulerAngles.y;
        }
        private void LateUpdate()
        {
            if(!follow || !touch) return;
            if(!initialized)
            {
                pivot=follow.position+Vector3.up*shoulderHeight;actualDistance=distance;initialized=true;
            }
            yaw=Mathf.Repeat(yaw+touch.LookDelta.x*180,360);
            pitch=Mathf.Clamp(pitch-touch.LookDelta.y*180,-16f,38f);
            distance=Mathf.Clamp(distance-touch.ZoomDelta*5,minDistance,maxDistance);
            var dt=Time.unscaledDeltaTime;
            pivot=Vector3.SmoothDamp(pivot,follow.position+Vector3.up*shoulderHeight,ref pivotVelocity,.045f,Mathf.Infinity,dt);
            Quaternion q=Quaternion.Euler(pitch,yaw,0);
            Vector3 back=q*Vector3.back;
            float safe=distance;
            if(Physics.SphereCast(pivot,sphereRadius,back,out var hit,distance,worldMask,QueryTriggerInteraction.Ignore))
                safe=Mathf.Max(.10f,hit.distance-.07f);
            // Never smooth into an obstacle: retreat instantly, return softly.
            if(actualDistance>safe){actualDistance=safe;distanceVelocity=0;}
            else actualDistance=Mathf.SmoothDamp(actualDistance,safe,ref distanceVelocity,returnSmoothTime,Mathf.Infinity,dt);
            Vector3 position=pivot+back*actualDistance;
            transform.SetPositionAndRotation(position,q);
        }
    }
}
