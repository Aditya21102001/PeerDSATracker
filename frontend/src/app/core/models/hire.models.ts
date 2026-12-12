export interface CandidateProfile {
  headline: string;
  yearsOfExperience: number;
  currentCompany: string;
  currentRole: string;
  currentCtc: string;
  expectedCtc: string;
  noticePeriodDays: number;
  preferredLocations: string;
  resumeUrl: string;
  resumeSummary: string;
  skills: string;
  certifications: string;
  education: string;
  updatedAt: string;
  completenessPercent: number;
}

export interface SaveCandidateProfileRequest {
  headline: string;
  yearsOfExperience: number;
  currentCompany: string;
  currentRole: string;
  currentCtc: string;
  expectedCtc: string;
  noticePeriodDays: number;
  preferredLocations: string;
  resumeUrl: string;
  resumeSummary: string;
  skills: string;
  certifications: string;
  education: string;
}

export interface ExtractedProfile {
  candidateName?: string;
  email?: string;
  phone?: string;
  linkedIn?: string;
  gitHub?: string;
  portfolioUrl?: string;
  headline: string;
  yearsOfExperience: number;
  currentCompany: string;
  currentRole: string;
  currentCtc: string;
  expectedCtc: string;
  noticePeriodDays: number;
  preferredLocations: string;
  skills: string;
  certifications: string;
  education: string;
  resumeSummary: string;
  rawExtractedText?: string;
}


export interface JobOpening {
  id: number;
  title: string;
  company: string;
  companyLogoUrl: string;
  location: string;
  experienceMin: number;
  experienceMax: number;
  salaryRange: string;
  jobType: string;
  workplaceType: string;
  requiredSkills: string;
  description: string;
  externalApplyUrl: string;
  contactEmail?: string;
  source?: string;
  applyType?: 'EMAIL' | 'ATS_PORTAL' | string;
  postedAt: string;
  matchScore: number;
  matchingSkills: string[];
  missingSkills: string[];
  isApplied: boolean;
  applicationStatus: string | null;
  appliedAt: string | null;
}

export interface JobApplication {
  id: number;
  jobId: number;
  jobTitle: string;
  company: string;
  companyLogoUrl: string;
  location: string;
  salaryRange: string;
  status: 'APPLIED' | 'UNDER_REVIEW' | 'SHORTLISTED' | 'INTERVIEW' | 'REJECTED' | 'OFFERED' | string;
  matchScore: number;
  appliedAt: string;
  notes: string;
  deliveryChannel?: string;
  deliveryReceipt?: string;
}

export interface ApplyAllResult {
  appliedCount: number;
  totalMatchingCount: number;
  minScoreThreshold: number;
  message: string;
  appliedApplications: JobApplication[];
}

export interface SyncRealJobsResult {
  newlyFetched: number;
  totalActive: number;
  sourceSummary: string;
  message: string;
}

export interface AgentStatus {
  lastScanAt: string | null;
  lastScanSummary: string;
  liveOpeningsCount: number;
  sources: string[];
  targetStacks: string[];
}

export interface VerifyApplyUrlResult {
  jobId: number;
  url: string;
  reachable: boolean;
  statusCode: number;
  message: string;
}

export type OpportunityAgentEvent =
  | { type: 'status'; source: string; message: string }
  | { type: 'job'; job: JobOpening }
  | { type: 'source_done'; source: string; found: number }
  | { type: 'done'; newlyFetched: number; sourceSummary: string; scannedAt: string; message: string }
  | { type: 'error'; message: string };
