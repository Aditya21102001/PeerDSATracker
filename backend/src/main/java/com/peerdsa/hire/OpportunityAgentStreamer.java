package com.peerdsa.hire;

import com.peerdsa.hire.HireDtos.JobOpeningDto;
import com.peerdsa.hire.RealJobAggregatorService.AgentListener;
import com.peerdsa.hire.RealJobAggregatorService.AgentScanResult;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import tools.jackson.databind.ObjectMapper;

/**
 * Streams real-time Opportunity Agent progress and newly discovered Java, Angular, Spring Boot,
 * and Microservices roles over Server-Sent Events as each ATS/remote source responds.
 */
@Component
public class OpportunityAgentStreamer {

    private static final Logger log = LoggerFactory.getLogger(OpportunityAgentStreamer.class);
    private static final long EMITTER_TIMEOUT_MS = 90_000L;

    private final RealJobAggregatorService aggregator;
    private final HireService hireService;
    private final ObjectMapper mapper;
    private final ExecutorService executor;

    public OpportunityAgentStreamer(
            RealJobAggregatorService aggregator,
            HireService hireService,
            ObjectMapper mapper) {
        this.aggregator = aggregator;
        this.hireService = hireService;
        this.mapper = mapper;
        AtomicInteger seq = new AtomicInteger(1);
        this.executor = Executors.newFixedThreadPool(2, r -> {
            Thread t = new Thread(r, "hire-agent-stream-" + seq.getAndIncrement());
            t.setDaemon(true);
            return t;
        });
    }

    /** Opens an SSE stream scanning target stacks and pushing matching openings live. */
    public SseEmitter stream(Long userId, List<String> stacks) {
        SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MS);
        emitter.onError(e -> log.debug("Opportunity agent SSE errored for user {}: {}", userId, e.getMessage()));
        emitter.onTimeout(emitter::complete);

        executor.submit(() -> run(emitter, userId, stacks));
        return emitter;
    }

    private void run(SseEmitter emitter, Long userId, List<String> stacks) {
        Object emitLock = new Object();
        try {
            send(emitter, emitLock, "status", Map.of(
                    "source", "AGENT",
                    "message", "Launching live Java, Angular, Spring Boot & Microservices Opportunity Agent…"));

            AgentScanResult result = aggregator.scanOpportunities(stacks, new AgentListener() {
                @Override
                public void onStatus(String source, String message) {
                    send(emitter, emitLock, "status", Map.of("source", source, "message", message));
                }

                @Override
                public void onJobFound(JobOpening savedJob) {
                    try {
                        JobOpeningDto dto = hireService.scoreJobForUser(userId, savedJob);
                        send(emitter, emitLock, "job", dto);
                    } catch (Exception e) {
                        log.debug("Skipped streaming job {}: {}", savedJob.getId(), e.getMessage());
                    }
                }

                @Override
                public void onSourceDone(String source, int newlySaved) {
                    send(emitter, emitLock, "source_done", Map.of("source", source, "found", newlySaved));
                }
            });

            send(emitter, emitLock, "done", Map.of(
                    "newlyFetched", result.newlyFetched(),
                    "sourceSummary", result.sourceSummary(),
                    "scannedAt", result.scannedAt().toString(),
                    "message", result.newlyFetched() > 0
                            ? "Agent discovered " + result.newlyFetched() + " fresh real-URL opportunities!"
                            : "Scan complete — all real-time opportunities are already in your feed."));
            emitter.complete();
        } catch (Exception e) {
            log.warn("Opportunity agent stream aborted: {}", e.getMessage());
            send(emitter, emitLock, "error", Map.of(
                    "message", "Live scan interrupted: " + (e.getMessage() != null ? e.getMessage() : "unknown error")));
            emitter.complete();
        }
    }

    private void send(SseEmitter emitter, Object lock, String eventName, Object payload) {
        try {
            String json = mapper.writeValueAsString(payload);
            synchronized (lock) {
                emitter.send(SseEmitter.event().name(eventName).data(json));
            }
        } catch (IOException | IllegalStateException ignored) {
            // Client closed connection mid-stream; ignore silently.
        }
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }
}
