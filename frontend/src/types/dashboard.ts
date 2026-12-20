export interface Coordinates {
  lat: number;
  lon: number;
}

export type AqiCategory = 'Good' | 'Moderate' | 'Poor' | 'Very Poor' | 'Severe';

export type ProximityLevel = 'nearby' | 'moderate' | 'distant';

export type FreshnessStatus = 'fresh' | 'aging' | 'outdated' | 'missing';

export type ConfidenceLevel = 'High' | 'Medium' | 'Low';

export type DataMode = 'live' | 'demo_stale' | 'demo_severe';

export interface CricketGround {
  groundId: string;
  name: string;
  campusZone: string;
  pitchType: string;
  coordinates: Coordinates;
  primaryStationId: string;
}

export interface MonitoringStation {
  stationId: string;
  name: string;
  provider: string;
  coordinates: Coordinates;
}

export interface HourlyAirQualityPoint {
  timestamp: string;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
}

export interface FreshnessAssessment {
  status: FreshnessStatus;
  ageMinutes: number | null;
  label: string;
  warning: string | null;
}

export interface GroundEvaluation {
  ground: CricketGround;
  station: MonitoringStation;
  distanceKm: number;
  proximity: ProximityLevel;
  proximityLabel: string;
  current: {
    aqi: number | null;
    pm25: number | null;
    pm10: number | null;
    category: AqiCategory | 'Unavailable';
    reportedAt: string | null;
    source: string;
    isDemo: boolean;
  };
  freshness: FreshnessAssessment;
  confidence: ConfidenceLevel;
  confidenceReason: string;
  riskScore: number;
  penalties: {
    distancePenalty: number;
    freshnessPenalty: number;
  };
  warnings: string[];
  hourlyTrend: HourlyAirQualityPoint[];
}

export interface PracticeSlotEvaluation {
  slotId: string;
  label: string;
  groundId: string;
  groundName: string;
  stationName: string;
  averageAqi: number | null;
  averagePm25: number | null;
  averagePm10: number | null;
  category: AqiCategory | 'Unavailable';
  distanceKm: number;
  proximity: ProximityLevel;
  freshnessStatus: FreshnessStatus;
  confidence: ConfidenceLevel;
  riskScore: number;
  suitable: boolean;
  warning: string | null;
}

export interface PracticeRecommendation {
  unsuitable: boolean;
  recommendedGroundId: string | null;
  recommendedGroundName: string | null;
  recommendedSlotId: string | null;
  recommendedSlotLabel: string | null;
  effectiveAqi: number | null;
  category: AqiCategory | 'Unavailable';
  confidence: ConfidenceLevel;
  headline: string;
  rationale: string[];
  safetyWarnings: string[];
}

export interface DashboardResponse {
  mode: DataMode;
  isDemo: boolean;
  demoLabel?: string;
  liveStationCount?: number;
  refreshedAt?: string;
  evaluatedAt: string;
  grounds: GroundEvaluation[];
  timeSlots: PracticeSlotEvaluation[];
  recommendation: PracticeRecommendation;
}

export interface AdvisoryResponse {
  advisory: string;
  modelUsed: string;
  source: 'gemini' | 'deterministic';
}
