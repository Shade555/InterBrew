// Seed sample scenarios, modules, lessons, quizzes and challenge levels into a
// DEVELOPMENT Supabase project.
// Usage (from the repo root):
//   ALLOW_DEV_SEED=true npm run seed:sample
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from the shell,
// .env.local or .env. See CONTRIBUTING.md for the SQL scripts it depends on.
//
// Safe to rerun: rows are matched on a natural key (title, question, level name...)
// and only missing rows are inserted. Existing rows are never updated or deleted.

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { scenarios, deadlockLevels, schedulingLevels, memoryLevels, osTasks } from './sample_content.js';

// Read the opt-in flag before loading any env file, so it has to be set in the
// shell for this run and can't be left switched on in .env.local by accident.
const devSeedFlag = process.env.ALLOW_DEV_SEED;

// Shell values win, then .env.local, then .env (same order as Next.js).
// process.loadEnvFile needs Node 20.12+; on older Node only the shell is used.
for (const name of ['.env.local', '.env']) {
  const file = fileURLToPath(new URL(`../${name}`, import.meta.url));
  if (existsSync(file) && typeof process.loadEnvFile === 'function') process.loadEnvFile(file);
}

function refuse(message) {
  console.error(`seed_sample_content: ${message}`);
  process.exit(1);
}

if (process.env.NODE_ENV === 'production') {
  refuse('NODE_ENV is "production". This script only seeds development projects.');
}
if (devSeedFlag !== 'true') {
  refuse(
    'refusing to run without ALLOW_DEV_SEED=true set in your shell for this run (it is ignored in .env files). ' +
      'Only point this script at a development Supabase project.',
  );
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !supabaseUrl.startsWith('http') || !serviceKey) {
  refuse('missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (shell, .env.local or .env).');
}

// Service role bypasses RLS, which is needed because the content tables only have SELECT policies.
const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Columns this script writes, per table. Also used for the preflight check and the summary.
const TABLE_COLUMNS = {
  scenarios: ['title', 'description', 'difficulty'],
  modules: ['scenario_id', 'title', 'description', 'difficulty', 'order_number'],
  lessons: ['module_id', 'title', 'explanation', 'order_number'],
  quizzes: ['lesson_id', 'question', 'options', 'correct_answer', 'question_type', 'explanation'],
  challenges_deadlock_scenarios: ['level_name', 'description', 'resource_graph', 'actions', 'correct_action_id', 'explanation'],
  challenges_scheduling_scenarios: ['title', 'algorithm_type', 'description', 'processes', 'correct_order', 'explanation'],
  challenges_memory_scenarios: ['title', 'level_name', 'strategy_type', 'blocks', 'processes', 'solution'],
  os_challenges_tasks: ['category', 'sort_order', 'task_description', 'options_json', 'correct_command', 'xp_reward', 'feedback_text'],
};

const stats = Object.fromEntries(Object.keys(TABLE_COLUMNS).map((table) => [table, { inserted: 0, skipped: 0 }]));

function hintFor(error, status) {
  const code = String(error?.code ?? '');
  if (code === '42703' || code === 'PGRST204') {
    return 'a column is missing. Run scripts/add_content_display_columns.sql (see CONTRIBUTING.md).';
  }
  if (code === '42P01' || code === 'PGRST205') {
    return 'a table is missing. Run create_learning_tables.sql and create_challenge_tables.sql first.';
  }
  if (code === '42501') {
    return 'permission denied. SUPABASE_SERVICE_ROLE_KEY must be the service role key, not the anon key.';
  }
  if (code.startsWith('PGRST3') || status === 401) {
    return 'the API rejected the key. Check SUPABASE_SERVICE_ROLE_KEY belongs to the same project as NEXT_PUBLIC_SUPABASE_URL.';
  }
  return null;
}

// Some gateway errors have no message field, fall back to the HTTP status.
function describe(error, status) {
  return error?.message || `request failed with HTTP ${status}`;
}

class SeedError extends Error {
  constructor(table, error, status) {
    super(`${table}: ${describe(error, status)}`);
    this.hint = hintFor(error, status);
  }
}

