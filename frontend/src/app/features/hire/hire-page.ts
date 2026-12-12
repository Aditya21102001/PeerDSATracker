import { CommonModule, DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  AgentStatus,
  ApplyAllResult,
  CandidateProfile,
  ExtractedProfile,
  JobApplication,
  JobOpening,
  SaveCandidateProfileRequest,
  VerifyApplyUrlResult,
} from '../../core/models/hire.models';
import { HireService } from '../../core/services/hire.service';
import { NavigationHistoryService } from '../../core/services/navigation-history.service';

const SAMPLE_JAVA_RESUME = `Aditya Yadav
Senior Java Full Stack Engineer
Bengaluru, India | 4.5 Years Experience

PROFESSIONAL SUMMARY:
Experienced Java and Spring Boot Engineer with 4.5+ years building distributed backend microservices, high-throughput REST APIs, and responsive web portals with Angular and TypeScript. Strong background in DSA, Kafka, and PostgreSQL.

TECHNICAL SKILLS:
Java, Spring Boot, Microservices, Spring Security, Hibernate, JPA, Angular, TypeScript, PostgreSQL, Redis, Kafka, Docker, Kubernetes, AWS, REST APIs, Git, DSA, System Design

EXPERIENCE:
Senior Software Engineer - Infosys (2022 - Present)
- Architected payment processing microservices using Spring Boot and Kafka handling 15K req/min.
- Optimized database query execution and caching with Redis, reducing latency by 40%.
- Developed modular Angular management portal.

Software Engineer - TCS (2020 - 2022)
- Implemented secure RESTful web services in Java and Spring MVC.
- Created unit tests with JUnit 5 and Mockito.

EDUCATION:
B.Tech in Computer Science and Engineering

CERTIFICATIONS:
AWS Certified Developer Associate, Oracle Certified Java SE 11
Current CTC: ₹14 LPA | Expected CTC: ₹26 LPA | Notice Period: 30 days | Preferred: Bengaluru, Remote, Pune`;

const SAMPLE_DSA_RESUME = `Rohan Sharma
Backend & Algorithms Engineer
Pune, India | 3.5 Years Experience

PROFESSIONAL SUMMARY:
Backend engineer with expertise in Data Structures, Algorithms, low-latency system design, and distributed caching. Solved 500+ LeetCode problems.

TECHNICAL SKILLS:
DSA, System Design, Java, Spring Boot, C++, Python, Redis, PostgreSQL, MySQL, Docker, Kafka, Git, Linux, REST APIs

EXPERIENCE:
Software Engineer - Swiggy (2021 - Present)
- Designed real-time driver allocation and routing engine with Redis geospatial indexing.
- Improved order dispatch throughput by 25%.

EDUCATION:
B.E. in Computer Engineering

CERTIFICATIONS:
Certified Kubernetes Administrator (CKA)
Current CTC: ₹16 LPA | Expected CTC: ₹30 LPA | Notice Period: 15 days | Preferred: Bengaluru, Pune, Remote`;

const SAMPLE_ANGULAR_RESUME = `Neha Verma
Lead Frontend & Full Stack Developer
Hyderabad, India | 5 Years Experience

PROFESSIONAL SUMMARY:
Frontend specialist with 5 years experience crafting scalable web applications with Angular, TypeScript, RxJS, Node.js, and modern CSS.

TECHNICAL SKILLS:
Angular, TypeScript, JavaScript, RxJS, HTML5, CSS3, SCSS, Node.js, REST APIs, Git, Docker, AWS, SQL

EXPERIENCE:
Lead Frontend Developer - Capgemini (2021 - Present)
- Built enterprise portals in Angular 17+ with standalone components and signals.
- Reduced initial bundle load by 35% using lazy loading and tree-shaking.

EDUCATION:
Master of Computer Applications (MCA)

CERTIFICATIONS:
AWS Certified Cloud Practitioner
Current CTC: ₹13 LPA | Expected CTC: ₹24 LPA | Notice Period: 45 days | Preferred: Hyderabad, Bengaluru, Remote`;


