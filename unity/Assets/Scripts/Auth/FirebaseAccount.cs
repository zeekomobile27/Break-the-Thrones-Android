using System;
using System.Text;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Networking;

namespace LordsOfTheValley.Auth
{
    [Serializable] public sealed class RuntimeConfig
    {
        public string projectId,applicationId,apiKey,androidCertSha1,callableUrl,roomUrl;
        public static RuntimeConfig Load()
        {
            var asset=Resources.Load<TextAsset>("LOTVRuntimeConfig");
            if(!asset)throw new InvalidOperationException("CONFIG_REQUIRED");
            var c=JsonUtility.FromJson<RuntimeConfig>(asset.text);
            if(c==null||c.projectId!="break-the-thrones"||c.applicationId!="com.zeekoltd.breakthethrones"
                ||string.IsNullOrWhiteSpace(c.apiKey)||c.androidCertSha1!="0F8FBCCA5EF37EAFA6729E2AFA9B88A6015CB364"
                ||c.callableUrl!="https://europe-west1-break-the-thrones.cloudfunctions.net/lotvEnterVillage"
                ||c.roomUrl!="wss://lotv-room-v1-695103021887.europe-west1.run.app/v1/room")
                throw new InvalidOperationException("CONFIG_INVALID");
            return c;
        }
    }
    public sealed class FirebaseAccount
    {
        [Serializable] private sealed class Credentials {public string email,password;public bool returnSecureToken=true;}
        [Serializable] private sealed class Tokens {public string idToken,refreshToken,expiresIn,localId,email;}
        [Serializable] private sealed class Refresh {public string id_token,refresh_token,expires_in,user_id;}
        [Serializable] private sealed class AccountData {public string localId,email;public bool emailVerified;}
        [Serializable] private sealed class LookupResponse {public AccountData[] users;}
        [Serializable] private sealed class TokenRequest {public string idToken;}
        [Serializable] private sealed class EmailRequest {public string requestType,email,idToken;}
        [Serializable] private sealed class ErrorInfo {public string message;}
        [Serializable] private sealed class ErrorEnvelope {public ErrorInfo error;}
        private readonly RuntimeConfig config;
        private string idToken,refreshToken;
        private DateTimeOffset expiry;
        public string Uid {get;private set;}
        public string Email {get;private set;}
        public bool Verified {get;private set;}
        public FirebaseAccount(RuntimeConfig configuration){config=configuration;}
        private string Url(string route)=>"https://identitytoolkit.googleapis.com/v1/accounts:"+route+"?key="+UnityWebRequest.EscapeURL(config.apiKey);
        private async Task<string> Post(string url,string body,string mime="application/json")
        {
            using var req=new UnityWebRequest(url,"POST");
            req.uploadHandler=new UploadHandlerRaw(Encoding.UTF8.GetBytes(body));
            req.downloadHandler=new DownloadHandlerBuffer();
            req.SetRequestHeader("Content-Type",mime);
            req.SetRequestHeader("X-Android-Package",config.applicationId);
            if(!string.IsNullOrEmpty(config.androidCertSha1))req.SetRequestHeader("X-Android-Cert",config.androidCertSha1);
            req.timeout=20;req.redirectLimit=0;
            var op=req.SendWebRequest();while(!op.isDone)await Task.Yield();
            if(req.result!=UnityWebRequest.Result.Success)
            {
                ErrorEnvelope e=null;try{e=JsonUtility.FromJson<ErrorEnvelope>(req.downloadHandler.text);}catch{}
                // Never log request bodies, tokens or email addresses.
                string msg=e?.error?.message?.Split(':')[0]??"NETWORK_UNAVAILABLE";
                throw new InvalidOperationException(msg);
            }
            return req.downloadHandler.text;
        }
        public async Task SignIn(string email,string password,bool create)
        {
            if(string.IsNullOrWhiteSpace(email)||string.IsNullOrEmpty(password)||password.Length<6)
                throw new InvalidOperationException("INVALID_CREDENTIALS");
            var data=JsonUtility.FromJson<Tokens>(await Post(Url(create?"signUp":"signInWithPassword"),
                JsonUtility.ToJson(new Credentials{email=email.Trim(),password=password})));
            LoadTokens(data.idToken,data.refreshToken,data.expiresIn,data.localId);
            await Lookup();
            if(create&&!Verified)await SendVerification();
        }
        private void LoadTokens(string id,string refresh,string seconds,string uid)
        {
            if(string.IsNullOrEmpty(id)||string.IsNullOrEmpty(refresh)||string.IsNullOrEmpty(uid)||!int.TryParse(seconds,out var duration))
                throw new InvalidOperationException("AUTH_RESPONSE_INVALID");
            idToken=id;refreshToken=refresh;Uid=uid;expiry=DateTimeOffset.UtcNow.AddSeconds(duration);
            SecureSession.Store(refresh);
        }
        private async Task RefreshToken()
        {
            if(string.IsNullOrEmpty(refreshToken))throw new InvalidOperationException("LOGIN_REQUIRED");
            var body="grant_type=refresh_token&refresh_token="+UnityWebRequest.EscapeURL(refreshToken);
            var data=JsonUtility.FromJson<Refresh>(await Post("https://securetoken.googleapis.com/v1/token?key="+UnityWebRequest.EscapeURL(config.apiKey),body,"application/x-www-form-urlencoded"));
            LoadTokens(data.id_token,data.refresh_token,data.expires_in,data.user_id);
        }
        public async Task<bool> Restore()
        {
            refreshToken=SecureSession.Load();
            if(string.IsNullOrEmpty(refreshToken))return false;
            try{await RefreshToken();await Lookup();return true;}
            catch(Exception e) when(SessionInvalid(e)){SignOut();return false;}
        }
        // A temporary transport/server failure must not erase the encrypted session.
        public static bool SessionInvalid(Exception error)
        {
            switch(error?.Message){
                case "USER_DISABLED":case "USER_NOT_FOUND":case "ACCOUNT_INVALID":
                case "INVALID_REFRESH_TOKEN":case "TOKEN_EXPIRED":case "INVALID_GRANT":
                case "INVALID_ID_TOKEN":case "LOGIN_REQUIRED":return true;
                default:return false;
            }
        }
        public async Task<string> GetIdToken(bool forceRefresh=false)
        {
            if(forceRefresh||string.IsNullOrEmpty(idToken)||expiry<=DateTimeOffset.UtcNow.AddMinutes(3))await RefreshToken();
            return idToken;
        }
        public async Task Lookup(bool refresh=false)
        {
            var token=await GetIdToken(refresh);
            var response=JsonUtility.FromJson<LookupResponse>(await Post(Url("lookup"),JsonUtility.ToJson(new TokenRequest{idToken=token})));
            if(response?.users==null||response.users.Length!=1||response.users[0].localId!=Uid)
                throw new InvalidOperationException("ACCOUNT_INVALID");
            Email=response.users[0].email;Verified=response.users[0].emailVerified;
        }
        public async Task SendVerification()
        {
            await Post(Url("sendOobCode"),JsonUtility.ToJson(new EmailRequest{requestType="VERIFY_EMAIL",idToken=await GetIdToken()}));
        }
        public async Task ResetPassword(string email)
        {
            if(string.IsNullOrWhiteSpace(email))throw new InvalidOperationException("EMAIL_REQUIRED");
            await Post(Url("sendOobCode"),JsonUtility.ToJson(new EmailRequest{requestType="PASSWORD_RESET",email=email.Trim()}));
        }
        public void SignOut(){idToken=refreshToken=Uid=Email=null;Verified=false;SecureSession.Clear();}
    }
    internal static class SecureSession
    {
        public static void Store(string token){
#if UNITY_ANDROID && !UNITY_EDITOR
            try{using var c=new AndroidJavaClass("com.zeekoltd.lotv.SecureSession");c.CallStatic("store",token);}catch{ /* no plaintext fallback */ }
#endif
        }
        public static string Load(){
#if UNITY_ANDROID && !UNITY_EDITOR
            try{using var c=new AndroidJavaClass("com.zeekoltd.lotv.SecureSession");return c.CallStatic<string>("load");}catch{return null;}
#else
            return null;
#endif
        }
        public static void Clear(){
#if UNITY_ANDROID && !UNITY_EDITOR
            try{using var c=new AndroidJavaClass("com.zeekoltd.lotv.SecureSession");c.CallStatic("clear");}catch{}
#endif
        }
    }
}
