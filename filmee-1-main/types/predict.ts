export type PredictVerdict =
  | "FLOP"
  | "AVERAGE"
  | "HIT"
  | "SUPER HIT"
  | "BLOCKBUSTER"
  | "ATBB";
export interface PredictMovie {
  movieId: string;
  title: string;
  posterPath: string | null;
  releaseDate: string | null;
  eventId: string;
  totalInterested: number | null;
}
export interface PredictChallenge {
  accepting: boolean;
  reason: string;
  movieId?: string;
  opensAt?: string;
  deadlineAt?: string | null;
  revision?: number;
  resultStatus?: string;
  actualOpeningLakh?: number | null;
  actualVerdict?: PredictVerdict | null;
}
export interface PredictRow {
  movie: PredictMovie;
  rank?: number;
  predictionCount?: number;
  challenge: PredictChallenge;
}
export interface PredictionAverage {
  movieId: string;
  predictionCount: number;
  averageOpeningLakh: number;
}
export interface SavedPrediction {
  movieId: string;
  movie: PredictMovie;
  openingLakh: number;
  verdict: PredictVerdict;
  submittedAt: string;
  updatedAt: string;
  version: number;
  editCount: number;
  challenge?: PredictChallenge;
}
export interface PredictInput {
  movieId: string;
  openingLakh: number;
  verdict: PredictVerdict;
  version: number;
}
export interface PredictResult {
  movieId: string;
  status: "saved" | "closed" | "conflict";
  prediction?: SavedPrediction;
  message?: string;
  edited?: boolean;
  unchanged?: boolean;
}
export interface CommunityPrediction {
  id: string;
  username: string;
  displayName: string;
  avatar: string | null;
  openingLakh: number;
  verdict: PredictVerdict;
  submittedAt: string;
  updatedAt: string;
  edited: boolean;
}
