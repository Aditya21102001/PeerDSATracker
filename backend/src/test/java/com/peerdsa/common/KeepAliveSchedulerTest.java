package com.peerdsa.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import com.peerdsa.config.KeepAliveProperties;
import java.io.IOException;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class KeepAliveSchedulerTest {

    @Test
    void doesNothingWhenUrlIsBlank() {
        List<URI> called = new ArrayList<>();
        KeepAliveScheduler scheduler =
                new KeepAliveScheduler(new KeepAliveProperties(true, "  ", 480_000L), uri -> {
                    called.add(uri);
                    return 200;
                });

        scheduler.keepAlive();

        assertThat(called).isEmpty();
    }

    @Test
    void doesNothingWhenDisabled() {
        List<URI> called = new ArrayList<>();
        KeepAliveScheduler scheduler = new KeepAliveScheduler(
                new KeepAliveProperties(false, "https://peerdsatracker.onrender.com", 480_000L),
                uri -> {
                    called.add(uri);
                    return 200;
                });

        scheduler.keepAlive();

        assertThat(called).isEmpty();
    }

    @Test
    void appendsActuatorHealthWhenBaseUrlHasNoPath() {
        List<URI> called = new ArrayList<>();
        KeepAliveScheduler scheduler = new KeepAliveScheduler(
                new KeepAliveProperties(true, "https://peerdsatracker.onrender.com/", 480_000L),
                uri -> {
                    called.add(uri);
                    return 200;
                });

        scheduler.keepAlive();

        assertThat(called).containsExactly(URI.create("https://peerdsatracker.onrender.com/actuator/health"));
    }

    @Test
    void preservesExplicitPathWhenProvided() {
        List<URI> called = new ArrayList<>();
        KeepAliveScheduler scheduler = new KeepAliveScheduler(
                new KeepAliveProperties(true, "https://peerdsatracker.onrender.com/api/meta", 480_000L),
                uri -> {
                    called.add(uri);
                    return 200;
                });

        scheduler.keepAlive();

        assertThat(called).containsExactly(URI.create("https://peerdsatracker.onrender.com/api/meta"));
    }

    @Test
    void swallowsNetworkErrorsWithoutThrowing() {
        KeepAliveScheduler scheduler = new KeepAliveScheduler(
                new KeepAliveProperties(true, "https://peerdsatracker.onrender.com", 480_000L),
                uri -> {
                    throw new IOException("connection reset");
                });

        assertThatCode(scheduler::keepAlive).doesNotThrowAnyException();
    }
}
