package org.myspace.community;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

// This client is separate from the LAN sync transport. Use the system trust store and hostname checks.
final class AiTransport {
    private volatile boolean stopped;
    private volatile HttpsURLConnection connection;

    static URI target(String endpoint) throws Exception {
        URI url = new URI(endpoint);
        if (endpoint.length() > 550 || !"https".equals(url.getScheme()) ||
                url.getHost() == null || !url.getHost().matches("([a-z0-9][a-z0-9-]*\\.)+[a-z][a-z0-9-]*") ||
                url.getHost().endsWith(".localhost") || url.getHost().endsWith(".local") ||
                url.getPort() == 0 || url.getPort() > 65535 || url.getUserInfo() != null ||
                url.getRawQuery() != null || url.getRawFragment() != null ||
                !url.getRawPath().matches("[a-zA-Z0-9._~/-]*/chat/completions") ||
                url.getRawPath().matches(".*/\\.{1,2}/.*") ||
                !url.normalize().equals(url)) throw new IllegalArgumentException();
        return url;
    }

    void cancel() {
        stopped = true;
        HttpsURLConnection c = connection;
        if (c != null) c.disconnect();
    }

    String post(String endpoint, String key, String payload) {
        try {
            if (!key.matches("[!-~]{1,2048}") || payload.length() > 524288) return "!key";
            HttpsURLConnection c = (HttpsURLConnection) target(endpoint).toURL().openConnection();
            connection = c;
            if (stopped) return "!timeout";
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(12000);
            c.setReadTimeout(60000);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("Authorization", "Bearer " + key);
            byte[] data = payload.getBytes(StandardCharsets.UTF_8);
            c.setFixedLengthStreamingMode(data.length);
            try (OutputStream stream = c.getOutputStream()) {
                if (stopped) return "!timeout";
                stream.write(data);
            }
            int status = c.getResponseCode();
            if (status < 200 || status >= 300) return "!" + status;
            try (InputStream input = c.getInputStream()) {
                byte[] buffer = new byte[8192];
                ByteArrayOutputStream result = new ByteArrayOutputStream();
                for (int n; (n = input.read(buffer)) >= 0;) {
                    if (stopped) return "!timeout";
                    if (result.size() + n > 524288) return "!large";
                    result.write(buffer, 0, n);
                }
                return result.toString("UTF-8");
            }
        } catch (SocketTimeoutException timeout) {
            return "!timeout";
        } catch (Exception ignored) {
            return "!network";
        } finally {
            HttpsURLConnection c = connection;
            connection = null;
            if (c != null) c.disconnect();
        }
    }
}
