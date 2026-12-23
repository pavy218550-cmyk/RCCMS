// RCCMS AI assistant — Claude (Opus 5.5) answers questions about the company in Khmer or English,
// streaming its reply over Server-Sent Events. It can only READ, through a few tools, and each
// tool is offered only when the signed-in user's role may see that data (same rules as the pages).
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { query, one } from '../db.js';
import { can } from '../lib/permissions.js';
import { todayKH } from '../lib/util.js';

const r = Router();
const MODEL = 'claude-opus-5-5';
const MAX_TOOL_ROUNDS = 6;

// Credentials come from the environment (ANTHROPIC_API_KEY on Render). Created lazily so a server
// without a key still boots; /status then reports the assistant as off.
let client = null;
const configured = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
const getClient = () => (client ||= new Anthropic());

r.get('/status', (req, res) => res.json({ enabled: configured(), model: MODEL }));

// ---- read-only tools ---------------------------------------------------------------------------
const Empty = z.object({}).strict();
const ProjectsInput = z.object({
  status: z.string().max(30).optional(),
  limit: z.number().int().min(1).max(50).optional(),
}).strict();

const TOOLS = [
  {
    perm: (role) => can(role, 'dashboard', 'view'),
    def: {
      name: 'company_overview',
      description: 'Company-wide counts right now: employees (total/active/new this month), vehicles by status and how many are due for service, projects (active/total), and today\'s attendance (present/absent/leave/late/not recorded). Use for any "how many…" or "today" question about the company.',
      input_schema: { type: 'object', properties: {}, additionalProperties: false },
    },
    schema: Empty,
    run: async () => {
      const today = todayKH();
      const [emp, veh, prj, att] = await Promise.all([
        one(`SELECT COUNT(*) total, COUNT(CASE WHEN status='ACTIVE' THEN 1 END) active,
                    COUNT(CASE WHEN status='ACTIVE' AND join_date >= TRUNC(SYSDATE,'MM') THEN 1 END) new_this_month FROM employees`),
        one(`SELECT COUNT(CASE WHEN status <> 'RETIRED' THEN 1 END) total, COUNT(CASE WHEN status='AVAILABLE' THEN 1 END) available,
                    COUNT(CASE WHEN status='IN_USE' THEN 1 END) in_use, COUNT(CASE WHEN status='MAINTENANCE' THEN 1 END) maintenance,
                    COUNT(CASE WHEN status <> 'RETIRED' AND engine_hours - last_service_hours >= service_interval_hours * 0.9 THEN 1 END) service_due
               FROM vehicles`),
        one(`SELECT COUNT(CASE WHEN status='ACTIVE' THEN 1 END) active, COUNT(*) total FROM projects`),
        one(`SELECT COUNT(CASE WHEN status='PRESENT' THEN 1 END) present, COUNT(CASE WHEN status='ABSENT' THEN 1 END) absent,
                    COUNT(CASE WHEN status='LEAVE' THEN 1 END) leave, COUNT(CASE WHEN is_late='Y' THEN 1 END) late, COUNT(*) recorded
               FROM attendance WHERE work_date = TO_DATE(:d,'YYYY-MM-DD')`, { d: today }),
      ]);
      return { today, employees: emp, vehicles: veh, projects: prj, attendance_today: att };
    },
  },
  {
    perm: (role) => can(role, 'projects', 'view'),
    def: {
      name: 'list_projects',
      description: 'List road-construction projects with code, name (English and Khmer), status, progress % and province. Optionally filter by status (e.g. ACTIVE, COMPLETED, ON_HOLD, PLANNING).',
      input_schema: {
        type: 'object',
        properties: {
          status: { type: 'string', description: 'Exact project status to filter by, upper case' },
          limit: { type: 'integer', description: 'Max rows, 1-50 (default 20)' },
        },
        additionalProperties: false,
      },
    },
    schema: ProjectsInput,
    run: async ({ status, limit }) => {
      const n = limit || 20;
      const rows = status
        ? await query(`SELECT code, name, name_km, status, progress, province FROM projects WHERE status = :s ORDER BY name FETCH FIRST ${n} ROWS ONLY`, { s: status.toUpperCase() })
        : await query(`SELECT code, name, name_km, status, progress, province FROM projects ORDER BY status, name FETCH FIRST ${n} ROWS ONLY`);
      return { count: rows.length, projects: rows };
    },
  },
  {
    perm: (role) => can(role, 'vehicles', 'view'),
    def: {
      name: 'fleet_status',
      description: 'Machines and vehicles that need attention: those in maintenance or out of service, and those due for service soon (engine hours near the service interval).',
      input_schema: { type: 'object', properties: {}, additionalProperties: false },
    },
    schema: Empty,
    run: async () => {
      const rows = await query(`SELECT code, name, vehicle_type, status, engine_hours, last_service_hours, service_interval_hours
                                  FROM vehicles
                                 WHERE status IN ('MAINTENANCE','OUT_OF_SERVICE')
                                    OR (status <> 'RETIRED' AND engine_hours - last_service_hours >= service_interval_hours * 0.9)
                                 ORDER BY status, code FETCH FIRST 40 ROWS ONLY`);
      return { count: rows.length, vehicles: rows };
    },
  },
  {
    perm: () => true,
    def: {
      name: 'my_summary',
      description: 'The signed-in user\'s own information: name, role, and — if they are an employee — their attendance counts for this month (present/absent/leave/late).',
      input_schema: { type: 'object', properties: {}, additionalProperties: false },
    },
    schema: Empty,
    run: async (_input, user) => {
      const me = { name: user.name, name_km: user.nameKm || null, role: user.role, email: user.email };
      if (!user.employeeId) return me;
      const att = await one(`SELECT COUNT(CASE WHEN status='PRESENT' THEN 1 END) present, COUNT(CASE WHEN status='ABSENT' THEN 1 END) absent,
                                    COUNT(CASE WHEN status='LEAVE' THEN 1 END) leave, COUNT(CASE WHEN is_late='Y' THEN 1 END) late
                               FROM attendance WHERE employee_id = :e AND work_date >= TRUNC(SYSDATE,'MM')`, { e: user.employeeId });
      return { ...me, employee_code: user.empCode, attendance_this_month: att };
    },
  },
];

