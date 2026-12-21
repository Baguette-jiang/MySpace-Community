package org.myspace.community;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.*;

/** Desktop JVM smoke test of the same certificate verifier as the installed app. Never included in classes.dex. */
public final class LanProbe {
    private static SSLSocket open(String pin, int port) throws Exception {
        Socket tunnel = new Socket();
        tunnel.connect(new InetSocketAddress("127.0.0.1",port),3000);
        tunnel.setSoTimeout(5000);
        SSLSocket socket=(SSLSocket)SyncTransport.pinned(pin).getSocketFactory()
            .createSocket(tunnel,"192.168.100.100",port,true);
        SSLParameters options=socket.getSSLParameters();
        options.setEndpointIdentificationAlgorithm("HTTPS");
        socket.setSSLParameters(options);
        return socket;
    }

    public static void main(String[] args) throws Exception {
        if(!SyncTransport.lanAddress("192.168.100.100") || !SyncTransport.lanAddress("100.72.1.2") ||
              SyncTransport.lanAddress("100.63.255.254") || SyncTransport.lanAddress("100.128.0.1") ||
              SyncTransport.lanAddress("127.0.0.1") || SyncTransport.lanAddress("192.168.001.0") ||
              SyncTransport.lanAddress("172.32.0.0") || SyncTransport.lanAddress("8.8.8.8")) {
            throw new AssertionError("Invalid LAN filter");
        }
        int port=Integer.parseInt(args[0]);
        try(SSLSocket wrong=open("0".repeat(64),port)){
            wrong.startHandshake();
            throw new AssertionError("Wrong pin accepted");
        } catch (SSLHandshakeException expected) {}
        try(SSLSocket real=open(args[1],port)){
            real.startHandshake();
            byte[] body=System.in.readAllBytes();
            String header="POST /offer HTTP/1.1\r\nHost: 192.168.100.100:"+port+"\r\n"+
                "Content-Type: application/json\r\nContent-Length: "+body.length+"\r\n"+
                "Connection: close\r\nAuthorization: Bearer "+args[2]+"\r\n\r\n";
            OutputStream out=real.getOutputStream();
            out.write(header.getBytes(StandardCharsets.US_ASCII));
            out.write(body);
            out.flush();
            String response=new BufferedReader(new InputStreamReader(real.getInputStream(),StandardCharsets.UTF_8)).readLine();
            if(response==null||!response.startsWith("HTTP/1.1 202"))throw new AssertionError(response);
        }
    }
}
