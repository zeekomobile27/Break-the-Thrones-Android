using System;
using System.Text;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Networking;

namespace LordsOfTheValley.Session
{
    // Firebase HTTPS callable protocol. Caller must provide a verified Firebase
    // ID token obtained by a real account provider; no offline/default membership.
    [Serializable] public sealed class VillageCreation
    {
        public string playerName,familyName,language,face,hair,clothing,crest;
    }
    [Serializable] public sealed class VillageName { public string ar,en; }
    [Serializable] public sealed class VillageOccupant
    {
        public int seat; public string playerName,familyName,crest,face,hair,clothing;
    }
    [Serializable] public sealed class VillageMembership
    {
        public string regionId,villageId,ownFamilyId,playerName,familyName,face,hair,clothing,crest,language;
        public bool needsCreation; public int ownSeat; public VillageName villageName; public VillageOccupant[] occupants;
    }
    public static class VillageAdmission
    {
        [Serializable] private sealed class RequestData {public VillageCreation creation;}
        [Serializable] private sealed class Envelope {public RequestData data;}
        [Serializable] private sealed class ErrorData {public string status,message;}
        [Serializable] private sealed class Response {public VillageMembership result; public ErrorData error;}
        public static async Task<VillageMembership> EnterAsync(Uri endpoint,string idToken,VillageCreation creation)
        {
            if(endpoint==null||endpoint.Scheme!=Uri.UriSchemeHttps||string.IsNullOrEmpty(idToken))
                throw new InvalidOperationException("Verified online account required.");
            var body=creation==null?"{\"data\":{}}":JsonUtility.ToJson(new Envelope{data=new RequestData{creation=creation}});
            using var req=new UnityWebRequest(endpoint.AbsoluteUri,"POST");
            req.uploadHandler=new UploadHandlerRaw(Encoding.UTF8.GetBytes(body));
            req.downloadHandler=new DownloadHandlerBuffer();
            req.SetRequestHeader("Content-Type","application/json");
            req.SetRequestHeader("Authorization","Bearer "+idToken);
            req.timeout=20;req.redirectLimit=0;
            var op=req.SendWebRequest();
            while(!op.isDone) await Task.Yield();
            var response=JsonUtility.FromJson<Response>(req.downloadHandler.text);
            if(req.result!=UnityWebRequest.Result.Success||response?.result==null)
                throw new InvalidOperationException(response?.error?.status??"ADMISSION_UNAVAILABLE");
            var m=response.result;
            if(m.needsCreation)return m;
            if(string.IsNullOrEmpty(m.villageId)||string.IsNullOrEmpty(m.regionId)||string.IsNullOrEmpty(m.ownFamilyId)
                ||m.ownSeat<0||m.ownSeat>3||m.villageName==null||m.occupants==null||m.occupants.Length!=4)
                throw new InvalidOperationException("INVALID_VILLAGE_MEMBERSHIP");
            return m;
        }
    }
}
