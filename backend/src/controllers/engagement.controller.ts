import { Request, Response, NextFunction } from 'express';
import { query } from '../db/pool.js';
import { isValidUuid } from '../utils/helpers.js';
import { isHrRole } from '../middleware/auth.js';
import { logAudit } from '../services/audit.service.js';

async function getEmployeeForUser(userId: string): Promise<{ id: string } | null> {
  const res = await query<{ id: string }>('SELECT id FROM employees WHERE user_id = $1 LIMIT 1', [
    userId,
  ]);
  return res.rows[0] || null;
}

export async function getSurveys(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = req.user!;
    const hrAccess = isHrRole(user.role);

    if (hrAccess) {
      const result = await query(
        `SELECT s.*,
                (SELECT COUNT(*)::int FROM pulse_survey_responses r WHERE r.survey_id = s.id) AS response_count,
                (
                  SELECT CASE WHEN COUNT(*) = 0 THEN NULL ELSE
                    ROUND(
                      (COUNT(*) FILTER (WHERE a.numeric_value >= 9)::numeric
                       - COUNT(*) FILTER (WHERE a.numeric_value <= 6)::numeric)
                      / COUNT(*)::numeric * 100
                    )
                  END
                  FROM pulse_survey_answers a
                  JOIN pulse_survey_questions q ON q.id = a.question_id AND q.question_type = 'nps'
                  WHERE q.survey_id = s.id
                ) AS enps_score
         FROM pulse_surveys s
         ORDER BY s.created_at DESC`
      );
      res.json({
        success: true,
        data: result.rows.map((r: any) => ({
          id: r.id,
          title: r.title,
          description: r.description,
          status: r.status,
          startsAt: r.starts_at,
          endsAt: r.ends_at,
          responseCount: r.response_count || 0,
          enpsScore: r.enps_score === null ? null : Number(r.enps_score),
          createdAt: r.created_at,
        })),
      });
      return;
    }

    const emp = await getEmployeeForUser(user.id);
    const result = await query(
      `SELECT s.*,
              ${emp ? '(SELECT 1 FROM pulse_survey_responses r WHERE r.survey_id = s.id AND r.employee_id = $1) IS NOT NULL' : 'FALSE'} AS has_responded
       FROM pulse_surveys s
       WHERE s.status = 'Active'
       ORDER BY s.created_at DESC`,
      emp ? [emp.id] : []
    );
    res.json({
      success: true,
      data: result.rows.map((r: any) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        status: r.status,
        startsAt: r.starts_at,
        endsAt: r.ends_at,
        hasResponded: Boolean(r.has_responded),
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function createSurvey(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { title, description, questions } = req.body as {
      title: string;
      description?: string;
      questions: Array<{ prompt: string; questionType: 'nps' | 'rating' | 'text' }>;
    };

    const inserted = await query<{ id: string }>(
      `INSERT INTO pulse_surveys (title, description, created_by) VALUES ($1, $2, $3) RETURNING id`,
      [title.trim(), description || '', req.user!.id]
    );
    const surveyId = inserted.rows[0].id;

    for (let i = 0; i < questions.length; i++) {
      await query(
        `INSERT INTO pulse_survey_questions (survey_id, prompt, question_type, sort_order)
         VALUES ($1, $2, $3, $4)`,
        [surveyId, questions[i].prompt.trim(), questions[i].questionType, i]
      );
    }

    await logAudit({
      req,
      action: 'SURVEY_CREATED',
      entityType: 'pulse_survey',
      entityId: surveyId,
      metadata: { title, questionCount: questions.length },
    });

    res.status(201).json({ success: true, data: { id: surveyId } });
  } catch (err) {
    next(err);
  }
}

export async function updateSurvey(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;
    if (!isValidUuid(id)) {
      res.status(400).json({ success: false, error: 'Invalid survey ID' });
      return;
    }
    const { status, startsAt, endsAt } = req.body as {
      status?: string;
      startsAt?: string | null;
      endsAt?: string | null;
    };

    await query(
      `UPDATE pulse_surveys
       SET status = COALESCE($1, status),
           starts_at = CASE WHEN $2::boolean THEN $3 ELSE starts_at END,
           ends_at = CASE WHEN $4::boolean THEN $5 ELSE ends_at END,
           updated_at = NOW()
       WHERE id = $6`,
      [
        status ?? null,
        Object.prototype.hasOwnProperty.call(req.body, 'startsAt'),
        startsAt ?? null,
        Object.prototype.hasOwnProperty.call(req.body, 'endsAt'),
        endsAt ?? null,
        id,
      ]
    );

    await logAudit({
      req,
      action: 'SURVEY_UPDATED',
      entityType: 'pulse_survey',
      entityId: id,
      metadata: { status },
    });

    res.json({ success: true, message: 'Survey updated.' });
  } catch (err) {
    next(err);
  }
}

export async function getSurveyQuestions(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;
    if (!isValidUuid(id)) {
      res.status(400).json({ success: false, error: 'Invalid survey ID' });
      return;
    }
    const result = await query(
      `SELECT id, prompt, question_type, sort_order FROM pulse_survey_questions
       WHERE survey_id = $1 ORDER BY sort_order ASC`,
      [id]
    );
    res.json({
      success: true,
      data: result.rows.map((r: any) => ({
        id: r.id,
        prompt: r.prompt,
        questionType: r.question_type,
        sortOrder: r.sort_order,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function submitSurveyResponse(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;
    if (!isValidUuid(id)) {
      res.status(400).json({ success: false, error: 'Invalid survey ID' });
      return;
    }

    const emp = await getEmployeeForUser(req.user!.id);
    if (!emp) {
      res.status(400).json({
        success: false,
        error: 'An employee profile is required to respond to surveys.',
      });
      return;
    }

    const { answers } = req.body as {
      answers: Array<{ questionId: string; numericValue?: number | null; textValue?: string | null }>;
    };

    const responseIns = await query<{ id: string }>(
      `INSERT INTO pulse_survey_responses (survey_id, employee_id) VALUES ($1, $2) RETURNING id`,
      [id, emp.id]
    );
    const responseId = responseIns.rows[0].id;

    for (const a of answers) {
      await query(
        `INSERT INTO pulse_survey_answers (response_id, question_id, numeric_value, text_value)
         VALUES ($1, $2, $3, $4)`,
        [responseId, a.questionId, a.numericValue ?? null, a.textValue ?? null]
      );
    }

    res.status(201).json({ success: true, message: 'Response submitted. Thank you!' });
  } catch (err: any) {
    if (err?.code === '23505') {
      res.status(409).json({ success: false, error: 'You already responded to this survey.' });
      return;
    }
    next(err);
  }
}

export async function getRecognitions(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await query(
      `SELECT r.*, f.first_name AS from_first_name, f.last_name AS from_last_name,
              t.first_name AS to_first_name, t.last_name AS to_last_name
       FROM recognitions r
       JOIN employees f ON f.id = r.from_employee_id
       JOIN employees t ON t.id = r.to_employee_id
       ORDER BY r.created_at DESC
       LIMIT 100`
    );
    res.json({
      success: true,
      data: result.rows.map((r: any) => ({
        id: r.id,
        fromEmployeeId: r.from_employee_id,
        fromName: `${r.from_first_name} ${r.from_last_name}`.trim(),
        toEmployeeId: r.to_employee_id,
        toName: `${r.to_first_name} ${r.to_last_name}`.trim(),
        category: r.category,
        message: r.message,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
}

export async function createRecognition(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const emp = await getEmployeeForUser(req.user!.id);
    if (!emp) {
      res.status(400).json({
        success: false,
        error: 'An employee profile is required to give recognition.',
      });
      return;
    }

    const { toEmployeeId, category, message } = req.body as {
      toEmployeeId: string;
      category: string;
      message: string;
    };

    if (toEmployeeId === emp.id) {
      res.status(400).json({ success: false, error: "You can't recognize yourself." });
      return;
    }

    const inserted = await query(
      `INSERT INTO recognitions (from_employee_id, to_employee_id, category, message)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [emp.id, toEmployeeId, category, message.trim()]
    );

    res.status(201).json({ success: true, data: inserted.rows[0] });
  } catch (err) {
    next(err);
  }
}
