using System;
using UnityEngine;
namespace LordsOfTheValley.World
{
    [Serializable] public class WorldPoint {public float x,z; public Vector3 Position(float y=0)=>new Vector3(x,y,z);}
    [Serializable] public sealed class WorldRect {public float xMin,xMax,zMin,zMax;}
    [Serializable] public sealed class HousePoint:WorldPoint {public int seat;public float yaw;}
    [Serializable] public sealed class DoorLayout {public int seat;public WorldRect rect,openRect;public WorldPoint point;}
    [Serializable] public sealed class MerchantPoint:WorldPoint {public float radius;}
    [Serializable] public sealed class WorldLayout
    {
        public int schemaVersion;public string sceneRevision;public WorldRect bounds;
        public WorldRect[] blocked;public WorldPoint[] spawns,market,palms;
        public HousePoint[] houses;public DoorLayout[] doors;public MerchantPoint merchant;public WorldPoint well;
        public static WorldLayout Parse(TextAsset asset)
        {
            if(!asset)throw new InvalidOperationException("World layout absent");
            var d=JsonUtility.FromJson<WorldLayout>(asset.text);
            if(d==null||d.schemaVersion!=1||string.IsNullOrEmpty(d.sceneRevision)||d.houses?.Length!=4||d.doors?.Length!=4||d.spawns?.Length!=4)
                throw new InvalidOperationException("World layout does not match authority");
            return d;
        }
    }
    public sealed class FamilyDoor:MonoBehaviour
    {
        public int seat;public Transform leaf;public BoxCollider closedCollider,openCollider;
        private bool open; private Quaternion closedRotation;
        private void Awake(){closedRotation=leaf.localRotation;SetOpen(false);}
        public void SetOpen(bool next){open=next;if(closedCollider)closedCollider.enabled=!open;if(openCollider)openCollider.enabled=open;}
        private void Update(){if(leaf)leaf.localRotation=Quaternion.RotateTowards(leaf.localRotation,closedRotation*Quaternion.Euler(0,open?-90:0,0),180*Time.deltaTime);}
    }
}
