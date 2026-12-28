using UnityEngine;
using UnityEngine.UI;

namespace LordsOfTheValley.UI
{
    // Near-range, occluded nameplates. Real player names come from the server;
    // NPC roles are explicit and never presented as human players.
    public sealed class WorldNameplate:MonoBehaviour
    {
        private UnityEngine.Camera view;
        private Transform target;
        private Vector3 offset;
        private Canvas canvas;
        private Text label;
        private bool allowed;
        private float maxRange;
        public static WorldNameplate Create(Transform target,Vector3 offset,UnityEngine.Camera view,Font font,float range=13f)
        {
            var go=new GameObject("Nearby nameplate",typeof(RectTransform),typeof(Canvas),typeof(WorldNameplate));
            go.transform.SetParent(target,false);
            var plate=go.GetComponent<WorldNameplate>();
            plate.view=view;plate.target=target;plate.offset=offset;plate.maxRange=range;
            plate.canvas=go.GetComponent<Canvas>();plate.canvas.renderMode=RenderMode.WorldSpace;
            plate.canvas.worldCamera=view;plate.canvas.sortingOrder=1;
            var rect=go.GetComponent<RectTransform>();rect.sizeDelta=new Vector2(380,52);
            rect.localScale=Vector3.one*.0035f;
            var textGo=new GameObject("Name",typeof(RectTransform),typeof(Text),typeof(Outline));
            textGo.transform.SetParent(go.transform,false);
            var t=textGo.GetComponent<RectTransform>();t.anchorMin=Vector2.zero;t.anchorMax=Vector2.one;t.offsetMin=t.offsetMax=Vector2.zero;
            plate.label=textGo.GetComponent<Text>();plate.label.font=font;plate.label.fontSize=28;
            plate.label.alignment=TextAnchor.MiddleCenter;plate.label.raycastTarget=false;plate.label.color=new Color(.98f,.92f,.79f);
            plate.label.horizontalOverflow=HorizontalWrapMode.Overflow;plate.label.verticalOverflow=VerticalWrapMode.Overflow;
            var outline=textGo.GetComponent<Outline>();outline.effectColor=new Color(.06f,.045f,.035f,.95f);outline.effectDistance=new Vector2(1.4f,-1.4f);
            plate.canvas.enabled=false;return plate;
        }
        public void SetText(string text){if(label&&label.text!=text)label.text=text;}
        public void Show(bool show){allowed=show;if(!show&&canvas)canvas.enabled=false;}
        private void LateUpdate()
        {
            if(!allowed||!target||!view||string.IsNullOrWhiteSpace(label.text)){canvas.enabled=false;return;}
            Vector3 point=target.position+offset;Vector3 delta=point-view.transform.position;
            float distance=delta.magnitude;
            if(distance>maxRange||Vector3.Dot(view.transform.forward,delta)<=0||
               Physics.Raycast(view.transform.position,delta.normalized,Mathf.Max(0,distance-.33f),1<<0,QueryTriggerInteraction.Ignore))
            {canvas.enabled=false;return;}
            transform.SetPositionAndRotation(point,view.transform.rotation);canvas.enabled=true;
        }
    }
}
