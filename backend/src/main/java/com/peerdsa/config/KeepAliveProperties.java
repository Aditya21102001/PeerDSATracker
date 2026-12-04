package com.peerdsa.config;

import java.net.URI;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Binds {@code app.keep-alive.*} for periodic external-URL self-pings.
 *
 * <p>On Render's free plan, instances spin down after 15 minutes with no inbound HTTP traffic.
 * Pinging the service's own public {@code RENDER_EXTERNAL_URL} every 8 minutes keeps inbound traffic
 * flowing through Render's edge proxy while the process is running, without touching local dev or
 * tests (where {@code url} is blank by default).
 *
 * <p>Note: once a container is already stopped (for example right after a cold deploy or platform
 * restart), an internal scheduler cannot run until an external trigger wakes it -- pair this with
 * an external monitor such as cron-job.org, UptimeRobot, or the Cloudflare Worker in
 * {@code infra/keep-alive-worker}.
 */
@ConfigurationProperties(prefix = "app.keep-alive")
public record KeepAliveProperties(boolean enabled, String url, long intervalMs) {

    public static final long DEFAULT_INTERVAL_MS = 480_000L;

    public KeepAliveProperties {
        url = url == null ? "" : url.trim();
        if (intervalMs <= 0) {
            intervalMs = DEFAULT_INTERVAL_MS;
        }
    }

    /**
     * Resolves the liveness endpoint URI to ping, or {@code null} when keep-alive is disabled or no
     * public URL is configured.
     */
    public URI targetUri() {
        if (!enabled || url.isBlank()) {
            return null;
        }
        String normalized = url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
        URI parsed = URI.create(normalized);
        String path = parsed.getPath();
        if (path == null || path.isEmpty() || "/".equals(path)) {
            return URI.create(normalized + "/actuator/health");
        }
        return parsed;
    }
}
