-- Columns the lesson view and challenge pages read that the create_*.sql scripts
-- do not define yet. Without them the seeded lessons show "No explanation
-- available", Cycle Master has no description, and Memory Allocation cannot
-- pick a correct block because strategy_type is missing.
--
--   lessons.explanation                                   app/components/scenario/lesson.jsx
--   challenges_deadlock_scenarios.resource_graph, explanation
--                                                         app/components/challenge/deadlock-rescue/page.jsx
--   challenges_scheduling_scenarios.algorithm_type, description, explanation
--                                                         app/components/challenge/cycle-master/page.jsx
--   challenges_memory_scenarios.level_name, strategy_type
--                                                         app/components/challenge/memory-grid/page.jsx
--                                                         app/components/challenge/memory-allocation/page.jsx
--
-- Run after create_learning_tables.sql and create_challenge_tables.sql.
-- Safe to rerun: it only adds columns that are missing and changes no data.

ALTER TABLE IF EXISTS public.lessons
  ADD COLUMN IF NOT EXISTS explanation text;

ALTER TABLE IF EXISTS public.challenges_deadlock_scenarios
  ADD COLUMN IF NOT EXISTS resource_graph text,
  ADD COLUMN IF NOT EXISTS explanation text;

ALTER TABLE IF EXISTS public.challenges_scheduling_scenarios
  ADD COLUMN IF NOT EXISTS algorithm_type text,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS explanation text;

ALTER TABLE IF EXISTS public.challenges_memory_scenarios
  ADD COLUMN IF NOT EXISTS level_name text,
  ADD COLUMN IF NOT EXISTS strategy_type text;
