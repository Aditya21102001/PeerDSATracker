package com.peerdsa.hire;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.peerdsa.hire.RealJobAggregatorService.AgentListener;
import com.peerdsa.hire.RealJobAggregatorService.AgentScanResult;
import com.peerdsa.hire.RealJobAggregatorService.HttpResult;
import com.peerdsa.hire.RealJobAggregatorService.UrlProbeOutcome;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.ObjectMapper;

class RealJobAggregatorServiceTest {

    private JobOpeningRepository jobRepo;
    private Map<String, JobOpening> savedByUrl;
    private AtomicLong idSeq;

    @BeforeEach
    void setUp() {
        jobRepo = mock(JobOpeningRepository.class);
        savedByUrl = new LinkedHashMap<>();
        idSeq = new AtomicLong(100);

        when(jobRepo.existsByExternalApplyUrl(anyString()))
                .thenAnswer(i -> savedByUrl.containsKey(i.<String>getArgument(0)));
        when(jobRepo.save(any(JobOpening.class))).thenAnswer(i -> {
            JobOpening job = i.getArgument(0);
            if (job.getId() == null) {
                ReflectionTestUtils.setField(job, "id", idSeq.getAndIncrement());
            }
            savedByUrl.put(job.getExternalApplyUrl(), job);
            return job;
        });
    }

    @Test
    void scansTargetStacksAcrossSourcesRejectingIrrelevantAndJavaScriptOnlyRoles() {
        RealJobAggregatorService.HttpFetcher fakeFetcher = url -> {
            if (url.equals("https://boards-api.greenhouse.io/v1/boards/elastic/jobs")) {
                return new HttpResult(200, """
                    {"jobs":[
                      {"id":10,"title":"Senior Java Microservices Engineer","absolute_url":"https://jobs.elastic.co/jobs?gh_jid=10"},
                      {"id":11,"title":"Enterprise Account Executive","absolute_url":"https://jobs.elastic.co/jobs?gh_jid=11"}
                    ]}
                    """);
            }
            if (url.equals("https://boards-api.greenhouse.io/v1/boards/elastic/jobs/10")) {
                return new HttpResult(200, """
                    {"title":"Senior Java Microservices Engineer","location":{"name":"Remote - India"},"content":"Build distributed Java and Spring Boot microservices."}
                    """);
            }
            if (url.equals("https://www.arbeitnow.com/api/job-board-api?page=1")) {
                return new HttpResult(200, """
                    {"data":[
                      {"title":"Angular Frontend Developer","company_name":"FinStack","url":"https://www.arbeitnow.com/jobs/finstack-angular","description":"Build enterprise Angular and RxJS dashboards.","location":"Berlin","remote":true,"tags":["Angular","TypeScript"]},
                      {"title":"React Marketing Site Dev","company_name":"AdCo","url":"https://www.arbeitnow.com/jobs/adco-js","description":"Pure JavaScript and React landing pages.","location":"Remote","remote":true,"tags":["JavaScript"]}
                    ]}
                    """);
            }
            if (url.startsWith("https://remotive.com/")) {
                return new HttpResult(200, """
                    {"jobs":[
                      {"title":"Inside Sales Contractor","company_name":"Wellness","url":"https://remotive.com/sales","description":"Must love drinking Java coffee","tags":[]},
                      {"title":"Spring Boot Backend Developer","company_name":"CloudPay","url":"https://remotive.com/remote-jobs/software-dev/spring-boot-backend","description":"Design scalable Spring Boot REST APIs and microservices.","tags":["Spring Boot","Java"]}
                    ]}
                    """);
            }
            if (url.contains("jobicy.com")) {
                return new HttpResult(200, """
                    {"jobs":[
                      {"jobTitle":"Staff Java Engineer","companyName":"ScaleGrid","url":"https://jobicy.com/jobs/staff-java","jobDescription":"Java 21, Spring Boot, Kafka","jobGeo":"Worldwide"}
                    ]}
                    """);
            }
            if (url.contains("himalayas.app")) {
                return new HttpResult(200, """
                    {"jobs":[
                      {"title":"Full Stack Engineer (Java + Angular)","companyName":"PayFlow","applicationLink":"https://himalayas.app/jobs/payflow-java-angular","description":"Work on Spring Boot microservices and Angular SPA.","categories":["Engineering"]}
                    ]}
                    """);
            }
            return new HttpResult(404, "{}");
        };

        RealJobAggregatorService service = new RealJobAggregatorService(
                jobRepo, new ObjectMapper(), false, fakeFetcher, url -> 200);

        List<JobOpening> streamed = new ArrayList<>();
        AgentScanResult result = service.scanOpportunities(
                List.of("java", "spring-boot", "angular", "microservices"),
                new AgentListener() {
                    @Override
                    public void onJobFound(JobOpening savedJob) {
                        streamed.add(savedJob);
                    }
                });

        assertThat(result.newlyFetched()).isEqualTo(5);
        assertThat(streamed).hasSize(5);
        assertThat(savedByUrl.keySet()).containsExactlyInAnyOrder(
                "https://jobs.elastic.co/jobs?gh_jid=10",
                "https://www.arbeitnow.com/jobs/finstack-angular",
                "https://remotive.com/remote-jobs/software-dev/spring-boot-backend",
                "https://jobicy.com/jobs/staff-java",
                "https://himalayas.app/jobs/payflow-java-angular");
        assertThat(savedByUrl.get("https://www.arbeitnow.com/jobs/finstack-angular").getSource())
                .isEqualTo("ARBEITNOW");
        assertThat(savedByUrl.get("https://jobs.elastic.co/jobs?gh_jid=10").getSource())
                .isEqualTo("GREENHOUSE:ELASTIC");
    }

    @Test
    void javaStackMatcherDoesNotFalseMatchJavaScript() {
        Set<String> javaOnly = RealJobAggregatorService.normalizeStacks(List.of("java"));
        assertThat(RealJobAggregatorService.matchesTargetStack("Senior JavaScript React Developer", javaOnly))
                .isFalse();
        assertThat(RealJobAggregatorService.matchesTargetStack("Senior Java Backend Developer", javaOnly))
                .isTrue();
    }

    @Test
    void verifyApplyUrlDeactivatesExpired404PostingsAndConfirmsLive200Links() {
        JobOpening liveJob = new JobOpening();
        liveJob.setExternalApplyUrl("https://jobs.elastic.co/jobs?gh_jid=10");
        JobOpening deadJob = new JobOpening();
        deadJob.setExternalApplyUrl("https://jobs.elastic.co/jobs?gh_jid=999");

        RealJobAggregatorService service = new RealJobAggregatorService(
                jobRepo,
                new ObjectMapper(),
                false,
                url -> new HttpResult(200, "{}"),
                url -> url.endsWith("999") ? 404 : 200);

        UrlProbeOutcome liveOutcome = service.verifyApplyUrl(liveJob);
        assertThat(liveOutcome.reachable()).isTrue();
        assertThat(liveOutcome.statusCode()).isEqualTo(200);

        UrlProbeOutcome deadOutcome = service.verifyApplyUrl(deadJob);
        assertThat(deadOutcome.reachable()).isFalse();
        assertThat(deadOutcome.statusCode()).isEqualTo(404);
        assertThat(deadJob.isActive()).isFalse();
    }
}
