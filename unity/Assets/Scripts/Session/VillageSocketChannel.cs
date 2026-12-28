using System;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;

namespace LordsOfTheValley.Session
{
    [Serializable] public sealed class PlayerPose
    {
        public int seat; public string playerName,familyName;
        public Appearance appearance;
        public float x,z,yaw;
    }
    [Serializable] public sealed class Appearance {public string face,hair,clothing,crest;}
    // Production networking source; no default pose generator and no offline peer.
    // A scene controller must present disconnect state, reauthenticate and reconnect.
    public sealed class VillageSocketChannel : IVillageMovementChannel, IDisposable
    {
        [Serializable] private sealed class AuthPacket {public string type="auth",idToken,sceneRevision;}
        [Serializable] private sealed class InputPacket {public string type="input";public uint sequence;public float x,z;public bool sprint;}
        [Serializable] private sealed class InteractionPacket {public string type="interaction",action;public int requestId,seat;}
        [Serializable] private sealed class Position {public float x,z;}
        [Serializable] private sealed class Message
        {
            public string type,villageId,code;public int seat,requestId;public bool ok;public bool[] doors;public uint ack;public Position position;public PlayerPose[] players;
        }
        private readonly ClientWebSocket socket=new ClientWebSocket();
        private readonly CancellationTokenSource cancel=new CancellationTokenSource();
        private readonly object gate=new object();
        private Task receiveTask;
        private readonly int seat;
        private readonly string villageId;
        private readonly float groundY;
        private PlayerPose[] latestPlayers=Array.Empty<PlayerPose>();
        private AuthoritativePose latest;
        private bool hasPose,sending,connected,disposed;
        private bool[] doors=new bool[4];
        private Message interaction;private int interactionId;
        public bool CanPredict {get{lock(gate)return connected&&!disposed;}}
        private VillageSocketChannel(VillageMembership m,float sceneGroundY)
        {seat=m.ownSeat;villageId=m.villageId;groundY=sceneGroundY;}
        public static async Task<VillageSocketChannel> ConnectAsync(Uri endpoint,string idToken,string sceneRevision,
            VillageMembership membership,float sceneGroundY,CancellationToken external=default)
        {
            if(endpoint==null||endpoint.Scheme!="wss"||membership==null||string.IsNullOrEmpty(idToken)||string.IsNullOrEmpty(sceneRevision))
                throw new InvalidOperationException("Secure authenticated village connection required.");
            var channel=new VillageSocketChannel(membership,sceneGroundY);
            using var timeout=CancellationTokenSource.CreateLinkedTokenSource(external,channel.cancel.Token);
            timeout.CancelAfter(TimeSpan.FromSeconds(20));
            try
            {
                await channel.socket.ConnectAsync(endpoint,timeout.Token);
                await channel.SendAsync(JsonUtility.ToJson(new AuthPacket{idToken=idToken,sceneRevision=sceneRevision}),timeout.Token);
                var message=await channel.ReceiveAsync(timeout.Token);
                if(message?.type!="joined"||message.seat!=membership.ownSeat||message.villageId!=membership.villageId||message.position==null)
                    throw new InvalidOperationException("VILLAGE_JOIN_REJECTED");
                lock(channel.gate)
                {
                    channel.latest=new AuthoritativePose(0,new Vector3(message.position.x,sceneGroundY,message.position.z),0);
                    channel.hasPose=true;channel.connected=true;
                }
                channel.receiveTask=channel.ReceiveLoop();
                return channel;
            }
            catch{channel.Dispose();throw;}
        }
        private Task SendAsync(string body,CancellationToken token)=>
            socket.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(body)),WebSocketMessageType.Text,true,token);
        private async Task<Message> ReceiveAsync(CancellationToken token)
        {
            var buffer=new byte[4096];
            using var bytes=new MemoryStream();
            WebSocketReceiveResult part;
            do
            {
                part=await socket.ReceiveAsync(new ArraySegment<byte>(buffer),token);
                if(part.MessageType!=WebSocketMessageType.Text||bytes.Length+part.Count>32768)
                    throw new InvalidOperationException("Invalid village frame");
                bytes.Write(buffer,0,part.Count);
            }while(!part.EndOfMessage);
            return JsonUtility.FromJson<Message>(Encoding.UTF8.GetString(bytes.ToArray()));
        }
        private async Task ReceiveLoop()
        {
            try
            {
                while(!cancel.IsCancellationRequested)
                {
                    var packet=await ReceiveAsync(cancel.Token);
                    if(packet?.type=="interaction-result"){lock(gate)interaction=packet;continue;}
                    if(packet?.type!="snapshot"||packet.villageId!=villageId||packet.players==null||packet.players.Length>4)
                        throw new InvalidOperationException("Invalid village snapshot");
                    PlayerPose own=null;var used=0;
                    foreach(var p in packet.players)
                    {
                        if(p==null||p.seat<0||p.seat>3||(used&(1<<p.seat))!=0||
                            float.IsNaN(p.x)||float.IsNaN(p.z)||float.IsInfinity(p.x)||float.IsInfinity(p.z))
                            throw new InvalidOperationException("Invalid authoritative pose");
                        used|=1<<p.seat;
                        if(p.seat==seat)own=p;
                    }
                    if(own==null)throw new InvalidOperationException("Membership no longer present");
                    lock(gate)
                    {
                        latest=new AuthoritativePose(packet.ack,new Vector3(own.x,groundY,own.z),own.yaw);
                        hasPose=true;latestPlayers=packet.players;if(packet.doors?.Length==4)doors=packet.doors;
                    }
                }
            }
            catch{Disconnect();}
        }
        public bool TrySendInput(uint sequence,Vector2 direction,bool sprint)
        {
            if(sequence==0)return false;
            lock(gate){if(!connected||disposed||sending)return false;sending=true;}
            direction=Vector2.ClampMagnitude(direction,1);
            _=SendInput(new InputPacket{sequence=sequence,x=direction.x,z=direction.y,sprint=sprint});
            return true;
        }
        public bool TryInteract(string action,int houseSeat)
        {
            lock(gate){if(!connected||disposed||sending)return false;sending=true;}
            _=SendInteraction(new InteractionPacket{action=action,seat=houseSeat,requestId=++interactionId});
            return true;
        }
        private async Task SendInteraction(InteractionPacket packet)
        {
            try{await SendAsync(JsonUtility.ToJson(packet),cancel.Token);}
            catch{Disconnect();}
            finally{lock(gate)sending=false;}
        }
        public bool[] ReadDoors(){lock(gate)return (bool[])doors.Clone();}
        public bool TryReadInteraction(out string code,out bool ok)
        {
            lock(gate){if(interaction==null){code=null;ok=false;return false;}code=interaction.code;ok=interaction.ok;interaction=null;return true;}
        }
        private async Task SendInput(InputPacket packet)
        {
            try{await SendAsync(JsonUtility.ToJson(packet),cancel.Token);}
            catch{Disconnect();}
            finally{lock(gate)sending=false;}
        }
        public bool TryReadCorrection(out AuthoritativePose pose)
        {lock(gate){pose=latest;if(!hasPose)return false;hasPose=false;return true;}}
        public PlayerPose[] ReadPlayers(){lock(gate)return (PlayerPose[])latestPlayers.Clone();}
        private void Disconnect(){lock(gate){connected=false;latestPlayers=Array.Empty<PlayerPose>();hasPose=false;}try{cancel.Cancel();}catch(ObjectDisposedException){}}
        public void Dispose()
        {
            lock(gate){if(disposed)return;disposed=true;}
            Disconnect();
            socket.Abort();socket.Dispose();cancel.Dispose();
        }
    }
}
