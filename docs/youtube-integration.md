# YouTube integration
* Key lives only in backend env `YOUTUBE_API_KEY`. Create it in Google Cloud Console: new project -> APIs & Services -> enable **YouTube Data API v3** -> Credentials -> Create API key -> restrict it to that API (and to your server IP if you can).
* Discovery (admin only): `search.list` (`videoDuration=long` then `medium`, `videoEmbeddable=true`, `safeSearch=strict`) then `videos.list` for exact data.
* Eligibility is re-checked on the backend for every video (`toEligibleVideo`): ISO-8601 duration >= 600 s, public, embeddable, not live, no `#shorts` marker, valid 11-char ID. Search filters are never trusted.
* Responses are cached in memory for 10 minutes. Quota, bad key, forbidden and network errors are mapped to clear API errors.
* Stored: ID, title, description, channel, thumbnail URL, duration, language, published date. No video files.
* Refresh: `POST /api/admin/videos/refresh` (Admin -> Overview) re-fetches the 50 least recently refreshed pending/approved videos and archives any that are gone. Run it regularly (YouTube policy expects stored API data to be refreshed, commonly within 30 days). It is manual in this version; schedule it with cron hitting the endpoint with an admin token if you want automation.
* Playback uses the official IFrame Player with native controls, ads and branding untouched; no autoplay. Every watch page links back to YouTube.
