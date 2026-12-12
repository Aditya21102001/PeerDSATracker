package com.peerdsa.hire;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Real-time Opportunity Agent that discovers live engineering openings specifically matching
 * Java, Angular, Spring Boot, and Microservices across verified public ATS and remote job feeds,
 * preserving each role's genuine direct application URL.
 */
@Service
public class RealJobAggregatorService {

    private static final Logger log = LoggerFactory.getLogger(RealJobAggregatorService.class);

    public static final List<String> DEFAULT_TARGET_STACKS =
            List.of("java", "spring-boot", "angular", "microservices");

    public static final List<String> ACTIVE_SOURCE_LABELS = List.of(
            "Greenhouse ATS (Elastic, MongoDB, Twilio, Adyen, Okta)",
            "Arbeitnow",
            "Remotive",
            "Jobicy",
            "Himalayas");

    private static final String ARBEITNOW_PAGE_1 = "https://www.arbeitnow.com/api/job-board-api?page=1";
    private static final String ARBEITNOW_PAGE_2 = "https://www.arbeitnow.com/api/job-board-api?page=2";
    private static final String REMOTIVE_API = "https://remotive.com/api/remote-jobs?category=software-dev&limit=60";
    private static final String JOBICY_JAVA_API = "https://jobicy.com/api/v2/remote-jobs?count=50&tag=java";
    private static final String JOBICY_ANGULAR_API = "https://jobicy.com/api/v2/remote-jobs?count=50&tag=angular";
    private static final String HIMALAYAS_API = "https://himalayas.app/jobs/api?limit=50";

    private static final List<String> GREENHOUSE_BOARDS =
            List.of("elastic", "mongodb", "twilio", "adyen", "okta");
    private static final int GREENHOUSE_DETAILS_CAP_PER_BOARD = 18;
    private static final int MAX_JOBS_PER_SOURCE = 25;

    private static final Pattern EMAIL_PATTERN = Pattern.compile(
            "\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,6}\\b",
            Pattern.CASE_INSENSITIVE);

