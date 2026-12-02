import { Request, Response, NextFunction } from 'express';
import { query } from '../db/pool.js';
import {
  generateJobRecommendations,
  generateJobDescription,
  generateInterviewQuestions,
  draftOfferLetter,
  answerAssistantQuery,
} from '../services/ai.service.js';

export async function getRecommendations(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userRes = await query<{
      resume_text: string | null;
      skills: string[];
      ai_strengths: string[];
    }>('SELECT resume_text, skills, ai_strengths FROM users WHERE id = $1', [req.user!.id]);

    const user = userRes.rows[0];
    if (!user || !user.resume_text) {
      res.status(400).json({
        success: false,
        error: 'No CV found. Please upload your resume first.',
      });
      return;
    }

    const jobsRes = await query<{
      id: string;
      title: string;
      department: string;
      location: string;
      description: string;
      skills: string[];
    }>(`SELECT id, title, department, location, description, skills FROM jobs WHERE status = 'Active'`);

    if (jobsRes.rows.length === 0) {
      res.json({
        success: true,
        recommendations: [],
        message: 'No active jobs available at this time.',
      });
      return;
    }

    const recommendations = await generateJobRecommendations(
      {
        skills: user.skills || [],
        strengths: user.ai_strengths || [],
        resumeText: user.resume_text,
      },
      jobsRes.rows
    );

    const jobMap = new Map(jobsRes.rows.map((j) => [j.id, j]));
    const enriched = recommendations
      .filter((rec) => jobMap.has(rec.jobId))
      .map((rec) => {
        const job = jobMap.get(rec.jobId)!;
        return {
          ...rec,
          job: {
            id: job.id,
            _id: job.id,
            title: job.title,
            department: job.department,
            location: job.location,
            description: job.description,
            skills: job.skills,
          },
        };
      });

    res.json({ success: true, recommendations: enriched });
  } catch (err) {
    const msg = (err as Error)?.message || '';
    if (msg.includes('429') || msg.toLowerCase().includes('quota')) {
      res.status(429).json({
        success: false,
        error: 'API quota exceeded. Please try again in a few moments.',
      });
      return;
    }
    next(err);
  }
}

export async function aiGenerateJd(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { title, department, location, employmentType, skills } = req.body;
    const result = await generateJobDescription({
      title,
      department,
      location,
      employmentType,
      skills,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function aiInterviewQuestions(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { jobTitle, jobDescription, resumeText, roundType } = req.body;
    const questions = await generateInterviewQuestions({
      jobTitle,
      jobDescription: jobDescription || '',
      resumeText: resumeText || '',
      roundType: roundType || 'Technical & Role Fit',
    });
    res.json({ success: true, data: questions });
  } catch (err) {
    next(err);
  }
}

export async function aiAssistant(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { message, history } = req.body as {
      message: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    };

    const empRes = await query<{
      id: string;
      first_name: string;
      last_name: string;
      job_title: string;
    }>('SELECT id, first_name, last_name, job_title FROM employees WHERE user_id = $1 LIMIT 1', [
      req.user!.id,
    ]);
    const emp = empRes.rows[0];
    if (!emp) {
      res.json({
        success: true,
        data: {
          reply:
            "I can't find an employee profile linked to your account yet, so I don't have any personal data to answer from. Ask HR to link your profile, or try a general policy question.",
          action: null,
        },
      });
      return;
    }

    const year = new Date().getFullYear();
    const [balancesRes, attendanceRes, holidaysRes, pendingRes, policiesRes] = await Promise.all([
      query<{ id: string; name: string; allocated_days: string; carried_over_days: string; used_days: string; pending_days: string }>(
        `SELECT lt.id, lt.name, lb.allocated_days, lb.carried_over_days, lb.used_days, lb.pending_days
         FROM leave_balances lb JOIN leave_types lt ON lt.id = lb.leave_type_id
         WHERE lb.employee_id = $1 AND lb.year = $2`,
        [emp.id, year]
      ),
      query<{ clock_in: string | null; clock_out: string | null }>(
        `SELECT clock_in, clock_out FROM attendance_logs WHERE employee_id = $1 AND work_date = CURRENT_DATE`,
        [emp.id]
      ),
      query<{ name: string; holiday_date: string }>(
        `SELECT name, holiday_date::text FROM company_holidays WHERE holiday_date >= CURRENT_DATE ORDER BY holiday_date ASC LIMIT 5`
      ),
      query<{ leave_type_name: string; start_date: string; end_date: string; status: string }>(
        `SELECT lt.name AS leave_type_name, lr.start_date::text, lr.end_date::text, lr.status
         FROM leave_requests lr JOIN leave_types lt ON lt.id = lr.leave_type_id
         WHERE lr.employee_id = $1 AND lr.status IN ('Pending', 'Approved')
         ORDER BY lr.start_date ASC LIMIT 5`,
        [emp.id]
      ),
      query<{ title: string; category: string; content_markdown: string }>(
        `SELECT title, category, content_markdown FROM company_policies ORDER BY published_at DESC LIMIT 15`
      ),
    ]);

    const leaveTypes = balancesRes.rows.map((r) => ({ id: r.id, name: r.name }));
    const leaveBalances = balancesRes.rows.map((r) => ({
      leaveTypeId: r.id,
      leaveTypeName: r.name,
      remainingDays:
        Number(r.allocated_days) + Number(r.carried_over_days) - Number(r.used_days) - Number(r.pending_days),
    }));

    const result = await answerAssistantQuery({
      message,
      history: (history || []).slice(-8).map((h) => ({ role: h.role, content: h.content })),
      context: {
        today: new Date().toISOString().slice(0, 10),
        employeeName: `${emp.first_name} ${emp.last_name}`.trim(),
        jobTitle: emp.job_title,
        leaveBalances,
        leaveTypes,
        todayAttendance: attendanceRes.rows[0]
          ? { clockedIn: Boolean(attendanceRes.rows[0].clock_in), clockedOut: Boolean(attendanceRes.rows[0].clock_out) }
          : null,
        upcomingHolidays: holidaysRes.rows.map((h) => ({ name: h.name, date: h.holiday_date.slice(0, 10) })),
        pendingLeaveRequests: pendingRes.rows.map((p) => ({
          leaveTypeName: p.leave_type_name,
          startDate: p.start_date.slice(0, 10),
          endDate: p.end_date.slice(0, 10),
          status: p.status,
        })),
        policies: policiesRes.rows.map((p) => ({
          title: p.title,
          category: p.category,
          summary: p.content_markdown.slice(0, 500),
        })),
      },
    });

    res.json({ success: true, data: result });
  } catch (err) {
    const msg = (err as Error)?.message || '';
    if (msg.includes('429') || msg.toLowerCase().includes('quota')) {
      res.status(429).json({ success: false, error: 'API quota exceeded. Please try again in a few moments.' });
      return;
    }
    next(err);
  }
}

export async function aiDraftOffer(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { candidateName, jobTitle, salary, currency, startDate, employmentType, benefits } =
      req.body;
    const compRes = await query<{ company_name: string }>(
      'SELECT company_name FROM company_settings ORDER BY created_at ASC LIMIT 1'
    );
    const companyName = compRes.rows[0]?.company_name || 'Hoobe HR';
    const letter = await draftOfferLetter({
      companyName,
      candidateName,
      jobTitle,
      salary: Number(salary),
      currency: currency || 'USD',
      startDate,
      employmentType: employmentType || 'Full-Time',
      benefits,
    });
    res.json({ success: true, data: { offerLetterText: letter } });
  } catch (err) {
    next(err);
  }
}
