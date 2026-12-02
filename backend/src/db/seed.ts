import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { pool, query, checkDbConnection } from './pool.js';

/**
 * Idempotent demo-data seed: fills out the org with a realistic multi-employee
 * structure (departments, managers, user accounts per role, leave balances,
 * sample leave requests, compensation profiles) so org-wide HR views have more
 * than the single bootstrap employee to show. Safe to run more than once.
 */

type UserRole = 'Admin' | 'HRManager' | 'HiringManager' | 'Employee';

interface SeedPerson {
  firstName: string;
  lastName: string;
  workEmail: string;
  jobTitle: string;
  department: string;
  accountRole: UserRole;
  managerKey?: string;
  linkExistingUserEmail?: string;
}

const DEPARTMENTS: Array<{ name: string; code: string; description: string }> = [
  { name: 'Executive', code: 'EXEC', description: 'Company leadership' },
  { name: 'Engineering', code: 'ENG', description: 'Product engineering' },
  { name: 'Sales', code: 'SALES', description: 'Revenue and customer acquisition' },
  { name: 'Product', code: 'PROD', description: 'Product management and design' },
];

const PEOPLE: SeedPerson[] = [
  {
    firstName: 'Roger',
    lastName: 'Hodali',
    workEmail: 'roger.hodali@hoobehr.com',
    jobTitle: 'Chief Executive Officer',
    department: 'Executive',
    accountRole: 'Admin',
    linkExistingUserEmail: 'hodaliroger1@gmail.com',
  },
  {
    firstName: 'Marcus',
    lastName: 'Chen',
    workEmail: 'marcus.chen@hoobehr.com',
    jobTitle: 'Engineering Manager',
    department: 'Engineering',
    accountRole: 'HiringManager',
    managerKey: 'roger.hodali@hoobehr.com',
  },
  {
    firstName: 'Elena',
    lastName: 'Rodriguez',
    workEmail: 'elena.rodriguez@hoobehr.com',
    jobTitle: 'Software Engineer',
    department: 'Engineering',
    accountRole: 'Employee',
    managerKey: 'marcus.chen@hoobehr.com',
  },
  {
    firstName: 'Priya',
    lastName: 'Nair',
    workEmail: 'priya.nair@hoobehr.com',
    jobTitle: 'Sales Manager',
    department: 'Sales',
    accountRole: 'HiringManager',
    managerKey: 'roger.hodali@hoobehr.com',
  },
  {
    firstName: 'Daniel',
    lastName: 'Osei',
    workEmail: 'daniel.osei@hoobehr.com',
    jobTitle: 'Sales Executive',
    department: 'Sales',
    accountRole: 'Employee',
    managerKey: 'priya.nair@hoobehr.com',
  },
  {
    firstName: 'Fatima',
    lastName: 'Al-Sayed',
    workEmail: 'fatima.alsayed@hoobehr.com',
    jobTitle: 'Product Manager',
    department: 'Product',
    accountRole: 'HiringManager',
    managerKey: 'roger.hodali@hoobehr.com',
  },
  {
    firstName: 'Liam',
    lastName: "O'Connor",
    workEmail: 'liam.oconnor@hoobehr.com',
    jobTitle: 'Product Designer',
    department: 'Product',
    accountRole: 'Employee',
    managerKey: 'fatima.alsayed@hoobehr.com',
  },
];

function genPassword(): string {
  return `Hoobe-${crypto.randomBytes(4).toString('hex')}`;
}

async function ensureDepartment(name: string, code: string, description: string): Promise<string> {
  const existing = await query<{ id: string }>('SELECT id FROM departments WHERE name = $1', [name]);
  if (existing.rows.length > 0) return existing.rows[0].id;
  const inserted = await query<{ id: string }>(
    `INSERT INTO departments (name, code, description) VALUES ($1, $2, $3) RETURNING id`,
    [name, code, description]
  );
  return inserted.rows[0].id;
}

async function ensureLeaveBalances(employeeId: string, year: number): Promise<void> {
  await query(
    `INSERT INTO leave_balances (employee_id, leave_type_id, year, allocated_days)
     SELECT $1, lt.id, $2, lt.annual_allowance_days
     FROM leave_types lt
     WHERE lt.is_active = TRUE
     ON CONFLICT (employee_id, leave_type_id, year) DO NOTHING`,
    [employeeId, year]
  );
}

