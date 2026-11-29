import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/supabaseServerAuth';

export async function POST(request: NextRequest) {
  try {
    const authenticated = await authenticateRequest(request);
    if (!authenticated) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }
    const { score } = body;
    const challengesCompleted = body.challenges_completed ?? 1;
    const accuracy = body.accuracy ?? 100;

    if (body.user_id && body.user_id !== authenticated.user.id) {
      return NextResponse.json(
        { error: 'User ID does not match authenticated user' },
        { status: 403 }
      );
    }

    if (
      typeof score !== 'number' ||
      !Number.isSafeInteger(score) ||
      score < 0 ||
      score > 2147483647 ||
      typeof challengesCompleted !== 'number' ||
      !Number.isSafeInteger(challengesCompleted) ||
      challengesCompleted < 0 ||
      challengesCompleted > 2147483647 ||
      typeof accuracy !== 'number' ||
      !Number.isFinite(accuracy) ||
      accuracy < 0 ||
      accuracy > 100
    ) {
      return NextResponse.json({ error: 'Invalid score data' }, { status: 400 });
    }

    const { data, error } = await authenticated.supabase
      .from('leaderboard')
      .insert({
        user_id: authenticated.user.id,
        total_score: score,
        challenges_completed: challengesCompleted,
        accuracy,
        category: 'XP',
        xp: score,
        month: new Date().getMonth() + 1,
        year: new Date().getFullYear(),
      })
      .select()
      .single();

    if (error) {
      console.error('Leaderboard insert error:', error);
      return NextResponse.json({ error: 'Failed to save score' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      record_id: data.id,
      message: `+${score} XP recorded`
    });
  } catch (err) {
    console.error('Complete challenge error:', err);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}

