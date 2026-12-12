import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, beforeEach } from 'vitest';
import {
  ApplyAllResult,
  CandidateProfile,
  JobApplication,
  JobOpening,
} from '../../core/models/hire.models';
import { HireService } from '../../core/services/hire.service';
import { HirePage } from './hire-page';

describe('HirePage — Naukri-style Career Portal & 1-Click Auto Apply', () => {
  let fixture: ComponentFixture<HirePage>;
  let component: HirePage;

  const mockProfile: CandidateProfile = {
    headline: 'Senior Backend Engineer | Java, Spring Boot, AWS',
    yearsOfExperience: 4.5,
    currentCompany: 'Fintech Corp',
    currentRole: 'Software Engineer II',
    currentCtc: '22 LPA',
    expectedCtc: '32 LPA',
    noticePeriodDays: 30,
    preferredLocations: 'Bengaluru, Remote, Hyderabad',
    resumeUrl: 'https://example.com/resumes/aditya-resume.pdf',
    resumeSummary: 'Experienced in high-throughput microservices, concurrency, distributed systems, and Spring Boot.',
    skills: 'Java, Spring Boot, Kafka, PostgreSQL, Docker, DSA, AWS, Redis',
    certifications: 'AWS Certified Developer Associate, Oracle Certified Java SE 17 Developer',
    education: 'B.Tech in Computer Science',
    completenessPercent: 92,
    updatedAt: '2026-10-02T12:00:00Z',
  };

  let currentJobs: JobOpening[] = [
    {
      id: 1,
      title: 'Software Development Engineer II',
      company: 'Amazon',
      companyLogoUrl: 'https://logo.clearbit.com/amazon.com',
      location: 'Bengaluru',
      workplaceType: 'HYBRID',
      jobType: 'FULL_TIME',
      experienceMin: 3,
      experienceMax: 6,
      salaryRange: '₹35 - 50 LPA',
      requiredSkills: 'Java, Distributed Systems, AWS, Spring Boot, System Design',
      description: 'Design and operate massive-scale cloud storage services.',
      externalApplyUrl: 'https://amazon.jobs',
      postedAt: '2026-10-01T10:00:00Z',
      matchScore: 94,
      matchingSkills: ['Java', 'AWS', 'Spring Boot'],
      missingSkills: ['Distributed Systems', 'System Design'],
      isApplied: false,
      applicationStatus: null,
      appliedAt: null,
    },
    {
      id: 2,
      title: 'Senior Backend Engineer',
      company: 'Swiggy',
      companyLogoUrl: 'https://logo.clearbit.com/swiggy.com',
      location: 'Bengaluru',
      workplaceType: 'REMOTE',
      jobType: 'FULL_TIME',
      experienceMin: 4,
      experienceMax: 7,
      salaryRange: '₹32 - 45 LPA',
      requiredSkills: 'Java, Spring Boot, Kafka, Redis, PostgreSQL',
      description: 'Build real-time delivery dispatch matching and rider routing systems.',
      externalApplyUrl: 'https://swiggy.com/careers',
      postedAt: '2026-10-01T12:00:00Z',
      matchScore: 88,
      matchingSkills: ['Java', 'Spring Boot', 'Kafka', 'Redis', 'PostgreSQL'],
      missingSkills: [],
      isApplied: false,
      applicationStatus: null,
      appliedAt: null,
    },
    {
      id: 3,
      title: 'Frontend Lead',
      company: 'TCS',
      companyLogoUrl: 'https://logo.clearbit.com/tcs.com',
      location: 'Pune',
      workplaceType: 'ONSITE',
      jobType: 'FULL_TIME',
      experienceMin: 7,
      experienceMax: 12,
      salaryRange: '₹18 - 26 LPA',
      requiredSkills: 'Angular, TypeScript, RxJS, NgRx',
      description: 'Lead enterprise banking web frontend team.',
      externalApplyUrl: 'https://tcs.com/careers',
      postedAt: '2026-09-30T10:00:00Z',
      matchScore: 45,
      matchingSkills: [],
      missingSkills: ['Angular', 'TypeScript', 'RxJS', 'NgRx'],
      isApplied: false,
      applicationStatus: null,
      appliedAt: null,
    },
  ];

  const mockApplications: JobApplication[] = [
    {
      id: 1,
      jobId: 10,
      jobTitle: 'Software Engineer',
      company: 'PhonePe',
      companyLogoUrl: 'https://logo.clearbit.com/phonepe.com',
      location: 'Bengaluru',
      salaryRange: '₹28 - 42 LPA',
      status: 'SHORTLISTED',
      matchScore: 85,
      appliedAt: '2026-10-01T15:00:00Z',
      notes: 'Profile forwarded to Hiring Manager.',
    },
  ];

  const fakeHireService = {
    getProfile: () => of(mockProfile),
    saveProfile: (req: any) => of({ ...mockProfile, headline: req.headline }),
    listJobs: () => of(currentJobs),
    apply: (jobId: number) => {
      currentJobs = currentJobs.map((j) =>
        j.id === jobId ? { ...j, isApplied: true, applicationStatus: 'APPLIED' } : j
      );
      return of<JobApplication>({
        id: 99,
        jobId,
        jobTitle: 'Software Engineer',
        company: 'Amazon',
        companyLogoUrl: '',
        location: 'Bengaluru',
        salaryRange: '₹35 - 50 LPA',
        status: 'APPLIED',
        matchScore: 94,
        appliedAt: new Date().toISOString(),
        notes: '',
      });
    },
    applyAll: (minScore = 70) => {
      currentJobs = currentJobs.map((j) =>
        j.matchScore >= minScore ? { ...j, isApplied: true, applicationStatus: 'APPLIED' } : j
      );
      return of<ApplyAllResult>({
        appliedCount: 2,
        totalMatchingCount: 2,
        minScoreThreshold: minScore,
        appliedApplications: [mockApplications[0]],
        message: 'Successfully applied to 2 matching roles!',
      });
    },
    listApplications: () => of(mockApplications),
    syncRealJobs: () =>
      of({
        totalActiveJobs: 5,
        newJobsFetched: 2,
        directEmailJobsCount: 1,
        atsJobsCount: 4,
        sourceSummary: 'Remotive (2), Arbeitnow (3)',
        message: 'Synced 2 new live openings',
      }),
    extractProfileFromFile: (file: File) =>
      of({
        headline: 'Lead Java Cloud Architect | 6 YOE',
        yearsOfExperience: 6.0,
        currentCompany: 'Infosys',
        currentRole: 'Technical Lead',
        currentCtc: '₹22 LPA',
        expectedCtc: '₹36 LPA',
        noticePeriodDays: 30,
        preferredLocations: 'Bengaluru, Remote',
        skills: 'Java, Spring Boot, Microservices, AWS, Docker, Kubernetes',
        certifications: 'AWS Certified Solutions Architect',
        education: 'B.Tech in Computer Science',
        resumeSummary: 'Experienced technical lead specializing in cloud systems.',
        rawExtractedText: 'Sample extracted text from resume',
      }),
    extractResume: (text: string) =>
      of({
        headline: 'Lead Java Cloud Architect | 6 YOE',
        yearsOfExperience: 6.0,
        currentCompany: 'Infosys',
        currentRole: 'Technical Lead',
        currentCtc: '₹22 LPA',
        expectedCtc: '₹36 LPA',
        noticePeriodDays: 30,
        preferredLocations: 'Bengaluru, Remote',
        skills: 'Java, Spring Boot, Microservices, AWS, Docker, Kubernetes',
        certifications: 'AWS Certified Solutions Architect',
        education: 'B.Tech in Computer Science',
        resumeSummary: 'Experienced technical lead specializing in cloud systems.',
      }),
  };

  beforeEach(async () => {
    // Reset test data
    currentJobs = currentJobs.map((j) => ({ ...j, isApplied: false, applicationStatus: null }));


    await TestBed.configureTestingModule({
      imports: [HirePage],
      providers: [
        provideRouter([]),
        { provide: HireService, useValue: fakeHireService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(HirePage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should initialize and load profile, jobs, and applications', () => {
    expect(component).toBeTruthy();
    expect((component as any).profile()).toEqual(mockProfile);
    expect((component as any).jobs().length).toBe(3);
    expect((component as any).applications().length).toBe(1);
    expect((component as any).loading()).toBe(false);
  });

  it('should compute eligibleMatchingJobs accurately for roles >= 70% match', () => {
    const eligibleMatches = (component as any).eligibleMatchingJobs();
    expect(eligibleMatches.length).toBe(2);
    expect(eligibleMatches.some((j: JobOpening) => j.company === 'Amazon')).toBe(true);
    expect(eligibleMatches.some((j: JobOpening) => j.company === 'Swiggy')).toBe(true);
    expect(eligibleMatches.some((j: JobOpening) => j.company === 'TCS')).toBe(false);
  });

  it('should filter jobs when searchQuery signal is changed', () => {
    (component as any).searchQuery.set('Amazon');
    fixture.detectChanges();

    const filtered = (component as any).filteredJobs();
    expect(filtered.length).toBe(1);
    expect(filtered[0].company).toBe('Amazon');
  });

  it('should switch activeTab correctly', () => {
    expect((component as any).activeTab()).toBe('jobs');

    (component as any).activeTab.set('profile');
    expect((component as any).activeTab()).toBe('profile');

    (component as any).activeTab.set('applications');
    expect((component as any).activeTab()).toBe('applications');
  });

  it('should trigger 1-Click Apply to All and mark jobs as applied', () => {
    (component as any).applyToAllMatching();

    const note = (component as any).notification();
    expect(note).toBeTruthy();
    expect(note.type).toBe('success');
    expect(note.message).toContain('Successfully applied');

    const amazonJob = (component as any).jobs().find((j: JobOpening) => j.company === 'Amazon');
    expect(amazonJob.isApplied).toBe(true);
  });

  it('should save candidate profile and display success feedback', () => {
    (component as any).profileForm.headline = 'Principal Distributed Systems Engineer';
    (component as any).saveProfile();

    expect((component as any).savingProfile()).toBe(false);
    expect((component as any).profile().headline).toBe('Principal Distributed Systems Engineer');
    expect((component as any).notification()?.type).toBe('success');
  });

  it('should extract profile from resume and enter review & edit pending state', () => {
    (component as any).resumeRawText.set('Senior Java Engineer with 6 years experience in Spring Boot and AWS');
    (component as any).extractProfileFromResume();

    expect((component as any).extractingResume()).toBe(false);
    expect((component as any).extractedReviewPending()).toBe(true);
    expect((component as any).profileForm.headline).toBe('Lead Java Cloud Architect | 6 YOE');
    expect((component as any).profileForm.yearsOfExperience).toBe(6.0);
    expect((component as any).profileForm.currentCompany).toBe('Infosys');
    expect((component as any).profileForm.skills).toContain('Spring Boot');
    expect((component as any).notification()?.type).toBe('success');
  });

  it('should allow user to edit extracted fields and then save profile', () => {
    (component as any).resumeRawText.set('Some resume text');
    (component as any).extractProfileFromResume();

    // User reviews and edits extracted fields
    (component as any).profileForm.expectedCtc = '₹42 LPA';
    (component as any).profileForm.yearsOfExperience = 7.0;

    // User clicks save
    (component as any).saveProfile();

    expect((component as any).savingProfile()).toBe(false);
    expect((component as any).extractedReviewPending()).toBe(false);
    expect((component as any).notification()?.type).toBe('success');
    expect((component as any).notification()?.message).toContain('Profile successfully saved');
  });

  it('should allow reverting review changes back to previous saved profile', () => {
    (component as any).resumeRawText.set('Some resume text');
    (component as any).extractProfileFromResume();
    expect((component as any).extractedReviewPending()).toBe(true);

    (component as any).cancelReviewAndReset();

    expect((component as any).extractedReviewPending()).toBe(false);
    expect((component as any).profileForm.headline).toBe(mockProfile.headline);
    expect((component as any).notification()?.type).toBe('info');
  });

  it('should load sample resumes properly', () => {
    (component as any).loadSampleResume('java');
    expect((component as any).resumeRawText()).toContain('Aditya Yadav');
    expect((component as any).resumeInputMode()).toBe('paste');

    (component as any).loadSampleResume('dsa');
    expect((component as any).resumeRawText()).toContain('Rohan Sharma');

    (component as any).loadSampleResume('angular');
    expect((component as any).resumeRawText()).toContain('Neha Verma');
  });

  it('should resolve targeted requisition URLs for companies with generic career URLs', () => {
    const jpmcJob: JobOpening = {
      id: 3,
      title: 'Full Stack Developer (Java + Angular)',
      company: 'JPMorgan Chase & Co.',
      companyLogoUrl: '',
      location: 'Bengaluru',
      workplaceType: 'HYBRID',
      jobType: 'FULL_TIME',
      experienceMin: 2,
      experienceMax: 5,
      salaryRange: '₹18 - 28 LPA',
      requiredSkills: 'Java, Angular',
      description: 'Trading portal modernization',
      externalApplyUrl: 'https://careers.jpmorgan.com',
      postedAt: '2026-10-01T10:00:00Z',
      matchScore: 85,
      matchingSkills: ['Java', 'Angular'],
      missingSkills: [],
      isApplied: false,
      applicationStatus: null,
      appliedAt: null,
    };

    const targetUrl = (component as any).getDirectJobOpeningUrl(jpmcJob);
    expect(targetUrl).toContain('careers.jpmorgan.com');
    expect(targetUrl).toContain('search-results?keywords=');

    const linkedInUrl = (component as any).getLinkedInJobSearchUrl(jpmcJob);
    expect(linkedInUrl).toContain('linkedin.com/jobs/search/?keywords=');
    expect(linkedInUrl).toContain('JPMorgan');
  });

  it('should preserve already-deep requisition URLs directly', () => {
    const amazonJob: JobOpening = {
      id: 1,
      title: 'Software Development Engineer II',
      company: 'Amazon',
      companyLogoUrl: '',
      location: 'Bengaluru',
      workplaceType: 'HYBRID',
      jobType: 'FULL_TIME',
      experienceMin: 3,
      experienceMax: 6,
      salaryRange: '₹35 - 50 LPA',
      requiredSkills: 'Java, AWS',
      description: 'Cloud services',
      externalApplyUrl: 'https://www.amazon.jobs/en/search?base_query=Software+Development+Engineer&loc_query=India',
      postedAt: '2026-10-01T10:00:00Z',
      matchScore: 90,
      matchingSkills: ['Java'],
      missingSkills: [],
      isApplied: false,
      applicationStatus: null,
      appliedAt: null,
    };

    const targetUrl = (component as any).getDirectJobOpeningUrl(amazonJob);
    expect(targetUrl).toBe('https://www.amazon.jobs/en/search?base_query=Software+Development+Engineer&loc_query=India');
  });

  it('preserves exact externalApplyUrl for live-ingested jobs and filters by stack and liveOnly', () => {
    const liveGreenhouseJob: JobOpening = {
      id: 42,
      title: 'Senior Java & Spring Boot Microservices Engineer',
      company: 'Elastic',
      companyLogoUrl: '',
      location: 'Remote - India',
      workplaceType: 'REMOTE',
      jobType: 'FULL_TIME',
      experienceMin: 3,
      experienceMax: 7,
      salaryRange: 'Competitive / ATS Listed',
      requiredSkills: 'Java, Spring Boot, Microservices',
      description: 'Build distributed search APIs in Java and Spring Boot.',
      externalApplyUrl: 'https://jobs.elastic.co/jobs?gh_jid=8330343',
      source: 'GREENHOUSE:ELASTIC',
      postedAt: '2026-12-12T04:00:00Z',
      matchScore: 92,
      matchingSkills: ['Java', 'Spring Boot'],
      missingSkills: ['Microservices'],
      isApplied: false,
      applicationStatus: null,
      appliedAt: null,
    };

    expect((component as any).getDirectJobOpeningUrl(liveGreenhouseJob)).toBe(
      'https://jobs.elastic.co/jobs?gh_jid=8330343',
    );

    (component as any).jobs.set([...(component as any).jobs(), liveGreenhouseJob]);
    (component as any).liveOnlyFilter.set(true);
    fixture.detectChanges();

    const liveOnly = (component as any).filteredJobs();
    expect(liveOnly.length).toBe(1);
    expect(liveOnly[0].id).toBe(42);

    (component as any).liveOnlyFilter.set(false);
    (component as any).selectedStacks.set(['angular']);
    fixture.detectChanges();

    const angularOnly = (component as any).filteredJobs();
    expect(angularOnly.every((j: JobOpening) => /angular/i.test(j.requiredSkills + j.title + j.description))).toBe(true);
  });
});

