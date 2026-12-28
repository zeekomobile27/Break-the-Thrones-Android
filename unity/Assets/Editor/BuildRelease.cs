#if UNITY_EDITOR
using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;
namespace LordsOfTheValley.Editor
{
    public static class BuildRelease
    {
        [Serializable] private sealed class Credentials {public int versionCode;public string keystore,password,alias,aliasPassword;}
        private const string CredentialsPath="BuildCredentials.local.json";
        private const string RuntimePath="Assets/Resources/LOTVRuntimeConfig.json";
        // Runs only on a licensed Unity Editor with Android Build Support.
        public static void Build()
        {
            Directory.SetCurrentDirectory(Path.GetDirectoryName(Application.dataPath)??throw new InvalidOperationException("Unity project path unavailable."));
            if(!File.Exists(CredentialsPath)||!File.Exists(RuntimePath))throw new InvalidOperationException("Protected build configuration missing.");
            var secrets=JsonUtility.FromJson<Credentials>(File.ReadAllText(CredentialsPath));
            if(secrets==null||secrets.versionCode<=117||string.IsNullOrEmpty(secrets.keystore))throw new InvalidOperationException("Invalid protected build configuration.");
            string output="Builds/Lords-of-the-Valley-001.apk";
            string keystore=Path.GetFullPath(secrets.keystore);
            if(!File.Exists(keystore))throw new FileNotFoundException("Company keystore unavailable.");
            try{
                ProjectIdentity.EnforceNewIdentity();AssetDatabase.Refresh();VillageSceneAuthoring.Assemble();
                PlayerSettings.Android.bundleVersionCode=secrets.versionCode;PlayerSettings.Android.useCustomKeystore=true;
                PlayerSettings.Android.keystoreName=keystore;PlayerSettings.Android.keystorePass=secrets.password;
                PlayerSettings.Android.keyaliasName=secrets.alias;PlayerSettings.Android.keyaliasPass=secrets.aliasPassword;
                PlayerSettings.Android.minSdkVersion=AndroidSdkVersions.AndroidApiLevel25;PlayerSettings.Android.targetSdkVersion=AndroidSdkVersions.AndroidApiLevel36;
                PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android,ProjectIdentity.AndroidApplicationId);
                PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android,ScriptingImplementation.IL2CPP);
                PlayerSettings.Android.targetArchitectures=AndroidArchitecture.ARM64;
                EditorUserBuildSettings.development=false;EditorUserBuildSettings.buildAppBundle=false;
                Directory.CreateDirectory(Path.GetDirectoryName(output)??"Builds");
                var report=BuildPipeline.BuildPlayer(new BuildPlayerOptions{scenes=new[]{VillageSceneAuthoring.ScenePath},locationPathName=output,target=BuildTarget.Android,options=BuildOptions.None});
                if(report.summary.result!=BuildResult.Succeeded)throw new BuildFailedException("Android build failed.");
                Debug.Log("LOTV signed Android build completed; external certificate and 16 KB verification required.");
            }finally{
                PlayerSettings.Android.keystorePass="";PlayerSettings.Android.keyaliasPass="";
                if(File.Exists(keystore))File.Delete(keystore);
                if(File.Exists(RuntimePath))File.Delete(RuntimePath);
                if(File.Exists(CredentialsPath))File.Delete(CredentialsPath);
            }
        }
    }
}
#endif
