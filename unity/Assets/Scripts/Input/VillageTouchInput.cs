using UnityEngine;
using UnityEngine.EventSystems;

namespace LordsOfTheValley.Input
{
    // No generated test UI: the approved HUD will bind to the public state and Sprint.
    // Owner of touch finger identities so camera and movement cannot steal each other's touch.
    public sealed class VillageTouchInput : MonoBehaviour
    {
        [SerializeField, Range(.08f,.24f)] private float stickFraction = .14f;
        [SerializeField, Range(.001f,.012f)] private float lookSensitivity = .005f;
        private int movementId = -1, orbitId = -1, zoomId = -1;
        private Vector2 stickOrigin;
        private float pinchDistance;
        private bool sprint, blocked, movementBlocked;

        public Vector2 Move { get; private set; }
        public Vector2 StickOrigin=>stickOrigin;
        public bool HasMovementTouch=>movementId>=0;
        public Vector2 LookDelta { get; private set; }
        public float ZoomDelta { get; private set; }
        public bool Sprint => sprint && !blocked && !movementBlocked;

        public void SetSprint(bool active) => sprint = active && !movementBlocked;
        public void SetMovementBlocked(bool value) { movementBlocked=value; if(value){movementId=-1;Move=Vector2.zero;sprint=false;} }
        public void SetBlocked(bool value) { blocked = value; if (value) ResetInput(); }
        public void ResetInput()
        {
            movementId = orbitId = zoomId = -1;
            Move = LookDelta = Vector2.zero; ZoomDelta = pinchDistance = 0; sprint = false;
        }

        private void OnDisable() => ResetInput();
        private void OnApplicationFocus(bool focus) { if (!focus) ResetInput(); }

        private void Update()
        {
            LookDelta = Vector2.zero; ZoomDelta = 0;
            if (blocked) return;
            var area = Screen.safeArea;
            var radius = Mathf.Max(24, Mathf.Min(area.width, area.height) * stickFraction);
            Vector2 orbitPos = default, zoomPos = default, orbitDelta = default;
            bool orbitSeen = false, zoomSeen = false;

            for (int i=0;i<UnityEngine.Input.touchCount;i++)
            {
                var touch = UnityEngine.Input.GetTouch(i);
                int id = touch.fingerId;
                if (touch.phase == TouchPhase.Began && area.Contains(touch.position) && !(EventSystem.current&&EventSystem.current.IsPointerOverGameObject(id)))
                {
                    if (touch.position.x < area.xMin + area.width*.43f && movementId<0 && !movementBlocked)
                    {
                        movementId=id; stickOrigin=touch.position;
                    }
                    else if (touch.position.x >= area.xMin + area.width*.43f)
                    {
                        if (orbitId<0) orbitId=id;
                        else if (zoomId<0) { zoomId=id; pinchDistance=0; }
                    }
                }
                if(touch.phase==TouchPhase.Ended || touch.phase==TouchPhase.Canceled)
                {
                    if(id==movementId){movementId=-1;Move=Vector2.zero;}
                    if(id==orbitId){orbitId=-1;pinchDistance=0;}
                    if(id==zoomId){zoomId=-1;pinchDistance=0;}
                    continue;
                }
                if(id==movementId)
                    Move=Vector2.ClampMagnitude((touch.position-stickOrigin)/radius,1);
                if(id==orbitId){orbitPos=touch.position;orbitDelta=touch.deltaPosition;orbitSeen=true;}
                if(id==zoomId){zoomPos=touch.position;zoomSeen=true;}
            }
            if (orbitSeen && zoomSeen)
            {
                float next=Vector2.Distance(orbitPos,zoomPos);
                if(pinchDistance>0) ZoomDelta=(next-pinchDistance)/Mathf.Max(1,area.width);
                pinchDistance=next;
            }
            else if (orbitSeen)
            {
                LookDelta=orbitDelta*lookSensitivity*(900f/Mathf.Max(1,area.height));
                pinchDistance=0;
            }
            if(UnityEngine.Input.touchCount==0) ResetInput();
        }
    }
}
