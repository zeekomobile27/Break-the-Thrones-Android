#if UNITY_EDITOR
using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEngine;
using LordsOfTheValley.Auth;

namespace LordsOfTheValley.Editor
{
    // Unity Build Automation pre-export hook. This produces an internal, release-mode
    // intermediate only. The company's private key remains in GitHub Actions.
    public static class CloudBuildIntermediate
    {
        internal static bool Prepared { get; private set; }
        internal static bool IsCloudContext =>
            Application.isBatchMode &&
            Environment.GetEnvironmentVariable("LOTV_UBA_INTERMEDIATE") == "true" &&
            Environment.GetEnvironmentVariable("BUILD_PLATFORM") == "android" &&
            !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("TARGET_ID")) &&
            Guid.TryParse(Environment.GetEnvironmentVariable("PROJECT_GUID"), out _);

        public static void PreExport()
        {
            Prepared = false;
            if (!IsCloudContext) throw new BuildFailedException("Only the authorized Unity Build Automation intermediate target may use this hook.");
            if (!int.TryParse(Environment.GetEnvironmentVariable("LOTV_VERSION_CODE"), out int code) || code <= 117)
                throw new BuildFailedException("Approved Android version code required.");
            string runtime = Environment.GetEnvironmentVariable("LOTV_RUNTIME_CONFIG_JSON");
            if (string.IsNullOrWhiteSpace(runtime))
                throw new BuildFailedException("Protected Firebase runtime configuration unavailable.");
            Directory.SetCurrentDirectory(Path.GetDirectoryName(Application.dataPath) ?? throw new BuildFailedException("Project path missing."));
            Directory.CreateDirectory("Assets/Resources");
            File.WriteAllText("Assets/Resources/LOTVRuntimeConfig.json", runtime);
            AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
            RuntimeConfig.Load();
            ProjectIdentity.EnforceNewIdentity();
            PlayerSettings.Android.bundleVersionCode = code;
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel25;
            PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevel36;
            PlayerSettings.Android.useCustomKeystore = false;
            EditorUserBuildSettings.development = false;
            EditorUserBuildSettings.buildAppBundle = false;
            VillageSceneAuthoring.Assemble();
            if (!File.Exists(VillageSceneAuthoring.ScenePath))
                throw new BuildFailedException("Production 3D scene assembly failed.");
            Prepared = true;
            Debug.Log("LOTV official Unity Cloud Build release-mode intermediate prepared; external company signature is mandatory.");
        }
    }
}
#endif