async function main() {
  await checkDbConnection();
  const year = new Date().getFullYear();

  const deptIds = new Map<string, string>();
  for (const d of DEPARTMENTS) {
    deptIds.set(d.name, await ensureDepartment(d.name, d.code, d.description));
  }

  // employee_code sequencing, same convention as employees.controller.ts
  const countRes = await query<{ count: string }>('SELECT COUNT(*)::text AS count FROM employees');
  let nextSeq = Number(countRes.rows[0]?.count || 0) + 1;
  async function nextEmployeeCode(): Promise<string> {
    for (let i = 0; i < 200; i++) {
      const code = `EMP-${String(nextSeq).padStart(4, '0')}`;
      nextSeq += 1;
      const exists = await query('SELECT 1 FROM employees WHERE employee_code = $1', [code]);
      if (exists.rows.length === 0) return code;
    }
    throw new Error('Could not allocate employee code');
  }

  const employeeIdByKey = new Map<string, string>();
  const credentials: Array<{ email: string; password: string; role: string }> = [];

  for (const person of PEOPLE) {
    const existingEmp = await query<{ id: string }>(
      'SELECT id FROM employees WHERE work_email = $1',
      [person.workEmail]
    );
    if (existingEmp.rows.length > 0) {
      employeeIdByKey.set(person.workEmail, existingEmp.rows[0].id);
      continue;
    }

    let userId: string | null = null;
    if (person.linkExistingUserEmail) {
      const u = await query<{ id: string; role: string }>(
        'SELECT id, role FROM users WHERE email = $1',
        [person.linkExistingUserEmail]
      );
      if (u.rows.length > 0) {
        userId = u.rows[0].id;
      }
    }
    if (!userId) {
      const existingUser = await query<{ id: string }>('SELECT id FROM users WHERE email = $1', [
        person.workEmail,
      ]);
      if (existingUser.rows.length > 0) {
        userId = existingUser.rows[0].id;
      } else {
        const password = genPassword();
        const passwordHash = await bcrypt.hash(password, 12);
        const insUser = await query<{ id: string }>(
          `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id`,
          [`${person.firstName} ${person.lastName}`, person.workEmail, passwordHash, person.accountRole]
        );
        userId = insUser.rows[0].id;
        credentials.push({ email: person.workEmail, password, role: person.accountRole });
      }
    }

    const managerId = person.managerKey ? employeeIdByKey.get(person.managerKey) || null : null;
    const employeeCode = await nextEmployeeCode();

    const inserted = await query<{ id: string }>(
      `INSERT INTO employees (
         user_id, employee_code, first_name, last_name, work_email, department_id,
         job_title, manager_id, employment_type, work_mode, status, hire_date
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Full-Time','On-Site','Active', CURRENT_DATE - INTERVAL '90 days')
       RETURNING id`,
      [
        userId,
        employeeCode,
        person.firstName,
        person.lastName,
        person.workEmail,
        deptIds.get(person.department) || null,
        person.jobTitle,
        managerId,
      ]
    );
    const employeeId = inserted.rows[0].id;
    employeeIdByKey.set(person.workEmail, employeeId);

    await ensureLeaveBalances(employeeId, year);

    await query(
      `INSERT INTO compensation_profiles (employee_id, base_salary, currency, pay_frequency, effective_from)
       VALUES ($1, $2, 'USD', 'Monthly', CURRENT_DATE - INTERVAL '90 days')
       ON CONFLICT DO NOTHING`,
      [employeeId, 4500 + Math.round(Math.random() * 4000)]
    );
  }

  // Link Roger's department headship + a couple of sample leave requests for realism
  const execDeptId = deptIds.get('Executive');
  const rogerId = employeeIdByKey.get('roger.hodali@hoobehr.com');
  if (execDeptId && rogerId) {
    await query(
      `UPDATE departments SET head_user_id = (SELECT user_id FROM employees WHERE id = $1) WHERE id = $2`,
      [rogerId, execDeptId]
    );
  }

  const annualLeaveType = await query<{ id: string }>(
    `SELECT id FROM leave_types WHERE code = 'ANN' LIMIT 1`
  );
  const elenaId = employeeIdByKey.get('elena.rodriguez@hoobehr.com');
  const danielId = employeeIdByKey.get('daniel.osei@hoobehr.com');
  if (annualLeaveType.rows.length > 0 && elenaId && danielId) {
    const leaveTypeId = annualLeaveType.rows[0].id;
    const existingReqs = await query('SELECT 1 FROM leave_requests WHERE employee_id = ANY($1)', [
      [elenaId, danielId],
    ]);
    if (existingReqs.rowCount === 0) {
      await query(
        `INSERT INTO leave_requests (employee_id, leave_type_id, start_date, end_date, total_days, reason, status)
         VALUES
           ($1, $2, CURRENT_DATE + INTERVAL '10 days', CURRENT_DATE + INTERVAL '12 days', 3, 'Family trip', 'Pending'),
           ($3, $2, CURRENT_DATE + INTERVAL '20 days', CURRENT_DATE + INTERVAL '20 days', 1, 'Personal errand', 'Approved')`,
        [elenaId, leaveTypeId, danielId]
      );
      await query(`UPDATE leave_balances SET pending_days = pending_days + 3 WHERE employee_id = $1`, [
        elenaId,
      ]);
      await query(`UPDATE leave_balances SET used_days = used_days + 1 WHERE employee_id = $1`, [
        danielId,
      ]);
    }
  }

  console.log(`Seed complete. Employees now in DB: ${nextSeq - 1}.`);
  if (credentials.length > 0) {
    console.log('New test accounts created (share only with the person running this):');
    for (const c of credentials) {
      console.log(`  ${c.role.padEnd(13)} ${c.email}  password: ${c.password}`);
    }
  } else {
    console.log('No new user accounts were created (all seed employees already existed).');
  }
}

main()
  .then(() => pool.end())
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
