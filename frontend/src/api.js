const API_BASE = 'http://localhost:8000';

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
  const response = await fetch(`${API_BASE}${endpoint}`, options);
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`API Error ${response.status}: ${errText}`);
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
  const response = await fetch(`${API_BASE}/resume/upload`, {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Upload Error ${response.status}: ${errText}`);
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
export const fetchHackathons = (query) =>
  apiRequest('/discover/hackathons', 'POST', { query });

export const fetchCourses = (query, aimed_role) =>
  apiRequest('/discover/courses', 'POST', { query, aimed_role });

export const fetchJobs = (query, aimed_role) =>
  apiRequest('/discover/jobs', 'POST', { query, aimed_role });
