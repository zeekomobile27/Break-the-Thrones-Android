using UnityEngine;
namespace LordsOfTheValley.Session
{
    // Runtime implementation must authenticate Firebase, obtain membership and attach
    // to a genuine authoritative room. No local fallback implementation is supplied.
    public interface IVillageMovementChannel
    {
        bool CanPredict { get; }
        bool TrySendInput(uint sequence,Vector2 direction,bool sprint);
        bool TryReadCorrection(out AuthoritativePose pose);
    }
    public readonly struct AuthoritativePose
    {
        public readonly uint LastInputSequence;
        public readonly Vector3 Position;
        public readonly float Yaw;
        public AuthoritativePose(uint lastInputSequence, Vector3 position, float yaw)
        { LastInputSequence=lastInputSequence;Position=position;Yaw=yaw; }
    }
}
