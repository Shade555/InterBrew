// Integration tests for the Row Level Security policies on public.profiles,
// public.user_dashboards (main dashboard UI) and public.user_dashboard
// (legacy table used by the API routes).
//
// The suite talks to a real Supabase project. It creates two throwaway users
// with the service-role key, signs in as each of them with the anon key and
// checks what each session, and a request without a session, can read or
// change. Everything it creates is deleted again in the after hook.
//
// Only run it against a development project: it is skipped unless
// RLS_TEST_DEV_PROJECT=1 is set. Setup and cleanup steps are in CONTRIBUTING.md.

import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { createClient } from "@supabase/supabase-js";

const REQUIRED_ENV = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
];

function getSkipReason() {
  const missing = REQUIRED_ENV.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    return `RLS tests skipped: set ${missing.join(", ")} for a development Supabase project (see CONTRIBUTING.md)`;
  }
  if (process.env.RLS_TEST_DEV_PROJECT !== "1") {
    return "RLS tests skipped: they create and delete users, so set RLS_TEST_DEV_PROJECT=1 only when these keys belong to a development project";
  }
  return false;
}

const skipReason = getSkipReason();
if (skipReason) console.warn(skipReason);

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const emailDomain = process.env.RLS_TEST_EMAIL_DOMAIN || "example.com";
const runId = randomBytes(4).toString("hex");

const clientOptions = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
};

// Tables that hold one row per user. `owner` is the column the policies
// compare with auth.uid(), `counter` is a numeric column we can write to.
const TABLES = {
  profiles: { owner: "id", counter: "xp", script: "scripts/create_learning_tables.sql" },
  user_dashboards: { owner: "user_id", counter: "streak", script: "scripts/create_dashboard_table.sql" },
  user_dashboard: { owner: "user_id", counter: "xp", script: "scripts/create_legacy_user_dashboard.sql" },
};

const DASHBOARD_TABLES = ["user_dashboards", "user_dashboard"];

// PostgREST "table not in schema cache" and Postgres "undefined table"
const MISSING_TABLE_CODES = ["PGRST205", "42P01"];

let admin;
let anon;
const users = {};
const createdUsers = [];

function describeError(error) {
  if (!error) return "no error";
  return [error.code, error.message].filter(Boolean).join(": ");
}

function tableHint(table) {
  return `check that ${TABLES[table].script} has been run on this project`;
}

async function createTestUser(label) {
  const email = `rls-test-${runId}-${label}@${emailDomain}`;
  // Random per run and only kept in memory, so no credentials live in the repo.
  const password = randomBytes(24).toString("base64url");

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { rls_test: true },
  });
  if (error) {
    throw new Error(`could not create test user ${email}: ${describeError(error)}`);
  }
  const user = { label, id: data.user.id, email, cleaned: false };
  createdUsers.push(user);

  const client = createClient(supabaseUrl, anonKey, clientOptions);
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) {
    throw new Error(`could not sign in as ${email}: ${describeError(signInError)}`);
  }
  user.client = client;
  return user;
}

async function seedRows(user, counterValue) {
  const rows = {
    profiles: { id: user.id, email: user.email, full_name: `RLS test ${user.label}`, xp: counterValue },
    user_dashboards: { user_id: user.id, streak: counterValue },
    user_dashboard: { user_id: user.id, xp: counterValue },
  };
  for (const [table, row] of Object.entries(rows)) {
    // upsert: the signup trigger may already have created the user_dashboards row
    const { error } = await admin.from(table).upsert(row, { onConflict: TABLES[table].owner });
    if (error) {
      throw new Error(`could not seed ${table} for ${user.label}: ${describeError(error)} (${tableHint(table)})`);
    }
  }

}

async function seedLeaderboard() {
  for (const [label, user] of Object.entries(users)) {
    if (!user) continue;
    const { error } = await admin.from("leaderboard").insert({
      user_id: user.id,
      total_score: label === "a" ? 111 : 222,
      xp: label === "a" ? 111 : 222,
      month: 12,
      year: 2026,
      category: "XP",
    });
    if (error) {
      throw new Error(`could not seed leaderboard for ${label}: ${describeError(error)}`);
    }
  }
}

