const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

async function fetchBackend(endpoint, options) {
  try {
    return await fetch(`${API_BASE}${endpoint}`, options);
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    const target = API_BASE || 'the same-origin Vite proxy';
    throw new Error(
      `Could not reach the ARK API through ${target}. Confirm the FastAPI backend is running. ${error?.message || error}`,
      { cause: error },
    );
  }
}

function parseApiError(status, errText, prefix = 'API Error') {
  try {
    const parsed = JSON.parse(errText);
    if (typeof parsed?.detail === 'string') {
      return new Error(`${prefix} ${status}: ${parsed.detail}`);
    }
  } catch {
    // ignore non-JSON body
  }
  return new Error(`${prefix} ${status}: ${errText}`);
}

export async function apiRequest(endpoint, method = 'GET', body = null) {
  const options = {
    method,
    headers: {
      'Content-Type': 'application/json',
    },
  };
  if (body) {
    options.body = JSON.stringify(body);
  }
  const response = await fetchBackend(endpoint, options);
  if (!response.ok) {
    const errText = await response.text();
    throw parseApiError(response.status, errText);
  }
  return response.json();
}

// ---- Tracker ----
export const fetchTrackerProgress = (handles) =>
  apiRequest('/tracker/progress', 'POST', handles);

export const fetchStoredProfileStats = (platform, username) =>
  apiRequest(`/tracker/profiles/${encodeURIComponent(platform)}/${encodeURIComponent(username)}`);

// ---- Resume ----
export const tailorResume = (payload) =>
  apiRequest('/resume/tailor', 'POST', payload);

export const uploadAndTailorResume = async (formData) => {
  const response = await fetchBackend('/resume/upload', {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) {
    const errText = await response.text();
    throw parseApiError(response.status, errText, 'Upload Error');
  }
  return response.json();
};

export const fetchResumeHistory = () =>
  apiRequest('/resume/history', 'GET');

export const saveTailoredResume = (payload) =>
  apiRequest('/resume/save', 'POST', payload);

export const deleteResumeFromHistory = (id) =>
  apiRequest(`/resume/${id}`, 'DELETE');

// ---- Interview ----
export const fetchCompanies = () =>
  apiRequest('/interview/companies', 'GET');

export const startInterview = (payload) =>
  apiRequest('/interview/start', 'POST', payload);

export const answerInterview = (payload) =>
  apiRequest('/interview/answer', 'POST', payload);

export const fetchInterviewHistory = () =>
  apiRequest('/interview/history', 'GET');

export const fetchInterviewDetail = (id) =>
  apiRequest(`/interview/history/${id}`, 'GET');

export const deleteInterview = (id) =>
  apiRequest(`/interview/history/${id}`, 'DELETE');

// ---- Discovery ----
export const fetchHackathons = (query, location) =>
  apiRequest('/discover/hackathons', 'POST', { query, location });

export const fetchCourses = (query, aimed_role) =>
  apiRequest('/discover/courses', 'POST', { query, aimed_role });

export const fetchJobs = (queryOrPayload, aimed_role) =>
  apiRequest(
    '/discover/jobs',
    'POST',
    queryOrPayload && typeof queryOrPayload === 'object'
      ? queryOrPayload
      : { query: queryOrPayload, aimed_role },
  );

export async function discoverJobsFromResume(formData) {
  const response = await fetchBackend('/discover/jobs/from-resume', {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) {
    const errText = await response.text();
    throw parseApiError(response.status, errText, 'Resume job discovery failed');
  }
  return response.json();
}

// ---- Voice (ElevenLabs TTS, STT & Navigation) ----
export const fetchVoiceStatus = () =>
  apiRequest('/voice/status', 'GET');

export const fetchVoices = () =>
  apiRequest('/voice/voices', 'GET');

export async function synthesizeSpeech(text, { voiceId = null, modelId = null, signal = null } = {}) {
  const response = await fetchBackend('/voice/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      voice_id: voiceId,
      model_id: modelId,
      format: 'mp3',
    }),
    signal,
  });
  if (!response.ok) {
    const errText = await response.text();
    throw parseApiError(response.status, errText, 'Voice TTS Error');
  }
  return response.blob();
}

export async function transcribeAudio(audioBlob, filename = 'recording.webm', languageCode = null) {
  const form = new FormData();
  form.append('file', audioBlob, filename);
  if (languageCode) {
    form.append('language_code', languageCode);
  }
  const response = await fetchBackend('/voice/stt', {
    method: 'POST',
    body: form,
  });
  if (!response.ok) {
    const errText = await response.text();
    throw parseApiError(response.status, errText, 'Voice STT Error');
  }
  return response.json();
}

export const voiceNavigateText = (text, withVoice = true) =>
  apiRequest('/voice/navigate', 'POST', { text, with_voice: withVoice });

export async function voiceNavigateAudio(audioBlob, filename = 'nav.webm', withVoice = true) {
  const form = new FormData();
  form.append('file', audioBlob, filename);
  form.append('with_voice', String(withVoice));
  const response = await fetchBackend('/voice/navigate/audio', {
    method: 'POST',
    body: form,
  });
  if (!response.ok) {
    const errText = await response.text();
    throw parseApiError(response.status, errText, 'Voice Navigation Error');
  }
  return response.json();
}
