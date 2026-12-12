import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import {
  AgentStatus,
  ApplyAllResult,
  CandidateProfile,
  ExtractedProfile,
  JobApplication,
  JobOpening,
  OpportunityAgentEvent,
  SaveCandidateProfileRequest,
  SyncRealJobsResult,
  VerifyApplyUrlResult,
} from '../models/hire.models';
import { AuthStore } from './auth.store';
import { TokenService } from './token.service';

@Injectable({ providedIn: 'root' })
export class HireService {
  private readonly http = inject(HttpClient);
  private readonly tokens = inject(TokenService);
  private readonly auth = inject(AuthStore);

  extractResume(resumeText: string): Observable<ExtractedProfile> {
    return this.http.post<ExtractedProfile>('/api/hire/extract-resume', { resumeText });
  }

  extractProfileFromFile(file: File): Observable<ExtractedProfile> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<ExtractedProfile>('/api/hire/extract-resume-file', formData);
  }

  getProfile(): Observable<CandidateProfile> {
    return this.http.get<CandidateProfile>('/api/hire/profile');
  }

  saveProfile(req: SaveCandidateProfileRequest): Observable<CandidateProfile> {
    return this.http.put<CandidateProfile>('/api/hire/profile', req);
  }

  listJobs(): Observable<JobOpening[]> {
    return this.http.get<JobOpening[]>('/api/hire/jobs');
  }

  syncRealJobs(stacks?: string[]): Observable<SyncRealJobsResult> {
    return this.http.post<SyncRealJobsResult>('/api/hire/jobs/sync-real', stacks ? { stacks } : {});
  }

  getAgentStatus(): Observable<AgentStatus> {
    return this.http.get<AgentStatus>('/api/hire/agent/status');
  }

  verifyApplyUrl(jobId: number): Observable<VerifyApplyUrlResult> {
    return this.http.post<VerifyApplyUrlResult>(`/api/hire/jobs/${jobId}/verify-url`, {});
  }

  /**
   * Streams real-time Opportunity Agent progress and discovered openings over SSE using `fetch`
   * so bearer authorization and 401 token refresh work cleanly.
   */
  async *streamOpportunityAgent(
    stacks: string[],
    signal: AbortSignal,
  ): AsyncGenerator<OpportunityAgentEvent> {
    const body = JSON.stringify({ stacks });
    let response = await this.sendStream(body, signal);

    if (response.status === 401) {
      const refreshed = await this.refresh();
      if (!refreshed) {
        yield { type: 'error', message: 'Your session expired. Please sign in again.' };
        return;
      }
      response = await this.sendStream(body, signal);
    }

    if (!response.ok || !response.body) {
      yield { type: 'error', message: `Agent stream failed (HTTP ${response.status})` };
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let eventName = 'message';
    let dataLines: string[] = [];

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let nlIdx: number;
        while ((nlIdx = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, nlIdx).replace(/\r$/, '');
          buffer = buffer.slice(nlIdx + 1);

          if (line === '') {
            if (dataLines.length > 0) {
              const parsed = this.parseEvent(eventName, dataLines.join('\n'));
              if (parsed) yield parsed;
            }
            eventName = 'message';
            dataLines = [];
          } else if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trimStart());
          }
        }
      }
      if (dataLines.length > 0) {
        const parsed = this.parseEvent(eventName, dataLines.join('\n'));
        if (parsed) yield parsed;
      }
    } finally {
      reader.releaseLock();
    }
  }

  private sendStream(body: string, signal: AbortSignal): Promise<Response> {
    const access = this.tokens.accessToken();
    return fetch('/api/hire/agent/stream', {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(access ? { Authorization: `Bearer ${access}` } : {}),
      },
      body,
    });
  }

  private async refresh(): Promise<boolean> {
    try {
      await firstValueFrom(this.auth.refreshOnce());
      return true;
    } catch {
      this.auth.forceSignOut();
      return false;
    }
  }

  private parseEvent(eventName: string, rawData: string): OpportunityAgentEvent | null {
    try {
      const payload = JSON.parse(rawData);
      if (eventName === 'status') {
        return { type: 'status', source: payload.source ?? 'AGENT', message: payload.message ?? '' };
      }
      if (eventName === 'job') {
        return { type: 'job', job: payload as JobOpening };
      }
      if (eventName === 'source_done') {
        return { type: 'source_done', source: payload.source ?? '', found: Number(payload.found ?? 0) };
      }
      if (eventName === 'done') {
        return {
          type: 'done',
          newlyFetched: Number(payload.newlyFetched ?? 0),
          sourceSummary: payload.sourceSummary ?? '',
          scannedAt: payload.scannedAt ?? '',
          message: payload.message ?? 'Scan complete',
        };
      }
      if (eventName === 'error') {
        return { type: 'error', message: payload.message ?? 'Stream error' };
      }
    } catch {
      return null;
    }
    return null;
  }

  apply(jobId: number): Observable<JobApplication> {
    return this.http.post<JobApplication>(`/api/hire/jobs/${jobId}/apply`, {});
  }

  applyAll(minMatchScore: number = 70): Observable<ApplyAllResult> {
    return this.http.post<ApplyAllResult>('/api/hire/apply-all', { minMatchScore });
  }

  listApplications(): Observable<JobApplication[]> {
    return this.http.get<JobApplication[]>('/api/hire/applications');
  }
}
