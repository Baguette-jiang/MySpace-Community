import com.android.apksig.ApkVerifier;
import java.io.File;
import java.util.List;
import java.security.cert.X509Certificate;

/** Checks two already signed release packages without opening the local keystore. */
public class VerifyUpgrade {
    private static List<X509Certificate> certificates(String apk) throws Exception {
        ApkVerifier.Result result = new ApkVerifier.Builder(new File(apk))
                .setMinCheckedPlatformVersion(26).setMaxCheckedPlatformVersion(35).build().verify();
        if (!result.isVerified() || !result.isVerifiedUsingV2Scheme() ||
                !result.isVerifiedUsingV3Scheme() || result.getSignerCertificates().isEmpty()) {
            throw new IllegalArgumentException("Unverified APK");
        }
        return result.getSignerCertificates();
    }
    public static void main(String[] args) throws Exception {
        if (!certificates(args[0]).equals(certificates(args[1]))) {
            throw new IllegalArgumentException("Signing certificate mismatch");
        }
        System.out.println("Both APKs verified, identical signing certificates");
    }
}