    private static final Pattern JAVA_PATTERN = Pattern.compile(
            "(?:\\bjava\\b(?!\\s*script)|\\bjakarta\\s*ee\\b|\\bj2ee\\b|\\bjvm\\b|\\bhibernate\\b|\\bjdk\\b)",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern SPRING_BOOT_PATTERN = Pattern.compile(
            "(?:\\bspring\\s*boot\\b|\\bspringboot\\b|\\bspring\\s+framework\\b|\\bspring\\s+cloud\\b|\\bspring\\s+mvc\\b|\\bspring\\s+security\\b|\\bspring\\s+data\\b|\\bspring\\s+webflux\\b)",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern ANGULAR_PATTERN = Pattern.compile(
            "(?:\\bangular\\b|\\bangularjs\\b|\\bngrx\\b|\\brxjs\\b)",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern MICROSERVICES_PATTERN = Pattern.compile(
            "(?:\\bmicroservices?\\b|\\bmicro-services?\\b|\\bdistributed\\s+systems?\\b|\\bevent-driven\\b)",
            Pattern.CASE_INSENSITIVE);

    private static final String[] TECH_KEYWORDS = {
        "Java", "Spring Boot", "Microservices", "Angular", "TypeScript", "Spring Security",
        "Spring Cloud", "Hibernate", "JPA", "RxJS", "NgRx", "Kafka", "Docker",
        "Kubernetes", "PostgreSQL", "Redis", "AWS", "REST APIs", "DSA", "System Design",
        "CI/CD", "Git", "Linux", "SQL"
    };

    @FunctionalInterface
    interface HttpFetcher {
        HttpResult get(String url) throws IOException, InterruptedException;
    }

    @FunctionalInterface
    interface UrlProber {
        int probe(String url) throws IOException, InterruptedException;
    }

    record HttpResult(int statusCode, String body) {}

    /** Listener receiving real-time progress and discovered openings during an agent scan. */
    public interface AgentListener {
        default void onStatus(String source, String message) {}
        default void onJobFound(JobOpening savedJob) {}
        default void onSourceDone(String source, int newlySaved) {}
    }

    public record AgentScanResult(
            int newlyFetched,
            Map<String, Integer> countsBySource,
            String sourceSummary,
            Instant scannedAt) {}

    public record UrlProbeOutcome(boolean reachable, int statusCode, String message) {}

    private final JobOpeningRepository jobRepo;
    private final ObjectMapper mapper;
    private final HttpFetcher fetcher;
    private final UrlProber urlProber;
    private final boolean agentEnabled;
    private final Object saveLock = new Object();
    private final ExecutorService scanExecutor = Executors.newFixedThreadPool(4);
    private final AtomicReference<Instant> lastScanAt = new AtomicReference<>();
    private final AtomicReference<String> lastScanSummary = new AtomicReference<>("Ready to scan live ATS feeds");

    @Autowired
    public RealJobAggregatorService(
            JobOpeningRepository jobRepo,
            ObjectMapper mapper,
            @Value("${app.hire.agent.enabled:true}") boolean agentEnabled) {
        this(jobRepo, mapper, agentEnabled, buildDefaultFetcher(), buildDefaultProber());
    }

    RealJobAggregatorService(
            JobOpeningRepository jobRepo,
            ObjectMapper mapper,
            boolean agentEnabled,
            HttpFetcher fetcher,
            UrlProber urlProber) {
        this.jobRepo = jobRepo;
        this.mapper = mapper != null ? mapper : new ObjectMapper();
        this.agentEnabled = agentEnabled;
        this.fetcher = fetcher;
        this.urlProber = urlProber;
    }

    /** Seeds real stack openings asynchronously at startup if live openings are sparse. */
    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() {
        if (!agentEnabled) {
            return;
        }
        Thread thread = new Thread(this::bootstrapJobsIfEmpty, "job-bootstrap");
        thread.setDaemon(true);
        thread.start();
    }

    void bootstrapJobsIfEmpty() {
        try {
            long existingRealJobs = jobRepo.countBySourceNotAndIsActiveTrue("MANUAL");
            if (existingRealJobs < 10) {
                log.info("Opportunity Agent bootstrapping live Java/Angular/Spring Boot/Microservices roles...");
                syncAllRealJobs();
            }
        } catch (Exception e) {
            log.warn("Non-fatal startup job sync deferral: {}", e.getMessage());
        }
    }

    /** Autonomous background scan keeping target-stack opportunities fresh in real time. */
    @Scheduled(
            fixedDelayString = "${app.hire.agent.interval-ms:1800000}",
            initialDelayString = "${app.hire.agent.initial-delay-ms:120000}")
    public void scheduledOpportunityScan() {
        if (!agentEnabled) {
            return;
        }
        log.debug("Running scheduled Opportunity Agent scan for Java, Angular, Spring Boot, Microservices");
        syncAllRealJobs();
    }

    public int syncAllRealJobs() {
        return scanOpportunities(DEFAULT_TARGET_STACKS, null).newlyFetched();
    }

    public Instant getLastScanAt() {
        return lastScanAt.get();
    }

    public String getLastScanSummary() {
        return lastScanSummary.get();
    }

    /**
     * Scans all configured real-time sources in parallel for openings matching {@code requestedStacks},
     * streaming newly saved opportunities to {@code listener} as soon as each source completes.
     */
    public AgentScanResult scanOpportunities(List<String> requestedStacks, AgentListener listener) {
        Set<String> targetStacks = normalizeStacks(requestedStacks);
        AgentListener safeListener = listener != null ? listener : new AgentListener() {};
        Map<String, Integer> sourceCounts = Collections.synchronizedMap(new LinkedHashMap<>());

        List<CompletableFuture<Void>> futures = new ArrayList<>();

        for (String board : GREENHOUSE_BOARDS) {
            futures.add(CompletableFuture.runAsync(() -> {
                String sourceName = "GREENHOUSE:" + board.toUpperCase(Locale.ROOT);
                safeListener.onStatus(sourceName, "Scanning " + capitalize(board) + " Greenhouse ATS…");
                int added = ingestGreenhouseBoard(board, sourceName, targetStacks, safeListener);
                sourceCounts.put(sourceName, added);
                safeListener.onSourceDone(sourceName, added);
            }, scanExecutor));
        }

        futures.add(CompletableFuture.runAsync(() -> {
            safeListener.onStatus("ARBEITNOW", "Scanning Arbeitnow ATS feed…");
            int added = syncArbeitnowJobs(targetStacks, safeListener);
            sourceCounts.put("ARBEITNOW", added);
            safeListener.onSourceDone("ARBEITNOW", added);
        }, scanExecutor));

        futures.add(CompletableFuture.runAsync(() -> {
            safeListener.onStatus("REMOTIVE", "Scanning Remotive Software Engineering feed…");
            int added = syncRemotiveJobs(targetStacks, safeListener);
            sourceCounts.put("REMOTIVE", added);
            safeListener.onSourceDone("REMOTIVE", added);
        }, scanExecutor));

        futures.add(CompletableFuture.runAsync(() -> {
            safeListener.onStatus("JOBICY", "Scanning Jobicy Java & Angular remote feeds…");
            int added = syncJobicyJobs(targetStacks, safeListener);
            sourceCounts.put("JOBICY", added);
            safeListener.onSourceDone("JOBICY", added);
        }, scanExecutor));

        futures.add(CompletableFuture.runAsync(() -> {
            safeListener.onStatus("HIMALAYAS", "Scanning Himalayas remote engineering API…");
            int added = syncHimalayasJobs(targetStacks, safeListener);
            sourceCounts.put("HIMALAYAS", added);
            safeListener.onSourceDone("HIMALAYAS", added);
        }, scanExecutor));

        CompletableFuture.allOf(futures.toArray(new CompletableFuture[0])).join();

        int totalAdded = sourceCounts.values().stream().mapToInt(Integer::intValue).sum();
        String summary = buildSourceSummary(sourceCounts);
        Instant now = Instant.now();
        lastScanAt.set(now);
        lastScanSummary.set(summary);
        log.info("Opportunity Agent scan finished: added {} new openings ({})", totalAdded, summary);
        return new AgentScanResult(totalAdded, new LinkedHashMap<>(sourceCounts), summary, now);
    }

    /** Verifies in real time whether a job's apply URL still responds cleanly; deactivates 404/410 links. */
    public UrlProbeOutcome verifyApplyUrl(JobOpening job) {
        String url = job.getExternalApplyUrl();
        if (!isValidApplyUrl(url)) {
            return new UrlProbeOutcome(false, 0, "Invalid or empty apply URL");
        }
        try {
            int code = urlProber.probe(url);
            if (code == 404 || code == 410) {
                job.setActive(false);
                jobRepo.save(job);
                return new UrlProbeOutcome(false, code, "Opening expired on ATS (HTTP " + code + ") and deactivated.");
            }
            if (code >= 200 && code < 400) {
                return new UrlProbeOutcome(true, code, "Verified live posting URL (HTTP " + code + ").");
            }
            // Some ATS WAFs answer 403/429 to automated probes while working in real browsers.
            if (code == 403 || code == 429) {
                return new UrlProbeOutcome(true, code, "ATS gateway reachable (HTTP " + code + "; open directly in browser).");
            }
            return new UrlProbeOutcome(false, code, "Target portal returned HTTP " + code);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new UrlProbeOutcome(false, 0, "URL verification interrupted");
        } catch (Exception e) {
            return new UrlProbeOutcome(false, 0, "Could not reach URL: " + e.getMessage());
        }
    }

    private int ingestGreenhouseBoard(
            String board, String sourceName, Set<String> targetStacks, AgentListener listener) {
        int savedCount = 0;
        try {
            HttpResult indexRes = fetcher.get("https://boards-api.greenhouse.io/v1/boards/" + board + "/jobs");
            if (indexRes.statusCode() != 200) {
                log.warn("Greenhouse board {} returned HTTP {}", board, indexRes.statusCode());
                return 0;
            }

            JsonNode jobsArray = mapper.readTree(indexRes.body()).path("jobs");
            if (!jobsArray.isArray()) {
                return 0;
            }

            String companyDisplay = capitalize(board);
            int inspected = 0;
            for (JsonNode item : jobsArray) {
                if (inspected >= GREENHOUSE_DETAILS_CAP_PER_BOARD || savedCount >= MAX_JOBS_PER_SOURCE) {
                    break;
                }
                String id = item.path("id").asText("").trim();
                String title = item.path("title").asText("").trim();
                String url = item.path("absolute_url").asText("").trim();
                if (id.isBlank() || title.isBlank() || !isValidApplyUrl(url)) {
                    continue;
                }
                if (!isSoftwareRole(title, "") || jobRepo.existsByExternalApplyUrl(url)) {
                    continue;
                }

                inspected++;
                HttpResult detailRes =
                        fetcher.get("https://boards-api.greenhouse.io/v1/boards/" + board + "/jobs/" + id);
                if (detailRes.statusCode() != 200) {
                    continue;
                }
                JsonNode detail = mapper.readTree(detailRes.body());
                String rawDesc = stripHtml(detail.path("content").asText(""));
                if (!matchesTargetStack(title + " " + rawDesc, targetStacks)) {
                    continue;
                }

                String location = detail.path("location").path("name").asText("Remote / Global").trim();
                boolean isRemote = location.toLowerCase(Locale.ROOT).contains("remote");
                JobOpening job = buildJobOpening(
                        title,
                        companyDisplay,
                        url,
                        location.isBlank() ? "Global" : location,
                        isRemote ? "REMOTE" : "HYBRID",
                        generateCompanyLogoUrl(companyDisplay),
                        sourceName,
                        "Competitive / ATS Listed",
                        rawDesc,
                        Set.of());
                if (saveIfNew(job, listener)) {
                    savedCount++;
                }
            }
        } catch (Exception e) {
            log.warn("Error ingesting Greenhouse board {}: {}", board, e.getMessage());
        }
        return savedCount;
    }

    public int syncArbeitnowJobs() {
        return syncArbeitnowJobs(normalizeStacks(DEFAULT_TARGET_STACKS), new AgentListener() {});
    }

    int syncArbeitnowJobs(Set<String> targetStacks, AgentListener listener) {
        int savedCount = 0;
        for (String pageUrl : List.of(ARBEITNOW_PAGE_1, ARBEITNOW_PAGE_2)) {
            if (savedCount >= MAX_JOBS_PER_SOURCE) {
                break;
            }
            try {
                HttpResult response = fetcher.get(pageUrl);
                if (response.statusCode() != 200) {
                    log.warn("Arbeitnow API returned HTTP {}", response.statusCode());
                    continue;
                }

                JsonNode dataArray = mapper.readTree(response.body()).path("data");
                if (!dataArray.isArray()) {
                    continue;
                }

                for (JsonNode item : dataArray) {
                    if (savedCount >= MAX_JOBS_PER_SOURCE) {
                        break;
                    }
                    String title = item.path("title").asText("").trim();
                    String company = item.path("company_name").asText("").trim();
                    String url = item.path("url").asText("").trim();
                    String rawDesc = item.path("description").asText("");
                    String location = item.path("location").asText("Remote").trim();
                    boolean isRemote = item.path("remote").asBoolean(true);

                    if (title.isBlank() || company.isBlank() || !isValidApplyUrl(url)) {
                        continue;
                    }
                    if (jobRepo.existsByExternalApplyUrl(url)) {
                        continue;
                    }

                    Set<String> apiTags = collectStringArray(item.path("tags"));
                    String cleanDesc = stripHtml(rawDesc);
                    String searchable = title + " " + String.join(" ", apiTags) + " " + cleanDesc;
                    if (!isSoftwareRole(title, cleanDesc) || !matchesTargetStack(searchable, targetStacks)) {
                        continue;
                    }

                    JobOpening job = buildJobOpening(
                            title,
                            company,
                            url,
                            location.isBlank() ? (isRemote ? "Remote / Worldwide" : "Hybrid") : location,
                            isRemote ? "REMOTE" : "HYBRID",
                            generateCompanyLogoUrl(company),
                            "ARBEITNOW",
                            "Competitive / Market Rate",
                            rawDesc,
                            apiTags);
                    if (saveIfNew(job, listener)) {
                        savedCount++;
                    }
                }
            } catch (Exception e) {
                log.warn("Error ingesting Arbeitnow page {}: {}", pageUrl, e.getMessage());
            }
        }
        return savedCount;
    }

    public int syncRemotiveJobs() {
        return syncRemotiveJobs(normalizeStacks(DEFAULT_TARGET_STACKS), new AgentListener() {});
    }

    int syncRemotiveJobs(Set<String> targetStacks, AgentListener listener) {
        int savedCount = 0;
        try {
            HttpResult response = fetcher.get(REMOTIVE_API);
            if (response.statusCode() != 200) {
                log.warn("Remotive API returned HTTP {}", response.statusCode());
                return 0;
            }

            JsonNode jobsArray = mapper.readTree(response.body()).path("jobs");
            if (!jobsArray.isArray()) {
                return 0;
            }

            for (JsonNode item : jobsArray) {
                if (savedCount >= MAX_JOBS_PER_SOURCE) {
                    break;
                }
                String title = item.path("title").asText("").trim();
                String company = item.path("company_name").asText("").trim();
                String url = item.path("url").asText("").trim();
                String rawDesc = item.path("description").asText("");
                String logo = item.path("company_logo").asText("");
                String location = item.path("candidate_required_location").asText("Worldwide").trim();
                String salary = item.path("salary").asText("").trim();

                if (title.isBlank() || company.isBlank() || !isValidApplyUrl(url)) {
                    continue;
                }
                if (jobRepo.existsByExternalApplyUrl(url)) {
                    continue;
                }

                Set<String> apiTags = collectStringArray(item.path("tags"));
                String cleanDesc = stripHtml(rawDesc);
                String searchable = title + " " + String.join(" ", apiTags) + " " + cleanDesc;
                if (!isSoftwareRole(title, cleanDesc) || !matchesTargetStack(searchable, targetStacks)) {
                    continue;
                }

                JobOpening job = buildJobOpening(
                        title,
                        company,
                        url,
                        location.isBlank() ? "Remote / Worldwide" : location,
                        "REMOTE",
                        !logo.isBlank() ? logo : generateCompanyLogoUrl(company),
                        "REMOTIVE",
                        !salary.isBlank() ? salary : "Competitive (Remote)",
                        rawDesc,
                        apiTags);
                if (saveIfNew(job, listener)) {
                    savedCount++;
                }
            }
        } catch (Exception e) {
            log.warn("Error ingesting Remotive jobs: {}", e.getMessage());
        }
        return savedCount;
    }

    int syncJobicyJobs(Set<String> targetStacks, AgentListener listener) {
        int savedCount = 0;
        List<String> urls = new ArrayList<>();
        if (targetStacks.contains("java") || targetStacks.contains("spring-boot") || targetStacks.contains("microservices")) {
            urls.add(JOBICY_JAVA_API);
        }
        if (targetStacks.contains("angular")) {
            urls.add(JOBICY_ANGULAR_API);
        }
        if (urls.isEmpty()) {
            urls.add(JOBICY_JAVA_API);
        }

        for (String endpoint : urls) {
            try {
                HttpResult response = fetcher.get(endpoint);
                if (response.statusCode() != 200) {
                    continue;
                }
                JsonNode jobsArray = mapper.readTree(response.body()).path("jobs");
                if (!jobsArray.isArray()) {
                    continue;
                }

                for (JsonNode item : jobsArray) {
                    if (savedCount >= MAX_JOBS_PER_SOURCE) {
                        break;
                    }
                    String title = item.path("jobTitle").asText("").trim();
                    String company = item.path("companyName").asText("").trim();
                    String url = item.path("url").asText("").trim();
                    String rawDesc = item.path("jobDescription").asText("");
                    String logo = item.path("companyLogo").asText("");
                    String geo = item.path("jobGeo").asText("Worldwide").trim();
                    String salaryMin = item.path("annualSalaryMin").asText("").trim();
                    String salaryMax = item.path("annualSalaryMax").asText("").trim();
                    String currency = item.path("salaryCurrency").asText("USD").trim();

                    if (title.isBlank() || company.isBlank() || !isValidApplyUrl(url)) {
                        continue;
                    }
                    if (jobRepo.existsByExternalApplyUrl(url)) {
                        continue;
                    }

                    String cleanDesc = stripHtml(rawDesc);
                    if (!isSoftwareRole(title, cleanDesc)
                            || !matchesTargetStack(title + " " + cleanDesc, targetStacks)) {
                        continue;
                    }

                    String salaryRange = !salaryMin.isBlank() && !salaryMax.isBlank()
                            ? currency + " " + salaryMin + " - " + salaryMax
                            : "Competitive (Remote)";

                    JobOpening job = buildJobOpening(
                            title,
                            company,
                            url,
                            geo.isBlank() ? "Remote / Worldwide" : geo,
                            "REMOTE",
                            !logo.isBlank() ? logo : generateCompanyLogoUrl(company),
                            "JOBICY",
                            salaryRange,
                            rawDesc,
                            Set.of());
                    if (saveIfNew(job, listener)) {
                        savedCount++;
                    }
                }
            } catch (Exception e) {
                log.warn("Error ingesting Jobicy feed {}: {}", endpoint, e.getMessage());
            }
        }
        return savedCount;
    }

    int syncHimalayasJobs(Set<String> targetStacks, AgentListener listener) {
        int savedCount = 0;
        try {
            HttpResult response = fetcher.get(HIMALAYAS_API);
            if (response.statusCode() != 200) {
                return 0;
            }
            JsonNode jobsArray = mapper.readTree(response.body()).path("jobs");
            if (!jobsArray.isArray()) {
                return 0;
            }

            for (JsonNode item : jobsArray) {
                if (savedCount >= MAX_JOBS_PER_SOURCE) {
                    break;
                }
                String title = item.path("title").asText("").trim();
                String company = item.path("companyName").asText("").trim();
                String url = item.path("applicationLink").asText("").trim();
                if (url.isBlank()) {
                    url = item.path("guid").asText("").trim();
                }
                String rawDesc = item.path("description").asText("");
                String logo = item.path("companyLogo").asText("");

                if (title.isBlank() || company.isBlank() || !isValidApplyUrl(url)) {
                    continue;
                }
                if (jobRepo.existsByExternalApplyUrl(url)) {
                    continue;
                }

                Set<String> apiTags = collectStringArray(item.path("categories"));
                String cleanDesc = stripHtml(rawDesc);
                String searchable = title + " " + String.join(" ", apiTags) + " " + cleanDesc;
                if (!isSoftwareRole(title, cleanDesc) || !matchesTargetStack(searchable, targetStacks)) {
                    continue;
                }

                Set<String> locations = collectStringArray(item.path("locationRestrictions"));
                String location = locations.isEmpty() ? "Remote / Worldwide" : String.join(", ", locations);

                JobOpening job = buildJobOpening(
                        title,
                        company,
                        url,
                        location,
                        "REMOTE",
                        !logo.isBlank() ? logo : generateCompanyLogoUrl(company),
                        "HIMALAYAS",
                        "Competitive (Remote)",
                        rawDesc,
                        apiTags);
                if (saveIfNew(job, listener)) {
                    savedCount++;
                }
            }
        } catch (Exception e) {
            log.warn("Error ingesting Himalayas feed: {}", e.getMessage());
        }
        return savedCount;
    }

    private JobOpening buildJobOpening(
            String title,
            String company,
            String url,
            String location,
            String workplaceType,
            String logoUrl,
            String source,
            String salaryRange,
            String rawDesc,
            Set<String> extraTags) {
        JobOpening job = new JobOpening();
        job.setTitle(title);
        job.setCompany(company);
        job.setExternalApplyUrl(url);
        job.setLocation(location);
        job.setWorkplaceType(workplaceType);
        job.setJobType("FULL_TIME");
        job.setCompanyLogoUrl(logoUrl);
        job.setSource(source);
        job.setSalaryRange(salaryRange);

        String cleanDesc = stripHtml(rawDesc);
        job.setDescription(cleanDesc.length() > 3000 ? cleanDesc.substring(0, 3000) + "..." : cleanDesc);

        String directEmail = extractDirectEmail(rawDesc);
        if (!directEmail.isBlank()) {
            job.setContactEmail(directEmail);
            job.setApplyType("EMAIL");
        } else {
            job.setApplyType("ATS_PORTAL");
        }

        Set<String> skills = new LinkedHashSet<>(extraTags);
        skills.addAll(extractKeywords(title + " " + cleanDesc));
        if (skills.isEmpty()) {
            skills.addAll(Arrays.asList("Java", "Spring Boot", "Microservices", "REST APIs"));
        }
        job.setRequiredSkills(String.join(", ", skills));

        int[] expRange = estimateExperience(title, cleanDesc);
        job.setExperienceMin(expRange[0]);
        job.setExperienceMax(expRange[1]);
        job.setPostedAt(Instant.now());
        return job;
    }

    private boolean saveIfNew(JobOpening job, AgentListener listener) {
        JobOpening saved;
        synchronized (saveLock) {
            if (jobRepo.existsByExternalApplyUrl(job.getExternalApplyUrl())) {
                return false;
            }
            saved = jobRepo.save(job);
        }
        listener.onJobFound(saved);
        return true;
    }

    /** Normalizes requested stack tokens to canonical identifiers. */
    public static Set<String> normalizeStacks(List<String> requestedStacks) {
        if (requestedStacks == null || requestedStacks.isEmpty()) {
            return new LinkedHashSet<>(DEFAULT_TARGET_STACKS);
        }
        Set<String> normalized = new LinkedHashSet<>();
        for (String raw : requestedStacks) {
            if (raw == null) continue;
            String s = raw.trim().toLowerCase(Locale.ROOT).replace("_", "-").replace(" ", "-");
            if (s.equals("springboot") || s.equals("spring") || s.equals("spring-boot")) {
                normalized.add("spring-boot");
            } else if (s.equals("java")) {
                normalized.add("java");
            } else if (s.equals("angular")) {
                normalized.add("angular");
            } else if (s.equals("microservice") || s.equals("microservices")) {
                normalized.add("microservices");
            }
        }
        return normalized.isEmpty() ? new LinkedHashSet<>(DEFAULT_TARGET_STACKS) : normalized;
    }

    static boolean matchesTargetStack(String text, Set<String> targetStacks) {
        if (text == null || text.isBlank() || targetStacks == null || targetStacks.isEmpty()) {
            return false;
        }
        if (targetStacks.contains("java") && JAVA_PATTERN.matcher(text).find()) {
            return true;
        }
        if (targetStacks.contains("spring-boot") && SPRING_BOOT_PATTERN.matcher(text).find()) {
            return true;
        }
        if (targetStacks.contains("angular") && ANGULAR_PATTERN.matcher(text).find()) {
            return true;
        }
        return targetStacks.contains("microservices") && MICROSERVICES_PATTERN.matcher(text).find();
    }

    static boolean isSoftwareRole(String title, String desc) {
        String t = title != null ? title.toLowerCase(Locale.ROOT) : "";
        String combined = (t + " " + (desc != null ? desc.toLowerCase(Locale.ROOT) : ""));
        if (t.contains("sales") || t.contains("account executive") || t.contains("recruiter")
                || t.contains("counsel") || t.contains("nurse") || t.contains("customer service")
                || t.contains("support agent") || t.contains("coach")) {
            return false;
        }
        return combined.contains("engineer") || combined.contains("developer")
                || combined.contains("architect") || combined.contains("programmer")
                || combined.contains("backend") || combined.contains("frontend")
                || combined.contains("full stack") || combined.contains("fullstack")
                || combined.contains("software") || combined.contains("swe") || combined.contains("sde");
    }

    static boolean isValidApplyUrl(String url) {
        if (url == null || url.isBlank()) {
            return false;
        }
        String lower = url.trim().toLowerCase(Locale.ROOT);
        return lower.startsWith("https://") || lower.startsWith("http://");
    }

    private static Set<String> collectStringArray(JsonNode arrayNode) {
        Set<String> items = new LinkedHashSet<>();
        if (arrayNode != null && arrayNode.isArray()) {
            for (JsonNode node : arrayNode) {
                String value = node.asText("").trim();
                if (!value.isBlank()) {
                    items.add(value);
                }
            }
        }
        return items;
    }

    private static String buildSourceSummary(Map<String, Integer> sourceCounts) {
        List<String> parts = new ArrayList<>();
        sourceCounts.forEach((src, count) -> {
            if (count > 0) {
                parts.add(src + " (" + count + ")");
            }
        });
        return parts.isEmpty() ? "Greenhouse, Arbeitnow, Remotive, Jobicy & Himalayas" : String.join(", ", parts);
    }

    private String extractDirectEmail(String text) {
        if (text == null) return "";
        Matcher m = EMAIL_PATTERN.matcher(text);
        while (m.find()) {
            String email = m.group().toLowerCase(Locale.ROOT);
            if (email.contains("careers@") || email.contains("jobs@") || email.contains("hiring@")
                    || email.contains("hr@") || email.contains("apply@") || email.contains("recruiting@")) {
                return email;
            }
        }
        return "";
    }

    private Set<String> extractKeywords(String text) {
        Set<String> matches = new LinkedHashSet<>();
        for (String kw : TECH_KEYWORDS) {
            Pattern p = Pattern.compile("\\b" + Pattern.quote(kw) + "\\b", Pattern.CASE_INSENSITIVE);
            if (p.matcher(text).find()) {
                matches.add(kw);
            }
        }
        return matches;
    }

    private int[] estimateExperience(String title, String desc) {
        String lower = title.toLowerCase(Locale.ROOT);
        if (lower.contains("senior") || lower.contains("sr.") || lower.contains("lead") || lower.contains("staff")) {
            return new int[]{3, 8};
        } else if (lower.contains("junior") || lower.contains("entry") || lower.contains("intern") || lower.contains("associate")) {
            return new int[]{0, 2};
        } else if (lower.contains("architect") || lower.contains("principal") || lower.contains("manager")) {
            return new int[]{5, 12};
        }

        Matcher m = Pattern.compile("(\\d+)\\+?\\s*(?:years?|yrs)", Pattern.CASE_INSENSITIVE).matcher(desc);
        if (m.find()) {
            try {
                int exp = Integer.parseInt(m.group(1));
                return new int[]{Math.max(0, exp - 1), exp + 3};
            } catch (Exception ignored) {}
        }
        return new int[]{1, 5};
    }

    private String stripHtml(String html) {
        if (html == null || html.isBlank()) return "";
        return html.replaceAll("<[^>]*>", " ")
                .replaceAll("&nbsp;", " ")
                .replaceAll("&amp;", "&")
                .replaceAll("&quot;", "\"")
                .replaceAll("&lt;", "<")
                .replaceAll("&gt;", ">")
                .replaceAll("\\s+", " ")
                .trim();
    }

    private static String capitalize(String s) {
        if (s == null || s.isBlank()) return "";
        return Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }

    private String generateCompanyLogoUrl(String company) {
        String clean = company.replaceAll("[^a-zA-Z0-9]", "").toLowerCase(Locale.ROOT);
        return "https://ui-avatars.com/api/?name=" + clean + "&background=6366f1&color=ffffff&bold=true&size=128";
    }

    private static HttpFetcher buildDefaultFetcher() {
        HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(12))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
        return url -> {
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .header("Accept", "application/json")
                    .header("User-Agent", "PeerDSATracker-OpportunityAgent/2.0")
                    .timeout(Duration.ofSeconds(15))
                    .GET()
                    .build();
            HttpResponse<String> res = client.send(req, HttpResponse.BodyHandlers.ofString());
            return new HttpResult(res.statusCode(), res.body());
        };
    }

    private static UrlProber buildDefaultProber() {
        HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
        return url -> {
            HttpRequest headReq = HttpRequest.newBuilder(URI.create(url))
                    .method("HEAD", HttpRequest.BodyPublishers.noBody())
                    .header("User-Agent", "PeerDSATracker-OpportunityAgent/2.0")
                    .timeout(Duration.ofSeconds(6))
                    .build();
            HttpResponse<Void> res = client.send(headReq, HttpResponse.BodyHandlers.discarding());
            if (res.statusCode() == 405 || res.statusCode() == 501) {
                HttpRequest getReq = HttpRequest.newBuilder(URI.create(url))
                        .GET()
                        .header("User-Agent", "PeerDSATracker-OpportunityAgent/2.0")
                        .timeout(Duration.ofSeconds(6))
                        .build();
                return client.send(getReq, HttpResponse.BodyHandlers.discarding()).statusCode();
            }
            return res.statusCode();
        };
    }
}
