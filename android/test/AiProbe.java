package org.myspace.community;

import java.net.URL;
import java.net.URLStreamHandler;
import java.io.InputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.cert.Certificate;
import javax.net.ssl.HttpsURLConnection;

/** Runs in an isolated JVM. Every HTTPS connection is replaced in memory before use. */
public final class AiProbe {
    private static final String ENDPOINT = "https://api.example.com/v1/chat/completions";
    private static FakeConnection last;
    private static int count;
    private static int code = 200;
    private static byte[] reply = "模型回复".getBytes(StandardCharsets.UTF_8);

    private static final class FakeConnection extends HttpsURLConnection {
        final ByteArrayOutputStream sent = new ByteArrayOutputStream();
        boolean closed;
        FakeConnection(URL url) { super(url); }
        public void connect() {}
        public void disconnect() { closed = true; }
        public boolean usingProxy() { return false; }
        public String getCipherSuite() { return ""; }
        public Certificate[] getLocalCertificates() { return null; }
        public Certificate[] getServerCertificates() { return null; }
        public OutputStream getOutputStream() { return sent; }
        public int getResponseCode() { return code; }
        public InputStream getInputStream() { return new ByteArrayInputStream(reply); }
    }

    private static void check(boolean ok) {
        if (!ok) throw new AssertionError("Android model request contract failed");
    }
    public static void main(String[] args) throws Exception {
        URL.setURLStreamHandlerFactory(protocol -> {
            if (!"https".equals(protocol) && !"http".equals(protocol)) return null;
            return new URLStreamHandler() {
                protected FakeConnection openConnection(URL url) {
                    count++;
                    last = new FakeConnection(url);
                    return last;
                }
            };
        });
        String[] invalid = { "https://127.0.0.1/chat/completions", "https://localhost/chat/completions",
            ENDPOINT.replace("https:", "http:"), ENDPOINT + "?token=abc", ENDPOINT + "#fragment",
            ENDPOINT.replace("api.example.com","user@api.example.com"), ENDPOINT + "/other", ENDPOINT.replace("v1","..") };
        for (String bad : invalid) {
            if (!new AiTransport().post(bad, "example", "{}").equals("!network"))
                throw new AssertionError("Unexpected endpoint accepted in test " + bad);
        }
        check(new AiTransport().post(ENDPOINT,"test\nkey", "{}").equals("!key"));
        check(count == 0);
        check(new AiTransport().post(ENDPOINT, "example", "模拟消息").equals("模型回复"));
        check(count == 1 && last.closed && !last.getInstanceFollowRedirects() && !last.getUseCaches());
        check("POST".equals(last.getRequestMethod()) && "Bearer example".equals(last.getRequestProperty("Authorization")));
        check("模拟消息".equals(last.sent.toString("UTF-8")));
        code = 302;
        check(new AiTransport().post(ENDPOINT, "example", "{}").equals("!302") && count == 2);
        code = 401;
        check(new AiTransport().post(ENDPOINT, "example", "{}").equals("!401"));
        code = 200;
        reply = new byte[524289];
        check(new AiTransport().post(ENDPOINT, "example", "{}").equals("!large"));
        AiTransport stopped = new AiTransport();
        stopped.cancel();
        check(stopped.post(ENDPOINT,"example","{}").equals("!timeout") && last.sent.size()==0);
    }
}
