#if UNITY_EDITOR
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;

// Deliberately blocks release while mandatory assets, auth and live transport are not
// accepted. No fake APK or sample UI is emitted by this checkpoint.
namespace LordsOfTheValley.Editor
{
    public sealed class ProductionGate : IPreprocessBuildWithReport
    {
        public int callbackOrder=>-1000;
        public void OnPreprocessBuild(BuildReport report)
        {
            if(report.summary.platform==BuildTarget.Android)
                throw new BuildFailedException("LOTV-001 is not released: approved art, Unity scene integration, verified Firebase membership, authoritative room and signing identity remain required.");
        }
    }
}
#endif
