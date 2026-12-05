# Keep metadata required by reflection-based Android and Firebase SDKs.
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Pangle 8.4.0.6 references optional ByteDance enum types that are absent from
# its published Android ads-only AAR. The adapter handles these paths optionally.
-dontwarn com.bytedance.sdk.openadsdk.core.model.NetExtParams$RenderType
-dontwarn com.bytedance.sdk.openadsdk.core.settings.TTSdkSettings$FETCH_REQUEST_SOURCE