// Check every table and column up front so a missing migration fails before anything is written.
async function preflight() {
  const problems = [];
  for (const [table, columns] of Object.entries(TABLE_COLUMNS)) {
    const { error, status } = await supabase.from(table).select(['id', ...columns].join(',')).limit(1);
    if (error) problems.push({ table, error, status });
  }
  if (problems.length === 0) return;
  const messages = new Set(problems.map(({ error, status }) => describe(error, status)));
  if (problems.length > 1 && messages.size === 1) {
    console.error(`  all ${problems.length} tables: ${[...messages][0]}`);
  } else {
    problems.forEach(({ table, error, status }) => console.error(`  ${table}: ${describe(error, status)}`));
  }
  const hints = [...new Set(problems.map(({ error, status }) => hintFor(error, status)).filter(Boolean))];
  hints.forEach((hint) => console.error(`Hint: ${hint}`));
  throw new Error('preflight check failed, nothing was inserted.');
}

// Insert a row only if no row matches `key`. Returns the id of the existing or new row.
// The content tables have no unique constraints, so this looks the row up first instead
// of relying on ON CONFLICT. Existing rows are left exactly as they are.
async function ensureRow(table, key, fields = {}) {
  let query = supabase.from(table).select('id').order('id', { ascending: true }).limit(1);
  for (const [column, value] of Object.entries(key)) query = query.eq(column, value);

  const { data: existing, error: readError, status: readStatus } = await query;
  if (readError) throw new SeedError(table, readError, readStatus);
  if (existing.length > 0) {
    stats[table].skipped += 1;
    return existing[0].id;
  }

  const { data: created, error: insertError, status: insertStatus } = await supabase
    .from(table)
    .insert({ ...key, ...fields })
    .select('id')
    .single();
  if (insertError) throw new SeedError(table, insertError, insertStatus);
  stats[table].inserted += 1;
  return created.id;
}

async function seedLearningContent() {
  for (const { modules, title, ...scenario } of scenarios) {
    const scenarioId = await ensureRow('scenarios', { title }, scenario);

    for (const { lessons, title: moduleTitle, ...mod } of modules) {
      const moduleId = await ensureRow('modules', { scenario_id: scenarioId, title: moduleTitle }, mod);

      for (const { quizzes, title: lessonTitle, ...lesson } of lessons) {
        const lessonId = await ensureRow('lessons', { module_id: moduleId, title: lessonTitle }, lesson);

        for (const { question, ...quiz } of quizzes) {
          await ensureRow('quizzes', { lesson_id: lessonId, question }, { ...quiz, question_type: 'mcq' });
        }
      }
    }
  }
}

// One insert per request on purpose: the memory and scheduling pages order levels by
// created_at, so separate requests keep the levels in the order they are listed.
async function seedChallenges() {
  for (const { level_name, ...level } of deadlockLevels) {
    await ensureRow('challenges_deadlock_scenarios', { level_name }, level);
  }
  for (const { title, ...level } of schedulingLevels) {
    await ensureRow('challenges_scheduling_scenarios', { title }, level);
  }
  for (const { title, ...level } of memoryLevels) {
    await ensureRow('challenges_memory_scenarios', { title }, level);
  }
  for (const { category, task_description, ...task } of osTasks) {
    await ensureRow('os_challenges_tasks', { category, task_description }, task);
  }
}

function printSummary() {
  let inserted = 0;
  let skipped = 0;
  console.log(`\n${'table'.padEnd(34)}${'inserted'.padStart(9)}${'skipped'.padStart(9)}`);
  for (const [table, counts] of Object.entries(stats)) {
    inserted += counts.inserted;
    skipped += counts.skipped;
    console.log(`${table.padEnd(34)}${String(counts.inserted).padStart(9)}${String(counts.skipped).padStart(9)}`);
  }
  console.log(`${'total'.padEnd(34)}${String(inserted).padStart(9)}${String(skipped).padStart(9)}`);
}

async function seed() {
  console.log(`Seeding sample content into ${new URL(supabaseUrl).host}`);
  await preflight();
  await seedLearningContent();
  await seedChallenges();
  printSummary();
  console.log('\nDone. Existing rows were left untouched.');
}

seed().catch((err) => {
  console.error(`\nSeed failed: ${err.message}`);
  if (err.hint) console.error(`Hint: ${err.hint}`);
  printSummary();
  process.exitCode = 1;
});
