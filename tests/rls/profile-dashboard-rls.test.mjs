// Integration tests for the Row Level Security policies on public.profiles,
// public.user_dashboards (main dashboard UI), public.user_dashboard
// (legacy table used by the API routes), and public.leaderboard_view.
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
const LEADERBOARD_TEST_PERIOD = { month: 12, year: 2026 };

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
    profiles: {
      id: user.id,
      email: user.email,
      full_name: `RLS test ${user.label} ${runId}`,
      public_display_name: `Public RLS test ${user.label} ${runId}`,
      xp: counterValue,
    },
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

  const { error: leaderboardError } = await admin.from("leaderboard").insert({
    user_id: user.id,
    total_score: counterValue,
    challenges_completed: counterValue,
    accuracy: 100,
    category: "XP",
    xp: counterValue,
    ...LEADERBOARD_TEST_PERIOD,
  });
  if (leaderboardError) {
    throw new Error(
      `could not seed leaderboard for ${user.label}: ${describeError(leaderboardError)} (check scripts/update_leaderboard_categories.sql)`,
    );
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

describe("profile, dashboard, and leaderboard RLS", { skip: skipReason, timeout: 120_000 }, () => {
  before(async () => {
    admin = createClient(supabaseUrl, serviceRoleKey, clientOptions);
    anon = createClient(supabaseUrl, anonKey, clientOptions);
    try {
      users.a = await createTestUser("a");
      users.b = await createTestUser("b");
      await seedRows(users.a, 11);
      await seedRows(users.b, 22);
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

  describe("leaderboard_view", () => {
    test("anonymous requests can read the public display name", async () => {
      const { data, error } = await anon
        .from("leaderboard_view")
        .select("user_id, user_name")
        .eq("user_id", users.a.id);
      assert.equal(error, null, describeError(error));
      assert.deepEqual(data, [
        { user_id: users.a.id, user_name: `Public RLS test a ${runId}` },
      ]);
      assert.notEqual(data[0].user_name, users.a.email);
      assert.notEqual(data[0].user_name, `RLS test a ${runId}`);
    });

    test("authenticated requests can read the public display name", async () => {
      const { data, error } = await users.b.client
        .from("leaderboard_view")
        .select("user_id, user_name")
        .eq("user_id", users.a.id);
      assert.equal(error, null, describeError(error));
      assert.deepEqual(data, [
        { user_id: users.a.id, user_name: `Public RLS test a ${runId}` },
      ]);
      assert.notEqual(data[0].user_name, users.a.email);
      assert.notEqual(data[0].user_name, `RLS test a ${runId}`);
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