@Component({
  selector: 'app-hire-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, DatePipe],
  templateUrl: './hire-page.html',
  styleUrl: './hire-page.scss',
})
export class HirePage implements OnInit {
  private readonly hire = inject(HireService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly nav = inject(NavigationHistoryService);

  private agentAbort: AbortController | null = null;

  protected readonly targetStackCatalog = [
    { id: 'java', label: 'Java' },
    { id: 'spring-boot', label: 'Spring Boot' },
    { id: 'angular', label: 'Angular' },
    { id: 'microservices', label: 'Microservices' },
  ] as const;

  // Active view tab
  protected readonly activeTab = signal<'jobs' | 'profile' | 'applications'>('jobs');

  // Core data signals
  protected readonly profile = signal<CandidateProfile | null>(null);
  protected readonly jobs = signal<JobOpening[]>([]);
  protected readonly applications = signal<JobApplication[]>([]);

  // UI state signals
  protected readonly loading = signal<boolean>(true);
  protected readonly applyingAll = signal<boolean>(false);
  protected readonly applyingJobId = signal<number | null>(null);
  protected readonly savingProfile = signal<boolean>(false);
  protected readonly syncingRealJobs = signal<boolean>(false);
  protected readonly atsCopilotJob = signal<JobOpening | null>(null);
  protected readonly showExtensionGuide = signal<boolean>(false);
  protected readonly copiedField = signal<string | null>(null);
  protected readonly notification = signal<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  protected readonly selectedJobModal = signal<JobOpening | null>(null);

  // Resume extraction signals & states
  protected readonly resumeInputMode = signal<'file' | 'paste'>('file');
  protected readonly resumeRawText = signal<string>('');
  protected readonly uploadedFileName = signal<string>('');
  protected readonly selectedResumeFile = signal<File | null>(null);
  protected readonly extractingResume = signal<boolean>(false);
  protected readonly isDraggingResume = signal<boolean>(false);
  protected readonly extractedReviewPending = signal<boolean>(false);
  protected readonly extractionSuccess = signal<boolean>(false);

  // Filters
  protected readonly searchQuery = signal<string>('');
  protected readonly selectedLocation = signal<string>('ALL');
  protected readonly selectedWorkplace = signal<string>('ALL');
  protected readonly minScoreFilter = signal<number>(0);
  protected readonly selectedStacks = signal<string[]>(['java', 'spring-boot', 'angular', 'microservices']);
  protected readonly liveOnlyFilter = signal<boolean>(false);

  // Real-time Opportunity Agent state
  protected readonly agentStatus = signal<AgentStatus | null>(null);
  protected readonly agentProgressMessage = signal<string | null>(null);
  protected readonly verifyingJobId = signal<number | null>(null);
  protected readonly verifiedUrlResults = signal<Record<number, VerifyApplyUrlResult>>({});

  // Editable Profile Draft Form
  protected profileForm: SaveCandidateProfileRequest = {
    headline: '',
    yearsOfExperience: 0,
    currentCompany: '',
    currentRole: '',
    currentCtc: '',
    expectedCtc: '',
    noticePeriodDays: 30,
    preferredLocations: '',
    resumeUrl: '',
    resumeSummary: '',
    skills: '',
    certifications: '',
    education: '',
  };

  protected newSkillInput = '';

  // Quick popular skills to add with 1 click
  protected readonly popularSkills = [
    'Java',
    'Spring Boot',
    'Angular',
    'DSA',
    'System Design',
    'Microservices',
    'PostgreSQL',
    'Redis',
    'Kafka',
    'Docker',
    'AWS',
    'TypeScript',
    'SQL',
    'C++',
    'REST APIs',
  ];

  // Locations for filter pills
  protected readonly locationOptions = ['ALL', 'Remote', 'Bengaluru', 'Pune', 'Hyderabad', 'Gurugram', 'Mumbai'];

  // Count of eligible matching jobs (matchScore >= 70% and not yet applied)
  protected readonly eligibleMatchingJobs = computed(() => {
    return this.jobs().filter((j) => !j.isApplied && j.matchScore >= 70);
  });

  // Filtered jobs list based on user search & filters
  protected readonly filteredJobs = computed(() => {
    const q = this.searchQuery().toLowerCase().trim();
    const loc = this.selectedLocation();
    const wp = this.selectedWorkplace();
    const minScore = this.minScoreFilter();
    const liveOnly = this.liveOnlyFilter();
    const activeStacks = this.selectedStacks();
    const filterByStack = activeStacks.length > 0 && activeStacks.length < this.targetStackCatalog.length;

    return this.jobs().filter((job) => {
      if (liveOnly && (!job.source || job.source === 'MANUAL')) {
        return false;
      }

      if (filterByStack) {
        const hay = `${job.title} ${job.requiredSkills} ${job.description}`.toLowerCase();
        const matchesStack = activeStacks.some((stackId) => {
          if (stackId === 'java') return /\bjava\b(?!\s*script)|\bjvm\b|\bhibernate\b/i.test(hay);
          if (stackId === 'spring-boot') return /\bspring\s*boot\b|\bspringboot\b|\bspring\s+cloud\b|\bspring\s+framework\b/i.test(hay);
          if (stackId === 'angular') return /\bangular\b|\bngrx\b|\brxjs\b/i.test(hay);
          if (stackId === 'microservices') return /\bmicroservices?\b|\bdistributed\s+systems?\b|\bevent-driven\b/i.test(hay);
          return false;
        });
        if (!matchesStack) return false;
      }

      // Search query filter (title, company, skills)
      if (q) {
        const matchesQuery =
          job.title.toLowerCase().includes(q) ||
          job.company.toLowerCase().includes(q) ||
          job.requiredSkills.toLowerCase().includes(q) ||
          job.location.toLowerCase().includes(q);
        if (!matchesQuery) return false;
      }

      // Location filter
      if (loc !== 'ALL') {
        const matchesLoc =
          loc === 'Remote'
            ? job.workplaceType === 'REMOTE' || job.location.toLowerCase().includes('remote')
            : job.location.toLowerCase().includes(loc.toLowerCase());
        if (!matchesLoc) return false;
      }

      // Workplace type filter
      if (wp !== 'ALL' && job.workplaceType !== wp) {
        return false;
      }

      // Match score filter
      if (minScore > 0 && job.matchScore < minScore) {
        return false;
      }

      return true;
    });
  });

  // Application Pipeline stats
  protected readonly applicationStats = computed(() => {
    const apps = this.applications();
    return {
      total: apps.length,
      underReview: apps.filter((a) => a.status === 'UNDER_REVIEW').length,
      shortlisted: apps.filter((a) => a.status === 'SHORTLISTED').length,
      interview: apps.filter((a) => a.status === 'INTERVIEW').length,
      offered: apps.filter((a) => a.status === 'OFFERED').length,
    };
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.stopOpportunityAgent());
    this.loadAll();
  }

  protected loadAll(): void {
    this.loading.set(true);
    this.hire.getProfile().subscribe({
      next: (p) => {
        this.profile.set(p);
        this.initForm(p);
      },
      error: () => this.showToast('Could not load profile', 'error'),
    });

    this.hire.listJobs().subscribe({
      next: (jobs) => {
        this.jobs.set(jobs);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.showToast('Could not load jobs', 'error');
      },
    });

    this.hire.listApplications().subscribe({
      next: (apps) => this.applications.set(apps),
    });

    this.hire.getAgentStatus?.().subscribe({
      next: (status) => this.agentStatus.set(status),
      error: () => {},
    });
  }

  private initForm(p: CandidateProfile): void {
    this.profileForm = {
      headline: p.headline || '',
      yearsOfExperience: p.yearsOfExperience || 0,
      currentCompany: p.currentCompany || '',
      currentRole: p.currentRole || '',
      currentCtc: p.currentCtc || '',
      expectedCtc: p.expectedCtc || '',
      noticePeriodDays: p.noticePeriodDays || 30,
      preferredLocations: p.preferredLocations || '',
      resumeUrl: p.resumeUrl || '',
      resumeSummary: p.resumeSummary || '',
      skills: p.skills || '',
      certifications: p.certifications || '',
      education: p.education || '',
    };
  }

  protected setTab(tab: 'jobs' | 'profile' | 'applications'): void {
    this.activeTab.set(tab);
    if (tab === 'jobs' && this.jobs().length === 0) {
      this.loadAll();
    }
  }

  /**
   * 1-Click Apply to a single job:
   * Issues an authenticated POST to /api/hire/jobs/{jobId}/apply.
   * This records the application in PostgreSQL, recalculates your match score,
   * updates the local state, and adds the job to your in-app ATS pipeline (Applications tab).
   * Note: External corporate portals (Workday/Greenhouse/Taleo) do not accept third-party bot submissions,
   * so the details modal also provides a direct link to the company's official careers URL.
   */
  protected toggleStack(stackId: string): void {
    const current = this.selectedStacks();
    if (current.includes(stackId)) {
      if (current.length === 1) return; // Keep at least one active stack
      this.selectedStacks.set(current.filter((id) => id !== stackId));
    } else {
      this.selectedStacks.set([...current, stackId]);
    }
  }

  protected selectAllStacks(): void {
    this.selectedStacks.set(this.targetStackCatalog.map((s) => s.id));
  }

  protected stopOpportunityAgent(): void {
    this.agentAbort?.abort();
    this.agentAbort = null;
    this.syncingRealJobs.set(false);
    this.agentProgressMessage.set(null);
  }

  protected async syncLiveJobs(): Promise<void> {
    const stacks = this.selectedStacks();
    if (typeof this.hire.streamOpportunityAgent !== 'function') {
      this.syncingRealJobs.set(true);
      this.hire.syncRealJobs(stacks).subscribe({
        next: (res) => {
          this.syncingRealJobs.set(false);
          this.showToast(res.message, 'success');
          this.hire.listJobs().subscribe((jobs) => this.jobs.set(jobs));
        },
        error: () => {
          this.syncingRealJobs.set(false);
          this.showToast('Could not fetch live job feeds. Check internet connection.', 'error');
        },
      });
      return;
    }

    this.stopOpportunityAgent();
    const controller = new AbortController();
    this.agentAbort = controller;
    this.syncingRealJobs.set(true);
    this.agentProgressMessage.set('Connecting to Greenhouse ATS, Arbeitnow, Remotive, Jobicy & Himalayas…');

    try {
      for await (const event of this.hire.streamOpportunityAgent(stacks, controller.signal)) {
        if (controller.signal.aborted) break;
        if (event.type === 'status') {
          this.agentProgressMessage.set(event.message);
        } else if (event.type === 'job') {
          this.jobs.update((existing) =>
            existing.some((j) => j.id === event.job.id || j.externalApplyUrl === event.job.externalApplyUrl)
              ? existing
              : [event.job, ...existing],
          );
        } else if (event.type === 'source_done' && event.found > 0) {
          this.agentProgressMessage.set(`${event.source}: discovered ${event.found} real-URL match(es)!`);
        } else if (event.type === 'done') {
          this.showToast(event.message, 'success');
          this.hire.listJobs().subscribe((jobs) => this.jobs.set(jobs));
          this.hire.getAgentStatus?.().subscribe({ next: (s) => this.agentStatus.set(s), error: () => {} });
        } else if (event.type === 'error') {
          this.showToast(event.message, 'error');
        }
      }
    } catch (err: unknown) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        this.showToast('Real-time Opportunity Agent encountered a connection error.', 'error');
      }
    } finally {
      if (this.agentAbort === controller) {
        this.agentAbort = null;
      }
      this.syncingRealJobs.set(false);
      this.agentProgressMessage.set(null);
    }
  }

  protected verifyJobUrl(job: JobOpening): void {
    if (!this.hire.verifyApplyUrl) return;
    this.verifyingJobId.set(job.id);
    this.hire.verifyApplyUrl(job.id).subscribe({
      next: (res) => {
        this.verifyingJobId.set(null);
        this.verifiedUrlResults.update((map) => ({ ...map, [job.id]: res }));
        if (!res.reachable && (res.statusCode === 404 || res.statusCode === 410)) {
          this.jobs.update((list) => list.filter((j) => j.id !== job.id));
          this.showToast(res.message, 'info');
        } else {
          this.showToast(res.message, res.reachable ? 'success' : 'error');
        }
      },
      error: () => {
        this.verifyingJobId.set(null);
        this.showToast('Could not verify apply link right now.', 'error');
      },
    });
  }

  /**
   * 1-Click Apply to a single job:
   * Issues an authenticated POST to /api/hire/jobs/{jobId}/apply.
   * If the opening accepts direct email applications, dispatches a real application email with your candidate profile snapshot.
   * If it is on an external ATS portal (Greenhouse, Lever, etc.), registers the application in your ATS pipeline
   * and opens the real-time ATS Copilot with pre-filled fields.
   */
  protected applyToJob(job: JobOpening): void {
    if (job.isApplied) return;
    this.applyingJobId.set(job.id);

    this.hire.apply(job.id).subscribe({
      next: (app) => {
        this.applyingJobId.set(null);
        // Mark job as applied in state
        this.jobs.update((list) =>
          list.map((j) => (j.id === job.id ? { ...j, isApplied: true, applicationStatus: 'APPLIED', appliedAt: app.appliedAt } : j))
        );
        this.applications.update((list) => [app, ...list]);

        if (job.applyType === 'EMAIL' && job.contactEmail) {
          this.showToast(`Real email application dispatched to ${job.company} (${job.contactEmail})!`, 'success');
        } else {
          this.showToast(`Application recorded for ${job.company}! Launching ATS Copilot runner...`, 'success');
          this.openAtsCopilotModal(job);
        }
      },
      error: () => {
        this.applyingJobId.set(null);
        this.showToast(`Failed to apply to ${job.company}. Try again.`, 'error');
      },
    });
  }

  /**
   * Real-time bulk 1-Click "Apply to All Matching":
   * Evaluates all unapplied jobs with match score >= 70% and batches them into real-time application pipelines:
   * - Dispatches direct email applications to verified hiring inboxes
   * - Generates ATS Copilot pre-filled packets for web portals
   */
  protected applyToAllMatching(): void {
    const eligible = this.eligibleMatchingJobs();
    if (eligible.length === 0) {
      this.showToast('No unapplied jobs meet the 70% match threshold. Try adding more skills to your profile!', 'info');
      return;
    }

    this.applyingAll.set(true);
    this.hire.applyAll(70).subscribe({
      next: (res: ApplyAllResult) => {
        this.applyingAll.set(false);
        this.showToast(res.message, 'success');

        // Refresh jobs and application list
        this.hire.listJobs().subscribe((jobs) => this.jobs.set(jobs));
        this.hire.listApplications().subscribe((apps) => this.applications.set(apps));
      },
      error: () => {
        this.applyingAll.set(false);
        this.showToast('Error executing bulk application. Please try again.', 'error');
      },
    });
  }

  // ATS Copilot Launcher & Clipboard helpers
  protected openAtsCopilotModal(job: JobOpening): void {
    this.atsCopilotJob.set(job);
  }

  protected closeAtsCopilotModal(): void {
    this.atsCopilotJob.set(null);
  }

  protected copyFieldText(fieldName: string, text: string): void {
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      this.copiedField.set(fieldName);
      setTimeout(() => {
        if (this.copiedField() === fieldName) this.copiedField.set(null);
      }, 2000);
    });
  }

  protected copyFullPacket(job: JobOpening): void {
    const p = this.profile();
    const packet = {
      jobTitle: job.title,
      company: job.company,
      candidate: {
        headline: p?.headline || this.profileForm.headline,
        yearsOfExperience: p?.yearsOfExperience || this.profileForm.yearsOfExperience,
        currentCompany: p?.currentCompany || this.profileForm.currentCompany,
        currentRole: p?.currentRole || this.profileForm.currentRole,
        skills: p?.skills || this.profileForm.skills,
        preferredLocations: p?.preferredLocations || this.profileForm.preferredLocations,
        noticePeriodDays: p?.noticePeriodDays || this.profileForm.noticePeriodDays,
        resumeSummary: p?.resumeSummary || this.profileForm.resumeSummary,
        education: p?.education || this.profileForm.education,
      },
      matchScore: job.matchScore,
      platform: 'PeerDSATracker Verified ATS Pipeline'
    };

    navigator.clipboard.writeText(JSON.stringify(packet, null, 2)).then(() => {
      this.showToast('Complete application packet copied to clipboard!', 'success');
    });
  }

  protected openExtensionGuide(): void {
    this.showExtensionGuide.set(true);
  }

  protected closeExtensionGuide(): void {
    this.showExtensionGuide.set(false);
  }

  // Resume extraction methods & handlers
  protected setResumeMode(mode: 'file' | 'paste'): void {
    this.resumeInputMode.set(mode);
  }

  protected onFileSelect(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.processResumeFile(input.files[0]);
    }
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingResume.set(true);
  }

  protected onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingResume.set(false);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDraggingResume.set(false);
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      this.processResumeFile(event.dataTransfer.files[0]);
    }
  }

  protected processResumeFile(file: File): void {
    this.uploadedFileName.set(file.name);
    this.selectedResumeFile.set(file);
    this.extractingResume.set(true);
    this.showToast(`Analyzing "${file.name}" with PDFBox parser...`, 'info');

    this.hire.extractProfileFromFile(file).subscribe({
      next: (extracted: ExtractedProfile) => {
        this.extractingResume.set(false);
        this.extractedReviewPending.set(true);
        this.extractionSuccess.set(true);

        if (extracted.rawExtractedText) {
          this.resumeRawText.set(extracted.rawExtractedText);
        }

        this.applyExtractedProfile(extracted);
        this.showToast(`Successfully extracted profile from "${file.name}"! Review and edit below.`, 'success');

        setTimeout(() => {
          const formEl = document.getElementById('profile-edit-section');
          if (formEl) {
            formEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 150);
      },
      error: () => {
        this.extractingResume.set(false);
        this.showToast(`Could not extract resume from "${file.name}". You can paste raw text to analyze.`, 'error');
      },
    });
  }

  protected loadSampleResume(type: 'java' | 'dsa' | 'angular'): void {
    if (type === 'java') {
      this.resumeRawText.set(SAMPLE_JAVA_RESUME);
      this.uploadedFileName.set('Aditya_Java_FullStack_Resume.txt');
    } else if (type === 'dsa') {
      this.resumeRawText.set(SAMPLE_DSA_RESUME);
      this.uploadedFileName.set('Rohan_DSA_Backend_Resume.txt');
    } else {
      this.resumeRawText.set(SAMPLE_ANGULAR_RESUME);
      this.uploadedFileName.set('Neha_Angular_Frontend_Resume.txt');
    }
    this.resumeInputMode.set('paste');
    this.showToast(`Loaded sample ${type.toUpperCase()} resume! Click "Extract Profile with AI".`, 'info');
  }

  // AI Profile Extraction from Resume
  protected extractProfileFromResume(): void {
    const text = this.resumeRawText().trim();
    const file = this.selectedResumeFile();

    if (!text && !file) {
      this.showToast('Please upload a resume file or paste your resume text first.', 'error');
      return;
    }

    this.extractingResume.set(true);

    const extraction$ = text
      ? this.hire.extractResume(text)
      : this.hire.extractProfileFromFile(file!);

    extraction$.subscribe({
      next: (extracted: ExtractedProfile) => {
        this.extractingResume.set(false);
        this.extractedReviewPending.set(true);
        this.extractionSuccess.set(true);

        if (extracted.rawExtractedText && !text) {
          this.resumeRawText.set(extracted.rawExtractedText);
        }

        this.applyExtractedProfile(extracted);
        this.showToast('Profile extracted! Please review and edit the fields below, then click Save.', 'success');

        setTimeout(() => {
          const formEl = document.getElementById('profile-edit-section');
          if (formEl) {
            formEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 150);
      },
      error: () => {
        this.extractingResume.set(false);
        this.showToast('Could not extract resume. Check format or try pasting text.', 'error');
      },
    });
  }

  private applyExtractedProfile(extracted: ExtractedProfile): void {
    this.profileForm = {
      headline: extracted.headline || this.profileForm.headline || '',
      yearsOfExperience: Math.max(0, Math.min(50, extracted.yearsOfExperience ?? this.profileForm.yearsOfExperience ?? 0)),
      currentCompany: extracted.currentCompany || this.profileForm.currentCompany || '',
      currentRole: extracted.currentRole || this.profileForm.currentRole || '',
      currentCtc: extracted.currentCtc || this.profileForm.currentCtc || '',
      expectedCtc: extracted.expectedCtc || this.profileForm.expectedCtc || '',
      noticePeriodDays: Math.max(0, Math.min(180, extracted.noticePeriodDays ?? this.profileForm.noticePeriodDays ?? 30)),
      preferredLocations: extracted.preferredLocations || this.profileForm.preferredLocations || '',
      resumeUrl: extracted.portfolioUrl || this.profileForm.resumeUrl || '',
      resumeSummary: extracted.resumeSummary || this.profileForm.resumeSummary || '',
      skills: extracted.skills || this.profileForm.skills || '',
      certifications: extracted.certifications || this.profileForm.certifications || '',
      education: extracted.education || this.profileForm.education || '',
    };
  }

  protected dismissReviewBanner(): void {
    this.extractedReviewPending.set(false);
  }

  protected cancelReviewAndReset(): void {
    this.extractedReviewPending.set(false);
    if (this.profile()) {
      this.initForm(this.profile()!);
    }
    this.showToast('Restored previous saved profile state.', 'info');
  }

  // Save Candidate Profile with sanitization to prevent Jackson numeric 400 Bad Request
  protected saveProfile(): void {
    this.savingProfile.set(true);

    const sanitizedPayload: SaveCandidateProfileRequest = {
      headline: (this.profileForm.headline || '').trim(),
      yearsOfExperience: Math.max(0, Math.min(50, Number(this.profileForm.yearsOfExperience) || 0)),
      currentCompany: (this.profileForm.currentCompany || '').trim(),
      currentRole: (this.profileForm.currentRole || '').trim(),
      currentCtc: (this.profileForm.currentCtc || '').trim(),
      expectedCtc: (this.profileForm.expectedCtc || '').trim(),
      noticePeriodDays: Math.max(0, Math.min(180, Number(this.profileForm.noticePeriodDays) || 30)),
      preferredLocations: (this.profileForm.preferredLocations || '').trim(),
      resumeUrl: (this.profileForm.resumeUrl || '').trim(),
      resumeSummary: (this.profileForm.resumeSummary || '').trim(),
      skills: (this.profileForm.skills || '').trim(),
      certifications: (this.profileForm.certifications || '').trim(),
      education: (this.profileForm.education || '').trim(),
    };

    this.hire.saveProfile(sanitizedPayload).subscribe({
      next: (p) => {
        this.savingProfile.set(false);
        this.profile.set(p);
        this.extractedReviewPending.set(false);
        this.showToast('Profile successfully saved! Realtime job match scores recalculated.', 'success');
        // Refresh jobs to reflect updated match scores
        this.hire.listJobs().subscribe((jobs) => this.jobs.set(jobs));
      },
      error: () => {
        this.savingProfile.set(false);
        this.showToast('Could not save profile. Check fields.', 'error');
      },
    });
  }

  // Skill tag management helpers
  protected get parsedSkills(): string[] {
    if (!this.profileForm.skills) return [];
    return this.profileForm.skills
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }

  protected addSkill(skillName: string): void {
    const clean = skillName.trim();
    if (!clean) return;
    const current = this.parsedSkills;
    if (current.some((s) => s.toLowerCase() === clean.toLowerCase())) return;
    current.push(clean);
    this.profileForm.skills = current.join(', ');
    this.newSkillInput = '';
  }

  protected removeSkill(index: number): void {
    const current = this.parsedSkills;
    current.splice(index, 1);
    this.profileForm.skills = current.join(', ');
  }

  protected onSkillKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.addSkill(this.newSkillInput);
    }
  }

  // Job Modal details
  protected openJobModal(job: JobOpening): void {
    this.selectedJobModal.set(job);
  }

  protected closeJobModal(): void {
    this.selectedJobModal.set(null);
  }

  /**
   * Resolves the direct, targeted requisition or opening search URL for a job.
   * If externalApplyUrl already has query parameters/deep search path, it uses it directly.
   * Otherwise, maps known companies to their direct requisition search endpoint,
   * falling back to a targeted search.
   */
  protected getDirectJobOpeningUrl(job: JobOpening | null | undefined): string {
    if (!job) return 'https://www.linkedin.com/jobs/';

    const url = (job.externalApplyUrl || '').trim();
    // All live Opportunity Agent jobs store a direct external ATS/job-board URL; preserve verbatim.
    if (job.source && job.source !== 'MANUAL' && url) {
      return url;
    }
    // If the URL already targets an opening query or requisition page, use it directly
    if (url && (url.includes('?') || url.includes('#/careers?') || url.includes('/requisitions') || url.includes('/search'))) {
      return url;
    }

    const company = job.company.toLowerCase();
    const encodedTitle = encodeURIComponent(job.title);

    if (company.includes('jpmorgan') || company.includes('jp morgan') || company.includes('jpmc')) {
      return `https://careers.jpmorgan.com/global/en/search-results?keywords=${encodedTitle}`;
    }
    if (company.includes('amazon')) {
      return `https://www.amazon.jobs/en/search?base_query=${encodedTitle}&loc_query=India`;
    }
    if (company.includes('swiggy')) {
      return `https://careers.swiggy.com/#/careers?query=${encodedTitle}`;
    }
    if (company.includes('phonepe')) {
      return `https://www.phonepe.com/careers/job-openings/?search=${encodedTitle}`;
    }
    if (company.includes('oracle')) {
      return `https://careers.oracle.com/jobs/#en/sites/jobsearch/requisitions?keyword=${encodedTitle}`;
    }
    if (company.includes('microsoft')) {
      return `https://jobs.careers.microsoft.com/global/en/search?q=${encodedTitle}&lc=India`;
    }
    if (company.includes('google')) {
      return `https://www.google.com/about/careers/applications/jobs/results/?q=${encodedTitle}&location=India`;
    }
    if (company.includes('morgan stanley')) {
      return `https://www.morganstanley.com/careers/career-opportunities-search?keyword=${encodedTitle}`;
    }
    if (company.includes('accenture')) {
      return `https://www.accenture.com/in-en/careers/jobsearch?jk=${encodedTitle}`;
    }
    if (company.includes('tcs') || company.includes('tata consultancy')) {
      return `https://ibegin.tcs.com/iBegin/jobs/search`;
    }
    if (company.includes('razorpay')) {
      return `https://razorpay.com/jobs/#openings`;
    }
    if (company.includes('zomato')) {
      return `https://www.zomato.com/careers`;
    }

    if (url) return url;
    return `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(job.company + ' ' + job.title)}&location=India`;
  }

  /**
   * Generates a live LinkedIn Jobs search query URL for real-time listings of this exact role at this company.
   */
  protected getLinkedInJobSearchUrl(job: JobOpening | null | undefined): string {
    if (!job) return 'https://www.linkedin.com/jobs/';
    const query = encodeURIComponent(`${job.company} ${job.title}`);
    return `https://www.linkedin.com/jobs/search/?keywords=${query}&location=India`;
  }

  // Toast feedback
  protected showToast(message: string, type: 'success' | 'error' | 'info' = 'info'): void {
    this.notification.set({ message, type });
    setTimeout(() => {
      if (this.notification()?.message === message) {
        this.notification.set(null);
      }
    }, 4500);
  }

  protected getMatchScoreClass(score: number): string {
    if (score >= 90) return 'match-top';
    if (score >= 75) return 'match-high';
    if (score >= 60) return 'match-mid';
    return 'match-low';
  }

  protected getStatusBadgeClass(status: string): string {
    switch (status) {
      case 'OFFERED':
        return 'status-offered';
      case 'INTERVIEW':
        return 'status-interview';
      case 'SHORTLISTED':
        return 'status-shortlisted';
      case 'UNDER_REVIEW':
        return 'status-review';
      case 'REJECTED':
        return 'status-rejected';
      default:
        return 'status-applied';
    }
  }
}
