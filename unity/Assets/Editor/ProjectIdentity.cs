#if UNITY_EDITOR
using UnityEditor;
using UnityEditor.Build;
using UnityEngine;

namespace LordsOfTheValley.Editor
{
    // New Unity project identity, independent of the retired Android build.
    // Does not set a keystore or guess a release versionCode.
    public static class ProjectIdentity
    {
        public const string AndroidApplicationId="com.zeekoltd.breakthethrones";
        public const string ProductName="Lords of the Valley";
        public const string VisibleVersion="1.1";

        [InitializeOnLoadMethod]
        internal static void EnforceNewIdentity()
        {
            PlayerSettings.companyName="ZEEKO ORG APPS LTD";
            PlayerSettings.productName=ProductName;
            PlayerSettings.bundleVersion=VisibleVersion;
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android,AndroidApplicationId);
            PlayerSettings.defaultInterfaceOrientation=UIOrientation.AutoRotation;
            PlayerSettings.allowedAutorotateToPortrait=false;
            PlayerSettings.allowedAutorotateToPortraitUpsideDown=false;
            PlayerSettings.allowedAutorotateToLandscapeLeft=true;
            PlayerSettings.allowedAutorotateToLandscapeRight=true;
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android,ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures=AndroidArchitecture.ARM64;
        }
    }
}
#endif
