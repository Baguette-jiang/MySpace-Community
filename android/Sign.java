import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.security.*;
import java.security.cert.X509Certificate;
import java.util.Collections;
import java.io.*;

public class Sign {
 public static void main(String[] args) throws Exception {
   KeyStore keys=KeyStore.getInstance("PKCS12");
   char[] pass=System.getenv("MYSPACE_SIGN_PASSWORD").toCharArray();
   try(FileInputStream stream=new FileInputStream(args[0])){keys.load(stream,pass);}
   String alias=args[3];
   if (!keys.isKeyEntry(alias)) throw new IllegalArgumentException("Community signing alias not found");
   PrivateKey key=(PrivateKey)keys.getKey(alias,pass);
   X509Certificate cert=(X509Certificate)keys.getCertificate(alias);
   ApkSigner.SignerConfig config=new ApkSigner.SignerConfig.Builder(alias,key,Collections.singletonList(cert)).build();
   File output=new File(args[2]);
   new ApkSigner.Builder(Collections.singletonList(config))
    .setInputApk(new File(args[1])).setOutputApk(output).setMinSdkVersion(26)
    .setV1SigningEnabled(true).setV2SigningEnabled(true).setV3SigningEnabled(true).setV4SigningEnabled(false)
    .build().sign();
   ApkVerifier.Result verdict=new ApkVerifier.Builder(output).setMinCheckedPlatformVersion(26).setMaxCheckedPlatformVersion(35).build().verify();
   if(!verdict.isVerified()||!verdict.isVerifiedUsingV2Scheme()||!verdict.isVerifiedUsingV3Scheme())throw new Exception("APK verification failed: "+verdict.getAllErrors());
   System.out.println("APK signature verified (v2, v3), Android API 26-35");
 }
}