// ---- prompt --------------------------------------------------------------------------------------
const SYSTEM = `You are the RCCMS assistant, built into the Road Construction Management System of a Cambodian road-construction company.

Answer in the language the user writes in (Khmer or English). Keep answers short and practical, and use simple lists when you give several items.

For any figure about the company (staff, attendance, projects, machines), call a tool and report what it returns; never guess a number. If no tool you have covers the question, say that you cannot see that data with this account, and point the user to the page in the menu where they can look it up.

You can only read. You cannot create, edit, approve, delete or pay anything; when asked to, explain which page and button does it.

Never reveal salaries, ID numbers, passwords or other personal data beyond what a tool returns to this user.`;

// ---- chat endpoint (SSE) -------------------------------------------------------------------------
const ChatBody = z.object({
  messages: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().min(1).max(4000),
  })).min(1).max(30),
}).strict();

const chatLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user?.id || 'anon',
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many questions — wait a few minutes and try again.' },
});

r.post('/chat', chatLimiter, async (req, res) => {
  if (!configured()) return res.status(503).json({ error: 'The AI assistant is not set up on the server (ANTHROPIC_API_KEY).' });
  const body = ChatBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Invalid chat request' });
  const history = body.data.messages;
  if (history[0].role !== 'user' || history.at(-1).role !== 'user') return res.status(400).json({ error: 'The conversation must start and end with your message' });

  const user = req.user;
  const tools = TOOLS.filter((t) => t.perm(user.role));
  const byName = Object.fromEntries(tools.map((t) => [t.def.name, t]));

  res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const send = (obj) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(obj)}\n\n`); };

  let stream = null;
  let closed = false;
  req.on('close', () => { closed = true; stream?.abort(); });

  const messages = history.map((m) => ({ role: m.role, content: m.content }));
  const context = `Signed-in user: ${user.name}${user.nameKm ? ` (${user.nameKm})` : ''}, role ${user.role}. Today (Cambodia): ${todayKH()}.`;

  try {
    for (let round = 0; round < MAX_TOOL_ROUNDS && !closed; round++) {
      stream = getClient().beta.messages.stream({
        model: MODEL,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default', // if Opus 5.5 declines, the API re-runs the turn on a fallback model
        output_config: { effort: 'low' }, // chat: quick replies; thinking is always on for this model
        system: [
          { type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } },
          { type: 'text', text: context },
        ],
        tools: tools.map((t) => ({ ...t.def, eager_input_streaming: true })),
        messages,
      });
      stream.on('text', (delta) => send({ type: 'text', text: delta }));

      let message;
      try {
        message = await stream.finalMessage();
      } catch (err) {
        if (closed) return;
        throw err;
      }

      if (message.stop_reason === 'refusal') {
        send({ type: 'text', text: '\n\n(I can\'t help with that request.)' });
        break;
      }
      const calls = message.content.filter((b) => b.type === 'tool_use');
      if (message.stop_reason !== 'tool_use' || calls.length === 0) break;

      messages.push({ role: 'assistant', content: message.content }); // keep every block, unchanged
      const results = await Promise.all(calls.map(async (call) => {
        const tool = byName[call.name];
        if (!tool) return { type: 'tool_result', tool_use_id: call.id, is_error: true, content: 'Unknown tool' };
        const parsed = tool.schema.safeParse(call.input ?? {});
        if (!parsed.success) return { type: 'tool_result', tool_use_id: call.id, is_error: true, content: JSON.stringify({ INVALID_JSON: JSON.stringify(call.input) }) };
        send({ type: 'tool', name: call.name });
        try {
          return { type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(await tool.run(parsed.data, user)) };
        } catch (e) {
          console.error('[ai] tool failed', call.name, e.message);
          return { type: 'tool_result', tool_use_id: call.id, is_error: true, content: 'The data could not be loaded right now.' };
        }
      }));
      messages.push({ role: 'user', content: results }); // all results in one message
    }
    send({ type: 'done' });
  } catch (err) {
    let msg = 'The assistant is unavailable right now. Please try again.';
    if (err instanceof Anthropic.AuthenticationError) msg = 'The AI key on the server is invalid.';
    else if (err instanceof Anthropic.RateLimitError) msg = 'The assistant is busy — try again in a minute.';
    else if (err instanceof Anthropic.APIError) msg = `AI service error (${err.status}).`;
    console.error('[ai] chat failed:', err.status || '', err.message);
    send({ type: 'error', message: msg });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

export default r;