async function readAsAdmin(table, userId) {
  const { owner, counter } = TABLES[table];
  const { data, error } = await admin
    .from(table)
    .select(`${owner}, ${counter}`)
    .eq(owner, userId);
  if (error) {
    throw new Error(`service-role read of ${table} failed: ${describeError(error)}`);
  }
  return data;
}

async function cleanup() {
  const pending = createdUsers.filter((user) => !user.cleaned);
  if (!admin || pending.length === 0) return;

  const ids = pending.map((user) => user.id);
  const problems = [];

  // user_dashboards has no foreign key to auth.users, so its rows would
  // survive the user delete. Delete every table explicitly to be safe.
  for (const [table, { owner }] of Object.entries(TABLES)) {
    const { error } = await admin.from(table).delete().in(owner, ids);
    // a table that does not exist has nothing to clean up
    if (error && !MISSING_TABLE_CODES.includes(error.code)) {
      problems.push(`${table}: ${describeError(error)}`);
    }
  }

  const { error: leaderboardError } = await admin
    .from("leaderboard")
    .delete()
    .in("user_id", ids);
  if (leaderboardError && !MISSING_TABLE_CODES.includes(leaderboardError.code)) {
    problems.push(`leaderboard: ${describeError(leaderboardError)}`);
  }

  const { error: performanceError } = await admin
    .from("performance_results")
    .delete()
    .in("user_id", ids);
  if (performanceError && !MISSING_TABLE_CODES.includes(performanceError.code)) {
    problems.push(`performance_results: ${describeError(performanceError)}`);
  }

  const { error: taskError } = await admin
    .from("study_plan_tasks")
    .delete()
    .in("user_id", ids);
  if (taskError && !MISSING_TABLE_CODES.includes(taskError.code)) {
    problems.push(`study_plan_tasks: ${describeError(taskError)}`);
  }

  const { error: planError } = await admin
    .from("study_plans")
    .delete()
    .in("user_id", ids);
  if (planError && !MISSING_TABLE_CODES.includes(planError.code)) {
    problems.push(`study_plans: ${describeError(planError)}`);
  }

  for (const table of ["scenario_attempts", "scenario_mastery", "scenario_adaptive_settings"]) {
    const { error } = await admin.from(table).delete().in("user_id", ids);
    if (error && !MISSING_TABLE_CODES.includes(error.code)) {
      problems.push(`${table}: ${describeError(error)}`);
    }
  }

  const { error: certAuditError } = await admin
    .from("certificate_audit_events")
    .delete()
    .in("certificate_owner_id", ids);
  if (certAuditError && !MISSING_TABLE_CODES.includes(certAuditError.code)) {
    problems.push(`certificate_audit_events: ${describeError(certAuditError)}`);
  }

  const { error: verifiedCertError } = await admin
    .from("verified_certificates")
    .delete()
    .in("user_id", ids);
  if (verifiedCertError && !MISSING_TABLE_CODES.includes(verifiedCertError.code)) {
    problems.push(`verified_certificates: ${describeError(verifiedCertError)}`);
  }

  for (const user of pending) {
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) {
      problems.push(`auth user ${user.email} (${user.id}): ${describeError(error)}`);
    } else {
      user.cleaned = true;
    }
  }

  if (problems.length > 0) {
    throw new Error(
      `RLS test cleanup was incomplete, remove these by hand (see CONTRIBUTING.md):\n  ${problems.join("\n  ")}`,
    );
  }
}

// A request without a session is "rejected" when PostgREST refuses it
// (401/403, permission denied) or when RLS filters every row out.
function assertNoRowsOrRejected(result, what) {
  if (result.error) {
    const rejected =
      result.status === 401 || result.status === 403 || result.error.code === "42501";
    assert.ok(rejected, `${what}: unexpected error ${describeError(result.error)}`);
    return;
  }
  assert.deepEqual(result.data, [], `${what}: expected no rows`);
}

function assertRlsViolation(result, what) {
  assert.ok(result.error, `${what}: the write was accepted`);
  assert.equal(
    result.error.code,
    "42501",
    `${what}: expected a row-level security error, got ${describeError(result.error)}`,
  );
}

