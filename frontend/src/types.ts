export type LanguageCode =
  | "GUJ"
  | "HIN"
  | "MAR"
  | "ENG"
  | "TAM"
  | "TEL"
  | "KAN"
  | "MAL"
  | "BEN"
  | "PAN"
  | "ODI";
export type RoleType = "seller" | "buyer";
export type RoomMode = "two_party" | "single_device";
export type CaptureMode = "auto_vad" | "push_to_talk";

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  short_label: string;
  speech_lang: string;
  tier: string;
}

export interface DealTerms {
  item: string | null;
  quantity: string | null;
  rate: string | null;
  transport: string | null;
  payment_terms: string | null;
  raw_highlights: string[];
}

export interface AudioTelemetry {
  rms: number;
  peak: number;
  snr_db: number;
  duration_ms: number;
  noise_filter_enabled: boolean;
}

export interface TurnResult {
  turn_id: string;
  status: "ok" | "low_confidence" | "error";
  speaker_role: RoleType;
  source_lang: LanguageCode;
  target_lang: LanguageCode;
  source_text: string;
  translated_text: string;
  preserved_terms: string[];
  confidence: number;
  confidence_reasons: string[];
  deal_terms: DealTerms;
  audio_base64: string | null;
  audio_mime: string | null;
  retry_audio_base64: string | null;
  retry_audio_mime: string | null;
  retry_prompt_text: string | null;
  listener_notice_text: string | null;
  provider: string;
  latency_ms: number;
  error_message: string | null;
  timestamp_ms: number;
}

export interface StatusPayload {
  live_ready: boolean;
  active_provider: "live" | "demo";
  missing_keys_message: string;
  confidence_threshold: number;
  languages: LanguageOption[];
  call_start_announcements: Record<LanguageCode, string>;
}

export interface DemoScenarioInfo {
  id: string;
  title: string;
  subtitle: string;
  speaker_role: RoleType;
  source_lang: LanguageCode;
  target_lang: LanguageCode;
  badge: string;
}

export interface ParticipantInfo {
  client_id: string;
  role: RoleType;
  language: LanguageCode;
}
