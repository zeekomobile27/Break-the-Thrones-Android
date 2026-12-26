package com.zeekoltd.breakthethrones

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.util.Base64
import android.view.Gravity
import android.widget.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.app.AlertDialog
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.UUID
import java.util.concurrent.Executors

/** Server-owned profile. Only name and avatar are editable; never imports a local game save. */
class LiveProfileActivity : AppCompatActivity() {
    private val worker=Executors.newSingleThreadExecutor()
    private var confirmed:JSONObject?=null
    private var draft:JSONObject?=null
    private var pending:JSONObject?=null
    private var busy=false
    private lateinit var name:EditText
    private lateinit var preview:ImageView
    private lateinit var status:TextView
    private lateinit var save:Button
    private lateinit var reload:Button
    private lateinit var remove:Button
    private val avatarButtons=mutableListOf<Button>()
    private fun tr(ar:String,en:String)=LanguageManager.tr(ar,en)
    private fun dp(n:Int)=(n*resources.displayMetrics.density+.5f).toInt()
    private val picker=registerForActivityResult(ActivityResultContracts.GetContent()){uri->
        if(uri!=null&&!busy&&pending==null&&draft!=null)loadAvatar(uri)
    }
    override fun attachBaseContext(newBase:Context)=super.attachBaseContext(LanguageManager.localizedContext(newBase))
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState)
        if(!BuildConfig.BTT_LIVE_SERVER){finish();return}
        EdgeToEdgeImmersive.apply(this)
        val root=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(20),dp(24),dp(20),dp(24));setBackgroundColor(0xff241a11.toInt())}
        fun title(text:String,size:Float)=TextView(this).apply{this.text=text;textSize=size;setTextColor(0xfff1d39b.toInt());gravity=Gravity.CENTER}
        fun button(text:String,action:()->Unit)=Button(this).apply{this.text=text;setOnClickListener{action()}}
        root.addView(title(tr("الملف الشخصي","Player profile"),22f))
        preview=ImageView(this).apply{scaleType=ImageView.ScaleType.FIT_CENTER;setImageResource(R.drawable.img_avatar_king)}
        root.addView(preview,LinearLayout.LayoutParams(-1,dp(120)))
        name=EditText(this).apply{hint=tr("اسم اللاعب","Player name");setTextColor(Color.WHITE);setHintTextColor(Color.LTGRAY);isSingleLine=true;filters=arrayOf(android.text.InputFilter.LengthFilter(32))}
        root.addView(name)
        status=title(tr("جارٍ تحميل الملف من الخادم…","Loading your server profile…"),14f);root.addView(status)
        val avatars=listOf("king" to tr("الملك","King"),"knight" to tr("الفارس","Knight"),"assassin" to tr("المحارب","Warrior"),"emperor" to tr("الإمبراطور","Emperor"))
        for((key,label) in avatars){
            val b=button(label){choose("builtin",key,"")};avatarButtons.add(b);root.addView(b)
        }
        val custom=button(tr("اختيار صورة","Choose picture")){picker.launch("image/*")};avatarButtons.add(custom);root.addView(custom)
        save=button(tr("حفظ مؤكد من الخادم","Save on server")){submit()};root.addView(save)
        reload=button(tr("تحديث الملف","Reload profile")){load()};root.addView(reload)
        remove=button(tr("طلب حذف الحساب","Request account deletion")){confirmDelete()};root.addView(remove)
        root.addView(button(tr("العودة للمدينة","Return to city")){finish()})
        setContentView(ScrollView(this).apply{isFillViewport=true;addView(root)})
        load()
    }
    private fun controls(){
        val ready=confirmed!=null&&!busy
        name.isEnabled=ready&&pending==null;avatarButtons.forEach{it.isEnabled=ready&&pending==null}
        save.isEnabled=ready;reload.isEnabled=!busy;remove.isEnabled=ready&&pending==null
    }
    private fun runServer(operation:()->JSONObject,complete:(JSONObject)->Unit){
        if(busy)return
        busy=true;controls()
        worker.execute{
            val result=runCatching(operation)
            runOnUiThread{
                if(isFinishing||isDestroyed)return@runOnUiThread
                busy=false
                result.fold(onSuccess={complete(it)},onFailure={
                    status.text=tr("لم يؤكد الخادم الطلب. أعد المحاولة أو حدّث الملف للتحقق.","The server did not confirm this request. Retry or reload to verify.")
                })
                controls()
            }
        }
    }
    private fun transport()=LiveCallableTransport(applicationContext).apply{open()}
    private fun accept(value:JSONObject){
        confirmed=value;draft=JSONObject(value.getJSONObject("profile").toString());pending=null
        name.setText(draft!!.getString("displayName"));LiveProfileArt.bind(preview,draft!!)
        status.text=tr("الملف مؤكد من الخادم.","Profile confirmed by server.")
    }
    private fun load(){
        runServer({transport().call("getLiveProfile",JSONObject())}){accept(it)}
    }
    private fun choose(kind:String,key:String,data:String){
        if(busy||pending!=null)return
        draft?.let{it.put("avatarKind",kind).put("avatarResource",key).put("avatarBase64",data);LiveProfileArt.bind(preview,it)}
    }
    private fun loadAvatar(uri:Uri){
        if(busy)return
        busy=true;controls()
        worker.execute{
            val result=runCatching {
                val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true}
                contentResolver.openInputStream(uri)!!.use{BitmapFactory.decodeStream(it,null,bounds)}
                require(bounds.outWidth>0&&bounds.outHeight>0&&bounds.outWidth<=32000&&bounds.outHeight<=32000)
                var sample=1
                while(maxOf(bounds.outWidth,bounds.outHeight)/sample>384)sample*=2
                val source=contentResolver.openInputStream(uri)!!.use{BitmapFactory.decodeStream(it,null,BitmapFactory.Options().apply{inSampleSize=sample})}!!
                val ratio=minOf(1f,160f/maxOf(source.width,source.height))
                val bitmap=Bitmap.createScaledBitmap(source,(source.width*ratio).toInt().coerceAtLeast(1),(source.height*ratio).toInt().coerceAtLeast(1),true)
                val bytes=ByteArrayOutputStream()
                for(q in listOf(80,60,40,25)){
                    bytes.reset();check(bitmap.compress(Bitmap.CompressFormat.WEBP,q,bytes))
                    if(bytes.size()<=21000)break
                }
                if(bitmap!==source)bitmap.recycle();source.recycle()
                require(bytes.size() in 20..21000)
                Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP)
            }
            runOnUiThread{
                if(isFinishing||isDestroyed)return@runOnUiThread
                busy=false;result.fold(onSuccess={choose("custom","",it)},onFailure={status.text=tr("تعذر تجهيز هذه الصورة.","Could not prepare that picture.")});controls()
            }
        }
    }
    private fun submit(){
        val d=draft?:return
        val value=name.text.toString().trim()
        if(value.isEmpty())return
        val request=pending?:JSONObject().put("operationId",UUID.randomUUID().toString()).put("expectedRevision",confirmed!!.getLong("revision")).put("profile",JSONObject(d.toString()).put("displayName",value)).also{pending=it}
        runServer({transport().call("updateLiveProfile",request)}){accept(it)}
    }
    private fun confirmDelete(){
        AlertDialog.Builder(this).setTitle(tr("طلب حذف الحساب","Request account deletion"))
            .setMessage(tr("سيُقفل دخول الحساب إلى المملكة ويرسل الطلب للمراجعة؛ لا تُحذف البيانات فورًا. يلزم تأكيد Google مجددًا.","Your kingdom access will be locked and a deletion request recorded for review. Data is not immediately erased. Confirm your Google identity again."))
            .setNegativeButton(tr("إلغاء","Cancel"),null)
            .setPositiveButton(tr("تأكيد","Confirm")){_,_->
                if(!busy){GoogleSignInFlow.reauthenticate(this){error->runOnUiThread{
                    if(!isFinishing&&!isDestroyed&&error==null)runServer({transport().call("requestLiveDeletion",JSONObject().put("confirm",true))}){
                        if(it.optBoolean("deletionPending"))LiveEntryActivity.signOutAndExit(this)
                    } else if(!isFinishing&&!isDestroyed)status.text=tr("تعذر إعادة التحقق.","Reauthentication failed.")
                }}}
            }.show()
    }
    override fun onDestroy(){worker.shutdown();super.onDestroy()}
}
object LiveProfileArt{
    fun bind(view:ImageView,profile:JSONObject){
        val drawable=when(profile.optString("avatarResource")){
            "knight"->R.drawable.img_avatar_knight
            "assassin"->R.drawable.img_avatar_assassin
            "emperor"->R.drawable.img_avatar_emperor
            else->R.drawable.img_avatar_king
        }
        view.setImageResource(drawable)
        if(profile.optString("avatarKind")=="custom")runCatching {
            val b=Base64.decode(profile.getString("avatarBase64"),Base64.NO_WRAP)
            require(b.size in 20..21000)
            val opts=BitmapFactory.Options().apply{inJustDecodeBounds=true}
            BitmapFactory.decodeByteArray(b,0,b.size,opts)
            require(opts.outWidth in 1..512&&opts.outHeight in 1..512)
            BitmapFactory.decodeByteArray(b,0,b.size)?.let{view.setImageBitmap(it)}
        }
    }
}