// A JWT that claims to be user B but is signed with a random secret.
function forgeAccessToken(userId) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub: userId,
    role: "authenticated",
    aud: "authenticated",
    iat: now,
    exp: now + 600,
  });
  const signature = createHmac("sha256", randomBytes(32))
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${signature}`;
}

describe("profile and dashboard RLS", { skip: skipReason, timeout: 120_000 }, () => {
  before(async () => {
    admin = createClient(supabaseUrl, serviceRoleKey, clientOptions);
    anon = createClient(supabaseUrl, anonKey, clientOptions);
    try {
      users.a = await createTestUser("a");
      users.b = await createTestUser("b");
      await seedRows(users.a, 11);
      await seedRows(users.b, 22);
      await seedLeaderboard();
    } catch (error) {
      // Older Node versions skip after() when before() throws.
      await cleanup().catch((cleanupError) => console.error(cleanupError.message));
      throw error;
    }
  });

  after(async () => {
    await cleanup();
  });

  describe("profiles", () => {
    test("a user can read their own profile", async () => {
      const { data, error } = await users.a.client
        .from("profiles")
        .select("id")
        .eq("id", users.a.id);
      assert.equal(error, null, describeError(error));
      assert.deepEqual(data, [{ id: users.a.id }]);
    });

    test("a user cannot read another user's profile", async () => {
      const { data, error } = await users.a.client
        .from("profiles")
        .select("id, email")
        .eq("id", users.b.id);
      assert.equal(error, null, describeError(error));
      assert.deepEqual(data, []);
    });

    test("listing profiles only returns the signed-in user's row", async () => {
      const { data, error } = await users.a.client.from("profiles").select("id");
      assert.equal(error, null, describeError(error));
      assert.deepEqual(data, [{ id: users.a.id }]);
    });

    test("a user can update their own profile", async () => {
      const fullName = `RLS test a ${runId}`;
      const { data, error } = await users.a.client
        .from("profiles")
        .update({ full_name: fullName, xp: 15 })
        .eq("id", users.a.id)
        .select("id, full_name");
      assert.equal(error, null, describeError(error));
      assert.deepEqual(data, [{ id: users.a.id, full_name: fullName }]);
      assert.deepEqual(await readAsAdmin("profiles", users.a.id), [{ id: users.a.id, xp: 15 }]);
    });

    test("an update aimed at another user's profile changes nothing", async () => {
      const { data, error } = await users.a.client
        .from("profiles")
        .update({ full_name: "changed by a", xp: 9999 })
        .eq("id", users.b.id)
        .select("id");
      assert.equal(error, null, describeError(error));
      assert.deepEqual(data, []);
      assert.deepEqual(await readAsAdmin("profiles", users.b.id), [{ id: users.b.id, xp: 22 }]);
    });

    test("a user can insert their own profile but not one for another user", async () => {
      const { error: resetError } = await admin.from("profiles").delete().eq("id", users.a.id);
      assert.equal(resetError, null, describeError(resetError));

      const own = await users.a.client
        .from("profiles")
        .insert({ id: users.a.id, email: users.a.email, xp: 11 })
        .select("id");
      assert.equal(own.error, null, describeError(own.error));
      assert.deepEqual(own.data, [{ id: users.a.id }]);

      const other = await users.a.client
        .from("profiles")
        .insert({ id: users.b.id, email: users.a.email });
      assertRlsViolation(other, "inserting a profile for user b");
    });

    test("a user cannot delete another user's profile", async () => {
      const { data, error } = await users.a.client
        .from("profiles")
        .delete()
        .eq("id", users.b.id)
        .select("id");
      assert.equal(error, null, describeError(error));
      assert.deepEqual(data, []);
      assert.equal((await readAsAdmin("profiles", users.b.id)).length, 1);
    });
  });

  for (const table of DASHBOARD_TABLES) {
    const { owner, counter } = TABLES[table];

    describe(table, () => {
      test("a user can read their own dashboard row", async () => {
        const { data, error } = await users.a.client
          .from(table)
          .select(owner)
          .eq(owner, users.a.id);
        assert.equal(error, null, describeError(error));
        assert.deepEqual(data, [{ [owner]: users.a.id }]);
      });

      test("a user cannot read another user's dashboard row", async () => {
        const { data, error } = await users.a.client
          .from(table)
          .select(`${owner}, ${counter}`)
          .eq(owner, users.b.id);
        assert.equal(error, null, describeError(error));
        assert.deepEqual(data, []);
      });

      test("listing dashboards only returns the signed-in user's row", async () => {
        const { data, error } = await users.a.client.from(table).select(owner);
        assert.equal(error, null, describeError(error));
        assert.deepEqual(data, [{ [owner]: users.a.id }]);
      });

      test("a user can update their own dashboard row", async () => {
        const { data, error } = await users.a.client
          .from(table)
          .update({ [counter]: 12 })
          .eq(owner, users.a.id)
          .select(`${owner}, ${counter}`);
        assert.equal(error, null, describeError(error));
        assert.deepEqual(data, [{ [owner]: users.a.id, [counter]: 12 }]);
      });

      test("an update aimed at another user's dashboard changes nothing", async () => {
        const { data, error } = await users.a.client
          .from(table)
          .update({ [counter]: 9999 })
          .eq(owner, users.b.id)
          .select(owner);
        assert.equal(error, null, describeError(error));
        assert.deepEqual(data, []);
        assert.deepEqual(await readAsAdmin(table, users.b.id), [{ [owner]: users.b.id, [counter]: 22 }]);
      });

      test("a user cannot create a dashboard row for another user", async () => {
        const result = await users.a.client.from(table).insert({ [owner]: users.b.id });
        assertRlsViolation(result, `inserting a ${table} row for user b`);
      });

      test("a user cannot delete another user's dashboard row", async () => {
        const { data, error } = await users.a.client
          .from(table)
          .delete()
          .eq(owner, users.b.id)
          .select(owner);
        assert.equal(error, null, describeError(error));
        assert.deepEqual(data, []);
        assert.equal((await readAsAdmin(table, users.b.id)).length, 1);
      });
    });
  }

  describe("user_dashboards upsert", () => {
    // dashboard.tsx and lesson.jsx write the dashboard with upsert(onConflict: user_id)
    test("a user can upsert their own dashboard row", async () => {
      const { data, error } = await users.a.client
        .from("user_dashboards")
        .upsert({ user_id: users.a.id, streak: 13 }, { onConflict: "user_id" })
        .select("user_id, streak");
      assert.equal(error, null, describeError(error));
      assert.deepEqual(data, [{ user_id: users.a.id, streak: 13 }]);
    });

    test("an upsert aimed at another user's dashboard is rejected", async () => {
      const result = await users.a.client
        .from("user_dashboards")
        .upsert({ user_id: users.b.id, streak: 9999 }, { onConflict: "user_id" });
      assertRlsViolation(result, "upserting user b's dashboard");
      assert.deepEqual(await readAsAdmin("user_dashboards", users.b.id), [{ user_id: users.b.id, streak: 22 }]);
    });
  });

  describe("study plans", () => {
    test("a user can create and read their own plan and tasks", async () => {
      const planResult = await users.a.client
        .from("study_plans")
        .insert({
          user_id: users.a.id,
          duration_days: 7,
          focus_area: "Balanced",
        })
        .select("id")
        .single();
      assert.equal(planResult.error, null, describeError(planResult.error));

      const taskResult = await users.a.client
        .from("study_plan_tasks")
        .insert({
          plan_id: planResult.data.id,
          user_id: users.a.id,
          day_number: 1,
          title: "Study a weak topic",
          task_type: "lesson",
          action_path: "/collections",
          estimated_minutes: 30,
          status: "active",
        })
        .select("id, status");
      assert.equal(taskResult.error, null, describeError(taskResult.error));
      assert.equal(taskResult.data.length, 1);

      const readResult = await users.a.client
        .from("study_plans")
        .select("id")
        .eq("id", planResult.data.id);
      assert.equal(readResult.error, null, describeError(readResult.error));
      assert.equal(readResult.data.length, 1);
    });

    test("a user cannot create or read another user's plan", async () => {
      const planResult = await users.a.client
        .from("study_plans")
        .insert({
          user_id: users.b.id,
          duration_days: 7,
          focus_area: "Scenarios",
        })
        .select("id");
      assertRlsViolation(planResult, "creating another user's study plan");

      const readResult = await users.a.client
        .from("study_plans")
        .select("id")
        .eq("user_id", users.b.id);
      assert.equal(readResult.error, null, describeError(readResult.error));
      assert.deepEqual(readResult.data, []);
    });

    test("a user cannot update another user's task or attach a task to their plan", async () => {
      const { data: bPlan, error: planError } = await admin
        .from("study_plans")
        .insert({
          user_id: users.b.id,
          duration_days: 3,
          focus_area: "Challenges",
        })
        .select("id")
        .single();
      assert.equal(planError, null, describeError(planError));

      const { data: bTask, error: taskError } = await admin
        .from("study_plan_tasks")
        .insert({
          plan_id: bPlan.id,
          user_id: users.b.id,
          day_number: 1,
          title: "User B task",
          task_type: "challenge",
          action_path: "/challenges",
          estimated_minutes: 30,
        })
        .select("id")
        .single();
      assert.equal(taskError, null, describeError(taskError));

      const updateResult = await users.a.client
        .from("study_plan_tasks")
        .update({ title: "Modified by user A" })
        .eq("id", bTask.id)
        .select("id");
      assert.equal(updateResult.error, null, describeError(updateResult.error));
      assert.deepEqual(updateResult.data, []);

      const insertResult = await users.a.client
        .from("study_plan_tasks")
        .insert({
          plan_id: bPlan.id,
          user_id: users.b.id,
          day_number: 1,
          title: "Unauthorized task",
          task_type: "challenge",
          action_path: "/challenges",
          estimated_minutes: 30,
        });
      assertRlsViolation(insertResult, "inserting another user's study task");

      const mismatchedPlanResult = await users.a.client
        .from("study_plan_tasks")
        .insert({
          plan_id: bPlan.id,
          user_id: users.a.id,
          day_number: 1,
          title: "Task attached to another user's plan",
          task_type: "challenge",
          action_path: "/challenges",
          estimated_minutes: 30,
        });
      assert.equal(mismatchedPlanResult.error?.code, "23503");
    });
  });

  describe("leaderboard view", () => {
    test("anonymous users can read public display names and scores", async () => {
      const { data, error } = await anon
        .from("leaderboard_view")
        .select("user_id, user_name, score")
        .order("score", { ascending: false });

      assert.equal(error, null, describeError(error));
      assert.ok(data.length >= 2, "expected seeded leaderboard rows");
      assert.ok(data.every((row) => typeof row.user_name === "string"));
      assert.ok(data.every((row) => !row.user_name.includes("@")), "view must not expose account email addresses");
    });

    test("authenticated users receive public names but not account emails", async () => {
      const { data, error } = await users.a.client
        .from("leaderboard_view")
        .select("user_id, user_name, score");

      assert.equal(error, null, describeError(error));
      assert.ok(data.some((row) => row.user_id === users.a.id));
      assert.ok(data.every((row) => typeof row.user_name === "string"));
      assert.ok(data.every((row) => !row.user_name.includes("@")));

      const emailColumn = await users.a.client
        .from("leaderboard_view")
        .select("email");
      assert.ok(emailColumn.error, "leaderboard_view must not expose an email column");
    });

    test("the leaderboard view is read-only for browser roles", async () => {
      const insert = await users.a.client
        .from("leaderboard_view")
        .insert({ user_id: users.a.id, score: 9999 });
      assertRlsViolation(insert, "inserting through leaderboard_view");
    });
  });

  describe("performance analytics", () => {
    test("a user can insert and read only their own performance results", async () => {
      const insert = await users.a.client
        .from("performance_results")
        .insert({
          user_id: users.a.id,
          category: "Scenario",
          result_type: "scenario",
          accuracy: 75,
          completion_percentage: 100,
          recorded_at: new Date().toISOString(),
        })
        .select("id, user_id, category")
        .single();
      assert.equal(insert.error, null, describeError(insert.error));
      assert.deepEqual(insert.data, {
        id: insert.data.id,
        user_id: users.a.id,
        category: "Scenario",
      });

      const own = await users.a.client
        .from("performance_results")
        .select("user_id")
        .eq("user_id", users.a.id);
      assert.equal(own.error, null, describeError(own.error));
      assert.ok(own.data.every((row) => row.user_id === users.a.id));

      const other = await users.a.client
        .from("performance_results")
        .select("user_id")
        .eq("user_id", users.b.id);
      assert.equal(other.error, null, describeError(other.error));
      assert.deepEqual(other.data, []);
    });

    test("a user cannot insert a performance result for another user", async () => {
      const result = await users.a.client
        .from("performance_results")
        .insert({
          user_id: users.b.id,
          category: "Interview",
          result_type: "interview",
          accuracy: 80,
        });
      assertRlsViolation(result, "inserting another user's performance result");
    });

    test("anonymous performance reads are rejected or return no rows", async () => {
      assertNoRowsOrRejected(
        await anon.from("performance_results").select("user_id"),
        "anonymous performance results read",
      );
    });
  });

  describe("adaptive scenario state", () => {
    test("a user can save settings and attempts only for themselves", async () => {
      const settings = await users.a.client
        .from("scenario_adaptive_settings")
        .upsert({
          user_id: users.a.id,
          enabled: true,
          fixed_level: "Medium",
        })
        .select("user_id,enabled,fixed_level")
        .single();
      assert.equal(settings.error, null, describeError(settings.error));

      const attempt = await users.a.client
        .from("scenario_attempts")
        .insert({
          user_id: users.a.id,
          category: "1",
          difficulty: "Medium",
          correct: true,
          response_time_ms: 8000,
          hints_used: 0,
          retry_count: 0,
        })
        .select("user_id,category,correct")
        .single();
      assert.equal(attempt.error, null, describeError(attempt.error));

      const other = await users.a.client
        .from("scenario_attempts")
        .select("user_id")
        .eq("user_id", users.b.id);
      assert.equal(other.error, null, describeError(other.error));
      assert.deepEqual(other.data, []);
    });

    test("a user cannot write another user's mastery", async () => {
      const result = await users.a.client
        .from("scenario_mastery")
        .insert({
          user_id: users.b.id,
          category: "1",
          mastery_level: 80,
          difficulty: "Hard",
        });
      assertRlsViolation(result, "inserting another user's mastery");
    });

    test("anonymous adaptive reads are rejected or return no rows", async () => {
      assertNoRowsOrRejected(
        await anon.from("scenario_attempts").select("user_id"),
        "anonymous scenario attempt read",
      );
    });
  });

  describe("verified certificates", () => {
    test("owners can read only their own certificates and audit events and cannot write directly", async () => {
      const codeA = `IB-${randomBytes(16).toString("hex").toUpperCase()}`;
      const codeB = `IB-${randomBytes(16).toString("hex").toUpperCase()}`;
      const sig = randomBytes(32).toString("hex");
      const nowIso = new Date().toISOString();

      const { data: certA, error: certAError } = await admin
        .from("verified_certificates")
        .insert({
          user_id: users.a.id,
          certificate_code: codeA,
          rule_key: "course-module-foundations",
          category: "course",
          title: "Core Interview Foundations",
          recipient_name: "RLS Test A",
          issuer: "InterBrew",
          issued_at: nowIso,
          payload_version: 1,
          payload_json: { certificate_code: codeA },
          signature: sig,
        })
        .select("id, user_id")
        .single();
      assert.equal(certAError, null, describeError(certAError));

      const { data: certB, error: certBError } = await admin
        .from("verified_certificates")
        .insert({
          user_id: users.b.id,
          certificate_code: codeB,
          rule_key: "course-module-foundations",
          category: "course",
          title: "Core Interview Foundations",
          recipient_name: "RLS Test B",
          issuer: "InterBrew",
          issued_at: nowIso,
          payload_version: 1,
          payload_json: { certificate_code: codeB },
          signature: sig,
        })
        .select("id, user_id")
        .single();
      assert.equal(certBError, null, describeError(certBError));

      const { error: auditSeedError } = await admin
        .from("certificate_audit_events")
        .insert([
          {
            certificate_id: certA.id,
            certificate_owner_id: users.a.id,
            actor_user_id: users.a.id,
            event_type: "issued",
            metadata: { certificate_code: codeA },
          },
          {
            certificate_id: certB.id,
            certificate_owner_id: users.b.id,
            actor_user_id: users.b.id,
            event_type: "issued",
            metadata: { certificate_code: codeB },
          },
        ]);
      assert.equal(auditSeedError, null, describeError(auditSeedError));

      // Owner can read own certificate and audit event
      const ownCerts = await users.a.client
        .from("verified_certificates")
        .select("id, user_id, certificate_code");
      assert.equal(ownCerts.error, null, describeError(ownCerts.error));
      assert.deepEqual(
        ownCerts.data.map((row) => row.id),
        [certA.id],
      );

      const ownAudit = await users.a.client
        .from("certificate_audit_events")
        .select("certificate_id, certificate_owner_id");
      assert.equal(ownAudit.error, null, describeError(ownAudit.error));
      assert.ok(ownAudit.data.every((row) => row.certificate_owner_id === users.a.id));

      // Other user cannot read user B's certificate or audit trail
      const otherCert = await users.a.client
        .from("verified_certificates")
        .select("id")
        .eq("id", certB.id);
      assert.equal(otherCert.error, null, describeError(otherCert.error));
      assert.deepEqual(otherCert.data, []);

      const otherAudit = await users.a.client
        .from("certificate_audit_events")
        .select("id")
        .eq("certificate_id", certB.id);
      assert.equal(otherAudit.error, null, describeError(otherAudit.error));
      assert.deepEqual(otherAudit.data, []);

      // Browser roles cannot directly insert, update, or delete verified certificates
      const forgedInsert = await users.a.client
        .from("verified_certificates")
        .insert({
          user_id: users.a.id,
          certificate_code: `IB-${randomBytes(16).toString("hex").toUpperCase()}`,
          rule_key: "challenge-problem-solver",
          category: "challenge",
          title: "Forged",
          recipient_name: "RLS Test A",
          issuer: "InterBrew",
          issued_at: nowIso,
          payload_version: 1,
          payload_json: {},
          signature: sig,
        });
      assertRlsViolation(forgedInsert, "direct insert into verified_certificates");

      const directUpdate = await users.a.client
        .from("verified_certificates")
        .update({ title: "Tampered" })
        .eq("id", certA.id);
      assertRlsViolation(directUpdate, "direct update of verified_certificates");

      const directDelete = await users.a.client
        .from("verified_certificates")
        .delete()
        .eq("id", certA.id);
      assertRlsViolation(directDelete, "direct delete of verified_certificates");

      // Browser roles cannot directly write audit events
      const directAuditInsert = await users.a.client
        .from("certificate_audit_events")
        .insert({
          certificate_id: certA.id,
          certificate_owner_id: users.a.id,
          actor_user_id: users.a.id,
          event_type: "revoked",
        });
      assertRlsViolation(directAuditInsert, "direct insert into certificate_audit_events");

      // Anonymous reads are denied
      assertNoRowsOrRejected(
        await anon.from("verified_certificates").select("certificate_code"),
        "anonymous verified_certificates read",
      );
      assertNoRowsOrRejected(
        await anon.from("certificate_audit_events").select("id"),
        "anonymous certificate_audit_events read",
      );
    });
  });

  describe("requests without a session", () => {
    for (const [table, { owner, counter }] of Object.entries(TABLES)) {
      test(`anonymous reads of ${table} return nothing`, async () => {
        assertNoRowsOrRejected(
          await anon.from(table).select(owner).eq(owner, users.b.id),
          `anonymous read of user b's ${table} row`,
        );
        assertNoRowsOrRejected(await anon.from(table).select(owner), `anonymous list of ${table}`);
      });

      test(`anonymous updates of ${table} change nothing`, async () => {
        assertNoRowsOrRejected(
          await anon.from(table).update({ [counter]: 9999 }).eq(owner, users.b.id).select(owner),
          `anonymous update of ${table}`,
        );
        assert.deepEqual(await readAsAdmin(table, users.b.id), [{ [owner]: users.b.id, [counter]: 22 }]);
      });

      test(`anonymous inserts into ${table} are rejected`, async () => {
        // Uses user b's id so a missing policy can never leave a stray row behind.
        const result = await anon.from(table).insert({ [owner]: users.b.id });
        assertRlsViolation(result, `anonymous insert into ${table}`);
      });
    }

    test("a forged access token for another user is rejected", async () => {
      const forged = createClient(supabaseUrl, anonKey, {
        ...clientOptions,
        global: { headers: { Authorization: `Bearer ${forgeAccessToken(users.b.id)}` } },
      });
      const { data, error, status } = await forged
        .from("profiles")
        .select("id")
        .eq("id", users.b.id);
      assert.ok(error, `forged token was accepted and returned ${JSON.stringify(data)}`);
      assert.equal(status, 401, describeError(error));
    });
  });
});
