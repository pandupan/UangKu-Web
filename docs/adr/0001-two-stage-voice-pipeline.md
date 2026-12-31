# Two-Stage Voice Pipeline with Ephemeral Audio

_Amended by ADR 0008: models and prompts._

We process voice notes in two distinct stages: Cloudflare Workers AI Whisper transcribes Bahasa Indonesia audio into editable text, and Google AI Studio (Gemini Flash) extracts structured transaction drafts from that transcript. Audio blobs are discarded immediately after transcription rather than persisted to Cloudflare R2, while R2 stores only optional receipt/payment proof images and user avatars.

## Considered Options

- **Single-stage Gemini Multimodal Audio**: Simpler single API call, rejected so speech-to-text stays natively on Cloudflare Workers AI's free daily quota and gives users an inspectable transcript before LLM categorization.
- **Persisting voice recordings in R2**: Rejected to minimize storage usage and privacy exposure; optional proof photos cover auditability when needed.
