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

// ---- Discovery ----
export const fetchHackathons = (query) =>
  apiRequest('/discover/hackathons', 'POST', { query });

export const fetchCourses = (query, aimed_role) =>
  apiRequest('/discover/courses', 'POST', { query, aimed_role });

export const fetchJobs = (payload) =>
  apiRequest('/discover/jobs', 'POST', payload);

export const discoverJobsFromResume = async (formData) => {
  const response = await fetch(`${API_BASE}/discover/jobs/from-resume`, {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) {
    let message = `Resume job discovery failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.detail) message = data.detail;
    } catch {
      const errText = await response.text().catch(() => '');
      if (errText) message = errText;
    }
    throw new Error(message);
  }
  return response.json();
};