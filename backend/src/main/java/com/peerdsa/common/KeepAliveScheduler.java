package com.peerdsa.common;

import com.peerdsa.config.KeepAliveProperties;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Periodically pings the backend's own external URL while awake so Render's 15-minute idle timer
 * is reset continuously.
 */
@Component
public class KeepAliveScheduler {

    private static final Logger log = LoggerFactory.getLogger(KeepAliveScheduler.class);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(10);

    @FunctionalInterface
    interface PingTransport {
        int get(URI uri) throws IOException, InterruptedException;
    }

    private final KeepAliveProperties properties;
    private final PingTransport transport;

    @Autowired
    public KeepAliveScheduler(KeepAliveProperties properties) {
        this(properties, defaultTransport());
    }

    KeepAliveScheduler(KeepAliveProperties properties, PingTransport transport) {
        this.properties = properties;
        this.transport = transport;
    }

    @Scheduled(
            fixedDelayString = "${app.keep-alive.interval-ms:480000}",
            initialDelayString = "${app.keep-alive.interval-ms:480000}")
    public void keepAlive() {
        URI target = properties.targetUri();
        if (target == null) {
            return;
        }
        try {
            int status = transport.get(target);
            if (status >= 200 && status < 400) {
                log.debug("Keep-alive ping to {} succeeded with {}", target, status);
            } else {
                log.warn("Keep-alive ping to {} returned HTTP {}", target, status);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            log.debug("Keep-alive ping interrupted");
        } catch (Exception e) {
            log.warn("Keep-alive ping to {} failed: {}", target, e.getMessage());
        }
    }

    private static PingTransport defaultTransport() {
        HttpClient client = HttpClient.newBuilder()
                .connectTimeout(REQUEST_TIMEOUT)
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
        return uri -> {
            HttpRequest request = HttpRequest.newBuilder(uri)
                    .GET()
                    .timeout(REQUEST_TIMEOUT)
                    .header("User-Agent", "PeerDSATracker-KeepAlive/1.0")
                    .build();
            HttpResponse<Void> response = client.send(request, HttpResponse.BodyHandlers.discarding());
            return response.statusCode();
        };
    }
}
