package com.zeekoltd.lotv;
import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.unity3d.player.UnityPlayer;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.nio.charset.StandardCharsets;

// A Firebase refresh token is encrypted using an AndroidKeyStore key. It is
// never stored in PlayerPrefs, logs, a plain text file or the APK.
public final class SecureSession {
  private static final String ALIAS="lotv.auth.v1", PREF="lotv_secure_session";
  private static SharedPreferences prefs(){return UnityPlayer.currentActivity.getSharedPreferences(PREF,Context.MODE_PRIVATE);}
  private static SecretKey key() throws Exception {
    KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
    if(!ks.containsAlias(ALIAS)){
      KeyGenerator kg=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
      kg.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
          .setRandomizedEncryptionRequired(true).build());kg.generateKey();
    }
    return (SecretKey)ks.getKey(ALIAS,null);
  }
  public static synchronized void store(String token) throws Exception {
    Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
    byte[] ciphertext=c.doFinal(token.getBytes(StandardCharsets.UTF_8));
    prefs().edit().putString("iv",Base64.encodeToString(c.getIV(),Base64.NO_WRAP))
        .putString("value",Base64.encodeToString(ciphertext,Base64.NO_WRAP)).commit();
  }
  public static synchronized String load() {
    try{
      String iv=prefs().getString("iv",null),value=prefs().getString("value",null);
      if(iv==null||value==null)return null;
      Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
      c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(iv,Base64.NO_WRAP)));
      return new String(c.doFinal(Base64.decode(value,Base64.NO_WRAP)),StandardCharsets.UTF_8);
    }catch(Exception e){clear();return null;}
  }
  public static synchronized void clear(){try{prefs().edit().clear().commit();}catch(Exception ignored){}}
}
