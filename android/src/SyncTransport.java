package org.myspace.community;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.IOException;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/** The scanned ticket names one LAN host, one single-use token and one exact TLS certificate. */
public final class SyncTransport {
    private static final int MAX = 16*1024*1024;
    static boolean lanAddress(String host) {
        if(!host.matches("([0-9]{1,3}\\.){3}[0-9]{1,3}")) return false;
        String[] parts=host.split("\\.");
        for(String part:parts) {
            int n=Integer.parseInt(part);
            if(n>255 || !part.equals(String.valueOf(n))) return false;
        }
        int a=Integer.parseInt(parts[0]), b=Integer.parseInt(parts[1]);
        return a==10 || (a==192&&b==168) || (a==172&&b>=16&&b<=31) || (a==100&&b>=64&&b<=127);
    }
    private static byte[] unhex(String s) {
        byte[] raw=new byte[s.length()/2];
        for(int n=0;n<raw.length;n++)raw[n]=(byte)Integer.parseInt(s.substring(n*2,n*2+2),16);
        return raw;
    }
    static SSLContext pinned(String pin) throws Exception {
        if(!pin.matches("[0-9a-f]{64}"))throw new IOException("Invalid pin");
        final byte[] expected=unhex(pin);
        SSLContext context=SSLContext.getInstance("TLS");
        context.init(null,new TrustManager[]{new X509TrustManager(){
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkClientTrusted(X509Certificate[] chain,String type) throws CertificateException {
                throw new CertificateException("Client certificates are not used");
            }
            public void checkServerTrusted(X509Certificate[] chain,String type) throws CertificateException {
                if(chain==null || chain.length==0)throw new CertificateException("Missing server certificate");
                chain[0].checkValidity();
                try{
                    byte[] actual=MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded());
                    if(!MessageDigest.isEqual(expected,actual))throw new CertificateException("Wrong pairing certificate");
                }catch(java.security.NoSuchAlgorithmException e){throw new CertificateException(e);}
            }
        }},null);
        return context;
    }
    public static String post(String host,int port,String pin,String token,String client,String action,String payload) throws Exception {
        if(!lanAddress(host)||port<1024||port>65535||!token.matches("[0-9a-f]{64}")||
           !client.matches("[0-9a-f]{64}")||!action.matches("offer|result|ack|cancel"))throw new IOException("Invalid ticket");
        byte[] bytes=payload.getBytes(StandardCharsets.UTF_8);
        if(bytes.length>MAX)throw new IOException("Request too large");
        URL url=new URL("https",host,port,"/"+action);
        HttpsURLConnection c=(HttpsURLConnection)url.openConnection(Proxy.NO_PROXY);
        try {
            c.setSSLSocketFactory(pinned(pin).getSocketFactory());
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(6500);
            c.setReadTimeout(21000);
            c.setRequestMethod("POST");
            c.setRequestProperty("Content-Type","application/json");
            c.setRequestProperty("Authorization","Bearer "+token);
            c.setRequestProperty("X-MySpace-Client",client);
            c.setRequestProperty("Connection","close");
            c.setDoOutput(true);
            c.setFixedLengthStreamingMode(bytes.length);
            try(OutputStream out=c.getOutputStream()){out.write(bytes);}
            int code=c.getResponseCode();
            if(code==202)return "";
            if(code!=200)throw new IOException("HTTP "+code);
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] chunk=new byte[16384];
                int n;
                while((n=in.read(chunk))!=-1){
                    if(out.size()+n>MAX)throw new IOException("Response too large");
                    out.write(chunk,0,n);
                }
                return new String(out.toByteArray(),StandardCharsets.UTF_8);
            }
        } finally { c.disconnect(); }
    }
}
