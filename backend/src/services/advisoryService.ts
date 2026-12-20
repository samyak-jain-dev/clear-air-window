import { GoogleGenAI } from '@google/genai';
import type { DashboardEvaluation } from '../types.js';

const GEMINI_FAILOVER_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-4-argon',
  'gemini-4-neon',
] as const;

export interface AdvisoryResult {
  advisory: string;
  modelUsed: string;
  source: 'gemini' | 'deterministic';
}

function buildDeterministicAdvisory(evaluation: DashboardEvaluation): AdvisoryResult {
  const { recommendation, grounds } = evaluation;

  if (recommendation.unsuitable) {
    const summary = [
      `Captain's Call: Hold outdoor cricket practice today. ${recommendation.headline}.`,
      recommendation.rationale[0] ?? 'Current smog levels are unsafe for sustained exertion.',
      recommendation.safetyWarnings[0] ?? 'Shift to indoor technical drills or team film review.',
    ].join(' ');
    return {
      advisory: summary,
      modelUsed: 'deterministic-rules-v1',
      source: 'deterministic',
    };
  }

  const chosenGround = grounds.find(
    (g) => g.ground.groundId === recommendation.recommendedGroundId,
  );
  const recency = chosenGround
    ? chosenGround.freshness.label === 'Just updated'
      ? 'just now'
      : chosenGround.freshness.label.toLowerCase()
    : '';
  const stationNote = chosenGround
    ? `${chosenGround.station.name} is ${chosenGround.distanceKm.toFixed(1)} km away and updated ${recency}.`
    : '';

  const summary = [
    `Captain's Call: ${recommendation.headline}.`,
    `Expected window AQI is ${recommendation.effectiveAqi} (${recommendation.category}) with ${recommendation.confidence} data confidence.`,
    stationNote,
    recommendation.safetyWarnings[0] ?? 'Keep water breaks regular and watch bowlers for respiratory fatigue.',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    advisory: summary,
    modelUsed: 'deterministic-rules-v1',
    source: 'deterministic',
  };
}

export async function generateCaptainAdvisory(
  evaluation: DashboardEvaluation,
  apiKey = process.env.GEMINI_API_KEY,
): Promise<AdvisoryResult> {
  const trimmedKey = apiKey?.trim();
  if (!trimmedKey) {
    return buildDeterministicAdvisory(evaluation);
  }

  const ai = new GoogleGenAI({ apiKey: trimmedKey });
  const prompt = [
    'You are advising a college cricket captain in Delhi NCR during winter smog.',
    'Write a concise 3-sentence practical briefing using ONLY the numbers below. Do not invent readings or use em dashes.',
    `Headline: ${evaluation.recommendation.headline}`,
    `Unsuitable: ${evaluation.recommendation.unsuitable}`,
    `Effective AQI: ${evaluation.recommendation.effectiveAqi ?? 'Unavailable'} (${evaluation.recommendation.category})`,
    `Confidence: ${evaluation.recommendation.confidence}`,
    `Rationale: ${evaluation.recommendation.rationale.join(' | ')}`,
    `Warnings: ${evaluation.recommendation.safetyWarnings.join(' | ') || 'None'}`,
  ].join('\n');

  for (const model of GEMINI_FAILOVER_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
      });
      const text = response.text?.trim();
      if (text) {
        return {
          advisory: text.replace(/\u2014/g, ', '),
          modelUsed: model,
          source: 'gemini',
        };
      }
    } catch {
      // Fall through to the next model on 429/503/quota or model availability errors.
    }
  }

  return buildDeterministicAdvisory(evaluation);
}
