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
    // No placeholder APK. First acceptance build uses the real scene and the
    // existing Firebase project plus genuine company keystore, then owner QA.
    public sealed class ProductionGate:IPreprocessBuildWithReport
    {
        public int callbackOrder=>-1000;
        public void OnPreprocessBuild(BuildReport report)
        {
            if(report.summary.platform!=BuildTarget.Android)return;
            if(!File.Exists(VillageSceneAuthoring.ScenePath)||!PlayerSettings.Android.useCustomKeystore
              ||!File.Exists(PlayerSettings.Android.keystoreName)||PlayerSettings.GetApplicationIdentifier(NamedBuildTarget.Android)!=ProjectIdentity.AndroidApplicationId
              ||PlayerSettings.Android.bundleVersionCode<=117||EditorUserBuildSettings.development)
                throw new BuildFailedException("001 requires generated actual village, production signing, unchanged ID and newer code.");
            try{RuntimeConfig.Load();}catch(Exception e){throw new BuildFailedException("Real Firebase/room client configuration required: "+e.Message);}
        }
    }
}
#endif
