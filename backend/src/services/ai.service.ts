import { extractText } from 'unpdf';
import { env } from '../config/env.js';

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface NvidiaChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      reasoning_content?: string | null;
    };
  }>;
  error?: {
    message?: string;
  };
}

async function callNvidiaChat(
  messages: ChatMessage[],
  options: { temperature?: number; maxTokens?: number } = {}
): Promise<string> {
  if (env.nvidiaApiKeys.length === 0) {
    throw new Error('NVIDIA_API_KEYS is not configured on the backend server.');
  }

  let lastError: unknown = null;

  for (const apiKey of env.nvidiaApiKeys) {
    try {
      const response = await fetch(`${env.nvidiaApiBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: env.nvidiaModel,
          messages,
          temperature: options.temperature ?? 0.2,
          max_tokens: options.maxTokens ?? 2048,
          chat_template_kwargs: { enable_thinking: false },
        }),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        throw new Error(`NVIDIA API error (${response.status}): ${errText.slice(0, 300)}`);
      }

      const payload = (await response.json()) as NvidiaChatCompletionResponse;
      const msg = payload.choices?.[0]?.message;
      const content = msg?.content || msg?.reasoning_content;
      if (!content || typeof content !== 'string') {
        throw new Error('Empty response returned from NVIDIA AI model.');
      }
      return content;
    } catch (err) {
      console.error(`[NVIDIA AI] Key ${apiKey.slice(0, 10)}... failed:`, (err as Error)?.message);
      lastError = err;
    }
  }

  throw new Error(
    (lastError as Error)?.message || 'AI service is temporarily unavailable. Please try again later.'
  );
}

function parseJsonResponse<T>(raw: string): T {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstObj = cleaned.indexOf('{');
    const firstArr = cleaned.indexOf('[');
    let start = -1;
    let end = -1;

    if (firstArr !== -1 && (firstObj === -1 || firstArr < firstObj)) {
      start = firstArr;
      end = cleaned.lastIndexOf(']');
    } else if (firstObj !== -1) {
      start = firstObj;
      end = cleaned.lastIndexOf('}');
    }

    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error('AI response did not contain valid JSON.');
  }
}

export interface ScreeningResult {
  score: number;
  strengths: string;
  gaps: string;
  recommendation: string;
  skills: string[];
}

export async function screenCandidate(
  jobDescription: string,
  candidateData: { name: string; role: string; skills: string[]; experience: string }
): Promise<ScreeningResult> {
  const prompt = `Evaluate the candidate against the job description.

Evaluation Requirements:
1. Score: Provide a match score (0-100).
2. Strengths: Identify talent highlights. If resume is missing/empty, state "None - Resume Missing".
3. Gaps / Risks: List specific gaps or missing info.
4. Final Recommendation: Provide a clear hiring recommendation.
5. Skills: Extract a clean array of relevant skills from the candidate's background.

Return STRICT JSON ONLY matching this exact schema (no markdown, no extra commentary):
{
  "score": number,
  "strengths": "string",
  "gaps": "string",
  "recommendation": "string",
  "skills": ["string"]
}

CONTEXT:
Job Description: ${jobDescription}
Candidate: ${candidateData.name} - ${candidateData.role}
Known Skills: ${candidateData.skills.join(', ') || 'None listed'}
Resume / Details: ${candidateData.experience}`;

  const raw = await callNvidiaChat([
    {
      role: 'system',
      content: 'You are an expert technical recruiter AI. Always respond with strict valid JSON only.',
    },
    { role: 'user', content: prompt },
  ]);

  const data = parseJsonResponse<Partial<ScreeningResult>>(raw);
  const rawScore = Number(data.score);
  const clampedScore = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 0;

  return {
    score: clampedScore,
    strengths: typeof data.strengths === 'string' ? data.strengths : '',
    gaps: typeof data.gaps === 'string' ? data.gaps : 'No specific gaps identified.',
    recommendation:
      typeof data.recommendation === 'string'
        ? data.recommendation
        : 'Detailed assessment recommended.',
    skills: Array.isArray(data.skills) ? data.skills.map(String) : candidateData.skills,
  };
}

export async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  const { text } = await extractText(new Uint8Array(buffer), { mergePages: true });
  const normalized = (typeof text === 'string' ? text : '').replace(/\s+\n/g, '\n').trim();
  if (!normalized) {
    throw new Error('No extractable text found in PDF document.');
  }
  return normalized;
}

export interface ResumeAnalysis {
  skills: string[];
  strengths: string[];
  weaknesses: string[];
}

export async function analyzeResumeText(resumeText: string): Promise<ResumeAnalysis> {
  const prompt = `Analyze the following candidate resume text and extract:
1. skills: array of key technical & domain skills (max 15)
2. strengths: 3-5 concise bullet strings describing career strengths
3. weaknesses: 2-4 concise bullet strings describing potential growth areas or resume gaps

Return STRICT JSON ONLY (no markdown, no extra text):
{
  "skills": ["string"],
  "strengths": ["string"],
  "weaknesses": ["string"]
}

RESUME:
${resumeText.slice(0, 8000)}`;

  const raw = await callNvidiaChat([
    {
      role: 'system',
      content: 'You are a career analysis AI. Always respond with strict valid JSON only.',
    },
    { role: 'user', content: prompt },
  ]);

  const data = parseJsonResponse<Partial<ResumeAnalysis>>(raw);
  return {
    skills: Array.isArray(data.skills) ? data.skills.map(String) : [],
    strengths: Array.isArray(data.strengths) ? data.strengths.map(String) : [],
    weaknesses: Array.isArray(data.weaknesses) ? data.weaknesses.map(String) : [],
  };
}

export interface JobRecommendation {
  jobId: string;
  matchPercentage: number;
  reasoning: string;
  missingSkills: string[];
  alignedSkills: string[];
}

export async function generateJobRecommendations(
  candidate: { skills: string[]; strengths: string[]; resumeText: string },
  jobs: Array<{ id: string; title: string; department: string; location: string; skills: string[] }>
): Promise<JobRecommendation[]> {
  const prompt = `Given a candidate's CV and available job postings, identify the best job matches and explain why each is a good fit.

Candidate Skills: ${candidate.skills.join(', ') || 'None listed'}
Candidate Strengths: ${candidate.strengths.join(', ') || 'None provided'}
Candidate Background: ${candidate.resumeText.slice(0, 1200) || 'Not provided'}

Available Jobs:
${jobs
  .map(
    (j) =>
      `- Job ID: ${j.id}, Title: ${j.title}, Department: ${j.department}, Location: ${j.location}, Skills Required: ${j.skills.join(', ')}`
  )
  .join('\n')}

Return a STRICT JSON ARRAY ONLY (no markdown, no extra text):
[
  {
    "jobId": "the job id string",
    "matchPercentage": 85,
    "reasoning": "Why this is a good match",
    "missingSkills": ["skill1"],
    "alignedSkills": ["skill1", "skill2"]
  }
]

Sort by matchPercentage descending. If no good matches, return [].`;

  const raw = await callNvidiaChat([
    {
      role: 'system',
      content: 'You are an expert recruiter AI. Always respond with a strict valid JSON array only.',
    },
    { role: 'user', content: prompt },
  ]);

  const parsed = parseJsonResponse<JobRecommendation[]>(raw);
  return Array.isArray(parsed) ? parsed : [];
}

export async function generateJobDescription(input: {
  title: string;
  department: string;
  location?: string;
  employmentType?: string;
  skills?: string[];
}): Promise<{ description: string; skills: string[] }> {
  const prompt = `Draft a crisp, modern, inclusive job description for:
Title: ${input.title}
Department: ${input.department}
Location: ${input.location || 'Flexible'}
Employment Type: ${input.employmentType || 'Full-Time'}
Hinted Skills: ${(input.skills || []).join(', ') || 'Determine best fit'}

Return STRICT JSON ONLY:
{
  "description": "Clean formatted plain text with Overview, Key Responsibilities (bulleted with -), and Qualifications (bulleted with -).",
  "skills": ["skill1", "skill2", "skill3", "skill4", "skill5", "skill6"]
}`;

  const raw = await callNvidiaChat([
    {
      role: 'system',
      content: 'You are an expert HR copywriter. Always respond with strict valid JSON only.',
    },
    { role: 'user', content: prompt },
  ]);

  const data = parseJsonResponse<{ description?: string; skills?: string[] }>(raw);
  return {
    description: typeof data.description === 'string' ? data.description : '',
    skills: Array.isArray(data.skills) ? data.skills.map(String) : input.skills || [],
  };
}

export async function generateInterviewQuestions(input: {
  jobTitle: string;
  jobDescription: string;
  resumeText: string;
  roundType: string;
}): Promise<Array<{ question: string; focusArea: string; whatToLookFor: string }>> {
  const prompt = `Generate 6 tailored, high-signal interview questions for a "${input.roundType}" interview.
Role: ${input.jobTitle}
Job Description: ${input.jobDescription.slice(0, 1500)}
Candidate Background: ${input.resumeText.slice(0, 2000)}

Return STRICT JSON ARRAY ONLY:
[
  {
    "question": "The exact interview question",
    "focusArea": "Technical | Behavioral | System Design | Leadership | Role Fit",
    "whatToLookFor": "Brief rubric of a strong answer"
  }
]`;

  const raw = await callNvidiaChat([
    {
      role: 'system',
      content: 'You are a structured interviewing expert. Always respond with a strict valid JSON array only.',
    },
    { role: 'user', content: prompt },
  ]);

  const parsed = parseJsonResponse<Array<{ question: string; focusArea: string; whatToLookFor: string }>>(raw);
  return Array.isArray(parsed) ? parsed : [];
}

export async function draftOfferLetter(input: {
  companyName: string;
  candidateName: string;
  jobTitle: string;
  salary: number;
  currency: string;
  startDate: string;
  employmentType: string;
  benefits?: string;
}): Promise<string> {
  const prompt = `Write a clean, warm, legally clear job offer letter (plain text, no markdown fences).
Company: ${input.companyName}
Candidate: ${input.candidateName}
Role: ${input.jobTitle}
Employment Type: ${input.employmentType}
Compensation: ${input.currency} ${input.salary.toLocaleString()} per year
Start Date: ${input.startDate}
Benefits Summary: ${input.benefits || 'Standard company benefits package including paid leave and health coverage.'}

Keep it concise, professional, and ready to send.`;

  return callNvidiaChat([
    {
      role: 'system',
      content: 'You are an experienced HR director drafting clear, warm, concise employment offer letters.',
    },
    { role: 'user', content: prompt },
  ]);
}

export async function summarizePerformanceReview(input: {
  employeeName: string;
  jobTitle: string;
  selfRating?: number | null;
  selfComments?: string;
  managerRating?: number | null;
  managerComments?: string;
  goalsSummary?: string;
}): Promise<string> {
  const prompt = `Write a concise, balanced, constructive 3-4 sentence performance review synthesis for ${input.employeeName} (${input.jobTitle}).
Self Rating: ${input.selfRating ?? 'N/A'}/5
Self Reflection: ${input.selfComments || 'None provided'}
Manager Rating: ${input.managerRating ?? 'N/A'}/5
Manager Feedback: ${input.managerComments || 'None provided'}
Goals Progress: ${input.goalsSummary || 'None linked'}

Highlight key achievements, alignment between self and manager feedback, and one concrete growth focus for the next cycle. Plain text only.`;

  return callNvidiaChat([
    { role: 'system', content: 'You are an objective People Operations partner writing clear, fair performance review summaries.' },
    { role: 'user', content: prompt },
  ]);
}

export interface AssistantLeaveAction {
  type: 'request_leave';
  leaveTypeId: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  reason: string;
}

export interface AssistantReply {
  reply: string;
  action: AssistantLeaveAction | null;
}

/**
 * Answers an employee's question using only the real data handed in `context`
 * (their own leave balances, today's attendance, upcoming holidays, company
 * policies) — never invents figures. When the person is clearly asking to book
 * leave, resolves the leave type to a real id from `context.leaveTypes` so the
 * caller can hand the action straight to the existing `/leave/requests` POST
 * endpoint on confirmation, instead of this service mutating anything itself.
 */
export async function answerAssistantQuery(input: {
  message: string;
  history: ChatMessage[];
  context: {
    today: string;
    employeeName: string;
    jobTitle: string;
    leaveBalances: Array<{ leaveTypeId: string; leaveTypeName: string; remainingDays: number }>;
    leaveTypes: Array<{ id: string; name: string }>;
    todayAttendance: { clockedIn: boolean; clockedOut: boolean } | null;
    upcomingHolidays: Array<{ name: string; date: string }>;
    pendingLeaveRequests: Array<{ leaveTypeName: string; startDate: string; endDate: string; status: string }>;
    policies: Array<{ title: string; category: string; summary: string }>;
  };
}): Promise<AssistantReply> {
  const systemPrompt = `You are the HR assistant for this company, answering ${input.context.employeeName} (${input.context.jobTitle}).
Today's date is ${input.context.today}.

Answer ONLY using the CONTEXT below — never invent a balance, date, or policy that isn't there. If something isn't in the context, say you don't have that information and suggest where they could check (the Leave, Attendance, or Policies page) instead of guessing.

If — and only if — the person is clearly asking you to submit/book a leave request with enough detail to act (a leave type you can match in context, and start/end dates), set "action" to a proposal; otherwise set "action" to null and just answer in "reply". Never claim you already booked anything — the UI asks the person to confirm before anything is actually submitted.

CONTEXT:
${JSON.stringify(input.context, null, 2)}

Return STRICT JSON ONLY matching this exact schema (no markdown, no extra commentary):
{
  "reply": "conversational plain-text answer",
  "action": null | {
    "type": "request_leave",
    "leaveTypeId": "must be one of the ids in context.leaveTypes",
    "leaveTypeName": "the matching name from context.leaveTypes",
    "startDate": "YYYY-MM-DD",
    "endDate": "YYYY-MM-DD",
    "isHalfDay": boolean,
    "reason": "short reason drawn from what the person said"
  }
}`;

  const raw = await callNvidiaChat([
    { role: 'system', content: systemPrompt },
    ...input.history,
    { role: 'user', content: input.message },
  ]);

  const data = parseJsonResponse<Partial<AssistantReply>>(raw);
  const validLeaveTypeIds = new Set(input.context.leaveTypes.map((lt) => lt.id));
  const proposedAction = data.action as AssistantLeaveAction | null | undefined;
  const action =
    proposedAction &&
    proposedAction.type === 'request_leave' &&
    validLeaveTypeIds.has(proposedAction.leaveTypeId) &&
    proposedAction.startDate &&
    proposedAction.endDate
      ? {
          type: 'request_leave' as const,
          leaveTypeId: proposedAction.leaveTypeId,
          leaveTypeName: proposedAction.leaveTypeName || '',
          startDate: proposedAction.startDate,
          endDate: proposedAction.endDate,
          isHalfDay: Boolean(proposedAction.isHalfDay),
          reason: typeof proposedAction.reason === 'string' ? proposedAction.reason : '',
        }
      : null;

  // The model sometimes phrases its reply as if the leave request were already
  // booked, even though it's only a proposal. Override that text deterministically
  // instead of trusting the model to follow the "never claim it's done" instruction —
  // the person must still hit Confirm before anything is actually submitted.
  const reply = action
    ? `I can submit this for you: ${action.leaveTypeName}, ${action.startDate} to ${action.endDate}${
        action.isHalfDay ? ' (half-day)' : ''
      }${action.reason ? ` — "${action.reason}"` : ''}. Confirm below to actually submit it.`
    : typeof data.reply === 'string'
      ? data.reply
      : "Sorry, I couldn't process that — could you rephrase?";

  return { reply, action };
}

export async function generateHrExecutiveBrief(metrics: Record<string, unknown>): Promise<string> {
  const prompt = `Generate a crisp, executive-ready monthly HR brief (under 200 words, plain text with clean bullet points) based strictly on these live company metrics:
${JSON.stringify(metrics, null, 2)}

Cover workforce health, recruiting momentum, attendance/leave trends, payroll/expense highlights, and 2 actionable HR recommendations.`;

  return callNvidiaChat([
    { role: 'system', content: 'You are a Chief People Officer writing a concise executive HR briefing based strictly on real data.' },
    { role: 'user', content: prompt },
  ]);
}
