#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using LordsOfTheValley.World;
using LordsOfTheValley.Avatar;
using LordsOfTheValley.CameraSystem;
using LordsOfTheValley.Input;

namespace LordsOfTheValley.Editor
{
    // Import the actual Blender-authored mesh/texture pack into native Unity
    // assets and assemble the real village scene before building Android.
    // No runtime generated primitive houses or fake player substitutes.
    public static class VillageSceneAuthoring
    {
        public const string ScenePath="Assets/Scenes/Village001.unity";
        private const string Src="Assets/Art/SourcePacks",Gen="Assets/Generated/LOTV001";
        [Serializable] private class MaterialDef{public string name,albedo,normal;public float[] color;public float roughness,metallic;}
        [Serializable] private class Chunk{public string module,material,path;public int vertices,triangles;}
        [Serializable] private class Pack{public int schema;public string sceneRevision;public MaterialDef[] materials;public Chunk[] chunks;}
        private sealed class Part{public Mesh mesh;public Material material;}
        private static Dictionary<string,List<Part>> modules;
        private static string Safe(string n)=>string.Concat(n.Select(c=>char.IsLetterOrDigit(c)||c=='_'?c:'_'));
        private static byte[] Bytes(ZipArchive zip,string name)
        {
            var e=zip.GetEntry(name)??throw new InvalidDataException(name);
            using var source=e.Open();using var mem=new MemoryStream();source.CopyTo(mem);return mem.ToArray();
        }
        private static void Folder(string path){
            if(AssetDatabase.IsValidFolder(path))return;
            if(!path.StartsWith("Assets/",StringComparison.Ordinal))throw new InvalidOperationException("Generated Art path must be inside Assets.");
            var parent=path.Substring(0,path.LastIndexOf('/'));Folder(parent);
            if(string.IsNullOrEmpty(AssetDatabase.CreateFolder(parent,path.Substring(path.LastIndexOf('/')+1))))
                throw new InvalidOperationException("Cannot create Unity asset folder "+path);
        }
        private static void AssembleAssets(WorldLayout layout)
        {
            Folder(Gen+"/Meshes");Folder(Gen+"/Textures");Folder(Gen+"/Materials");
            modules=new Dictionary<string,List<Part>>();
            using var zip=ZipFile.OpenRead(Src+"/VillageGeometry.lotvpack");
            var pack=JsonUtility.FromJson<Pack>(System.Text.Encoding.UTF8.GetString(Bytes(zip,"manifest.json")));
            if(pack.schema!=1||pack.sceneRevision!=layout.sceneRevision||pack.chunks?.Length<20)throw new InvalidDataException("Scene and server layout mismatch");
            var mats=new Dictionary<string,Material>();
            foreach(var d in pack.materials)
            {
                var ma=new Material(Shader.Find("Universal Render Pipeline/Lit"));
                ma.name=d.name;ma.SetColor("_BaseColor",Color.white);
                ma.SetFloat("_Smoothness",Mathf.Clamp01(1-d.roughness));ma.SetFloat("_Metallic",d.metallic);
                if(!string.IsNullOrEmpty(d.albedo))ma.SetTexture("_BaseMap",ImportTexture(zip,d.albedo,false));
                else if(d.color?.Length>=3)ma.SetColor("_BaseColor",new Color(d.color[0],d.color[1],d.color[2]));
                if(!string.IsNullOrEmpty(d.normal)){ma.SetTexture("_BumpMap",ImportTexture(zip,d.normal,true));ma.EnableKeyword("_NORMALMAP");ma.SetFloat("_BumpScale",.65f);}
                if(d.name.Contains("Palm")||d.name.Contains("Barley"))ma.SetFloat("_Cull",0);
                AssetDatabase.CreateAsset(ma,Gen+"/Materials/"+Safe(d.name)+".mat");mats[d.name]=ma;
            }
            int id=0;
            ImportChunks(zip,pack,mats,ref id);
            using var lodZip=ZipFile.OpenRead(Src+"/VillageLod.lotvpack");
            var lodPack=JsonUtility.FromJson<Pack>(System.Text.Encoding.UTF8.GetString(Bytes(lodZip,"manifest.json")));
            if(lodPack.schema!=1||lodPack.sceneRevision!=layout.sceneRevision||lodPack.chunks?.Length<40)throw new InvalidDataException("Missing matching reduced detail geometry");
            ImportChunks(lodZip,lodPack,mats,ref id);
            foreach(var required in new[]{"House","Door","Well","Stall","PalmA","PalmB","Landscape"})if(!modules.ContainsKey(required))throw new InvalidDataException("Missing actual module "+required);
            foreach(var required in new[]{"House","Well","Stall","PalmA","PalmB"})for(int level=1;level<=2;level++)if(!modules.ContainsKey(required+"_LOD"+level))throw new InvalidDataException("Missing reduced mesh "+required);
        }
        private static void ImportChunks(ZipArchive zip,Pack pack,Dictionary<string,Material> mats,ref int id)
        {
            foreach(var c in pack.chunks)
            {
                using var br=new BinaryReader(new MemoryStream(Bytes(zip,c.path)));
                int count=br.ReadInt32(),ni=br.ReadInt32();
                if(count!=c.vertices||ni!=c.triangles*3||count<3||ni<3||count>2000000)throw new InvalidDataException(c.path);
                var vertices=new Vector3[count];var normals=new Vector3[count];var uv=new Vector2[count];
                for(int i=0;i<count;i++){vertices[i]=new Vector3(br.ReadSingle(),br.ReadSingle(),br.ReadSingle());normals[i]=new Vector3(br.ReadSingle(),br.ReadSingle(),br.ReadSingle());uv[i]=new Vector2(br.ReadSingle(),br.ReadSingle());}
                var tris=new int[ni];for(int i=0;i<ni;i++){tris[i]=br.ReadInt32();if(tris[i]<0||tris[i]>=count)throw new InvalidDataException("Bad index");}
                if(br.BaseStream.Position!=br.BaseStream.Length)throw new InvalidDataException("Trailing mesh data");
                var mesh=new Mesh{name=c.module+" "+c.material,indexFormat=count>65535?IndexFormat.UInt32:IndexFormat.UInt16};
                mesh.vertices=vertices;mesh.normals=normals;mesh.uv=uv;mesh.triangles=tris;
                mesh.RecalculateBounds();mesh.RecalculateTangents();
                AssetDatabase.CreateAsset(mesh,Gen+"/Meshes/"+(++id).ToString("D3")+".asset");
                if(!modules.TryGetValue(c.module,out var list))modules[c.module]=list=new List<Part>();
                list.Add(new Part{mesh=mesh,material=mats[c.material]});
            }
        }
        private static Texture2D ImportTexture(ZipArchive zip,string entry,bool normal)
        {
            var path=Gen+"/Textures/"+Path.GetFileName(entry);File.WriteAllBytes(path,Bytes(zip,entry));
            AssetDatabase.ImportAsset(path,ImportAssetOptions.ForceSynchronousImport);
            var ti=(TextureImporter)AssetImporter.GetAtPath(path);ti.textureType=normal?TextureImporterType.NormalMap:TextureImporterType.Default;
            ti.sRGBTexture=!normal;ti.mipmapEnabled=true;ti.wrapMode=TextureWrapMode.Repeat;ti.maxTextureSize=256;
            ti.textureCompression=TextureImporterCompression.Compressed;ti.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
        }
        private static GameObject Module(string name,string module,Transform parent,Vector3 position,Quaternion turn,bool isStatic=true)
        {
            var go=new GameObject(name);go.transform.SetParent(parent,false);go.transform.localPosition=position;go.transform.localRotation=turn;
            Renderer[] RenderParts(string key,Transform target,bool occluder){
                var list=new List<Renderer>();
                foreach(var p in modules[key]){
                    var part=new GameObject(p.mesh.name);part.transform.SetParent(target,false);
                    part.AddComponent<MeshFilter>().sharedMesh=p.mesh;var renderer=part.AddComponent<MeshRenderer>();renderer.sharedMaterial=p.material;
                    renderer.shadowCastingMode=ShadowCastingMode.On;renderer.receiveShadows=true;
                    if(isStatic){
                        var flags=StaticEditorFlags.BatchingStatic|StaticEditorFlags.OccludeeStatic;
                        if(occluder)flags|=StaticEditorFlags.OccluderStatic;
                        GameObjectUtility.SetStaticEditorFlags(part,flags);
                    }
                    list.Add(renderer);
                }
                return list.ToArray();
            }
            var near=RenderParts(module,go.transform,module=="House");
            if(modules.ContainsKey(module+"_LOD1")){
                var detail=new LOD[3];detail[0]=new LOD(.45f,near);
                for(int level=1;level<=2;level++){
                    var group=new GameObject("Original geometry LOD "+level);group.transform.SetParent(go.transform,false);
                    detail[level]=new LOD(level==1?.16f:.008f,RenderParts(module+"_LOD"+level,group.transform,false));
                }
                var lod=go.AddComponent<LODGroup>();lod.fadeMode=LODFadeMode.None;lod.SetLODs(detail);lod.RecalculateBounds();
            }
            return go;
        }
        private static BoxCollider ColliderBox(Transform root,string label,WorldRect r,float height=3.2f,float baseY=0,int layer=0)
        {
            var go=new GameObject(label);go.transform.SetParent(root,false);go.layer=layer;
            go.transform.position=new Vector3((r.xMin+r.xMax)/2,baseY+height/2,(r.zMin+r.zMax)/2);
            var c=go.AddComponent<BoxCollider>();c.size=new Vector3(r.xMax-r.xMin,height,r.zMax-r.zMin);return c;
        }
        private static WorldRect Rect(float x,float z,float width,float depth)=>new WorldRect{xMin=x-width/2,xMax=x+width/2,zMin=z-depth/2,zMax=z+depth/2};
        private static GameObject Character()
        {
            Folder(Gen+"/Character");Folder(Gen+"/Character/Textures");Folder(Gen+"/Character/Materials");
            var fbx=Gen+"/Character/HistoricalTraveler.fbx";
            using(var src=File.OpenRead(Src+"/HistoricalTraveler.fbx.gz"))
            using(var gz=new GZipStream(src,CompressionMode.Decompress))
            using(var dst=File.Create(fbx))gz.CopyTo(dst);
            AssetDatabase.ImportAsset(fbx,ImportAssetOptions.ForceSynchronousImport);
            var imp=(ModelImporter)AssetImporter.GetAtPath(fbx);
            imp.animationType=ModelImporterAnimationType.Generic;
            imp.importAnimation=true;imp.importBlendShapes=true;imp.importCameras=false;imp.importLights=false;imp.importTangents=ModelImporterTangents.CalculateMikk;
            imp.materialImportMode=ModelImporterMaterialImportMode.ImportStandard;imp.optimizeGameObjects=false;
            imp.SaveAndReimport();
            imp=(ModelImporter)AssetImporter.GetAtPath(fbx);
            var clips=imp.defaultClipAnimations;
            foreach(var clip in clips)if(clip.name.Contains("Idle")||clip.name.Contains("Walk")||clip.name.Contains("Run")){clip.loopTime=true;clip.loopPose=true;}
            if(clips.Length>0){imp.clipAnimations=clips;imp.SaveAndReimport();}
            imp=(ModelImporter)AssetImporter.GetAtPath(fbx);imp.ExtractTextures(Gen+"/Character/Textures");AssetDatabase.Refresh();
            var data=AssetDatabase.LoadAllAssetsAtPath(fbx);var animations=data.OfType<AnimationClip>().Where(c=>!c.name.StartsWith("__preview__")).ToArray();
            AnimationClip Clip(string word)=>animations.FirstOrDefault(c=>!c.name.StartsWith("Key",StringComparison.OrdinalIgnoreCase)&&c.name.IndexOf(word,StringComparison.OrdinalIgnoreCase)>=0)??throw new InvalidDataException("Missing motion clip "+word);
            var animator=AnimatorController.CreateAnimatorControllerAtPath(Gen+"/Character/Locomotion.controller");
            animator.AddParameter("MovingSpeed",AnimatorControllerParameterType.Float);
            var sm=animator.layers[0].stateMachine;var state=sm.AddState("Locomotion");
            var blend=new BlendTree{name="Idle / walk / run",blendType=BlendTreeType.Simple1D,blendParameter="MovingSpeed",useAutomaticThresholds=false};
            AssetDatabase.AddObjectToAsset(blend,animator);blend.AddChild(Clip("Idle"),0);blend.AddChild(Clip("Walk"),1.65f);blend.AddChild(Clip("Run"),3.4f);state.motion=blend;sm.defaultState=state;
            var model=AssetDatabase.LoadAssetAtPath<GameObject>(fbx);
            if(!model)throw new InvalidDataException("Avatar import failed");
            var root=new GameObject("Historical Traveler");var visual=(GameObject)PrefabUtility.InstantiatePrefab(model);visual.transform.SetParent(root.transform,false);
            var a=visual.GetComponent<Animator>()??visual.AddComponent<Animator>();a.runtimeAnimatorController=animator;a.applyRootMotion=false;a.cullingMode=AnimatorCullingMode.CullUpdateTransforms;
            // Explicit materials from embedded textures, retain real face and cloth maps.
            var converted=new Dictionary<Material,Material>();
            foreach(var renderer in visual.GetComponentsInChildren<SkinnedMeshRenderer>(true)){
                var old=renderer.sharedMaterials;for(int i=0;i<old.Length;i++){
                    if(!old[i])continue;
                    if(!converted.TryGetValue(old[i],out var mat)){
                        mat=new Material(Shader.Find("Universal Render Pipeline/Lit")){name=old[i].name};
                        var tex=old[i].mainTexture;
                        if(!tex)tex=AssetDatabase.LoadAssetAtPath<Texture2D>(Gen+"/Character/Textures/"+old[i].name+".png");
                        if(tex){mat.SetTexture("_BaseMap",tex);mat.SetColor("_BaseColor",Color.white);}
                        else mat.SetColor("_BaseColor",old[i].HasProperty("_Color")?old[i].color:new Color(.40f,.32f,.24f));
                        mat.SetFloat("_Smoothness",.19f);if(old[i].name.Contains("skin")||old[i].name.Contains("Eye"))mat.SetFloat("_Smoothness",.37f);
                        if(old[i].name.Contains("beard"))mat.SetFloat("_Cull",0);
                        AssetDatabase.CreateAsset(mat,Gen+"/Character/Materials/"+Safe(old[i].name)+".mat");converted[old[i]]=mat;
                    }old[i]=mat;
                }renderer.sharedMaterials=old;renderer.updateWhenOffscreen=false;
            }
            if(visual.GetComponentsInChildren<SkinnedMeshRenderer>().Length<5)throw new InvalidDataException("Character is not a rigged model");
            root.AddComponent<AvatarAppearance>();
            var prefab=PrefabUtility.SaveAsPrefabAsset(root,Gen+"/Character/Traveler.prefab");UnityEngine.Object.DestroyImmediate(root);return prefab;
        }
        private static void Pipeline()
        {
            var renderer=ScriptableObject.CreateInstance<UniversalRendererData>();
            AssetDatabase.CreateAsset(renderer,Gen+"/UniversalRenderer.asset");
            var pipeline=ScriptableObject.CreateInstance<UniversalRenderPipelineAsset>();
            var so=new SerializedObject(pipeline);var arr=so.FindProperty("m_RendererDataList");
            if(arr==null)throw new InvalidOperationException("URP renderer API changed");
            arr.arraySize=1;arr.GetArrayElementAtIndex(0).objectReferenceValue=renderer;
            var scale=so.FindProperty("m_RenderScale");if(scale!=null)scale.floatValue=.88f;
            var shadow=so.FindProperty("m_ShadowDistance");if(shadow!=null)shadow.floatValue=36;
            var resolution=so.FindProperty("m_MainLightShadowmapResolution");if(resolution!=null)resolution.intValue=2048;
            so.ApplyModifiedPropertiesWithoutUndo();AssetDatabase.CreateAsset(pipeline,Gen+"/VillageURP.asset");
            GraphicsSettings.defaultRenderPipeline=pipeline;QualitySettings.renderPipeline=pipeline;
            PlayerSettings.colorSpace=ColorSpace.Linear;
        }
        [MenuItem("Lords of the Valley/Assemble 001 village")]
        public static void Assemble()
        {
            // Rebuild only generated new LOTV assets. Never touch source packs.
            if(AssetDatabase.IsValidFolder(Gen))AssetDatabase.DeleteAsset(Gen);
            Folder(Gen);Folder("Assets/Scenes");AssetDatabase.Refresh();
            var layoutAsset=AssetDatabase.LoadAssetAtPath<TextAsset>(Src+"/VillageLayout.json");
            var layout=WorldLayout.Parse(layoutAsset);
            Pipeline();AssembleAssets(layout);var avatar=Character();
            var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
            var world=new GameObject("Historical valley geometry").transform;
            var collision=new GameObject("Authoritative world collisions").transform;
            Module("Sandstone valley terrain","Landscape",world,Vector3.zero,Quaternion.identity);
            ColliderBox(collision,"Walkable earth",layout.bounds,.14f,-.14f);
            var doors=new FamilyDoor[4];
            foreach(var house in layout.houses){
                var home=Module("Family compound "+(house.seat+1),"House",world,house.Position(),Quaternion.Euler(0,house.yaw,0));
                var leaf=Module("Interactive timber door","Door",home.transform,new Vector3(-.56f,.19f,-2.725f),Quaternion.identity,false);
                var door=home.AddComponent<FamilyDoor>();door.seat=house.seat;door.leaf=leaf.transform;
                door.closedCollider=ColliderBox(collision,"Door closed "+house.seat,layout.doors[house.seat].rect,2.30f,.10f);
                door.openCollider=ColliderBox(collision,"Door open "+house.seat,layout.doors[house.seat].openRect,2.30f,.10f);door.openCollider.enabled=false;doors[house.seat]=door;
                ColliderBox(collision,"Interior floor "+house.seat,Rect(house.x,house.z,5.5f,4.95f),.23f);
                float z=house.z+(house.yaw==0?-4.55f:4.55f);
                ColliderBox(collision,"Courtyard floor "+house.seat,Rect(house.x,z,5.9f,3.78f),.13f);
                ColliderBox(collision,"Roof "+house.seat,Rect(house.x,house.z,6,5.4f),.30f,2.93f,9);
            }
            for(int i=0;i<layout.blocked.Length;i++){
                var r=layout.blocked[i];float w=r.xMax-r.xMin,d=r.zMax-r.zMin;
                ColliderBox(collision,"World obstacle "+i,r,(w<.7f&&d<.7f)?2.7f:(w>2&&d>1.2f)?1.05f:3.0f);
            }
            ColliderBox(collision,"West boundary",Rect(layout.bounds.xMin-.3f,0,.6f,50),5);
            ColliderBox(collision,"East boundary",Rect(layout.bounds.xMax+.3f,0,.6f,50),5);
            ColliderBox(collision,"South boundary",Rect(0,layout.bounds.zMin-.3f,50,.6f),5);
            ColliderBox(collision,"North boundary",Rect(0,layout.bounds.zMax+.3f,50,.6f),5);
            foreach(var stall in layout.market)Module("Merchant stall","Stall",world,stall.Position(),Quaternion.identity);
            Module("Stone village well","Well",world,layout.well.Position(),Quaternion.identity);
            for(int i=0;i<layout.palms.Length;i++)Module("Mature date palm",i%2==0?"PalmA":"PalmB",world,layout.palms[i].Position(),Quaternion.identity);
            var sunGo=new GameObject("Warm valley sunlight");var sun=sunGo.AddComponent<Light>();sun.type=LightType.Directional;sun.color=new Color(1,.87f,.70f);sun.intensity=1.5f;sun.shadows=LightShadows.Soft;sun.shadowStrength=.8f;sunGo.transform.rotation=Quaternion.Euler(47,-38,0);
            RenderSettings.ambientMode=AmbientMode.Trilight;RenderSettings.ambientSkyColor=new Color(.55f,.66f,.80f);RenderSettings.ambientEquatorColor=new Color(.52f,.42f,.32f);RenderSettings.ambientGroundColor=new Color(.25f,.21f,.16f);RenderSettings.fog=true;RenderSettings.fogColor=new Color(.73f,.65f,.54f);RenderSettings.fogMode=FogMode.ExponentialSquared;RenderSettings.fogDensity=.010f;
            var sky=new Material(Shader.Find("Skybox/Procedural"));sky.SetFloat("_AtmosphereThickness",.9f);sky.SetColor("_SkyTint",new Color(.69f,.76f,.83f));sky.SetColor("_GroundColor",new Color(.55f,.43f,.29f));AssetDatabase.CreateAsset(sky,Gen+"/ValleySky.mat");RenderSettings.skybox=sky;
            var cameraGo=new GameObject("Third person camera");cameraGo.tag="MainCamera";var camera=cameraGo.AddComponent<UnityEngine.Camera>();camera.fieldOfView=57;camera.nearClipPlane=.06f;camera.farClipPlane=120;camera.useOcclusionCulling=true;
            cameraGo.AddComponent<AudioListener>();var orbit=cameraGo.AddComponent<ThirdPersonOrbit>();
            var controller=new GameObject("Village game");var controls=controller.AddComponent<VillageTouchInput>();
            var game=controller.AddComponent<VillageGame>();game.layoutAsset=layoutAsset;game.avatarPrefab=avatar;game.controls=controls;game.orbit=orbit;game.worldCamera=camera;game.familyDoors=doors;
            game.uiFont=AssetDatabase.LoadAssetAtPath<Font>("Assets/Art/Fonts/LOTV-UI.ttf");if(!game.uiFont)throw new InvalidDataException("Licensed UI font missing");
            var audio=controller.AddComponent<AudioSource>();audio.clip=AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/ValleyAmbience.ogg");audio.loop=true;audio.spatialBlend=0;audio.volume=.55f;audio.playOnAwake=false;game.ambience=audio;
            var merchant=(GameObject)PrefabUtility.InstantiatePrefab(avatar);merchant.name="NPC village merchant";merchant.transform.position=new Vector3(layout.merchant.x,0,layout.merchant.z+1.8f);merchant.transform.rotation=Quaternion.Euler(0,180,0);var merchantRole=merchant.AddComponent<VillageResident>();merchantRole.animator=merchant.GetComponentInChildren<Animator>();merchantRole.merchant=true;
            foreach(var spec in new[]{new[]{-9f,-2f,-9f,3f,-9f,7f,-9f,3f},new[]{9f,3f,9f,-3f,9f,-7f,9f,-3f}}){
                var npc=(GameObject)PrefabUtility.InstantiatePrefab(avatar);npc.name="NPC village resident";npc.transform.position=new Vector3(spec[0],0,spec[1]);var r=npc.AddComponent<VillageResident>();r.animator=npc.GetComponentInChildren<Animator>();r.route=new[]{new Vector3(spec[0],0,spec[1]),new Vector3(spec[2],0,spec[3]),new Vector3(spec[4],0,spec[5]),new Vector3(spec[6],0,spec[7])};
            }
            EditorSceneManager.MarkSceneDirty(scene);if(!EditorSceneManager.SaveScene(scene,ScenePath))throw new InvalidOperationException("Scene save failed");
            EditorBuildSettings.scenes=new[]{new EditorBuildSettingsScene(ScenePath,true)};AssetDatabase.SaveAssets();
            Debug.Log("LOTV true village assembled: "+layout.sceneRevision);
        }
    }
}
#endif
