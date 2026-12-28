#if UNITY_EDITOR
using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;
using LordsOfTheValley.Auth;
namespace LordsOfTheValley.Editor
{
    // A local production build requires the existing company key. The only
    // alternative is a release-mode UBA intermediate, which is never delivered
    // until GitHub has signed and independently verified it with that same key.
    public sealed class ProductionGate:IPreprocessBuildWithReport
    {
        public int callbackOrder=>-1000;
        public void OnPreprocessBuild(BuildReport report)
        {
            if(report.summary.platform!=BuildTarget.Android)return;
            bool companySigning=PlayerSettings.Android.useCustomKeystore&&File.Exists(PlayerSettings.Android.keystoreName);
            bool cloudIntermediate=CloudBuildIntermediate.Prepared&&CloudBuildIntermediate.IsCloudContext;
            if(!File.Exists(VillageSceneAuthoring.ScenePath)||(!companySigning&&!cloudIntermediate)
              ||PlayerSettings.GetApplicationIdentifier(NamedBuildTarget.Android)!=ProjectIdentity.AndroidApplicationId
              ||PlayerSettings.Android.bundleVersionCode<=117||EditorUserBuildSettings.development)
                throw new BuildFailedException("001 requires actual village, protected signing route, unchanged ID and newer code.");
            try{RuntimeConfig.Load();}catch(Exception e){throw new BuildFailedException("Real Firebase/room client configuration required: "+e.Message);}
        }
    }
}
#endif
