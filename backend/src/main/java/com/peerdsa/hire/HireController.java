package com.peerdsa.hire;

import com.peerdsa.hire.HireDtos.AgentStatusDto;
import com.peerdsa.hire.HireDtos.ApplyAllRequest;
import com.peerdsa.hire.HireDtos.ApplyAllResult;
import com.peerdsa.hire.HireDtos.CandidateProfileDto;
import com.peerdsa.hire.HireDtos.ExtractResumeRequest;
import com.peerdsa.hire.HireDtos.ExtractedProfileDto;
import com.peerdsa.hire.HireDtos.JobApplicationDto;
import com.peerdsa.hire.HireDtos.JobOpeningDto;
import com.peerdsa.hire.HireDtos.SaveCandidateProfileRequest;
import com.peerdsa.hire.HireDtos.SyncRealJobsRequest;
import com.peerdsa.hire.HireDtos.VerifyApplyUrlResult;
import com.peerdsa.user.User;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/hire")
public class HireController {

    private final HireService hireService;
    private final OpportunityAgentStreamer agentStreamer;

    @Autowired
    public HireController(HireService hireService, ObjectProvider<OpportunityAgentStreamer> streamerProvider) {
        this.hireService = hireService;
        this.agentStreamer = streamerProvider != null ? streamerProvider.getIfAvailable() : null;
    }

    public HireController(HireService hireService) {
        this(hireService, null);
    }

    private User requireUser(User user) {
        if (user == null) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.UNAUTHORIZED,
                    "Please sign in to access career portal features.");
        }
        return user;
    }

    @PostMapping("/extract-resume")
    public ExtractedProfileDto extractResume(
            @AuthenticationPrincipal User user,
            @RequestBody(required = false) ExtractResumeRequest request) {
        String text = request != null && request.resumeText() != null ? request.resumeText() : "";
        return hireService.extractProfileFromResume(text);
    }

    @PostMapping(value = "/extract-resume-file", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ExtractedProfileDto extractResumeFile(
            @AuthenticationPrincipal User user,
            @RequestParam("file") MultipartFile file) {
        return hireService.extractProfileFromFile(file);
    }

    @GetMapping("/profile")
    public CandidateProfileDto getProfile(@AuthenticationPrincipal User user) {
        return hireService.getProfile(requireUser(user).getId());
    }

    @PutMapping("/profile")
    public CandidateProfileDto saveProfile(
            @AuthenticationPrincipal User user,
            @RequestBody(required = false) SaveCandidateProfileRequest request) {
        return hireService.saveProfile(requireUser(user).getId(), request);
    }

    @GetMapping("/jobs")
    public List<JobOpeningDto> listJobs(@AuthenticationPrincipal User user) {
        return hireService.listJobs(requireUser(user).getId());
    }

    @PostMapping("/jobs/sync-real")
    public HireDtos.SyncRealJobsResult syncRealJobs(
            @AuthenticationPrincipal User user,
            @RequestBody(required = false) SyncRealJobsRequest body) {
        requireUser(user);
        return hireService.syncRealJobs(body != null ? body.stacks() : null);
    }

    @GetMapping("/agent/status")
    public AgentStatusDto agentStatus(@AuthenticationPrincipal User user) {
        requireUser(user);
        return hireService.getAgentStatus();
    }

    @PostMapping(value = "/agent/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamAgent(
            @AuthenticationPrincipal User user,
            @RequestBody(required = false) SyncRealJobsRequest body) {
        Long userId = requireUser(user).getId();
        if (agentStreamer == null) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,
                    "Opportunity agent streaming is unavailable");
        }
        return agentStreamer.stream(userId, body != null ? body.stacks() : null);
    }

    @PostMapping("/jobs/{jobId}/verify-url")
    public VerifyApplyUrlResult verifyUrl(
            @AuthenticationPrincipal User user,
            @PathVariable Long jobId) {
        requireUser(user);
        return hireService.verifyApplyUrl(jobId);
    }

    @PostMapping("/jobs/{jobId}/apply")
    public JobApplicationDto apply(
            @AuthenticationPrincipal User user,
            @PathVariable Long jobId) {
        return hireService.apply(requireUser(user).getId(), jobId);
    }

    @PostMapping("/apply-all")
    public ApplyAllResult applyAll(
            @AuthenticationPrincipal User user,
            @RequestBody(required = false) ApplyAllRequest request) {
        Integer threshold = request != null ? request.minMatchScore() : 70;
        return hireService.applyAllMatching(requireUser(user).getId(), threshold);
    }

    @GetMapping("/applications")
    public List<JobApplicationDto> listApplications(@AuthenticationPrincipal User user) {
        return hireService.listApplications(requireUser(user).getId());
    }
}
